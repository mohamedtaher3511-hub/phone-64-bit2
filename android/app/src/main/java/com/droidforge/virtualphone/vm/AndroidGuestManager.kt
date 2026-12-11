package com.droidforge.virtualphone.vm

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.StatFs
import android.provider.OpenableColumns
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.URL
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.MessageDigest
import java.util.Locale
import java.util.concurrent.atomic.AtomicBoolean
import java.util.zip.GZIPInputStream
import java.util.zip.ZipInputStream

enum class AndroidBootProfile(val displayName: String) {
    NONE("Not Ready"),
    UEFI_DISK("LineageOS 24.0 QEMU ARM64 (UEFI + VirtIO GPT)"),
    DIRECT_KERNEL("Direct Kernel ARM64 (Image + System Partition)")
}

data class AndroidGuestPaths(
    val baseDir: File,
    val kernelFile: File,
    val initrdFile: File,
    val systemDiskFile: File,
    val vendorDiskFile: File,
    val dtbFile: File,
    val uefiSystemDiskFile: File,
    val efiVarsFile: File,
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
    VERIFYING_FILES,
    INCOMPATIBLE_FILES,
    USERDATA_REQUIRED,
    READY_TO_BOOT
}

data class AndroidReadinessReport(
    val bootProfile: AndroidBootProfile,
    val kernel: AndroidComponentStatus,
    val initrd: AndroidComponentStatus,
    val systemDisk: AndroidComponentStatus,
    val vendorDisk: AndroidComponentStatus,
    val dtb: AndroidComponentStatus,
    val uefiSystemDisk: AndroidComponentStatus,
    val efiVars: AndroidComponentStatus,
    val userdataDisk: AndroidComponentStatus,
    val importedFiles: List<String>,
    val missingFiles: List<String>,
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
    DTB("virt.dtb", "QEMU Device Tree (virt.dtb)"),
    UEFI_SYSTEM_DISK("vda.qcow2", "LineageOS UEFI System Disk (vda.qcow2)"),
    EFI_VARS("efi_vars.fd", "UEFI NVRAM Vars (efi_vars.fd)"),
    USERDATA("userdata.qcow2", "LineageOS Userdata Disk (userdata.qcow2 / vdb.qcow2)")
}

sealed class AndroidBundleDownloadOutcome {
    data class Completed(
        val file: File,
        val componentType: AndroidComponentType,
        val detectedFormat: String,
        val actualSha256: String
    ) : AndroidBundleDownloadOutcome()

