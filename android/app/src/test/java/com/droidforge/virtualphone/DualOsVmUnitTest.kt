package com.droidforge.virtualphone

import com.droidforge.virtualphone.vm.AndroidBootProfile
import com.droidforge.virtualphone.vm.AndroidBootStage
import com.droidforge.virtualphone.vm.AndroidComponentStatus
import com.droidforge.virtualphone.vm.AndroidComponentType
import com.droidforge.virtualphone.vm.AndroidDisplayBridge
import com.droidforge.virtualphone.vm.AndroidDisplayResolution
import com.droidforge.virtualphone.vm.AndroidGuestLaunchConfig
import com.droidforge.virtualphone.vm.AndroidGuestManager
import com.droidforge.virtualphone.vm.AndroidHostCompatibility
import com.droidforge.virtualphone.vm.AndroidReadinessReport
import com.droidforge.virtualphone.vm.AndroidReadinessState
import com.droidforge.virtualphone.vm.CloudInitSeedGenerator
import com.droidforge.virtualphone.vm.DiskImageManager
import com.droidforge.virtualphone.vm.GuestAdbClient
import com.droidforge.virtualphone.vm.GuestOsType
import com.droidforge.virtualphone.vm.GuestVmEngine
import com.droidforge.virtualphone.vm.InputRoute
import com.droidforge.virtualphone.vm.UbuntuDownloadManager
import com.droidforge.virtualphone.vm.VirtualDeviceStatus
import com.droidforge.virtualphone.vm.VmLaunchConfig
import com.droidforge.virtualphone.vm.VmLifecycleState
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.KeyPairGenerator
import java.security.interfaces.RSAPublicKey
import java.util.zip.GZIPOutputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

class DualOsVmUnitTest {

    @Test
    fun ubuntuSha256SumsParsingAndDurationFormattingWork() {
        val sampleSums = """
            50e24e1fb79e89116e939d90aa7738f7af48c442fa1bc2510131e0b39c50348e *noble-server-cloudimg-arm64.img
            1111111111111111111111111111111111111111111111111111111111111111 *noble-server-cloudimg-amd64.img
        """.trimIndent()

        assertEquals(
            "50e24e1fb79e89116e939d90aa7738f7af48c442fa1bc2510131e0b39c50348e",
            UbuntuDownloadManager.parseSha256FromSums(sampleSums)
        )
        assertNull(UbuntuDownloadManager.parseSha256FromSums(sampleSums, "missing.img"))
        assertEquals("45s", UbuntuDownloadManager.formatDuration(45))
        assertEquals("2m 05s", UbuntuDownloadManager.formatDuration(125))
        assertEquals("1h 01m", UbuntuDownloadManager.formatDuration(3660))
        assertEquals("--", UbuntuDownloadManager.formatDuration(-1))
        assertEquals("512 B", DiskImageManager.formatBytes(512))
        assertEquals("2.00 GB", DiskImageManager.formatBytes(2L * 1024L * 1024L * 1024L))
    }

    @Test
    fun cloudInitCidataIsoBuilderProducesValidIso() {
        val userData = "#cloud-config\nusers:\n  - name: ubuntu\n".toByteArray(Charsets.UTF_8)
        val metaData = "instance-id: test-1\nlocal-hostname: droidforge-arm64\n".toByteArray(Charsets.UTF_8)
        val bytes = CloudInitSeedGenerator.buildIso9660JolietBytes(
            CloudInitSeedGenerator.VOLUME_LABEL,
            listOf("user-data" to userData, "meta-data" to metaData)
        )

        val tempIso = File.createTempFile("cidata-unit-", ".iso")
        try {
            tempIso.writeBytes(bytes)
            assertTrue("Generated CIDATA ISO must pass validation", CloudInitSeedGenerator.validateCidataIso(tempIso))
        } finally {
            tempIso.delete()
        }
    }

