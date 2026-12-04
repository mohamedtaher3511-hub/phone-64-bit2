package com.droidforge.virtualphone.vm

import android.content.Context
import android.os.StatFs
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.Locale
import java.util.concurrent.atomic.AtomicBoolean

enum class DownloadPhase {
    FETCHING_METADATA,
    DOWNLOADING,
    VERIFYING_SHA256,
    VERIFYING_QCOW2
}

data class DownloadProgress(
    val phase: DownloadPhase,
    val bytesDownloaded: Long,
    val totalBytes: Long,
    val speedBytesPerSec: Long,
    val etaSeconds: Long
)

data class PendingDownloadState(
    val bytesDownloaded: Long,
    val totalBytes: Long,
    val expectedSha256: String
)

sealed class UbuntuDownloadOutcome {
    data class Completed(
        val diskStatus: DiskStatus.Ready,
        val verifiedSha256: String
    ) : UbuntuDownloadOutcome()

    data class Paused(
        val bytesDownloaded: Long,
        val totalBytes: Long
    ) : UbuntuDownloadOutcome()

    data object Cancelled : UbuntuDownloadOutcome()

    data class Failed(val reason: String) : UbuntuDownloadOutcome()
}

interface UbuntuDownloadListener {
    fun onProgress(progress: DownloadProgress)
}

class UbuntuDownloadManager(private val context: Context) {
    companion object {
        const val CANONICAL_BASE_URL = "https://cloud-images.ubuntu.com/noble/current/"
        const val UBUNTU_IMAGE_NAME = "noble-server-cloudimg-arm64.img"
        const val UBUNTU_IMAGE_URL = "${CANONICAL_BASE_URL}${UBUNTU_IMAGE_NAME}"
        const val UBUNTU_SHA256SUMS_URL = "${CANONICAL_BASE_URL}SHA256SUMS"
        const val FINAL_QCOW2_FILENAME = "ubuntu-24.04-arm64.qcow2"

        private const val PREFS_NAME = "droidforge_ubuntu_dl_prefs"
        private const val KEY_EXPECTED_SHA256 = "dl_expected_sha256"
        private const val KEY_ETAG = "dl_etag"
        private const val KEY_TOTAL_BYTES = "dl_total_bytes"
        private const val KEY_PAUSED = "dl_paused"

        private const val DOWNLOADS_SUBDIR = "downloads"
        private const val PART_FILENAME = "$UBUNTU_IMAGE_NAME.downloading.part"
        private const val BUFFER_BYTES = 128 * 1024
        private const val FREE_SPACE_SAFETY_BYTES = 64L * 1024L * 1024L
        private const val CONNECT_TIMEOUT_MS = 20_000
        private const val READ_TIMEOUT_MS = 30_000

        fun parseSha256FromSums(sha256SumsBody: String, targetFilename: String = UBUNTU_IMAGE_NAME): String? {
            val pattern = Regex("""^([0-9a-fA-F]{64})\s+[* ]?(.+)$""")
            for (rawLine in sha256SumsBody.lineSequence()) {
                val line = rawLine.trim()
                if (line.isEmpty()) continue
                val match = pattern.matchEntire(line) ?: continue
                val hash = match.groupValues[1].lowercase(Locale.US)
                val name = match.groupValues[2].trim().removePrefix("./")
                if (name == targetFilename) {
                    return hash
                }
            }
            return null
        }

        fun formatDuration(seconds: Long): String {
            if (seconds < 0L) return "--"
            val h = seconds / 3600L
            val m = (seconds % 3600L) / 60L
            val s = seconds % 60L
            return when {
                h > 0L -> String.format(Locale.US, "%dh %02dm", h, m)
                m > 0L -> String.format(Locale.US, "%dm %02ds", m, s)
                else -> String.format(Locale.US, "%ds", s)
            }
        }
    }

    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    private val downloadsDir = File(context.filesDir, DOWNLOADS_SUBDIR)
    private val diskManager = DiskImageManager(context)

    fun getPartFile(): File = File(downloadsDir, PART_FILENAME)

    fun getFinalImageFile(): File = File(context.filesDir, FINAL_QCOW2_FILENAME)

    fun getPendingDownloadState(): PendingDownloadState? {
        val partFile = getPartFile()
        if (!partFile.exists() || partFile.length() <= 0L) return null
        val total = prefs.getLong(KEY_TOTAL_BYTES, -1L)
        val sha = prefs.getString(KEY_EXPECTED_SHA256, "") ?: ""
        return PendingDownloadState(
            bytesDownloaded = partFile.length(),
            totalBytes = total,
            expectedSha256 = sha
        )
    }

