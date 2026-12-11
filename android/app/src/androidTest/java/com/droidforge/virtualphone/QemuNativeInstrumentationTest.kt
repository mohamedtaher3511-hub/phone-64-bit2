package com.droidforge.virtualphone

import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.droidforge.virtualphone.vm.AndroidBootStage
import com.droidforge.virtualphone.vm.AndroidDisplayBridge
import com.droidforge.virtualphone.vm.AndroidGuestLaunchConfig
import com.droidforge.virtualphone.vm.AndroidGuestManager
import com.droidforge.virtualphone.vm.CloudInitSeedGenerator
import com.droidforge.virtualphone.vm.DiskImageManager
import com.droidforge.virtualphone.vm.DiskImportListener
import com.droidforge.virtualphone.vm.DiskStatus
import com.droidforge.virtualphone.vm.GuestAdbClient
import com.droidforge.virtualphone.vm.GuestOsType
import com.droidforge.virtualphone.vm.GuestVmEngine
import com.droidforge.virtualphone.vm.QemuBinaryStatus
import com.droidforge.virtualphone.vm.UbuntuDownloadManager
import com.droidforge.virtualphone.vm.VmEventListener
import com.droidforge.virtualphone.vm.VmLaunchConfig
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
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
        assertTrue("Ubuntu TCG args must stay on cortex-a57", args.contains("cortex-a57"))
        assertTrue("Ubuntu args must stay -nographic", args.contains("-nographic"))
        assertFalse("Ubuntu args must NOT attach Android vdb userdata", args.any { it.contains("id=vdb") })
        assertFalse("Ubuntu args must NOT open Android VNC", args.contains("-vnc"))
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

    @Test
    fun verifyAndroidGuestReadinessAndArgumentGeneration() {
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val engine = GuestVmEngine(context)
        val androidManager = AndroidGuestManager(context)

        val paths = androidManager.getPaths()
        assertNotNull("Android guest baseDir should be defined", paths.baseDir)
        assertEquals("Image", paths.kernelFile.name)
        assertEquals("ramdisk.img", paths.initrdFile.name)
        assertEquals("system.img", paths.systemDiskFile.name)
        assertEquals("vda.qcow2", paths.uefiSystemDiskFile.name)
        assertEquals("efi_vars.fd", paths.efiVarsFile.name)
        assertEquals("userdata.qcow2", paths.userdataDiskFile.name)
        assertNotEquals(
            "Android userdata path must stay separated from Ubuntu QCOW2 path",
            File(DiskImageManager(context).getDefaultDiskPath()).canonicalPath,
            paths.userdataDiskFile.canonicalPath
        )

        // 1. Initial readiness report without files
        val initialReport = androidManager.evaluateReadiness()
        assertFalse("Guest should not be bootable when kernel/system/vda.qcow2 are missing", initialReport.isBootable)
        assertFalse(initialReport.kernel.exists)
        assertFalse(initialReport.systemDisk.exists)
        assertFalse(initialReport.uefiSystemDisk.exists)
        assertTrue(initialReport.summary.contains("missing") || initialReport.summary.contains("Bundle"))

        // 2. Userdata init requires verified Android system image first; after placing valid UEFI QCOW2 vda.qcow2 it succeeds & persists
        val (blockedInit, blockedMsg) = androidManager.initUserdataDisk(engine, sizeGb = 2)
        assertFalse("initUserdataDisk should refuse before system image exists", blockedInit)
        assertTrue(blockedMsg.contains("Verify compatible"))

        val (_, vdaMsg) = engine.createDiskImage(paths.uefiSystemDiskFile.absolutePath, 1)
        assertTrue("vda.qcow2 creation failed: $vdaMsg", paths.uefiSystemDiskFile.exists())
        val (created, msg) = androidManager.initUserdataDisk(engine, sizeGb = 2)
        assertTrue("Userdata disk creation failed: $msg", created)
        assertTrue(paths.userdataDiskFile.exists() && paths.userdataDiskFile.length() > 0L)

        val validation = DiskImageManager(context).validateQcow2File(paths.userdataDiskFile)
        assertTrue("Userdata disk must be valid QCOW2: ${validation.errorMessage}", validation.valid)

        val (reinitSuccess, reinitMsg) = androidManager.initUserdataDisk(engine, sizeGb = 2)
        assertTrue("Re-initializing valid userdata disk should succeed: $reinitMsg", reinitSuccess)
        assertTrue(reinitMsg.contains("Existing persistent userdata QCOW2 preserved"))

        // 3. Reject fake/incompatible files even if named Image / system.img / ramdisk.img + check UEFI_DISK args
        val fakeKernel = File(context.cacheDir, "fake-kernel-Image")
        val fakeSystem = File(context.cacheDir, "fake-system.img")
        val fakeInitrd = File(context.cacheDir, "fake-ramdisk.img")
        try {
            fakeKernel.writeText("NOT_AN_ARM64_KERNEL")
            fakeSystem.writeText("NOT_AN_EXT4_SYSTEM")
            fakeInitrd.writeText("NOT_A_RAMDISK")

            assertFalse(androidManager.validateComponentFile(fakeKernel, com.droidforge.virtualphone.vm.AndroidComponentType.KERNEL).valid)
            assertFalse(androidManager.validateComponentFile(fakeSystem, com.droidforge.virtualphone.vm.AndroidComponentType.SYSTEM).valid)
            assertFalse(androidManager.validateComponentFile(fakeInitrd, com.droidforge.virtualphone.vm.AndroidComponentType.INITRD).valid)

            val biosPath = extractBiosIfPresent(context)
            val testEfiVarsQcow = File(context.cacheDir, "test-efi-vars.fd")
            val qcowEfiBytes = ByteArray(104).apply {
                this[0] = 'Q'.code.toByte()
                this[1] = 'F'.code.toByte()
                this[2] = 'I'.code.toByte()
                this[3] = 0xFB.toByte()
                java.nio.ByteBuffer.wrap(this).order(java.nio.ByteOrder.BIG_ENDIAN).apply {
                    putInt(4, 3)
                    putInt(20, 16)
                    putLong(24, 64L * 1024L * 1024L)
                    putInt(100, 104)
                }
            }
            testEfiVarsQcow.writeBytes(qcowEfiBytes)
            try {
                assertTrue(
                    "QCOW2 efi_vars.fd must pass EFI_VARS validation",
                    androidManager.validateComponentFile(testEfiVarsQcow, com.droidforge.virtualphone.vm.AndroidComponentType.EFI_VARS).valid
                )
                if (biosPath != null) {
                    val uefiArgs = engine.buildQemuArguments(
                        VmLaunchConfig(
                            name = "Android-UEFI-Test",
                            osType = GuestOsType.ANDROID,
                            cpuCores = 4,
                            ramMb = 2048,
                            androidConfig = AndroidGuestLaunchConfig(
                                bootProfile = com.droidforge.virtualphone.vm.AndroidBootProfile.UEFI_DISK,
                                biosPath = biosPath,
                                efiVarsPath = testEfiVarsQcow.absolutePath,
                                uefiSystemDiskPath = paths.uefiSystemDiskFile.absolutePath,
                                userdataDiskPath = paths.userdataDiskFile.absolutePath,
                                enableVirtioGpu = true,
                                enableVirtioInput = true
                            )
                        )
                    ).toList()
                    assertTrue("UEFI args must attach pflash0 BIOS with file.locking=off", uefiArgs.any { it.contains("if=pflash,unit=0") && it.contains("file.locking=off") })
                    assertTrue("UEFI args must detect QCOW2 efi_vars.fd format=qcow2 on pflash1", uefiArgs.any { it.contains("if=pflash,unit=1") && it.contains("format=qcow2") })
                    assertTrue("UEFI args must attach vda.qcow2 with discard=unmap", uefiArgs.any { it.contains("id=vda") && it.contains("discard=unmap,detect-zeroes=unmap") })
                    assertTrue("UEFI args must attach vda.qcow2 bootindex=0", uefiArgs.any { it.contains("drive=vda,bootindex=0") })
                    assertTrue("UEFI args must attach vdb userdata with discard=unmap", uefiArgs.any { it.contains("id=vdb") && it.contains("discard=unmap,detect-zeroes=unmap") })
                    assertTrue("UEFI args must attach vdb userdata bootindex=1", uefiArgs.any { it.contains("drive=vdb,bootindex=1") })
                    assertTrue("Android TCG args must use -cpu max,pauth-impdef=on", uefiArgs.contains("max,pauth-impdef=on"))
                    assertTrue("UEFI args must attach virtio-gpu-pci with EDID resolution", uefiArgs.any { it.startsWith("virtio-gpu-pci") && it.contains("xres=720") && it.contains("yres=1280") })
                    assertTrue("UEFI args must attach usb-tablet", uefiArgs.any { it.startsWith("usb-tablet") })
                }
            } finally {
                testEfiVarsQcow.delete()
            }

            val androidConfig = AndroidGuestLaunchConfig(
                bootProfile = com.droidforge.virtualphone.vm.AndroidBootProfile.DIRECT_KERNEL,
                kernelPath = fakeKernel.absolutePath,
                initrdPath = fakeInitrd.absolutePath,
                systemDiskPath = fakeSystem.absolutePath,
                systemDiskFormat = "raw",
                vendorDiskPath = null,
                userdataDiskPath = paths.userdataDiskFile.absolutePath,
                kernelAppend = AndroidGuestManager.RECOMMENDED_KERNEL_APPEND,
                enableVirtioGpu = true,
                enableVirtioInput = true
            )

            val vmConfig = VmLaunchConfig(
                name = "Android-Test-VM",
                osType = GuestOsType.ANDROID,
                cpuCores = 4,
                ramMb = 2048,
                androidConfig = androidConfig
            )

            val args = engine.buildQemuArguments(vmConfig).toList()
            assertTrue("Args must contain -kernel", args.contains("-kernel") && args.contains(fakeKernel.absolutePath))
            assertTrue("Args must contain -initrd", args.contains("-initrd") && args.contains(fakeInitrd.absolutePath))
            assertTrue("Args must contain -append with recommended append", args.contains("-append") && args.contains(AndroidGuestManager.RECOMMENDED_KERNEL_APPEND))
            assertTrue("Args must configure VirtIO system drive sys0", args.any { it.contains("id=sys0") } && args.any { it.contains("drive=sys0,bootindex=1") })
            assertTrue("Args must configure VirtIO userdata drive data0", args.any { it.contains("id=data0") } && args.any { it.contains("drive=data0") })
            assertTrue("Args must attach virtio-gpu-pci with EDID resolution", args.any { it.startsWith("virtio-gpu-pci") && it.contains("xres=720") && it.contains("yres=1280") })
            assertTrue("Args must attach virtio-tablet-pci", args.contains("virtio-tablet-pci"))
            assertTrue("Args must attach virtio-keyboard-pci", args.contains("virtio-keyboard-pci"))
            assertTrue("Args must specify -display none for Android", args.contains("-display") && args.contains("none"))
            assertTrue("Args must specify -vnc 127.0.0.1:1 for Android display server", args.contains("-vnc") && args.contains("127.0.0.1:1"))

            // Launch with fake kernel must be rejected (-24) without spawning QEMU
            val logs = mutableListOf<String>()
            val rejectPid = engine.startVirtualMachine(vmConfig, object : VmEventListener {
                override fun onOutput(line: String, isError: Boolean) {
                    logs.add(line)
                }
                override fun onStateChanged(running: Boolean, pid: Int, exitCode: Int?) {}
            })
            assertEquals("Start should fail with code -24 when kernel header is invalid", -24, rejectPid)
            assertTrue("Error log must mention incompatible kernel", logs.any { it.contains("Incompatible Android kernel") })
        } finally {
            fakeKernel.delete()
            fakeSystem.delete()
            fakeInitrd.delete()
            paths.uefiSystemDiskFile.delete()
            paths.userdataDiskFile.delete()
        }
    }

    @Test
    fun verifyAndroidDisplayBridgeAndBootStageDetection() {
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val engine = GuestVmEngine(context)

        // 1. Test Boot Stage & Lifecycle parsing transitions
        val recordedStages = mutableListOf<AndroidBootStage>()
        val listener = object : VmEventListener {
            override fun onOutput(line: String, isError: Boolean) {}
            override fun onStateChanged(running: Boolean, pid: Int, exitCode: Int?) {}
            override fun onBootStageChanged(stage: AndroidBootStage, detail: String) {
                recordedStages.add(stage)
            }
        }

        engine.parseLineForBootStage("[    0.000000] Linux version 6.1.0-android14 (gcc)", listener)
        assertEquals(AndroidBootStage.KERNEL_BOOTING, engine.currentBootStage)
        assertEquals(com.droidforge.virtualphone.vm.VmLifecycleState.BOOTING, engine.currentLifecycleState)

        engine.parseLineForBootStage("init: init first stage started", listener)
        assertEquals(AndroidBootStage.INIT_SECOND_STAGE, engine.currentBootStage)

        engine.parseLineForBootStage("init: starting service 'adbd'...", listener)
        assertEquals(AndroidBootStage.INIT_SECOND_STAGE, engine.currentBootStage)

        engine.parseLineForBootStage("SurfaceFlinger is starting...", listener)
        assertEquals(AndroidBootStage.GRAPHICS_ACTIVE, engine.currentBootStage)

        engine.parseLineForBootStage("[sys.boot_completed]: [1]", listener)
        assertEquals(AndroidBootStage.SYSTEM_READY, engine.currentBootStage)
        assertEquals(com.droidforge.virtualphone.vm.VmLifecycleState.RUNNING, engine.currentLifecycleState)

        engine.parseLineForBootStage("Kernel panic - not syncing: Fatal exception", listener)
        assertEquals(AndroidBootStage.BOOT_FAILED, engine.currentBootStage)
        assertEquals(com.droidforge.virtualphone.vm.VmLifecycleState.ERROR, engine.currentLifecycleState)

        // 2. Test QMP JSON payload formatting for input-send-event & query-status
        assertEquals("{\"execute\":\"query-status\"}", engine.buildQmpCommandJson("query-status"))
        assertEquals(
            "{\"execute\":\"input-send-event\",\"arguments\":{\"events\":[{\"type\":\"btn\",\"data\":{\"down\":true,\"button\":\"left\"}}]}}",
            engine.buildQmpCommandJson(
                "input-send-event",
                "{\"events\":[{\"type\":\"btn\",\"data\":{\"down\":true,\"button\":\"left\"}}]}"
            )
        )

        // 3. Test AndroidDisplayBridge instantiation, navigation methods, and text input
        val bridge = AndroidDisplayBridge(engine)
        assertEquals(AndroidDisplayBridge.DEFAULT_GUEST_WIDTH, bridge.guestWidth)
        assertEquals(AndroidDisplayBridge.DEFAULT_GUEST_HEIGHT, bridge.guestHeight)
        assertFalse("Bridge socket should initially be disconnected", bridge.stats.connected)

        bridge.pressBack()
        bridge.pressHome()
        bridge.pressMenu()
        bridge.pressPower()
        bridge.pressVolumeUp()
        bridge.pressVolumeDown()
        bridge.sendTextInput("hello\n")
        bridge.release()
    }

    @Test
    fun verifyGuestAdbApkInspectorAndQcow2VersionRejection() {
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val diskManager = DiskImageManager(context)

        // Verify corrupt QCOW2 header version mismatch is rejected cleanly
        val badHdr = ByteArray(104).apply {
            this[0] = 'Q'.code.toByte()
            this[1] = 'F'.code.toByte()
            this[2] = 'I'.code.toByte()
            this[3] = 0xFB.toByte()
            java.nio.ByteBuffer.wrap(this).order(java.nio.ByteOrder.BIG_ENDIAN).putInt(4, 99)
        }
        val badQcowRes = diskManager.validateQcow2Header(badHdr, badHdr.size, badHdr.size.toLong())
        assertFalse("Unsupported QCOW2 version 99 must be rejected", badQcowRes.valid)
        assertTrue(badQcowRes.errorMessage?.contains("version") == true)

        // Verify GuestAdbClient inspects ARM64 APK inside app cache
        val sampleApk = File(context.cacheDir, "inst-arm64-test.apk")
        try {
            ZipOutputStream(sampleApk.outputStream()).use { zos ->
                zos.putNextEntry(ZipEntry("AndroidManifest.xml")); zos.write(byteArrayOf(3, 0, 8, 0)); zos.closeEntry()
                zos.putNextEntry(ZipEntry("classes.dex")); zos.write(byteArrayOf(1, 2, 3, 4)); zos.closeEntry()
                zos.putNextEntry(ZipEntry("lib/arm64-v8a/libdummy.so")); zos.write(byteArrayOf(0x7F, 'E'.code.toByte())); zos.closeEntry()
            }
            val inspection = GuestAdbClient.inspectApkArchive(sampleApk, "inst-arm64-test.apk")
            assertTrue(inspection.valid)
            assertTrue(inspection.isCompatibleWithGuestAbis(listOf("arm64-v8a")))

            val adbClient = GuestAdbClient(context)
            val status = adbClient.probeGuestStatus("127.0.0.1", 59999)
            assertFalse("Probing closed port must return offline cleanly without throwing", status.connected)
        } finally {
            sampleApk.delete()
        }
    }
}


