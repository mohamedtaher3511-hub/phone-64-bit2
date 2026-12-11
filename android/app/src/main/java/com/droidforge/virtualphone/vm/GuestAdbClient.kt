package com.droidforge.virtualphone.vm

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import android.util.Base64
import java.io.BufferedInputStream
import java.io.ByteArrayOutputStream
import java.io.EOFException
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.io.InputStream
import java.math.BigInteger
import java.net.InetSocketAddress
import java.net.Socket
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.KeyFactory
import java.security.KeyPair
import java.security.KeyPairGenerator
import java.security.PrivateKey
import java.security.interfaces.RSAPublicKey
import java.security.spec.PKCS8EncodedKeySpec
import java.security.spec.X509EncodedKeySpec
import java.util.Locale
import java.util.concurrent.atomic.AtomicInteger
import java.util.zip.ZipInputStream
import javax.crypto.Cipher

data class ApkInspectionResult(
    val valid: Boolean,
    val fileName: String,
    val sizeBytes: Long,
    val hasAndroidManifest: Boolean,
    val hasDex: Boolean,
    val nativeAbis: Set<String>,
    val reason: String? = null
) {
    val isUniversalPureDex: Boolean
        get() = valid && nativeAbis.isEmpty()

    fun isCompatibleWithGuestAbis(guestAbis: List<String>): Boolean {
        if (!valid) return false
        if (nativeAbis.isEmpty()) return true
        return nativeAbis.any { abi -> guestAbis.any { g -> g.equals(abi, ignoreCase = true) } }
    }
}

data class GuestAdbStatus(
    val connected: Boolean,
    val bootCompleted: Boolean,
    val abiList: List<String>,
    val installedPackages: List<String>,
    val detail: String
)

data class GuestApkInstallOutcome(
    val success: Boolean,
    val fileName: String,
    val nativeAbis: Set<String>,
    val message: String,
    val rawOutput: String = ""
)