    fun discardPendingDownload() {
        val part = getPartFile()
        if (part.exists()) part.delete()
        clearPendingMetadata()
    }

    private fun clearPendingMetadata() {
        prefs.edit()
            .remove(KEY_EXPECTED_SHA256)
            .remove(KEY_ETAG)
            .remove(KEY_TOTAL_BYTES)
            .remove(KEY_PAUSED)
            .commit()
    }

    private fun savePendingMetadata(sha256: String, etag: String, totalBytes: Long, paused: Boolean) {
        prefs.edit()
            .putString(KEY_EXPECTED_SHA256, sha256)
            .putString(KEY_ETAG, etag)
            .putLong(KEY_TOTAL_BYTES, totalBytes)
            .putBoolean(KEY_PAUSED, paused)
            .commit()
    }

    private fun fetchTextOverHttps(urlString: String): String {
        val conn = (URL(urlString).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = CONNECT_TIMEOUT_MS
            readTimeout = READ_TIMEOUT_MS
            instanceFollowRedirects = true
            setRequestProperty("User-Agent", "DroidForgePro/1.0")
            setRequestProperty("Accept-Encoding", "identity")
        }
        try {
            val code = conn.responseCode
            if (code !in 200..299) {
                throw IOException("HTTP $code fetching $urlString")
            }
            return conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
        } finally {
            conn.disconnect()
        }
    }

    private data class RemoteHeadMetadata(
        val contentLength: Long,
        val etag: String,
        val supportsRange: Boolean
    )

    private fun probeRemoteImage(urlString: String): RemoteHeadMetadata {
        val conn = (URL(urlString).openConnection() as HttpURLConnection).apply {
            requestMethod = "HEAD"
            connectTimeout = CONNECT_TIMEOUT_MS
            readTimeout = READ_TIMEOUT_MS
            instanceFollowRedirects = true
            setRequestProperty("User-Agent", "DroidForgePro/1.0")
            setRequestProperty("Accept-Encoding", "identity")
        }
        try {
            val code = conn.responseCode
            if (code !in 200..299) {
                throw IOException("HTTP $code probing $urlString")
            }
            val length = conn.getHeaderField("Content-Length")?.toLongOrNull() ?: -1L
            val etag = conn.getHeaderField("ETag")?.trim().orEmpty()
            val acceptRanges = conn.getHeaderField("Accept-Ranges")?.lowercase(Locale.US).orEmpty()
            return RemoteHeadMetadata(
                contentLength = length,
                etag = etag,
                supportsRange = acceptRanges.contains("bytes")
            )
        } finally {
            conn.disconnect()
        }
    }

