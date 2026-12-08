package com.droidforge.virtualphone.vm

import android.content.Context
import android.net.Uri
import android.os.StatFs
import android.provider.OpenableColumns
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.Locale
import java.util.concurrent.atomic.AtomicBoolean

data class AndroidGuestPaths(
    val baseDir: File,
    val kernelFile: File,
    val initrdFile: File,
    val systemDiskFile: File,
    val vendorDiskFile: File,
    val dtbFile: File,
    val userdataDiskFile: File
)

data class AndroidComponentValidation(
    val valid: Boolean,
    val detectedFormat: String,
    val reason: String? = null
)

data class AndroidComponentStatus(
    val name: String,
    val file: File,
    val exists: Boolean,
    val valid: Boolean,
    val sizeBytes: Long,
    val detectedFormat: String,
    val validationError: String?,
    val description: String
)

enum class AndroidReadinessState {
    MISSING_FILES,
    INCOMPATIBLE_FILES,
    USERDATA_REQUIRED,
    READY_TO_BOOT
}

data class AndroidReadinessReport(
    val kernel: AndroidComponentStatus,
    val initrd: AndroidComponentStatus,
    val systemDisk: AndroidComponentStatus,
    val vendorDisk: AndroidComponentStatus,
    val dtb: AndroidComponentStatus,
    val userdataDisk: AndroidComponentStatus,
    val state: AndroidReadinessState,
    val isBootable: Boolean,
    val incompatibleReasons: List<String>,
    val summary: String
)

enum class AndroidComponentType(val fileName: String, val displayName: String) {
    KERNEL("Image", "Android ARM64 Kernel (Image)"),
    INITRD("ramdisk.img", "Android Ramdisk (ramdisk.img)"),
    SYSTEM("system.img", "Android System (system.img)"),
    VENDOR("vendor.img", "Android Vendor (vendor.img)"),
    DTB("virt.dtb", "QEMU Device Tree (virt.dtb)")
}

sealed class AndroidBundleDownloadOutcome {
    data class Completed(
        val file: File,
        val componentType: AndroidComponentType,
        val detectedFormat: String,
        val actualSha256: String
    ) : AndroidBundleDownloadOutcome()

    data class Paused(val bytesDownloaded: Long, val totalBytes: Long) : AndroidBundleDownloadOutcome()
    data object Cancelled : AndroidBundleDownloadOutcome()
    data class Failed(val reason: String) : AndroidBundleDownloadOutcome()
}

data class AndroidBundleImportResult(
    val imported: List<Pair<AndroidComponentType, String>>,
    val rejected: List<Pair<String, String>>
)

