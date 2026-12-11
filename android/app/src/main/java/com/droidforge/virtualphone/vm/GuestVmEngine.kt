package com.droidforge.virtualphone.vm

import android.app.ActivityManager
import android.content.Context
import android.net.LocalSocket
import android.net.LocalSocketAddress
import android.os.Build
import android.os.Process
import android.os.StatFs
import android.util.Log
import java.io.BufferedReader
import java.io.File
import java.io.InputStreamReader
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

enum class GuestOsType {
    UBUNTU,
    ANDROID
}

enum class AndroidDisplayResolution(
    val width: Int,
    val height: Int,
    val label: String,
    val minHostRamMb: Long,
    val minGuestRamMb: Int
) {
    SD_540X960(540, 960, "540x960 (Low RAM)", 2048L, 2048),
    HD_720X1280(720, 1280, "720x1280 (HD Portrait)", 2048L, 2048),
    FHD_1080X1920(1080, 1920, "1080x1920 (FHD Portrait)", 6144L, 3072);

    fun isSupportedOn(compat: AndroidHostCompatibility, selectedRamMb: Int): Boolean {
        if (!compat.canLaunch) return false
        if (compat.totalHostRamMb > 0L && compat.totalHostRamMb < minHostRamMb) return false
        return selectedRamMb >= minGuestRamMb
    }
}

enum class VirtualDeviceStatus(val label: String) {
    NOT_CREATED("Not Created"),
    NOT_READY("Not Ready"),
    STARTING("Starting"),
    RUNNING("Running"),
    STOPPED("Stopped"),
    ERROR("Error")
}

data class AndroidGuestLaunchConfig(
    val bootProfile: AndroidBootProfile = AndroidBootProfile.DIRECT_KERNEL,
    val biosPath: String? = null,
    val efiVarsPath: String? = null,
    val uefiSystemDiskPath: String? = null,
    val kernelPath: String = "",
    val initrdPath: String? = null,
    val systemDiskPath: String = "",
    val systemDiskFormat: String = "raw",
    val vendorDiskPath: String? = null,
    val vendorDiskFormat: String = "raw",
    val dtbPath: String? = null,
    val userdataDiskPath: String? = null,
    val kernelAppend: String = AndroidGuestManager.RECOMMENDED_KERNEL_APPEND,
    val displayWidth: Int = AndroidDisplayBridge.DEFAULT_GUEST_WIDTH,
    val displayHeight: Int = AndroidDisplayBridge.DEFAULT_GUEST_HEIGHT,
    val enableVirtioGpu: Boolean = true,
    val enableVirtioInput: Boolean = true
)

data class VmLaunchConfig(
    val name: String = "DroidForge-ARM64",
    val osType: GuestOsType = GuestOsType.UBUNTU,
    val cpuCores: Int = 4,
    val ramMb: Int = 2048,
    val diskPath: String = "",
    val diskFormat: String = "qcow2",
    val kernelPath: String? = null,
    val initrdPath: String? = null,
    val kernelAppend: String = "console=ttyAMA0 root=/dev/vda1 rw",
    val biosPath: String? = null,
    val seedIsoPath: String? = null,
    val androidConfig: AndroidGuestLaunchConfig? = null,
    val enableNetworking: Boolean = true,
    val useKvmIfAvailable: Boolean = false
)

sealed class QemuBinaryStatus {
    data object Checking : QemuBinaryStatus()
    data class Ready(val path: String, val versionBanner: String) : QemuBinaryStatus()
    data class Failed(val path: String, val reason: String) : QemuBinaryStatus()
}

enum class VmLifecycleState {
    MISSING_FILES,
    VERIFYING_FILES,
    PREPARING,
    BOOTING,
    RUNNING,
    PAUSED,
    STOPPED,
    ERROR
}

enum class AndroidBootStage {
    OFFLINE,
    STARTING_QEMU,
    QMP_CONNECTED,
    KERNEL_BOOTING,
    INIT_SECOND_STAGE,
    GRAPHICS_ACTIVE,
    SYSTEM_READY,
    BOOT_FAILED
}

interface VmEventListener {
    fun onOutput(line: String, isError: Boolean)
    fun onStateChanged(running: Boolean, pid: Int, exitCode: Int?)
    fun onGuestConfirmed(pid: Int, qmpSummary: String?) {}
    fun onBootStageChanged(stage: AndroidBootStage, detail: String) {}
    fun onLifecycleStateChanged(state: VmLifecycleState, detail: String) {}
}

data class AndroidHostCompatibility(
    val hostAbi: String,
    val is64BitHost: Boolean,
    val canLaunch: Boolean,
    val recommendedRamMb: Int,
    val totalHostRamMb: Long,
    val availHostRamMb: Long,
    val freeStorageBytes: Long,
    val reason: String
)