    @Test
    fun androidGuestConstantsLifecycleAndLaunchProfileAreSeparatedFromUbuntu() {
        assertEquals("Image", AndroidComponentType.KERNEL.fileName)
        assertEquals("ramdisk.img", AndroidComponentType.INITRD.fileName)
        assertEquals("system.img", AndroidComponentType.SYSTEM.fileName)
        assertEquals("vendor.img", AndroidComponentType.VENDOR.fileName)
        assertEquals("virt.dtb", AndroidComponentType.DTB.fileName)
        assertEquals("vda.qcow2", AndroidComponentType.UEFI_SYSTEM_DISK.fileName)
        assertEquals("efi_vars.fd", AndroidComponentType.EFI_VARS.fileName)
        assertEquals("userdata.qcow2", AndroidComponentType.USERDATA.fileName)

        assertTrue(AndroidGuestManager.LINEAGE_QEMU_BUNDLE_URL.startsWith("https://github.com/jqssun/android-lineage-qemu/"))
        assertEquals(1122574226L, AndroidGuestManager.LINEAGE_QEMU_BUNDLE_SIZE_BYTES)
        assertEquals(2231249901L, AndroidGuestManager.LINEAGE_QEMU_BUNDLE_UNCOMPRESSED_BYTES)
        assertEquals(64L * 1024L * 1024L, AndroidGuestManager.PFLASH_TOTAL_BYTES)
        assertEquals(512L * 1024L * 1024L, GuestVmEngine.MIN_ANDROID_RUNTIME_FREE_STORAGE_BYTES)
        assertEquals(5901, GuestVmEngine.ANDROID_VNC_PORT)
        assertEquals("127.0.0.1:1", GuestVmEngine.ANDROID_VNC_DISPLAY_ARG)
        assertEquals(64, AndroidGuestManager.LINEAGE_QEMU_BUNDLE_SHA256.length)
        assertEquals(8, VmLifecycleState.entries.size)
        assertTrue(VmLifecycleState.entries.containsAll(listOf(
            VmLifecycleState.MISSING_FILES,
            VmLifecycleState.VERIFYING_FILES,
            VmLifecycleState.PREPARING,
            VmLifecycleState.BOOTING,
            VmLifecycleState.RUNNING,
            VmLifecycleState.PAUSED,
            VmLifecycleState.STOPPED,
            VmLifecycleState.ERROR
        )))

        assertTrue(AndroidGuestManager.RECOMMENDED_KERNEL_APPEND.contains("console=ttyAMA0"))
        assertTrue(AndroidGuestManager.RECOMMENDED_KERNEL_APPEND.contains("androidboot.hardware=virt"))
        assertTrue(AndroidGuestManager.REQUIRED_KERNEL_CONFIGS.contains("CONFIG_DRM_VIRTIO_GPU=y"))
        assertTrue(AndroidGuestManager.REQUIRED_KERNEL_CONFIGS.contains("CONFIG_VIRTIO_INPUT=y"))

        val ubuntuConfig = VmLaunchConfig(osType = GuestOsType.UBUNTU, diskPath = "/tmp/ubuntu.qcow2")
        val androidConfig = VmLaunchConfig(
            osType = GuestOsType.ANDROID,
            androidConfig = AndroidGuestLaunchConfig(
                bootProfile = AndroidBootProfile.UEFI_DISK,
                uefiSystemDiskPath = "/tmp/vda.qcow2"
            )
        )
        assertEquals(GuestOsType.UBUNTU, ubuntuConfig.osType)
        assertEquals(GuestOsType.ANDROID, androidConfig.osType)
        assertEquals(AndroidBootProfile.UEFI_DISK, androidConfig.androidConfig?.bootProfile)
        assertNull(ubuntuConfig.androidConfig)
        assertTrue(androidConfig.androidConfig?.enableVirtioGpu == true)
        assertTrue(androidConfig.androidConfig?.enableVirtioInput == true)
        assertTrue(AndroidBootStage.SYSTEM_READY.ordinal > AndroidBootStage.KERNEL_BOOTING.ordinal)
    }