class AndroidGuestManager(private val context: Context) {
    companion object {
        const val ANDROID_SUBDIR = "android-guest"
        const val KERNEL_FILENAME = "Image"
        const val INITRD_FILENAME = "ramdisk.img"
        const val SYSTEM_DISK_FILENAME = "system.img"
        const val VENDOR_DISK_FILENAME = "vendor.img"
        const val DTB_FILENAME = "virt.dtb"
        const val USERDATA_DISK_FILENAME = "userdata.qcow2"

        const val DEFAULT_USERDATA_SIZE_GB = 8
        const val MIN_KERNEL_BYTES = 1024L * 1024L
        const val MIN_INITRD_BYTES = 4096L
        const val MIN_PARTITION_BYTES = 8L * 1024L * 1024L
        const val MIN_DTB_BYTES = 64L
        private const val MIN_FREE_SPACE_MARGIN_BYTES = 32L * 1024L * 1024L

        // Official AOSP & Cuttlefish reference endpoints (documentation only — no fabricated direct image URLs)
        const val OFFICIAL_AOSP_KERNEL_URL = "https://android.googlesource.com/kernel/common/"
        const val OFFICIAL_AOSP_KERNEL_BRANCH = "android14-6.1"
        const val OFFICIAL_AOSP_KERNEL_CI_GRID = "https://ci.android.com/builds/branches/aosp_kernel-common-android14-6.1/grid?head=kernel_aarch64"
        const val OFFICIAL_AOSP_CUTTLEFISH_TARGET = "aosp_cf_arm64_phone-userdebug"
        const val OFFICIAL_AOSP_CUTTLEFISH_CI_URL = "https://ci.android.com/builds/branches/aosp-master/grid?head=aosp_cf_arm64_phone-userdebug"
        const val OFFICIAL_AOSP_GSI_URL = "https://developer.android.com/topic/generic-system-image/releases"

        const val REQUIRED_KERNEL_CONFIGS =
            "CONFIG_ARM64=y, CONFIG_ARCH_VIRT=y, CONFIG_VIRTIO_PCI=y, CONFIG_VIRTIO_BLK=y, " +
            "CONFIG_DRM_VIRTIO_GPU=y, CONFIG_VIRTIO_INPUT=y, CONFIG_ANDROID_BINDER_IPC=y"

        const val RECOMMENDED_KERNEL_APPEND =
            "console=ttyAMA0 androidboot.hardware=virt androidboot.selinux=permissive androidboot.use_memfd=true root=/dev/vda rw"

        fun classifyFilename(fileName: String): AndroidComponentType? {
            val lower = fileName.lowercase(Locale.US)
            return when {
                lower == "image" || lower.startsWith("image-") || lower.contains("vmlinux") || lower.contains("kernel") ->
                    AndroidComponentType.KERNEL
                lower.contains("ramdisk") || lower.contains("initrd") ->
                    AndroidComponentType.INITRD
                lower.contains("system") ->
                    AndroidComponentType.SYSTEM
                lower.contains("vendor") ->
                    AndroidComponentType.VENDOR
                lower.endsWith(".dtb") ->
                    AndroidComponentType.DTB
                else -> null
            }
        }

        fun validateKernelHeader(header: ByteArray, readLen: Int, totalSize: Long): AndroidComponentValidation {
            if (totalSize < MIN_KERNEL_BYTES || readLen < 64) {
                return AndroidComponentValidation(
                    valid = false,
                    detectedFormat = "Too small",
                    reason = "Kernel too small ($totalSize bytes; ARM64 Image must be >= 1 MB)."
                )
            }
            if (header[0] == 'A'.code.toByte() && header[1] == 'N'.code.toByte() &&
                header[2] == 'D'.code.toByte() && header[3] == 'R'.code.toByte() &&
                header[4] == 'O'.code.toByte() && header[5] == 'I'.code.toByte() &&
                header[6] == 'D'.code.toByte() && header[7] == '!'.code.toByte()
            ) {
                return AndroidComponentValidation(
                    valid = false,
                    detectedFormat = "Android boot.img",
                    reason = "Packed Android boot.img detected (ANDROID!). Extract raw ARM64 'Image' + 'ramdisk.img' for QEMU -kernel."
                )
            }
            if (header[0] == 0x1F.toByte() && header[1] == 0x8B.toByte()) {
                return AndroidComponentValidation(
                    valid = false,
                    detectedFormat = "Gzip (Image.gz)",
                    reason = "Compressed Image.gz detected; decompress with gunzip to raw uncompressed ARM64 Image for QEMU -kernel."
                )
            }
            // Linux ARM64 Image header magic "ARM\x64" at offset 0x38
            if (header[0x38] == 0x41.toByte() && header[0x39] == 0x52.toByte() &&
                header[0x3A] == 0x4D.toByte() && header[0x3B] == 0x64.toByte()
            ) {
                return AndroidComponentValidation(true, "Linux ARM64 Image (ARM\\x64)")
            }
            // ELF64 AArch64 (e_ident=\x7fELF, EI_CLASS=2, e_machine=183 = 0x00B7)
            if (header[0] == 0x7F.toByte() && header[1] == 'E'.code.toByte() &&
                header[2] == 'L'.code.toByte() && header[3] == 'F'.code.toByte()
            ) {
                val elfClass = header[4].toInt() and 0xFF
                val machine = (header[18].toInt() and 0xFF) or ((header[19].toInt() and 0xFF) shl 8)
                return if (elfClass == 2 && machine == 183) {
                    AndroidComponentValidation(true, "ELF64 AArch64 vmlinux")
                } else {
                    AndroidComponentValidation(
                        valid = false,
                        detectedFormat = "Non-ARM64 ELF (class=$elfClass, machine=$machine)",
                        reason = "ELF binary is not ELF64 AArch64 (expected class=2, machine=183)."
                    )
                }
            }
            return AndroidComponentValidation(
                valid = false,
                detectedFormat = "Unknown",
                reason = "Not an ARM64 Linux kernel (missing ARM\\x64 magic at 0x38 and ELF64 AArch64 header)."
            )
        }

        fun validateInitrdHeader(header: ByteArray, readLen: Int, totalSize: Long): AndroidComponentValidation {
            if (totalSize < MIN_INITRD_BYTES || readLen < 6) {
                return AndroidComponentValidation(
                    valid = false,
                    detectedFormat = "Too small",
                    reason = "Ramdisk too small ($totalSize bytes)."
                )
            }
            val b0 = header[0].toInt() and 0xFF
            val b1 = header[1].toInt() and 0xFF
            val b2 = header[2].toInt() and 0xFF
            val b3 = header[3].toInt() and 0xFF
            return when {
                b0 == 0x1F && b1 == 0x8B ->
                    AndroidComponentValidation(true, "gzip compressed initramfs")
                b0 == 0x02 && b1 == 0x21 && b2 == 0x4C && b3 == 0x18 ->
                    AndroidComponentValidation(true, "LZ4 legacy initramfs")
                b0 == 0x04 && b1 == 0x22 && b2 == 0x4D && b3 == 0x18 ->
                    AndroidComponentValidation(true, "LZ4 frame initramfs")
                b0 == 0x28 && b1 == 0xB5 && b2 == 0x2F && b3 == 0xFD ->
                    AndroidComponentValidation(true, "ZSTD initramfs")
                b0 == 0xFD && b1 == 0x37 && b2 == 0x7A && b3 == 0x58 ->
                    AndroidComponentValidation(true, "XZ compressed initramfs")
                String(header, 0, 6, Charsets.US_ASCII).let { it == "070701" || it == "070702" } ->
                    AndroidComponentValidation(true, "Uncompressed CPIO newc")
                else -> AndroidComponentValidation(
                    valid = false,
                    detectedFormat = "Unknown",
                    reason = "Invalid ramdisk magic (expected gzip, lz4, zstd, xz, or cpio newc archive)."
                )
            }
        }

        fun validatePartitionHeader(header: ByteArray, readLen: Int, totalSize: Long): AndroidComponentValidation {
            if (totalSize < MIN_PARTITION_BYTES || readLen < 1280) {
                return AndroidComponentValidation(
                    valid = false,
                    detectedFormat = "Too small",
                    reason = "Partition image too small (${totalSize} bytes; expected >= 8 MB valid Android filesystem/disk image)."
                )
            }
            // Reject Android sparse image (magic 0xED26FF3A little-endian = 3A FF 26 ED)
            if (header[0] == 0x3A.toByte() && header[1] == 0xFF.toByte() &&
                header[2] == 0x26.toByte() && header[3] == 0xED.toByte()
            ) {
                return AndroidComponentValidation(
                    valid = false,
                    detectedFormat = "Android Sparse Image",
                    reason = "Android sparse image (0x3AFF26ED) cannot boot directly on QEMU virtio-blk. Convert with 'simg2img' first."
                )
            }
            // QCOW2 magic QFI\xfb
            if (header[0] == 'Q'.code.toByte() && header[1] == 'F'.code.toByte() &&
                header[2] == 'I'.code.toByte() && header[3] == 0xFB.toByte()
            ) {
                return AndroidComponentValidation(true, "QCOW2 Disk Image")
            }
            // GPT header "EFI PART" at offset 512
            if (readLen >= 520 && String(header, 512, 8, Charsets.US_ASCII) == "EFI PART") {
                return AndroidComponentValidation(true, "Raw GPT Partitioned Disk")
            }
            // EROFS superblock magic 0xE0F5E1E2 LE at offset 1024
            if (header[1024] == 0xE2.toByte() && header[1025] == 0xE1.toByte() &&
                header[1026] == 0xF5.toByte() && header[1027] == 0xE0.toByte()
            ) {
                return AndroidComponentValidation(true, "Raw EROFS Filesystem")
            }
            // ext4 superblock magic 0xEF53 LE at offset 1024 + 0x38 = 1080
            if (header[1080] == 0x53.toByte() && header[1081] == 0xEF.toByte()) {
                return AndroidComponentValidation(true, "Raw ext4 Filesystem")
            }
            // MBR signature 0x55AA at offset 510
            if (header[510] == 0x55.toByte() && header[511] == 0xAA.toByte()) {
                return AndroidComponentValidation(true, "Raw MBR Disk Image")
            }
            return AndroidComponentValidation(
                valid = false,
                detectedFormat = "Unrecognized",
                reason = "Unrecognized partition filesystem/container (expected raw ext4, erofs, GPT/MBR, or QCOW2; dummy/empty/text files are rejected)."
            )
        }

        fun validateDtbHeader(header: ByteArray, readLen: Int, totalSize: Long): AndroidComponentValidation {
            if (totalSize < MIN_DTB_BYTES || readLen < 8) {
                return AndroidComponentValidation(false, "Too small", "DTB file is smaller than 64 bytes.")
            }
            return if (header[0] == 0xD0.toByte() && header[1] == 0x0D.toByte() &&
                header[2] == 0xFE.toByte() && header[3] == 0xED.toByte()
            ) {
                AndroidComponentValidation(true, "Flattened Device Tree (FDT)")
            } else {
                AndroidComponentValidation(false, "Invalid DTB", "Missing FDT magic 0xD00DFEED.")
            }
        }
    }