class GuestVmEngine(private val context: Context) {
    companion object {
        private const val TAG = "GuestVmEngine"
        const val MAX_ARM32_HOST_RAM_MB = 768
        const val MIN_ANDROID_ARM64_RAM_MB = 2048
        const val COMFORTABLE_ANDROID_ARM64_RAM_MB = 3072
        const val MIN_ANDROID_RUNTIME_FREE_STORAGE_BYTES = 512L * 1024L * 1024L // 512 MB for QCOW2 runtime delta growth + temp sockets
        const val ANDROID_VNC_PORT = 5901
        const val ANDROID_VNC_DISPLAY_ARG = "127.0.0.1:1"
        private const val PROMPT_FLUSH_IDLE_MS = 180L

        private val nativeLibLoaded = AtomicBoolean(false)

        private fun ensureNativeLibraryLoaded() {
            if (nativeLibLoaded.compareAndSet(false, true)) {
                System.loadLibrary("qemu_native_bridge")
            }
        }

        fun evaluateAndroidHostCompatibilityMetrics(
            hostAbi: String,
            is64BitHost: Boolean,
            totalHostRamMb: Long,
            availHostRamMb: Long,
            lowMemory: Boolean,
            freeStorageBytes: Long,
            requiredMinRamMb: Int = MIN_ANDROID_ARM64_RAM_MB,
            requiredMinStorageBytes: Long = MIN_ANDROID_RUNTIME_FREE_STORAGE_BYTES
        ): AndroidHostCompatibility {
            if (!is64BitHost) {
                return AndroidHostCompatibility(
                    hostAbi = hostAbi,
                    is64BitHost = false,
                    canLaunch = false,
                    recommendedRamMb = 0,
                    totalHostRamMb = totalHostRamMb,
                    availHostRamMb = availHostRamMb,
                    freeStorageBytes = freeStorageBytes,
                    reason = "LineageOS 24.0 ARM64 requires >= ${requiredMinRamMb} MB RAM & arm64-v8a (64-bit userspace); " +
                        "$hostAbi (32-bit userspace) caps QEMU 9.1 at $MAX_ARM32_HOST_RAM_MB MB & tcg,thread=single."
                )
            }
            if (freeStorageBytes in 0L until requiredMinStorageBytes) {
                return AndroidHostCompatibility(
                    hostAbi = hostAbi,
                    is64BitHost = true,
                    canLaunch = false,
                    recommendedRamMb = 0,
                    totalHostRamMb = totalHostRamMb,
                    availHostRamMb = availHostRamMb,
                    freeStorageBytes = freeStorageBytes,
                    reason = "Insufficient free storage (${DiskImageManager.formatBytes(freeStorageBytes)} free; need >= ${DiskImageManager.formatBytes(requiredMinStorageBytes)} for QCOW2 delta growth & QMP)."
                )
            }
            if (totalHostRamMb in 1L until requiredMinRamMb.toLong()) {
                return AndroidHostCompatibility(
                    hostAbi = hostAbi,
                    is64BitHost = true,
                    canLaunch = false,
                    recommendedRamMb = 0,
                    totalHostRamMb = totalHostRamMb,
                    availHostRamMb = availHostRamMb,
                    freeStorageBytes = freeStorageBytes,
                    reason = "Host physical RAM (${totalHostRamMb} MB) is below LineageOS 24.0 ARM64 minimum (${requiredMinRamMb} MB)."
                )
            }
            if (lowMemory || (availHostRamMb in 1L until 768L)) {
                return AndroidHostCompatibility(
                    hostAbi = hostAbi,
                    is64BitHost = true,
                    canLaunch = false,
                    recommendedRamMb = 0,
                    totalHostRamMb = totalHostRamMb,
                    availHostRamMb = availHostRamMb,
                    freeStorageBytes = freeStorageBytes,
                    reason = "Host available RAM too low (${availHostRamMb} MB free, lowMemory=$lowMemory) to allocate ${requiredMinRamMb} MB guest RAM safely."
                )
            }
            val selectedRam = if (totalHostRamMb >= 6144L && availHostRamMb >= 3840L) {
                maxOf(COMFORTABLE_ANDROID_ARM64_RAM_MB, requiredMinRamMb)
            } else {
                requiredMinRamMb
            }
            return AndroidHostCompatibility(
                hostAbi = hostAbi,
                is64BitHost = true,
                canLaunch = true,
                recommendedRamMb = selectedRam,
                totalHostRamMb = totalHostRamMb,
                availHostRamMb = availHostRamMb,
                freeStorageBytes = freeStorageBytes,
                reason = "ARM64 host compatible: ${selectedRam} MB guest RAM (host ${availHostRamMb} MB free / ${totalHostRamMb} MB total), tcg,thread=multi."
            )
        }

        fun availableCpuCountsForHost(
            is64BitHost: Boolean,
            hostCores: Int = Runtime.getRuntime().availableProcessors()
        ): List<Int> {
            val cappedHost = hostCores.coerceIn(1, 8)
            val candidates = if (is64BitHost) {
                listOf(2, 4, 6, 8).filter { it <= cappedHost }
            } else {
                listOf(1, 2).filter { it <= cappedHost }
            }
            return candidates.ifEmpty { listOf(cappedHost) }
        }

        fun availableRamOptionsForHost(compat: AndroidHostCompatibility): List<Int> {
            if (!compat.is64BitHost) return emptyList()
            val maxSafeGuest = if (compat.totalHostRamMb > 0L) {
                (compat.totalHostRamMb - 512L).coerceAtLeast(0L)
            } else {
                4096L
            }
            return listOf(2048, 3072, 4096).filter { it.toLong() <= maxSafeGuest }
        }

        fun resolveVirtualDeviceStatus(
            isProcessAlive: Boolean,
            isGuestRunning: Boolean,
            lifecycleState: VmLifecycleState,
            bootStage: AndroidBootStage,
            hostCompatible: Boolean,
            readiness: AndroidReadinessReport?
        ): VirtualDeviceStatus {
            return when {
                lifecycleState == VmLifecycleState.ERROR || bootStage == AndroidBootStage.BOOT_FAILED ->
                    VirtualDeviceStatus.ERROR
                isProcessAlive && (
                    isGuestRunning ||
                        lifecycleState == VmLifecycleState.RUNNING ||
                        bootStage == AndroidBootStage.SYSTEM_READY
                    ) ->
                    VirtualDeviceStatus.RUNNING
                isProcessAlive ->
                    VirtualDeviceStatus.STARTING
                readiness?.state == AndroidReadinessState.INCOMPATIBLE_FILES ->
                    VirtualDeviceStatus.ERROR
                readiness == null || (readiness.importedFiles.isEmpty() && readiness.state == AndroidReadinessState.MISSING_FILES) ->
                    VirtualDeviceStatus.NOT_CREATED
                !hostCompatible ->
                    VirtualDeviceStatus.NOT_READY
                readiness.isBootable ->
                    VirtualDeviceStatus.STOPPED
                else ->
                    VirtualDeviceStatus.NOT_READY
            }
        }

        fun areAndroidGuestControlsEnabled(
            isProcessAlive: Boolean,
            isGuestRunning: Boolean,
            lifecycleState: VmLifecycleState,
            bootStage: AndroidBootStage,
            adbBootCompleted: Boolean = false
        ): Boolean {
            return isProcessAlive && (
                isGuestRunning ||
                    lifecycleState == VmLifecycleState.RUNNING ||
                    bootStage == AndroidBootStage.SYSTEM_READY ||
                    adbBootCompleted
                )
        }
    }

    init {
        ensureNativeLibraryLoaded()
    }

    private external fun nativeFileExistsExecutable(path: String): Boolean
    private external fun nativeStartQemu(qemuPath: String, args: Array<String>, tmpDir: String, homeDir: String): Int
    private external fun nativeIsProcessAlive(pid: Int): Boolean
    private external fun nativeGetLastExitCode(): Int
    private external fun nativeReadOutput(readStderr: Boolean): ByteArray?
    private external fun nativeWriteStdin(input: String): Boolean
    private external fun nativeStopQemu(pid: Int, forceKill: Boolean): Int

    private external fun nativeAttachSurface(surface: android.view.Surface): Boolean
    private external fun nativeDetachSurface()
    private external fun nativeSetSurfaceGeometry(width: Int, height: Int, format: Int): Boolean
    private external fun nativeRenderRgbaFrame(frameData: ByteArray, width: Int, height: Int): Boolean

    fun attachSurface(surface: android.view.Surface): Boolean = nativeAttachSurface(surface)
    fun detachSurface() = nativeDetachSurface()
    fun setSurfaceGeometry(width: Int, height: Int, format: Int = 2): Boolean = nativeSetSurfaceGeometry(width, height, format)
    fun renderRgbaFrame(frameData: ByteArray, width: Int, height: Int): Boolean = nativeRenderRgbaFrame(frameData, width, height)