    @Test
    fun androidBinaryValidatorsAcceptGenuineHeadersAndRejectFakeOrSparseFiles() {
        // 1. ARM64 Linux Image magic "ARM\x64" at 0x38 passes
        val validArm64Kernel = ByteArray(128)
        validArm64Kernel[0x38] = 0x41
        validArm64Kernel[0x39] = 0x52
        validArm64Kernel[0x3A] = 0x4D
        validArm64Kernel[0x3B] = 0x64
        assertTrue(AndroidGuestManager.validateKernelHeader(validArm64Kernel, 128, 16L * 1024L * 1024L).valid)

        // 2. Android boot.img ("ANDROID!") must be rejected for direct -kernel without unpack
        val bootImgHeader = ByteArray(128)
        "ANDROID!".toByteArray(Charsets.US_ASCII).copyInto(bootImgHeader, 0)
        val bootRes = AndroidGuestManager.validateKernelHeader(bootImgHeader, 128, 16L * 1024L * 1024L)
        assertFalse(bootRes.valid)
        assertTrue(bootRes.reason?.contains("boot.img") == true)

        // 3. Random dummy text pretending to be kernel must be rejected
        val dummyBytes = "FAKE KERNEL CONTENT".toByteArray(Charsets.US_ASCII)
        assertFalse(AndroidGuestManager.validateKernelHeader(dummyBytes, dummyBytes.size, 2L * 1024L * 1024L).valid)

        // 4. Android sparse system.img (0x3AFF26ED) rejected directly; raw ext4 (0xEF53 at 1080) passes
        val sparseHeader = ByteArray(2048)
        sparseHeader[0] = 0x3A
        sparseHeader[1] = 0xFF.toByte()
        sparseHeader[2] = 0x26
        sparseHeader[3] = 0xED.toByte()
        val sparseRes = AndroidGuestManager.validatePartitionHeader(sparseHeader, 2048, 512L * 1024L * 1024L)
        assertFalse(sparseRes.valid)
        assertTrue(sparseRes.reason?.contains("simg2img") == true)

        val ext4Header = ByteArray(2048)
        ext4Header[1080] = 0x53
        ext4Header[1081] = 0xEF.toByte()
        assertTrue(AndroidGuestManager.validatePartitionHeader(ext4Header, 2048, 512L * 1024L * 1024L).valid)

        // 5. Gzip ramdisk, FDT DTB, EFI vars, and filename classification
        val gzHeader = ByteArray(64).also { it[0] = 0x1F; it[1] = 0x8B.toByte() }
        assertTrue(AndroidGuestManager.validateInitrdHeader(gzHeader, 64, 1024L * 1024L).valid)
        assertFalse(AndroidGuestManager.validateInitrdHeader("NOT_CPIO".toByteArray(), 8, 8192L).valid)
        assertTrue(AndroidGuestManager.validateEfiVarsSize(768L * 1024L).valid)
        assertFalse(AndroidGuestManager.validateEfiVarsSize(1234L).valid)

        // Test safe alignment of raw EFI vars to QEMU 64MB pflash bank size
        val tempRawEfi = File.createTempFile("efi-raw-align-", ".fd")
        try {
            // Case 1: RAW file smaller than PFlash (e.g. 64 KB -> padded to 64 MB)
            tempRawEfi.writeBytes(ByteArray(64 * 1024))
            val alignRes = AndroidGuestManager.alignRawEfiVarsToPflashSize(tempRawEfi)
            assertTrue("Raw EFI vars padding should succeed: ${alignRes.exceptionOrNull()?.message}", alignRes.isSuccess)
            assertEquals(64L * 1024L * 1024L, tempRawEfi.length())
            assertTrue(AndroidGuestManager.validateEfiVarsSize(tempRawEfi.length()).valid)

            // Case 2: RAW file already at required PFlash size (64 MB -> success, remains unchanged)
            val alreadyPaddedRes = AndroidGuestManager.alignRawEfiVarsToPflashSize(tempRawEfi)
            assertTrue(alreadyPaddedRes.isSuccess)
            assertEquals(64L * 1024L * 1024L, tempRawEfi.length())

            // Case 3: RAW file exceeds maximum capacity (e.g. 64 MB + 4096 bytes -> fails with IllegalArgumentException)
            val oversizedFile = File.createTempFile("efi-oversized-", ".fd")
            try {
                java.io.RandomAccessFile(oversizedFile, "rw").use { it.setLength(64L * 1024L * 1024L + 4096L) }
                val overRes = AndroidGuestManager.alignRawEfiVarsToPflashSize(oversizedFile)
                assertTrue("Oversized EFI vars must fail", overRes.isFailure)
                assertTrue(overRes.exceptionOrNull() is IllegalArgumentException)
            } finally {
                oversizedFile.delete()
            }

            // Case 4: Expansion or write failure (e.g. missing / non-existent file -> fails with IOException)
            val missingFile = File(tempRawEfi.parentFile, "non-existent-efi-" + System.currentTimeMillis() + ".fd")
            val missingRes = AndroidGuestManager.alignRawEfiVarsToPflashSize(missingFile)
            assertTrue("Missing file must fail", missingRes.isFailure)
            assertTrue(missingRes.exceptionOrNull() is java.io.IOException)
        } finally {
            tempRawEfi.delete()
        }

        // Official LineageOS bundle efi_vars.fd is QCOW2 v3 (334,848 bytes, non-4K-aligned)
        val qcowEfiVars = ByteArray(104).apply {
            this[0] = 'Q'.code.toByte()
            this[1] = 'F'.code.toByte()
            this[2] = 'I'.code.toByte()
            this[3] = 0xFB.toByte()
            ByteBuffer.wrap(this).order(ByteOrder.BIG_ENDIAN).apply {
                putInt(4, 3) // version 3
                putInt(20, 16) // cluster_bits
                putLong(24, 64L * 1024L * 1024L) // 64 MB virtual pflash size
                putInt(100, 104) // header_length
            }
        }
        assertTrue(AndroidGuestManager.validateEfiVarsHeader(qcowEfiVars, qcowEfiVars.size, 334848L).valid)
        assertEquals(AndroidComponentType.KERNEL, AndroidGuestManager.classifyFilename("Image"))
        assertEquals(AndroidComponentType.SYSTEM, AndroidGuestManager.classifyFilename("system.img"))
        assertEquals(AndroidComponentType.UEFI_SYSTEM_DISK, AndroidGuestManager.classifyFilename("vda.qcow2"))
        assertEquals(AndroidComponentType.EFI_VARS, AndroidGuestManager.classifyFilename("efi_vars.fd"))
        assertEquals(AndroidComponentType.USERDATA, AndroidGuestManager.classifyFilename("vdb.qcow2"))
        assertEquals(AndroidComponentType.USERDATA, AndroidGuestManager.classifyFilename("userdata.qcow2"))
    }