class GuestAdbClient(private val context: Context) {
    companion object {
        const val DEFAULT_ADB_HOST = "127.0.0.1"
        const val DEFAULT_ADB_PORT = 5555
        const val ADB_VERSION = 0x01000000
        const val ADB_MAX_DATA = 256 * 1024
        const val SYNC_MAX_CHUNK = 64 * 1024

        const val CMD_SYNC = 0x434E5953 // "SYNC"
        const val CMD_CNXN = 0x4E584E43 // "CNXN"
        const val CMD_AUTH = 0x48545541 // "AUTH"
        const val CMD_OPEN = 0x4E45504F // "OPEN"
        const val CMD_OKAY = 0x59414B4F // "OKAY"
        const val CMD_CLSE = 0x45534C43 // "CLSE"
        const val CMD_WRTE = 0x45545257 // "WRTE"

        const val AUTH_TYPE_TOKEN = 1
        const val AUTH_TYPE_SIGNATURE = 2
        const val AUTH_TYPE_RSAPUBLICKEY = 3

        private const val ADB_RSA_MODULUS_WORDS = 64 // 2048 bits / 32 bits
        private const val ADB_RSA_KEY_BYTES = 524

        // ASN.1 DigestInfo prefix for SHA-1 (RFC 3447 Section 9.2): SHA-1(digestLength=20)
        private val SHA1_DIGEST_INFO_PREFIX = byteArrayOf(
            0x30, 0x21, 0x30, 0x09, 0x06, 0x05, 0x2B, 0x0E,
            0x03, 0x02, 0x1A, 0x05, 0x00, 0x04, 0x14
        )

        fun computePayloadChecksum(payload: ByteArray, offset: Int = 0, length: Int = payload.size): Int {
            var sum = 0
            for (i in offset until (offset + length)) {
                sum += payload[i].toInt() and 0xFF
            }
            return sum
        }

        fun encodePacket(
            command: Int,
            arg0: Int,
            arg1: Int,
            payload: ByteArray = ByteArray(0)
        ): ByteArray {
            val out = ByteBuffer.allocate(24 + payload.size).order(ByteOrder.LITTLE_ENDIAN)
            out.putInt(command)
            out.putInt(arg0)
            out.putInt(arg1)
            out.putInt(payload.size)
            out.putInt(computePayloadChecksum(payload))
            out.putInt(command.inv())
            if (payload.isNotEmpty()) {
                out.put(payload)
            }
            return out.array()
        }

        fun readFully(input: InputStream, dst: ByteArray, offset: Int = 0, len: Int = dst.size) {
            var pos = offset
            val end = offset + len
            while (pos < end) {
                val n = input.read(dst, pos, end - pos)
                if (n < 0) throw EOFException("ADB socket closed cleanly at $pos / $end")
                pos += n
            }
        }

        data class AdbPacket(
            val command: Int,
            val arg0: Int,
            val arg1: Int,
            val dataLength: Int,
            val dataChecksum: Int,
            val magic: Int,
            val payload: ByteArray
        )

        fun readPacket(input: InputStream): AdbPacket {
            val hdr = ByteArray(24)
            readFully(input, hdr, 0, 24)
            val bb = ByteBuffer.wrap(hdr).order(ByteOrder.LITTLE_ENDIAN)
            val cmd = bb.getInt(0)
            val arg0 = bb.getInt(4)
            val arg1 = bb.getInt(8)
            val dataLen = bb.getInt(12)
            val crc = bb.getInt(16)
            val magic = bb.getInt(20)
            if (cmd.inv() != magic) {
                throw IOException("Invalid ADB packet magic: cmd=0x${cmd.toString(16)} magic=0x${magic.toString(16)}")
            }
            if (dataLen < 0 || dataLen > 4 * 1024 * 1024) {
                throw IOException("Invalid ADB payload size: $dataLen")
            }
            val payload = ByteArray(dataLen)
            if (dataLen > 0) {
                readFully(input, payload, 0, dataLen)
            }
            return AdbPacket(cmd, arg0, arg1, dataLen, crc, magic, payload)
        }

        fun encodeAndroidRsaPublicKey(publicKey: RSAPublicKey): ByteArray {
            val r32 = BigInteger.ONE.shiftLeft(32)
            val n = publicKey.modulus
            val n0Inv = n.mod(r32).modInverse(r32).negate().mod(r32)
            val r = BigInteger.ONE.shiftLeft(ADB_RSA_MODULUS_WORDS * 32)
            val rr = r.multiply(r).mod(n)

            val buf = ByteBuffer.allocate(ADB_RSA_KEY_BYTES).order(ByteOrder.LITTLE_ENDIAN)
            buf.putInt(ADB_RSA_MODULUS_WORDS)
            buf.putInt(n0Inv.toInt())

            var tmpN = n
            val mask32 = r32.subtract(BigInteger.ONE)
            for (i in 0 until ADB_RSA_MODULUS_WORDS) {
                buf.putInt(tmpN.and(mask32).toInt())
                tmpN = tmpN.shiftRight(32)
            }

            var tmpRr = rr
            for (i in 0 until ADB_RSA_MODULUS_WORDS) {
                buf.putInt(tmpRr.and(mask32).toInt())
                tmpRr = tmpRr.shiftRight(32)
            }

            buf.putInt(publicKey.publicExponent.toInt())
            return buf.array()
        }

        fun signAdbToken(privateKey: PrivateKey, token: ByteArray): ByteArray {
            val digestInfo = ByteArray(SHA1_DIGEST_INFO_PREFIX.size + token.size)
            System.arraycopy(SHA1_DIGEST_INFO_PREFIX, 0, digestInfo, 0, SHA1_DIGEST_INFO_PREFIX.size)
            System.arraycopy(token, 0, digestInfo, SHA1_DIGEST_INFO_PREFIX.size, token.size)
            val cipher = Cipher.getInstance("RSA/ECB/PKCS1Padding")
            cipher.init(Cipher.ENCRYPT_MODE, privateKey)
            return cipher.doFinal(digestInfo)
        }

        fun inspectApkArchive(apkFile: File, displayName: String = apkFile.name): ApkInspectionResult {
            if (!apkFile.exists() || !apkFile.isFile || apkFile.length() < 64L) {
                return ApkInspectionResult(
                    valid = false,
                    fileName = displayName,
                    sizeBytes = if (apkFile.exists()) apkFile.length() else 0L,
                    hasAndroidManifest = false,
                    hasDex = false,
                    nativeAbis = emptySet(),
                    reason = "APK file is missing or too small."
                )
            }
            val magic = ByteArray(4)
            val readLen = try {
                FileInputStream(apkFile).use { it.read(magic) }
            } catch (e: IOException) {
                return ApkInspectionResult(false, displayName, apkFile.length(), false, false, emptySet(), "Unreadable APK: ${e.message}")
            }
            if (readLen < 4 || magic[0] != 'P'.code.toByte() || magic[1] != 'K'.code.toByte() ||
                magic[2] != 3.toByte() || magic[3] != 4.toByte()
            ) {
                return ApkInspectionResult(
                    valid = false,
                    fileName = displayName,
                    sizeBytes = apkFile.length(),
                    hasAndroidManifest = false,
                    hasDex = false,
                    nativeAbis = emptySet(),
                    reason = "Selected file is not a valid APK/ZIP archive (missing PK header)."
                )
            }

            var hasManifest = false
            var hasDex = false
            val abis = linkedSetOf<String>()

            return try {
                ZipInputStream(BufferedInputStream(FileInputStream(apkFile), 65536)).use { zis ->
                    while (true) {
                        val entry = zis.nextEntry ?: break
                        val name = entry.name.replace('\\', '/')
                        if (name == "AndroidManifest.xml") {
                            hasManifest = true
                        } else if (name.endsWith(".dex") && !name.contains('/')) {
                            hasDex = true
                        } else if (name.startsWith("lib/") && name.endsWith(".so")) {
                            val parts = name.split('/')
                            if (parts.size >= 3 && parts[1].isNotBlank()) {
                                abis += parts[1]
                            }
                        }
                        zis.closeEntry()
                    }
                }
                if (!hasManifest) {
                    ApkInspectionResult(
                        valid = false,
                        fileName = displayName,
                        sizeBytes = apkFile.length(),
                        hasAndroidManifest = false,
                        hasDex = hasDex,
                        nativeAbis = abis,
                        reason = "ZIP archive does not contain AndroidManifest.xml."
                    )
                } else {
                    ApkInspectionResult(
                        valid = true,
                        fileName = displayName,
                        sizeBytes = apkFile.length(),
                        hasAndroidManifest = true,
                        hasDex = hasDex,
                        nativeAbis = abis,
                        reason = null
                    )
                }
            } catch (t: Throwable) {
                ApkInspectionResult(
                    valid = false,
                    fileName = displayName,
                    sizeBytes = apkFile.length(),
                    hasAndroidManifest = hasManifest,
                    hasDex = hasDex,
                    nativeAbis = abis,
                    reason = "Corrupt APK archive: ${t.message ?: t::class.java.simpleName}"
                )
            }
        }

        fun parseInstalledPackagesOutput(rawOutput: String): List<String> {
            return rawOutput.lineSequence()
                .map { it.trim() }
                .filter { it.startsWith("package:") }
                .map { it.removePrefix("package:").trim() }
                .filter { it.isNotBlank() && !it.contains(' ') }
                .distinct()
                .sorted()
                .toList()
        }

        fun buildSyncSendPayload(remotePathAndMode: String): ByteArray {
            val pathBytes = remotePathAndMode.toByteArray(Charsets.UTF_8)
            val buf = ByteBuffer.allocate(8 + pathBytes.size).order(ByteOrder.LITTLE_ENDIAN)
            buf.put("SEND".toByteArray(Charsets.US_ASCII))
            buf.putInt(pathBytes.size)
            buf.put(pathBytes)
            return buf.array()
        }

        fun buildSyncDataChunkHeader(chunkLen: Int): ByteArray {
            val buf = ByteBuffer.allocate(8).order(ByteOrder.LITTLE_ENDIAN)
            buf.put("DATA".toByteArray(Charsets.US_ASCII))
            buf.putInt(chunkLen)
            return buf.array()
        }

        fun buildSyncDonePayload(mtimeSeconds: Int): ByteArray {
            val buf = ByteBuffer.allocate(8).order(ByteOrder.LITTLE_ENDIAN)
            buf.put("DONE".toByteArray(Charsets.US_ASCII))
            buf.putInt(mtimeSeconds)
            return buf.array()
        }
    }

