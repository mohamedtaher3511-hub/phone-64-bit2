package com.droidforge.virtualphone.vm

import android.content.Context
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.security.SecureRandom

data class CloudInitSeedInfo(
    val isoPath: String,
    val username: String,
    val password: String,
    val hostname: String,
    val isoSizeBytes: Long
)

class CloudInitSeedGenerator(private val context: Context) {
    companion object {
        private const val PREFS_NAME = "droidforge_cloud_init_prefs"
        private const val KEY_INSTANCE_ID = "ci_instance_id"
        private const val KEY_UBUNTU_PASSWORD = "ci_ubuntu_password"

        const val SEED_ISO_FILENAME = "cloud-init-seed.iso"
        const val VOLUME_LABEL = "CIDATA"
        const val DEFAULT_USERNAME = "ubuntu"
        const val DEFAULT_HOSTNAME = "droidforge-arm64"

        private const val SECTOR_SIZE = 2048
        private const val PASSWORD_ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"
        private const val PASSWORD_LENGTH = 12

        fun validateCidataIso(file: File): Boolean {
            if (!file.exists() || !file.isFile || file.length() < 26L * SECTOR_SIZE) {
                return false
            }
            val pvdOffset = 16L * SECTOR_SIZE
            val svdOffset = 17L * SECTOR_SIZE
            val buf = ByteArray(18 * SECTOR_SIZE)
            FileInputStream(file).use { fis ->
                var read = 0
                while (read < buf.size) {
                    val n = fis.read(buf, read, buf.size - read)
                    if (n <= 0) break
                    read += n
                }
                if (read < buf.size) return false
            }

            // PVD checks: type=1, magic="CD001", volume_id="CIDATA"
            val p = pvdOffset.toInt()
            if (buf[p] != 0x01.toByte()) return false
            val pvdMagic = String(buf, p + 1, 5, Charsets.US_ASCII)
            if (pvdMagic != "CD001") return false
            val pvdLabel = String(buf, p + 40, 32, Charsets.US_ASCII).trim()
            if (pvdLabel != VOLUME_LABEL) return false

            // SVD (Joliet) checks: type=2, magic="CD001", escape="%/E"
            val s = svdOffset.toInt()
            if (buf[s] != 0x02.toByte()) return false
            val svdMagic = String(buf, s + 1, 5, Charsets.US_ASCII)
            if (svdMagic != "CD001") return false
            return buf[s + 88] == 0x25.toByte() &&
                buf[s + 89] == 0x2F.toByte() &&
                buf[s + 90] == 0x45.toByte()
        }

        internal fun buildIso9660JolietBytes(
            volumeLabel: String,
            files: List<Pair<String, ByteArray>>
        ): ByteArray {
            val fileEntries = mutableListOf<Triple<String, ByteArray, Int>>()
            var nextDataSector = 25 // Sectors 0..24 are system area, descriptors, path tables & root dirs
            for ((name, content) in files) {
                val sectorsNeeded = maxOf(1, (content.size + SECTOR_SIZE - 1) / SECTOR_SIZE)
                fileEntries += Triple(name, content, nextDataSector)
                nextDataSector += sectorsNeeded
            }
            val totalSectors = nextDataSector
            val image = ByteArray(totalSectors * SECTOR_SIZE)

            val pvdSector = 16
            val svdSector = 17
            val vdstSector = 18
            val pvdLPathSector = 19
            val pvdMPathSector = 20
            val pvdRootSector = 21
            val svdLPathSector = 22
            val svdMPathSector = 23
            val svdRootSector = 24

            // Build PVD Root Directory
            val pvdRootBytes = ByteArrayOutputStream()
            writeDirRecord(pvdRootBytes, byteArrayOf(0x00), pvdRootSector, SECTOR_SIZE, isDir = true)
            writeDirRecord(pvdRootBytes, byteArrayOf(0x01), pvdRootSector, SECTOR_SIZE, isDir = true)
            for ((idx, entry) in fileEntries.withIndex()) {
                val (name, content, lba) = entry
                val dosName = toIsoLevel1Name(name, idx)
                writeDirRecord(pvdRootBytes, dosName.toByteArray(Charsets.US_ASCII), lba, content.size, isDir = false)
            }
            val pvdRootRaw = pvdRootBytes.toByteArray()
            System.arraycopy(pvdRootRaw, 0, image, pvdRootSector * SECTOR_SIZE, pvdRootRaw.size)

            // Build SVD (Joliet) Root Directory with exact lowercase UTF-16BE filenames
            val svdRootBytes = ByteArrayOutputStream()
            writeDirRecord(svdRootBytes, byteArrayOf(0x00), svdRootSector, SECTOR_SIZE, isDir = true)
            writeDirRecord(svdRootBytes, byteArrayOf(0x01), svdRootSector, SECTOR_SIZE, isDir = true)
            for ((name, content, lba) in fileEntries) {
                val jolietId = name.toByteArray(Charsets.UTF_16BE)
                writeDirRecord(svdRootBytes, jolietId, lba, content.size, isDir = false)
            }
            val svdRootRaw = svdRootBytes.toByteArray()
            System.arraycopy(svdRootRaw, 0, image, svdRootSector * SECTOR_SIZE, svdRootRaw.size)

            // Write Path Tables (single root directory record = 10 bytes)
            writePathTable(image, pvdLPathSector * SECTOR_SIZE, pvdRootSector, bigEndian = false)
            writePathTable(image, pvdMPathSector * SECTOR_SIZE, pvdRootSector, bigEndian = true)
            writePathTable(image, svdLPathSector * SECTOR_SIZE, svdRootSector, bigEndian = false)
            writePathTable(image, svdMPathSector * SECTOR_SIZE, svdRootSector, bigEndian = true)

            // Write PVD (Sector 16)
            val pvdOff = pvdSector * SECTOR_SIZE
            image[pvdOff] = 0x01
            putAscii(image, pvdOff + 1, "CD001")
            image[pvdOff + 6] = 0x01
            fillAscii(image, pvdOff + 8, 32, "LINUX")
            fillAscii(image, pvdOff + 40, 32, volumeLabel)
            putBothEndian32(image, pvdOff + 80, totalSectors)
            putBothEndian16(image, pvdOff + 120, 1) // Volume Set Size
            putBothEndian16(image, pvdOff + 124, 1) // Volume Sequence Number
            putBothEndian16(image, pvdOff + 128, SECTOR_SIZE) // Logical Block Size
            putBothEndian32(image, pvdOff + 132, 10) // Path Table Size
            putLe32(image, pvdOff + 140, pvdLPathSector)
            putBe32(image, pvdOff + 148, pvdMPathSector)
            val pvdRootRec = buildDirRecordBytes(byteArrayOf(0x00), pvdRootSector, SECTOR_SIZE, isDir = true)
            System.arraycopy(pvdRootRec, 0, image, pvdOff + 156, 34)
            fillAscii(image, pvdOff + 190, 128, volumeLabel)
            fillAscii(image, pvdOff + 318, 128, "DROIDFORGE PRO")
            fillAscii(image, pvdOff + 446, 128, "DROIDFORGE NOCLOUD GENERATOR")
            fillAscii(image, pvdOff + 574, 128, "CLOUD-INIT NOCLOUD")
            fillAscii(image, pvdOff + 702, 37, "")
            fillAscii(image, pvdOff + 739, 37, "")
            fillAscii(image, pvdOff + 776, 37, "")
            putAscii(image, pvdOff + 813, "2026010100000000\u0000")
            putAscii(image, pvdOff + 830, "2026010100000000\u0000")
            putAscii(image, pvdOff + 847, "0000000000000000\u0000")
            putAscii(image, pvdOff + 864, "2026010100000000\u0000")
            image[pvdOff + 881] = 0x01 // File Structure Version

            // Write SVD Joliet (Sector 17)
            val svdOff = svdSector * SECTOR_SIZE
            image[svdOff] = 0x02
            putAscii(image, svdOff + 1, "CD001")
            image[svdOff + 6] = 0x01
            fillUtf16Be(image, svdOff + 8, 32, "LINUX")
            fillUtf16Be(image, svdOff + 40, 32, volumeLabel)
            putBothEndian32(image, svdOff + 80, totalSectors)
            image[svdOff + 88] = 0x25 // '%'
            image[svdOff + 89] = 0x2F // '/'
            image[svdOff + 90] = 0x45 // 'E' (Joliet UCS-2 Level 3)
            putBothEndian16(image, svdOff + 120, 1)
            putBothEndian16(image, svdOff + 124, 1)
            putBothEndian16(image, svdOff + 128, SECTOR_SIZE)
            putBothEndian32(image, svdOff + 132, 10)
            putLe32(image, svdOff + 140, svdLPathSector)
            putBe32(image, svdOff + 148, svdMPathSector)
            val svdRootRec = buildDirRecordBytes(byteArrayOf(0x00), svdRootSector, SECTOR_SIZE, isDir = true)
            System.arraycopy(svdRootRec, 0, image, svdOff + 156, 34)
            fillUtf16Be(image, svdOff + 190, 128, volumeLabel)
            fillUtf16Be(image, svdOff + 318, 128, "DROIDFORGE PRO")
            fillUtf16Be(image, svdOff + 446, 128, "DROIDFORGE NOCLOUD GENERATOR")
            fillUtf16Be(image, svdOff + 574, 128, "CLOUD-INIT NOCLOUD")
            putAscii(image, svdOff + 813, "2026010100000000\u0000")
            putAscii(image, svdOff + 830, "2026010100000000\u0000")
            putAscii(image, svdOff + 847, "0000000000000000\u0000")
            putAscii(image, svdOff + 864, "2026010100000000\u0000")
            image[svdOff + 881] = 0x01

            // Write Volume Descriptor Set Terminator (Sector 18)
            val termOff = vdstSector * SECTOR_SIZE
            image[termOff] = 0xFF.toByte()
            putAscii(image, termOff + 1, "CD001")
            image[termOff + 6] = 0x01

            // Copy file payload sectors
            for ((_, content, lba) in fileEntries) {
                System.arraycopy(content, 0, image, lba * SECTOR_SIZE, content.size)
            }

            return image
        }

        private fun toIsoLevel1Name(name: String, index: Int): String {
            val cleaned = name.uppercase()
                .replace('-', '_')
                .replace(Regex("[^A-Z0-9_]"), "")
                .take(8)
                .ifEmpty { "FILE$index" }
            return "$cleaned.;1"
        }

        private fun writeDirRecord(
            out: ByteArrayOutputStream,
            fileId: ByteArray,
            lba: Int,
            dataLen: Int,
            isDir: Boolean
        ) {
            out.write(buildDirRecordBytes(fileId, lba, dataLen, isDir))
        }

        private fun buildDirRecordBytes(
            fileId: ByteArray,
            lba: Int,
            dataLen: Int,
            isDir: Boolean
        ): ByteArray {
            val padByte = if (fileId.size % 2 == 0) 1 else 0
            val recLen = 33 + fileId.size + padByte
            val rec = ByteArray(recLen)
            rec[0] = recLen.toByte()
            rec[1] = 0 // Extended attribute record length
            putBothEndian32(rec, 2, lba)
            putBothEndian32(rec, 10, dataLen)
            // Recording date/time (2026-01-01 00:00:00 UTC)
            rec[18] = (2026 - 1900).toByte()
            rec[19] = 1
            rec[20] = 1
            rec[21] = 0
            rec[22] = 0
            rec[23] = 0
            rec[24] = 0
            rec[25] = if (isDir) 0x02 else 0x00
            rec[26] = 0
            rec[27] = 0
            putBothEndian16(rec, 28, 1) // Volume Sequence Number
            rec[32] = fileId.size.toByte()
            System.arraycopy(fileId, 0, rec, 33, fileId.size)
            return rec
        }

        private fun writePathTable(dest: ByteArray, offset: Int, rootLba: Int, bigEndian: Boolean) {
            dest[offset] = 1 // Identifier length
            dest[offset + 1] = 0 // Extended attribute length
            if (bigEndian) {
                putBe32(dest, offset + 2, rootLba)
                dest[offset + 6] = 0
                dest[offset + 7] = 1
            } else {
                putLe32(dest, offset + 2, rootLba)
                dest[offset + 6] = 1
                dest[offset + 7] = 0
            }
            dest[offset + 8] = 0x00 // Root identifier
            dest[offset + 9] = 0x00 // Padding to even length
        }

        private fun putLe32(buf: ByteArray, off: Int, v: Int) {
            buf[off] = (v and 0xFF).toByte()
            buf[off + 1] = ((v ushr 8) and 0xFF).toByte()
            buf[off + 2] = ((v ushr 16) and 0xFF).toByte()
            buf[off + 3] = ((v ushr 24) and 0xFF).toByte()
        }

        private fun putBe32(buf: ByteArray, off: Int, v: Int) {
            buf[off] = ((v ushr 24) and 0xFF).toByte()
            buf[off + 1] = ((v ushr 16) and 0xFF).toByte()
            buf[off + 2] = ((v ushr 8) and 0xFF).toByte()
            buf[off + 3] = (v and 0xFF).toByte()
        }

        private fun putBothEndian32(buf: ByteArray, off: Int, v: Int) {
            putLe32(buf, off, v)
            putBe32(buf, off + 4, v)
        }

        private fun putBothEndian16(buf: ByteArray, off: Int, v: Int) {
            buf[off] = (v and 0xFF).toByte()
            buf[off + 1] = ((v ushr 8) and 0xFF).toByte()
            buf[off + 2] = ((v ushr 8) and 0xFF).toByte()
            buf[off + 3] = (v and 0xFF).toByte()
        }

        private fun putAscii(buf: ByteArray, off: Int, text: String) {
            val bytes = text.toByteArray(Charsets.US_ASCII)
            System.arraycopy(bytes, 0, buf, off, bytes.size)
        }

        private fun fillAscii(buf: ByteArray, off: Int, len: Int, text: String) {
            for (i in 0 until len) buf[off + i] = 0x20 // ASCII space
            val bytes = text.toByteArray(Charsets.US_ASCII)
            val n = minOf(bytes.size, len)
            System.arraycopy(bytes, 0, buf, off, n)
        }

        private fun fillUtf16Be(buf: ByteArray, off: Int, byteLen: Int, text: String) {
            var idx = 0
            while (idx + 1 < byteLen) {
                buf[off + idx] = 0x00
                buf[off + idx + 1] = 0x20
                idx += 2
            }
            val bytes = text.toByteArray(Charsets.UTF_16BE)
            val n = minOf(bytes.size, byteLen - (byteLen % 2))
            System.arraycopy(bytes, 0, buf, off, n)
        }
    }

    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    private val rng = SecureRandom()

