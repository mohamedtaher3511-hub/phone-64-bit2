package com.droidforge.virtualphone

import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.droidforge.virtualphone.vm.CloudInitSeedGenerator
import com.droidforge.virtualphone.vm.DiskImageManager
import com.droidforge.virtualphone.vm.DiskImportListener
import com.droidforge.virtualphone.vm.DiskStatus
import com.droidforge.virtualphone.vm.GuestVmEngine
import com.droidforge.virtualphone.vm.QemuBinaryStatus
import com.droidforge.virtualphone.vm.UbuntuDownloadManager
import com.droidforge.virtualphone.vm.VmEventListener
import com.droidforge.virtualphone.vm.VmLaunchConfig
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.util.Collections
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

@RunWith(AndroidJUnit4::class)
class QemuNativeInstrumentationTest {

    private fun extractBiosIfPresent(context: android.content.Context): String? {
        val dest = File(context.filesDir, "edk2-aarch64-code.fd")
        if (!dest.exists() || dest.length() < 1024L * 1024L) {
            try {
                context.assets.open("qemu/edk2-aarch64-code.fd").use { input ->
                    dest.outputStream().use { output -> input.copyTo(output) }
                }
            } catch (_: Exception) {
                return null
            }
        }
        return if (dest.exists() && dest.length() >= 1024L * 1024L) dest.absolutePath else null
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

        val probed = engine.probeQemuBinary()
        assertTrue(
            "Expected QEMU --version execution probe to succeed, got: $probed",
            probed is QemuBinaryStatus.Ready && probed.versionBanner.contains("9.1")
        )

        val testDisk = File(context.cacheDir, "instrumentation-test-disk.qcow2")
        if (testDisk.exists()) testDisk.delete()

        val (created, msg) = engine.createDiskImage(testDisk.absolutePath, 1)
        assertTrue("qemu-img failed to create qcow2 disk: $msg", created)
        assertTrue("qcow2 file should exist and be non-empty", testDisk.exists() && testDisk.length() > 0)

        val validation = DiskImageManager(context).validateQcow2File(testDisk)
        assertTrue("qemu-img generated file must pass QCOW2 header validation: ${validation.errorMessage}", validation.valid)
        testDisk.delete()
    }

    @Test
    fun verifyCanonicalSha256SumsParsingAndHashVerification() {
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val dlManager = UbuntuDownloadManager(context)

        val sampleSums = """
            50e24e1fb79e89116e939d90aa7738f7af48c442fa1bc2510131e0b39c50348e *noble-server-cloudimg-arm64.img
            aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa *noble-server-cloudimg-amd64.img
        """.trimIndent()

        val parsed = UbuntuDownloadManager.parseSha256FromSums(sampleSums)
        assertEquals("50e24e1fb79e89116e939d90aa7738f7af48c442fa1bc2510131e0b39c50348e", parsed)
        assertNull(UbuntuDownloadManager.parseSha256FromSums(sampleSums, "nonexistent.img"))

        val tempSample = File(context.cacheDir, "sha256-test-sample.bin")
        try {
            tempSample.writeBytes("droidforge-qemu-9.1-arm64".toByteArray(Charsets.UTF_8))
            val digest1 = dlManager.computeFileSha256(tempSample)
            assertEquals(64, digest1.length)
            assertEquals(digest1, dlManager.computeFileSha256(tempSample))

            // Mutate 1 byte and verify hash detects corruption
            tempSample.writeBytes("droidforge-qemu-9.1-arm32".toByteArray(Charsets.UTF_8))
            val digest2 = dlManager.computeFileSha256(tempSample)
            assertNotEquals(digest1, digest2)
        } finally {
            tempSample.delete()
        }
    }

    @Test
    fun verifyCloudInitSeedIsoGenerationAndCidataHeader() {
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val generator = CloudInitSeedGenerator(context)
        val first = generator.ensureSeedIso()
        val isoFile = File(first.isoPath)

        assertTrue("Seed ISO must exist at ${first.isoPath}", isoFile.exists())
        assertTrue("Seed ISO must pass CIDATA ISO-9660 + Joliet validation", CloudInitSeedGenerator.validateCidataIso(isoFile))
        assertEquals("ubuntu", first.username)
        assertTrue("Generated password must be >= 12 chars", first.password.length >= 12)

        val rawBytes = isoFile.readBytes()
        val utf16UserData = "user-data".toByteArray(Charsets.UTF_16BE)
        val utf16MetaData = "meta-data".toByteArray(Charsets.UTF_16BE)
        assertTrue("ISO Joliet directory must include user-data", containsSubarray(rawBytes, utf16UserData))
        assertTrue("ISO Joliet directory must include meta-data", containsSubarray(rawBytes, utf16MetaData))

        val second = generator.ensureSeedIso()
        assertEquals("Password must persist across repeated calls", first.password, second.password)
    }