    private val localIdSeq = AtomicInteger(1)
    private val keyDir = File(context.filesDir, "adb")

    private fun loadOrCreateRsaKeyPair(): KeyPair {
        if (!keyDir.exists()) keyDir.mkdirs()
        val privFile = File(keyDir, "adbkey.pkcs8")
        val pubFile = File(keyDir, "adbkey.x509")
        if (privFile.exists() && pubFile.exists()) {
            try {
                val kf = KeyFactory.getInstance("RSA")
                val priv = kf.generatePrivate(PKCS8EncodedKeySpec(privFile.readBytes()))
                val pub = kf.generatePublic(X509EncodedKeySpec(pubFile.readBytes()))
                return KeyPair(pub, priv)
            } catch (_: Throwable) {
                privFile.delete()
                pubFile.delete()
            }
        }
        val kpg = KeyPairGenerator.getInstance("RSA")
        kpg.initialize(2048)
        val kp = kpg.generateKeyPair()
        privFile.writeBytes(kp.private.encoded)
        pubFile.writeBytes(kp.public.encoded)
        val rawStruct = encodeAndroidRsaPublicKey(kp.public as RSAPublicKey)
        val b64 = Base64.encodeToString(rawStruct, Base64.NO_WRAP)
        File(keyDir, "adbkey.pub").writeText("$b64 droidforge@virtualphone\n")
        return kp
    }

