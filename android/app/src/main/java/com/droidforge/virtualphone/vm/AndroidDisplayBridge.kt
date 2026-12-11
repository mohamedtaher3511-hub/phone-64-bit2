package com.droidforge.virtualphone.vm

import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.MotionEvent
import android.view.SurfaceHolder
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.DataInputStream
import java.io.DataOutputStream
import java.net.InetSocketAddress
import java.net.Socket
import java.net.SocketTimeoutException
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

data class DisplayStats(
    val connected: Boolean = false,
    val guestWidth: Int = 0,
    val guestHeight: Int = 0,
    val framesRendered: Long = 0L,
    val fps: Int = 0,
    val inputPath: String = "IDLE",
    val lastError: String? = "VM STOPPED"
)

enum class InputRoute {
    NONE,
    VNC_RFB,
    QMP_VIRTIO
}

interface DisplayStatsListener {
    fun onStatsUpdated(stats: DisplayStats)
}

class AndroidDisplayBridge(
    private val engine: GuestVmEngine,
    private val vncHost: String = "127.0.0.1",
    private val vncPort: Int = GuestVmEngine.ANDROID_VNC_PORT
) : SurfaceHolder.Callback {

    companion object {
        private const val TAG = "AndroidDisplayBridge"
        const val DEFAULT_GUEST_WIDTH = 720
        const val DEFAULT_GUEST_HEIGHT = 1280
        private const val SURFACE_FORMAT_RGBX_8888 = 2

        // RFB client-to-server message types
        private const val RFB_SET_PIXEL_FORMAT = 0
        private const val RFB_SET_ENCODINGS = 2
        private const val RFB_FRAMEBUFFER_UPDATE_REQUEST = 3
        private const val RFB_KEY_EVENT = 4
        private const val RFB_POINTER_EVENT = 5

        // RFB server-to-client message types
        private const val RFB_FRAMEBUFFER_UPDATE = 0
        private const val RFB_SET_COLOUR_MAP_ENTRIES = 1
        private const val RFB_BELL = 2
        private const val RFB_SERVER_CUT_TEXT = 3

        // Supported RFB encodings
        private const val ENCODING_RAW = 0
        private const val ENCODING_DESKTOP_SIZE = -223

        private const val MOVE_THROTTLE_MS = 28L

        fun selectSingleInputRoute(
            vncConnected: Boolean,
            qmpAvailable: Boolean,
            hasRfbRepresentation: Boolean
        ): InputRoute {
            return when {
                vncConnected && hasRfbRepresentation -> InputRoute.VNC_RFB
                qmpAvailable -> InputRoute.QMP_VIRTIO
                else -> InputRoute.NONE
            }
        }

        fun mapAsciiCharToQcodeAndKeySym(ch: Char): Pair<String, Int>? {
            return when (ch) {
                in 'a'..'z' -> ch.toString() to ch.code
                in 'A'..'Z' -> ch.lowercaseChar().toString() to ch.code
                in '0'..'9' -> ch.toString() to ch.code
                ' ' -> "spc" to 0x0020
                '\n' -> "ret" to 0xff0d
                '\b' -> "backspace" to 0xff08
                '\t' -> "tab" to 0xff09
                '.' -> "dot" to 0x002e
                ',' -> "comma" to 0x002c
                '-' -> "minus" to 0x002d
                '/' -> "slash" to 0x002f
                ';' -> "semicolon" to 0x003b
                ':' -> "semicolon" to 0x003a
                '=' -> "equal" to 0x003d
                '_' -> "minus" to 0x005f
                '!' -> "1" to 0x0021
                '@' -> "2" to 0x0040
                '#' -> "3" to 0x0023
                '$' -> "4" to 0x0024
                '%' -> "5" to 0x0025
                '^' -> "6" to 0x005e
                '&' -> "7" to 0x0026
                '*' -> "8" to 0x002a
                '(' -> "9" to 0x0028
                ')' -> "0" to 0x0029
                '+' -> "equal" to 0x002b
                '?' -> "slash" to 0x003f
                '\'' -> "apostrophe" to 0x0027
                '"' -> "apostrophe" to 0x0022
                '\\' -> "backslash" to 0x005c
                '|' -> "backslash" to 0x007c
                '[' -> "bracket_left" to 0x005b
                ']' -> "bracket_right" to 0x005d
                else -> if (ch.code in 0x20..0x7e) "spc" to ch.code else null
            }
        }

        fun needsShiftForAscii(ch: Char): Boolean {
            return ch in 'A'..'Z' || ch in setOf(':', '_', '!', '@', '#', '$', '%', '^', '&', '*', '(', ')', '+', '?', '"', '|', '{', '}', '<', '>', '~')
        }
    }

    // Separate executors so the blocking display loop never starves touch/key injection
    private val displayExecutor = Executors.newSingleThreadExecutor()
    private val inputExecutor = Executors.newSingleThreadExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())
    private val isRunning = AtomicBoolean(false)
    private val isSurfaceAttached = AtomicBoolean(false)

    @Volatile
    private var vncSocket: Socket? = null
    @Volatile
    private var dataOut: DataOutputStream? = null

    @Volatile
    var guestWidth: Int = DEFAULT_GUEST_WIDTH
        private set
    @Volatile
    var guestHeight: Int = DEFAULT_GUEST_HEIGHT
        private set

    private var rawFrameBuffer: ByteArray = ByteArray(DEFAULT_GUEST_WIDTH * DEFAULT_GUEST_HEIGHT * 4)
    private var lastMoveEventMs = 0L

    @Volatile
    var stats = DisplayStats()
        private set

    var statsListener: DisplayStatsListener? = null

    fun setPreferredResolution(width: Int, height: Int) {
        val safeWidth = width.coerceIn(320, 2560)
        val safeHeight = height.coerceIn(480, 2560)
        if (!stats.connected) {
            guestWidth = safeWidth
            guestHeight = safeHeight
            val needed = safeWidth * safeHeight * 4
            if (rawFrameBuffer.size < needed) {
                rawFrameBuffer = ByteArray(needed)
            }
            if (isSurfaceAttached.get()) {
                engine.setSurfaceGeometry(safeWidth, safeHeight, SURFACE_FORMAT_RGBX_8888)
            }
        }
    }

    fun start() {
        if (isRunning.getAndSet(true)) return
        displayExecutor.execute { runDisplayLoop() }
    }

    fun stop() {
        isRunning.set(false)
        closeSocket()
        updateStats { copy(connected = false, fps = 0, framesRendered = 0L, inputPath = "IDLE", lastError = "VM STOPPED") }
    }

    fun release() {
        stop()
        displayExecutor.shutdownNow()
        inputExecutor.shutdownNow()
    }

    override fun surfaceCreated(holder: SurfaceHolder) {
        val attached = engine.attachSurface(holder.surface)
        isSurfaceAttached.set(attached)
        if (attached && guestWidth > 0 && guestHeight > 0) {
            engine.setSurfaceGeometry(guestWidth, guestHeight, SURFACE_FORMAT_RGBX_8888)
        }
        Log.i(TAG, "surfaceCreated: attached=$attached")
        start()
    }

    override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) {
        Log.i(TAG, "surfaceChanged: format=$format, width=$width, height=$height")
        if (isSurfaceAttached.get() && guestWidth > 0 && guestHeight > 0) {
            engine.setSurfaceGeometry(guestWidth, guestHeight, SURFACE_FORMAT_RGBX_8888)
        }
    }

    override fun surfaceDestroyed(holder: SurfaceHolder) {
        isSurfaceAttached.set(false)
        engine.detachSurface()
        Log.i(TAG, "surfaceDestroyed: surface detached")
    }

    private fun closeSocket() {
        try {
            dataOut = null
            vncSocket?.close()
        } catch (_: Exception) {}
        vncSocket = null
    }

    private fun updateStats(update: DisplayStats.() -> DisplayStats) {
        val newStats = stats.update()
        stats = newStats
        mainHandler.post { statsListener?.onStatsUpdated(newStats) }
    }

    private fun sendRgba8888PixelFormat(output: DataOutputStream) {
        // Explicit 32bpp little-endian RGBX_8888 matching ANativeWindow WINDOW_FORMAT_RGBX_8888
        synchronized(output) {
            output.writeByte(RFB_SET_PIXEL_FORMAT)
            output.writeByte(0) // padding 1
            output.writeByte(0) // padding 2
            output.writeByte(0) // padding 3
            output.writeByte(32) // bits-per-pixel
            output.writeByte(24) // depth
            output.writeByte(0)  // big-endian-flag (0 = little-endian)
            output.writeByte(1)  // true-colour-flag (1 = true colour)
            output.writeShort(255) // red-max
            output.writeShort(255) // green-max
            output.writeShort(255) // blue-max
            output.writeByte(0)    // red-shift (byte 0 = R)
            output.writeByte(8)    // green-shift (byte 1 = G)
            output.writeByte(16)   // blue-shift (byte 2 = B)
            output.writeByte(0)    // padding 1
            output.writeByte(0)    // padding 2
            output.writeByte(0)    // padding 3
            output.flush()
        }
    }

    private fun runDisplayLoop() {
        while (isRunning.get()) {
            if (!engine.isRunning()) {
                updateStats { copy(connected = false, fps = 0, framesRendered = 0L, lastError = "VM offline") }
                try {
                    Thread.sleep(450)
                } catch (_: InterruptedException) {
                    break
                }
                continue
            }

            var socket: Socket? = null
            try {
                updateStats { copy(connected = false, lastError = "Connecting VNC $vncHost:$vncPort...") }
                socket = Socket()
                socket.connect(InetSocketAddress(vncHost, vncPort), 3000)
                socket.tcpNoDelay = true
                socket.soTimeout = 12000
                vncSocket = socket

                val input = DataInputStream(BufferedInputStream(socket.getInputStream(), 65536))
                val output = DataOutputStream(BufferedOutputStream(socket.getOutputStream(), 4096))
                dataOut = output

                // 1. RFB ProtocolVersion handshake (supports 3.3, 3.7, 3.8)
                val versionBuf = ByteArray(12)
                input.readFully(versionBuf)
                val serverVersion = String(versionBuf, Charsets.US_ASCII)
                if (!serverVersion.startsWith("RFB ")) {
                    throw IllegalStateException("Invalid RFB banner: $serverVersion")
                }
                val isRfb33 = serverVersion.startsWith("RFB 003.003")
                output.write(versionBuf)
                output.flush()

                // 2. RFB Security handshake
                if (isRfb33) {
                    val secType = input.readInt()
                    if (secType == 0) {
                        val reasonLen = input.readInt().coerceIn(0, 4096)
                        val reasonBytes = ByteArray(reasonLen)
                        input.readFully(reasonBytes)
                        throw IllegalStateException("VNC 3.3 failed: ${String(reasonBytes)}")
                    }
                    if (secType != 1) {
                        throw IllegalStateException("Unsupported VNC 3.3 security type: $secType")
                    }
                } else {
                    val numSecTypes = input.readUnsignedByte()
                    if (numSecTypes == 0) {
                        val reasonLen = input.readInt().coerceIn(0, 4096)
                        val reasonBytes = ByteArray(reasonLen)
                        input.readFully(reasonBytes)
                        throw IllegalStateException("VNC auth failed: ${String(reasonBytes)}")
                    }
                    val secTypes = ByteArray(numSecTypes)
                    input.readFully(secTypes)
                    if (!secTypes.contains(1.toByte())) {
                        throw IllegalStateException("QEMU VNC server requires auth (None=1 absent)")
                    }
                    output.writeByte(1) // None
                    output.flush()

                    val secResult = input.readInt()
                    if (secResult != 0) {
                        throw IllegalStateException("Security result failed: code=$secResult")
                    }
                }

                // 3. ClientInit (shared-flag = 1)
                output.writeByte(1)
                output.flush()

                // 4. ServerInit
                val sWidth = input.readUnsignedShort()
                val sHeight = input.readUnsignedShort()
                val pixelFormat = ByteArray(16)
                input.readFully(pixelFormat)
                val nameLen = input.readInt().coerceIn(0, 4096)
                val nameBytes = ByteArray(nameLen)
                input.readFully(nameBytes)
                val desktopName = String(nameBytes, Charsets.UTF_8)

                guestWidth = if (sWidth in 1..4096) sWidth else DEFAULT_GUEST_WIDTH
                guestHeight = if (sHeight in 1..4096) sHeight else DEFAULT_GUEST_HEIGHT

                val requiredBufSize = guestWidth * guestHeight * 4
                if (rawFrameBuffer.size < requiredBufSize) {
                    rawFrameBuffer = ByteArray(requiredBufSize)
                }

                if (isSurfaceAttached.get()) {
                    engine.setSurfaceGeometry(guestWidth, guestHeight, SURFACE_FORMAT_RGBX_8888)
                }

                Log.i(TAG, "VNC negotiated: $guestWidth x $guestHeight ('$desktopName')")
                updateStats {
                    copy(
                        connected = true,
                        guestWidth = this@AndroidDisplayBridge.guestWidth,
                        guestHeight = this@AndroidDisplayBridge.guestHeight,
                        inputPath = "VNC RFB",
                        lastError = null
                    )
                }

                // 5. Force little-endian RGBX_8888 & advertise Raw (0) + DesktopSize (-223)
                sendRgba8888PixelFormat(output)
                synchronized(output) {
                    output.writeByte(RFB_SET_ENCODINGS)
                    output.writeByte(0) // padding
                    output.writeShort(2) // 2 encodings
                    output.writeInt(ENCODING_RAW)
                    output.writeInt(ENCODING_DESKTOP_SIZE)
                    output.flush()
                }

                // Initial full framebuffer request
                requestFramebufferUpdate(output, incremental = false)

                var framesCount = 0L
                var lastFpsCalc = System.currentTimeMillis()
                var fpsCounter = 0

                // Main frame receive loop
                while (isRunning.get() && engine.isRunning()) {
                    val msgType = try {
                        input.readUnsignedByte()
                    } catch (_: SocketTimeoutException) {
                        requestFramebufferUpdate(output, incremental = false)
                        continue
                    }

                    when (msgType) {
                        RFB_FRAMEBUFFER_UPDATE -> {
                            input.readByte() // padding
                            val numRects = input.readUnsignedShort()
                            var resizeHandled = false
                            for (r in 0 until numRects) {
                                val rx = input.readUnsignedShort()
                                val ry = input.readUnsignedShort()
                                val rw = input.readUnsignedShort()
                                val rh = input.readUnsignedShort()
                                val encoding = input.readInt()

                                when (encoding) {
                                    ENCODING_DESKTOP_SIZE -> {
                                        if (rw in 1..4096 && rh in 1..4096) {
                                            guestWidth = rw
                                            guestHeight = rh
                                            val newSize = guestWidth * guestHeight * 4
                                            if (rawFrameBuffer.size < newSize) {
                                                rawFrameBuffer = ByteArray(newSize)
                                            }
                                            if (isSurfaceAttached.get()) {
                                                engine.setSurfaceGeometry(guestWidth, guestHeight, SURFACE_FORMAT_RGBX_8888)
                                            }
                                            updateStats {
                                                copy(
                                                    guestWidth = this@AndroidDisplayBridge.guestWidth,
                                                    guestHeight = this@AndroidDisplayBridge.guestHeight
                                                )
                                            }
                                            resizeHandled = true
                                        }
                                    }
                                    ENCODING_RAW -> {
                                        if (rw !in 1..4096 || rh !in 1..4096) {
                                            throw IllegalStateException("Invalid RFB RAW rect dimensions: ${rw}x${rh}")
                                        }
                                        val rectBytes = rw * rh * 4
                                        val tempRect = ByteArray(rectBytes)
                                        input.readFully(tempRect)

                                        // Enforce opaque alpha=0xFF so ANativeWindow RGBX/RGBA compositing never drops dark/zero-alpha scanout
                                        var idx = 3
                                        while (idx < tempRect.size) {
                                            tempRect[idx] = 0xFF.toByte()
                                            idx += 4
                                        }

                                        val bpp = 4
                                        val frameStride = guestWidth * bpp
                                        val rectStride = rw * bpp
                                        for (row in 0 until rh) {
                                            val dstY = ry + row
                                            if (dstY >= guestHeight) break
                                            val srcOffset = row * rectStride
                                            val dstOffset = (dstY * frameStride) + (rx * bpp)
                                            val safeCopyBytes = minOf(
                                                rectStride,
                                                frameStride - (rx * bpp)
                                            ).coerceAtLeast(0)
                                            if (safeCopyBytes > 0 &&
                                                dstOffset >= 0 &&
                                                dstOffset + safeCopyBytes <= rawFrameBuffer.size &&
                                                srcOffset + safeCopyBytes <= tempRect.size
                                            ) {
                                                System.arraycopy(tempRect, srcOffset, rawFrameBuffer, dstOffset, safeCopyBytes)
                                            }
                                        }
                                    }
                                    else -> {
                                        throw IllegalStateException("Unexpected RFB encoding $encoding")
                                    }
                                }
                            }

                            if (!resizeHandled && isSurfaceAttached.get()) {
                                engine.renderRgbaFrame(rawFrameBuffer, guestWidth, guestHeight)
                            }

                            framesCount++
                            fpsCounter++
                            val now = System.currentTimeMillis()
                            if (now - lastFpsCalc >= 1000L) {
                                val currentFps = (fpsCounter * 1000L / (now - lastFpsCalc)).toInt()
                                fpsCounter = 0
                                lastFpsCalc = now
                                updateStats { copy(framesRendered = framesCount, fps = currentFps) }
                            } else if (framesCount == 1L) {
                                updateStats { copy(framesRendered = 1L) }
                            }

                            requestFramebufferUpdate(output, incremental = !resizeHandled)
                        }
                        RFB_SET_COLOUR_MAP_ENTRIES -> {
                            input.readByte() // padding
                            input.readUnsignedShort() // first-colour
                            val numColours = input.readUnsignedShort()
                            input.skipBytes(numColours * 6)
                        }
                        RFB_BELL -> Unit
                        RFB_SERVER_CUT_TEXT -> {
                            input.skipBytes(3) // padding
                            val textLen = input.readInt().coerceAtLeast(0)
                            var remaining = textLen
                            val discard = ByteArray(minOf(remaining, 4096))
                            while (remaining > 0) {
                                val chunk = minOf(remaining, discard.size)
                                input.readFully(discard, 0, chunk)
                                remaining -= chunk
                            }
                        }
                        else -> {
                            Log.d(TAG, "Unhandled server message: $msgType")
                        }
                    }
                }
            } catch (e: Exception) {
                if (isRunning.get()) {
                    Log.w(TAG, "Display connection error: ${e.message}")
                    updateStats { copy(connected = false, fps = 0, lastError = e.message ?: "VNC disconnected") }
                }
            } finally {
                closeSocket()
            }

            if (isRunning.get()) {
                try {
                    Thread.sleep(700)
                } catch (_: InterruptedException) {
                    break
                }
            }
        }
    }

    private fun requestFramebufferUpdate(out: DataOutputStream, incremental: Boolean) {
        synchronized(out) {
            out.writeByte(RFB_FRAMEBUFFER_UPDATE_REQUEST)
            out.writeByte(if (incremental) 1 else 0)
            out.writeShort(0)
            out.writeShort(0)
            out.writeShort(guestWidth)
            out.writeShort(guestHeight)
            out.flush()
        }
    }

    /**
     * Translates Android touch event (tap, drag, long press, release) into a SINGLE clear QEMU input path:
     * - When VNC RFB stream is connected, uses RFB_POINTER_EVENT exclusively.
     * - Otherwise falls back to QMP input-send-event. Never sends both for one event.
     */
    fun handleTouchEvent(event: MotionEvent, surfaceWidth: Int, surfaceHeight: Int): Boolean {
        if (surfaceWidth <= 0 || surfaceHeight <= 0) return false

        val action = event.actionMasked
        val now = System.currentTimeMillis()
        if (action == MotionEvent.ACTION_MOVE && (now - lastMoveEventMs) < MOVE_THROTTLE_MS) {
            return true
        }
        if (action == MotionEvent.ACTION_MOVE) {
            lastMoveEventMs = now
        }

        val normX = (event.x / surfaceWidth.toFloat()).coerceIn(0f, 1f)
        val normY = (event.y / surfaceHeight.toFloat()).coerceIn(0f, 1f)
        val isDown = (action != MotionEvent.ACTION_UP &&
            action != MotionEvent.ACTION_CANCEL &&
            action != MotionEvent.ACTION_OUTSIDE)

        inputExecutor.execute {
            val out = dataOut
            val route = selectSingleInputRoute(
                vncConnected = (out != null && stats.connected),
                qmpAvailable = engine.isRunning(),
                hasRfbRepresentation = true
            )
            when (route) {
                InputRoute.VNC_RFB -> {
                    if (out != null) {
                        try {
                            val gX = (normX * guestWidth).toInt().coerceIn(0, (guestWidth - 1).coerceAtLeast(0))
                            val gY = (normY * guestHeight).toInt().coerceIn(0, (guestHeight - 1).coerceAtLeast(0))
                            synchronized(out) {
                                out.writeByte(RFB_POINTER_EVENT)
                                out.writeByte(if (isDown) 1 else 0)
                                out.writeShort(gX)
                                out.writeShort(gY)
                                out.flush()
                            }
                            if (stats.inputPath != "VNC RFB") {
                                updateStats { copy(inputPath = "VNC RFB") }
                            }
                        } catch (e: Exception) {
                            updateStats { copy(lastError = "RFB pointer write failed: ${e.message}") }
                        }
                    }
                }
                InputRoute.QMP_VIRTIO -> {
                    val absX = (normX * 32767f).toInt().coerceIn(0, 32767)
                    val absY = (normY * 32767f).toInt().coerceIn(0, 32767)
                    val argsJson =
                        """{"events":[{"type":"abs","data":{"axis":"x","value":$absX}},{"type":"abs","data":{"axis":"y","value":$absY}},{"type":"btn","data":{"down":$isDown,"button":"left"}}]}"""
                    engine.sendQmpCommand("input-send-event", argsJson)
                    if (stats.inputPath != "QMP VirtIO") {
                        updateStats { copy(inputPath = "QMP VirtIO") }
                    }
                }
                InputRoute.NONE -> Unit
            }
        }
        return true
    }

    /**
     * Injects a key press over ONE path only (VNC RFB when connected & keySym != 0, otherwise QMP qcode).
     */
    fun sendKeyEvent(qcode: String, keySym: Int = 0, withShift: Boolean = false) {
        inputExecutor.execute {
            val out = dataOut
            val route = selectSingleInputRoute(
                vncConnected = (out != null && stats.connected),
                qmpAvailable = engine.isRunning(),
                hasRfbRepresentation = (keySym != 0)
            )
            when (route) {
                InputRoute.VNC_RFB -> {
                    if (out != null) {
                        try {
                            synchronized(out) {
                                out.writeByte(RFB_KEY_EVENT)
                                out.writeByte(1) // down
                                out.writeShort(0) // padding
                                out.writeInt(keySym)
                                out.flush()
                            }
                            Thread.sleep(35)
                            synchronized(out) {
                                out.writeByte(RFB_KEY_EVENT)
                                out.writeByte(0) // up
                                out.writeShort(0) // padding
                                out.writeInt(keySym)
                                out.flush()
                            }
                        } catch (e: Exception) {
                            updateStats { copy(lastError = "RFB key write failed: ${e.message}") }
                        }
                    }
                }
                InputRoute.QMP_VIRTIO -> {
                    if (withShift) {
                        val shiftDown = """{"events":[{"type":"key","data":{"key":{"type":"qcode","data":"shift"},"down":true}}]}"""
                        val keyDown = """{"events":[{"type":"key","data":{"key":{"type":"qcode","data":"$qcode"},"down":true}}]}"""
                        val keyUp = """{"events":[{"type":"key","data":{"key":{"type":"qcode","data":"$qcode"},"down":false}}]}"""
                        val shiftUp = """{"events":[{"type":"key","data":{"key":{"type":"qcode","data":"shift"},"down":false}}]}"""
                        engine.sendQmpCommand("input-send-event", shiftDown)
                        engine.sendQmpCommand("input-send-event", keyDown)
                        Thread.sleep(35)
                        engine.sendQmpCommand("input-send-event", keyUp)
                        engine.sendQmpCommand("input-send-event", shiftUp)
                    } else {
                        val qmpDownArgs = """{"events":[{"type":"key","data":{"key":{"type":"qcode","data":"$qcode"},"down":true}}]}"""
                        val qmpUpArgs = """{"events":[{"type":"key","data":{"key":{"type":"qcode","data":"$qcode"},"down":false}}]}"""
                        engine.sendQmpCommand("input-send-event", qmpDownArgs)
                        Thread.sleep(35)
                        engine.sendQmpCommand("input-send-event", qmpUpArgs)
                    }
                }
                InputRoute.NONE -> Unit
            }
        }
    }

    /**
     * Sends plain text string character-by-character through the active single input path.
     */
    fun sendTextInput(text: String) {
        if (text.isEmpty()) return
        for (ch in text) {
            val mapped = mapAsciiCharToQcodeAndKeySym(ch) ?: continue
            sendKeyEvent(mapped.first, mapped.second, withShift = needsShiftForAscii(ch))
        }
    }

    // Android Navigation Shortcuts
    fun pressBack() = sendKeyEvent("esc", 0xff1b)
    fun pressHome() = sendKeyEvent("ac_home", 0xff50)
    fun pressMenu() = sendKeyEvent("menu", 0xff67)
    fun pressPower() = sendKeyEvent("power", 0)
    fun pressVolumeUp() = sendKeyEvent("volumeup", 0)
    fun pressVolumeDown() = sendKeyEvent("volumedown", 0)
}