    @Volatile
    var currentBootStage: AndroidBootStage = AndroidBootStage.OFFLINE
        private set

    @Volatile
    var currentLifecycleState: VmLifecycleState = VmLifecycleState.STOPPED
        private set

    private val ioExecutor = Executors.newSingleThreadExecutor()
    private val monitoring = AtomicBoolean(false)
    private val diskManager = DiskImageManager(context)
    private val qmpLock = Any()

    @Volatile
    var currentPid: Int = -1
        private set

    private fun updateLifecycle(state: VmLifecycleState, detail: String, listener: VmEventListener?) {
        currentLifecycleState = state
        listener?.onLifecycleStateChanged(state, detail)
    }

    fun isHost64Bit(): Boolean = Process.is64Bit()

    fun getRuntimeAbi(): String = if (isHost64Bit()) "arm64-v8a" else "armeabi-v7a"

    fun getSupportedAbisSummary(): String = Build.SUPPORTED_ABIS.joinToString(", ")

    fun evaluateAndroidHostCompatibility(
        requiredMinRamMb: Int = MIN_ANDROID_ARM64_RAM_MB,
        requiredMinStorageBytes: Long = MIN_ANDROID_RUNTIME_FREE_STORAGE_BYTES,
        storageDir: File? = File(context.filesDir, AndroidGuestManager.ANDROID_SUBDIR)
    ): AndroidHostCompatibility {
        val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        val memInfo = ActivityManager.MemoryInfo()
        var totalMb = 0L
        var availMb = 0L
        var lowMem = false
        if (am != null) {
            am.getMemoryInfo(memInfo)
            totalMb = memInfo.totalMem / (1024L * 1024L)
            availMb = memInfo.availMem / (1024L * 1024L)
            lowMem = memInfo.lowMemory
        }
        val checkDir = storageDir?.takeIf { it.exists() } ?: context.filesDir
        val freeStorage = try {
            StatFs(checkDir.absolutePath).availableBytes
        } catch (_: Exception) {
            0L
        }
        return evaluateAndroidHostCompatibilityMetrics(
            hostAbi = getRuntimeAbi(),
            is64BitHost = isHost64Bit(),
            totalHostRamMb = totalMb,
            availHostRamMb = availMb,
            lowMemory = lowMem,
            freeStorageBytes = freeStorage,
            requiredMinRamMb = requiredMinRamMb,
            requiredMinStorageBytes = requiredMinStorageBytes
        )
    }

    fun isQcow2FileHeader(file: File): Boolean {
        if (!file.exists() || !file.isFile || file.length() < 72L) return false
        return try {
            java.io.FileInputStream(file).use { fis ->
                val hdr = ByteArray(4)
                var acc = 0
                while (acc < 4) {
                    val n = fis.read(hdr, acc, 4 - acc)
                    if (n <= 0) break
                    acc += n
                }
                acc == 4 &&
                    hdr[0] == 'Q'.code.toByte() &&
                    hdr[1] == 'F'.code.toByte() &&
                    hdr[2] == 'I'.code.toByte() &&
                    hdr[3] == 0xFB.toByte()
            }
        } catch (_: Exception) {
            false
        }
    }

    fun getNativeQemuBinaryPath(): String {
        return File(context.applicationInfo.nativeLibraryDir, "libqemu-system-aarch64.so").absolutePath
    }

    fun getNativeQemuImgPath(): String {
        return File(context.applicationInfo.nativeLibraryDir, "libqemu-img.so").absolutePath
    }

    fun getQmpSocketPath(): String {
        return File(context.cacheDir, "droidforge-qmp.sock").absolutePath
    }

    fun isQemuBinaryInstalled(): Boolean {
        return nativeFileExistsExecutable(getNativeQemuBinaryPath())
    }

    /**
     * Executes the packaged QEMU binary with `--version` on the device CPU/linker
     * so "READY" is only reported after genuine native execution succeeds.
     */
    fun probeQemuBinary(): QemuBinaryStatus {
        val qemuBin = getNativeQemuBinaryPath()
        if (!nativeFileExistsExecutable(qemuBin)) {
            return QemuBinaryStatus.Failed(qemuBin, "Executable not found or missing +x in nativeLibraryDir")
        }

        return try {
            val pb = ProcessBuilder(qemuBin, "--version")
                .redirectErrorStream(true)
            pb.environment()["TMPDIR"] = context.cacheDir.absolutePath
            pb.environment()["HOME"] = context.filesDir.absolutePath

            val proc = pb.start()
            val finished = proc.waitFor(5, TimeUnit.SECONDS)
            if (!finished) {
                proc.destroyForcibly()
                return QemuBinaryStatus.Failed(qemuBin, "Timed out executing --version on ${getRuntimeAbi()}")
            }
            val output = proc.inputStream.bufferedReader().readText().trim()
            val exitCode = proc.exitValue()
            if (exitCode == 0 && output.contains("QEMU")) {
                val firstLine = output.lineSequence().firstOrNull { it.isNotBlank() } ?: output
                QemuBinaryStatus.Ready(qemuBin, firstLine)
            } else {
                QemuBinaryStatus.Failed(
                    qemuBin,
                    "exit=$exitCode (${output.ifBlank { "no output" }})"
                )
            }
        } catch (t: Throwable) {
            QemuBinaryStatus.Failed(qemuBin, t.message ?: t::class.java.simpleName)
        }
    }

    fun createDiskImage(outputPath: String, sizeGb: Int): Pair<Boolean, String> {
        val qemuImg = getNativeQemuImgPath()
        if (!nativeFileExistsExecutable(qemuImg)) {
            return false to "libqemu-img.so not found or not executable at $qemuImg"
        }
        return try {
            val pb = ProcessBuilder(qemuImg, "create", "-f", "qcow2", outputPath, "${sizeGb}G")
                .redirectErrorStream(true)
            pb.environment()["TMPDIR"] = context.cacheDir.absolutePath
            pb.environment()["HOME"] = context.filesDir.absolutePath
            val proc = pb.start()
            val out = proc.inputStream.bufferedReader().readText()
            val code = proc.waitFor()
            (code == 0) to out.ifBlank { "qemu-img exited with code $code" }
        } catch (e: Exception) {
            false to (e.message ?: "qemu-img execution failed")
        }
    }

    fun convertDiskImage(inputPath: String, outputPath: String, outFormat: String = "raw"): Pair<Boolean, String> {
        val qemuImg = getNativeQemuImgPath()
        if (!nativeFileExistsExecutable(qemuImg)) {
            return false to "libqemu-img.so not found or not executable at $qemuImg"
        }
        return try {
            val pb = ProcessBuilder(qemuImg, "convert", "-O", outFormat, inputPath, outputPath)
                .redirectErrorStream(true)
            pb.environment()["TMPDIR"] = context.cacheDir.absolutePath
            pb.environment()["HOME"] = context.filesDir.absolutePath
            val proc = pb.start()
            val out = proc.inputStream.bufferedReader().readText()
            val code = proc.waitFor()
            (code == 0) to out.ifBlank { "qemu-img convert exited with code $code" }
        } catch (e: Exception) {
            false to (e.message ?: "qemu-img convert execution failed")
        }
    }

