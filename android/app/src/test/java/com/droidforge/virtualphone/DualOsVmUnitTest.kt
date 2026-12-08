package com.droidforge.virtualphone

import com.droidforge.virtualphone.vm.AndroidBootStage
import com.droidforge.virtualphone.vm.AndroidComponentType
import com.droidforge.virtualphone.vm.AndroidDisplayBridge
import com.droidforge.virtualphone.vm.AndroidGuestLaunchConfig
import com.droidforge.virtualphone.vm.AndroidGuestManager
import com.droidforge.virtualphone.vm.CloudInitSeedGenerator
import com.droidforge.virtualphone.vm.DiskImageManager
import com.droidforge.virtualphone.vm.GuestOsType
import com.droidforge.virtualphone.vm.InputRoute
import com.droidforge.virtualphone.vm.UbuntuDownloadManager
import com.droidforge.virtualphone.vm.VmLaunchConfig
import com.droidforge.virtualphone.vm.VmLifecycleState
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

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
    fun androidGuestConstantsAndLaunchProfileAreSeparatedFromUbuntu() {
        assertEquals("Image", AndroidComponentType.KERNEL.fileName)
        assertEquals("ramdisk.img", AndroidComponentType.INITRD.fileName)
        assertEquals("system.img", AndroidComponentType.SYSTEM.fileName)
        assertEquals("vendor.img", AndroidComponentType.VENDOR.fileName)
        assertEquals("virt.dtb", AndroidComponentType.DTB.fileName)

        assertTrue(AndroidGuestManager.RECOMMENDED_KERNEL_APPEND.contains("console=ttyAMA0"))
        assertTrue(AndroidGuestManager.RECOMMENDED_KERNEL_APPEND.contains("androidboot.hardware=virt"))
        assertTrue(AndroidGuestManager.REQUIRED_KERNEL_CONFIGS.contains("CONFIG_DRM_VIRTIO_GPU=y"))
        assertTrue(AndroidGuestManager.REQUIRED_KERNEL_CONFIGS.contains("CONFIG_VIRTIO_INPUT=y"))

        val ubuntuConfig = VmLaunchConfig(osType = GuestOsType.UBUNTU, diskPath = "/tmp/ubuntu.qcow2")
        val androidConfig = VmLaunchConfig(
            osType = GuestOsType.ANDROID,
            androidConfig = AndroidGuestLaunchConfig(
                kernelPath = "/tmp/Image",
                systemDiskPath = "/tmp/system.img"
            )
        )
        assertEquals(GuestOsType.UBUNTU, ubuntuConfig.osType)
        assertEquals(GuestOsType.ANDROID, androidConfig.osType)
        assertNull(ubuntuConfig.androidConfig)
        assertTrue(androidConfig.androidConfig?.enableVirtioGpu == true)
        assertTrue(androidConfig.androidConfig?.enableVirtioInput == true)
        assertTrue(AndroidBootStage.SYSTEM_READY.ordinal > AndroidBootStage.KERNEL_BOOTING.ordinal)
        assertTrue(VmLifecycleState.RUNNING != VmLifecycleState.BOOTING)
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

        // 2. Android boot.img ("ANDROID!") must be rejected for QEMU -kernel
        val bootImgHeader = ByteArray(128)
        "ANDROID!".toByteArray(Charsets.US_ASCII).copyInto(bootImgHeader, 0)
        val bootRes = AndroidGuestManager.validateKernelHeader(bootImgHeader, 128, 16L * 1024L * 1024L)
        assertFalse(bootRes.valid)
        assertTrue(bootRes.reason?.contains("boot.img") == true)

        // 3. Random dummy text pretending to be kernel must be rejected
        val dummyBytes = "FAKE KERNEL CONTENT".toByteArray(Charsets.US_ASCII)
        assertFalse(AndroidGuestManager.validateKernelHeader(dummyBytes, dummyBytes.size, 2L * 1024L * 1024L).valid)

        // 4. Android sparse system.img (0x3AFF26ED) must be rejected; raw ext4 (0xEF53 at 1080) passes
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

        // 5. Gzip ramdisk & FDT DTB validation + filename classification
        val gzHeader = ByteArray(64).also { it[0] = 0x1F; it[1] = 0x8B.toByte() }
        assertTrue(AndroidGuestManager.validateInitrdHeader(gzHeader, 64, 1024L * 1024L).valid)
        assertFalse(AndroidGuestManager.validateInitrdHeader("NOT_CPIO".toByteArray(), 8, 8192L).valid)
        assertEquals(AndroidComponentType.KERNEL, AndroidGuestManager.classifyFilename("Image"))
        assertEquals(AndroidComponentType.SYSTEM, AndroidGuestManager.classifyFilename("system.img"))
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
    }
}