    private fun getOrCreateInstanceId(): String {
        val existing = prefs.getString(KEY_INSTANCE_ID, null)
        if (!existing.isNullOrBlank()) return existing
        val created = "droidforge-${(1..8).map { "0123456789abcdef"[rng.nextInt(16)] }.joinToString("")}"
        prefs.edit().putString(KEY_INSTANCE_ID, created).commit()
        return created
    }

    private fun getOrCreatePassword(): String {
        val existing = prefs.getString(KEY_UBUNTU_PASSWORD, null)
        if (!existing.isNullOrBlank() && existing.length >= PASSWORD_LENGTH) return existing
        val generated = buildString(PASSWORD_LENGTH) {
            repeat(PASSWORD_LENGTH) {
                append(PASSWORD_ALPHABET[rng.nextInt(PASSWORD_ALPHABET.length)])
            }
        }
        prefs.edit().putString(KEY_UBUNTU_PASSWORD, generated).commit()
        return generated
    }

    fun ensureSeedIso(): CloudInitSeedInfo {
        val instanceId = getOrCreateInstanceId()
        val password = getOrCreatePassword()

        val metaData = buildString {
            append("instance-id: ").append(instanceId).append('\n')
            append("local-hostname: ").append(DEFAULT_HOSTNAME).append('\n')
        }.toByteArray(Charsets.UTF_8)

        val userData = buildString {
            append("#cloud-config\n")
            append("users:\n")
            append("  - name: ").append(DEFAULT_USERNAME).append('\n')
            append("    sudo: ALL=(ALL) NOPASSWD:ALL\n")
            append("    groups: sudo\n")
            append("    shell: /bin/bash\n")
            append("    lock_passwd: false\n")
            append("    plain_text_passwd: \"").append(password).append("\"\n")
            append("ssh_pwauth: true\n")
            append("chpasswd:\n")
            append("  expire: false\n")
        }.toByteArray(Charsets.UTF_8)

        val isoBytes = buildIso9660JolietBytes(
            volumeLabel = VOLUME_LABEL,
            files = listOf(
                "meta-data" to metaData,
                "user-data" to userData
            )
        )

        val isoFile = File(context.filesDir, SEED_ISO_FILENAME)
        val tmpFile = File(context.filesDir, "$SEED_ISO_FILENAME.tmp")
        FileOutputStream(tmpFile).use { fos ->
            fos.write(isoBytes)
            fos.flush()
            fos.fd.sync()
        }
        if (isoFile.exists()) isoFile.delete()
        if (!tmpFile.renameTo(isoFile)) {
            throw java.io.IOException("Failed writing cloud-init seed ISO to ${isoFile.absolutePath}")
        }

        return CloudInitSeedInfo(
            isoPath = isoFile.absolutePath,
            username = DEFAULT_USERNAME,
            password = password,
            hostname = DEFAULT_HOSTNAME,
            isoSizeBytes = isoFile.length()
        )
    }
}