    fun buildQemuArguments(config: VmLaunchConfig): Array<String> {
        val args = mutableListOf<String>()
        val host64Bit = isHost64Bit()
        val kvmDevice = File("/dev/kvm")
        val useKvm = host64Bit && config.useKvmIfAvailable && kvmDevice.exists() && kvmDevice.canRead() && kvmDevice.canWrite()

        args += listOf("-name", config.name)
        args += listOf("-machine", "virt,gic-version=3")
        if (useKvm) {
            args += listOf("-accel", "kvm")
            args += listOf("-cpu", "host")
        } else {
            // QEMU 9.1.0 rejects -accel tcg,thread=multi on 32-bit hosts running 64-bit guests (TCG_OVERSIZED_GUEST)
            val tcgThreadMode = if (host64Bit) "multi" else "single"
            args += listOf("-accel", "tcg,thread=$tcgThreadMode")
            // Upstream LineageOS 24.0 QEMU TCG uses -cpu max,pauth-impdef=on; keep Ubuntu on cortex-a57 untouched
            val tcgCpu = if (config.osType == GuestOsType.ANDROID) "max,pauth-impdef=on" else "cortex-a57"
            args += listOf("-cpu", tcgCpu)
        }

        val effectiveCores = config.cpuCores.coerceIn(1, 8)
        val effectiveRamMb = if (host64Bit) {
            config.ramMb.coerceAtLeast(256)
        } else {
            config.ramMb.coerceIn(256, MAX_ARM32_HOST_RAM_MB)
        }

        args += listOf("-smp", effectiveCores.toString())
        args += listOf("-m", "${effectiveRamMb}M")
        if (config.osType == GuestOsType.ANDROID) {
            args += listOf("-display", "none")
            args += listOf("-vnc", ANDROID_VNC_DISPLAY_ARG)
        } else {
            args += listOf("-nographic")
        }
        args += listOf("-monitor", "none")
        args += listOf("-serial", "stdio")
        args += listOf("-qmp", "unix:${getQmpSocketPath()},server=on,wait=off")

        if (config.osType == GuestOsType.ANDROID && config.androidConfig != null) {
            val android = config.androidConfig
            if (android.bootProfile == AndroidBootProfile.UEFI_DISK) {
                // LineageOS 24.0 QEMU ARM64 (virtio_arm64only) UEFI GPT boot layout
                if (!android.biosPath.isNullOrBlank() && File(android.biosPath).exists()) {
                    args += listOf("-drive", "if=pflash,unit=0,file=${android.biosPath},file.locking=off,format=raw,readonly=on")
                }
                if (!android.efiVarsPath.isNullOrBlank() && File(android.efiVarsPath).exists()) {
                    val varsFile = File(android.efiVarsPath)
                    val varsFormat = if (isQcow2FileHeader(varsFile)) "qcow2" else "raw"
                    args += listOf("-drive", "if=pflash,unit=1,file=${android.efiVarsPath},format=$varsFormat")
                }
                if (!android.uefiSystemDiskPath.isNullOrBlank()) {
                    args += listOf(
                        "-drive", "if=none,id=vda,file=${android.uefiSystemDiskPath},format=qcow2,discard=unmap,detect-zeroes=unmap",
                        "-device", "virtio-blk-pci,drive=vda,bootindex=0"
                    )
                }
                if (!android.userdataDiskPath.isNullOrBlank() && File(android.userdataDiskPath).exists()) {
                    args += listOf(
                        "-drive", "if=none,id=vdb,file=${android.userdataDiskPath},format=qcow2,discard=unmap,detect-zeroes=unmap",
                        "-device", "virtio-blk-pci,drive=vdb,bootindex=1"
                    )
                }
                if (android.systemDiskPath.isNotBlank() && File(android.systemDiskPath).exists()) {
                    args += listOf(
                        "-drive", "if=none,id=vdc,file=${android.systemDiskPath},format=${android.systemDiskFormat}",
                        "-device", "virtio-blk-pci,drive=vdc"
                    )
                }
                if (android.enableVirtioGpu) {
                    val xres = android.displayWidth.coerceIn(320, 2560)
                    val yres = android.displayHeight.coerceIn(480, 2560)
                    args += listOf("-device", "virtio-gpu-pci,edid=on,xres=$xres,yres=$yres")
                }
                if (android.enableVirtioInput) {
                    // USB XHCI + HID works across UEFI GOP, GRUB boot menu, Linux kernel, and Android
                    args += listOf(
                        "-device", "qemu-xhci,id=usb-bus",
                        "-device", "usb-tablet,bus=usb-bus.0",
                        "-device", "usb-kbd,bus=usb-bus.0"
                    )
                }
                args += listOf("-device", "virtio-rng-pci", "-device", "virtio-serial")
            } else {
                // Direct Linux ARM64 Image + raw/qcow2 partitions
                args += listOf("-kernel", android.kernelPath)
                if (!android.initrdPath.isNullOrBlank() && File(android.initrdPath).exists()) {
                    args += listOf("-initrd", android.initrdPath)
                }
                if (!android.dtbPath.isNullOrBlank() && File(android.dtbPath).exists()) {
                    args += listOf("-dtb", android.dtbPath)
                }
                if (android.kernelAppend.isNotBlank()) {
                    args += listOf("-append", android.kernelAppend)
                }

                args += listOf(
                    "-drive", "if=none,id=sys0,file=${android.systemDiskPath},format=${android.systemDiskFormat},readonly=on",
                    "-device", "virtio-blk-pci,drive=sys0,bootindex=1"
                )

                if (!android.vendorDiskPath.isNullOrBlank() && File(android.vendorDiskPath).exists()) {
                    args += listOf(
                        "-drive", "if=none,id=ven0,file=${android.vendorDiskPath},format=${android.vendorDiskFormat},readonly=on",
                        "-device", "virtio-blk-pci,drive=ven0"
                    )
                }

                if (!android.userdataDiskPath.isNullOrBlank() && File(android.userdataDiskPath).exists()) {
                    args += listOf(
                        "-drive", "if=none,id=data0,file=${android.userdataDiskPath},format=qcow2",
                        "-device", "virtio-blk-pci,drive=data0"
                    )
                }

                if (android.enableVirtioGpu) {
                    val xres = android.displayWidth.coerceIn(320, 2560)
                    val yres = android.displayHeight.coerceIn(480, 2560)
                    args += listOf("-device", "virtio-gpu-pci,edid=on,xres=$xres,yres=$yres")
                }

                if (android.enableVirtioInput) {
                    args += listOf(
                        "-device", "virtio-tablet-pci",
                        "-device", "virtio-keyboard-pci",
                        "-device", "virtio-rng-pci"
                    )
                }
            }
        } else {
            // Ubuntu Guest profile (preserved unchanged)
            if (!config.biosPath.isNullOrBlank() && File(config.biosPath).exists()) {
                args += listOf("-bios", config.biosPath)
            }

            if (!config.kernelPath.isNullOrBlank() && File(config.kernelPath).exists()) {
                args += listOf("-kernel", config.kernelPath)
                if (!config.initrdPath.isNullOrBlank() && File(config.initrdPath).exists()) {
                    args += listOf("-initrd", config.initrdPath)
                }
                if (config.kernelAppend.isNotBlank()) {
                    args += listOf("-append", config.kernelAppend)
                }
            }

            args += listOf(
                "-drive", "if=none,id=hd0,file=${config.diskPath},format=${config.diskFormat}",
                "-device", "virtio-blk-pci,drive=hd0,bootindex=1"
            )

            if (!config.seedIsoPath.isNullOrBlank() && File(config.seedIsoPath).exists()) {
                args += listOf(
                    "-drive", "if=none,id=cidata,file=${config.seedIsoPath},format=raw,readonly=on",
                    "-device", "virtio-blk-pci,drive=cidata"
                )
            }
        }

        if (config.enableNetworking) {
            val netdevSpec = if (config.osType == GuestOsType.ANDROID) {
                "user,id=net0,hostfwd=tcp:127.0.0.1:5555-:5555,hostfwd=tcp:127.0.0.1:5554-:5554"
            } else {
                "user,id=net0"
            }
            args += listOf(
                "-netdev", netdevSpec,
                "-device", "virtio-net-pci,netdev=net0,romfile="
            )
        }

        return args.toTypedArray()
    }

