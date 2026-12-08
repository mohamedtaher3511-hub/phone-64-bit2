package com.droidforge.virtualphone.vm

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import java.io.File
import java.io.InputStream
import java.io.OutputStream

data class AndroidGuestPaths(
    val baseDir: File,
    val kernelFile: File,
    val initrdFile: File,
    val systemDiskFile: File,
    val vendorDiskFile: File,
    val userdataDiskFile: File
)

data class AndroidComponentStatus(
    val name: String,
    val file: File,
    val exists: Boolean,
    val sizeBytes: Long,
    val description: String
)

data class AndroidReadinessReport(
    val kernel: AndroidComponentStatus,
    val initrd: AndroidComponentStatus,
    val systemDisk: AndroidComponentStatus,
    val vendorDisk: AndroidComponentStatus,
    val userdataDisk: AndroidComponentStatus,
    val isBootable: Boolean,
    val summary: String
)

enum class AndroidComponentType(val fileName: String, val displayName: String) {
    KERNEL("Image", "Android ARM64 Kernel (Image)"),
    INITRD("ramdisk.img", "Android Ramdisk (ramdisk.img)"),
    SYSTEM("system.img", "Android System (system.img)"),
    VENDOR("vendor.img", "Android Vendor (vendor.img)")
}

class AndroidGuestManager(private val context: Context) {
    companion object {
        const val ANDROID_SUBDIR = "android-guest"
        const val KERNEL_FILENAME = "Image"
        const val INITRD_FILENAME = "ramdisk.img"
        const val SYSTEM_DISK_FILENAME = "system.img"
        const val VENDOR_DISK_FILENAME = "vendor.img"
        const val USERDATA_DISK_FILENAME = "userdata.qcow2"

        const val DEFAULT_USERDATA_SIZE_GB = 8

        // Official AOSP & Cuttlefish reference endpoints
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
    }

    private val androidDir = File(context.filesDir, ANDROID_SUBDIR)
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
            userdataDiskFile = File(androidDir, USERDATA_DISK_FILENAME)
        )
    }

    fun evaluateReadiness(): AndroidReadinessReport {
        val paths = getPaths()

        val kernelStatus = AndroidComponentStatus(
            name = "Kernel (AArch64 virt)",
            file = paths.kernelFile,
            exists = paths.kernelFile.exists() && paths.kernelFile.length() > 0L,
            sizeBytes = if (paths.kernelFile.exists()) paths.kernelFile.length() else 0L,
            description = "AOSP GKI / VirtIO Linux AArch64 kernel (Image)"
        )

        val initrdStatus = AndroidComponentStatus(
            name = "Initrd (Android ramdisk)",
            file = paths.initrdFile,
            exists = paths.initrdFile.exists() && paths.initrdFile.length() > 0L,
            sizeBytes = if (paths.initrdFile.exists()) paths.initrdFile.length() else 0L,
            description = "Android second-stage initramfs (ramdisk.img)"
        )

        val systemStatus = AndroidComponentStatus(
            name = "System Partition",
            file = paths.systemDiskFile,
            exists = paths.systemDiskFile.exists() && paths.systemDiskFile.length() > 0L,
            sizeBytes = if (paths.systemDiskFile.exists()) paths.systemDiskFile.length() else 0L,
            description = "Android AOSP / Cuttlefish ARM64 system.img"
        )

        val vendorStatus = AndroidComponentStatus(
            name = "Vendor Partition (Optional)",
            file = paths.vendorDiskFile,
            exists = paths.vendorDiskFile.exists() && paths.vendorDiskFile.length() > 0L,
            sizeBytes = if (paths.vendorDiskFile.exists()) paths.vendorDiskFile.length() else 0L,
            description = "VirtIO hardware abstraction & drivers (vendor.img)"
        )

        val userdataStatus = AndroidComponentStatus(
            name = "Userdata Partition (Persistent)",
            file = paths.userdataDiskFile,
            exists = paths.userdataDiskFile.exists() && paths.userdataDiskFile.length() > 0L,
            sizeBytes = if (paths.userdataDiskFile.exists()) paths.userdataDiskFile.length() else 0L,
            description = "Persistent read-write storage for apps and settings (QCOW2)"
        )

        val isBootable = kernelStatus.exists && systemStatus.exists && userdataStatus.exists

        val summary = when {
            isBootable -> "All mandatory Android components present and ready for QEMU launch."
            !kernelStatus.exists && !systemStatus.exists -> "Android Kernel (Image) and System (system.img) are missing."
            !kernelStatus.exists -> "Android Kernel (Image) is missing in ${paths.baseDir.name}."
            !systemStatus.exists -> "Android System partition (system.img) is missing."
            !userdataStatus.exists -> "Userdata disk not initialized. Tap 'Initialize Userdata' to format."
            else -> "Incomplete Android environment."
        }

        return AndroidReadinessReport(
            kernel = kernelStatus,
            initrd = initrdStatus,
            systemDisk = systemStatus,
            vendorDisk = vendorStatus,
            userdataDisk = userdataStatus,
            isBootable = isBootable,
            summary = summary
        )
    }

    fun initUserdataDisk(engine: GuestVmEngine, sizeGb: Int = DEFAULT_USERDATA_SIZE_GB): Pair<Boolean, String> {
        val paths = getPaths()
        if (paths.userdataDiskFile.exists()) {
            val validation = diskManager.validateQcow2File(paths.userdataDiskFile)
            if (validation.valid) {
                return true to "Existing userdata QCOW2 disk is valid (${DiskImageManager.formatBytes(paths.userdataDiskFile.length())})"
            }
            paths.userdataDiskFile.delete()
        }
        val (created, msg) = engine.createDiskImage(paths.userdataDiskFile.absolutePath, sizeGb)
        if (!created) {
            return false to "Failed creating userdata disk: $msg"
        }
        val postCheck = diskManager.validateQcow2File(paths.userdataDiskFile)
        return if (postCheck.valid) {
            true to "Created persistent ${sizeGb}GB QCOW2 userdata disk at ${paths.userdataDiskFile.name}"
        } else {
            false to "Created userdata disk failed QCOW2 validation: ${postCheck.errorMessage}"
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
        }
        val tmpFile = File(paths.baseDir, "${type.fileName}.tmp")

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

            val input: InputStream = resolver.openInputStream(uri)
                ?: return Result.failure(IllegalStateException("Could not open input stream for $uri"))

            input.use { inStream ->
                val output: OutputStream = tmpFile.outputStream()
                output.use { outStream ->
                    val buffer = ByteArray(65536)
                    var bytesCopied = 0L
                    var read: Int
                    while (inStream.read(buffer).also { read = it } != -1) {
                        outStream.write(buffer, 0, read)
                        bytesCopied += read
                        listener?.onProgress(type.fileName, bytesCopied, totalBytes)
                    }
                    outStream.flush()
                }
            }

            if (!tmpFile.exists() || tmpFile.length() <= 0L) {
                tmpFile.delete()
                return Result.failure(IllegalStateException("Imported component is empty"))
            }

            if (destFile.exists()) destFile.delete()
            if (!tmpFile.renameTo(destFile)) {
                return Result.failure(IllegalStateException("Failed to move imported file to ${destFile.absolutePath}"))
            }

            Result.success(destFile)
        } catch (e: Exception) {
            if (tmpFile.exists()) tmpFile.delete()
            Result.failure(e)
        }
    }
}
