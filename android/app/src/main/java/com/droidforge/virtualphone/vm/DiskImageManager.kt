package com.droidforge.virtualphone.vm

import android.content.Context
import android.net.Uri
import android.os.StatFs
import android.provider.OpenableColumns
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.Locale
import java.util.concurrent.atomic.AtomicBoolean

data class Qcow2ValidationResult(
    val valid: Boolean,
    val version: Int = 0,
    val clusterBits: Int = 0,
    val virtualSizeBytes: Long = 0L,
    val fileSizeBytes: Long = 0L,
    val errorMessage: String? = null
)

sealed class DiskStatus {
    data object Missing : DiskStatus()

    data class Ready(
        val path: String,
        val displayName: String,
        val fileSizeBytes: Long,
        val qcow2Version: Int,
        val virtualSizeBytes: Long
    ) : DiskStatus()

    data class Invalid(
        val path: String,
        val displayName: String,
        val reason: String
    ) : DiskStatus()
}

interface DiskImportListener {
    fun onProgress(fileName: String, bytesCopied: Long, totalBytes: Long)
}

class DiskImageManager(private val context: Context) {
    companion object {
        private const val PREFS_NAME = "droidforge_vm_prefs"
        private const val KEY_ACTIVE_DISK_PATH = "active_disk_path"
        private const val KEY_ACTIVE_DISK_NAME = "active_disk_name"
        private const val KEY_ACTIVE_DISK_SIZE_BYTES = "active_disk_size_bytes"

        private const val DEFAULT_LEGACY_DISK_NAME = "ubuntu-24.04-arm64.qcow2"
        private const val DISKS_SUBDIR = "disks"
        private const val TMP_SUFFIX = ".importing.tmp"
        private const val MIN_QCOW2_V2_HEADER_BYTES = 72
        private const val MIN_QCOW2_V3_HEADER_BYTES = 104
        private const val COPY_BUFFER_BYTES = 256 * 1024
        private const val MIN_FREE_SPACE_MARGIN_BYTES = 4L * 1024L * 1024L

        fun formatBytes(bytes: Long): String {
            if (bytes < 1024L) return "$bytes B"
            val kib = bytes / 1024.0
            if (kib < 1024.0) return String.format(Locale.US, "%.1f KB", kib)
            val mib = kib / 1024.0
            if (mib < 1024.0) return String.format(Locale.US, "%.1f MB", mib)
            val gib = mib / 1024.0
            return String.format(Locale.US, "%.2f GB", gib)
        }
    }

    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    private val disksDir = File(context.filesDir, DISKS_SUBDIR)

    fun getDefaultDiskPath(): String {
        val saved = prefs.getString(KEY_ACTIVE_DISK_PATH, null)
        if (!saved.isNullOrBlank()) return saved
        return File(context.filesDir, DEFAULT_LEGACY_DISK_NAME).absolutePath
    }

    fun cleanupStaleTempFiles() {
        if (!disksDir.exists()) return
        disksDir.listFiles()?.forEach { child ->
            if (child.isFile && child.name.endsWith(TMP_SUFFIX)) {
                child.delete()
            }
        }
    }