    fun computeFileSha256(
        file: File,
        onBytesHashed: ((hashed: Long, total: Long) -> Unit)? = null
    ): String {
        val digest = MessageDigest.getInstance("SHA-256")
        val total = file.length()
        val buf = ByteArray(BUFFER_BYTES)
        var hashed = 0L
        var lastEmitMs = 0L
        FileInputStream(file).use { input ->
            while (true) {
                val n = input.read(buf)
                if (n <= 0) break
                digest.update(buf, 0, n)
                hashed += n
                val now = System.currentTimeMillis()
                if (onBytesHashed != null && (now - lastEmitMs >= 150L || hashed == total)) {
                    lastEmitMs = now
                    onBytesHashed(hashed, total)
                }
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    fun downloadAndVerify(
        listener: UbuntuDownloadListener,
        pauseRequested: AtomicBoolean,
        cancelRequested: AtomicBoolean
    ): UbuntuDownloadOutcome {
        if (!downloadsDir.exists() && !downloadsDir.mkdirs()) {
            return UbuntuDownloadOutcome.Failed("Cannot create download directory: ${downloadsDir.absolutePath}")
        }

        listener.onProgress(DownloadProgress(DownloadPhase.FETCHING_METADATA, 0L, -1L, 0L, -1L))

        val expectedSha256: String
        val remoteMeta: RemoteHeadMetadata
        try {
            val sumsText = fetchTextOverHttps(UBUNTU_SHA256SUMS_URL)
            expectedSha256 = parseSha256FromSums(sumsText, UBUNTU_IMAGE_NAME)
                ?: return UbuntuDownloadOutcome.Failed("Official SHA256SUMS missing entry for $UBUNTU_IMAGE_NAME")
            remoteMeta = probeRemoteImage(UBUNTU_IMAGE_URL)
        } catch (t: Throwable) {
            return UbuntuDownloadOutcome.Failed("Failed fetching Canonical metadata: ${t.message ?: t::class.java.simpleName}")
        }

        val partFile = getPartFile()
        val totalBytes = remoteMeta.contentLength
        val savedSha = prefs.getString(KEY_EXPECTED_SHA256, null)
        val savedEtag = prefs.getString(KEY_ETAG, null)

        val canAttemptResume = partFile.exists() &&
            partFile.length() > 0L &&
            savedSha == expectedSha256 &&
            (remoteMeta.etag.isBlank() || savedEtag == remoteMeta.etag) &&
            (totalBytes <= 0L || partFile.length() <= totalBytes)

        if (partFile.exists() && !canAttemptResume) {
            partFile.delete()
        }

        var existingBytes = if (canAttemptResume) partFile.length() else 0L
        savePendingMetadata(expectedSha256, remoteMeta.etag, totalBytes, paused = false)

        val remainingNeeded = if (totalBytes > 0L) (totalBytes - existingBytes).coerceAtLeast(0L) else 1024L * 1024L * 1024L
        val availableBytes = StatFs(context.filesDir.absolutePath).availableBytes
        if (availableBytes < remainingNeeded + FREE_SPACE_SAFETY_BYTES) {
            return UbuntuDownloadOutcome.Failed(
                "Insufficient storage space: need ${DiskImageManager.formatBytes(remainingNeeded + FREE_SPACE_SAFETY_BYTES)}, " +
                    "only ${DiskImageManager.formatBytes(availableBytes)} free."
            )
        }

        if (totalBytes <= 0L || existingBytes < totalBytes) {
            var conn: HttpURLConnection? = null
            try {
                conn = (URL(UBUNTU_IMAGE_URL).openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = CONNECT_TIMEOUT_MS
                    readTimeout = READ_TIMEOUT_MS
                    instanceFollowRedirects = true
                    setRequestProperty("User-Agent", "DroidForgePro/1.0")
                    setRequestProperty("Accept-Encoding", "identity")
                    if (existingBytes > 0L && remoteMeta.supportsRange) {
                        setRequestProperty("Range", "bytes=$existingBytes-")
                    }
                }

                val code = conn.responseCode
                if (code == 416 && totalBytes > 0L && existingBytes == totalBytes) {
                    // Already downloaded full size
                } else {
                    val appendMode = (code == HttpURLConnection.HTTP_PARTIAL && existingBytes > 0L)
                    if (code != HttpURLConnection.HTTP_OK && code != HttpURLConnection.HTTP_PARTIAL) {
                        return UbuntuDownloadOutcome.Failed("Server returned HTTP $code for Ubuntu image")
                    }
                    if (!appendMode && existingBytes > 0L) {
                        existingBytes = 0L
                    }

                    val expectedTotal = if (totalBytes > 0L) {
                        totalBytes
                    } else {
                        val contentLen = conn.getHeaderField("Content-Length")?.toLongOrNull() ?: -1L
                        if (appendMode && contentLen > 0L) existingBytes + contentLen else contentLen
                    }

                    var downloaded = existingBytes
                    var emaSpeed = 0.0
                    var windowStartMs = System.currentTimeMillis()
                    var windowBytes = 0L
                    var lastEmitMs = 0L

                    conn.inputStream.use { input ->
                        FileOutputStream(partFile, appendMode).use { output ->
                            val buf = ByteArray(BUFFER_BYTES)
                            while (true) {
                                if (cancelRequested.get()) {
                                    output.flush()
                                    partFile.delete()
                                    clearPendingMetadata()
                                    return UbuntuDownloadOutcome.Cancelled
                                }
                                if (pauseRequested.get()) {
                                    output.flush()
                                    output.fd.sync()
                                    savePendingMetadata(expectedSha256, remoteMeta.etag, expectedTotal, paused = true)
                                    return UbuntuDownloadOutcome.Paused(downloaded, expectedTotal)
                                }

                                val n = input.read(buf)
                                if (n < 0) break
                                if (n == 0) continue

                                output.write(buf, 0, n)
                                downloaded += n
                                windowBytes += n

                                // Fast-fail if first bytes are HTML/error instead of QCOW2
                                if (!appendMode && downloaded >= 104L && (downloaded - n) < 104L) {
                                    val preHeader = ByteArray(104)
                                    val hdrRead = FileInputStream(partFile).use { fis -> fis.read(preHeader) }
                                    val preVal = diskManager.validateQcow2Header(preHeader, hdrRead, maxOf(expectedTotal, hdrRead.toLong()))
                                    if (!preVal.valid) {
                                        throw IOException("Downloaded stream is not valid QCOW2: ${preVal.errorMessage}")
                                    }
                                }

                                val now = System.currentTimeMillis()
                                val elapsedMs = now - windowStartMs
                                if (elapsedMs >= 500L) {
                                    val instSpeed = (windowBytes * 1000.0) / elapsedMs.toDouble()
                                    emaSpeed = if (emaSpeed <= 0.0) instSpeed else (0.35 * instSpeed + 0.65 * emaSpeed)
                                    windowStartMs = now
                                    windowBytes = 0L
                                }
                                if (now - lastEmitMs >= 150L || (expectedTotal > 0L && downloaded >= expectedTotal)) {
                                    lastEmitMs = now
                                    val speedLong = emaSpeed.toLong()
                                    val etaSec = if (expectedTotal > 0L && speedLong > 0L) {
                                        ((expectedTotal - downloaded).coerceAtLeast(0L)) / speedLong
                                    } else {
                                        -1L
                                    }
                                    listener.onProgress(
                                        DownloadProgress(
                                            phase = DownloadPhase.DOWNLOADING,
                                            bytesDownloaded = downloaded,
                                            totalBytes = expectedTotal,
                                            speedBytesPerSec = speedLong,
                                            etaSeconds = etaSec
                                        )
                                    )
                                }
                            }
                            output.flush()
                            output.fd.sync()
                        }
                    }
                }
            } catch (t: Throwable) {
                if (cancelRequested.get()) {
                    partFile.delete()
                    clearPendingMetadata()
                    return UbuntuDownloadOutcome.Cancelled
                }
                if (pauseRequested.get()) {
                    savePendingMetadata(expectedSha256, remoteMeta.etag, totalBytes, paused = true)
                    return UbuntuDownloadOutcome.Paused(partFile.length(), totalBytes)
                }
                return UbuntuDownloadOutcome.Failed("Download interrupted: ${t.message ?: t::class.java.simpleName}")
            } finally {
                conn?.disconnect()
            }
        }

        if (totalBytes > 0L && partFile.length() != totalBytes) {
            savePendingMetadata(expectedSha256, remoteMeta.etag, totalBytes, paused = true)
            return UbuntuDownloadOutcome.Failed(
                "Incomplete file size: expected ${DiskImageManager.formatBytes(totalBytes)}, got ${DiskImageManager.formatBytes(partFile.length())}"
            )
        }

        // Verify SHA-256 against official Canonical SHA256SUMS
        val actualSha256 = try {
            computeFileSha256(partFile) { hashed, total ->
                listener.onProgress(
                    DownloadProgress(
                        phase = DownloadPhase.VERIFYING_SHA256,
                        bytesDownloaded = hashed,
                        totalBytes = total,
                        speedBytesPerSec = 0L,
                        etaSeconds = -1L
                    )
                )
            }
        } catch (t: Throwable) {
            return UbuntuDownloadOutcome.Failed("Failed computing SHA-256: ${t.message}")
        }

        if (!actualSha256.equals(expectedSha256, ignoreCase = true)) {
            partFile.delete()
            clearPendingMetadata()
            return UbuntuDownloadOutcome.Failed(
                "SHA-256 verification failed! Expected $expectedSha256, got $actualSha256"
            )
        }

        // Verify binary QCOW2 header before finalizing
        listener.onProgress(
            DownloadProgress(DownloadPhase.VERIFYING_QCOW2, partFile.length(), partFile.length(), 0L, 0L)
        )
        val qcow2Validation = diskManager.validateQcow2File(partFile)
        if (!qcow2Validation.valid) {
            partFile.delete()
            clearPendingMetadata()
            return UbuntuDownloadOutcome.Failed(
                "QCOW2 header verification failed: ${qcow2Validation.errorMessage}"
            )
        }

        // Move verified image to ubuntu-24.04-arm64.qcow2 inside filesDir
        val finalFile = getFinalImageFile()
        if (finalFile.exists() && !finalFile.delete()) {
            return UbuntuDownloadOutcome.Failed("Unable to replace existing disk at ${finalFile.absolutePath}")
        }
        if (!partFile.renameTo(finalFile)) {
            return UbuntuDownloadOutcome.Failed("Failed moving verified image to ${finalFile.absolutePath}")
        }

        val registered = diskManager.registerVerifiedDisk(finalFile, FINAL_QCOW2_FILENAME)
        if (registered.isFailure) {
            return UbuntuDownloadOutcome.Failed(registered.exceptionOrNull()?.message ?: "Failed registering verified disk")
        }

        clearPendingMetadata()
        return UbuntuDownloadOutcome.Completed(
            diskStatus = registered.getOrThrow(),
            verifiedSha256 = actualSha256
        )
    }
}