    @Test
    fun androidSparseToRawGzipAndBootImgUnpackWorkAccurately() {
        // 1. Test sparse-to-raw decoder (0x3AFF26ED -> RAW chunk carrying ext4 superblock magic 0xEF53 + DONT_CARE)
        val rawBlock = ByteArray(4096)
        rawBlock[1080] = 0x53
        rawBlock[1081] = 0xEF.toByte()

        val sparseFile = File.createTempFile("sparse-test-", ".img")
        val rawOut = File.createTempFile("raw-out-", ".img")
        try {
            val fileHdr = ByteBuffer.allocate(28).order(ByteOrder.LITTLE_ENDIAN).apply {
                putInt(0xED26FF3A.toInt())
                putShort(1)
                putShort(0)
                putShort(28)
                putShort(12)
                putInt(4096)
                putInt(2) // 8192 raw bytes
                putInt(2) // 2 chunks
            }.array()
            val rawChunkHdr = ByteBuffer.allocate(12).order(ByteOrder.LITTLE_ENDIAN).apply {
                putShort(0xCAC1.toShort())
                putShort(0)
                putInt(1)
                putInt(12 + 4096)
            }.array()
            val dontCareHdr = ByteBuffer.allocate(12).order(ByteOrder.LITTLE_ENDIAN).apply {
                putShort(0xCAC3.toShort())
                putShort(0)
                putInt(1)
                putInt(12)
            }.array()

            sparseFile.outputStream().use { fos ->
                fos.write(fileHdr)
                fos.write(rawChunkHdr)
                fos.write(rawBlock)
                fos.write(dontCareHdr)
            }
            val res = AndroidGuestManager.convertSparseToRaw(sparseFile, rawOut)
            assertTrue("Sparse decoder should succeed: ${res.exceptionOrNull()?.message}", res.isSuccess)
            assertEquals(8192L, rawOut.length())
            val unpacked = rawOut.readBytes()
            assertEquals(0x53.toByte(), unpacked[1080])
            assertEquals(0xEF.toByte(), unpacked[1081])
        } finally {
            sparseFile.delete()
            rawOut.delete()
        }

        // 2. Test Image.gz decompression and boot.img unpack
        val gzFile = File.createTempFile("image-gz-", ".gz")
        val imgOut = File.createTempFile("image-raw-", ".bin")
        val bootImgFile = File.createTempFile("boot-test-", ".img")
        val unpackedKernel = File.createTempFile("unpacked-k-", ".bin")
        val unpackedRamdisk = File.createTempFile("unpacked-r-", ".img")
        try {
            val kernelPayload = ByteArray(4096)
            kernelPayload[0x38] = 0x41
            kernelPayload[0x39] = 0x52
            kernelPayload[0x3A] = 0x4D
            kernelPayload[0x3B] = 0x64
            GZIPOutputStream(gzFile.outputStream()).use { it.write(kernelPayload) }

            val gzRes = AndroidGuestManager.decompressGzipFile(gzFile, imgOut)
            assertTrue(gzRes.isSuccess)
            assertEquals(4096L, imgOut.length())
            assertEquals(0x64.toByte(), imgOut.readBytes()[0x3B])

            val ramdiskPayload = ByteArray(4096).also { it[0] = 0x1F; it[1] = 0x8B.toByte() }
            val bootHdr = ByteArray(4096)
            "ANDROID!".toByteArray(Charsets.US_ASCII).copyInto(bootHdr, 0)
            ByteBuffer.wrap(bootHdr).order(ByteOrder.LITTLE_ENDIAN).apply {
                putInt(8, kernelPayload.size)
                putInt(16, ramdiskPayload.size)
                putInt(36, 4096)
            }
            bootImgFile.outputStream().use { fos ->
                fos.write(bootHdr)
                fos.write(kernelPayload)
                fos.write(ramdiskPayload)
            }
            val bootRes = AndroidGuestManager.unpackBootImage(bootImgFile, unpackedKernel, unpackedRamdisk)
            assertTrue("boot.img unpack failed: ${bootRes.exceptionOrNull()?.message}", bootRes.isSuccess)
            assertEquals(true to true, bootRes.getOrThrow())
            assertEquals(4096L, unpackedKernel.length())
            assertEquals(4096L, unpackedRamdisk.length())
        } finally {
            gzFile.delete()
            imgOut.delete()
            bootImgFile.delete()
            unpackedKernel.delete()
            unpackedRamdisk.delete()
        }
    }

    @Test
    fun singleInputRouteNeverDuplicatesEventsAndMapsText() {
        assertEquals(
            InputRoute.VNC_RFB,
            AndroidDisplayBridge.selectSingleInputRoute(vncConnected = true, qmpAvailable = true, hasRfbRepresentation = true)
        )
        assertEquals(
            InputRoute.QMP_VIRTIO,
            AndroidDisplayBridge.selectSingleInputRoute(vncConnected = true, qmpAvailable = true, hasRfbRepresentation = false)
        )
        assertEquals(
            InputRoute.QMP_VIRTIO,
            AndroidDisplayBridge.selectSingleInputRoute(vncConnected = false, qmpAvailable = true, hasRfbRepresentation = true)
        )
        assertEquals(
            InputRoute.NONE,
            AndroidDisplayBridge.selectSingleInputRoute(vncConnected = false, qmpAvailable = false, hasRfbRepresentation = true)
        )
        assertEquals("a" to 'a'.code, AndroidDisplayBridge.mapAsciiCharToQcodeAndKeySym('a'))
        assertEquals("ret" to 0xff0d, AndroidDisplayBridge.mapAsciiCharToQcodeAndKeySym('\n'))
        assertEquals("1" to 0x0021, AndroidDisplayBridge.mapAsciiCharToQcodeAndKeySym('!'))
        assertTrue(AndroidDisplayBridge.needsShiftForAscii('A'))
        assertTrue(AndroidDisplayBridge.needsShiftForAscii('!'))
        assertFalse(AndroidDisplayBridge.needsShiftForAscii('a'))
    }