    fun hasPersistentRsaKeypair(): Boolean {
        return File(keyDir, "adbkey.pkcs8").exists() && File(keyDir, "adbkey.pub").exists()
    }

    private class AdbSession(
        private val socket: Socket,
        private val input: InputStream,
        private val output: java.io.OutputStream,
        val banner: String,
        private val localIdSeq: AtomicInteger
    ) : AutoCloseable {

        fun sendPacket(command: Int, arg0: Int, arg1: Int, payload: ByteArray = ByteArray(0)) {
            output.write(encodePacket(command, arg0, arg1, payload))
            output.flush()
        }

        fun runShellCommand(cmd: String, timeoutMs: Int = 120_000): String {
            socket.soTimeout = timeoutMs
            val localId = localIdSeq.getAndIncrement()
            sendPacket(CMD_OPEN, localId, 0, "shell:$cmd\u0000".toByteArray(Charsets.UTF_8))

            var remoteId = 0
            val out = ByteArrayOutputStream()
            while (true) {
                val pkt = readPacket(input)
                when (pkt.command) {
                    CMD_OKAY -> {
                        if (pkt.arg1 == localId && remoteId == 0) {
                            remoteId = pkt.arg0
                        }
                    }
                    CMD_WRTE -> {
                        if (pkt.arg1 == localId) {
                            if (remoteId == 0) remoteId = pkt.arg0
                            if (pkt.payload.isNotEmpty()) {
                                out.write(pkt.payload)
                            }
                            sendPacket(CMD_OKAY, localId, remoteId)
                        }
                    }
                    CMD_CLSE -> {
                        if (pkt.arg1 == localId) {
                            if (remoteId == 0) remoteId = pkt.arg0
                            sendPacket(CMD_CLSE, localId, remoteId)
                            break
                        }
                    }
                    else -> {
                        // Ignore out-of-band banners
                    }
                }
            }
            return out.toString(Charsets.UTF_8.name())
        }

        private fun waitOkayOrClose(localId: Int): Int {
            while (true) {
                val pkt = readPacket(input)
                when (pkt.command) {
                    CMD_OKAY -> if (pkt.arg1 == localId) return pkt.arg0
                    CMD_CLSE -> if (pkt.arg1 == localId) throw IOException("ADB remote stream closed unexpectedly")
                    CMD_WRTE -> if (pkt.arg1 == localId) sendPacket(CMD_OKAY, localId, pkt.arg0)
                }
            }
        }

        fun pushFileViaSync(
            sourceFile: File,
            remotePath: String,
            onProgress: ((Long, Long) -> Unit)? = null
        ) {
            socket.soTimeout = 120_000
            val localId = localIdSeq.getAndIncrement()
            sendPacket(CMD_OPEN, localId, 0, "sync:\u0000".toByteArray(Charsets.UTF_8))
            val remoteId = waitOkayOrClose(localId)

            sendPacket(CMD_WRTE, localId, remoteId, buildSyncSendPayload("$remotePath,0644"))
            waitOkayOrClose(localId)

            val total = sourceFile.length()
            var sent = 0L
            val chunkBuf = ByteArray(SYNC_MAX_CHUNK)
            FileInputStream(sourceFile).use { fis ->
                while (true) {
                    val n = fis.read(chunkBuf)
                    if (n <= 0) break
                    val hdr = buildSyncDataChunkHeader(n)
                    val packetPayload = ByteArray(hdr.size + n)
                    System.arraycopy(hdr, 0, packetPayload, 0, hdr.size)
                    System.arraycopy(chunkBuf, 0, packetPayload, hdr.size, n)
                    sendPacket(CMD_WRTE, localId, remoteId, packetPayload)
                    waitOkayOrClose(localId)
                    sent += n
                    onProgress?.invoke(sent, total)
                }
            }

            val mtime = (System.currentTimeMillis() / 1000L).toInt()
            sendPacket(CMD_WRTE, localId, remoteId, buildSyncDonePayload(mtime))
            waitOkayOrClose(localId)

            // Wait for sync status reply ("OKAY" or "FAIL")
            var statusReply: ByteArray? = null
            while (statusReply == null) {
                val pkt = readPacket(input)
                when (pkt.command) {
                    CMD_WRTE -> {
                        if (pkt.arg1 == localId) {
                            statusReply = pkt.payload
                            sendPacket(CMD_OKAY, localId, remoteId)
                        }
                    }
                    CMD_CLSE -> {
                        if (pkt.arg1 == localId) {
                            throw IOException("ADB sync closed before status response")
                        }
                    }
                }
            }

            val tag = if (statusReply.size >= 4) String(statusReply, 0, 4, Charsets.US_ASCII) else ""
            if (tag == "FAIL") {
                val errMsg = if (statusReply.size > 8) {
                    String(statusReply, 8, statusReply.size - 8, Charsets.UTF_8)
                } else {
                    "Unknown sync failure"
                }
                sendPacket(CMD_CLSE, localId, remoteId)
                throw IOException("ADB sync FAIL: $errMsg")
            } else if (tag != "OKAY") {
                sendPacket(CMD_CLSE, localId, remoteId)
                throw IOException("Unexpected ADB sync status: $tag")
            }

            sendPacket(CMD_WRTE, localId, remoteId, "QUIT\u0000\u0000\u0000\u0000".toByteArray(Charsets.US_ASCII))
            waitOkayOrClose(localId)
            sendPacket(CMD_CLSE, localId, remoteId)
        }

        override fun close() {
            try {
                socket.close()
            } catch (_: Throwable) {
            }
        }
    }