    fun startVirtualMachine(config: VmLaunchConfig, listener: VmEventListener): Int {
        if (isRunning()) {
            val activePid = currentPid
            listener.onOutput("WARN: QEMU VM is already running (pid=$activePid).", false)
            return activePid
        }
        updateLifecycle(VmLifecycleState.VERIFYING_FILES, "Verifying QEMU binary and guest images...", listener)
        val qemuBin = getNativeQemuBinaryPath()
        if (!nativeFileExistsExecutable(qemuBin)) {
            val err = "ERROR: Compiled QEMU binary missing or non-executable at $qemuBin"
            listener.onOutput(err, true)
            updateLifecycle(VmLifecycleState.ERROR, err, listener)
            listener.onStateChanged(false, -1, -2)
            return -2
        }

        if (config.osType == GuestOsType.ANDROID) {
            val android = config.androidConfig
            if (android == null) {
                val err = "ERROR: Android launch configuration is missing."
                listener.onOutput(err, true)
                updateLifecycle(VmLifecycleState.MISSING_FILES, err, listener)
                listener.onStateChanged(false, -1, -20)
                return -20
            }
            val androidManager = AndroidGuestManager(context)

            if (android.bootProfile == AndroidBootProfile.UEFI_DISK) {
                val biosPath = android.biosPath
                if (biosPath.isNullOrBlank() || !File(biosPath).exists() || File(biosPath).length() < 1024L * 1024L) {
                    val err = "ERROR: UEFI firmware edk2-aarch64-code.fd missing for LineageOS UEFI boot."
                    listener.onOutput(err, true)
                    updateLifecycle(VmLifecycleState.MISSING_FILES, err, listener)
                    listener.onStateChanged(false, -1, -30)
                    return -30
                }
                val vdaPath = android.uefiSystemDiskPath
                if (vdaPath.isNullOrBlank() || !File(vdaPath).exists() || File(vdaPath).length() <= 0L) {
                    val err = "ERROR: LineageOS system disk vda.qcow2 missing."
                    listener.onOutput(err, true)
                    updateLifecycle(VmLifecycleState.MISSING_FILES, err, listener)
                    listener.onStateChanged(false, -1, -31)
                    return -31
                }
                val vdaCheck = androidManager.validateComponentFile(File(vdaPath), AndroidComponentType.UEFI_SYSTEM_DISK)
                if (!vdaCheck.valid) {
                    val err = "ERROR: Incompatible LineageOS disk vda.qcow2: ${vdaCheck.reason}"
                    listener.onOutput(err, true)
                    updateLifecycle(VmLifecycleState.ERROR, err, listener)
                    listener.onStateChanged(false, -1, -32)
                    return -32
                }
                if (!android.efiVarsPath.isNullOrBlank() && File(android.efiVarsPath).exists()) {
                    val varsFile = File(android.efiVarsPath)
                    val varsCheck = androidManager.validateComponentFile(varsFile, AndroidComponentType.EFI_VARS)
                    if (!varsCheck.valid) {
                        val err = "ERROR: Invalid UEFI NVRAM file efi_vars.fd: ${varsCheck.reason}"
                        listener.onOutput(err, true)
                        updateLifecycle(VmLifecycleState.ERROR, err, listener)
                        listener.onStateChanged(false, -1, -33)
                        return -33
                    }
                    if (!isQcow2FileHeader(varsFile) && varsFile.length() < AndroidGuestManager.PFLASH_TOTAL_BYTES) {
                        val alignRes = AndroidGuestManager.alignRawEfiVarsToPflashSize(varsFile)
                        if (alignRes.isFailure) {
                            val err = "ERROR: Failed to pad raw efi_vars.fd to 64 MB pflash bank size: ${alignRes.exceptionOrNull()?.message}"
                            listener.onOutput(err, true)
                            updateLifecycle(VmLifecycleState.ERROR, err, listener)
                            listener.onStateChanged(false, -1, -33)
                            return -33
                        }
                        listener.onOutput("[UEFI] Padded raw efi_vars.fd to 64 MB pflash bank size.", false)
                    }
                }
                if (android.systemDiskPath.isNotBlank() && File(android.systemDiskPath).exists()) {
                    val gsiCheck = androidManager.validateComponentFile(File(android.systemDiskPath), AndroidComponentType.SYSTEM)
                    if (!gsiCheck.valid) {
                        val err = "ERROR: Incompatible GSI system.img: ${gsiCheck.reason}"
                        listener.onOutput(err, true)
                        updateLifecycle(VmLifecycleState.ERROR, err, listener)
                        listener.onStateChanged(false, -1, -25)
                        return -25
                    }
                }
            } else {
                val kernelFile = File(android.kernelPath)
                if (android.kernelPath.isBlank() || !kernelFile.exists() || kernelFile.length() <= 0L) {
                    val err = "ERROR: Android kernel (Image) not found at ${android.kernelPath}"
                    listener.onOutput(err, true)
                    updateLifecycle(VmLifecycleState.MISSING_FILES, err, listener)
                    listener.onStateChanged(false, -1, -21)
                    return -21
                }
                val kernelCheck = androidManager.validateComponentFile(kernelFile, AndroidComponentType.KERNEL)
                if (!kernelCheck.valid) {
                    val err = "ERROR: Incompatible Android kernel (${kernelFile.name}): ${kernelCheck.reason}"
                    listener.onOutput(err, true)
                    updateLifecycle(VmLifecycleState.ERROR, err, listener)
                    listener.onStateChanged(false, -1, -24)
                    return -24
                }

                val systemFile = File(android.systemDiskPath)
                if (android.systemDiskPath.isBlank() || !systemFile.exists() || systemFile.length() <= 0L) {
                    val err = "ERROR: Android system partition not found at ${android.systemDiskPath}"
                    listener.onOutput(err, true)
                    updateLifecycle(VmLifecycleState.MISSING_FILES, err, listener)
                    listener.onStateChanged(false, -1, -22)
                    return -22
                }
                val sysCheck = androidManager.validateComponentFile(systemFile, AndroidComponentType.SYSTEM)
                if (!sysCheck.valid) {
                    val err = "ERROR: Incompatible Android system image (${systemFile.name}): ${sysCheck.reason}"
                    listener.onOutput(err, true)
                    updateLifecycle(VmLifecycleState.ERROR, err, listener)
                    listener.onStateChanged(false, -1, -25)
                    return -25
                }

                if (!android.initrdPath.isNullOrBlank()) {
                    val initrdCheck = androidManager.validateComponentFile(File(android.initrdPath), AndroidComponentType.INITRD)
                    if (!initrdCheck.valid) {
                        val err = "ERROR: Incompatible Android ramdisk: ${initrdCheck.reason}"
                        listener.onOutput(err, true)
                        updateLifecycle(VmLifecycleState.ERROR, err, listener)
                        listener.onStateChanged(false, -1, -26)
                        return -26
                    }
                }

                if (!android.vendorDiskPath.isNullOrBlank()) {
                    val vendorCheck = androidManager.validateComponentFile(File(android.vendorDiskPath), AndroidComponentType.VENDOR)
                    if (!vendorCheck.valid) {
                        val err = "ERROR: Incompatible Android vendor image: ${vendorCheck.reason}"
                        listener.onOutput(err, true)
                        updateLifecycle(VmLifecycleState.ERROR, err, listener)
                        listener.onStateChanged(false, -1, -27)
                        return -27
                    }
                }

                if (!android.dtbPath.isNullOrBlank()) {
                    val dtbCheck = androidManager.validateComponentFile(File(android.dtbPath), AndroidComponentType.DTB)
                    if (!dtbCheck.valid) {
                        val err = "ERROR: Incompatible DTB file: ${dtbCheck.reason}"
                        listener.onOutput(err, true)
                        updateLifecycle(VmLifecycleState.ERROR, err, listener)
                        listener.onStateChanged(false, -1, -28)
                        return -28
                    }
                }
            }

            if (!android.userdataDiskPath.isNullOrBlank()) {
                val userdataFile = File(android.userdataDiskPath)
                if (!userdataFile.exists() || userdataFile.length() <= 0L) {
                    val err = "ERROR: Android userdata disk not found at ${android.userdataDiskPath}. Tap 'Initialize Userdata' first."
                    listener.onOutput(err, true)
                    updateLifecycle(VmLifecycleState.MISSING_FILES, err, listener)
                    listener.onStateChanged(false, -1, -23)
                    return -23
                }
                val ubuntuDiskCanonical = File(diskManager.getDefaultDiskPath()).canonicalPath
                if (userdataFile.canonicalPath == ubuntuDiskCanonical) {
                    val err = "ERROR: Android userdata cannot use Ubuntu disk path ($ubuntuDiskCanonical)."
                    listener.onOutput(err, true)
                    updateLifecycle(VmLifecycleState.ERROR, err, listener)
                    listener.onStateChanged(false, -1, -29)
                    return -29
                }
                val userdataValidation = diskManager.validateQcow2File(userdataFile)
                if (!userdataValidation.valid) {
                    val err = "ERROR: Invalid Android userdata QCOW2: ${userdataValidation.errorMessage}"
                    listener.onOutput(err, true)
                    updateLifecycle(VmLifecycleState.ERROR, err, listener)
                    listener.onStateChanged(false, -1, -23)
                    return -23
                }
            }

            val hostCompat = evaluateAndroidHostCompatibility(
                requiredMinRamMb = config.ramMb.coerceAtLeast(MIN_ANDROID_ARM64_RAM_MB),
                requiredMinStorageBytes = MIN_ANDROID_RUNTIME_FREE_STORAGE_BYTES,
                storageDir = File(context.filesDir, AndroidGuestManager.ANDROID_SUBDIR)
            )
            if (!hostCompat.canLaunch) {
                val err = "ERROR: ${hostCompat.reason}"
                listener.onOutput(err, true)
                updateLifecycle(VmLifecycleState.ERROR, err, listener)
                listener.onStateChanged(false, -1, -34)
                return -34
            }
        } else {
            // Ubuntu Guest validation (preserved intact)
            if (config.diskPath.isBlank()) {
                val err = "ERROR: Guest disk image not configured. Tap 'Import Ubuntu Disk' or 'Download Ubuntu ARM64' first."
                listener.onOutput(err, true)
                updateLifecycle(VmLifecycleState.MISSING_FILES, err, listener)
                listener.onStateChanged(false, -1, -10)
                return -10
            }

            val diskFile = File(config.diskPath)
            if (!diskFile.exists() || !diskFile.isFile) {
                val err = "ERROR: Guest disk image not found at ${config.diskPath}"
                listener.onOutput(err, true)
                updateLifecycle(VmLifecycleState.MISSING_FILES, err, listener)
                listener.onStateChanged(false, -1, -10)
                return -10
            }
            if (!diskFile.canRead() || diskFile.length() <= 0L) {
                val err = "ERROR: Guest disk image cannot be read or is empty at ${config.diskPath}"
                listener.onOutput(err, true)
                updateLifecycle(VmLifecycleState.ERROR, err, listener)
                listener.onStateChanged(false, -1, -11)
                return -11
            }
            if (config.diskFormat.equals("qcow2", ignoreCase = true)) {
                val validation = diskManager.validateQcow2File(diskFile)
                if (!validation.valid) {
                    val err = "ERROR: Invalid QCOW2 disk image (${diskFile.name}): ${validation.errorMessage}"
                    listener.onOutput(err, true)
                    updateLifecycle(VmLifecycleState.ERROR, err, listener)
                    listener.onStateChanged(false, -1, -11)
                    return -11
                }
            }

            val hasBios = !config.biosPath.isNullOrBlank() && File(config.biosPath).exists()
            val hasKernel = !config.kernelPath.isNullOrBlank() && File(config.kernelPath).exists()
            if (!hasBios && !hasKernel) {
                listener.onOutput("WARN: Neither edk2-aarch64-code.fd BIOS nor -kernel found; UART may stay silent if disk relies on external firmware.", false)
            }
        }

        updateLifecycle(VmLifecycleState.PREPARING, "Preparing QEMU 9.1 sockets and runtime arguments...", listener)
        val qmpSocket = File(getQmpSocketPath())
        if (qmpSocket.exists()) qmpSocket.delete()

        if (!isHost64Bit()) {
            val clamped = config.ramMb.coerceIn(256, MAX_ARM32_HOST_RAM_MB)
            listener.onOutput(
                "[HOST] 32-bit ${getRuntimeAbi()} userspace (ABIs: ${getSupportedAbisSummary()}): using TCG thread=single, RAM capped at ${clamped}M.",
                false
            )
            if (config.osType == GuestOsType.ANDROID) {
                listener.onOutput(
                    "[WARN] Host ABI armeabi-v7a (32-bit userspace) caps QEMU 9.1 at ${clamped}M RAM & tcg,thread=single; " +
                        "LineageOS 24.0 ARM64 upstream requires >= 2048M RAM (arm64-v8a) and is expected to OOM/stall under 768M.",
                    true
                )
            }
        }

        val args = buildQemuArguments(config)
        Log.i(TAG, "Starting $qemuBin ${args.joinToString(" ")}")
        listener.onOutput("Exec: $qemuBin ${args.joinToString(" ")}", false)

        val pid = nativeStartQemu(
            qemuBin,
            args,
            context.cacheDir.absolutePath,
            context.filesDir.absolutePath
        )
        if (pid <= 0) {
            val err = "ERROR: nativeStartQemu failed with code $pid"
            listener.onOutput(err, true)
            updateLifecycle(VmLifecycleState.ERROR, err, listener)
            listener.onStateChanged(false, -1, pid)
            return pid
        }

        currentPid = pid
        if (nativeIsProcessAlive(pid)) {
            currentBootStage = AndroidBootStage.STARTING_QEMU
            updateLifecycle(VmLifecycleState.BOOTING, "QEMU pid=$pid started; awaiting guest kernel/boot completion", listener)
            listener.onBootStageChanged(AndroidBootStage.STARTING_QEMU, "QEMU pid=$pid alive")
            listener.onStateChanged(true, pid, null)
            startProcessMonitor(pid, listener)
        } else {
            val errOut = StringBuilder()
            val outRem = StringBuilder()
            drainStreams(listener, outRem, errOut)
            if (outRem.isNotEmpty()) listener.onOutput(outRem.toString(), false)
            if (errOut.isNotEmpty()) listener.onOutput(errOut.toString(), true)

            val exitCode = nativeGetLastExitCode()
            currentPid = -1
            val err = "ERROR: QEMU exited immediately with code $exitCode"
            listener.onOutput(err, true)
            updateLifecycle(VmLifecycleState.ERROR, err, listener)
            listener.onStateChanged(false, -1, exitCode)
            return -1
        }
        return pid
    }