    private fun containsSubarray(haystack: ByteArray, needle: ByteArray): Boolean {
        if (needle.isEmpty() || haystack.size < needle.size) return false
        outer@ for (i in 0..(haystack.size - needle.size)) {
            for (j in needle.indices) {
                if (haystack[i + j] != needle[j]) continue@outer
            }
            return true
        }
        return false
    }

    @Test
    fun verifyDiskImportPersistenceAndMissingInvalidRejection() {
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val engine = GuestVmEngine(context)
        val diskManager = DiskImageManager(context)
        val logs = Collections.synchronizedList(mutableListOf<String>())

        val listener = object : VmEventListener {
            override fun onOutput(line: String, isError: Boolean) {
                logs.add(if (isError) "[ERR] $line" else line)
            }

            override fun onStateChanged(running: Boolean, pid: Int, exitCode: Int?) {}
        }

        // 1. Verify missing disk rejection without starting QEMU
        val missingPid = engine.startVirtualMachine(
            VmLaunchConfig(diskPath = File(context.cacheDir, "does-not-exist.qcow2").absolutePath),
            listener
        )
        assertEquals(-10, missingPid)
        assertFalse(engine.isRunning())
        assertTrue(logs.any { it.contains("Guest disk image not found") })

        // 2. Verify invalid non-QCOW2 file rejection during import AND launch
        val fakeDisk = File(context.cacheDir, "fake-disk.qcow2")
        fakeDisk.writeText("THIS IS NOT A VALID QCOW2 FILE HEADER EVEN IF PADDED WITH EXTRA BYTES FOR TESTING PURPOSES 1234567890")
        try {
            val badImport = diskManager.importFromLocalFile(fakeDisk)
            assertTrue("Non-QCOW2 file must be rejected on import", badImport.isFailure)

            val invalidPid = engine.startVirtualMachine(
                VmLaunchConfig(diskPath = fakeDisk.absolutePath),
                listener
            )
            assertEquals(-11, invalidPid)
            assertFalse(engine.isRunning())
            assertTrue(logs.any { it.contains("Invalid QCOW2") })
        } finally {
            fakeDisk.delete()
        }

        // 3. Verify genuine QCOW2 import preserves original file, emits progress, and persists across reopen
        val sourceDisk = File(context.cacheDir, "ubuntu-test-import.qcow2")
        if (sourceDisk.exists()) sourceDisk.delete()
        val (created, msg) = engine.createDiskImage(sourceDisk.absolutePath, 1)
        assertTrue("Failed to create source QCOW2 image: $msg", created)

        val progressCallbacks = AtomicInteger(0)
        var importedPath: String? = null
        try {
            val importResult = diskManager.importFromLocalFile(
                sourceDisk,
                object : DiskImportListener {
                    override fun onProgress(fileName: String, bytesCopied: Long, totalBytes: Long) {
                        progressCallbacks.incrementAndGet()
                    }
                }
            )
            assertTrue("Valid QCOW2 import should succeed: ${importResult.exceptionOrNull()?.message}", importResult.isSuccess)
            val ready = importResult.getOrThrow()
            importedPath = ready.path

            assertTrue("Import progress callback should fire", progressCallbacks.get() > 0)
            assertTrue("Original source file must NOT be deleted", sourceDisk.exists())
            assertTrue("Imported copy must exist in app filesDir", File(ready.path).exists())
            assertEquals(sourceDisk.length(), File(ready.path).length())

            // Re-instantiate DiskImageManager to verify persistence across app restart
            val reopenedStatus = DiskImageManager(context).resolveActiveDisk()
            assertTrue("Expected DiskStatus.Ready after reopen, got $reopenedStatus", reopenedStatus is DiskStatus.Ready)
            assertEquals(ready.path, (reopenedStatus as DiskStatus.Ready).path)
        } finally {
            sourceDisk.delete()
            importedPath?.let { File(it).delete() }
            diskManager.clearActiveDiskPreference()
        }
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
        val seedInfo = CloudInitSeedGenerator(context).ensureSeedIso()
        val capturedOutput = Collections.synchronizedList(mutableListOf<String>())
        val qmpReadyLatch = CountDownLatch(1)
        val guestConfirmedLatch = CountDownLatch(1)

        val listener = object : VmEventListener {
            override fun onOutput(line: String, isError: Boolean) {
                capturedOutput.add(if (isError) "[ERR] $line" else line)
            }

            override fun onStateChanged(running: Boolean, pid: Int, exitCode: Int?) {
                if (running && pid > 0) {
                    qmpReadyLatch.countDown()
                }
            }

            override fun onGuestConfirmed(pid: Int, qmpSummary: String?) {
                guestConfirmedLatch.countDown()
            }
        }

        val args = engine.buildQemuArguments(
            VmLaunchConfig(
                cpuCores = 2,
                ramMb = 2048,
                diskPath = testDisk.absolutePath,
                seedIsoPath = seedInfo.isoPath
            )
        ).toList()
        assertTrue("Args must attach primary virtio-blk drive", args.any { it.contains("drive=hd0,bootindex=1") })
        assertTrue("Args must attach cloud-init CIDATA drive", args.any { it.contains("id=cidata") })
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
            seedIsoPath = seedInfo.isoPath,
            enableNetworking = true,
            useKvmIfAvailable = false
        )