    fun validateQcow2Header(header: ByteArray, readLen: Int, totalFileSize: Long): Qcow2ValidationResult {
        if (readLen < MIN_QCOW2_V2_HEADER_BYTES || totalFileSize < MIN_QCOW2_V2_HEADER_BYTES) {
            return Qcow2ValidationResult(
                valid = false,
                fileSizeBytes = totalFileSize,
                errorMessage = "File too small (${totalFileSize} bytes) to contain a valid QCOW2 header"
            )
        }

        val magicOk = header[0] == 'Q'.code.toByte() &&
            header[1] == 'F'.code.toByte() &&
            header[2] == 'I'.code.toByte() &&
            header[3] == 0xFB.toByte()

        if (!magicOk) {
            return Qcow2ValidationResult(
                valid = false,
                fileSizeBytes = totalFileSize,
                errorMessage = "Invalid QCOW2 magic signature (expected QFI\\xfb)"
            )
        }

        val buf = ByteBuffer.wrap(header, 0, readLen).order(ByteOrder.BIG_ENDIAN)
        val version = buf.getInt(4)
        if (version != 2 && version != 3) {
            return Qcow2ValidationResult(
                valid = false,
                version = version,
                fileSizeBytes = totalFileSize,
                errorMessage = "Unsupported QCOW2 version: $version (expected 2 or 3)"
            )
        }

        val clusterBits = buf.getInt(20)
        if (clusterBits !in 9..21) {
            return Qcow2ValidationResult(
                valid = false,
                version = version,
                clusterBits = clusterBits,
                fileSizeBytes = totalFileSize,
                errorMessage = "Invalid QCOW2 cluster_bits=$clusterBits (expected 9..21)"
            )
        }

        val virtualSize = buf.getLong(24)
        val maxSaneVirtualBytes = 8L * 1024L * 1024L * 1024L * 1024L // 8 TB sanity cap
        if (virtualSize <= 0L || virtualSize > maxSaneVirtualBytes) {
            return Qcow2ValidationResult(
                valid = false,
                version = version,
                clusterBits = clusterBits,
                virtualSizeBytes = virtualSize,
                fileSizeBytes = totalFileSize,
                errorMessage = "Invalid QCOW2 virtual size: $virtualSize"
            )
        }

        if (version == 3) {
            if (readLen < MIN_QCOW2_V3_HEADER_BYTES || totalFileSize < MIN_QCOW2_V3_HEADER_BYTES) {
                return Qcow2ValidationResult(
                    valid = false,
                    version = version,
                    clusterBits = clusterBits,
                    virtualSizeBytes = virtualSize,
                    fileSizeBytes = totalFileSize,
                    errorMessage = "Truncated QCOW2 v3 header"
                )
            }
            val refcountOrder = buf.getInt(96)
            if (refcountOrder !in 0..6) {
                return Qcow2ValidationResult(
                    valid = false,
                    version = version,
                    clusterBits = clusterBits,
                    virtualSizeBytes = virtualSize,
                    fileSizeBytes = totalFileSize,
                    errorMessage = "Invalid QCOW2 v3 refcount_order=$refcountOrder (expected 0..6)"
                )
            }
            val headerLength = buf.getInt(100)
            if (headerLength < MIN_QCOW2_V3_HEADER_BYTES) {
                return Qcow2ValidationResult(
                    valid = false,
                    version = version,
                    clusterBits = clusterBits,
                    virtualSizeBytes = virtualSize,
                    fileSizeBytes = totalFileSize,
                    errorMessage = "Invalid QCOW2 v3 header_length=$headerLength (expected >= 104)"
                )
            }
        }

        return Qcow2ValidationResult(
            valid = true,
            version = version,
            clusterBits = clusterBits,
            virtualSizeBytes = virtualSize,
            fileSizeBytes = totalFileSize
        )
    }

    fun validateQcow2File(file: File): Qcow2ValidationResult {
        if (!file.exists()) {
            return Qcow2ValidationResult(valid = false, errorMessage = "File does not exist: ${file.absolutePath}")
        }
        if (!file.isFile || !file.canRead()) {
            return Qcow2ValidationResult(valid = false, errorMessage = "Disk file is unreadable: ${file.absolutePath}")
        }
        val length = file.length()
        if (length <= 0L) {
            return Qcow2ValidationResult(valid = false, fileSizeBytes = length, errorMessage = "Disk file is empty (0 bytes)")
        }

        return try {
            val header = ByteArray(MIN_QCOW2_V3_HEADER_BYTES)
            val bytesRead = FileInputStream(file).use { input ->
                var totalRead = 0
                while (totalRead < header.size) {
                    val n = input.read(header, totalRead, header.size - totalRead)
                    if (n <= 0) break
                    totalRead += n
                }
                totalRead
            }
            validateQcow2Header(header, bytesRead, length)
        } catch (e: IOException) {
            Qcow2ValidationResult(
                valid = false,
                fileSizeBytes = length,
                errorMessage = "Failed to read QCOW2 header: ${e.message ?: "I/O error"}"
            )
        }
    }