    private val androidDir = File(context.filesDir, ANDROID_SUBDIR)
    private val downloadsDir = File(androidDir, "downloads")
    private val diskManager = DiskImageManager(context)

    fun getPaths(): AndroidGuestPaths {
        if (!androidDir.exists()) {
            androidDir.mkdirs()
        }
        return AndroidGuestPaths(
            baseDir = androidDir,
            kernelFile = File(androidDir, KERNEL_FILENAME),
            initrdFile = File(androidDir, INITRD_FILENAME),
            systemDiskFile = File(androidDir, SYSTEM_DISK_FILENAME),
            vendorDiskFile = File(androidDir, VENDOR_DISK_FILENAME),
            dtbFile = File(androidDir, DTB_FILENAME),
            userdataDiskFile = File(androidDir, USERDATA_DISK_FILENAME)
        )
    }

    fun validateComponentFile(file: File, type: AndroidComponentType): AndroidComponentValidation {
        if (!file.exists() || !file.isFile || !file.canRead()) {
            return AndroidComponentValidation(false, "Missing", "${type.fileName} is missing or unreadable.")
        }
        val total = file.length()
        if (total <= 0L) {
            return AndroidComponentValidation(false, "Empty", "${type.fileName} is 0 bytes.")
        }
        val header = ByteArray(2048)
        val readLen = try {
            FileInputStream(file).use { input ->
                var acc = 0
                while (acc < header.size) {
                    val n = input.read(header, acc, header.size - acc)
                    if (n <= 0) break
                    acc += n
                }
                acc
            }
        } catch (e: IOException) {
            return AndroidComponentValidation(false, "Read error", "Cannot read ${type.fileName}: ${e.message}")
        }

        return when (type) {
            AndroidComponentType.KERNEL -> validateKernelHeader(header, readLen, total)
            AndroidComponentType.INITRD -> validateInitrdHeader(header, readLen, total)
            AndroidComponentType.SYSTEM, AndroidComponentType.VENDOR -> {
                val baseCheck = validatePartitionHeader(header, readLen, total)
                if (baseCheck.valid && baseCheck.detectedFormat == "QCOW2 Disk Image") {
                    val qCheck = diskManager.validateQcow2File(file)
                    if (qCheck.valid) {
                        AndroidComponentValidation(true, "QCOW2 v${qCheck.version} (${DiskImageManager.formatBytes(qCheck.virtualSizeBytes)})")
                    } else {
                        AndroidComponentValidation(false, "Corrupted QCOW2", qCheck.errorMessage)
                    }
                } else {
                    baseCheck
                }
            }
            AndroidComponentType.DTB -> validateDtbHeader(header, readLen, total)
        }
    }