        try {
            val pid1 = engine.startVirtualMachine(config, listener)
            assertTrue("Expected real QEMU pid > 0, got $pid1", pid1 > 0)
            assertTrue("QEMU state latch should signal starting", qmpReadyLatch.await(3, TimeUnit.SECONDS))
            assertTrue("QEMU monitor must confirm live QMP execution", guestConfirmedLatch.await(6, TimeUnit.SECONDS))
            assertTrue("nativeIsProcessAlive must report true for live QEMU process", engine.isRunning())

            val qmpStatus = engine.sendQmpCommand("query-status")
            assertNotNull(qmpStatus)
            assertTrue(
                "Expected real QMP JSON response containing return/QMP, got: $qmpStatus",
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
        val diskStatus = DiskImageManager(context).resolveActiveDisk()
        val biosPath = extractBiosIfPresent(context)
        val kernelFile = File(context.filesDir, "vmlinuz-arm64")
        val initrdFile = File(context.filesDir, "initrd-arm64")

        // Executes full Ubuntu ARM64 boot whenever disk + (UEFI BIOS or kernel+initrd) are present
        assumeTrue(
            "Skipping full Ubuntu guest boot test: download or import QCOW2 disk and ensure edk2-aarch64-code.fd exists",
            diskStatus is DiskStatus.Ready && (biosPath != null || (kernelFile.exists() && initrdFile.exists()))
        )
        val diskPath = (diskStatus as DiskStatus.Ready).path
        val seedInfo = CloudInitSeedGenerator(context).ensureSeedIso()

        val engine = GuestVmEngine(context)
        val uartLines = Collections.synchronizedList(mutableListOf<String>())
        val loginPromptLatch = CountDownLatch(1)
        val passwordPromptLatch = CountDownLatch(1)
        val shellPromptLatch = CountDownLatch(1)
        val unameLatch = CountDownLatch(1)

        val listener = object : VmEventListener {
            override fun onOutput(line: String, isError: Boolean) {
                uartLines.add(line)
                if (line.contains("login:")) {
                    loginPromptLatch.countDown()
                }
                if (line.contains("Password:")) {
                    passwordPromptLatch.countDown()
                }
                if (line.contains("# ") || line.contains("$ ") || line.contains(":~$")) {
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
                    cpuCores = if (engine.isHost64Bit()) 4 else 2,
                    ramMb = if (engine.isHost64Bit()) 2048 else 768,
                    diskPath = diskPath,
                    kernelPath = if (kernelFile.exists()) kernelFile.absolutePath else null,
                    initrdPath = if (initrdFile.exists()) initrdFile.absolutePath else null,
                    biosPath = biosPath,
                    seedIsoPath = seedInfo.isoPath
                ),
                listener
            )
            assertTrue("Guest boot requires pid > 0", pid > 0)

            val sawLoginOrShell = loginPromptLatch.await(240, TimeUnit.SECONDS) || shellPromptLatch.getCount() == 0L
            assertTrue("Timed out waiting for Ubuntu UART login/shell prompt", sawLoginOrShell)

            if (shellPromptLatch.getCount() > 0L) {
                assertTrue("Failed sending cloud-init username over UART", engine.sendSerialCommand(seedInfo.username))
                assertTrue("Timed out waiting for UART Password prompt", passwordPromptLatch.await(20, TimeUnit.SECONDS))
                assertTrue("Failed sending cloud-init password over UART", engine.sendSerialCommand(seedInfo.password))
                assertTrue("Timed out waiting for authenticated Ubuntu bash prompt", shellPromptLatch.await(30, TimeUnit.SECONDS))
            }

            assertTrue("Failed to send uname -m over UART stdin", engine.sendSerialCommand("uname -m"))
            assertTrue("Expected guest uname -m UART output to contain aarch64", unameLatch.await(15, TimeUnit.SECONDS))
        } finally {
            engine.stopVirtualMachine(force = true, listener = listener)
        }
    }
}