    @Test
    fun zipEntrySafetyAndAbiRamCompatibilityRulesAreEnforced() {
        // 1. Zip Slip & AppleDouble protection for UTM .zip bundles
        assertTrue(AndroidGuestManager.validateZipEntryPath("../evil.qcow2").isFailure)
        assertTrue(AndroidGuestManager.validateZipEntryPath("LineageOS.utm/Data/../../evil.qcow2").isFailure)
        assertTrue(AndroidGuestManager.validateZipEntryPath("/abs/path/vda.qcow2").isFailure)
        assertTrue(AndroidGuestManager.validateZipEntryPath("C:\\Windows\\vda.qcow2").isFailure)
        assertNull(AndroidGuestManager.validateZipEntryPath("__MACOSX/LineageOS.utm/Data/._vda.qcow2").getOrNull())
        assertNull(AndroidGuestManager.validateZipEntryPath("LineageOS.utm/Data/._efi_vars.fd").getOrNull())
        assertEquals(
            "vda.qcow2",
            AndroidGuestManager.validateZipEntryPath("LineageOS_on_virtio_arm64only.utm/Data/vda.qcow2").getOrNull()
        )
        assertEquals(
            "vdb.qcow2",
            AndroidGuestManager.validateZipEntryPath("LineageOS_on_virtio_arm64only.utm/Data/vdb.qcow2").getOrNull()
        )

        // 2. Host ABI & RAM/Storage gate: ARM32 (armeabi-v7a) is rejected cleanly for LineageOS 24.0 ARM64
        val arm32Compat = GuestVmEngine.evaluateAndroidHostCompatibilityMetrics(
            hostAbi = "armeabi-v7a",
            is64BitHost = false,
            totalHostRamMb = 4096L,
            availHostRamMb = 2500L,
            lowMemory = false,
            freeStorageBytes = 8L * 1024L * 1024L * 1024L
        )
        assertFalse(arm32Compat.canLaunch)
        assertEquals(0, arm32Compat.recommendedRamMb)
        assertTrue(arm32Compat.reason.contains("768"))
        assertTrue(arm32Compat.reason.contains("2048"))

        // 3. ARM64 with insufficient storage or RAM fails cleanly; 4 GB / 8 GB ARM64 selects 2048 MB / 3072 MB
        val arm64LowStorage = GuestVmEngine.evaluateAndroidHostCompatibilityMetrics(
            hostAbi = "arm64-v8a",
            is64BitHost = true,
            totalHostRamMb = 6144L,
            availHostRamMb = 4096L,
            lowMemory = false,
            freeStorageBytes = 10L * 1024L * 1024L
        )
        assertFalse(arm64LowStorage.canLaunch)

        val arm64LowRam = GuestVmEngine.evaluateAndroidHostCompatibilityMetrics(
            hostAbi = "arm64-v8a",
            is64BitHost = true,
            totalHostRamMb = 1536L,
            availHostRamMb = 900L,
            lowMemory = false,
            freeStorageBytes = 8L * 1024L * 1024L * 1024L
        )
        assertFalse(arm64LowRam.canLaunch)

        val arm64Medium = GuestVmEngine.evaluateAndroidHostCompatibilityMetrics(
            hostAbi = "arm64-v8a",
            is64BitHost = true,
            totalHostRamMb = 4096L,
            availHostRamMb = 2200L,
            lowMemory = false,
            freeStorageBytes = 8L * 1024L * 1024L * 1024L
        )
        assertTrue(arm64Medium.canLaunch)
        assertEquals(2048, arm64Medium.recommendedRamMb)

        val arm64Large = GuestVmEngine.evaluateAndroidHostCompatibilityMetrics(
            hostAbi = "arm64-v8a",
            is64BitHost = true,
            totalHostRamMb = 8192L,
            availHostRamMb = 5000L,
            lowMemory = false,
            freeStorageBytes = 12L * 1024L * 1024L * 1024L
        )
        assertTrue(arm64Large.canLaunch)
        assertEquals(3072, arm64Large.recommendedRamMb)
    }