    fun evaluateReadiness(): AndroidReadinessReport {
        val paths = getPaths()

        fun inspect(name: String, file: File, type: AndroidComponentType?, desc: String): AndroidComponentStatus {
            val exists = file.exists() && file.length() > 0L
            if (!exists) {
                return AndroidComponentStatus(name, file, false, false, 0L, "Missing", null, desc)
            }
            if (type != null) {
                val res = validateComponentFile(file, type)
                return AndroidComponentStatus(name, file, true, res.valid, file.length(), res.detectedFormat, res.reason, desc)
            }
            val qcow = diskManager.validateQcow2File(file)
            return AndroidComponentStatus(
                name = name,
                file = file,
                exists = true,
                valid = qcow.valid,
                sizeBytes = file.length(),
                detectedFormat = if (qcow.valid) "QCOW2 v${qcow.version}" else "Invalid QCOW2",
                validationError = qcow.errorMessage,
                description = desc
            )
        }

        val kernelStatus = inspect("Kernel (ARM64 virt)", paths.kernelFile, AndroidComponentType.KERNEL, "Uncompressed AArch64 Linux Image / ELF64")
        val initrdStatus = inspect("Ramdisk (Optional)", paths.initrdFile, AndroidComponentType.INITRD, "Android second-stage initramfs (ramdisk.img)")
        val systemStatus = inspect("System Partition", paths.systemDiskFile, AndroidComponentType.SYSTEM, "Raw ext4/EROFS/GPT or QCOW2 system.img")
        val vendorStatus = inspect("Vendor Partition (Optional)", paths.vendorDiskFile, AndroidComponentType.VENDOR, "VirtIO HAL & drivers (vendor.img)")
        val dtbStatus = inspect("Device Tree (Optional)", paths.dtbFile, AndroidComponentType.DTB, "Custom QEMU FDT blob (optional; virt generates DTB)")
        val userdataStatus = inspect("Userdata (Persistent)", paths.userdataDiskFile, null, "Persistent QCOW2 storage (${USERDATA_DISK_FILENAME})")

        val incompatibleReasons = mutableListOf<String>()
        listOf(kernelStatus, initrdStatus, systemStatus, vendorStatus, dtbStatus, userdataStatus).forEach { st ->
            if (st.exists && !st.valid && !st.validationError.isNullOrBlank()) {
                incompatibleReasons += "${st.name}: ${st.validationError}"
            }
        }

        // Guard: ensure userdata does not alias Ubuntu's disk path
        val ubuntuDiskPath = File(diskManager.getDefaultDiskPath()).canonicalPath
        if (userdataStatus.exists && paths.userdataDiskFile.canonicalPath == ubuntuDiskPath) {
            incompatibleReasons += "Userdata path cannot match Ubuntu Server disk."
        }

        val mandatoryPresent = kernelStatus.exists && systemStatus.exists
        val isBootable = kernelStatus.valid &&
            systemStatus.valid &&
            userdataStatus.valid &&
            (!initrdStatus.exists || initrdStatus.valid) &&
            (!vendorStatus.exists || vendorStatus.valid) &&
            (!dtbStatus.exists || dtbStatus.valid) &&
            incompatibleReasons.isEmpty()

        val state = when {
            incompatibleReasons.isNotEmpty() -> AndroidReadinessState.INCOMPATIBLE_FILES
            !mandatoryPresent -> AndroidReadinessState.MISSING_FILES
            !userdataStatus.valid -> AndroidReadinessState.USERDATA_REQUIRED
            isBootable -> AndroidReadinessState.READY_TO_BOOT
            else -> AndroidReadinessState.MISSING_FILES
        }

        val summary = when (state) {
            AndroidReadinessState.READY_TO_BOOT ->
                "System ready to boot: ARM64 Kernel (${kernelStatus.detectedFormat}), System (${systemStatus.detectedFormat}), Persistent Userdata (${userdataStatus.detectedFormat})."
            AndroidReadinessState.INCOMPATIBLE_FILES ->
                "Incompatible Android files: ${incompatibleReasons.first()}"
            AndroidReadinessState.USERDATA_REQUIRED ->
                "Kernel & System validated. Tap 'Initialize 8GB Userdata' to format persistent QCOW2 storage."
            AndroidReadinessState.MISSING_FILES -> {
                val missing = buildList {
                    if (!kernelStatus.exists) add("Kernel (${KERNEL_FILENAME})")
                    if (!systemStatus.exists) add("System (${SYSTEM_DISK_FILENAME})")
                }
                "System files missing (${missing.joinToString(", ")}). Import a compatible QEMU ARM64 Android bundle or download verified files via HTTPS."
            }
        }

        return AndroidReadinessReport(
            kernel = kernelStatus,
            initrd = initrdStatus,
            systemDisk = systemStatus,
            vendorDisk = vendorStatus,
            dtb = dtbStatus,
            userdataDisk = userdataStatus,
            state = state,
            isBootable = isBootable,
            incompatibleReasons = incompatibleReasons,
            summary = summary
        )
    }