    fun parseLineForBootStage(line: String, listener: VmEventListener) {
        val curr = currentBootStage
        val newStage = when {
            line.contains("Kernel panic") ||
                line.contains("end Kernel panic") ||
                line.contains("Out of memory: Killed process") ||
                line.contains("Internal error: Oops") ||
                line.contains("init: Failed to") ||
                line.contains("Unable to mount root fs") ||
                line.contains("VFS: Cannot open root device") ||
                line.contains("No bootable option or device was found") ||
                line.contains("Failed to start UEFI") ||
                line.contains("BdsDxe: failed to load Boot") ->
                AndroidBootStage.BOOT_FAILED

            line.contains("sys.boot_completed=1") ||
                line.contains("[sys.boot_completed]: [1]") ||
                line.contains("dev.bootcomplete=1") ||
                line.contains("ActivityManager: Displayed") ||
                line.contains("SystemServer: Boot complete") ||
                line.contains("virtio_arm64:/") ||
                line.contains("virt:/") ||
                line.contains("console:/") ||
                line.contains("login:") ->
                AndroidBootStage.SYSTEM_READY

            line.contains("SurfaceFlinger") ||
                line.contains("virtio_gpu") ||
                line.contains("drm_hwcomposer") ||
                line.contains("hwcomposer") ||
                line.contains("fb0:") ->
                AndroidBootStage.GRAPHICS_ACTIVE

            line.contains("init: init first stage") ||
                line.contains("init: init second stage") ||
                line.contains("init: Loaded") ||
                line.contains("init: starting service") ->
                AndroidBootStage.INIT_SECOND_STAGE

            line.contains("Booting Linux on physical CPU") ||
                line.contains("Linux version ") ||
                line.contains("[    0.000000]") ||
                line.contains("EFI stub: Booting Linux Kernel") ||
                line.contains("GNU GRUB") ->
                AndroidBootStage.KERNEL_BOOTING

            else -> null
        }
        if (newStage != null && (newStage == AndroidBootStage.BOOT_FAILED || newStage.ordinal > curr.ordinal)) {
            currentBootStage = newStage
            listener.onBootStageChanged(newStage, line)
            when (newStage) {
                AndroidBootStage.SYSTEM_READY -> updateLifecycle(VmLifecycleState.RUNNING, "Guest OS booted: $line", listener)
                AndroidBootStage.BOOT_FAILED -> updateLifecycle(VmLifecycleState.ERROR, "Guest kernel/init failure: $line", listener)
                else -> updateLifecycle(VmLifecycleState.BOOTING, "Boot stage: ${newStage.name}", listener)
            }
        }
    }