    @Test
    fun guestAdbProtocolRsaAndApkAbiInspectionWorkAccurately() {
        // 1. ADB packet encoding/decoding roundtrip + checksum + magic
        val banner = "host::features=shell_v2\u0000".toByteArray(Charsets.UTF_8)
        val encoded = GuestAdbClient.encodePacket(GuestAdbClient.CMD_CNXN, GuestAdbClient.ADB_VERSION, GuestAdbClient.ADB_MAX_DATA, banner)
        val parsed = GuestAdbClient.readPacket(ByteArrayInputStream(encoded))
        assertEquals(GuestAdbClient.CMD_CNXN, parsed.command)
        assertEquals(GuestAdbClient.ADB_VERSION, parsed.arg0)
        assertEquals(GuestAdbClient.ADB_MAX_DATA, parsed.arg1)
        assertEquals(banner.size, parsed.dataLength)
        assertEquals(GuestAdbClient.CMD_CNXN.inv(), parsed.magic)
        assertEquals(GuestAdbClient.computePayloadChecksum(banner), parsed.dataChecksum)

        // 2. RSA-2048 Android public key 524-byte struct + token signature
        val kpg = KeyPairGenerator.getInstance("RSA")
        kpg.initialize(2048)
        val kp = kpg.generateKeyPair()
        val pubStruct = GuestAdbClient.encodeAndroidRsaPublicKey(kp.public as RSAPublicKey)
        assertEquals(524, pubStruct.size)
        val pubBb = ByteBuffer.wrap(pubStruct).order(ByteOrder.LITTLE_ENDIAN)
        assertEquals(64, pubBb.getInt(0))
        assertEquals(65537, pubBb.getInt(520))
        val sig = GuestAdbClient.signAdbToken(kp.private, ByteArray(20) { it.toByte() })
        assertEquals(256, sig.size)

        // 3. ADB sync wire headers + package parser
        val remoteSpec = "/data/local/tmp/test.apk,0644"
        val sendHdr = GuestAdbClient.buildSyncSendPayload(remoteSpec)
        assertEquals(8 + remoteSpec.toByteArray(Charsets.UTF_8).size, sendHdr.size)
        assertEquals("SEND", String(sendHdr, 0, 4, Charsets.US_ASCII))
        assertEquals(remoteSpec.toByteArray(Charsets.UTF_8).size, ByteBuffer.wrap(sendHdr).order(ByteOrder.LITTLE_ENDIAN).getInt(4))

        val dataHdr = GuestAdbClient.buildSyncDataChunkHeader(4096)
        assertEquals(8, dataHdr.size)
        assertEquals("DATA", String(dataHdr, 0, 4, Charsets.US_ASCII))
        assertEquals(0x00.toByte(), dataHdr[4])
        assertEquals(0x10.toByte(), dataHdr[5])
        assertEquals(0x00.toByte(), dataHdr[6])
        assertEquals(0x00.toByte(), dataHdr[7])
        assertEquals(4096, ByteBuffer.wrap(dataHdr).order(ByteOrder.LITTLE_ENDIAN).getInt(4))
        assertEquals(4096, ByteBuffer.wrap(dataHdr, 4, 4).slice().order(ByteOrder.LITTLE_ENDIAN).getInt(0))

        val doneHdr = GuestAdbClient.buildSyncDonePayload(0x12345678)
        assertEquals(8, doneHdr.size)
        assertEquals("DONE", String(doneHdr, 0, 4, Charsets.US_ASCII))
        assertEquals(0x12345678, ByteBuffer.wrap(doneHdr).order(ByteOrder.LITTLE_ENDIAN).getInt(4))

        val pkgs = GuestAdbClient.parseInstalledPackagesOutput("package:com.z.app\npackage:com.a.app\npackage:com.a.app\n")
        assertEquals(listOf("com.a.app", "com.z.app"), pkgs)

        // 4. APK archive ABI inspection: ARM64, ARM32-only, Pure-DEX, and non-APK
        val arm64Apk = File.createTempFile("arm64-test-", ".apk")
        val arm32Apk = File.createTempFile("arm32-test-", ".apk")
        val pureDexApk = File.createTempFile("pure-dex-", ".apk")
        val bogusFile = File.createTempFile("not-an-apk-", ".apk")
        try {
            ZipOutputStream(arm64Apk.outputStream()).use { zos ->
                zos.putNextEntry(ZipEntry("AndroidManifest.xml")); zos.write(byteArrayOf(3, 0, 8, 0)); zos.closeEntry()
                zos.putNextEntry(ZipEntry("classes.dex")); zos.write(byteArrayOf(1, 2, 3, 4)); zos.closeEntry()
                zos.putNextEntry(ZipEntry("lib/arm64-v8a/libapp.so")); zos.write(byteArrayOf(0x7F, 'E'.code.toByte())); zos.closeEntry()
            }
            val r64 = GuestAdbClient.inspectApkArchive(arm64Apk, "arm64-app.apk")
            assertTrue(r64.valid)
            assertTrue(r64.hasAndroidManifest)
            assertTrue(r64.hasDex)
            assertEquals(setOf("arm64-v8a"), r64.nativeAbis)
            assertTrue(r64.isCompatibleWithGuestAbis(listOf("arm64-v8a")))
            assertFalse(r64.isCompatibleWithGuestAbis(listOf("x86_64")))

            ZipOutputStream(arm32Apk.outputStream()).use { zos ->
                zos.putNextEntry(ZipEntry("AndroidManifest.xml")); zos.write(byteArrayOf(3, 0, 8, 0)); zos.closeEntry()
                zos.putNextEntry(ZipEntry("lib/armeabi-v7a/liblegacy.so")); zos.write(byteArrayOf(0x7F, 'E'.code.toByte())); zos.closeEntry()
            }
            val r32 = GuestAdbClient.inspectApkArchive(arm32Apk, "arm32-only.apk")
            assertTrue(r32.valid)
            assertFalse("ARM32-only APK must not claim arm64-v8a compatibility", r32.isCompatibleWithGuestAbis(listOf("arm64-v8a")))

            ZipOutputStream(pureDexApk.outputStream()).use { zos ->
                zos.putNextEntry(ZipEntry("AndroidManifest.xml")); zos.write(byteArrayOf(3, 0, 8, 0)); zos.closeEntry()
                zos.putNextEntry(ZipEntry("classes.dex")); zos.write(byteArrayOf(1, 2, 3, 4)); zos.closeEntry()
            }
            val rPure = GuestAdbClient.inspectApkArchive(pureDexApk, "pure.apk")
            assertTrue(rPure.valid)
            assertTrue(rPure.isUniversalPureDex)
            assertTrue(rPure.isCompatibleWithGuestAbis(listOf("arm64-v8a")))

            bogusFile.writeText("NOT_A_ZIP_OR_APK_ARCHIVE_CONTENT_PADDING_FOR_SIZE_CHECK_0123456789ABCDEF")
            val rBogus = GuestAdbClient.inspectApkArchive(bogusFile, "bogus.apk")
            assertFalse(rBogus.valid)
        } finally {
            arm64Apk.delete()
            arm32Apk.delete()
            pureDexApk.delete()
            bogusFile.delete()
        }
    }