    fun resolveActiveDisk(): DiskStatus {
        cleanupStaleTempFiles()

        val savedPath = prefs.getString(KEY_ACTIVE_DISK_PATH, null)
        val savedName = prefs.getString(KEY_ACTIVE_DISK_NAME, null)
        if (!savedPath.isNullOrBlank()) {
            val savedFile = File(savedPath)
            if (savedFile.exists()) {
                val displayName = savedName?.takeIf { it.isNotBlank() } ?: savedFile.name
                val validation = validateQcow2File(savedFile)
                return if (validation.valid) {
                    DiskStatus.Ready(
                        path = savedFile.absolutePath,
                        displayName = displayName,
                        fileSizeBytes = validation.fileSizeBytes,
                        qcow2Version = validation.version,
                        virtualSizeBytes = validation.virtualSizeBytes
                    )
                } else {
                    DiskStatus.Invalid(
                        path = savedFile.absolutePath,
                        displayName = displayName,
                        reason = validation.errorMessage ?: "Invalid QCOW2 image"
                    )
                }
            }
        }

        // Check legacy ADB push path if present in app filesDir
        val legacyFile = File(context.filesDir, DEFAULT_LEGACY_DISK_NAME)
        if (legacyFile.exists()) {
            val validation = validateQcow2File(legacyFile)
            return if (validation.valid) {
                persistActiveDisk(legacyFile.absolutePath, legacyFile.name, validation.fileSizeBytes)
                DiskStatus.Ready(
                    path = legacyFile.absolutePath,
                    displayName = legacyFile.name,
                    fileSizeBytes = validation.fileSizeBytes,
                    qcow2Version = validation.version,
                    virtualSizeBytes = validation.virtualSizeBytes
                )
            } else {
                DiskStatus.Invalid(
                    path = legacyFile.absolutePath,
                    displayName = legacyFile.name,
                    reason = validation.errorMessage ?: "Invalid QCOW2 image"
                )
            }
        }

        // Fallback: check if any validated disk already sits in filesDir/disks
        if (disksDir.exists()) {
            val candidate = disksDir.listFiles()
                ?.firstOrNull { it.isFile && !it.name.endsWith(TMP_SUFFIX) }
            if (candidate != null) {
                val validation = validateQcow2File(candidate)
                if (validation.valid) {
                    persistActiveDisk(candidate.absolutePath, candidate.name, validation.fileSizeBytes)
                    return DiskStatus.Ready(
                        path = candidate.absolutePath,
                        displayName = candidate.name,
                        fileSizeBytes = validation.fileSizeBytes,
                        qcow2Version = validation.version,
                        virtualSizeBytes = validation.virtualSizeBytes
                    )
                }
            }
        }

        return DiskStatus.Missing
    }

    fun clearActiveDiskPreference() {
        prefs.edit()
            .remove(KEY_ACTIVE_DISK_PATH)
            .remove(KEY_ACTIVE_DISK_NAME)
            .remove(KEY_ACTIVE_DISK_SIZE_BYTES)
            .commit()
    }

    fun registerVerifiedDisk(file: File, displayName: String = file.name): Result<DiskStatus.Ready> {
        val validation = validateQcow2File(file)
        if (!validation.valid) {
            return Result.failure(
                IOException("Cannot register invalid QCOW2 file '${file.name}': ${validation.errorMessage}")
            )
        }
        if (disksDir.exists()) {
            disksDir.listFiles()?.forEach { other ->
                if (other.isFile && other.absolutePath != file.absolutePath && !other.name.endsWith(TMP_SUFFIX)) {
                    other.delete()
                }
            }
        }
        persistActiveDisk(file.absolutePath, displayName, validation.fileSizeBytes)
        return Result.success(
            DiskStatus.Ready(
                path = file.absolutePath,
                displayName = displayName,
                fileSizeBytes = validation.fileSizeBytes,
                qcow2Version = validation.version,
                virtualSizeBytes = validation.virtualSizeBytes
            )
        )
    }