    data class BundleCompleted(
        val imported: List<Pair<AndroidComponentType, String>>,
        val actualSha256: String,
        val report: AndroidReadinessReport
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
        const val UEFI_SYSTEM_DISK_FILENAME = "vda.qcow2"
        const val EFI_VARS_FILENAME = "efi_vars.fd"
        const val USERDATA_DISK_FILENAME = "userdata.qcow2"

        const val DEFAULT_USERDATA_SIZE_GB = 8
        const val MAX_USERDATA_SIZE_GB = 64
        const val MIN_KERNEL_BYTES = 1024L * 1024L
        const val MIN_INITRD_BYTES = 4096L
        const val MIN_PARTITION_BYTES = 8L * 1024L * 1024L
        const val MIN_DTB_BYTES = 64L
        const val MIN_EFI_VARS_BYTES = 64L * 1024L
        const val PFLASH_TOTAL_BYTES = 64L * 1024L * 1024L // 64 MiB required by QEMU hw/arm/virt.c pflash_cfi01
        const val DYNAMIC_SAFETY_MARGIN_BYTES = 128L * 1024L * 1024L // 128 MB safety margin for download/staging
        private const val MIN_FREE_SPACE_MARGIN_BYTES = 32L * 1024L * 1024L

        // Android sparse file constants (system/core/libsparse/sparse_format.h)
        private const val SPARSE_HEADER_MAGIC = 0xED26FF3A.toInt()
        private const val CHUNK_TYPE_RAW = 0xCAC1
        private const val CHUNK_TYPE_FILL = 0xCAC2
        private const val CHUNK_TYPE_DONT_CARE = 0xCAC3
        private const val CHUNK_TYPE_CRC32 = 0xCAC4

        // Verified open-source QEMU ARM64 Android source: LineageOS 24.0 virtio_arm64only (jqssun/android-lineage-qemu)
        const val LINEAGE_QEMU_VERSION = "LineageOS 24.0 (virtio_arm64only) — v2026.11.29"
        const val LINEAGE_QEMU_REPO_URL = "https://github.com/jqssun/android-lineage-qemu"
        const val LINEAGE_UPSTREAM_DEVICE_URL = "https://github.com/LineageOS/android_device_virt_virtio_arm64"
        const val LINEAGE_QEMU_BUNDLE_FILENAME = "UTM-VM-lineage-24.0-20261129-jqssun-virtio_arm64only.zip"
        const val LINEAGE_QEMU_BUNDLE_URL =
            "https://github.com/jqssun/android-lineage-qemu/releases/download/v2026.11.29/UTM-VM-lineage-24.0-20261129-jqssun-virtio_arm64only.zip"
        const val LINEAGE_QEMU_BUNDLE_SIZE_BYTES = 1122574226L
        const val LINEAGE_QEMU_BUNDLE_UNCOMPRESSED_BYTES = 2231249901L // vda.qcow2 (2.23 GB) + efi_vars.fd + vdb.qcow2 + config.plist
        const val LINEAGE_QEMU_BUNDLE_SHA256 =
            "a3f70a6fb2b354fe15a18daeaaeae55617d0436c5e4a1e40b710adf51fcc2480"

        // Reference AOSP & Kernel upstream documentation URLs
        const val OFFICIAL_AOSP_KERNEL_URL = "https://android.googlesource.com/kernel/common/"
        const val OFFICIAL_AOSP_KERNEL_BRANCH = "android14-6.1"
        const val OFFICIAL_AOSP_GSI_URL = "https://developer.android.com/topic/generic-system-image/releases"

        const val REQUIRED_KERNEL_CONFIGS =
            "CONFIG_ARM64=y, CONFIG_ARCH_VIRT=y, CONFIG_VIRTIO_PCI=y, CONFIG_VIRTIO_BLK=y, " +
            "CONFIG_DRM_VIRTIO_GPU=y, CONFIG_VIRTIO_INPUT=y, CONFIG_ANDROID_BINDER_IPC=y"

        const val RECOMMENDED_KERNEL_APPEND =
            "console=ttyAMA0 androidboot.hardware=virt androidboot.selinux=permissive androidboot.use_memfd=true root=/dev/vda rw"

        fun classifyFilename(fileName: String): AndroidComponentType? {
            val base = fileName.substringAfterLast('/').substringAfterLast('\\')
            val lower = base.lowercase(Locale.US)
            return when {
                lower == "vda.qcow2" || (lower.contains("lineage") && lower.endsWith(".qcow2")) ->
                    AndroidComponentType.UEFI_SYSTEM_DISK
                lower == "efi_vars.fd" || lower.endsWith("vars.fd") ->
                    AndroidComponentType.EFI_VARS
                lower == "vdb.qcow2" || lower == "userdata.qcow2" || (lower.startsWith("userdata") && lower.endsWith(".qcow2")) ->
                    AndroidComponentType.USERDATA
                lower == "image" || lower == "image.gz" || lower.startsWith("image-") ||
                    lower.startsWith("boot") && lower.endsWith(".img") ||
                    lower.contains("vmlinux") || lower.contains("kernel") ->
                    AndroidComponentType.KERNEL
                lower.contains("ramdisk") || lower.contains("initrd") ->
                    AndroidComponentType.INITRD
                lower.contains("system") || lower == "super.img" ->
                    AndroidComponentType.SYSTEM
                lower.contains("vendor") ->
                    AndroidComponentType.VENDOR
                lower.endsWith(".dtb") ->
                    AndroidComponentType.DTB
                else -> null
            }
        }

        fun isAndroidSparseHeader(header: ByteArray, readLen: Int): Boolean {
            return readLen >= 28 &&
                header[0] == 0x3A.toByte() &&
                header[1] == 0xFF.toByte() &&
                header[2] == 0x26.toByte() &&
                header[3] == 0xED.toByte()
        }

        fun isGzipHeader(header: ByteArray, readLen: Int): Boolean {
            return readLen >= 2 &&
                header[0] == 0x1F.toByte() &&
                header[1] == 0x8B.toByte()
        }

        fun isAndroidBootImgHeader(header: ByteArray, readLen: Int): Boolean {
            return readLen >= 64 &&
                header[0] == 'A'.code.toByte() && header[1] == 'N'.code.toByte() &&
                header[2] == 'D'.code.toByte() && header[3] == 'R'.code.toByte() &&
                header[4] == 'O'.code.toByte() && header[5] == 'I'.code.toByte() &&
                header[6] == 'D'.code.toByte() && header[7] == '!'.code.toByte()
        }

        fun isZipHeader(header: ByteArray, readLen: Int): Boolean {
            return readLen >= 4 &&
                header[0] == 'P'.code.toByte() &&
                header[1] == 'K'.code.toByte() &&
                (header[2] == 3.toByte() || header[2] == 5.toByte()) &&
                (header[3] == 4.toByte() || header[3] == 6.toByte())
        }

        fun isQcow2Header(header: ByteArray, readLen: Int): Boolean {
            return readLen >= 72 &&
                header[0] == 'Q'.code.toByte() &&
                header[1] == 'F'.code.toByte() &&
                header[2] == 'I'.code.toByte() &&
                header[3] == 0xFB.toByte()
        }

        fun validateZipEntryPath(rawEntryName: String): Result<String?> {
            val normalized = rawEntryName.replace('\\', '/')
            if (normalized.isBlank() ||
                normalized.startsWith("/") ||
                normalized.contains("..") ||
                (normalized.length >= 2 && normalized[1] == ':')
            ) {
                return Result.failure(SecurityException("Unsafe ZIP entry path rejected: $rawEntryName"))
            }
            if (normalized.startsWith("__MACOSX/") || normalized.contains("/__MACOSX/")) {
                return Result.success(null)
            }
            val baseName = normalized.substringAfterLast('/')
            if (baseName.isBlank() || baseName == "." || baseName.startsWith("._")) {
                return Result.success(null)
            }
            return Result.success(baseName)
        }

        fun validateKernelHeader(header: ByteArray, readLen: Int, totalSize: Long): AndroidComponentValidation {
            if (totalSize < MIN_KERNEL_BYTES || readLen < 64) {
                return AndroidComponentValidation(
                    valid = false,
                    detectedFormat = "Too small",
                    reason = "Kernel too small ($totalSize bytes; ARM64 Image must be >= 1 MB)."
                )
            }
            if (isAndroidBootImgHeader(header, readLen)) {
                return AndroidComponentValidation(
                    valid = false,
                    detectedFormat = "Android boot.img",
                    reason = "Packed Android boot.img detected (ANDROID!). Unpack raw ARM64 'Image' + 'ramdisk.img' first."
                )
            }
            if (isGzipHeader(header, readLen)) {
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
            if (isAndroidSparseHeader(header, readLen)) {
                return AndroidComponentValidation(
                    valid = false,
                    detectedFormat = "Android Sparse Image",
                    reason = "Android sparse image (0x3AFF26ED) must be unpacked via simg2img before QEMU can mount it."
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

        fun validateEfiVarsSize(totalSize: Long): AndroidComponentValidation {
            return if (totalSize >= MIN_EFI_VARS_BYTES && totalSize <= PFLASH_TOTAL_BYTES && (totalSize % 4096L == 0L)) {
                if (totalSize == PFLASH_TOTAL_BYTES) {
                    AndroidComponentValidation(true, "UEFI PFlash Vars RAW (64 MB)")
                } else {
                    AndroidComponentValidation(
                        true,
                        "UEFI PFlash Vars RAW (${DiskImageManager.formatBytes(totalSize)}) [pflash pads to 64 MB]"
                    )
                }
            } else {
                AndroidComponentValidation(
                    valid = false,
                    detectedFormat = "Invalid EFI vars",
                    reason = "Raw efi_vars.fd must be 4K-aligned (>= 64 KB, <= 64 MB) or valid QCOW2 NVRAM (got $totalSize bytes)."
                )
            }
        }

        fun alignRawEfiVarsToPflashSize(rawFile: File): Result<Long> {
            return try {
                if (!rawFile.exists() || !rawFile.isFile) {
                    return Result.failure(IOException("EFI vars file missing: ${rawFile.absolutePath}"))
                }
                val len = rawFile.length()
                if (len == PFLASH_TOTAL_BYTES) {
                    return Result.success(PFLASH_TOTAL_BYTES)
                }
                if (len > PFLASH_TOTAL_BYTES) {
                    return Result.failure(IllegalArgumentException("EFI vars raw size ($len) exceeds pflash capacity ($PFLASH_TOTAL_BYTES)"))
                }
                RandomAccessFile(rawFile, "rw").use { raf ->
                    raf.setLength(PFLASH_TOTAL_BYTES)
                }
                Result.success(PFLASH_TOTAL_BYTES)
            } catch (t: Throwable) {
                Result.failure(t)
            }
        }

        fun validateEfiVarsHeader(header: ByteArray, readLen: Int, totalSize: Long): AndroidComponentValidation {
            if (isQcow2Header(header, readLen)) {
                val buf = ByteBuffer.wrap(header, 0, readLen).order(ByteOrder.BIG_ENDIAN)
                val version = buf.getInt(4)
                val virtualSize = buf.getLong(24)
                if ((version == 2 || version == 3) && virtualSize >= MIN_EFI_VARS_BYTES && virtualSize <= PFLASH_TOTAL_BYTES) {
                    return AndroidComponentValidation(
                        valid = true,
                        detectedFormat = "UEFI PFlash Vars QCOW2 v$version (${DiskImageManager.formatBytes(totalSize)})"
                    )
                }
                return AndroidComponentValidation(
                    valid = false,
                    detectedFormat = "Invalid QCOW2 EFI vars",
                    reason = "QCOW2 efi_vars.fd has invalid version=$version or virtualSize=$virtualSize."
                )
            }
            return validateEfiVarsSize(totalSize)
        }

        /**
         * Pure Android libsparse (simg2img) decompressor converting 0x3AFF26ED sparse images into raw ext4/EROFS/GPT images.
         */
        fun convertSparseToRaw(
            sparseFile: File,
            rawOutFile: File,
            availableFreeBytes: Long? = null,
            progress: ((Long, Long) -> Unit)? = null
        ): Result<Long> {
            return try {
                FileInputStream(sparseFile).use { fis ->
                    val bis = BufferedInputStream(fis, 131072)
                    val fileHdr = ByteArray(28)
                    var readHdr = 0
                    while (readHdr < 28) {
                        val n = bis.read(fileHdr, readHdr, 28 - readHdr)
                        if (n <= 0) break
                        readHdr += n
                    }
                    if (!isAndroidSparseHeader(fileHdr, readHdr)) {
                        return Result.failure(IllegalArgumentException("Not an Android sparse image"))
                    }
                    val bb = ByteBuffer.wrap(fileHdr).order(ByteOrder.LITTLE_ENDIAN)
                    val magic = bb.getInt(0)
                    val major = bb.getShort(4).toInt() and 0xFFFF
                    val minor = bb.getShort(6).toInt() and 0xFFFF
                    val fileHdrSz = bb.getShort(8).toInt() and 0xFFFF
                    val chunkHdrSz = bb.getShort(10).toInt() and 0xFFFF
                    val blkSz = bb.getInt(12).toLong() and 0xFFFFFFFFL
                    val totalBlks = bb.getInt(16).toLong() and 0xFFFFFFFFL
                    val totalChunks = bb.getInt(20).toLong() and 0xFFFFFFFFL

                    if (magic != SPARSE_HEADER_MAGIC || major != 1 || fileHdrSz < 28 || chunkHdrSz < 12 || blkSz < 512L || (blkSz % 4L) != 0L) {
                        return Result.failure(IllegalStateException("Unsupported sparse header v$major.$minor blkSz=$blkSz"))
                    }
                    if (fileHdrSz > 28) {
                        skipExact(bis, (fileHdrSz - 28).toLong())
                    }

                    val expectedRawSize = totalBlks * blkSz
                    if (expectedRawSize <= 0L) {
                        return Result.failure(IllegalStateException("Sparse image reports 0 output bytes"))
                    }
                    if (availableFreeBytes != null && availableFreeBytes < expectedRawSize + MIN_FREE_SPACE_MARGIN_BYTES) {
                        return Result.failure(
                            IOException("Insufficient storage for unpacked raw image: need ${DiskImageManager.formatBytes(expectedRawSize)}, free ${DiskImageManager.formatBytes(availableFreeBytes)}.")
                        )
                    }

                    if (rawOutFile.exists()) rawOutFile.delete()
                    RandomAccessFile(rawOutFile, "rw").use { raf ->
                        raf.setLength(expectedRawSize)
                        val chunkHdr = ByteArray(chunkHdrSz)
                        val copyBuf = ByteArray(131072)
                        var currentOutOffset = 0L

                        for (chunkIdx in 0L until totalChunks) {
                            readExact(bis, chunkHdr, chunkHdrSz)
                            val cbb = ByteBuffer.wrap(chunkHdr).order(ByteOrder.LITTLE_ENDIAN)
                            val chunkType = cbb.getShort(0).toInt() and 0xFFFF
                            val chunkBlks = cbb.getInt(4).toLong() and 0xFFFFFFFFL
                            val chunkTotalSz = cbb.getInt(8).toLong() and 0xFFFFFFFFL
                            val dataBytes = (chunkTotalSz - chunkHdrSz).coerceAtLeast(0L)
                            val outChunkBytes = chunkBlks * blkSz

                            when (chunkType) {
                                CHUNK_TYPE_RAW -> {
                                    if (dataBytes != outChunkBytes) {
                                        return Result.failure(IllegalStateException("Sparse RAW chunk size mismatch ($dataBytes != $outChunkBytes)"))
                                    }
                                    raf.seek(currentOutOffset)
                                    var rem = dataBytes
                                    while (rem > 0L) {
                                        val want = minOf(rem, copyBuf.size.toLong()).toInt()
                                        readExact(bis, copyBuf, want)
                                        raf.write(copyBuf, 0, want)
                                        rem -= want
                                    }
                                    currentOutOffset += outChunkBytes
                                }
                                CHUNK_TYPE_FILL -> {
                                    if (dataBytes != 4L) {
                                        return Result.failure(IllegalStateException("Sparse FILL chunk invalid payload size $dataBytes"))
                                    }
                                    val fillBytes = ByteArray(4)
                                    readExact(bis, fillBytes, 4)
                                    val isZero = fillBytes[0] == 0.toByte() && fillBytes[1] == 0.toByte() &&
                                        fillBytes[2] == 0.toByte() && fillBytes[3] == 0.toByte()
                                    if (!isZero) {
                                        raf.seek(currentOutOffset)
                                        val fillBlock = ByteArray(minOf(65536L, outChunkBytes).toInt())
                                        for (i in fillBlock.indices step 4) {
                                            fillBlock[i] = fillBytes[0]
                                            if (i + 1 < fillBlock.size) fillBlock[i + 1] = fillBytes[1]
                                            if (i + 2 < fillBlock.size) fillBlock[i + 2] = fillBytes[2]
                                            if (i + 3 < fillBlock.size) fillBlock[i + 3] = fillBytes[3]
                                        }
                                        var rem = outChunkBytes
                                        while (rem > 0L) {
                                            val w = minOf(rem, fillBlock.size.toLong()).toInt()
                                            raf.write(fillBlock, 0, w)
                                            rem -= w
                                        }
                                    }
                                    currentOutOffset += outChunkBytes
                                }
                                CHUNK_TYPE_DONT_CARE -> {
                                    if (dataBytes > 0L) skipExact(bis, dataBytes)
                                    currentOutOffset += outChunkBytes
                                }
                                CHUNK_TYPE_CRC32 -> {
                                    if (dataBytes > 0L) skipExact(bis, dataBytes)
                                }
                                else -> {
                                    return Result.failure(IllegalStateException("Unknown sparse chunk type 0x${chunkType.toString(16)}"))
                                }
                            }
                            progress?.invoke(currentOutOffset, expectedRawSize)
                        }
                        raf.fd.sync()
                    }
                    Result.success(expectedRawSize)
                }
            } catch (t: Throwable) {
                if (rawOutFile.exists()) rawOutFile.delete()
                Result.failure(t)
            }
        }

        fun decompressGzipFile(gzFile: File, outFile: File): Result<Long> {
            return try {
                if (outFile.exists()) outFile.delete()
                var totalWritten = 0L
                GZIPInputStream(BufferedInputStream(FileInputStream(gzFile), 65536)).use { gzis ->
                    FileOutputStream(outFile).use { fos ->
                        val buf = ByteArray(131072)
                        while (true) {
                            val n = gzis.read(buf)
                            if (n <= 0) break
                            fos.write(buf, 0, n)
                            totalWritten += n
                        }
                        fos.flush()
                        fos.fd.sync()
                    }
                }
                Result.success(totalWritten)
            } catch (t: Throwable) {
                if (outFile.exists()) outFile.delete()
                Result.failure(t)
            }
        }

        /**
         * Unpacks Android boot.img (header versions 0..4) into uncompressed ARM64 Image and optional ramdisk.img.
         */
        fun unpackBootImage(bootImgFile: File, outKernelFile: File, outRamdiskFile: File): Result<Pair<Boolean, Boolean>> {
            return try {
                RandomAccessFile(bootImgFile, "r").use { raf ->
                    if (raf.length() < 4096) {
                        return Result.failure(IllegalArgumentException("boot.img smaller than 4096 bytes"))
                    }
                    val hdr = ByteArray(64)
                    raf.readFully(hdr)
                    if (!isAndroidBootImgHeader(hdr, hdr.size)) {
                        return Result.failure(IllegalArgumentException("Missing ANDROID! magic"))
                    }
                    val bb = ByteBuffer.wrap(hdr).order(ByteOrder.LITTLE_ENDIAN)
                    val kernelSize = bb.getInt(8).toLong() and 0xFFFFFFFFL
                    val ramdiskSize: Long
                    val pageSize: Long
                    val headerVersion: Int

                    // Compare boot_img_hdr v3+ (offset 40 = header_version) vs v0..v2 (offset 44 = header_version)
                    val verV3Plus = bb.getInt(40)
                    val maybeOsOrRamdiskAddr = bb.getInt(16)
                    if (verV3Plus in 3..4 && bb.getInt(20) in 0..4096) {
                        headerVersion = verV3Plus
                        ramdiskSize = bb.getInt(12).toLong() and 0xFFFFFFFFL
                        pageSize = 4096L
                    } else {
                        headerVersion = bb.getInt(44)
                        ramdiskSize = bb.getInt(16).toLong() and 0xFFFFFFFFL
                        pageSize = (bb.getInt(36).toLong() and 0xFFFFFFFFL).let { if (it in 2048..65536) it else 4096L }
                    }
                    if (kernelSize <= 0L) {
                        return Result.failure(
                            IllegalStateException("boot.img (v$headerVersion, hdr16=$maybeOsOrRamdiskAddr) contains kernelSize=0 (init_boot/vendor_boot cannot supply -kernel alone).")
                        )
                    }

                    fun alignUp(v: Long, align: Long): Long = ((v + align - 1L) / align) * align
                    val kernelOffset = pageSize
                    val ramdiskOffset = alignUp(kernelOffset + kernelSize, pageSize)
                    if (kernelOffset + kernelSize > raf.length()) {
                        return Result.failure(IllegalStateException("Truncated boot.img: kernel extends past EOF"))
                    }

                    val rawKernelTmp = File(outKernelFile.parentFile, "${outKernelFile.name}.extracted")
                    raf.seek(kernelOffset)
                    copyRafBytes(raf, rawKernelTmp, kernelSize)

                    val kHdr = ByteArray(64)
                    val kRead = FileInputStream(rawKernelTmp).use { it.read(kHdr) }
                    if (isGzipHeader(kHdr, kRead)) {
                        val gunzip = decompressGzipFile(rawKernelTmp, outKernelFile)
                        rawKernelTmp.delete()
                        if (gunzip.isFailure) return Result.failure(gunzip.exceptionOrNull()!!)
                    } else {
                        if (outKernelFile.exists()) outKernelFile.delete()
                        if (!rawKernelTmp.renameTo(outKernelFile)) {
                            rawKernelTmp.delete()
                            return Result.failure(IOException("Failed saving unpacked kernel"))
                        }
                    }

                    var hasRamdisk = false
                    if (ramdiskSize > 0L && ramdiskOffset + ramdiskSize <= raf.length()) {
                        raf.seek(ramdiskOffset)
                        copyRafBytes(raf, outRamdiskFile, ramdiskSize)
                        hasRamdisk = true
                    }
                    Result.success(true to hasRamdisk)
                }
            } catch (t: Throwable) {
                Result.failure(t)
            }
        }

        private fun readExact(stream: BufferedInputStream, dst: ByteArray, len: Int) {
            var off = 0
            while (off < len) {
                val n = stream.read(dst, off, len - off)
                if (n <= 0) throw IOException("Unexpected EOF while decoding sparse image (read $off / $len)")
                off += n
            }
        }

        private fun skipExact(stream: BufferedInputStream, count: Long) {
            var rem = count
            val scratch = ByteArray(8192)
            while (rem > 0L) {
                val n = stream.read(scratch, 0, minOf(rem, scratch.size.toLong()).toInt())
                if (n <= 0) throw IOException("Unexpected EOF while skipping sparse header padding")
                rem -= n
            }
        }

        private fun copyRafBytes(raf: RandomAccessFile, outFile: File, length: Long) {
            if (outFile.exists()) outFile.delete()
            FileOutputStream(outFile).use { fos ->
                val buf = ByteArray(131072)
                var rem = length
                while (rem > 0L) {
                    val n = raf.read(buf, 0, minOf(rem, buf.size.toLong()).toInt())
                    if (n <= 0) throw IOException("Unexpected EOF copying $length bytes from boot.img")
                    fos.write(buf, 0, n)
                    rem -= n
                }
                fos.flush()
                fos.fd.sync()
            }
        }

        fun validateExtractedBundleCompleteness(componentTypes: Collection<AndroidComponentType>): Result<AndroidBootProfile> {
            val distinct = componentTypes.toSet()
            return when {
                distinct.contains(AndroidComponentType.UEFI_SYSTEM_DISK) ->
                    Result.success(AndroidBootProfile.UEFI_DISK)
                distinct.contains(AndroidComponentType.KERNEL) && distinct.contains(AndroidComponentType.SYSTEM) ->
                    Result.success(AndroidBootProfile.DIRECT_KERNEL)
                distinct.contains(AndroidComponentType.KERNEL) ->
                    Result.failure(
                        IllegalStateException(
                            "Incomplete Direct Kernel bundle: found ARM64 Image but missing system.img."
                        )
                    )
                distinct.contains(AndroidComponentType.SYSTEM) ->
                    Result.failure(
                        IllegalStateException(
                            "Incomplete Direct Kernel bundle: found system.img but missing ARM64 Image (or UEFI vda.qcow2)."
                        )
                    )
                else ->
                    Result.failure(
                        IllegalStateException(
                            "Incomplete Android bundle: expected bootable vda.qcow2 (LineageOS UEFI) or both Image + system.img."
                        )
                    )
            }
        }

        fun formatFilesShortStatus(
            readiness: AndroidReadinessReport?,
            isDownloading: Boolean = false,
            isVerifying: Boolean = false,
            isImporting: Boolean = false,
            isInitializingUserdata: Boolean = false
        ): String {
            return when {
                isDownloading -> "Downloading Android guest files..."
                isVerifying || isImporting || readiness?.state == AndroidReadinessState.VERIFYING_FILES ->
                    "Verifying Android system files..."
                isInitializingUserdata -> "Initializing persistent storage..."
                readiness == null -> "Checking Android guest files..."
                readiness.state == AndroidReadinessState.READY_TO_BOOT ->
                    "System files ready (${readiness.importedFiles.size} verified)"
                readiness.state == AndroidReadinessState.USERDATA_REQUIRED ->
                    "OS ready — initialize Userdata (userdata.qcow2) in Setup"
                readiness.state == AndroidReadinessState.INCOMPATIBLE_FILES ->
                    readiness.incompatibleReasons.firstOrNull() ?: "Incompatible guest files"
                else -> {
                    val hasUefiDisk = readiness.uefiSystemDisk.valid
                    val hasEfiVars = readiness.efiVars.valid
                    val hasKernel = readiness.kernel.valid
                    val hasSystem = readiness.systemDisk.valid
                    val hasVendor = readiness.vendorDisk.valid
                    val hasRamdisk = readiness.initrd.valid
                    val hasDtb = readiness.dtb.valid
                    val hasUserdata = readiness.userdataDisk.valid

                    val anyUefi = hasUefiDisk || hasEfiVars
                    val anyDirect = hasKernel || hasSystem || hasVendor || hasRamdisk || hasDtb

                    when {
                        anyUefi && !hasUefiDisk -> {
                            val missing = buildList {
                                add("UEFI disk (vda.qcow2)")
                                if (!hasUserdata) add("userdata.qcow2")
                            }
                            "Missing bundle components: ${missing.joinToString(", ")}"
                        }
                        anyDirect -> {
                            val missingRequired = buildList {
                                if (!hasKernel) add("Kernel (Image)")
                                if (!hasSystem) add("System (system.img)")
                                if (!hasUserdata) add("userdata.qcow2")
                            }
                            val missingOptional = buildList {
                                if (!hasVendor) add("Vendor")
                                if (!hasRamdisk) add("Ramdisk")
                            }
                            val optSuffix = if (missingOptional.isNotEmpty()) {
                                "; optional: ${missingOptional.joinToString(", ")}"
                            } else {
                                ""
                            }
                            if (missingRequired.isNotEmpty()) {
                                "Missing ${missingRequired.joinToString(", ")}$optSuffix"
                            } else {
                                "Missing Android guest bundle or userdata.qcow2"
                            }
                        }
                        else -> {
                            val userdataNote = if (!hasUserdata) ", userdata.qcow2" else ""
                            "Missing Android bundle (vda.qcow2 or Kernel/System/Vendor/Ramdisk$userdataNote)"
                        }
                    }
                }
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
        val defaultUserdata = File(androidDir, USERDATA_DISK_FILENAME)
        val vdbUserdata = File(androidDir, "vdb.qcow2")
        val effectiveUserdata = if (!defaultUserdata.exists() && vdbUserdata.exists()) vdbUserdata else defaultUserdata
        return AndroidGuestPaths(
            baseDir = androidDir,
            kernelFile = File(androidDir, KERNEL_FILENAME),
            initrdFile = File(androidDir, INITRD_FILENAME),
            systemDiskFile = File(androidDir, SYSTEM_DISK_FILENAME),
            vendorDiskFile = File(androidDir, VENDOR_DISK_FILENAME),
            dtbFile = File(androidDir, DTB_FILENAME),
            uefiSystemDiskFile = File(androidDir, UEFI_SYSTEM_DISK_FILENAME),
            efiVarsFile = File(androidDir, EFI_VARS_FILENAME),
            userdataDiskFile = effectiveUserdata
        )
    }

    fun cleanupStaleStagingDirs() {
        if (!androidDir.exists()) return
        androidDir.listFiles()?.forEach { child ->
            if (child.isDirectory && (child.name.startsWith("staging-") || child.name.startsWith("staging_"))) {
                child.deleteRecursively()
            }
        }
    }

    fun getPeakDownloadStorageRequirement(existingPartBytes: Long = 0L): Long {
        val remainingZip = (LINEAGE_QEMU_BUNDLE_SIZE_BYTES - existingPartBytes).coerceAtLeast(0L)
        return remainingZip + LINEAGE_QEMU_BUNDLE_UNCOMPRESSED_BYTES + DYNAMIC_SAFETY_MARGIN_BYTES
    }

    fun checkDownloadStorageAdequate(): Pair<Boolean, String> {
        val paths = getPaths()
        val partFile = File(downloadsDir, "$LINEAGE_QEMU_BUNDLE_FILENAME.downloading.part")
        val existing = if (partFile.exists()) partFile.length() else 0L
        val free = try {
            StatFs(paths.baseDir.absolutePath).availableBytes
        } catch (_: Exception) {
            0L
        }
        val peakNeeded = getPeakDownloadStorageRequirement(existing)
        return if (free >= peakNeeded) {
            true to "Storage OK: ${DiskImageManager.formatBytes(free)} free (peak required: ${DiskImageManager.formatBytes(peakNeeded)})."
        } else {
            false to "Insufficient storage: ${DiskImageManager.formatBytes(free)} free, need at least ${DiskImageManager.formatBytes(peakNeeded)} peak for download + extraction."
        }
    }

    fun alignRawEfiVarsToPflashSize(rawFile: File): Result<Long> {
        return Companion.alignRawEfiVarsToPflashSize(rawFile)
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
            AndroidComponentType.SYSTEM,
            AndroidComponentType.VENDOR,
            AndroidComponentType.UEFI_SYSTEM_DISK -> {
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
            AndroidComponentType.USERDATA -> {
                val qCheck = diskManager.validateQcow2File(file)
                if (qCheck.valid) {
                    AndroidComponentValidation(true, "QCOW2 v${qCheck.version} (${DiskImageManager.formatBytes(qCheck.virtualSizeBytes)})")
                } else {
                    AndroidComponentValidation(false, "Corrupted Userdata QCOW2", qCheck.errorMessage)
                }
            }
            AndroidComponentType.DTB -> validateDtbHeader(header, readLen, total)
            AndroidComponentType.EFI_VARS -> {
                if (isQcow2Header(header, readLen)) {
                    val qCheck = diskManager.validateQcow2File(file)
                    if (qCheck.valid && qCheck.virtualSizeBytes >= MIN_EFI_VARS_BYTES && qCheck.virtualSizeBytes <= PFLASH_TOTAL_BYTES) {
                        AndroidComponentValidation(true, "UEFI PFlash Vars QCOW2 v${qCheck.version} (${DiskImageManager.formatBytes(total)})")
                    } else {
                        AndroidComponentValidation(false, "Corrupted QCOW2 EFI vars", qCheck.errorMessage ?: "Invalid QCOW2 efi_vars.fd")
                    }
                } else {
                    validateEfiVarsSize(total)
                }
            }
        }
    }

    fun evaluateReadiness(): AndroidReadinessReport {
        cleanupStaleStagingDirs()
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
        val dtbStatus = inspect("Device Tree (Optional)", paths.dtbFile, AndroidComponentType.DTB, "Custom QEMU FDT blob")
        val uefiSystemStatus = inspect("LineageOS UEFI Disk (vda.qcow2)", paths.uefiSystemDiskFile, AndroidComponentType.UEFI_SYSTEM_DISK, "LineageOS 24.0 ARM64 bootable GPT/QCOW2 disk")
        val efiVarsStatus = inspect("UEFI Vars (efi_vars.fd)", paths.efiVarsFile, AndroidComponentType.EFI_VARS, "UEFI NVRAM variables for pflash unit 1")
        val userdataStatus = inspect("Userdata (Persistent)", paths.userdataDiskFile, null, "Persistent QCOW2 storage (${USERDATA_DISK_FILENAME})")

        val incompatibleReasons = mutableListOf<String>()
        listOf(
            kernelStatus, initrdStatus, systemStatus, vendorStatus, dtbStatus,
            uefiSystemStatus, efiVarsStatus, userdataStatus
        ).forEach { st ->
            if (st.exists && !st.valid && !st.validationError.isNullOrBlank()) {
                incompatibleReasons += "${st.name}: ${st.validationError}"
            }
        }

        // Guard: ensure userdata does not alias Ubuntu's disk path
        val ubuntuDiskPath = File(diskManager.getDefaultDiskPath()).canonicalPath
        if (userdataStatus.exists && paths.userdataDiskFile.canonicalPath == ubuntuDiskPath) {
            incompatibleReasons += "Userdata path cannot match Ubuntu Server disk."
        }

        val uefiProfileValid = uefiSystemStatus.valid &&
            (!efiVarsStatus.exists || efiVarsStatus.valid)
        val directKernelProfileValid = kernelStatus.valid &&
            systemStatus.valid &&
            (!initrdStatus.exists || initrdStatus.valid) &&
            (!vendorStatus.exists || vendorStatus.valid) &&
            (!dtbStatus.exists || dtbStatus.valid)

        val bootProfile = when {
            uefiProfileValid -> AndroidBootProfile.UEFI_DISK
            directKernelProfileValid -> AndroidBootProfile.DIRECT_KERNEL
            else -> AndroidBootProfile.NONE
        }

        val importedFiles = buildList {
            listOf(uefiSystemStatus, efiVarsStatus, kernelStatus, systemStatus, initrdStatus, vendorStatus, dtbStatus, userdataStatus)
                .filter { it.exists && it.valid }
                .forEach { add("${it.file.name} (${it.detectedFormat}, ${DiskImageManager.formatBytes(it.sizeBytes)})") }
        }

        val missingFiles = buildList {
            if (bootProfile == AndroidBootProfile.UEFI_DISK) {
                if (!efiVarsStatus.exists) add("efi_vars.fd (recommended from bundle)")
                if (!userdataStatus.exists) add("${USERDATA_DISK_FILENAME} (Initialize Userdata)")
            } else if (bootProfile == AndroidBootProfile.DIRECT_KERNEL) {
                if (!userdataStatus.exists) add("${USERDATA_DISK_FILENAME} (Initialize Userdata)")
            } else {
                add("Either ${UEFI_SYSTEM_DISK_FILENAME} (LineageOS 24.0 Bundle) OR (${KERNEL_FILENAME} + ${SYSTEM_DISK_FILENAME})")
                if (!userdataStatus.exists) add(USERDATA_DISK_FILENAME)
            }
        }

        val mandatoryPresent = uefiSystemStatus.exists || (kernelStatus.exists && systemStatus.exists)
        val isBootable = (bootProfile != AndroidBootProfile.NONE) && userdataStatus.valid && incompatibleReasons.isEmpty()

        val state = when {
            incompatibleReasons.isNotEmpty() -> AndroidReadinessState.INCOMPATIBLE_FILES
            bootProfile == AndroidBootProfile.NONE || !mandatoryPresent -> AndroidReadinessState.MISSING_FILES
            !userdataStatus.valid -> AndroidReadinessState.USERDATA_REQUIRED
            isBootable -> AndroidReadinessState.READY_TO_BOOT
            else -> AndroidReadinessState.MISSING_FILES
        }

        val summary = when (state) {
            AndroidReadinessState.READY_TO_BOOT -> when (bootProfile) {
                AndroidBootProfile.UEFI_DISK ->
                    "System ready (${bootProfile.displayName}): ${uefiSystemStatus.detectedFormat}, Userdata (${userdataStatus.detectedFormat})."
                else ->
                    "System ready (${bootProfile.displayName}): ${kernelStatus.detectedFormat}, ${systemStatus.detectedFormat}, Userdata (${userdataStatus.detectedFormat})."
            }
            AndroidReadinessState.INCOMPATIBLE_FILES ->
                "Incompatible Android files: ${incompatibleReasons.first()}"
            AndroidReadinessState.USERDATA_REQUIRED ->
                "Verified ${bootProfile.displayName}. Tap 'Initialize Userdata' to format persistent QCOW2 storage."
            AndroidReadinessState.VERIFYING_FILES ->
                "Verifying Android bundle signatures..."
            AndroidReadinessState.MISSING_FILES ->
                "System files missing. Tap 'Download Android Guest Bundle' (LineageOS 24.0 QEMU ARM64) or 'Import Android Guest Bundle'."
        }

        return AndroidReadinessReport(
            bootProfile = bootProfile,
            kernel = kernelStatus,
            initrd = initrdStatus,
            systemDisk = systemStatus,
            vendorDisk = vendorStatus,
            dtb = dtbStatus,
            uefiSystemDisk = uefiSystemStatus,
            efiVars = efiVarsStatus,
            userdataDisk = userdataStatus,
            importedFiles = importedFiles,
            missingFiles = missingFiles,
            state = state,
            isBootable = isBootable,
            incompatibleReasons = incompatibleReasons,
            summary = summary
        )
    }

    fun initUserdataDisk(engine: GuestVmEngine, sizeGb: Int = DEFAULT_USERDATA_SIZE_GB): Pair<Boolean, String> {
        val effectiveSizeGb = sizeGb.coerceIn(2, MAX_USERDATA_SIZE_GB)
        val paths = getPaths()
        val ubuntuDiskCanonical = File(diskManager.getDefaultDiskPath()).canonicalPath
        if (paths.userdataDiskFile.canonicalPath == ubuntuDiskCanonical) {
            return false to "Refusing to modify Ubuntu disk path as Android userdata."
        }

        val readiness = evaluateReadiness()
        if (readiness.bootProfile == AndroidBootProfile.NONE) {
            return false to "Verify compatible Android system files first (LineageOS vda.qcow2 or ARM64 Image + system.img) before initializing userdata."
        }

        // Preserve valid existing userdata without wiping apps/settings
        if (paths.userdataDiskFile.exists()) {
            val validation = diskManager.validateQcow2File(paths.userdataDiskFile)
            if (validation.valid) {
                return true to "Existing persistent userdata QCOW2 preserved (${DiskImageManager.formatBytes(paths.userdataDiskFile.length())}, virtual ${DiskImageManager.formatBytes(validation.virtualSizeBytes)})."
            }
            paths.userdataDiskFile.delete()
        }

        val freeBytes = StatFs(paths.baseDir.absolutePath).availableBytes
        if (freeBytes < MIN_FREE_SPACE_MARGIN_BYTES) {
            return false to "Insufficient free storage (${DiskImageManager.formatBytes(freeBytes)} available; need at least 32 MB free for sparse QCOW2 metadata)."
        }

        val (created, msg) = engine.createDiskImage(paths.userdataDiskFile.absolutePath, effectiveSizeGb)
        if (!created) {
            if (paths.userdataDiskFile.exists()) paths.userdataDiskFile.delete()
            return false to "qemu-img failed creating userdata.qcow2: $msg"
        }

        val postCheck = diskManager.validateQcow2File(paths.userdataDiskFile)
        return if (postCheck.valid) {
            true to "Created sparse persistent ${effectiveSizeGb}GB QCOW2 userdata (${DiskImageManager.formatBytes(paths.userdataDiskFile.length())} allocated)."
        } else {
            paths.userdataDiskFile.delete()
            false to "Created userdata failed QCOW2 verification: ${postCheck.errorMessage}"
        }
    }

    private fun normalizeAndValidateStagedComponent(
        stagedRawFile: File,
        targetType: AndroidComponentType,
        stagingDir: File,
        listener: DiskImportListener?
    ): Result<List<Pair<AndroidComponentType, File>>> {
        val hdr = ByteArray(2048)
        val readLen = FileInputStream(stagedRawFile).use { fis ->
            var acc = 0
            while (acc < hdr.size) {
                val n = fis.read(hdr, acc, hdr.size - acc)
                if (n <= 0) break
                acc += n
            }
            acc
        }

        val results = mutableListOf<Pair<AndroidComponentType, File>>()

        // 1. Handle Android boot.img ("ANDROID!") cleanly by extracting raw Image & optional ramdisk.img
        if ((targetType == AndroidComponentType.KERNEL || targetType == AndroidComponentType.INITRD) &&
            isAndroidBootImgHeader(hdr, readLen)
        ) {
            val kOut = File(stagingDir, KERNEL_FILENAME)
            val rOut = File(stagingDir, INITRD_FILENAME)
            val unpacked = unpackBootImage(stagedRawFile, kOut, rOut)
            if (unpacked.isFailure) {
                return Result.failure(unpacked.exceptionOrNull()!!)
            }
            val (_, hasRamdisk) = unpacked.getOrThrow()
            val kVal = validateComponentFile(kOut, AndroidComponentType.KERNEL)
            if (!kVal.valid) {
                return Result.failure(IllegalStateException("Extracted kernel from boot.img is invalid: ${kVal.reason}"))
            }
            results += AndroidComponentType.KERNEL to kOut
            if (hasRamdisk) {
                val rVal = validateComponentFile(rOut, AndroidComponentType.INITRD)
                if (!rVal.valid) {
                    return Result.failure(IllegalStateException("Extracted ramdisk from boot.img is invalid: ${rVal.reason}"))
                }
                results += AndroidComponentType.INITRD to rOut
            }
            return Result.success(results)
        }

        // 2. Handle gzipped ARM64 kernel (Image.gz)
        if (targetType == AndroidComponentType.KERNEL && isGzipHeader(hdr, readLen)) {
            val gunzipOut = File(stagingDir, KERNEL_FILENAME)
            val gzRes = decompressGzipFile(stagedRawFile, gunzipOut)
            if (gzRes.isFailure) {
                return Result.failure(gzRes.exceptionOrNull()!!)
            }
            val kVal = validateComponentFile(gunzipOut, AndroidComponentType.KERNEL)
            if (!kVal.valid) {
                return Result.failure(IllegalStateException("Decompressed Image.gz invalid: ${kVal.reason}"))
            }
            results += AndroidComponentType.KERNEL to gunzipOut
            return Result.success(results)
        }

        // 3. Handle Android Sparse Image (0x3AFF26ED) for system.img / vendor.img via pure simg2img decoder
        if ((targetType == AndroidComponentType.SYSTEM || targetType == AndroidComponentType.VENDOR) &&
            isAndroidSparseHeader(hdr, readLen)
        ) {
            val rawOut = File(stagingDir, "${targetType.fileName}.raw")
            val avail = StatFs(stagingDir.absolutePath).availableBytes
            val sparseRes = convertSparseToRaw(stagedRawFile, rawOut, avail) { done, total ->
                listener?.onProgress("simg2img ${targetType.fileName}", done, total)
            }
            if (sparseRes.isFailure) {
                return Result.failure(sparseRes.exceptionOrNull()!!)
            }
            val pVal = validateComponentFile(rawOut, targetType)
            if (!pVal.valid) {
                rawOut.delete()
                return Result.failure(IllegalStateException("Unpacked ${targetType.fileName} failed validation: ${pVal.reason}"))
            }
            results += targetType to rawOut
            return Result.success(results)
        }

        // 4. Direct raw validation
        val directVal = validateComponentFile(stagedRawFile, targetType)
        if (!directVal.valid) {
            return Result.failure(
                IllegalStateException("Incompatible ${targetType.displayName}: ${directVal.reason ?: directVal.detectedFormat}")
            )
        }
        val finalStaged = File(stagingDir, targetType.fileName)
        if (stagedRawFile.canonicalPath != finalStaged.canonicalPath) {
            if (finalStaged.exists()) finalStaged.delete()
            if (!stagedRawFile.renameTo(finalStaged)) {
                return Result.failure(IOException("Failed staging ${targetType.fileName}"))
            }
        }
        results += targetType to finalStaged
        return Result.success(results)
    }

    private fun destinationForType(paths: AndroidGuestPaths, type: AndroidComponentType): File = when (type) {
        AndroidComponentType.KERNEL -> paths.kernelFile
        AndroidComponentType.INITRD -> paths.initrdFile
        AndroidComponentType.SYSTEM -> paths.systemDiskFile
        AndroidComponentType.VENDOR -> paths.vendorDiskFile
        AndroidComponentType.DTB -> paths.dtbFile
        AndroidComponentType.UEFI_SYSTEM_DISK -> paths.uefiSystemDiskFile
        AndroidComponentType.EFI_VARS -> paths.efiVarsFile
        AndroidComponentType.USERDATA -> paths.userdataDiskFile
    }

    private fun extractAndStageZipBundle(
        zipFile: File,
        stagingDir: File,
        listener: DiskImportListener?
    ): Result<List<Pair<AndroidComponentType, File>>> {
        val extracted = mutableListOf<Pair<AndroidComponentType, File>>()
        var preserveUserdataCandidate: File? = null

        return try {
            ZipInputStream(BufferedInputStream(FileInputStream(zipFile), 131072)).use { zis ->
                val buf = ByteArray(131072)
                while (true) {
                    val entry = zis.nextEntry ?: break
                    if (entry.isDirectory) {
                        zis.closeEntry()
                        continue
                    }
                    val rawEntryName = entry.name
                    val safeNameRes = validateZipEntryPath(rawEntryName)
                    if (safeNameRes.isFailure) {
                        zis.closeEntry()
                        return Result.failure(safeNameRes.exceptionOrNull()!!)
                    }
                    val baseName = safeNameRes.getOrNull()
                    if (baseName == null) {
                        zis.closeEntry()
                        continue
                    }
                    val lower = baseName.lowercase(Locale.US)

                    // vdb.qcow2 in LineageOS UTM bundle IS the empty-16G QCOW2 /data disk; map cleanly to userdata.qcow2
                    val isUserdataVdb = (lower == "vdb.qcow2" || lower == "userdata.qcow2")
                    val mappedType = classifyFilename(baseName)
                    if (!isUserdataVdb && mappedType == null) {
                        zis.closeEntry()
                        continue
                    }

                    val expectedSize = entry.size
                    if (expectedSize > 0L) {
                        val avail = StatFs(stagingDir.absolutePath).availableBytes
                        if (avail < expectedSize + MIN_FREE_SPACE_MARGIN_BYTES) {
                            return Result.failure(IOException("Insufficient space to extract $baseName (${DiskImageManager.formatBytes(expectedSize)})."))
                        }
                    }

                    val outTmp = File(stagingDir, "$baseName.zippart")
                    val stagingCanonicalPrefix = stagingDir.canonicalPath.trimEnd(File.separatorChar) + File.separator
                    if (!outTmp.canonicalPath.startsWith(stagingCanonicalPrefix)) {
                        zis.closeEntry()
                        return Result.failure(SecurityException("Resolved path escapes staging directory: $rawEntryName"))
                    }
                    var copied = 0L
                    FileOutputStream(outTmp).use { fos ->
                        while (true) {
                            val n = zis.read(buf)
                            if (n <= 0) break
                            fos.write(buf, 0, n)
                            copied += n
                            listener?.onProgress(baseName, copied, expectedSize)
                        }
                        fos.flush()
                        fos.fd.sync()
                    }
                    zis.closeEntry()

                    if (isUserdataVdb) {
                        val qCheck = diskManager.validateQcow2File(outTmp)
                        if (!qCheck.valid) {
                            return Result.failure(IllegalStateException("Archive $baseName failed QCOW2 check: ${qCheck.errorMessage}"))
                        }
                        preserveUserdataCandidate = outTmp
                    } else if (mappedType != null) {
                        val normalized = normalizeAndValidateStagedComponent(outTmp, mappedType, stagingDir, listener)
                        if (outTmp.exists() && normalized.getOrNull()?.none { it.second.canonicalPath == outTmp.canonicalPath } == true) {
                            outTmp.delete()
                        }
                        if (normalized.isFailure) {
                            return Result.failure(normalized.exceptionOrNull()!!)
                        }
                        extracted += normalized.getOrThrow()
                    }
                }
            }

            val completeness = validateExtractedBundleCompleteness(extracted.map { it.first })
            if (completeness.isFailure) {
                return Result.failure(completeness.exceptionOrNull()!!)
            }

            // Commit atomically ONLY after all bundle entries passed validation (previous bundle stays untouched if any failed above)
            val paths = getPaths()
            preserveUserdataCandidate?.let { cand ->
                // Preserve existing persistent userdata.qcow2 (installed APKs & data); otherwise seed directly from bundle vdb.qcow2
                if (!paths.userdataDiskFile.exists() || !diskManager.validateQcow2File(paths.userdataDiskFile).valid) {
                    if (paths.userdataDiskFile.exists()) paths.userdataDiskFile.delete()
                    if (!cand.renameTo(paths.userdataDiskFile)) {
                        return Result.failure(IOException("Unable to install ${paths.userdataDiskFile.name} from vdb.qcow2"))
                    }
                } else {
                    cand.delete()
                }
            }

            for ((type, stagedFile) in extracted) {
                val dest = destinationForType(paths, type)
                if (dest.exists() && !dest.delete()) {
                    return Result.failure(IOException("Unable to replace ${dest.name}"))
                }
                if (!stagedFile.renameTo(dest)) {
                    return Result.failure(IOException("Unable to commit ${dest.name}"))
                }
            }

            Result.success(extracted.map { it.first to destinationForType(paths, it.first) })
        } catch (t: Throwable) {
            Result.failure(t)
        }
    }

    fun importComponentFromUri(
        uri: Uri,
        type: AndroidComponentType,
        listener: DiskImportListener? = null,
        cancelled: AtomicBoolean? = null
    ): Result<File> {
        val paths = getPaths()
        val stagingDir = File(paths.baseDir, "staging-${System.currentTimeMillis()}")
        stagingDir.mkdirs()

        try {
            if (cancelled?.get() == true) {
                return Result.failure(IOException("Import cancelled by user"))
            }
            try {
                context.contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
            } catch (_: SecurityException) {
            } catch (_: UnsupportedOperationException) {
            }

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

            val tmpInput = File(stagingDir, "${type.fileName}.input")
            val input = resolver.openInputStream(uri)
                ?: return Result.failure(IllegalStateException("Could not open input stream for $uri"))

            input.use { inStream ->
                FileOutputStream(tmpInput).use { outStream ->
                    val buffer = ByteArray(131072)
                    var bytesCopied = 0L
                    var read: Int
                    while (inStream.read(buffer).also { read = it } != -1) {
                        if (cancelled?.get() == true) {
                            return Result.failure(IOException("Import cancelled by user"))
                        }
                        outStream.write(buffer, 0, read)
                        bytesCopied += read
                        listener?.onProgress(type.fileName, bytesCopied, totalBytes)
                    }
                    outStream.flush()
                    outStream.fd.sync()
                }
            }

            val hdr = ByteArray(8)
            val rHdr = FileInputStream(tmpInput).use { it.read(hdr) }
            if (isZipHeader(hdr, rHdr)) {
                val zipRes = extractAndStageZipBundle(tmpInput, stagingDir, listener)
                return if (zipRes.isSuccess) {
                    val primary = zipRes.getOrThrow().firstOrNull()?.second ?: paths.uefiSystemDiskFile
                    Result.success(primary)
                } else {
                    Result.failure(zipRes.exceptionOrNull()!!)
                }
            }

            val normalized = normalizeAndValidateStagedComponent(tmpInput, type, stagingDir, listener)
            if (normalized.isFailure) {
                return Result.failure(normalized.exceptionOrNull()!!)
            }
            val committed = mutableListOf<File>()
            for ((normType, stagedFile) in normalized.getOrThrow()) {
                val dest = destinationForType(paths, normType)
                if (dest.exists() && !dest.delete()) {
                    return Result.failure(IOException("Unable to replace ${dest.name}"))
                }
                if (!stagedFile.renameTo(dest)) {
                    return Result.failure(IOException("Failed moving verified file to ${dest.absolutePath}"))
                }
                committed += dest
            }
            return Result.success(committed.first())
        } catch (e: Exception) {
            return Result.failure(e)
        } finally {
            stagingDir.deleteRecursively()
        }
    }

    fun importBundleFromUris(
        uris: List<Uri>,
        listener: DiskImportListener? = null,
        cancelled: AtomicBoolean? = null
    ): AndroidBundleImportResult {
        val imported = mutableListOf<Pair<AndroidComponentType, String>>()
        val rejected = mutableListOf<Pair<String, String>>()
        val resolver = context.contentResolver
        val paths = getPaths()
        val looseStagingDir = File(paths.baseDir, "staging-bundle-${System.currentTimeMillis()}")
        looseStagingDir.mkdirs()

        val stagedLoose = mutableListOf<Triple<AndroidComponentType, File, String>>()
        var looseComponentFailed = false

        try {
            for (uri in uris) {
                if (cancelled?.get() == true) {
                    rejected += "Bundle Import" to "Import cancelled by user"
                    return AndroidBundleImportResult(imported, rejected)
                }
                try {
                    resolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
                } catch (_: SecurityException) {
                } catch (_: UnsupportedOperationException) {
                }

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

                val isNamedZip = fileName.lowercase(Locale.US).endsWith(".zip")
                val tmpInput = File(looseStagingDir, "${System.nanoTime()}-$fileName")
                var sniffedZip = isNamedZip

                try {
                    val stream = resolver.openInputStream(uri)
                        ?: throw IOException("Cannot read $fileName")
                    stream.use { inS ->
                        FileOutputStream(tmpInput).use { outS ->
                            val buf = ByteArray(131072)
                            var copied = 0L
                            var checkedMagic = false
                            while (true) {
                                if (cancelled?.get() == true) {
                                    throw IOException("Import cancelled by user")
                                }
                                val n = inS.read(buf)
                                if (n < 0) break
                                if (!checkedMagic && n >= 4) {
                                    checkedMagic = true
                                    if (isZipHeader(buf, n)) sniffedZip = true
                                }
                                outS.write(buf, 0, n)
                                copied += n
                                listener?.onProgress(fileName, copied, -1L)
                            }
                            outS.flush()
                            outS.fd.sync()
                        }
                    }

                    if (sniffedZip) {
                        val zipStagingDir = File(looseStagingDir, "zip-${System.nanoTime()}").apply { mkdirs() }
                        val zRes = extractAndStageZipBundle(tmpInput, zipStagingDir, listener)
                        tmpInput.delete()
                        zipStagingDir.deleteRecursively()
                        if (zRes.isSuccess) {
                            zRes.getOrThrow().forEach { (type, dest) ->
                                val v = validateComponentFile(dest, type)
                                imported += type to "${dest.name} (${v.detectedFormat})"
                            }
                        } else {
                            rejected += fileName to (zRes.exceptionOrNull()?.message ?: "Invalid Android ZIP bundle")
                        }
                        continue
                    }

                    val type = classifyFilename(fileName)
                    if (type == null) {
                        tmpInput.delete()
                        rejected += fileName to "Unrecognized Android filename (expected UTM-VM-*.zip, vda.qcow2, efi_vars.fd, Image/boot.img, ramdisk.img, system.img, vendor.img, or *.dtb)."
                        continue
                    }

                    val normalized = normalizeAndValidateStagedComponent(tmpInput, type, looseStagingDir, listener)
                    if (tmpInput.exists() && normalized.getOrNull()?.none { it.second.canonicalPath == tmpInput.canonicalPath } == true) {
                        tmpInput.delete()
                    }
                    if (normalized.isSuccess) {
                        normalized.getOrThrow().forEach { (normType, stagedFile) ->
                            stagedLoose += Triple(normType, stagedFile, fileName)
                        }
                    } else {
                        looseComponentFailed = true
                        rejected += fileName to (normalized.exceptionOrNull()?.message ?: "Validation failed")
                    }
                } catch (e: Exception) {
                    tmpInput.delete()
                    looseComponentFailed = true
                    rejected += fileName to (e.message ?: "Import failed")
                }
            }

            if (stagedLoose.isNotEmpty()) {
                val completeness = validateExtractedBundleCompleteness(stagedLoose.map { it.first })
                if (looseComponentFailed) {
                    rejected += "Bundle Selection" to "Aborted loose bundle commit because one or more selected components failed validation. Existing system files were preserved."
                } else if (completeness.isFailure) {
                    val names = stagedLoose.joinToString(", ") { it.third }
                    rejected += names to "${completeness.exceptionOrNull()?.message} Select a complete .zip bundle, vda.qcow2, or both Image + system.img (use Advanced Importers for individual files)."
                } else {
                    for ((normType, stagedFile, origName) in stagedLoose) {
                        val dest = destinationForType(paths, normType)
                        if (normType == AndroidComponentType.USERDATA &&
                            dest.exists() &&
                            diskManager.validateQcow2File(dest).valid
                        ) {
                            stagedFile.delete()
                            imported += normType to "$origName -> ${dest.name} (Preserved existing userdata)"
                            continue
                        }
                        if (dest.exists() && !dest.delete()) {
                            throw IOException("Unable to replace ${dest.name}")
                        }
                        if (!stagedFile.renameTo(dest)) {
                            throw IOException("Failed committing ${dest.name}")
                        }
                        val validation = validateComponentFile(dest, normType)
                        imported += normType to "$origName -> ${dest.name} (${validation.detectedFormat})"
                    }
                }
            }
        } catch (t: Throwable) {
            rejected += "Bundle Commit" to (t.message ?: "Failed committing Android bundle")
        } finally {
            looseStagingDir.deleteRecursively()
        }
        return AndroidBundleImportResult(imported, rejected)
    }

    /**
     * Downloads, verifies official GitHub SHA-256, extracts, and validates the verified
     * LineageOS 24.0 QEMU ARM64 bundle (v2026.11.29) without touching prior valid files on failure.
     */
    fun downloadVerifiedLineageBundle(
        listener: UbuntuDownloadListener,
        pauseRequested: AtomicBoolean,
        cancelRequested: AtomicBoolean
    ): AndroidBundleDownloadOutcome {
        if (!downloadsDir.exists() && !downloadsDir.mkdirs()) {
            return AndroidBundleDownloadOutcome.Failed("Cannot create download directory")
        }
        val paths = getPaths()
        val partFile = File(downloadsDir, "$LINEAGE_QEMU_BUNDLE_FILENAME.downloading.part")
        val stagingDir = File(paths.baseDir, "staging-dl-${System.currentTimeMillis()}")
        listener.onProgress(DownloadProgress(DownloadPhase.FETCHING_METADATA, 0L, LINEAGE_QEMU_BUNDLE_SIZE_BYTES, 0L, -1L))

        var conn: HttpURLConnection? = null
        try {
            var existingBytes = if (partFile.exists() && partFile.length() > 0L && partFile.length() < LINEAGE_QEMU_BUNDLE_SIZE_BYTES) {
                partFile.length()
            } else {
                if (partFile.exists()) partFile.delete()
                0L
            }

            val freeBytes = StatFs(paths.baseDir.absolutePath).availableBytes
            val peakNeeded = getPeakDownloadStorageRequirement(existingBytes)
            if (freeBytes < peakNeeded) {
                return AndroidBundleDownloadOutcome.Failed(
                    "Insufficient storage space (${DiskImageManager.formatBytes(freeBytes)} free; need ${DiskImageManager.formatBytes(peakNeeded)} peak for download + unzip)."
                )
            }

            conn = (URL(LINEAGE_QEMU_BUNDLE_URL).openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 25_000
                readTimeout = 30_000
                instanceFollowRedirects = true
                setRequestProperty("Accept-Encoding", "identity")
                if (existingBytes > 0L) {
                    setRequestProperty("Range", "bytes=$existingBytes-")
                }
            }

            val code = conn.responseCode
            val appendMode = (code == HttpURLConnection.HTTP_PARTIAL && existingBytes > 0L)
            if (code != HttpURLConnection.HTTP_OK && code != HttpURLConnection.HTTP_PARTIAL) {
                return AndroidBundleDownloadOutcome.Failed("GitHub Release server returned HTTP $code")
            }
            if (!appendMode) existingBytes = 0L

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
                            return AndroidBundleDownloadOutcome.Paused(downloaded, LINEAGE_QEMU_BUNDLE_SIZE_BYTES)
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
                        if (now - lastEmitMs >= 150L || downloaded >= LINEAGE_QEMU_BUNDLE_SIZE_BYTES) {
                            lastEmitMs = now
                            val spd = emaSpeed.toLong()
                            val eta = if (spd > 0L) ((LINEAGE_QEMU_BUNDLE_SIZE_BYTES - downloaded).coerceAtLeast(0L)) / spd else -1L
                            listener.onProgress(
                                DownloadProgress(DownloadPhase.DOWNLOADING, downloaded, LINEAGE_QEMU_BUNDLE_SIZE_BYTES, spd, eta)
                            )
                        }
                    }
                    output.flush()
                    output.fd.sync()
                }
            }

            if (partFile.length() != LINEAGE_QEMU_BUNDLE_SIZE_BYTES) {
                return AndroidBundleDownloadOutcome.Failed(
                    "Incomplete download size (${partFile.length()} / $LINEAGE_QEMU_BUNDLE_SIZE_BYTES bytes)."
                )
            }

            val digest = MessageDigest.getInstance("SHA-256")
            val hBuf = ByteArray(131072)
            var hashed = 0L
            FileInputStream(partFile).use { fis ->
                while (true) {
                    val n = fis.read(hBuf)
                    if (n <= 0) break
                    digest.update(hBuf, 0, n)
                    hashed += n
                    listener.onProgress(DownloadProgress(DownloadPhase.VERIFYING_SHA256, hashed, LINEAGE_QEMU_BUNDLE_SIZE_BYTES, 0L, -1L))
                }
            }
            val actualSha = digest.digest().joinToString("") { "%02x".format(it) }
            if (actualSha != LINEAGE_QEMU_BUNDLE_SHA256) {
                partFile.delete()
                return AndroidBundleDownloadOutcome.Failed(
                    "SHA-256 mismatch! Expected $LINEAGE_QEMU_BUNDLE_SHA256, got $actualSha"
                )
            }

            listener.onProgress(DownloadProgress(DownloadPhase.VERIFYING_QCOW2, 0L, LINEAGE_QEMU_BUNDLE_UNCOMPRESSED_BYTES, 0L, -1L))
            stagingDir.mkdirs()
            val extractRes = extractAndStageZipBundle(
                partFile,
                stagingDir,
                object : DiskImportListener {
                    override fun onProgress(fileName: String, bytesCopied: Long, totalBytes: Long) {
                        listener.onProgress(
                            DownloadProgress(DownloadPhase.VERIFYING_QCOW2, bytesCopied, totalBytes, 0L, -1L)
                        )
                    }
                }
            )
            if (extractRes.isFailure) {
                return AndroidBundleDownloadOutcome.Failed(
                    "Extracted bundle failed validation: ${extractRes.exceptionOrNull()?.message}"
                )
            }
            partFile.delete()
            val summaryItems = extractRes.getOrThrow().map { (t, f) ->
                t to "${f.name} (${DiskImageManager.formatBytes(f.length())})"
            }
            return AndroidBundleDownloadOutcome.BundleCompleted(summaryItems, actualSha, evaluateReadiness())
        } catch (t: Throwable) {
            if (cancelRequested.get()) {
                partFile.delete()
                return AndroidBundleDownloadOutcome.Cancelled
            }
            if (pauseRequested.get()) {
                return AndroidBundleDownloadOutcome.Paused(partFile.length(), LINEAGE_QEMU_BUNDLE_SIZE_BYTES)
            }
            return AndroidBundleDownloadOutcome.Failed(t.message ?: t::class.java.simpleName)
        } finally {
            stagingDir.deleteRecursively()
            conn?.disconnect()
        }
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
        val destFile = destinationForType(paths, type)
        val partFile = File(downloadsDir, "${type.fileName}.downloading.part")
        val stagingDir = File(paths.baseDir, "staging-dl-${System.currentTimeMillis()}")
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
            val safetyMargin = if (totalBytes >= 64L * 1024L * 1024L) DYNAMIC_SAFETY_MARGIN_BYTES else MIN_FREE_SPACE_MARGIN_BYTES
            if (totalBytes > 0L && freeBytes < (totalBytes - existingBytes) + safetyMargin) {
                return AndroidBundleDownloadOutcome.Failed(
                    "Insufficient storage space: ${DiskImageManager.formatBytes(freeBytes)} free, need ${DiskImageManager.formatBytes((totalBytes - existingBytes) + safetyMargin)}."
                )
            }
            if (totalBytes <= 0L && freeBytes < 256L * 1024L * 1024L) {
                return AndroidBundleDownloadOutcome.Failed(
                    "Insufficient storage space (${DiskImageManager.formatBytes(freeBytes)} free; need >= 256 MB when remote Content-Length is unknown)."
                )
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

            if (expectedTotal > 0L && partFile.length() != expectedTotal) {
                return AndroidBundleDownloadOutcome.Failed(
                    "Incomplete download size (${partFile.length()} / $expectedTotal bytes)."
                )
            }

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
            stagingDir.mkdirs()
            val normalized = normalizeAndValidateStagedComponent(partFile, type, stagingDir, null)
            if (normalized.isFailure) {
                partFile.delete()
                return AndroidBundleDownloadOutcome.Failed("Downloaded ${type.fileName} incompatible: ${normalized.exceptionOrNull()?.message}")
            }
            val committed = normalized.getOrThrow().first()
            val targetDest = destinationForType(paths, committed.first)
            if (targetDest.exists()) targetDest.delete()
            if (!committed.second.renameTo(targetDest)) {
                return AndroidBundleDownloadOutcome.Failed("Failed moving verified file to ${targetDest.absolutePath}")
            }
            partFile.delete()
            val v = validateComponentFile(targetDest, committed.first)
            return AndroidBundleDownloadOutcome.Completed(targetDest, committed.first, v.detectedFormat, actualSha)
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
            stagingDir.deleteRecursively()
            conn?.disconnect()
        }
    }
}