    private fun openSession(
        host: String = DEFAULT_ADB_HOST,
        port: Int = DEFAULT_ADB_PORT,
        connectTimeoutMs: Int = 5000
    ): AdbSession {
        val sock = Socket()
        try {
            sock.connect(InetSocketAddress(host, port), connectTimeoutMs)
            sock.soTimeout = 10_000
            val input = sock.getInputStream()
            val output = sock.getOutputStream()

            val kp = loadOrCreateRsaKeyPair()
            val bannerPayload = "host::features=shell_v2,cmd\u0000".toByteArray(Charsets.UTF_8)
            output.write(encodePacket(CMD_CNXN, ADB_VERSION, ADB_MAX_DATA, bannerPayload))
            output.flush()

            var sentPubKey = false
            var authAttempts = 0
            while (authAttempts < 4) {
                val pkt = readPacket(input)
                when (pkt.command) {
                    CMD_CNXN -> {
                        val remoteBanner = String(pkt.payload, Charsets.UTF_8).trimEnd('\u0000')
                        return AdbSession(sock, input, output, remoteBanner, localIdSeq)
                    }
                    CMD_AUTH -> {
                        if (pkt.arg0 == AUTH_TYPE_TOKEN) {
                            authAttempts++
                            if (!sentPubKey && authAttempts == 1) {
                                val sig = signAdbToken(kp.private, pkt.payload)
                                output.write(encodePacket(CMD_AUTH, AUTH_TYPE_SIGNATURE, 0, sig))
                                output.flush()
                            } else if (!sentPubKey) {
                                sentPubKey = true
                                val pubStruct = encodeAndroidRsaPublicKey(kp.public as RSAPublicKey)
                                val b64 = Base64.encodeToString(pubStruct, Base64.NO_WRAP)
                                val pubBytes = "$b64 droidforge@virtualphone\u0000".toByteArray(Charsets.UTF_8)
                                // Give user time to tap Allow USB Debugging on guest display if secure adb is enabled
                                sock.soTimeout = 30_000
                                output.write(encodePacket(CMD_AUTH, AUTH_TYPE_RSAPUBLICKEY, 0, pubBytes))
                                output.flush()
                            } else {
                                throw IOException("Guest ADB rejected RSA authentication")
                            }
                        } else {
                            throw IOException("Unsupported ADB AUTH type ${pkt.arg0}")
                        }
                    }
                    else -> throw IOException("Unexpected ADB handshake response 0x${pkt.command.toString(16)}")
                }
            }
            throw IOException("ADB authentication failed after repeated attempts")
        } catch (t: Throwable) {
            try {
                sock.close()
            } catch (_: Throwable) {
            }
            throw t
        }
    }