    private fun persistActiveDisk(path: String, displayName: String, sizeBytes: Long) {
        prefs.edit()
            .putString(KEY_ACTIVE_DISK_PATH, path)
            .putString(KEY_ACTIVE_DISK_NAME, displayName)
            .putLong(KEY_ACTIVE_DISK_SIZE_BYTES, sizeBytes)
            .commit()
    }

    private fun queryUriMetadata(uri: Uri): Pair<String, Long> {
        if (uri.scheme == "file") {
            val f = uri.path?.let { File(it) }
            if (f != null && f.exists()) {
                return f.name to f.length()
            }
        }

        var displayName = uri.lastPathSegment?.substringAfterLast('/') ?: "ubuntu-guest.qcow2"
        var sizeBytes = -1L

        context.contentResolver.query(
            uri,
            arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE),
            null,
            null,
            null
        )?.use { cursor ->
            if (cursor.moveToFirst()) {
                val nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (nameIdx >= 0) {
                    val queriedName = cursor.getString(nameIdx)
                    if (!queriedName.isNullOrBlank()) {
                        displayName = queriedName
                    }
                }
                val sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE)
                if (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) {
                    sizeBytes = cursor.getLong(sizeIdx)
                }
            }
        }

        return displayName to sizeBytes
    }

    private fun sanitizeFileName(rawName: String): String {
        val base = rawName.substringAfterLast('/').substringAfterLast('\\')
            .replace(Regex("[^A-Za-z0-9._-]"), "_")
            .trim('.')
        val nonEmpty = if (base.isBlank() || base == "." || base == "..") {
            DEFAULT_LEGACY_DISK_NAME
        } else {
            base
        }
        return if (nonEmpty.endsWith(".qcow2", ignoreCase = true) || nonEmpty.endsWith(".img", ignoreCase = true)) {
            nonEmpty
        } else {
            "$nonEmpty.qcow2"
        }
    }

    fun importFromUri(
        uri: Uri,
        listener: DiskImportListener? = null,
        cancelled: AtomicBoolean = AtomicBoolean(false)
    ): Result<DiskStatus.Ready> {
        if (!disksDir.exists() && !disksDir.mkdirs()) {
            return Result.failure(IOException("Unable to create private disk directory: ${disksDir.absolutePath}"))
        }
        cleanupStaleTempFiles()

        val (rawDisplayName, expectedSizeBytes) = queryUriMetadata(uri)
        val safeName = sanitizeFileName(rawDisplayName)

        // Check available internal storage before starting copy
        val availableBytes = StatFs(disksDir.absolutePath).availableBytes
        if (expectedSizeBytes > 0L && availableBytes < expectedSizeBytes + MIN_FREE_SPACE_MARGIN_BYTES) {
            return Result.failure(
                IOException(
                    "Insufficient storage space: selected disk needs ${formatBytes(expectedSizeBytes)}, " +
                        "only ${formatBytes(availableBytes)} available in app storage."
                )
            )
        }

        val tempFile = File(disksDir, "$safeName$TMP_SUFFIX")
        val targetFile = File(disksDir, safeName)
        if (tempFile.exists()) tempFile.delete()

        var copiedBytes = 0L
        var committed = false

        try {
            val inputStream = context.contentResolver.openInputStream(uri)
                ?: return Result.failure(IOException("Cannot open selected document URI for reading."))

            inputStream.use { input ->
                FileOutputStream(tempFile).use { output ->
                    val buffer = ByteArray(COPY_BUFFER_BYTES)
                    var headerValidated = false
                    var lastProgressReportMs = 0L

                    // Read initial header chunk first so non-QCOW2 files fail immediately
                    val headerAccum = ByteArray(MIN_QCOW2_V3_HEADER_BYTES)
                    var headerAccumLen = 0

                    while (true) {
                        if (cancelled.get() || Thread.currentThread().isInterrupted) {
                            throw IOException("Import cancelled before completion.")
                        }

                        val bytesRead = input.read(buffer)
                        if (bytesRead < 0) break
                        if (bytesRead == 0) continue

                        if (!headerValidated) {
                            val needed = minOf(bytesRead, headerAccum.size - headerAccumLen)
                            if (needed > 0) {
                                System.arraycopy(buffer, 0, headerAccum, headerAccumLen, needed)
                                headerAccumLen += needed
                            }
                            if (headerAccumLen >= MIN_QCOW2_V3_HEADER_BYTES) {
                                val effectiveTotal = if (expectedSizeBytes > 0L) expectedSizeBytes else headerAccumLen.toLong()
                                val preCheck = validateQcow2Header(headerAccum, headerAccumLen, effectiveTotal)
                                if (!preCheck.valid) {
                                    throw IOException("Selected file is not a valid QCOW2 disk: ${preCheck.errorMessage}")
                                }
                                headerValidated = true
                            }
                        }

                        output.write(buffer, 0, bytesRead)
                        copiedBytes += bytesRead

                        val now = System.currentTimeMillis()
                        if (now - lastProgressReportMs >= 100L || copiedBytes == expectedSizeBytes) {
                            lastProgressReportMs = now
                            listener?.onProgress(safeName, copiedBytes, expectedSizeBytes)
                        }
                    }

                    output.flush()
                    output.fd.sync()
                }
            }

            listener?.onProgress(safeName, copiedBytes, expectedSizeBytes)

            if (!tempFile.exists() || tempFile.length() <= 0L) {
                return Result.failure(IOException("Copied file is empty or missing after transfer."))
            }

            if (expectedSizeBytes > 0L && tempFile.length() != expectedSizeBytes) {
                return Result.failure(
                    IOException(
                        "Incomplete copy: expected ${formatBytes(expectedSizeBytes)} ($expectedSizeBytes bytes), " +
                            "copied ${formatBytes(tempFile.length())} (${tempFile.length()} bytes)."
                    )
                )
            }

            val postValidation = validateQcow2File(tempFile)
            if (!postValidation.valid) {
                return Result.failure(
                    IOException("Copied file failed QCOW2 integrity verification: ${postValidation.errorMessage}")
                )
            }

            if (targetFile.exists() && !targetFile.delete()) {
                return Result.failure(IOException("Unable to replace existing disk file at ${targetFile.absolutePath}"))
            }
            if (!tempFile.renameTo(targetFile)) {
                return Result.failure(IOException("Failed to finalize imported disk file at ${targetFile.absolutePath}"))
            }

            // Clean up any older imported disks inside private disksDir only after verified replacement
            disksDir.listFiles()?.forEach { other ->
                if (other.isFile && other.absolutePath != targetFile.absolutePath) {
                    other.delete()
                }
            }
            // Remove legacy disk if different path inside filesDir so status stays consistent
            val legacy = File(context.filesDir, DEFAULT_LEGACY_DISK_NAME)
            if (legacy.exists() && legacy.absolutePath != targetFile.absolutePath) {
                legacy.delete()
            }

            persistActiveDisk(targetFile.absolutePath, safeName, targetFile.length())
            committed = true

            return Result.success(
                DiskStatus.Ready(
                    path = targetFile.absolutePath,
                    displayName = safeName,
                    fileSizeBytes = targetFile.length(),
                    qcow2Version = postValidation.version,
                    virtualSizeBytes = postValidation.virtualSizeBytes
                )
            )
        } catch (e: IOException) {
            return Result.failure(e)
        } catch (e: SecurityException) {
            return Result.failure(IOException("Storage permission denied for selected file: ${e.message}", e))
        } catch (e: Throwable) {
            return Result.failure(IOException("Unexpected import failure: ${e.message ?: e::class.java.simpleName}", e))
        } finally {
            if (!committed && tempFile.exists()) {
                tempFile.delete()
            }
        }
    }

    /**
     * Imports directly from a local source File (useful for instrumentation tests without deleting the source).
     */
    fun importFromLocalFile(sourceFile: File, listener: DiskImportListener? = null): Result<DiskStatus.Ready> {
        if (!sourceFile.exists() || !sourceFile.isFile || !sourceFile.canRead()) {
            return Result.failure(IOException("Source disk file does not exist or is unreadable: ${sourceFile.absolutePath}"))
        }
        return importFromUri(Uri.fromFile(sourceFile), listener)
    }
}