    @Test
    fun bundleCompletenessUiStateControlGatingAndResolutionFilteringWorkAccurately() {
        // 1. Bundle completeness validation must reject partial Direct Kernel / optional-only bundles
        val partialKernelOnly = AndroidGuestManager.validateExtractedBundleCompleteness(
            listOf(AndroidComponentType.KERNEL, AndroidComponentType.INITRD)
        )
        assertTrue("Kernel without system.img must be rejected", partialKernelOnly.isFailure)
        assertTrue(partialKernelOnly.exceptionOrNull()?.message?.contains("system.img") == true)

        val partialSystemOnly = AndroidGuestManager.validateExtractedBundleCompleteness(
            listOf(AndroidComponentType.SYSTEM, AndroidComponentType.VENDOR)
        )
        assertTrue("System without Image or vda.qcow2 must be rejected", partialSystemOnly.isFailure)
        assertTrue(partialSystemOnly.exceptionOrNull()?.message?.contains("Image") == true)

        val optionalOnly = AndroidGuestManager.validateExtractedBundleCompleteness(
            listOf(AndroidComponentType.VENDOR, AndroidComponentType.EFI_VARS)
        )
        assertTrue("Optional-only archive must be rejected", optionalOnly.isFailure)

        val completeDirect = AndroidGuestManager.validateExtractedBundleCompleteness(
            listOf(AndroidComponentType.KERNEL, AndroidComponentType.SYSTEM)
        )
        assertEquals(AndroidBootProfile.DIRECT_KERNEL, completeDirect.getOrThrow())

        val completeUefi = AndroidGuestManager.validateExtractedBundleCompleteness(
            listOf(AndroidComponentType.UEFI_SYSTEM_DISK, AndroidComponentType.EFI_VARS, AndroidComponentType.USERDATA)
        )
        assertEquals(AndroidBootProfile.UEFI_DISK, completeUefi.getOrThrow())

        // 2. Virtual phone UI status state mapping
        val missingComp = AndroidComponentStatus("Missing", File("/tmp/none"), false, false, 0L, "Missing", null, "")
        val emptyReport = AndroidReadinessReport(
            bootProfile = AndroidBootProfile.NONE,
            kernel = missingComp,
            initrd = missingComp,
            systemDisk = missingComp,
            vendorDisk = missingComp,
            dtb = missingComp,
            uefiSystemDisk = missingComp,
            efiVars = missingComp,
            userdataDisk = missingComp,
            importedFiles = emptyList(),
            missingFiles = listOf("vda.qcow2"),
            state = AndroidReadinessState.MISSING_FILES,
            isBootable = false,
            incompatibleReasons = emptyList(),
            summary = "System files missing"
        )
        val bootableReport = emptyReport.copy(
            bootProfile = AndroidBootProfile.UEFI_DISK,
            importedFiles = listOf("vda.qcow2", "userdata.qcow2"),
            missingFiles = emptyList(),
            state = AndroidReadinessState.READY_TO_BOOT,
            isBootable = true
        )
        val incompatibleReport = emptyReport.copy(
            importedFiles = emptyList(),
            state = AndroidReadinessState.INCOMPATIBLE_FILES,
            incompatibleReasons = listOf("Corrupted vda.qcow2")
        )

        assertEquals(
            VirtualDeviceStatus.NOT_CREATED,
            GuestVmEngine.resolveVirtualDeviceStatus(false, false, VmLifecycleState.MISSING_FILES, AndroidBootStage.OFFLINE, true, emptyReport)
        )
        assertEquals(
            VirtualDeviceStatus.NOT_READY,
            GuestVmEngine.resolveVirtualDeviceStatus(false, false, VmLifecycleState.STOPPED, AndroidBootStage.OFFLINE, false, bootableReport)
        )
        assertEquals(
            VirtualDeviceStatus.STOPPED,
            GuestVmEngine.resolveVirtualDeviceStatus(false, false, VmLifecycleState.STOPPED, AndroidBootStage.OFFLINE, true, bootableReport)
        )
        assertEquals(
            VirtualDeviceStatus.STARTING,
            GuestVmEngine.resolveVirtualDeviceStatus(true, false, VmLifecycleState.BOOTING, AndroidBootStage.KERNEL_BOOTING, true, bootableReport)
        )
        assertEquals(
            VirtualDeviceStatus.RUNNING,
            GuestVmEngine.resolveVirtualDeviceStatus(true, true, VmLifecycleState.RUNNING, AndroidBootStage.SYSTEM_READY, true, bootableReport)
        )
        assertEquals(
            VirtualDeviceStatus.ERROR,
            GuestVmEngine.resolveVirtualDeviceStatus(false, false, VmLifecycleState.ERROR, AndroidBootStage.BOOT_FAILED, true, incompatibleReport)
        )

        // 3. Hardware controls (Power/Home/Back/Vol/Keyboard) must stay locked until Android finishes booting
        assertFalse(GuestVmEngine.areAndroidGuestControlsEnabled(false, false, VmLifecycleState.STOPPED, AndroidBootStage.OFFLINE))
        assertFalse(GuestVmEngine.areAndroidGuestControlsEnabled(true, false, VmLifecycleState.BOOTING, AndroidBootStage.KERNEL_BOOTING))
        assertFalse(GuestVmEngine.areAndroidGuestControlsEnabled(true, false, VmLifecycleState.BOOTING, AndroidBootStage.GRAPHICS_ACTIVE))
        assertTrue(GuestVmEngine.areAndroidGuestControlsEnabled(true, true, VmLifecycleState.RUNNING, AndroidBootStage.SYSTEM_READY))
        assertTrue(GuestVmEngine.areAndroidGuestControlsEnabled(true, false, VmLifecycleState.BOOTING, AndroidBootStage.GRAPHICS_ACTIVE, adbBootCompleted = true))

        // 4. Device hardware & resolution options adapt strictly to genuinely supported host profiles
        val compatArm32 = GuestVmEngine.evaluateAndroidHostCompatibilityMetrics("armeabi-v7a", false, 4096L, 2200L, false, 8L * 1024L * 1024L * 1024L)
        assertTrue(GuestVmEngine.availableRamOptionsForHost(compatArm32).isEmpty())
        assertFalse(AndroidDisplayResolution.HD_720X1280.isSupportedOn(compatArm32, 768))

        val compat4GbArm64 = GuestVmEngine.evaluateAndroidHostCompatibilityMetrics("arm64-v8a", true, 4096L, 2200L, false, 8L * 1024L * 1024L * 1024L)
        assertEquals(listOf(2048, 3072), GuestVmEngine.availableRamOptionsForHost(compat4GbArm64))
        assertTrue(AndroidDisplayResolution.SD_540X960.isSupportedOn(compat4GbArm64, 2048))
        assertTrue(AndroidDisplayResolution.HD_720X1280.isSupportedOn(compat4GbArm64, 2048))
        assertFalse("FHD requires >= 6 GB host RAM", AndroidDisplayResolution.FHD_1080X1920.isSupportedOn(compat4GbArm64, 3072))

        val compat8GbArm64 = GuestVmEngine.evaluateAndroidHostCompatibilityMetrics("arm64-v8a", true, 8192L, 5000L, false, 12L * 1024L * 1024L * 1024L)
        assertTrue(AndroidDisplayResolution.FHD_1080X1920.isSupportedOn(compat8GbArm64, 3072))
        assertEquals(listOf(2, 4, 6), GuestVmEngine.availableCpuCountsForHost(is64BitHost = true, hostCores = 6))
        assertEquals(listOf(1, 2), GuestVmEngine.availableCpuCountsForHost(is64BitHost = false, hostCores = 4))

        // 5. System file status formatting accurately reflects missing Kernel, System, Vendor, Ramdisk, userdata, or bundle components
        val validComp = AndroidComponentStatus("Valid", File("/tmp/ok"), true, true, 1024L, "Valid", null, "")
        assertTrue(AndroidGuestManager.formatFilesShortStatus(emptyReport).contains("vda.qcow2"))
        assertTrue(AndroidGuestManager.formatFilesShortStatus(emptyReport).contains("userdata.qcow2"))

        val kernelOnlyReport = emptyReport.copy(kernel = validComp)
        val kernelOnlyMsg = AndroidGuestManager.formatFilesShortStatus(kernelOnlyReport)
        assertTrue(kernelOnlyMsg.contains("System (system.img)"))
        assertTrue(kernelOnlyMsg.contains("userdata.qcow2"))
        assertTrue(kernelOnlyMsg.contains("Vendor"))
        assertTrue(kernelOnlyMsg.contains("Ramdisk"))

        val systemVendorReport = emptyReport.copy(systemDisk = validComp, vendorDisk = validComp, userdataDisk = validComp)
        val systemVendorMsg = AndroidGuestManager.formatFilesShortStatus(systemVendorReport)
        assertTrue(systemVendorMsg.contains("Kernel (Image)"))
        assertFalse(systemVendorMsg.contains("Vendor"))
        assertTrue(systemVendorMsg.contains("Ramdisk"))

        val uefiPartialReport = emptyReport.copy(efiVars = validComp)
        val uefiPartialMsg = AndroidGuestManager.formatFilesShortStatus(uefiPartialReport)
        assertTrue(uefiPartialMsg.contains("vda.qcow2"))
        assertTrue(uefiPartialMsg.contains("userdata.qcow2"))

        val userdataMissingReport = emptyReport.copy(
            bootProfile = AndroidBootProfile.UEFI_DISK,
            uefiSystemDisk = validComp,
            state = AndroidReadinessState.USERDATA_REQUIRED
        )
        assertTrue(AndroidGuestManager.formatFilesShortStatus(userdataMissingReport).contains("userdata.qcow2"))
        assertTrue(AndroidGuestManager.formatFilesShortStatus(bootableReport).contains("ready"))
        assertEquals("Corrupted vda.qcow2", AndroidGuestManager.formatFilesShortStatus(incompatibleReport))
    }
}
