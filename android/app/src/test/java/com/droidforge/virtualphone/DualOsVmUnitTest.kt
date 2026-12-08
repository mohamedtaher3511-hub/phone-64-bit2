package com.droidforge.virtualphone

import com.droidforge.virtualphone.vm.AndroidBootStage
import com.droidforge.virtualphone.vm.AndroidComponentType
import com.droidforge.virtualphone.vm.AndroidGuestLaunchConfig
import com.droidforge.virtualphone.vm.AndroidGuestManager
import com.droidforge.virtualphone.vm.CloudInitSeedGenerator
import com.droidforge.virtualphone.vm.DiskImageManager
import com.droidforge.virtualphone.vm.GuestOsType
import com.droidforge.virtualphone.vm.UbuntuDownloadManager
import com.droidforge.virtualphone.vm.VmLaunchConfig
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
    }
}
