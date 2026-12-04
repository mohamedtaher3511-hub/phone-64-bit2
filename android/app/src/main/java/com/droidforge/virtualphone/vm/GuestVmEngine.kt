package com.droidforge.virtualphone.vm

import android.content.Context
import android.net.LocalSocket
import android.net.LocalSocketAddress
import android.util.Log
import java.io.BufferedReader
import java.io.File
import java.io.InputStreamReader
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

data class VmLaunchConfig(
    val name: String = "DroidForge-ARM64",
    val cpuCores: Int = 4,
    val ramMb: Int = 2048,
    val diskPath: String,
    val diskFormat: String = "qcow2",
    val kernelPath: String? = null,
    val initrdPath: String? = null,
    val kernelAppend: String = "console=ttyAMA0 root=/dev/vda1 rw",
    val biosPath: String? = null,
    val enableNetworking: Boolean = true,
    val useKvmIfAvailable: Boolean = false
)

interface VmEventListener {
    fun onOutput(line: String, isError: Boolean)
    fun onStateChanged(running: Boolean, pid: Int, exitCode: Int?)
}

class GuestVmEngine(private val context: Context) {
    companion object {
        private const val TAG = "GuestVmEngine"

        init {
            System.loadLibrary("qemu_native_bridge")
        }
    }

    private external fun nativeFileExistsExecutable(path: String): Boolean
    private external fun nativeStartQemu(qemuPath: String, args: Array<String>): Int
    private external fun nativeIsProcessAlive(pid: Int): Boolean
    private external fun nativeGetLastExitCode(): Int
    private external fun nativeReadOutput(readStderr: Boolean): String?
    private external fun nativeWriteStdin(input: String): Boolean
    private external fun nativeStopQemu(pid: Int, forceKill: Boolean): Int

    private val ioExecutor = Executors.newSingleThreadExecutor()
    private val monitoring = AtomicBoolean(false)

    @Volatile
    var currentPid: Int = -1
        private set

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

    fun buildQemuArguments(config: VmLaunchConfig): Array<String> {
        val args = mutableListOf<String>()
        val kvmDevice = File("/dev/kvm")
        val useKvm = config.useKvmIfAvailable && kvmDevice.exists() && kvmDevice.canRead() && kvmDevice.canWrite()

        args += listOf("-name", config.name)
        args += listOf("-machine", "virt,gic-version=3")
        if (useKvm) {
            args += listOf("-accel", "kvm")
            args += listOf("-cpu", "host")
        } else {
            args += listOf("-accel", "tcg,thread=multi")
            args += listOf("-cpu", "cortex-a57")
        }

        args += listOf("-smp", config.cpuCores.coerceIn(1, 8).toString())
        args += listOf("-m", "${config.ramMb.coerceAtLeast(256)}M")
        args += listOf("-nographic")
        args += listOf("-serial", "stdio")
        args += listOf("-qmp", "unix:${getQmpSocketPath()},server=on,wait=off")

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
            "-device", "virtio-blk-pci,drive=hd0"
        )

        if (config.enableNetworking) {
            args += listOf(
                "-netdev", "user,id=net0",
                "-device", "virtio-net-pci,netdev=net0"
            )
        }

        return args.toTypedArray()
    }

    fun startVirtualMachine(config: VmLaunchConfig, listener: VmEventListener): Int {
        val qemuBin = getNativeQemuBinaryPath()
        if (!nativeFileExistsExecutable(qemuBin)) {
            listener.onOutput("ERROR: Compiled QEMU binary missing or non-executable at $qemuBin", true)
            listener.onStateChanged(false, -1, -2)
            return -2
        }

        val diskFile = File(config.diskPath)
        if (!diskFile.exists()) {
            listener.onOutput("ERROR: Guest disk image not found at ${config.diskPath}", true)
            listener.onStateChanged(false, -1, -10)
            return -10
        }

        val qmpSocket = File(getQmpSocketPath())
        if (qmpSocket.exists()) qmpSocket.delete()

        val args = buildQemuArguments(config)
        Log.i(TAG, "Starting $qemuBin ${args.joinToString(" ")}")
        listener.onOutput("Exec: $qemuBin ${args.joinToString(" ")}", false)

        val pid = nativeStartQemu(qemuBin, args)
        if (pid <= 0) {
            listener.onOutput("ERROR: nativeStartQemu failed with code $pid", true)
            listener.onStateChanged(false, -1, pid)
            return pid
        }

        currentPid = pid
        if (nativeIsProcessAlive(pid)) {
            listener.onStateChanged(true, pid, null)
            startProcessMonitor(pid, listener)
        } else {
            val exitCode = nativeGetLastExitCode()
            currentPid = -1
            listener.onOutput("ERROR: QEMU exited immediately with code $exitCode", true)
            listener.onStateChanged(false, -1, exitCode)
            return -1
        }
        return pid
    }

    private fun startProcessMonitor(pid: Int, listener: VmEventListener) {
        monitoring.set(true)
        ioExecutor.execute {
            try {
                while (monitoring.get()) {
                    val outChunk = nativeReadOutput(false)
                    if (!outChunk.isNullOrEmpty()) {
                        outChunk.lineSequence().filter { it.isNotEmpty() }.forEach {
                            listener.onOutput(it, false)
                        }
                    }

                    val errChunk = nativeReadOutput(true)
                    if (!errChunk.isNullOrEmpty()) {
                        errChunk.lineSequence().filter { it.isNotEmpty() }.forEach {
                            listener.onOutput(it, true)
                        }
                    }

                    if (!nativeIsProcessAlive(pid)) {
                        val exitCode = nativeGetLastExitCode()
                        currentPid = -1
                        monitoring.set(false)
                        listener.onOutput("QEMU process pid=$pid terminated (exit=$exitCode)", exitCode != 0)
                        listener.onStateChanged(false, -1, exitCode)
                        break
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

    fun sendQmpCommand(executeCommand: String): String {
        val sockPath = getQmpSocketPath()
        if (!File(sockPath).exists()) {
            return "{\"error\":\"QMP socket not created\"}"
        }
        return try {
            LocalSocket(LocalSocket.SOCKET_STREAM).use { socket ->
                socket.connect(LocalSocketAddress(sockPath, LocalSocketAddress.Namespace.FILESYSTEM))
                val reader = BufferedReader(InputStreamReader(socket.inputStream))
                val writer = socket.outputStream.bufferedWriter()
                val greeting = reader.readLine()
                writer.write("{\"execute\":\"qmp_capabilities\"}\n")
                writer.flush()
                reader.readLine()
                writer.write("{\"execute\":\"$executeCommand\"}\n")
                writer.flush()
                val response = reader.readLine() ?: ""
                "greeting=$greeting | response=$response"
            }
        } catch (e: Exception) {
            "{\"error\":\"${e.message}\"}"
        }
    }

    fun stopVirtualMachine(force: Boolean = false, listener: VmEventListener? = null): Int {
        val pid = currentPid
        if (pid <= 0) return 0
        monitoring.set(false)
        val exitCode = nativeStopQemu(pid, force)
        currentPid = -1
        listener?.onStateChanged(false, -1, exitCode)
        return exitCode
    }

    fun restartVirtualMachine(config: VmLaunchConfig, listener: VmEventListener): Int {
        stopVirtualMachine(force = false, listener = listener)
        return startVirtualMachine(config, listener)
    }
}