    fun initUserdataDisk(engine: GuestVmEngine, sizeGb: Int = DEFAULT_USERDATA_SIZE_GB): Pair<Boolean, String> {
        val paths = getPaths()
        val ubuntuDiskCanonical = File(diskManager.getDefaultDiskPath()).canonicalPath
        if (paths.userdataDiskFile.canonicalPath == ubuntuDiskCanonical) {
            return false to "Refusing to modify Ubuntu disk path as Android userdata."
        }

        // Preserve valid existing userdata without wiping apps/settings
        if (paths.userdataDiskFile.exists()) {
            val validation = diskManager.validateQcow2File(paths.userdataDiskFile)
            if (validation.valid) {
                return true to "Existing persistent userdata QCOW2 is valid (${DiskImageManager.formatBytes(paths.userdataDiskFile.length())}, virtual ${DiskImageManager.formatBytes(validation.virtualSizeBytes)})."
            }
            paths.userdataDiskFile.delete()
        }

        val freeBytes = StatFs(paths.baseDir.absolutePath).availableBytes
        if (freeBytes < MIN_FREE_SPACE_MARGIN_BYTES) {
            return false to "Insufficient free storage (${DiskImageManager.formatBytes(freeBytes)} available; need at least 32 MB free for sparse QCOW2 metadata)."
        }

        val (created, msg) = engine.createDiskImage(paths.userdataDiskFile.absolutePath, sizeGb)
        if (!created) {
            if (paths.userdataDiskFile.exists()) paths.userdataDiskFile.delete()
            return false to "qemu-img failed creating userdata.qcow2: $msg"
        }

        val postCheck = diskManager.validateQcow2File(paths.userdataDiskFile)
        return if (postCheck.valid) {
            true to "Created sparse persistent ${sizeGb}GB QCOW2 userdata (${DiskImageManager.formatBytes(paths.userdataDiskFile.length())} allocated)."
        } else {
            paths.userdataDiskFile.delete()
            false to "Created userdata failed QCOW2 verification: ${postCheck.errorMessage}"
        }
    }

