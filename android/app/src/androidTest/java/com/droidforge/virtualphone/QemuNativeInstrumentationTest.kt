package com.droidforge.virtualphone

import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.droidforge.virtualphone.vm.GuestVmEngine
import com.droidforge.virtualphone.vm.VmEventListener
import com.droidforge.virtualphone.vm.VmLaunchConfig
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.util.Collections
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

@RunWith(AndroidJUnit4::class)
class QemuNativeInstrumentationTest {

    private fun extractBiosIfPresent(context: android.content.Context): String? {
        val dest = File(context.filesDir, "edk2-aarch64-code.fd")
        if (!dest.exists()) {
            try {
                context.assets.open("qemu/edk2-aarch64-code.fd").use { input ->
                    dest.outputStream().use { output -> input.copyTo(output) }
                }
            } catch (_: Exception) {
                return null
            }
        }
        return if (dest.exists()) dest.absolutePath else null
    }

    @Test
    fun verifyNativeQemuBinariesAndQcow2Creation() {
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val engine = GuestVmEngine(context)

        assertTrue(
            "libqemu-system-aarch64.so must exist and be executable in nativeLibraryDir",
            engine.isQemuBinaryInstalled()
        )
        assertTrue(
            "libqemu-img.so must exist and be executable in nativeLibraryDir",
            File(engine.getNativeQemuImgPath()).canExecute()
        )

        val testDisk = File(context.cacheDir, "instrumentation-test-disk.qcow2")
        if (testDisk.exists()) testDisk.delete()

        val (created, msg) = engine.createDiskImage(testDisk.absolutePath, 1)
        assertTrue("qemu-img failed to create qcow2 disk: $msg", created)
        assertTrue("qcow2 file should exist and be non-empty", testDisk.exists() && testDisk.length() > 0)
        testDisk.delete()
    }

    @Test
    fun verifyRealQemuStartStdoutQmpStopAndRestart() {
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val engine = GuestVmEngine(context)

        val testDisk = File(context.cacheDir, "qemu-lifecycle-test.qcow2")
        if (testDisk.exists()) testDisk.delete()
        val (created, msg) = engine.createDiskImage(testDisk.absolutePath, 1)
        assertTrue("Failed to create test disk via qemu-img: $msg", created)

        val biosPath = extractBiosIfPresent(context)
        val capturedOutput = Collections.synchronizedList(mutableListOf<String>())
        val qmpReadyLatch = CountDownLatch(1)

        val listener = object : VmEventListener {
            override fun onOutput(line: String, isError: Boolean) {
                capturedOutput.add(if (isError) "[ERR] $line" else line)
            }

            override fun onStateChanged(running: Boolean, pid: Int, exitCode: Int?) {
                if (running && pid > 0) {
                    qmpReadyLatch.countDown()
                }
            }
        }

        val args = engine.buildQemuArguments(
            VmLaunchConfig(
                cpuCores = 2,
                ramMb = 2048,
                diskPath = testDisk.absolutePath
            )
        ).toList()
        if (engine.isHost64Bit()) {
            assertTrue("64-bit host should enable tcg,thread=multi", args.contains("tcg,thread=multi"))
            assertTrue("64-bit host should allow 2048M RAM", args.contains("2048M"))
        } else {
            assertTrue("32-bit host must use tcg,thread=single (TCG_OVERSIZED_GUEST)", args.contains("tcg,thread=single"))
            assertTrue("32-bit host must clamp RAM <= 768M", args.contains("768M"))
        }

        val config = VmLaunchConfig(
            name = "DroidForge-Test-${engine.getRuntimeAbi()}",
            cpuCores = 2,
            ramMb = 512,
            diskPath = testDisk.absolutePath,
            biosPath = biosPath,
            enableNetworking = true,
            useKvmIfAvailable = false
        )

        try {
            val pid1 = engine.startVirtualMachine(config, listener)
            assertTrue("Expected real QEMU pid > 0, got $pid1", pid1 > 0)
            assertTrue("QEMU state latch should signal running", qmpReadyLatch.await(3, TimeUnit.SECONDS))
            assertTrue("nativeIsProcessAlive must report true for live QEMU process", engine.isRunning())

            // Wait up to 5 seconds for QMP socket creation and real QMP greeting + response
            val qmpSock = File(engine.getQmpSocketPath())
            val deadline = System.currentTimeMillis() + 5000L
            while (!qmpSock.exists() && System.currentTimeMillis() < deadline) {
                Thread.sleep(100)
            }
            assertTrue("QMP Unix socket must exist at ${qmpSock.absolutePath}", qmpSock.exists())

            val qmpStatus = engine.sendQmpCommand("query-status")
            assertTrue("Expected real QMP JSON response containing return/QMP, got: $qmpStatus",
                qmpStatus.contains("QMP") && qmpStatus.contains("\"return\"") && !qmpStatus.contains("\"error\"")
            )

            // Verify real stdout/stderr lines (Exec line + any firmware/serial output)
            assertTrue("Captured output should contain real execution/process lines", capturedOutput.isNotEmpty())

            // Stop and verify termination
            engine.stopVirtualMachine(force = false, listener = listener)
            assertFalse("QEMU process must no longer be alive after stop", engine.isRunning())
            assertEquals(-1, engine.currentPid)

            // Restart and verify a new PID is spawned
            val pid2 = engine.restartVirtualMachine(config, listener)
            assertTrue("Expected new real QEMU pid > 0 after restart, got $pid2", pid2 > 0)
            assertNotEquals("Restarted QEMU must receive a new OS PID", pid1, pid2)
            assertTrue("Restarted QEMU must be alive", engine.isRunning())
        } finally {
            engine.stopVirtualMachine(force = true, listener = listener)
            testDisk.delete()
        }
    }