    fun probeGuestStatus(host: String = DEFAULT_ADB_HOST, port: Int = DEFAULT_ADB_PORT): GuestAdbStatus {
        return try {
            openSession(host, port, 3000).use { session ->
                val bootProp = session.runShellCommand("getprop sys.boot_completed", 8000).trim()
                val abiProp = session.runShellCommand("getprop ro.product.cpu.abilist", 8000).trim()
                val fallbackAbi = if (abiProp.isBlank()) {
                    session.runShellCommand("getprop ro.product.cpu.abi", 8000).trim()
                } else abiProp
                val abis = fallbackAbi.split(',').map { it.trim() }.filter { it.isNotEmpty() }
                val pkgsRaw = session.runShellCommand("pm list packages -3", 15_000)
                val pkgs = parseInstalledPackagesOutput(pkgsRaw)
                val booted = bootProp == "1"
                GuestAdbStatus(
                    connected = true,
                    bootCompleted = booted,
                    abiList = abis,
                    installedPackages = pkgs,
                    detail = if (booted) {
                        "Guest ADB connected (${session.banner}); ABIs=${abis.joinToString(",")}; ${pkgs.size} user app(s)."
                    } else {
                        "ADB daemon reachable (${session.banner}), waiting for sys.boot_completed=1 (current='$bootProp')."
                    }
                )
            }
        } catch (t: Throwable) {
            GuestAdbStatus(
                connected = false,
                bootCompleted = false,
                abiList = emptyList(),
                installedPackages = emptyList(),
                detail = "Guest ADB offline: ${t.message ?: t::class.java.simpleName}"
            )
        }
    }