    fun importComponentFromUri(
        uri: Uri,
        type: AndroidComponentType,
        listener: DiskImportListener? = null
    ): Result<File> {
        val paths = getPaths()
        val destFile = when (type) {
            AndroidComponentType.KERNEL -> paths.kernelFile
            AndroidComponentType.INITRD -> paths.initrdFile
            AndroidComponentType.SYSTEM -> paths.systemDiskFile
            AndroidComponentType.VENDOR -> paths.vendorDiskFile
            AndroidComponentType.DTB -> paths.dtbFile
        }
        val tmpFile = File(paths.baseDir, "${type.fileName}.tmp")
        if (tmpFile.exists()) tmpFile.delete()

        return try {
            val resolver = context.contentResolver
            var totalBytes = -1L
            resolver.query(uri, arrayOf(OpenableColumns.SIZE), null, null, null)?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE)
                    if (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) {
                        totalBytes = cursor.getLong(sizeIdx)
                    }
                }
            }

            if (totalBytes > 0L) {
                val free = StatFs(paths.baseDir.absolutePath).availableBytes
                if (free < totalBytes + MIN_FREE_SPACE_MARGIN_BYTES) {
                    return Result.failure(
                        IOException("Insufficient storage: need ${DiskImageManager.formatBytes(totalBytes)}, only ${DiskImageManager.formatBytes(free)} free.")
                    )
                }
            }

            val input = resolver.openInputStream(uri)
                ?: return Result.failure(IllegalStateException("Could not open input stream for $uri"))

            input.use { inStream ->
                FileOutputStream(tmpFile).use { outStream ->
                    val buffer = ByteArray(131072)
                    var bytesCopied = 0L
                    var read: Int
                    while (inStream.read(buffer).also { read = it } != -1) {
                        outStream.write(buffer, 0, read)
                        bytesCopied += read
                        listener?.onProgress(type.fileName, bytesCopied, totalBytes)
                    }
                    outStream.flush()
                    outStream.fd.sync()
                }
            }

            val validation = validateComponentFile(tmpFile, type)
            if (!validation.valid) {
                tmpFile.delete()
                return Result.failure(
                    IllegalStateException("Incompatible ${type.displayName}: ${validation.reason ?: validation.detectedFormat}")
                )
            }

            if (destFile.exists() && !destFile.delete()) {
                tmpFile.delete()
                return Result.failure(IOException("Unable to replace ${destFile.name}"))
            }
            if (!tmpFile.renameTo(destFile)) {
                tmpFile.delete()
                return Result.failure(IllegalStateException("Failed to move verified file to ${destFile.absolutePath}"))
            }

            Result.success(destFile)
        } catch (e: Exception) {
            if (tmpFile.exists()) tmpFile.delete()
            Result.failure(e)
        }
    }

    fun importBundleFromUris(
        uris: List<Uri>,
        listener: DiskImportListener? = null
    ): AndroidBundleImportResult {
        val imported = mutableListOf<Pair<AndroidComponentType, String>>()
        val rejected = mutableListOf<Pair<String, String>>()
        val resolver = context.contentResolver

        for (uri in uris) {
            var fileName = uri.lastPathSegment?.substringAfterLast('/') ?: "unknown"
            resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (idx >= 0) {
                        val name = cursor.getString(idx)
                        if (!name.isNullOrBlank()) fileName = name
                    }
                }
            }
            val type = classifyFilename(fileName)
            if (type == null) {
                rejected += fileName to "Unrecognized Android filename (expected Image, ramdisk.img, system.img, vendor.img, or *.dtb)."
                continue
            }
            val res = importComponentFromUri(uri, type, listener)
            if (res.isSuccess) {
                val validation = validateComponentFile(res.getOrThrow(), type)
                imported += type to "$fileName (${validation.detectedFormat})"
            } else {
                rejected += fileName to (res.exceptionOrNull()?.message ?: "Validation failed")
            }
        }
        return AndroidBundleImportResult(imported, rejected)
    }

    fun downloadComponentFromUrl(
        urlString: String,
        type: AndroidComponentType,
        expectedSha256: String,
        listener: UbuntuDownloadListener,
        pauseRequested: AtomicBoolean,
        cancelRequested: AtomicBoolean
    ): AndroidBundleDownloadOutcome {
        val cleanUrl = urlString.trim()
        if (!cleanUrl.startsWith("https://", ignoreCase = true) && !cleanUrl.startsWith("http://", ignoreCase = true)) {
            return AndroidBundleDownloadOutcome.Failed("URL must start with https:// or http://")
        }
        if (!downloadsDir.exists() && !downloadsDir.mkdirs()) {
            return AndroidBundleDownloadOutcome.Failed("Cannot create download directory")
        }

        val paths = getPaths()
        val destFile = when (type) {
            AndroidComponentType.KERNEL -> paths.kernelFile
            AndroidComponentType.INITRD -> paths.initrdFile
            AndroidComponentType.SYSTEM -> paths.systemDiskFile
            AndroidComponentType.VENDOR -> paths.vendorDiskFile
            AndroidComponentType.DTB -> paths.dtbFile
        }
        val partFile = File(downloadsDir, "${type.fileName}.downloading.part")
        listener.onProgress(DownloadProgress(DownloadPhase.FETCHING_METADATA, 0L, -1L, 0L, -1L))

        var conn: HttpURLConnection? = null
        try {
            val headConn = (URL(cleanUrl).openConnection() as HttpURLConnection).apply {
                requestMethod = "HEAD"
                connectTimeout = 20_000
                readTimeout = 30_000
                instanceFollowRedirects = true
                setRequestProperty("Accept-Encoding", "identity")
            }
            var totalBytes = -1L
            var supportsRange = false
            try {
                if (headConn.responseCode in 200..299) {
                    totalBytes = headConn.getHeaderField("Content-Length")?.toLongOrNull() ?: -1L
                    supportsRange = headConn.getHeaderField("Accept-Ranges")?.lowercase(Locale.US)?.contains("bytes") == true
                }
            } finally {
                headConn.disconnect()
            }

            var existingBytes = if (partFile.exists() && partFile.length() > 0L && (totalBytes <= 0L || partFile.length() < totalBytes)) {
                partFile.length()
            } else {
                if (partFile.exists()) partFile.delete()
                0L
            }

            val freeBytes = StatFs(paths.baseDir.absolutePath).availableBytes
            if (totalBytes > 0L && freeBytes < (totalBytes - existingBytes) + MIN_FREE_SPACE_MARGIN_BYTES) {
                return AndroidBundleDownloadOutcome.Failed("Insufficient storage space (${DiskImageManager.formatBytes(freeBytes)} free).")
            }

            conn = (URL(cleanUrl).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 20_000
                readTimeout = 30_000
                instanceFollowRedirects = true
                setRequestProperty("Accept-Encoding", "identity")
                if (existingBytes > 0L && supportsRange) {
                    setRequestProperty("Range", "bytes=$existingBytes-")
                }
            }

            val code = conn.responseCode
            val appendMode = (code == HttpURLConnection.HTTP_PARTIAL && existingBytes > 0L)
            if (code != HttpURLConnection.HTTP_OK && code != HttpURLConnection.HTTP_PARTIAL) {
                return AndroidBundleDownloadOutcome.Failed("Server returned HTTP $code")
            }
            if (!appendMode) existingBytes = 0L

            val expectedTotal = if (totalBytes > 0L) totalBytes else {
                val len = conn.getHeaderField("Content-Length")?.toLongOrNull() ?: -1L
                if (appendMode && len > 0L) existingBytes + len else len
            }

            var downloaded = existingBytes
            var windowStartMs = System.currentTimeMillis()
            var windowBytes = 0L
            var emaSpeed = 0.0
            var lastEmitMs = 0L

            conn.inputStream.use { input ->
                FileOutputStream(partFile, appendMode).use { output ->
                    val buf = ByteArray(131072)
                    while (true) {
                        if (cancelRequested.get()) {
                            partFile.delete()
                            return AndroidBundleDownloadOutcome.Cancelled
                        }
                        if (pauseRequested.get()) {
                            output.flush()
                            output.fd.sync()
                            return AndroidBundleDownloadOutcome.Paused(downloaded, expectedTotal)
                        }
                        val n = input.read(buf)
                        if (n < 0) break
                        if (n == 0) continue
                        output.write(buf, 0, n)
                        downloaded += n
                        windowBytes += n

                        val now = System.currentTimeMillis()
                        val elapsedMs = now - windowStartMs
                        if (elapsedMs >= 500L) {
                            val inst = (windowBytes * 1000.0) / elapsedMs.toDouble()
                            emaSpeed = if (emaSpeed <= 0.0) inst else (0.35 * inst + 0.65 * emaSpeed)
                            windowStartMs = now
                            windowBytes = 0L
                        }
                        if (now - lastEmitMs >= 150L || (expectedTotal > 0L && downloaded >= expectedTotal)) {
                            lastEmitMs = now
                            val spd = emaSpeed.toLong()
                            val eta = if (expectedTotal > 0L && spd > 0L) ((expectedTotal - downloaded).coerceAtLeast(0L)) / spd else -1L
                            listener.onProgress(DownloadProgress(DownloadPhase.DOWNLOADING, downloaded, expectedTotal, spd, eta))
                        }
                    }
                    output.flush()
                    output.fd.sync()
                }
            }

            // Compute SHA-256 and compare if caller provided expected hash
            val digest = MessageDigest.getInstance("SHA-256")
            val totalForHash = partFile.length()
            val hBuf = ByteArray(131072)
            var hashed = 0L
            FileInputStream(partFile).use { fis ->
                while (true) {
                    val n = fis.read(hBuf)
                    if (n <= 0) break
                    digest.update(hBuf, 0, n)
                    hashed += n
                    listener.onProgress(DownloadProgress(DownloadPhase.VERIFYING_SHA256, hashed, totalForHash, 0L, -1L))
                }
            }
            val actualSha = digest.digest().joinToString("") { "%02x".format(it) }
            val trimmedExpected = expectedSha256.trim().lowercase(Locale.US)
            if (trimmedExpected.isNotEmpty() && actualSha != trimmedExpected) {
                partFile.delete()
                return AndroidBundleDownloadOutcome.Failed("SHA-256 mismatch! Expected $trimmedExpected, got $actualSha")
            }

            listener.onProgress(DownloadProgress(DownloadPhase.VERIFYING_QCOW2, totalForHash, totalForHash, 0L, 0L))
            val validation = validateComponentFile(partFile, type)
            if (!validation.valid) {
                partFile.delete()
                return AndroidBundleDownloadOutcome.Failed("Downloaded ${type.fileName} is incompatible: ${validation.reason}")
            }

            if (destFile.exists()) destFile.delete()
            if (!partFile.renameTo(destFile)) {
                return AndroidBundleDownloadOutcome.Failed("Failed moving verified file to ${destFile.absolutePath}")
            }

            return AndroidBundleDownloadOutcome.Completed(destFile, type, validation.detectedFormat, actualSha)
        } catch (t: Throwable) {
            if (cancelRequested.get()) {
                partFile.delete()
                return AndroidBundleDownloadOutcome.Cancelled
            }
            if (pauseRequested.get()) {
                return AndroidBundleDownloadOutcome.Paused(partFile.length(), -1L)
            }
            return AndroidBundleDownloadOutcome.Failed(t.message ?: t::class.java.simpleName)
        } finally {
            conn?.disconnect()
        }
    }
}