    @Test
    fun verifyRealArm64GuestBootUnameMWhenImagesPresent() {
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val diskFile = File(context.filesDir, "ubuntu-24.04-arm64.qcow2")
        val kernelFile = File(context.filesDir, "vmlinuz-arm64")
        val initrdFile = File(context.filesDir, "initrd-arm64")

        // Only executes full OS boot test when real guest kernel + rootfs are pushed onto the device
        assumeTrue(
            "Skipping full Ubuntu guest boot test: push ubuntu-24.04-arm64.qcow2, vmlinuz-arm64, initrd-arm64 to filesDir first",
            diskFile.exists() && kernelFile.exists() && initrdFile.exists()
        )

        val engine = GuestVmEngine(context)
        val uartLines = Collections.synchronizedList(mutableListOf<String>())
        val shellPromptLatch = CountDownLatch(1)
        val unameLatch = CountDownLatch(1)

        val listener = object : VmEventListener {
            override fun onOutput(line: String, isError: Boolean) {
                uartLines.add(line)
                if (line.contains("login:") || line.contains("# ") || line.contains("$ ")) {
                    shellPromptLatch.countDown()
                }
                if (line.trim() == "aarch64") {
                    unameLatch.countDown()
                }
            }

            override fun onStateChanged(running: Boolean, pid: Int, exitCode: Int?) {}
        }

        try {
            val pid = engine.startVirtualMachine(
                VmLaunchConfig(
                    diskPath = diskFile.absolutePath,
                    kernelPath = kernelFile.absolutePath,
                    initrdPath = initrdFile.absolutePath,
                    biosPath = extractBiosIfPresent(context)
                ),
                listener
            )
            assertTrue("Guest boot requires pid > 0", pid > 0)
            assertTrue("Timed out waiting for UART shell/login prompt", shellPromptLatch.await(180, TimeUnit.SECONDS))

            assertTrue("Failed to send uname -m over UART stdin", engine.sendSerialCommand("uname -m"))
            assertTrue("Expected guest uname -m UART output to contain aarch64", unameLatch.await(15, TimeUnit.SECONDS))
        } finally {
            engine.stopVirtualMachine(force = true, listener = listener)
        }
    }
}