    private fun queryDisplayName(uri: Uri): String {
        if (uri.scheme == "file") {
            uri.path?.let { return File(it).name }
        }
        context.contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
            if (c.moveToFirst()) {
                val idx = c.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                if (idx >= 0) {
                    val v = c.getString(idx)
                    if (!v.isNullOrBlank()) return v
                }
            }
        }
        return uri.lastPathSegment?.substringAfterLast('/') ?: "guest-app.apk"
    }

    fun installApkFromUri(
        uri: Uri,
        host: String = DEFAULT_ADB_HOST,
        port: Int = DEFAULT_ADB_PORT,
        onStatus: ((String) -> Unit)? = null
    ): GuestApkInstallOutcome {
        val displayName = queryDisplayName(uri)
        val tmpApk = File(context.cacheDir, "adb-install-${System.currentTimeMillis()}.apk")
        var remoteTmpPath: String? = null

        return try {
            onStatus?.invoke("Copying & inspecting $displayName...")
            val input = context.contentResolver.openInputStream(uri)
                ?: return GuestApkInstallOutcome(false, displayName, emptySet(), "Cannot open selected APK URI.")
            input.use { ins ->
                FileOutputStream(tmpApk).use { outs ->
                    val buf = ByteArray(131072)
                    while (true) {
                        val n = ins.read(buf)
                        if (n < 0) break
                        if (n == 0) continue
                        outs.write(buf, 0, n)
                    }
                    outs.flush()
                    outs.fd.sync()
                }
            }

            val inspection = inspectApkArchive(tmpApk, displayName)
            if (!inspection.valid) {
                return GuestApkInstallOutcome(
                    success = false,
                    fileName = displayName,
                    nativeAbis = inspection.nativeAbis,
                    message = inspection.reason ?: "Invalid APK file."
                )
            }

            onStatus?.invoke("Connecting to guest adbd ($host:$port)...")
            openSession(host, port, 5000).use { session ->
                val bootProp = session.runShellCommand("getprop sys.boot_completed", 8000).trim()
                if (bootProp != "1") {
                    return GuestApkInstallOutcome(
                        success = false,
                        fileName = displayName,
                        nativeAbis = inspection.nativeAbis,
                        message = "Android guest is still booting (sys.boot_completed='$bootProp'). Wait until boot completes before installing APKs."
                    )
                }

                val guestAbisRaw = session.runShellCommand("getprop ro.product.cpu.abilist", 8000).trim()
                    .ifBlank { session.runShellCommand("getprop ro.product.cpu.abi", 8000).trim() }
                val guestAbis = guestAbisRaw.split(',').map { it.trim() }.filter { it.isNotEmpty() }
                if (guestAbis.isNotEmpty() && !inspection.isCompatibleWithGuestAbis(guestAbis)) {
                    return GuestApkInstallOutcome(
                        success = false,
                        fileName = displayName,
                        nativeAbis = inspection.nativeAbis,
                        message = "Incompatible APK native ABIs [${inspection.nativeAbis.joinToString(",")}]; booted guest supports [${guestAbis.joinToString(",")}]."
                    )
                }

                val sanitizedRemote = "/data/local/tmp/droidforge_${System.currentTimeMillis()}.apk"
                remoteTmpPath = sanitizedRemote
                onStatus?.invoke("Pushing $displayName (${DiskImageManager.formatBytes(tmpApk.length())}) into guest /data/local/tmp...")
                var lastPct = -1
                session.pushFileViaSync(tmpApk, sanitizedRemote) { done, total ->
                    if (total > 0L) {
                        val pct = ((done * 100L) / total).toInt().coerceIn(0, 100)
                        if (pct >= lastPct + 20 || pct == 100) {
                            lastPct = pct
                            onStatus?.invoke("Pushing $displayName into guest VM: $pct%")
                        }
                    }
                }

                onStatus?.invoke("Running guest pm install -r -d ...")
                val installOut = session.runShellCommand("pm install -r -d $sanitizedRemote", 180_000).trim()
                try {
                    session.runShellCommand("rm -f $sanitizedRemote", 8000)
                } catch (_: Throwable) {
                }

                val ok = installOut.lines().any { it.trim().equals("Success", ignoreCase = true) }
                val abiTag = if (inspection.nativeAbis.isEmpty()) "universal/pure-DEX" else inspection.nativeAbis.joinToString(",")
                if (ok) {
                    GuestApkInstallOutcome(
                        success = true,
                        fileName = displayName,
                        nativeAbis = inspection.nativeAbis,
                        message = "Installed $displayName [$abiTag] inside Android ARM64 guest VM.",
                        rawOutput = installOut
                    )
                } else {
                    GuestApkInstallOutcome(
                        success = false,
                        fileName = displayName,
                        nativeAbis = inspection.nativeAbis,
                        message = "Guest pm install failed: ${installOut.ifBlank { "no output" }}",
                        rawOutput = installOut
                    )
                }
            }
        } catch (t: Throwable) {
            GuestApkInstallOutcome(
                success = false,
                fileName = displayName,
                nativeAbis = emptySet(),
                message = "ADB APK install failed: ${t.message ?: t::class.java.simpleName}"
            )
        } finally {
            if (tmpApk.exists()) {
                tmpApk.delete()
            }
            if (remoteTmpPath != null) {
                try {
                    openSession(host, port, 2000).use { s ->
                        s.runShellCommand("rm -f $remoteTmpPath", 3000)
                    }
                } catch (_: Throwable) {
                }
            }
        }
    }

    fun launchGuestPackage(
        packageName: String,
        host: String = DEFAULT_ADB_HOST,
        port: Int = DEFAULT_ADB_PORT
    ): Pair<Boolean, String> {
        val safePkg = packageName.trim()
        if (!safePkg.matches(Regex("[A-Za-z0-9._]+"))) {
            return false to "Invalid package name: $packageName"
        }
        return try {
            openSession(host, port, 4000).use { session ->
                val resolved = session.runShellCommand(
                    "cmd package resolve-activity --brief -c android.intent.category.LAUNCHER $safePkg",
                    8000
                ).trim()
                val component = resolved.lineSequence()
                    .map { it.trim() }
                    .lastOrNull { it.contains('/') && !it.startsWith("priority=") }
                if (!component.isNullOrBlank()) {
                    val amOut = session.runShellCommand("am start -n $component", 15_000).trim()
                    if (!amOut.lowercase(Locale.US).contains("error")) {
                        return true to "Launched $component inside Android guest."
                    }
                }
                val monkeyOut = session.runShellCommand(
                    "monkey -p $safePkg -c android.intent.category.LAUNCHER 1",
                    15_000
                ).trim()
                val ok = monkeyOut.contains("Events injected: 1")
                if (ok) {
                    true to "Launched $safePkg inside Android guest."
                } else {
                    false to "Failed launching $safePkg: ${monkeyOut.ifBlank { resolved }}"
                }
            }
        } catch (t: Throwable) {
            false to "ADB launch error for $safePkg: ${t.message ?: t::class.java.simpleName}"
        }
    }
}