    private fun consumeTextChunk(
        chunk: String,
        partialBuffer: StringBuilder,
        isError: Boolean,
        listener: VmEventListener
    ) {
        for (ch in chunk) {
            if (ch == '\r') continue
            if (ch == '\n') {
                if (partialBuffer.isNotEmpty()) {
                    val line = partialBuffer.toString()
                    parseLineForBootStage(line, listener)
                    listener.onOutput(line, isError)
                    partialBuffer.setLength(0)
                }
            } else {
                partialBuffer.append(ch)
            }
        }
    }

    private fun drainStreams(
        listener: VmEventListener,
        stdoutPartial: StringBuilder,
        stderrPartial: StringBuilder
    ): Boolean {
        var receivedData = false

        val outBytes = nativeReadOutput(false)
        if (outBytes != null && outBytes.isNotEmpty()) {
            receivedData = true
            consumeTextChunk(outBytes.toString(Charsets.UTF_8), stdoutPartial, false, listener)
        }

        val errBytes = nativeReadOutput(true)
        if (errBytes != null && errBytes.isNotEmpty()) {
            receivedData = true
            consumeTextChunk(errBytes.toString(Charsets.UTF_8), stderrPartial, true, listener)
        }

        return receivedData
    }

    private fun startProcessMonitor(pid: Int, listener: VmEventListener) {
        monitoring.set(true)
        ioExecutor.execute {
            val stdoutPartial = StringBuilder()
            val stderrPartial = StringBuilder()
            var lastRxTimeMs = System.currentTimeMillis()
            var confirmedExecution = false
            var lastQmpProbeMs = 0L

            try {
                while (monitoring.get()) {
                    val gotData = drainStreams(listener, stdoutPartial, stderrPartial)
                    val now = System.currentTimeMillis()
                    if (gotData) {
                        lastRxTimeMs = now
                    } else if (now - lastRxTimeMs >= PROMPT_FLUSH_IDLE_MS) {
                        if (stdoutPartial.isNotEmpty()) {
                            val line = stdoutPartial.toString()
                            parseLineForBootStage(line, listener)
                            listener.onOutput(line, false)
                            stdoutPartial.setLength(0)
                        }
                        if (stderrPartial.isNotEmpty()) {
                            val line = stderrPartial.toString()
                            parseLineForBootStage(line, listener)
                            listener.onOutput(line, true)
                            stderrPartial.setLength(0)
                        }
                    }

                    if (!nativeIsProcessAlive(pid)) {
                        drainStreams(listener, stdoutPartial, stderrPartial)
                        if (stdoutPartial.isNotEmpty()) {
                            val line = stdoutPartial.toString()
                            parseLineForBootStage(line, listener)
                            listener.onOutput(line, false)
                            stdoutPartial.setLength(0)
                        }
                        if (stderrPartial.isNotEmpty()) {
                            val line = stderrPartial.toString()
                            parseLineForBootStage(line, listener)
                            listener.onOutput(line, true)
                            stderrPartial.setLength(0)
                        }
                        val exitCode = nativeGetLastExitCode()
                        currentPid = -1
                        monitoring.set(false)
                        currentBootStage = AndroidBootStage.OFFLINE
                        val exitState = if (exitCode == 0) VmLifecycleState.STOPPED else VmLifecycleState.ERROR
                        val exitMsg = "QEMU process pid=$pid terminated (exit=$exitCode)"
                        updateLifecycle(exitState, exitMsg, listener)
                        listener.onBootStageChanged(AndroidBootStage.OFFLINE, exitMsg)
                        listener.onOutput(exitMsg, exitCode != 0)
                        listener.onStateChanged(false, -1, exitCode)
                        break
                    }

                    if (!confirmedExecution && (now - lastQmpProbeMs >= 200L)) {
                        lastQmpProbeMs = now
                        val qmpFile = File(getQmpSocketPath())
                        if (qmpFile.exists()) {
                            val qmpReply = sendQmpCommand("query-status")
                            if (qmpReply.contains("\"return\"") && !qmpReply.contains("\"error\"")) {
                                confirmedExecution = true
                                if (currentBootStage == AndroidBootStage.STARTING_QEMU) {
                                    currentBootStage = AndroidBootStage.QMP_CONNECTED
                                    listener.onBootStageChanged(AndroidBootStage.QMP_CONNECTED, "QMP monitor verified live QEMU vCPU")
                                }
                                if (qmpReply.contains("\"paused\"")) {
                                    updateLifecycle(VmLifecycleState.PAUSED, "QMP reports VM paused", listener)
                                }
                                listener.onOutput("[QMP] Confirmed active VM: $qmpReply", false)
                                listener.onGuestConfirmed(pid, qmpReply)
                            }
                        }
                    }

                    Thread.sleep(60)
                }
            } catch (t: Throwable) {
                Log.e(TAG, "Monitor loop error", t)
                monitoring.set(false)
            }
        }
    }

    fun isRunning(): Boolean {
        val pid = currentPid
        return pid > 0 && nativeIsProcessAlive(pid)
    }

    fun sendSerialCommand(command: String): Boolean {
        if (!isRunning()) return false
        return nativeWriteStdin(if (command.endsWith("\n")) command else "$command\n")
    }

    fun buildQmpCommandJson(executeCommand: String, argumentsJson: String? = null): String {
        return if (argumentsJson.isNullOrBlank()) {
            "{\"execute\":\"$executeCommand\"}"
        } else {
            "{\"execute\":\"$executeCommand\",\"arguments\":$argumentsJson}"
        }
    }

    fun sendQmpCommand(executeCommand: String, argumentsJson: String? = null): String {
        if (!isRunning()) {
            return "{\"error\":\"QEMU process is not running\"}"
        }
        val sockPath = getQmpSocketPath()
        if (!File(sockPath).exists()) {
            return "{\"error\":\"QMP socket not created at $sockPath\"}"
        }
        synchronized(qmpLock) {
            return try {
                LocalSocket(LocalSocket.SOCKET_STREAM).use { socket ->
                    socket.connect(LocalSocketAddress(sockPath, LocalSocketAddress.Namespace.FILESYSTEM))
                    socket.soTimeout = 3000
                    val reader = BufferedReader(InputStreamReader(socket.inputStream))
                    val writer = socket.outputStream.bufferedWriter()
                    val greeting = reader.readLine()
                    writer.write("{\"execute\":\"qmp_capabilities\"}\n")
                    writer.flush()
                    reader.readLine()
                    writer.write("${buildQmpCommandJson(executeCommand, argumentsJson)}\n")
                    writer.flush()
                    val response = reader.readLine() ?: ""
                    "greeting=$greeting | response=$response"
                }
            } catch (e: Exception) {
                "{\"error\":\"${e.message}\"}"
            }
        }
    }

    fun stopVirtualMachine(force: Boolean = false, listener: VmEventListener? = null): Int {
        val pid = currentPid
        if (pid <= 0) return -1
        monitoring.set(false)
        val exitCode = try {
            nativeStopQemu(pid, force)
        } catch (_: Throwable) {
            -1
        }
        currentPid = -1
        currentBootStage = AndroidBootStage.OFFLINE
        val qmpSocket = File(getQmpSocketPath())
        if (qmpSocket.exists()) qmpSocket.delete()
        updateLifecycle(VmLifecycleState.STOPPED, "VM stopped by user (exit=$exitCode)", listener)
        listener?.onBootStageChanged(AndroidBootStage.OFFLINE, "VM stopped by user (exit=$exitCode)")
        listener?.onStateChanged(false, -1, exitCode)
        return exitCode
    }

    fun restartVirtualMachine(config: VmLaunchConfig, listener: VmEventListener): Int {
        stopVirtualMachine(force = false, listener = listener)
        try {
            Thread.sleep(250)
        } catch (_: InterruptedException) {
        }
        return startVirtualMachine(config, listener)
    }
}
