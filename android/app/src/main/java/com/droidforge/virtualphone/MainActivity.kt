package com.droidforge.virtualphone

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.net.Uri
import android.os.Bundle
import android.view.MotionEvent
import android.view.SurfaceView
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import com.droidforge.virtualphone.vm.AndroidBootProfile
import com.droidforge.virtualphone.vm.AndroidBootStage
import com.droidforge.virtualphone.vm.AndroidBundleDownloadOutcome
import com.droidforge.virtualphone.vm.AndroidComponentType
import com.droidforge.virtualphone.vm.AndroidDisplayBridge
import com.droidforge.virtualphone.vm.AndroidDisplayResolution
import com.droidforge.virtualphone.vm.AndroidGuestLaunchConfig
import com.droidforge.virtualphone.vm.AndroidGuestManager
import com.droidforge.virtualphone.vm.AndroidReadinessReport
import com.droidforge.virtualphone.vm.AndroidReadinessState
import com.droidforge.virtualphone.vm.CloudInitSeedGenerator
import com.droidforge.virtualphone.vm.DiskImageManager
import com.droidforge.virtualphone.vm.DiskImportListener
import com.droidforge.virtualphone.vm.DiskStatus
import com.droidforge.virtualphone.vm.DisplayStats
import com.droidforge.virtualphone.vm.DisplayStatsListener
import com.droidforge.virtualphone.vm.DownloadPhase
import com.droidforge.virtualphone.vm.DownloadProgress
import com.droidforge.virtualphone.vm.GuestAdbClient
import com.droidforge.virtualphone.vm.GuestAdbStatus
import com.droidforge.virtualphone.vm.GuestOsType
import com.droidforge.virtualphone.vm.GuestVmEngine
import com.droidforge.virtualphone.vm.PendingDownloadState
import com.droidforge.virtualphone.vm.QemuBinaryStatus
import com.droidforge.virtualphone.vm.UbuntuDownloadListener
import com.droidforge.virtualphone.vm.UbuntuDownloadManager
import com.droidforge.virtualphone.vm.UbuntuDownloadOutcome
import com.droidforge.virtualphone.vm.VirtualDeviceStatus
import com.droidforge.virtualphone.vm.VmEventListener
import com.droidforge.virtualphone.vm.VmLaunchConfig
import com.droidforge.virtualphone.vm.VmLifecycleState
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.delay

private enum class AndroidStudioTab(val label: String) {
    HOME("Home"),
    CONTROLS("Controls"),
    SETUP("Setup"),
    DIAGNOSTICS("Logs")
}

private enum class UiFeedbackLevel {
    INFO,
    SUCCESS,
    ERROR
}

private data class UiFeedbackBanner(
    val message: String,
    val level: UiFeedbackLevel
)

private val DroidForgeDarkColors = darkColorScheme(
    primary = Color(0xFF4F8CFF),
    onPrimary = Color(0xFFFFFFFF),
    primaryContainer = Color(0xFF1A325C),
    onPrimaryContainer = Color(0xFFD6E4FF),
    secondary = Color(0xFF22C55E),
    onSecondary = Color(0xFF052E16),
    secondaryContainer = Color(0xFF143D26),
    onSecondaryContainer = Color(0xFFBBF7D0),
    tertiary = Color(0xFFF59E0B),
    onTertiary = Color(0xFF261600),
    background = Color(0xFF0A0F18),
    onBackground = Color(0xFFE6ECF5),
    surface = Color(0xFF121926),
    onSurface = Color(0xFFE6ECF5),
    surfaceVariant = Color(0xFF1B2537),
    onSurfaceVariant = Color(0xFF9FB0C8),
    outline = Color(0xFF2C3A52),
    error = Color(0xFFEF4444),
    onError = Color(0xFFFFFFFF),
    errorContainer = Color(0xFF45161B),
    onErrorContainer = Color(0xFFFECACA)
)

class MainActivity : ComponentActivity() {
    private lateinit var vmEngine: GuestVmEngine
    private lateinit var diskManager: DiskImageManager
    private lateinit var downloadManager: UbuntuDownloadManager
    private lateinit var cloudInitGenerator: CloudInitSeedGenerator
    private lateinit var androidGuestManager: AndroidGuestManager
    private lateinit var displayBridge: AndroidDisplayBridge
    private lateinit var guestAdbClient: GuestAdbClient
    private val workerExecutor = Executors.newCachedThreadPool()
    private val importCancelled = AtomicBoolean(false)
    private val downloadPauseRequested = AtomicBoolean(false)
    private val downloadCancelRequested = AtomicBoolean(false)

    private fun extractAssetIfNeeded(assetPath: String, destFile: File, minExpectedBytes: Long = 1024L * 1024L) {
        if (destFile.exists() && destFile.length() >= minExpectedBytes) return
        val tmpFile = File(destFile.parentFile, "${destFile.name}.tmp")
        try {
            assets.open(assetPath).use { input ->
                tmpFile.outputStream().use { output ->
                    input.copyTo(output)
                    output.flush()
                }
            }
            if (tmpFile.exists() && tmpFile.length() >= minExpectedBytes) {
                if (destFile.exists()) destFile.delete()
                tmpFile.renameTo(destFile)
            } else {
                tmpFile.delete()
            }
        } catch (_: Exception) {
            tmpFile.delete()
        }
    }

    @OptIn(ExperimentalLayoutApi::class)
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        vmEngine = GuestVmEngine(applicationContext)
        diskManager = DiskImageManager(applicationContext)
        downloadManager = UbuntuDownloadManager(applicationContext)
        cloudInitGenerator = CloudInitSeedGenerator(applicationContext)
        androidGuestManager = AndroidGuestManager(applicationContext)
        displayBridge = AndroidDisplayBridge(vmEngine)
        guestAdbClient = GuestAdbClient(applicationContext)
        extractAssetIfNeeded("qemu/edk2-aarch64-code.fd", File(filesDir, "edk2-aarch64-code.fd"))
        enableEdgeToEdge()

        setContent {
            MaterialTheme(colorScheme = DroidForgeDarkColors) {
                var selectedOs by remember { mutableStateOf(GuestOsType.ANDROID) }
                var activeTab by remember { mutableStateOf(AndroidStudioTab.HOME) }
                var showAdvancedImporters by remember { mutableStateOf(false) }

                var androidReadiness by remember { mutableStateOf<AndroidReadinessReport?>(null) }
                var isInitializingUserdata by remember { mutableStateOf(false) }

                var bootStage by remember { mutableStateOf(AndroidBootStage.OFFLINE) }
                var lifecycleState by remember { mutableStateOf(VmLifecycleState.MISSING_FILES) }
                var lifecycleDetail by remember { mutableStateOf("") }
                var displayStats by remember { mutableStateOf(DisplayStats()) }
                var pendingImportType by remember { mutableStateOf<AndroidComponentType?>(null) }
                var androidTextInput by remember { mutableStateOf("") }
                var showAndroidDownloadDialog by remember { mutableStateOf(false) }
                var showVerifiedBundleDialog by remember { mutableStateOf(false) }
                var dlTargetType by remember { mutableStateOf(AndroidComponentType.KERNEL) }
                var dlUrlInput by remember { mutableStateOf("") }
                var dlShaInput by remember { mutableStateOf("") }
                var isVerifyingAndroidFiles by remember { mutableStateOf(false) }

                var isProcessAlive by remember { mutableStateOf(false) }
                var isGuestRunning by remember { mutableStateOf(false) }
                var isVmTransitioning by remember { mutableStateOf(false) }
                var isQueryingQmp by remember { mutableStateOf(false) }
                var activePid by remember { mutableIntStateOf(-1) }
                var uartInput by remember { mutableStateOf("") }
                val logs = remember { mutableStateListOf<String>() }
                var feedbackBanner by remember { mutableStateOf<UiFeedbackBanner?>(null) }

                var binaryStatus by remember { mutableStateOf<QemuBinaryStatus>(QemuBinaryStatus.Checking) }
                var diskStatus by remember { mutableStateOf<DiskStatus>(diskManager.resolveActiveDisk()) }

                var isImporting by remember { mutableStateOf(false) }
                var importFileName by remember { mutableStateOf("") }
                var importCopiedBytes by remember { mutableLongStateOf(0L) }
                var importTotalBytes by remember { mutableLongStateOf(-1L) }

                var isDownloading by remember { mutableStateOf(false) }
                var downloadProgress by remember {
                    mutableStateOf(DownloadProgress(DownloadPhase.FETCHING_METADATA, 0L, -1L, 0L, -1L))
                }
                var pendingDownload by remember { mutableStateOf<PendingDownloadState?>(downloadManager.getPendingDownloadState()) }

                val runtimeAbi = remember { vmEngine.getRuntimeAbi() }
                val is64BitHost = remember { vmEngine.isHost64Bit() }
                var androidHostCompat by remember {
                    mutableStateOf(
                        vmEngine.evaluateAndroidHostCompatibility(
                            requiredMinRamMb = GuestVmEngine.MIN_ANDROID_ARM64_RAM_MB,
                            storageDir = androidGuestManager.getPaths().baseDir
                        )
                    )
                }

                val uiPrefs = remember { getSharedPreferences("droidforge_vm_ui_prefs", Context.MODE_PRIVATE) }
                val supportedCpuCounts = remember(is64BitHost) {
                    GuestVmEngine.availableCpuCountsForHost(is64BitHost)
                }
                val supportedRamOptions = remember(androidHostCompat) {
                    GuestVmEngine.availableRamOptionsForHost(androidHostCompat)
                }

                var selectedCores by remember {
                    val saved = uiPrefs.getInt("cpu_cores", if (is64BitHost) 4 else 2)
                    mutableIntStateOf(
                        if (saved in supportedCpuCounts) saved else supportedCpuCounts.last()
                    )
                }
                var selectedRamMb by remember {
                    val fallbackRam = supportedRamOptions.firstOrNull() ?: GuestVmEngine.MIN_ANDROID_ARM64_RAM_MB
                    val saved = uiPrefs.getInt("ram_mb", androidHostCompat.recommendedRamMb.takeIf { it in supportedRamOptions } ?: fallbackRam)
                    mutableIntStateOf(if (saved in supportedRamOptions) saved else fallbackRam)
                }
                var selectedUserdataGb by remember {
                    mutableIntStateOf(uiPrefs.getInt("userdata_gb", AndroidGuestManager.DEFAULT_USERDATA_SIZE_GB).coerceIn(2, 64))
                }
                var selectedResolution by remember {
                    val savedName = uiPrefs.getString("display_resolution", AndroidDisplayResolution.HD_720X1280.name)
                    val initialRes = AndroidDisplayResolution.entries.firstOrNull { it.name == savedName }
                        ?: AndroidDisplayResolution.HD_720X1280
                    mutableStateOf(
                        if (androidHostCompat.canLaunch && !initialRes.isSupportedOn(androidHostCompat, selectedRamMb)) {
                            AndroidDisplayResolution.HD_720X1280
                        } else {
                            initialRes
                        }
                    )
                }

                var adbStatus by remember {
                    mutableStateOf(
                        GuestAdbStatus(
                            connected = false,
                            bootCompleted = false,
                            abiList = emptyList(),
                            installedPackages = emptyList(),
                            detail = "ADB offline until Android guest finishes booting."
                        )
                    )
                }
                var isInstallingApk by remember { mutableStateOf(false) }
                var isQueryingAdb by remember { mutableStateOf(false) }
                var launchingPackageName by remember { mutableStateOf<String?>(null) }
                var copyLogStatus by remember { mutableStateOf("") }

                val kernelPath = File(filesDir, "vmlinuz-arm64").absolutePath
                val initrdPath = File(filesDir, "initrd-arm64").absolutePath
                val biosPath = File(filesDir, "edk2-aarch64-code.fd").absolutePath

                fun appendLog(line: String, isError: Boolean = false) {
                    runOnUiThread {
                        logs.add(0, if (isError) "[ERR] $line" else line)
                        if (logs.size > 300) logs.removeAt(logs.lastIndex)
                    }
                }

                fun setFeedback(message: String, level: UiFeedbackLevel) {
                    runOnUiThread {
                        feedbackBanner = UiFeedbackBanner(message, level)
                    }
                }

                fun syncLifecycleFromReadiness(report: AndroidReadinessReport) {
                    if (isProcessAlive) return
                    lifecycleState = when (report.state) {
                        AndroidReadinessState.READY_TO_BOOT -> VmLifecycleState.STOPPED
                        AndroidReadinessState.INCOMPATIBLE_FILES -> {
                            lifecycleDetail = report.incompatibleReasons.firstOrNull() ?: report.summary
                            VmLifecycleState.ERROR
                        }
                        AndroidReadinessState.VERIFYING_FILES -> VmLifecycleState.VERIFYING_FILES
                        AndroidReadinessState.MISSING_FILES,
                        AndroidReadinessState.USERDATA_REQUIRED -> VmLifecycleState.MISSING_FILES
                    }
                }

                // Keep SurfaceView geometry synchronized with configured resolution before launch
                LaunchedEffect(selectedResolution) {
                    displayBridge.setPreferredResolution(selectedResolution.width, selectedResolution.height)
                }

                // Keep resolution supported if selected RAM drops below FHD threshold
                LaunchedEffect(selectedRamMb, androidHostCompat) {
                    if (androidHostCompat.canLaunch && !selectedResolution.isSupportedOn(androidHostCompat, selectedRamMb)) {
                        val fallback = AndroidDisplayResolution.entries.firstOrNull {
                            it.isSupportedOn(androidHostCompat, selectedRamMb)
                        } ?: AndroidDisplayResolution.HD_720X1280
                        selectedResolution = fallback
                        uiPrefs.edit().putString("display_resolution", fallback.name).apply()
                    }
                }

                // Genuine ADB boot_completed background check so Controls unlock accurately once Android is booted
                LaunchedEffect(selectedOs, isProcessAlive, bootStage) {
                    if (selectedOs == GuestOsType.ANDROID && isProcessAlive && !isGuestRunning) {
                        while (isProcessAlive && !isGuestRunning) {
                            delay(4000L)
                            if (!isProcessAlive || isGuestRunning) break
                            if (bootStage.ordinal >= AndroidBootStage.QMP_CONNECTED.ordinal) {
                                workerExecutor.execute {
                                    val probed = guestAdbClient.probeGuestStatus()
                                    runOnUiThread {
                                        adbStatus = probed
                                        if (probed.bootCompleted && isProcessAlive) {
                                            isGuestRunning = true
                                            bootStage = AndroidBootStage.SYSTEM_READY
                                            lifecycleState = VmLifecycleState.RUNNING
                                            lifecycleDetail = "Android boot completed (ADB verified)"
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                val listener = remember {
                    object : VmEventListener {
                        override fun onOutput(line: String, isError: Boolean) {
                            appendLog(line, isError)
                        }

                        override fun onStateChanged(running: Boolean, pid: Int, exitCode: Int?) {
                            runOnUiThread {
                                isProcessAlive = running
                                isVmTransitioning = false
                                if (!running) {
                                    isGuestRunning = false
                                    displayBridge.stop()
                                    adbStatus = GuestAdbStatus(
                                        connected = false,
                                        bootCompleted = false,
                                        abiList = emptyList(),
                                        installedPackages = emptyList(),
                                        detail = "ADB offline (Virtual phone powered off)."
                                    )
                                }
                                activePid = pid
                                if (!running && exitCode != null) {
                                    logs.add(0, "[QEMU] State -> STOPPED (exitCode=$exitCode)")
                                    if (logs.size > 300) logs.removeAt(logs.lastIndex)
                                    if (exitCode != 0 && selectedOs == GuestOsType.ANDROID) {
                                        feedbackBanner = UiFeedbackBanner(
                                            "Virtual phone stopped with error code $exitCode. Check Diagnostics for details.",
                                            UiFeedbackLevel.ERROR
                                        )
                                    }
                                }
                            }
                        }

                        override fun onGuestConfirmed(pid: Int, qmpSummary: String?) {
                            runOnUiThread {
                                if (selectedOs == GuestOsType.UBUNTU && isProcessAlive && activePid == pid) {
                                    isGuestRunning = true
                                    isVmTransitioning = false
                                }
                            }
                        }

                        override fun onBootStageChanged(stage: AndroidBootStage, detail: String) {
                            runOnUiThread {
                                bootStage = stage
                                if (stage == AndroidBootStage.SYSTEM_READY) {
                                    isGuestRunning = true
                                    isVmTransitioning = false
                                    feedbackBanner = UiFeedbackBanner(
                                        "Android ARM64 Virtual Phone is running.",
                                        UiFeedbackLevel.SUCCESS
                                    )
                                } else if (stage == AndroidBootStage.BOOT_FAILED) {
                                    isGuestRunning = false
                                    isVmTransitioning = false
                                    feedbackBanner = UiFeedbackBanner("Boot failed: $detail", UiFeedbackLevel.ERROR)
                                } else if (stage == AndroidBootStage.OFFLINE) {
                                    isGuestRunning = false
                                    isVmTransitioning = false
                                }
                                appendLog("[STAGE: ${stage.name}] $detail", isError = (stage == AndroidBootStage.BOOT_FAILED))
                            }
                            if (stage == AndroidBootStage.SYSTEM_READY) {
                                workerExecutor.execute {
                                    val probedAdb = guestAdbClient.probeGuestStatus()
                                    runOnUiThread { adbStatus = probedAdb }
                                    appendLog("[ADB] ${probedAdb.detail}", isError = !probedAdb.connected)
                                }
                            }
                        }

                        override fun onLifecycleStateChanged(state: VmLifecycleState, detail: String) {
                            runOnUiThread {
                                lifecycleState = state
                                lifecycleDetail = detail
                                isGuestRunning = (state == VmLifecycleState.RUNNING)
                                if (state == VmLifecycleState.ERROR) {
                                    isVmTransitioning = false
                                    feedbackBanner = UiFeedbackBanner(detail, UiFeedbackLevel.ERROR)
                                }
                            }
                        }
                    }
                }

                val guestApkPickerLauncher = rememberLauncherForActivityResult(
                    contract = ActivityResultContracts.OpenDocument()
                ) { uri: Uri? ->
                    if (uri == null) return@rememberLauncherForActivityResult
                    if (!isProcessAlive || !isGuestRunning) {
                        val msg = "Start Android Virtual Phone and wait for boot completion before installing APKs."
                        appendLog("[ADB ERR] $msg", isError = true)
                        setFeedback(msg, UiFeedbackLevel.ERROR)
                        return@rememberLauncherForActivityResult
                    }
                    isInstallingApk = true
                    setFeedback("Inspecting & installing APK via ADB...", UiFeedbackLevel.INFO)
                    appendLog("[ADB] Inspecting & installing selected APK inside Android guest VM...")
                    workerExecutor.execute {
                        try {
                            val outcome = guestAdbClient.installApkFromUri(uri) { statusLine ->
                                appendLog("[ADB] $statusLine")
                            }
                            val refreshed = if (outcome.success) guestAdbClient.probeGuestStatus() else null
                            runOnUiThread {
                                isInstallingApk = false
                                if (refreshed != null) adbStatus = refreshed
                                appendLog(
                                    if (outcome.success) "[ADB OK] ${outcome.message}" else "[ADB ERR] ${outcome.message}",
                                    isError = !outcome.success
                                )
                                setFeedback(
                                    outcome.message,
                                    if (outcome.success) UiFeedbackLevel.SUCCESS else UiFeedbackLevel.ERROR
                                )
                            }
                        } catch (t: Throwable) {
                            runOnUiThread {
                                isInstallingApk = false
                                val err = "APK install failed: ${t.message}"
                                appendLog("[ADB ERR] $err", isError = true)
                                setFeedback(err, UiFeedbackLevel.ERROR)
                            }
                        }
                    }
                }

                val androidImportPickerLauncher = rememberLauncherForActivityResult(
                    contract = ActivityResultContracts.OpenDocument()
                ) { uri: Uri? ->
                    if (uri == null) return@rememberLauncherForActivityResult
                    val target = pendingImportType ?: return@rememberLauncherForActivityResult
                    importCancelled.set(false)
                    isImporting = true
                    isVerifyingAndroidFiles = true
                    lifecycleState = VmLifecycleState.VERIFYING_FILES
                    importFileName = target.displayName
                    importCopiedBytes = 0L
                    importTotalBytes = -1L
                    setFeedback("Importing & verifying ${target.displayName}...", UiFeedbackLevel.INFO)
                    appendLog("[IMPORT] Importing & validating ${target.displayName} from SAF URI: $uri")
                    workerExecutor.execute {
                        val res = androidGuestManager.importComponentFromUri(
                            uri,
                            target,
                            object : DiskImportListener {
                                override fun onProgress(fileName: String, bytesCopied: Long, totalBytes: Long) {
                                    runOnUiThread {
                                        importCopiedBytes = bytesCopied
                                        importTotalBytes = totalBytes
                                    }
                                }
                            },
                            importCancelled
                        )
                        val report = androidGuestManager.evaluateReadiness()
                        runOnUiThread {
                            isImporting = false
                            isVerifyingAndroidFiles = false
                            androidReadiness = report
                            syncLifecycleFromReadiness(report)
                            if (res.isSuccess) {
                                val okMsg = "Imported ${target.displayName} (${DiskImageManager.formatBytes(res.getOrThrow().length())})."
                                appendLog("[ANDROID] $okMsg -> ${res.getOrThrow().name}")
                                setFeedback(okMsg, UiFeedbackLevel.SUCCESS)
                            } else {
                                val errMsg = "Rejected ${target.displayName}: ${res.exceptionOrNull()?.message}"
                                appendLog("[ANDROID ERR] $errMsg", isError = true)
                                setFeedback(errMsg, UiFeedbackLevel.ERROR)
                            }
                        }
                    }
                }

                val androidBundlePickerLauncher = rememberLauncherForActivityResult(
                    contract = ActivityResultContracts.OpenMultipleDocuments()
                ) { uris: List<Uri> ->
                    if (uris.isEmpty()) return@rememberLauncherForActivityResult
                    importCancelled.set(false)
                    isImporting = true
                    isVerifyingAndroidFiles = true
                    lifecycleState = VmLifecycleState.VERIFYING_FILES
                    importFileName = "Android Guest Bundle (${uris.size} file${if (uris.size == 1) "" else "s"})"
                    importCopiedBytes = 0L
                    importTotalBytes = -1L
                    setFeedback("Verifying complete Android Guest Bundle...", UiFeedbackLevel.INFO)
                    appendLog("[BUNDLE] Verifying ${uris.size} selected Android bundle file(s)...")
                    workerExecutor.execute {
                        val bundleResult = androidGuestManager.importBundleFromUris(
                            uris,
                            object : DiskImportListener {
                                override fun onProgress(fileName: String, bytesCopied: Long, totalBytes: Long) {
                                    runOnUiThread {
                                        importFileName = fileName
                                        importCopiedBytes = bytesCopied
                                        importTotalBytes = totalBytes
                                    }
                                }
                            },
                            importCancelled
                        )
                        val report = androidGuestManager.evaluateReadiness()
                        runOnUiThread {
                            isImporting = false
                            isVerifyingAndroidFiles = false
                            androidReadiness = report
                            syncLifecycleFromReadiness(report)
                            bundleResult.imported.forEach { (type, summaryText) ->
                                appendLog("[BUNDLE OK] ${type.fileName}: $summaryText")
                            }
                            bundleResult.rejected.forEach { (file, reason) ->
                                appendLog("[BUNDLE REJECTED] $file: $reason", isError = true)
                            }
                            if (bundleResult.rejected.isEmpty() && bundleResult.imported.isNotEmpty()) {
                                setFeedback(
                                    "Bundle imported (${bundleResult.imported.size} verified component(s)).",
                                    UiFeedbackLevel.SUCCESS
                                )
                            } else if (bundleResult.rejected.isNotEmpty()) {
                                setFeedback(
                                    bundleResult.rejected.first().second,
                                    UiFeedbackLevel.ERROR
                                )
                            }
                        }
                    }
                }

                // Real startup verification of QEMU binary execution, disk state, and Android bundle state
                LaunchedEffect(Unit) {
                    displayBridge.statsListener = object : DisplayStatsListener {
                        override fun onStatsUpdated(stats: DisplayStats) {
                            displayStats = stats
                        }
                    }
                    workerExecutor.execute {
                        val probed = vmEngine.probeQemuBinary()
                        val resolvedDisk = diskManager.resolveActiveDisk()
                        val pending = downloadManager.getPendingDownloadState()
                        val aReadiness = androidGuestManager.evaluateReadiness()
                        val aHostCompat = vmEngine.evaluateAndroidHostCompatibility(
                            requiredMinRamMb = GuestVmEngine.MIN_ANDROID_ARM64_RAM_MB,
                            storageDir = androidGuestManager.getPaths().baseDir
                        )
                        runOnUiThread {
                            binaryStatus = probed
                            diskStatus = resolvedDisk
                            pendingDownload = pending
                            androidReadiness = aReadiness
                            androidHostCompat = aHostCompat
                            syncLifecycleFromReadiness(aReadiness)
                        }
                        when (probed) {
                            is QemuBinaryStatus.Ready ->
                                appendLog("[HOST] Verified QEMU execution: ${probed.versionBanner}")
                            is QemuBinaryStatus.Failed ->
                                appendLog("QEMU binary verification failed ($runtimeAbi): ${probed.reason}", isError = true)
                            QemuBinaryStatus.Checking -> Unit
                        }
                        when (resolvedDisk) {
                            is DiskStatus.Ready ->
                                appendLog(
                                    "[DISK] Verified ${resolvedDisk.displayName} " +
                                        "(${DiskImageManager.formatBytes(resolvedDisk.fileSizeBytes)}, " +
                                        "QCOW2 v${resolvedDisk.qcow2Version}) at ${resolvedDisk.path}"
                                )
                            is DiskStatus.Invalid ->
                                appendLog("Ubuntu disk invalid (${resolvedDisk.displayName}): ${resolvedDisk.reason}", isError = true)
                            DiskStatus.Missing -> Unit
                        }
                        if (pending != null) {
                            val totalDesc = if (pending.totalBytes > 0L) DiskImageManager.formatBytes(pending.totalBytes) else "unknown"
                            appendLog(
                                "[DOWNLOAD] Saved partial Ubuntu image: ${DiskImageManager.formatBytes(pending.bytesDownloaded)} / $totalDesc."
                            )
                        }
                    }
                }

                val importPickerLauncher = rememberLauncherForActivityResult(
                    contract = ActivityResultContracts.OpenDocument()
                ) { uri: Uri? ->
                    if (uri == null) {
                        appendLog("[DISK] Ubuntu disk selection cancelled.")
                        return@rememberLauncherForActivityResult
                    }
                    if (isProcessAlive || isImporting || isDownloading) {
                        setFeedback("Cannot import Ubuntu disk while VM or transfer is active.", UiFeedbackLevel.ERROR)
                        return@rememberLauncherForActivityResult
                    }

                    importCancelled.set(false)
                    isImporting = true
                    importFileName = uri.lastPathSegment?.substringAfterLast('/') ?: "ubuntu.qcow2"
                    importCopiedBytes = 0L
                    importTotalBytes = -1L
                    setFeedback("Importing Ubuntu QCOW2 image...", UiFeedbackLevel.INFO)
                    appendLog("[DISK] Copying Ubuntu image via Storage Access Framework...")

                    workerExecutor.execute {
                        val result = diskManager.importFromUri(
                            uri = uri,
                            listener = object : DiskImportListener {
                                override fun onProgress(fileName: String, bytesCopied: Long, totalBytes: Long) {
                                    runOnUiThread {
                                        importFileName = fileName
                                        importCopiedBytes = bytesCopied
                                        importTotalBytes = totalBytes
                                    }
                                }
                            },
                            cancelled = importCancelled
                        )

                        runOnUiThread {
                            isImporting = false
                            result.onSuccess { ready ->
                                diskStatus = ready
                                val msg = "Ubuntu disk ready (${DiskImageManager.formatBytes(ready.fileSizeBytes)}, QCOW2 v${ready.qcow2Version})."
                                appendLog("[DISK] $msg -> ${ready.path}")
                                setFeedback(msg, UiFeedbackLevel.SUCCESS)
                            }.onFailure { err ->
                                diskStatus = diskManager.resolveActiveDisk()
                                val msg = "Ubuntu disk import failed: ${err.message ?: "Unknown error"}"
                                appendLog(msg, isError = true)
                                setFeedback(msg, UiFeedbackLevel.ERROR)
                            }
                        }
                    }
                }

                fun startUbuntuDownload() {
                    if (isProcessAlive || isImporting || isDownloading) return
                    downloadPauseRequested.set(false)
                    downloadCancelRequested.set(false)
                    isDownloading = true
                    downloadProgress = DownloadProgress(
                        phase = DownloadPhase.FETCHING_METADATA,
                        bytesDownloaded = pendingDownload?.bytesDownloaded ?: 0L,
                        totalBytes = pendingDownload?.totalBytes ?: -1L,
                        speedBytesPerSec = 0L,
                        etaSeconds = -1L
                    )
                    setFeedback("Downloading Ubuntu Server 24.04 ARM64 image...", UiFeedbackLevel.INFO)
                    appendLog("[DOWNLOAD] Requesting official Ubuntu 24.04 ARM64 image from ${UbuntuDownloadManager.CANONICAL_BASE_URL}")

                    workerExecutor.execute {
                        val outcome = downloadManager.downloadAndVerify(
                            listener = object : UbuntuDownloadListener {
                                override fun onProgress(progress: DownloadProgress) {
                                    runOnUiThread { downloadProgress = progress }
                                }
                            },
                            pauseRequested = downloadPauseRequested,
                            cancelRequested = downloadCancelRequested
                        )

                        runOnUiThread {
                            isDownloading = false
                            when (outcome) {
                                is UbuntuDownloadOutcome.Completed -> {
                                    pendingDownload = null
                                    diskStatus = outcome.diskStatus
                                    val ok = "Verified Ubuntu 24.04 QCOW2 (${DiskImageManager.formatBytes(outcome.diskStatus.fileSizeBytes)})."
                                    appendLog("[DOWNLOAD] $ok sha256=${outcome.verifiedSha256.take(16)}...")
                                    setFeedback(ok, UiFeedbackLevel.SUCCESS)
                                }
                                is UbuntuDownloadOutcome.Paused -> {
                                    pendingDownload = downloadManager.getPendingDownloadState()
                                    val totalText = if (outcome.totalBytes > 0L) DiskImageManager.formatBytes(outcome.totalBytes) else "unknown"
                                    val msg = "Ubuntu download paused at ${DiskImageManager.formatBytes(outcome.bytesDownloaded)} / $totalText."
                                    appendLog("[DOWNLOAD] $msg")
                                    setFeedback(msg, UiFeedbackLevel.INFO)
                                }
                                UbuntuDownloadOutcome.Cancelled -> {
                                    pendingDownload = null
                                    diskStatus = diskManager.resolveActiveDisk()
                                    appendLog("[DOWNLOAD] Cancelled and partial file removed.")
                                    setFeedback("Ubuntu download cancelled.", UiFeedbackLevel.INFO)
                                }
                                is UbuntuDownloadOutcome.Failed -> {
                                    pendingDownload = downloadManager.getPendingDownloadState()
                                    diskStatus = diskManager.resolveActiveDisk()
                                    val msg = "Ubuntu download failed: ${outcome.reason}"
                                    appendLog(msg, isError = true)
                                    setFeedback(msg, UiFeedbackLevel.ERROR)
                                }
                            }
                        }
                    }
                }

                fun buildAndroidVmConfig(): VmLaunchConfig {
                    val paths = androidGuestManager.getPaths()
                    val report = androidReadiness
                    val effectiveProfile = report?.bootProfile ?: AndroidBootProfile.DIRECT_KERNEL
                    val launchRamMb = if (is64BitHost) {
                        selectedRamMb.coerceAtLeast(GuestVmEngine.MIN_ANDROID_ARM64_RAM_MB)
                    } else {
                        GuestVmEngine.MAX_ARM32_HOST_RAM_MB
                    }
                    return VmLaunchConfig(
                        name = "DroidForge-Android-ARM64",
                        osType = GuestOsType.ANDROID,
                        cpuCores = selectedCores,
                        ramMb = launchRamMb,
                        androidConfig = AndroidGuestLaunchConfig(
                            bootProfile = effectiveProfile,
                            biosPath = biosPath,
                            efiVarsPath = if (paths.efiVarsFile.exists()) paths.efiVarsFile.absolutePath else null,
                            uefiSystemDiskPath = if (paths.uefiSystemDiskFile.exists()) paths.uefiSystemDiskFile.absolutePath else null,
                            kernelPath = if (paths.kernelFile.exists()) paths.kernelFile.absolutePath else "",
                            initrdPath = if (paths.initrdFile.exists()) paths.initrdFile.absolutePath else null,
                            systemDiskPath = if (paths.systemDiskFile.exists()) paths.systemDiskFile.absolutePath else "",
                            systemDiskFormat = if (paths.systemDiskFile.name.endsWith(".qcow2")) "qcow2" else "raw",
                            vendorDiskPath = if (paths.vendorDiskFile.exists()) paths.vendorDiskFile.absolutePath else null,
                            vendorDiskFormat = if (paths.vendorDiskFile.name.endsWith(".qcow2")) "qcow2" else "raw",
                            dtbPath = if (paths.dtbFile.exists()) paths.dtbFile.absolutePath else null,
                            userdataDiskPath = if (paths.userdataDiskFile.exists()) paths.userdataDiskFile.absolutePath else null,
                            kernelAppend = AndroidGuestManager.RECOMMENDED_KERNEL_APPEND,
                            displayWidth = selectedResolution.width,
                            displayHeight = selectedResolution.height,
                            enableVirtioGpu = true,
                            enableVirtioInput = true
                        )
                    )
                }

                val isBusyStorage = isImporting || isDownloading || isInitializingUserdata || isVerifyingAndroidFiles
                val deviceStatus = GuestVmEngine.resolveVirtualDeviceStatus(
                    isProcessAlive = isProcessAlive,
                    isGuestRunning = isGuestRunning,
                    lifecycleState = lifecycleState,
                    bootStage = bootStage,
                    hostCompatible = androidHostCompat.canLaunch,
                    readiness = androidReadiness
                )
                val controlsEnabled = GuestVmEngine.areAndroidGuestControlsEnabled(
                    isProcessAlive = isProcessAlive,
                    isGuestRunning = isGuestRunning,
                    lifecycleState = lifecycleState,
                    bootStage = bootStage,
                    adbBootCompleted = adbStatus.bootCompleted
                )

                val binaryShortLabel = when (val b = binaryStatus) {
                    QemuBinaryStatus.Checking -> "QEMU Checking"
                    is QemuBinaryStatus.Ready -> "QEMU 9.1 Ready"
                    is QemuBinaryStatus.Failed -> "QEMU Unavailable"
                }
                val binaryHealthy = binaryStatus is QemuBinaryStatus.Ready

                Scaffold(
                    containerColor = MaterialTheme.colorScheme.background
                ) { innerPadding ->
                    Column(
                        modifier = Modifier
                            .padding(innerPadding)
                            .fillMaxSize()
                            .padding(horizontal = 14.dp, vertical = 10.dp)
                    ) {
                        // Top App Bar: Brand Identity + Compact QEMU Pill
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = "DroidForge Pro",
                                    style = MaterialTheme.typography.titleLarge,
                                    fontWeight = FontWeight.Bold
                                )
                                Text(
                                    text = if (selectedOs == GuestOsType.ANDROID) {
                                        "ARM64 Virtual Smartphone"
                                    } else {
                                        "Ubuntu Server 24.04 ARM64"
                                    },
                                    style = MaterialTheme.typography.labelMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            Surface(
                                shape = RoundedCornerShape(20.dp),
                                color = if (binaryHealthy) Color(0xFF143D26) else MaterialTheme.colorScheme.surfaceVariant,
                                border = BorderStroke(1.dp, if (binaryHealthy) Color(0xFF22C55E).copy(alpha = 0.5f) else MaterialTheme.colorScheme.outline)
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(8.dp)
                                            .clip(CircleShape)
                                            .background(
                                                when (binaryStatus) {
                                                    is QemuBinaryStatus.Ready -> Color(0xFF22C55E)
                                                    is QemuBinaryStatus.Failed -> Color(0xFFEF4444)
                                                    QemuBinaryStatus.Checking -> Color(0xFFF59E0B)
                                                }
                                            )
                                    )
                                    Text(
                                        text = binaryShortLabel,
                                        style = MaterialTheme.typography.labelSmall,
                                        fontWeight = FontWeight.Medium
                                    )
                                }
                            }
                        }

                        Spacer(modifier = Modifier.height(10.dp))

                        // OS Switcher: Primary = Virtual Phone (Android ARM64), Secondary = Ubuntu Server 24.04
                        Surface(
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(12.dp),
                            color = MaterialTheme.colorScheme.surface,
                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                        ) {
                            Row(
                                modifier = Modifier.padding(4.dp),
                                horizontalArrangement = Arrangement.spacedBy(4.dp)
                            ) {
                                val switchAllowed = !isProcessAlive && !isVmTransitioning && !isBusyStorage
                                val isAndroidSelected = selectedOs == GuestOsType.ANDROID
                                Surface(
                                    modifier = Modifier
                                        .weight(1f)
                                        .clip(RoundedCornerShape(8.dp))
                                        .clickable(enabled = switchAllowed && !isAndroidSelected) {
                                            selectedOs = GuestOsType.ANDROID
                                            workerExecutor.execute {
                                                val r = androidGuestManager.evaluateReadiness()
                                                val hc = vmEngine.evaluateAndroidHostCompatibility(
                                                    requiredMinRamMb = GuestVmEngine.MIN_ANDROID_ARM64_RAM_MB,
                                                    storageDir = androidGuestManager.getPaths().baseDir
                                                )
                                                runOnUiThread {
                                                    androidReadiness = r
                                                    androidHostCompat = hc
                                                    syncLifecycleFromReadiness(r)
                                                }
                                            }
                                        },
                                    color = if (isAndroidSelected) MaterialTheme.colorScheme.primary else Color.Transparent,
                                    shape = RoundedCornerShape(8.dp)
                                ) {
                                    Box(
                                        modifier = Modifier.padding(vertical = 8.dp, horizontal = 6.dp),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Text(
                                            text = "Android ARM64",
                                            style = MaterialTheme.typography.labelLarge,
                                            fontWeight = if (isAndroidSelected) FontWeight.SemiBold else FontWeight.Normal,
                                            color = if (isAndroidSelected) Color.White else MaterialTheme.colorScheme.onSurfaceVariant,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                }
                                Surface(
                                    modifier = Modifier
                                        .weight(1f)
                                        .clip(RoundedCornerShape(8.dp))
                                        .clickable(enabled = switchAllowed && isAndroidSelected) {
                                            selectedOs = GuestOsType.UBUNTU
                                        },
                                    color = if (!isAndroidSelected) MaterialTheme.colorScheme.primary else Color.Transparent,
                                    shape = RoundedCornerShape(8.dp)
                                ) {
                                    Box(
                                        modifier = Modifier.padding(vertical = 8.dp, horizontal = 6.dp),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Text(
                                            text = "Ubuntu 24.04",
                                            style = MaterialTheme.typography.labelLarge,
                                            fontWeight = if (!isAndroidSelected) FontWeight.SemiBold else FontWeight.Normal,
                                            color = if (!isAndroidSelected) Color.White else MaterialTheme.colorScheme.onSurfaceVariant,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                }
                            }
                        }

                        // Action Feedback Banner (concise single-bar outcome / errors)
                        feedbackBanner?.let { banner ->
                            Spacer(modifier = Modifier.height(8.dp))
                            val bg = when (banner.level) {
                                UiFeedbackLevel.SUCCESS -> Color(0xFF143D26)
                                UiFeedbackLevel.ERROR -> MaterialTheme.colorScheme.errorContainer
                                UiFeedbackLevel.INFO -> MaterialTheme.colorScheme.primaryContainer
                            }
                            val border = when (banner.level) {
                                UiFeedbackLevel.SUCCESS -> Color(0xFF22C55E).copy(alpha = 0.6f)
                                UiFeedbackLevel.ERROR -> MaterialTheme.colorScheme.error.copy(alpha = 0.6f)
                                UiFeedbackLevel.INFO -> MaterialTheme.colorScheme.primary.copy(alpha = 0.6f)
                            }
                            Surface(
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(10.dp),
                                color = bg,
                                border = BorderStroke(1.dp, border)
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    Text(
                                        text = banner.message,
                                        modifier = Modifier.weight(1f),
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurface
                                    )
                                    Text(
                                        text = "Dismiss",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        modifier = Modifier.clickable { feedbackBanner = null }
                                    )
                                }
                            }
                        }

                        // Active Download / Import Transfer Progress (visible regardless of tab so user always sees real progress)
                        if (isDownloading || isImporting) {
                            Spacer(modifier = Modifier.height(8.dp))
                            Surface(
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(10.dp),
                                color = MaterialTheme.colorScheme.surface,
                                border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.4f))
                            ) {
                                Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                    if (isDownloading) {
                                        val p = downloadProgress
                                        val hasRatio = p.totalBytes > 0L && (p.phase == DownloadPhase.DOWNLOADING || p.phase == DownloadPhase.VERIFYING_SHA256)
                                        if (hasRatio) {
                                            val frac = (p.bytesDownloaded.toFloat() / p.totalBytes.toFloat()).coerceIn(0f, 1f)
                                            LinearProgressIndicator(progress = { frac }, modifier = Modifier.fillMaxWidth())
                                            val detail = if (p.phase == DownloadPhase.VERIFYING_SHA256) {
                                                "Verifying SHA-256 (${(frac * 100).toInt()}%)"
                                            } else {
                                                val spd = if (p.speedBytesPerSec > 0L) "${DiskImageManager.formatBytes(p.speedBytesPerSec)}/s" else "--"
                                                val eta = UbuntuDownloadManager.formatDuration(p.etaSeconds)
                                                "${DiskImageManager.formatBytes(p.bytesDownloaded)} / ${DiskImageManager.formatBytes(p.totalBytes)} · $spd · ETA $eta"
                                            }
                                            Text(text = detail, style = MaterialTheme.typography.bodySmall)
                                        } else {
                                            LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                                            Text(
                                                text = when (p.phase) {
                                                    DownloadPhase.FETCHING_METADATA -> "Connecting & checking remote metadata..."
                                                    DownloadPhase.DOWNLOADING -> "Downloading: ${DiskImageManager.formatBytes(p.bytesDownloaded)}"
                                                    DownloadPhase.VERIFYING_SHA256 -> "Verifying SHA-256 integrity..."
                                                    DownloadPhase.VERIFYING_QCOW2 -> "Extracting & verifying guest images..."
                                                },
                                                style = MaterialTheme.typography.bodySmall
                                            )
                                        }
                                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            OutlinedButton(
                                                onClick = { downloadPauseRequested.set(true) },
                                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp)
                                            ) { Text("Pause") }
                                            TextButton(
                                                onClick = { downloadCancelRequested.set(true) },
                                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp)
                                            ) { Text("Cancel") }
                                        }
                                    } else {
                                        if (importTotalBytes > 0L) {
                                            val frac = (importCopiedBytes.toFloat() / importTotalBytes.toFloat()).coerceIn(0f, 1f)
                                            LinearProgressIndicator(progress = { frac }, modifier = Modifier.fillMaxWidth())
                                            Text(
                                                text = "Importing $importFileName: ${DiskImageManager.formatBytes(importCopiedBytes)} / ${DiskImageManager.formatBytes(importTotalBytes)} (${(frac * 100).toInt()}%)",
                                                style = MaterialTheme.typography.bodySmall
                                            )
                                        } else {
                                            LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                                            Text(
                                                text = "Verifying $importFileName (${DiskImageManager.formatBytes(importCopiedBytes)})...",
                                                style = MaterialTheme.typography.bodySmall
                                            )
                                        }
                                        TextButton(
                                            onClick = { importCancelled.set(true) },
                                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 2.dp)
                                        ) { Text("Cancel Import") }
                                    }
                                }
                            }
                        }

                        Spacer(modifier = Modifier.height(10.dp))

                        if (selectedOs == GuestOsType.ANDROID) {
                            // Clean 4-Tab Section Switcher keeping Home clutter-free
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                AndroidStudioTab.entries.forEach { tab ->
                                    val selected = activeTab == tab
                                    Surface(
                                        modifier = Modifier
                                            .weight(1f)
                                            .clip(RoundedCornerShape(10.dp))
                                            .clickable { activeTab = tab },
                                        shape = RoundedCornerShape(10.dp),
                                        color = if (selected) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surface,
                                        border = BorderStroke(
                                            1.dp,
                                            if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline
                                        )
                                    ) {
                                        Box(
                                            modifier = Modifier.padding(vertical = 8.dp, horizontal = 4.dp),
                                            contentAlignment = Alignment.Center
                                        ) {
                                            Text(
                                                text = tab.label,
                                                style = MaterialTheme.typography.labelMedium,
                                                fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                                color = if (selected) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurfaceVariant,
                                                maxLines = 1
                                            )
                                        }
                                    }
                                }
                            }

                            Spacer(modifier = Modifier.height(10.dp))

                            when (activeTab) {
                                AndroidStudioTab.HOME -> {
                                    Column(
                                        modifier = Modifier
                                            .weight(1f)
                                            .fillMaxWidth()
                                            .verticalScroll(rememberScrollState()),
                                        verticalArrangement = Arrangement.spacedBy(12.dp)
                                    ) {
                                        // 1. Virtual Phone Card
                                        val statusBadgeBg = when (deviceStatus) {
                                            VirtualDeviceStatus.RUNNING -> Color(0xFF143D26)
                                            VirtualDeviceStatus.STARTING -> Color(0xFF3F2B07)
                                            VirtualDeviceStatus.ERROR -> MaterialTheme.colorScheme.errorContainer
                                            VirtualDeviceStatus.STOPPED -> MaterialTheme.colorScheme.primaryContainer
                                            VirtualDeviceStatus.NOT_CREATED,
                                            VirtualDeviceStatus.NOT_READY -> MaterialTheme.colorScheme.surfaceVariant
                                        }
                                        val statusBadgeFg = when (deviceStatus) {
                                            VirtualDeviceStatus.RUNNING -> Color(0xFF4ADE80)
                                            VirtualDeviceStatus.STARTING -> Color(0xFFFBBF24)
                                            VirtualDeviceStatus.ERROR -> Color(0xFFF87171)
                                            VirtualDeviceStatus.STOPPED -> Color(0xFF93C5FD)
                                            VirtualDeviceStatus.NOT_CREATED,
                                            VirtualDeviceStatus.NOT_READY -> MaterialTheme.colorScheme.onSurfaceVariant
                                        }

                                        Card(
                                            modifier = Modifier.fillMaxWidth(),
                                            shape = RoundedCornerShape(16.dp),
                                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                                        ) {
                                            Column(
                                                modifier = Modifier.padding(14.dp),
                                                verticalArrangement = Arrangement.spacedBy(10.dp)
                                            ) {
                                                Row(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    horizontalArrangement = Arrangement.SpaceBetween,
                                                    verticalAlignment = Alignment.CenterVertically
                                                ) {
                                                    Column(modifier = Modifier.weight(1f)) {
                                                        Text(
                                                            text = "Android ARM64 Phone",
                                                            style = MaterialTheme.typography.titleMedium,
                                                            fontWeight = FontWeight.SemiBold
                                                        )
                                                        Text(
                                                            text = when (androidReadiness?.bootProfile) {
                                                                AndroidBootProfile.UEFI_DISK -> "LineageOS 24.0 ARM64 (UEFI GPT)"
                                                                AndroidBootProfile.DIRECT_KERNEL -> "Direct Kernel ARM64"
                                                                else -> "No Android guest image installed"
                                                            },
                                                            style = MaterialTheme.typography.bodySmall,
                                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                                        )
                                                    }
                                                    Surface(
                                                        shape = RoundedCornerShape(16.dp),
                                                        color = statusBadgeBg
                                                    ) {
                                                        Text(
                                                            text = deviceStatus.label,
                                                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                                            style = MaterialTheme.typography.labelMedium,
                                                            fontWeight = FontWeight.Bold,
                                                            color = statusBadgeFg
                                                        )
                                                    }
                                                }

                                                // Concise CPU / RAM / Storage / Display summary tiles
                                                val displayRamSummary = if (is64BitHost) {
                                                    "${selectedRamMb} MB"
                                                } else {
                                                    "Max ${GuestVmEngine.MAX_ARM32_HOST_RAM_MB} MB"
                                                }
                                                Row(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                                ) {
                                                    SpecMetricTile("CPU", "$selectedCores vCPU", Modifier.weight(1f))
                                                    SpecMetricTile("RAM", displayRamSummary, Modifier.weight(1f))
                                                    SpecMetricTile("Storage", "$selectedUserdataGb GB", Modifier.weight(1f))
                                                    SpecMetricTile("Screen", "${selectedResolution.width}×${selectedResolution.height}", Modifier.weight(1f))
                                                }

                                                // Concise Android System Files status row
                                                val filesShortStatus = when {
                                                    isDownloading -> "Downloading Android guest files..."
                                                    isVerifyingAndroidFiles || isImporting -> "Verifying Android system files..."
                                                    isInitializingUserdata -> "Initializing persistent storage..."
                                                    androidReadiness?.state == AndroidReadinessState.READY_TO_BOOT ->
                                                        "System files ready (${androidReadiness?.importedFiles?.size ?: 0} verified)"
                                                    androidReadiness?.state == AndroidReadinessState.USERDATA_REQUIRED ->
                                                        "OS ready — initialize Userdata in Setup"
                                                    androidReadiness?.state == AndroidReadinessState.INCOMPATIBLE_FILES ->
                                                        androidReadiness?.incompatibleReasons?.firstOrNull() ?: "Incompatible guest files"
                                                    else -> "Android system files not installed"
                                                }
                                                Text(
                                                    text = "System Files: $filesShortStatus",
                                                    style = MaterialTheme.typography.bodySmall,
                                                    color = if (androidReadiness?.state == AndroidReadinessState.INCOMPATIBLE_FILES) {
                                                        MaterialTheme.colorScheme.error
                                                    } else if (androidReadiness?.isBootable == true) {
                                                        Color(0xFF4ADE80)
                                                    } else {
                                                        MaterialTheme.colorScheme.onSurfaceVariant
                                                    }
                                                )

                                                // Clear Host Compatibility Gate notice when blocked (e.g. armeabi-v7a 32-bit host)
                                                if (!androidHostCompat.canLaunch) {
                                                    Surface(
                                                        modifier = Modifier.fillMaxWidth(),
                                                        shape = RoundedCornerShape(10.dp),
                                                        color = MaterialTheme.colorScheme.errorContainer.copy(alpha = 0.7f),
                                                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.error.copy(alpha = 0.5f))
                                                    ) {
                                                        Text(
                                                            text = "Device Compatibility Gate: ${androidHostCompat.reason}",
                                                            modifier = Modifier.padding(10.dp),
                                                            style = MaterialTheme.typography.bodySmall,
                                                            color = MaterialTheme.colorScheme.onErrorContainer
                                                        )
                                                    }
                                                }

                                                // Primary Start / Stop / Restart Action Buttons
                                                Row(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                                ) {
                                                    val canStart = androidHostCompat.canLaunch &&
                                                        !isProcessAlive &&
                                                        !isVmTransitioning &&
                                                        !isBusyStorage &&
                                                        (androidReadiness?.isBootable == true)
                                                    Button(
                                                        modifier = Modifier.weight(1.3f),
                                                        enabled = canStart,
                                                        onClick = {
                                                            isVmTransitioning = true
                                                            val vmCfg = buildAndroidVmConfig()
                                                            setFeedback("Starting Android ARM64 Virtual Phone...", UiFeedbackLevel.INFO)
                                                            workerExecutor.execute {
                                                                appendLog(
                                                                    "[ANDROID] Launching ${vmCfg.androidConfig?.bootProfile?.displayName} " +
                                                                        "(${vmCfg.cpuCores} vCPU, ${vmCfg.ramMb}M RAM, ${selectedResolution.width}x${selectedResolution.height})"
                                                                )
                                                                val resPid = vmEngine.startVirtualMachine(vmCfg, listener)
                                                                if (resPid <= 0) {
                                                                    runOnUiThread { isVmTransitioning = false }
                                                                }
                                                            }
                                                        }
                                                    ) {
                                                        Text(
                                                            when {
                                                                !androidHostCompat.canLaunch -> "Unsupported Host"
                                                                isVmTransitioning && !isProcessAlive -> "Starting..."
                                                                else -> "Start"
                                                            },
                                                            maxLines = 1
                                                        )
                                                    }

                                                    Button(
                                                        modifier = Modifier.weight(1f),
                                                        enabled = isProcessAlive && !isVmTransitioning,
                                                        colors = ButtonDefaults.buttonColors(
                                                            containerColor = MaterialTheme.colorScheme.error,
                                                            contentColor = Color.White
                                                        ),
                                                        onClick = {
                                                            isVmTransitioning = true
                                                            setFeedback("Stopping Android Virtual Phone...", UiFeedbackLevel.INFO)
                                                            workerExecutor.execute {
                                                                vmEngine.stopVirtualMachine(listener = listener)
                                                                runOnUiThread {
                                                                    isVmTransitioning = false
                                                                    feedbackBanner = UiFeedbackBanner("Virtual phone stopped.", UiFeedbackLevel.INFO)
                                                                }
                                                            }
                                                        }
                                                    ) {
                                                        Text(if (isVmTransitioning && isProcessAlive) "Stopping..." else "Stop", maxLines = 1)
                                                    }

                                                    OutlinedButton(
                                                        modifier = Modifier.weight(1f),
                                                        enabled = androidHostCompat.canLaunch && isProcessAlive && !isVmTransitioning && !isBusyStorage,
                                                        onClick = {
                                                            isVmTransitioning = true
                                                            val vmCfg = buildAndroidVmConfig()
                                                            setFeedback("Restarting Android Virtual Phone...", UiFeedbackLevel.INFO)
                                                            workerExecutor.execute {
                                                                displayBridge.stop()
                                                                appendLog("[ANDROID] Restarting Android ARM64 VM...")
                                                                val resPid = vmEngine.restartVirtualMachine(vmCfg, listener)
                                                                if (resPid <= 0) {
                                                                    runOnUiThread { isVmTransitioning = false }
                                                                }
                                                            }
                                                        }
                                                    ) {
                                                        Text("Restart", maxLines = 1)
                                                    }
                                                }

                                                if ((deviceStatus == VirtualDeviceStatus.NOT_CREATED || deviceStatus == VirtualDeviceStatus.NOT_READY) && androidHostCompat.canLaunch) {
                                                    FilledTonalButton(
                                                        modifier = Modifier.fillMaxWidth(),
                                                        onClick = { activeTab = AndroidStudioTab.SETUP }
                                                    ) {
                                                        Text("Open System Setup to Download or Import Bundle")
                                                    }
                                                }
                                            }
                                        }

                                        // 2. Virtual Phone Display Preview (clean bezel, honest screen states)
                                        Card(
                                            modifier = Modifier.fillMaxWidth(),
                                            shape = RoundedCornerShape(16.dp),
                                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                                        ) {
                                            Column(
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .padding(14.dp),
                                                horizontalAlignment = Alignment.CenterHorizontally,
                                                verticalArrangement = Arrangement.spacedBy(8.dp)
                                            ) {
                                                Row(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    horizontalArrangement = Arrangement.SpaceBetween,
                                                    verticalAlignment = Alignment.CenterVertically
                                                ) {
                                                    Text(
                                                        text = "Virtual Phone Screen",
                                                        style = MaterialTheme.typography.titleSmall,
                                                        fontWeight = FontWeight.SemiBold
                                                    )
                                                    Text(
                                                        text = if (isProcessAlive && displayStats.connected && displayStats.framesRendered > 0L) {
                                                            "${displayStats.guestWidth}×${displayStats.guestHeight} · ${displayStats.fps} FPS"
                                                        } else {
                                                            selectedResolution.label
                                                        },
                                                        style = MaterialTheme.typography.labelSmall,
                                                        color = if (displayStats.connected && displayStats.framesRendered > 0L) {
                                                            Color(0xFF4ADE80)
                                                        } else {
                                                            MaterialTheme.colorScheme.onSurfaceVariant
                                                        }
                                                    )
                                                }

                                                // Clean phone bezel container holding SurfaceView + real overlays
                                                Box(
                                                    modifier = Modifier
                                                        .fillMaxWidth(0.76f)
                                                        .heightIn(min = 320.dp, max = 380.dp)
                                                        .clip(RoundedCornerShape(18.dp))
                                                        .background(Color(0xFF05070B))
                                                        .padding(2.dp)
                                                ) {
                                                    AndroidView(
                                                        factory = { ctx ->
                                                            SurfaceView(ctx).apply {
                                                                holder.addCallback(displayBridge)
                                                                setOnTouchListener { v, event ->
                                                                    when (event.actionMasked) {
                                                                        MotionEvent.ACTION_DOWN -> v.parent?.requestDisallowInterceptTouchEvent(true)
                                                                        MotionEvent.ACTION_UP -> {
                                                                            v.parent?.requestDisallowInterceptTouchEvent(false)
                                                                            v.performClick()
                                                                        }
                                                                        MotionEvent.ACTION_CANCEL -> v.parent?.requestDisallowInterceptTouchEvent(false)
                                                                    }
                                                                    if (isProcessAlive) {
                                                                        displayBridge.handleTouchEvent(event, v.width, v.height)
                                                                    } else {
                                                                        false
                                                                    }
                                                                }
                                                            }
                                                        },
                                                        modifier = Modifier
                                                            .fillMaxSize()
                                                            .clip(RoundedCornerShape(16.dp))
                                                    )

                                                    val hasLiveFrames = isProcessAlive && displayStats.connected && displayStats.framesRendered > 0L
                                                    if (!hasLiveFrames) {
                                                        Box(
                                                            modifier = Modifier
                                                                .fillMaxSize()
                                                                .clip(RoundedCornerShape(16.dp))
                                                                .background(Color(0xFF070B12).copy(alpha = 0.94f))
                                                                .padding(20.dp),
                                                            contentAlignment = Alignment.Center
                                                        ) {
                                                            Column(
                                                                horizontalAlignment = Alignment.CenterHorizontally,
                                                                verticalArrangement = Arrangement.spacedBy(10.dp)
                                                            ) {
                                                                when {
                                                                    isProcessAlive -> {
                                                                        CircularProgressIndicator(
                                                                            modifier = Modifier.size(32.dp),
                                                                            strokeWidth = 3.dp
                                                                        )
                                                                        Text(
                                                                            text = "Booting Android ARM64...",
                                                                            style = MaterialTheme.typography.titleSmall,
                                                                            fontWeight = FontWeight.SemiBold
                                                                        )
                                                                        Text(
                                                                            text = when (bootStage) {
                                                                                AndroidBootStage.STARTING_QEMU -> "Starting QEMU 9.1 ARM64 VM..."
                                                                                AndroidBootStage.QMP_CONNECTED -> "Initializing UEFI & VirtIO hardware..."
                                                                                AndroidBootStage.KERNEL_BOOTING -> "Booting Linux ARM64 kernel..."
                                                                                AndroidBootStage.INIT_SECOND_STAGE -> "Starting Android init & system services..."
                                                                                AndroidBootStage.GRAPHICS_ACTIVE -> "Waiting for VirtIO-GPU framebuffer..."
                                                                                AndroidBootStage.SYSTEM_READY -> "Connected; awaiting first display frame..."
                                                                                AndroidBootStage.BOOT_FAILED -> "Boot failure detected."
                                                                                AndroidBootStage.OFFLINE -> "Waiting for display..."
                                                                            },
                                                                            style = MaterialTheme.typography.bodySmall,
                                                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                                                        )
                                                                    }
                                                                    deviceStatus == VirtualDeviceStatus.ERROR -> {
                                                                        Text(
                                                                            text = "Boot / Image Error",
                                                                            style = MaterialTheme.typography.titleSmall,
                                                                            fontWeight = FontWeight.Bold,
                                                                            color = MaterialTheme.colorScheme.error
                                                                        )
                                                                        Text(
                                                                            text = lifecycleDetail.ifBlank {
                                                                                androidReadiness?.incompatibleReasons?.firstOrNull()
                                                                                    ?: "Check guest files or Diagnostics log."
                                                                            },
                                                                            style = MaterialTheme.typography.bodySmall,
                                                                            color = MaterialTheme.colorScheme.onErrorContainer
                                                                        )
                                                                    }
                                                                    deviceStatus == VirtualDeviceStatus.NOT_CREATED -> {
                                                                        Text(
                                                                            text = "Virtual Phone Not Created",
                                                                            style = MaterialTheme.typography.titleSmall,
                                                                            fontWeight = FontWeight.SemiBold
                                                                        )
                                                                        Text(
                                                                            text = if (androidHostCompat.canLaunch) {
                                                                                "Go to Setup to download or import an Android ARM64 guest bundle."
                                                                            } else {
                                                                                "Android ARM64 guest requires an arm64-v8a device with >= 2048 MB RAM."
                                                                            },
                                                                            style = MaterialTheme.typography.bodySmall,
                                                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                                                        )
                                                                    }
                                                                    deviceStatus == VirtualDeviceStatus.NOT_READY -> {
                                                                        Text(
                                                                            text = "Not Ready",
                                                                            style = MaterialTheme.typography.titleSmall,
                                                                            fontWeight = FontWeight.SemiBold,
                                                                            color = Color(0xFFFBBF24)
                                                                        )
                                                                        Text(
                                                                            text = if (!androidHostCompat.canLaunch) {
                                                                                "Blocked by device compatibility gate (${runtimeAbi})."
                                                                            } else {
                                                                                filesShortStatus
                                                                            },
                                                                            style = MaterialTheme.typography.bodySmall,
                                                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                                                        )
                                                                    }
                                                                    else -> {
                                                                        Text(
                                                                            text = "Powered Off",
                                                                            style = MaterialTheme.typography.titleSmall,
                                                                            fontWeight = FontWeight.SemiBold
                                                                        )
                                                                        Text(
                                                                            text = "Tap Start to boot Android ARM64.",
                                                                            style = MaterialTheme.typography.bodySmall,
                                                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                                                        )
                                                                    }
                                                                }
                                                            }
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }

                                AndroidStudioTab.CONTROLS -> {
                                    Column(
                                        modifier = Modifier
                                            .weight(1f)
                                            .fillMaxWidth()
                                            .verticalScroll(rememberScrollState()),
                                        verticalArrangement = Arrangement.spacedBy(12.dp)
                                    ) {
                                        // 1. Hardware Navigation & Input (strictly locked until Android guest has booted!)
                                        Card(
                                            modifier = Modifier.fillMaxWidth(),
                                            shape = RoundedCornerShape(16.dp),
                                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                                        ) {
                                            Column(
                                                modifier = Modifier.padding(14.dp),
                                                verticalArrangement = Arrangement.spacedBy(10.dp)
                                            ) {
                                                Text(
                                                    text = "Phone Hardware Controls",
                                                    style = MaterialTheme.typography.titleMedium,
                                                    fontWeight = FontWeight.SemiBold
                                                )
                                                if (!controlsEnabled) {
                                                    Surface(
                                                        modifier = Modifier.fillMaxWidth(),
                                                        shape = RoundedCornerShape(10.dp),
                                                        color = MaterialTheme.colorScheme.surfaceVariant
                                                    ) {
                                                        Text(
                                                            text = if (isProcessAlive) {
                                                                "Controls locked while Android is still booting (${bootStage.name}). They unlock automatically once Android finishes booting."
                                                            } else {
                                                                "Controls locked. Boot Android Virtual Phone first."
                                                            },
                                                            modifier = Modifier.padding(10.dp),
                                                            style = MaterialTheme.typography.bodySmall,
                                                            color = MaterialTheme.colorScheme.onSurfaceVariant
                                                        )
                                                    }
                                                }

                                                Row(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                                ) {
                                                    OutlinedButton(
                                                        enabled = controlsEnabled,
                                                        onClick = { displayBridge.pressBack() },
                                                        modifier = Modifier.weight(1f)
                                                    ) { Text("Back", maxLines = 1) }
                                                    Button(
                                                        enabled = controlsEnabled,
                                                        onClick = { displayBridge.pressHome() },
                                                        modifier = Modifier.weight(1f)
                                                    ) { Text("Home", maxLines = 1) }
                                                    OutlinedButton(
                                                        enabled = controlsEnabled,
                                                        onClick = { displayBridge.pressMenu() },
                                                        modifier = Modifier.weight(1f)
                                                    ) { Text("Recents", maxLines = 1) }
                                                }
                                                Row(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                                ) {
                                                    OutlinedButton(
                                                        enabled = controlsEnabled,
                                                        onClick = { displayBridge.pressPower() },
                                                        modifier = Modifier.weight(1f)
                                                    ) { Text("Power", maxLines = 1) }
                                                    OutlinedButton(
                                                        enabled = controlsEnabled,
                                                        onClick = { displayBridge.pressVolumeDown() },
                                                        modifier = Modifier.weight(1f)
                                                    ) { Text("Vol -", maxLines = 1) }
                                                    OutlinedButton(
                                                        enabled = controlsEnabled,
                                                        onClick = { displayBridge.pressVolumeUp() },
                                                        modifier = Modifier.weight(1f)
                                                    ) { Text("Vol +", maxLines = 1) }
                                                }
                                                Row(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                                    verticalAlignment = Alignment.CenterVertically
                                                ) {
                                                    OutlinedTextField(
                                                        value = androidTextInput,
                                                        onValueChange = { androidTextInput = it },
                                                        enabled = controlsEnabled,
                                                        modifier = Modifier.weight(1f),
                                                        label = { Text("Keyboard Input") },
                                                        singleLine = true
                                                    )
                                                    Button(
                                                        enabled = controlsEnabled && androidTextInput.isNotEmpty(),
                                                        onClick = {
                                                            val payload = androidTextInput
                                                            androidTextInput = ""
                                                            displayBridge.sendTextInput(payload)
                                                            appendLog("[INPUT] Typed ${payload.length} chars (${displayStats.inputPath})")
                                                        }
                                                    ) { Text("Send") }
                                                }
                                            }
                                        }

                                        // 2. Virtual Phone Apps (In-Guest ADB 127.0.0.1:5555)
                                        Card(
                                            modifier = Modifier.fillMaxWidth(),
                                            shape = RoundedCornerShape(16.dp),
                                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                                        ) {
                                            Column(
                                                modifier = Modifier.padding(14.dp),
                                                verticalArrangement = Arrangement.spacedBy(10.dp)
                                            ) {
                                                Text(
                                                    text = "Guest Apps & ARM64 APK Installer",
                                                    style = MaterialTheme.typography.titleMedium,
                                                    fontWeight = FontWeight.SemiBold
                                                )
                                                Text(
                                                    text = adbStatus.detail,
                                                    style = MaterialTheme.typography.bodySmall,
                                                    color = if (adbStatus.bootCompleted) Color(0xFF4ADE80) else MaterialTheme.colorScheme.onSurfaceVariant
                                                )
                                                Row(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                                ) {
                                                    Button(
                                                        modifier = Modifier.weight(1f),
                                                        enabled = controlsEnabled && !isInstallingApk && !isBusyStorage,
                                                        onClick = { guestApkPickerLauncher.launch(arrayOf("application/vnd.android.package-archive", "*/*")) }
                                                    ) {
                                                        Text(if (isInstallingApk) "Installing..." else "Install APK")
                                                    }
                                                    OutlinedButton(
                                                        modifier = Modifier.weight(1f),
                                                        enabled = isProcessAlive && !isQueryingAdb,
                                                        onClick = {
                                                            isQueryingAdb = true
                                                            workerExecutor.execute {
                                                                val st = guestAdbClient.probeGuestStatus()
                                                                runOnUiThread {
                                                                    isQueryingAdb = false
                                                                    adbStatus = st
                                                                    if (st.bootCompleted && isProcessAlive) {
                                                                        isGuestRunning = true
                                                                        bootStage = AndroidBootStage.SYSTEM_READY
                                                                        lifecycleState = VmLifecycleState.RUNNING
                                                                    }
                                                                    appendLog("[ADB] ${st.detail}", isError = !st.connected)
                                                                    setFeedback(
                                                                        st.detail,
                                                                        if (st.connected) UiFeedbackLevel.SUCCESS else UiFeedbackLevel.INFO
                                                                    )
                                                                }
                                                            }
                                                        }
                                                    ) {
                                                        Text(if (isQueryingAdb) "Refreshing..." else "Refresh Apps")
                                                    }
                                                }
                                                if (adbStatus.installedPackages.isNotEmpty()) {
                                                    HorizontalDivider(color = MaterialTheme.colorScheme.outline)
                                                    adbStatus.installedPackages.forEach { pkg ->
                                                        Row(
                                                            modifier = Modifier.fillMaxWidth(),
                                                            horizontalArrangement = Arrangement.SpaceBetween,
                                                            verticalAlignment = Alignment.CenterVertically
                                                        ) {
                                                            Text(
                                                                text = pkg,
                                                                modifier = Modifier.weight(1f),
                                                                style = MaterialTheme.typography.bodySmall,
                                                                fontFamily = FontFamily.Monospace
                                                            )
                                                            OutlinedButton(
                                                                enabled = isProcessAlive && adbStatus.bootCompleted && launchingPackageName == null,
                                                                onClick = {
                                                                    launchingPackageName = pkg
                                                                    workerExecutor.execute {
                                                                        val (ok, msg) = guestAdbClient.launchGuestPackage(pkg)
                                                                        runOnUiThread {
                                                                            launchingPackageName = null
                                                                            appendLog(if (ok) "[ADB] $msg" else "[ADB ERR] $msg", isError = !ok)
                                                                            setFeedback(msg, if (ok) UiFeedbackLevel.SUCCESS else UiFeedbackLevel.ERROR)
                                                                        }
                                                                    }
                                                                },
                                                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp)
                                                            ) {
                                                                Text(if (launchingPackageName == pkg) "Opening..." else "Launch")
                                                            }
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }

                                AndroidStudioTab.SETUP -> {
                                    Column(
                                        modifier = Modifier
                                            .weight(1f)
                                            .fillMaxWidth()
                                            .verticalScroll(rememberScrollState()),
                                        verticalArrangement = Arrangement.spacedBy(12.dp)
                                    ) {
                                        // 1. Device Hardware Settings (supported host values only)
                                        Card(
                                            modifier = Modifier.fillMaxWidth(),
                                            shape = RoundedCornerShape(16.dp),
                                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                                        ) {
                                            Column(
                                                modifier = Modifier.padding(14.dp),
                                                verticalArrangement = Arrangement.spacedBy(10.dp)
                                            ) {
                                                Text(
                                                    text = "Device Hardware Settings",
                                                    style = MaterialTheme.typography.titleMedium,
                                                    fontWeight = FontWeight.SemiBold
                                                )
                                                Text(
                                                    text = if (isProcessAlive) {
                                                        "Stop the virtual phone to change hardware settings."
                                                    } else {
                                                        "Only hardware profiles genuinely supported on this device are selectable."
                                                    },
                                                    style = MaterialTheme.typography.bodySmall,
                                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                                )

                                                Text("vCPU Cores", style = MaterialTheme.typography.labelLarge)
                                                FlowRow(
                                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                                    verticalArrangement = Arrangement.spacedBy(6.dp)
                                                ) {
                                                    supportedCpuCounts.forEach { cores ->
                                                        FilterChip(
                                                            selected = selectedCores == cores,
                                                            enabled = !isProcessAlive && !isVmTransitioning,
                                                            onClick = {
                                                                selectedCores = cores
                                                                uiPrefs.edit().putInt("cpu_cores", cores).apply()
                                                            },
                                                            label = { Text("$cores vCPU") }
                                                        )
                                                    }
                                                }

                                                Text("Guest RAM", style = MaterialTheme.typography.labelLarge)
                                                if (supportedRamOptions.isEmpty()) {
                                                    Text(
                                                        text = if (!is64BitHost) {
                                                            "32-bit $runtimeAbi caps QEMU at ${GuestVmEngine.MAX_ARM32_HOST_RAM_MB} MB; Android ARM64 requires >= 2048 MB on arm64-v8a."
                                                        } else {
                                                            "Host RAM too low for Android ARM64 profiles (>= 2048 MB required)."
                                                        },
                                                        style = MaterialTheme.typography.bodySmall,
                                                        color = MaterialTheme.colorScheme.error
                                                    )
                                                } else {
                                                    FlowRow(
                                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                                        verticalArrangement = Arrangement.spacedBy(6.dp)
                                                    ) {
                                                        supportedRamOptions.forEach { ramOpt ->
                                                            FilterChip(
                                                                selected = selectedRamMb == ramOpt,
                                                                enabled = !isProcessAlive && !isVmTransitioning,
                                                                onClick = {
                                                                    selectedRamMb = ramOpt
                                                                    uiPrefs.edit().putInt("ram_mb", ramOpt).apply()
                                                                },
                                                                label = { Text("$ramOpt MB") }
                                                            )
                                                        }
                                                    }
                                                }

                                                Text("Data Storage Size (userdata.qcow2)", style = MaterialTheme.typography.labelLarge)
                                                FlowRow(
                                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                                    verticalArrangement = Arrangement.spacedBy(6.dp)
                                                ) {
                                                    listOf(4, 8, 16).forEach { gbOpt ->
                                                        FilterChip(
                                                            selected = selectedUserdataGb == gbOpt,
                                                            enabled = !isProcessAlive && !isVmTransitioning,
                                                            onClick = {
                                                                selectedUserdataGb = gbOpt
                                                                uiPrefs.edit().putInt("userdata_gb", gbOpt).apply()
                                                            },
                                                            label = { Text("$gbOpt GB") }
                                                        )
                                                    }
                                                }

                                                Text("Display Resolution", style = MaterialTheme.typography.labelLarge)
                                                FlowRow(
                                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                                    verticalArrangement = Arrangement.spacedBy(6.dp)
                                                ) {
                                                    val effectiveGuestRam = if (is64BitHost) selectedRamMb else GuestVmEngine.MAX_ARM32_HOST_RAM_MB
                                                    AndroidDisplayResolution.entries.forEach { res ->
                                                        val resSupported = res.isSupportedOn(androidHostCompat, effectiveGuestRam)
                                                        FilterChip(
                                                            selected = selectedResolution == res,
                                                            enabled = !isProcessAlive && !isVmTransitioning && resSupported,
                                                            onClick = {
                                                                selectedResolution = res
                                                                uiPrefs.edit().putString("display_resolution", res.name).apply()
                                                            },
                                                            label = { Text(res.label) }
                                                        )
                                                    }
                                                }
                                            }
                                        }

                                        // 2. Android System Setup (Import Android Guest Bundle positioned LAST cleanly)
                                        Card(
                                            modifier = Modifier.fillMaxWidth(),
                                            shape = RoundedCornerShape(16.dp),
                                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                                        ) {
                                            Column(
                                                modifier = Modifier.padding(14.dp),
                                                verticalArrangement = Arrangement.spacedBy(10.dp)
                                            ) {
                                                Text(
                                                    text = "Android System Setup",
                                                    style = MaterialTheme.typography.titleMedium,
                                                    fontWeight = FontWeight.SemiBold
                                                )
                                                Text(
                                                    text = androidReadiness?.summary ?: "Checking Android guest files...",
                                                    style = MaterialTheme.typography.bodySmall,
                                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                                )

                                                // Step 1: Download official verified LineageOS ARM64 Bundle
                                                Button(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    enabled = !isProcessAlive && !isVmTransitioning && !isBusyStorage,
                                                    onClick = { showVerifiedBundleDialog = true }
                                                ) {
                                                    Text("Download Android Guest Bundle (LineageOS 24.0)")
                                                }

                                                // Step 2: Download verified individual HTTPS file
                                                OutlinedButton(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    enabled = !isProcessAlive && !isVmTransitioning && !isBusyStorage,
                                                    onClick = { showAndroidDownloadDialog = true }
                                                ) {
                                                    Text("Download Verified File (HTTPS)")
                                                }

                                                // Step 3: Initialize Userdata & Verify Compatibility
                                                Row(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                                ) {
                                                    val osReadyForUserdata = (androidReadiness?.bootProfile ?: AndroidBootProfile.NONE) != AndroidBootProfile.NONE
                                                    OutlinedButton(
                                                        modifier = Modifier.weight(1f),
                                                        enabled = !isProcessAlive && !isVmTransitioning && !isBusyStorage && !isInitializingUserdata && osReadyForUserdata,
                                                        onClick = {
                                                            isInitializingUserdata = true
                                                            lifecycleState = VmLifecycleState.PREPARING
                                                            val sizeGb = selectedUserdataGb
                                                            setFeedback("Formatting ${sizeGb} GB persistent userdata...", UiFeedbackLevel.INFO)
                                                            workerExecutor.execute {
                                                                val (ok, msg) = androidGuestManager.initUserdataDisk(vmEngine, sizeGb)
                                                                val report = androidGuestManager.evaluateReadiness()
                                                                runOnUiThread {
                                                                    isInitializingUserdata = false
                                                                    androidReadiness = report
                                                                    syncLifecycleFromReadiness(report)
                                                                    appendLog(if (ok) "[ANDROID] $msg" else "[ANDROID ERR] $msg", isError = !ok)
                                                                    setFeedback(msg, if (ok) UiFeedbackLevel.SUCCESS else UiFeedbackLevel.ERROR)
                                                                }
                                                            }
                                                        }
                                                    ) {
                                                        Text(
                                                            if (isInitializingUserdata) "Formatting..." else "Initialize Userdata",
                                                            maxLines = 1
                                                        )
                                                    }
                                                    OutlinedButton(
                                                        modifier = Modifier.weight(1f),
                                                        enabled = !isProcessAlive && !isVmTransitioning && !isVerifyingAndroidFiles && !isBusyStorage,
                                                        onClick = {
                                                            isVerifyingAndroidFiles = true
                                                            lifecycleState = VmLifecycleState.VERIFYING_FILES
                                                            workerExecutor.execute {
                                                                val report = androidGuestManager.evaluateReadiness()
                                                                val hc = vmEngine.evaluateAndroidHostCompatibility(
                                                                    requiredMinRamMb = GuestVmEngine.MIN_ANDROID_ARM64_RAM_MB,
                                                                    storageDir = androidGuestManager.getPaths().baseDir
                                                                )
                                                                runOnUiThread {
                                                                    isVerifyingAndroidFiles = false
                                                                    androidReadiness = report
                                                                    androidHostCompat = hc
                                                                    syncLifecycleFromReadiness(report)
                                                                    appendLog("[ANDROID] Verified (${report.bootProfile.name}): ${report.summary}")
                                                                    appendLog("[HOST] ${hc.reason}", isError = !hc.canLaunch)
                                                                    setFeedback(
                                                                        if (hc.canLaunch) report.summary else hc.reason,
                                                                        if (hc.canLaunch && report.isBootable) UiFeedbackLevel.SUCCESS else UiFeedbackLevel.INFO
                                                                    )
                                                                }
                                                            }
                                                        }
                                                    ) {
                                                        Text(if (isVerifyingAndroidFiles) "Checking..." else "Verify Compatibility", maxLines = 1)
                                                    }
                                                }

                                                HorizontalDivider(color = MaterialTheme.colorScheme.outline)

                                                // Final Highlighted Action in System Setup: Complete Bundle Import
                                                Text(
                                                    text = "Imports a complete Android guest bundle (.zip archive, vda.qcow2, or both Image + system.img) — not single partial files.",
                                                    style = MaterialTheme.typography.bodySmall,
                                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                                )
                                                FilledTonalButton(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    enabled = !isProcessAlive && !isVmTransitioning && !isBusyStorage,
                                                    onClick = { androidBundlePickerLauncher.launch(arrayOf("*/*")) }
                                                ) {
                                                    Text("Import Android Guest Bundle")
                                                }
                                            }
                                        }

                                        // 3. Advanced Importers (Collapsed secondary section)
                                        Card(
                                            modifier = Modifier.fillMaxWidth(),
                                            shape = RoundedCornerShape(16.dp),
                                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                                        ) {
                                            Column(
                                                modifier = Modifier.padding(14.dp),
                                                verticalArrangement = Arrangement.spacedBy(8.dp)
                                            ) {
                                                Row(
                                                    modifier = Modifier
                                                        .fillMaxWidth()
                                                        .clickable { showAdvancedImporters = !showAdvancedImporters },
                                                    horizontalArrangement = Arrangement.SpaceBetween,
                                                    verticalAlignment = Alignment.CenterVertically
                                                ) {
                                                    Text(
                                                        text = "Advanced Importers (Individual Files)",
                                                        style = MaterialTheme.typography.titleSmall,
                                                        fontWeight = FontWeight.SemiBold
                                                    )
                                                    Text(
                                                        text = if (showAdvancedImporters) "Hide" else "Show",
                                                        style = MaterialTheme.typography.labelLarge,
                                                        color = MaterialTheme.colorScheme.primary
                                                    )
                                                }
                                                if (showAdvancedImporters) {
                                                    Text(
                                                        text = "Optional manual component replacement. Not needed when your Android Guest Bundle already contains these images.",
                                                        style = MaterialTheme.typography.bodySmall,
                                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                                    )
                                                    FlowRow(
                                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                                        verticalArrangement = Arrangement.spacedBy(8.dp)
                                                    ) {
                                                        OutlinedButton(
                                                            enabled = !isProcessAlive && !isVmTransitioning && !isBusyStorage,
                                                            onClick = {
                                                                pendingImportType = AndroidComponentType.KERNEL
                                                                androidImportPickerLauncher.launch(arrayOf("*/*"))
                                                            }
                                                        ) { Text("Import Kernel (Image)") }
                                                        OutlinedButton(
                                                            enabled = !isProcessAlive && !isVmTransitioning && !isBusyStorage,
                                                            onClick = {
                                                                pendingImportType = AndroidComponentType.SYSTEM
                                                                androidImportPickerLauncher.launch(arrayOf("*/*"))
                                                            }
                                                        ) { Text("Import System (system.img)") }
                                                        OutlinedButton(
                                                            enabled = !isProcessAlive && !isVmTransitioning && !isBusyStorage,
                                                            onClick = {
                                                                pendingImportType = AndroidComponentType.VENDOR
                                                                androidImportPickerLauncher.launch(arrayOf("*/*"))
                                                            }
                                                        ) { Text("Import Vendor") }
                                                        OutlinedButton(
                                                            enabled = !isProcessAlive && !isVmTransitioning && !isBusyStorage,
                                                            onClick = {
                                                                pendingImportType = AndroidComponentType.INITRD
                                                                androidImportPickerLauncher.launch(arrayOf("*/*"))
                                                            }
                                                        ) { Text("Import Ramdisk") }
                                                        OutlinedButton(
                                                            enabled = !isProcessAlive && !isVmTransitioning && !isBusyStorage,
                                                            onClick = {
                                                                pendingImportType = AndroidComponentType.DTB
                                                                androidImportPickerLauncher.launch(arrayOf("*/*"))
                                                            }
                                                        ) { Text("Import DTB") }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }

                                AndroidStudioTab.DIAGNOSTICS -> {
                                    Column(
                                        modifier = Modifier
                                            .weight(1f)
                                            .fillMaxWidth()
                                            .verticalScroll(rememberScrollState()),
                                        verticalArrangement = Arrangement.spacedBy(12.dp)
                                    ) {
                                        Card(
                                            modifier = Modifier.fillMaxWidth(),
                                            shape = RoundedCornerShape(16.dp),
                                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                                        ) {
                                            Column(
                                                modifier = Modifier.padding(14.dp),
                                                verticalArrangement = Arrangement.spacedBy(6.dp)
                                            ) {
                                                Text(
                                                    text = "Advanced Diagnostics",
                                                    style = MaterialTheme.typography.titleMedium,
                                                    fontWeight = FontWeight.SemiBold
                                                )
                                                Text(
                                                    text = "Host ABI: $runtimeAbi (${if (is64BitHost) "64-bit" else "32-bit"}) | ABIs: ${vmEngine.getSupportedAbisSummary()}",
                                                    style = MaterialTheme.typography.bodySmall,
                                                    fontFamily = FontFamily.Monospace
                                                )
                                                val binDetail = when (val b = binaryStatus) {
                                                    QemuBinaryStatus.Checking -> "Checking..."
                                                    is QemuBinaryStatus.Ready -> b.versionBanner
                                                    is QemuBinaryStatus.Failed -> b.reason
                                                }
                                                Text(
                                                    text = "QEMU Binary: $binDetail",
                                                    style = MaterialTheme.typography.bodySmall,
                                                    fontFamily = FontFamily.Monospace
                                                )
                                                Text(
                                                    text = "Status: ${deviceStatus.label} | Lifecycle: ${lifecycleState.name} | Stage: ${bootStage.name} | PID: ${if (activePid > 0) activePid else "--"}",
                                                    style = MaterialTheme.typography.bodySmall,
                                                    fontFamily = FontFamily.Monospace
                                                )
                                                Text(
                                                    text = "Display: ${if (displayStats.connected) "CONNECTED (${displayStats.guestWidth}x${displayStats.guestHeight}, ${displayStats.fps} FPS)" else displayStats.lastError ?: "IDLE"}",
                                                    style = MaterialTheme.typography.bodySmall,
                                                    fontFamily = FontFamily.Monospace
                                                )
                                                androidReadiness?.importedFiles?.takeIf { it.isNotEmpty() }?.let { files ->
                                                    Text(
                                                        text = "Verified Files: ${files.joinToString(", ")}",
                                                        style = MaterialTheme.typography.bodySmall,
                                                        fontFamily = FontFamily.Monospace
                                                    )
                                                }
                                                androidReadiness?.missingFiles?.takeIf { it.isNotEmpty() }?.let { missing ->
                                                    Text(
                                                        text = "Missing: ${missing.joinToString(", ")}",
                                                        style = MaterialTheme.typography.bodySmall,
                                                        fontFamily = FontFamily.Monospace,
                                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                                    )
                                                }

                                                Spacer(modifier = Modifier.height(4.dp))
                                                OutlinedButton(
                                                    enabled = isProcessAlive && !isQueryingQmp,
                                                    onClick = {
                                                        isQueryingQmp = true
                                                        workerExecutor.execute {
                                                            val status = vmEngine.sendQmpCommand("query-status")
                                                            val stillAlive = vmEngine.isRunning()
                                                            runOnUiThread {
                                                                isQueryingQmp = false
                                                                isProcessAlive = stillAlive
                                                                if (!stillAlive) {
                                                                    isGuestRunning = false
                                                                    activePid = -1
                                                                } else if (status.contains("\"paused\"")) {
                                                                    lifecycleState = VmLifecycleState.PAUSED
                                                                    isGuestRunning = false
                                                                }
                                                            }
                                                            appendLog("[QMP] $status", isError = status.contains("\"error\""))
                                                        }
                                                    }
                                                ) {
                                                    Text(if (isQueryingQmp) "Querying QMP..." else "QMP Status")
                                                }

                                                Row(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                                    verticalAlignment = Alignment.CenterVertically
                                                ) {
                                                    OutlinedTextField(
                                                        value = uartInput,
                                                        onValueChange = { uartInput = it },
                                                        modifier = Modifier.weight(1f),
                                                        label = { Text("UART Command") },
                                                        singleLine = true
                                                    )
                                                    Button(
                                                        enabled = isProcessAlive && uartInput.isNotBlank(),
                                                        onClick = {
                                                            val cmd = uartInput
                                                            uartInput = ""
                                                            workerExecutor.execute {
                                                                val sent = vmEngine.sendSerialCommand(cmd)
                                                                if (sent) {
                                                                    appendLog("[UART TX] $cmd")
                                                                } else {
                                                                    val stillAlive = vmEngine.isRunning()
                                                                    runOnUiThread {
                                                                        isProcessAlive = stillAlive
                                                                        if (!stillAlive) {
                                                                            isGuestRunning = false
                                                                            activePid = -1
                                                                        }
                                                                    }
                                                                    appendLog("UART channel not ready or QEMU process exited.", isError = true)
                                                                }
                                                            }
                                                        }
                                                    ) { Text("Send") }
                                                }
                                            }
                                        }

                                        // Diagnostic Log Viewer
                                        Card(
                                            modifier = Modifier.fillMaxWidth(),
                                            shape = RoundedCornerShape(16.dp),
                                            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                                        ) {
                                            Column(modifier = Modifier.padding(14.dp)) {
                                                Row(
                                                    modifier = Modifier.fillMaxWidth(),
                                                    horizontalArrangement = Arrangement.SpaceBetween,
                                                    verticalAlignment = Alignment.CenterVertically
                                                ) {
                                                    Text(
                                                        text = if (copyLogStatus.isNotBlank()) "Diagnostic Log ($copyLogStatus)" else "Diagnostic Log (${logs.size})",
                                                        style = MaterialTheme.typography.titleSmall,
                                                        fontWeight = FontWeight.SemiBold
                                                    )
                                                    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                                        TextButton(
                                                            enabled = logs.isNotEmpty(),
                                                            onClick = {
                                                                try {
                                                                    val cm = getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                                                    val text = logs.asReversed().joinToString("\n")
                                                                    cm?.setPrimaryClip(ClipData.newPlainText("DroidForge Diagnostic Log", text))
                                                                    copyLogStatus = "Copied ${logs.size}"
                                                                } catch (_: Throwable) {
                                                                    copyLogStatus = "Copy failed"
                                                                }
                                                            }
                                                        ) { Text("Copy Log") }
                                                        TextButton(
                                                            enabled = logs.isNotEmpty(),
                                                            onClick = {
                                                                logs.clear()
                                                                copyLogStatus = ""
                                                            }
                                                        ) { Text("Clear") }
                                                    }
                                                }
                                                Spacer(modifier = Modifier.height(6.dp))
                                                LazyColumn(
                                                    modifier = Modifier
                                                        .fillMaxWidth()
                                                        .height(260.dp)
                                                ) {
                                                    items(logs) { line ->
                                                        Text(
                                                            text = line,
                                                            fontFamily = FontFamily.Monospace,
                                                            style = MaterialTheme.typography.bodySmall,
                                                            color = if (line.startsWith("[ERR]") || line.contains(" ERR]")) {
                                                                MaterialTheme.colorScheme.error
                                                            } else {
                                                                MaterialTheme.colorScheme.onSurface
                                                            }
                                                        )
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        } else {
                            // Ubuntu Server 24.04 ARM64 View (preserved 100% functional)
                            val buildUbuntuConfig: (String) -> Triple<Boolean, Boolean, String?> = { _ ->
                                val hasBios = File(biosPath).exists() && File(biosPath).length() >= 1024L * 1024L
                                val hasKernel = File(kernelPath).exists() && File(initrdPath).exists()
                                val seedPath = try {
                                    val seed = cloudInitGenerator.ensureSeedIso()
                                    appendLog("[CLOUD-INIT] CIDATA seed ready (${seed.isoSizeBytes} B) -> login: user='${seed.username}' pass='${seed.password}'")
                                    seed.isoPath
                                } catch (e: Exception) {
                                    appendLog("Failed creating cloud-init seed ISO: ${e.message}", isError = true)
                                    null
                                }
                                Triple(hasBios, hasKernel, seedPath)
                            }

                            val ubuntuStatusLabel = when {
                                isProcessAlive && isGuestRunning -> "Running"
                                isProcessAlive -> "Starting"
                                diskStatus is DiskStatus.Ready -> "Stopped"
                                diskStatus is DiskStatus.Invalid -> "Error"
                                else -> "Not Created"
                            }

                            Card(
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(16.dp),
                                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline)
                            ) {
                                Column(
                                    modifier = Modifier.padding(14.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text("Ubuntu Server 24.04 ARM64", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
                                            Text(
                                                text = when (val d = diskStatus) {
                                                    is DiskStatus.Ready -> "Disk: ${d.displayName} (${DiskImageManager.formatBytes(d.fileSizeBytes)}, QCOW2 v${d.qcow2Version})"
                                                    is DiskStatus.Invalid -> "Invalid disk (${d.displayName}): ${d.reason}"
                                                    DiskStatus.Missing -> pendingDownload?.let {
                                                        val tot = if (it.totalBytes > 0L) DiskImageManager.formatBytes(it.totalBytes) else "unknown"
                                                        "Download paused (${DiskImageManager.formatBytes(it.bytesDownloaded)} / $tot)"
                                                    } ?: "Disk missing: Download or import QCOW2 image"
                                                },
                                                style = MaterialTheme.typography.bodySmall,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant
                                            )
                                        }
                                        Surface(
                                            shape = RoundedCornerShape(16.dp),
                                            color = MaterialTheme.colorScheme.primaryContainer
                                        ) {
                                            Text(
                                                text = ubuntuStatusLabel,
                                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                                style = MaterialTheme.typography.labelMedium,
                                                fontWeight = FontWeight.Bold
                                            )
                                        }
                                    }

                                    FlowRow(
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        verticalArrangement = Arrangement.spacedBy(8.dp)
                                    ) {
                                        Button(
                                            enabled = !isProcessAlive && !isVmTransitioning && !isImporting && !isDownloading,
                                            onClick = {
                                                val resolved = diskManager.resolveActiveDisk()
                                                diskStatus = resolved
                                                when (resolved) {
                                                    DiskStatus.Missing -> {
                                                        val msg = "Ubuntu disk image missing. Download or import a QCOW2 image first."
                                                        appendLog(msg, isError = true)
                                                        setFeedback(msg, UiFeedbackLevel.ERROR)
                                                    }
                                                    is DiskStatus.Invalid -> {
                                                        val msg = "Invalid Ubuntu disk '${resolved.displayName}': ${resolved.reason}"
                                                        appendLog(msg, isError = true)
                                                        setFeedback(msg, UiFeedbackLevel.ERROR)
                                                    }
                                                    is DiskStatus.Ready -> {
                                                        isVmTransitioning = true
                                                        workerExecutor.execute {
                                                            val (hasBios, hasKernel, seedPath) = buildUbuntuConfig(resolved.path)
                                                            if (!hasBios && !hasKernel) {
                                                                val msg = "Cannot boot Ubuntu ARM64: missing UEFI firmware and kernel/initrd."
                                                                appendLog(msg, isError = true)
                                                                setFeedback(msg, UiFeedbackLevel.ERROR)
                                                                runOnUiThread { isVmTransitioning = false }
                                                                return@execute
                                                            }
                                                            val pid = vmEngine.startVirtualMachine(
                                                                VmLaunchConfig(
                                                                    cpuCores = if (is64BitHost) 4 else 2,
                                                                    ramMb = if (is64BitHost) 2048 else 768,
                                                                    diskPath = resolved.path,
                                                                    kernelPath = if (hasKernel) kernelPath else null,
                                                                    initrdPath = if (hasKernel) initrdPath else null,
                                                                    biosPath = if (hasBios) biosPath else null,
                                                                    seedIsoPath = seedPath
                                                                ),
                                                                listener
                                                            )
                                                            if (pid <= 0) runOnUiThread { isVmTransitioning = false }
                                                        }
                                                    }
                                                }
                                            }
                                        ) { Text("Start VM") }

                                        Button(
                                            enabled = isProcessAlive && !isVmTransitioning,
                                            colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error, contentColor = Color.White),
                                            onClick = {
                                                isVmTransitioning = true
                                                workerExecutor.execute {
                                                    vmEngine.stopVirtualMachine(listener = listener)
                                                    runOnUiThread { isVmTransitioning = false }
                                                }
                                            }
                                        ) { Text("Stop VM") }

                                        OutlinedButton(
                                            enabled = isProcessAlive && !isVmTransitioning && !isImporting && !isDownloading,
                                            onClick = {
                                                val resolved = diskManager.resolveActiveDisk()
                                                if (resolved is DiskStatus.Ready) {
                                                    isVmTransitioning = true
                                                    workerExecutor.execute {
                                                        val (hasBios, hasKernel, seedPath) = buildUbuntuConfig(resolved.path)
                                                        val pid = vmEngine.restartVirtualMachine(
                                                            VmLaunchConfig(
                                                                cpuCores = if (is64BitHost) 4 else 2,
                                                                ramMb = if (is64BitHost) 2048 else 768,
                                                                diskPath = resolved.path,
                                                                kernelPath = if (hasKernel) kernelPath else null,
                                                                initrdPath = if (hasKernel) initrdPath else null,
                                                                biosPath = if (hasBios) biosPath else null,
                                                                seedIsoPath = seedPath
                                                            ),
                                                            listener
                                                        )
                                                        if (pid <= 0) runOnUiThread { isVmTransitioning = false }
                                                    }
                                                }
                                            }
                                        ) { Text("Restart VM") }

                                        OutlinedButton(
                                            enabled = isProcessAlive && !isQueryingQmp,
                                            onClick = {
                                                isQueryingQmp = true
                                                workerExecutor.execute {
                                                    val status = vmEngine.sendQmpCommand("query-status")
                                                    val stillAlive = vmEngine.isRunning()
                                                    runOnUiThread {
                                                        isQueryingQmp = false
                                                        isProcessAlive = stillAlive
                                                        if (!stillAlive) {
                                                            isGuestRunning = false
                                                            activePid = -1
                                                        } else if (status.contains("\"running\"")) {
                                                            isGuestRunning = true
                                                        }
                                                    }
                                                    appendLog("[QMP] $status", isError = status.contains("\"error\""))
                                                }
                                            }
                                        ) { Text("QMP Status") }
                                    }

                                    FlowRow(
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        verticalArrangement = Arrangement.spacedBy(8.dp)
                                    ) {
                                        Button(
                                            enabled = !isProcessAlive && !isVmTransitioning && !isImporting && !isDownloading,
                                            onClick = { startUbuntuDownload() }
                                        ) { Text(if (pendingDownload != null) "Resume Ubuntu Download" else "Download Ubuntu ARM64") }
                                        OutlinedButton(
                                            enabled = !isProcessAlive && !isVmTransitioning && !isImporting && !isDownloading,
                                            onClick = { importPickerLauncher.launch(arrayOf("*/*")) }
                                        ) { Text("Import Ubuntu Disk") }
                                        if (!isDownloading && pendingDownload != null) {
                                            TextButton(onClick = {
                                                downloadManager.discardPendingDownload()
                                                pendingDownload = null
                                                appendLog("[DOWNLOAD] Discarded partial download.")
                                            }) { Text("Discard Partial") }
                                        }
                                    }
                                }
                            }

                            Spacer(modifier = Modifier.height(10.dp))

                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                                OutlinedTextField(
                                    value = uartInput,
                                    onValueChange = { uartInput = it },
                                    modifier = Modifier.weight(1f),
                                    label = { Text("UART Command") },
                                    singleLine = true
                                )
                                Button(
                                    enabled = isProcessAlive && uartInput.isNotBlank(),
                                    onClick = {
                                        val cmd = uartInput
                                        uartInput = ""
                                        workerExecutor.execute {
                                            val sent = vmEngine.sendSerialCommand(cmd)
                                            if (sent) {
                                                appendLog("[UART TX] $cmd")
                                            } else {
                                                val stillAlive = vmEngine.isRunning()
                                                runOnUiThread {
                                                    isProcessAlive = stillAlive
                                                    if (!stillAlive) {
                                                        isGuestRunning = false
                                                        activePid = -1
                                                    }
                                                }
                                                appendLog("UART channel not ready or QEMU process exited.", isError = true)
                                            }
                                        }
                                    }
                                ) { Text("Send") }
                            }

                            Spacer(modifier = Modifier.height(8.dp))
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    text = if (copyLogStatus.isNotBlank()) "Serial Console ($copyLogStatus)" else "Serial Console (${logs.size})",
                                    style = MaterialTheme.typography.titleSmall
                                )
                                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                    TextButton(
                                        enabled = logs.isNotEmpty(),
                                        onClick = {
                                            try {
                                                val cm = getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                                val text = logs.asReversed().joinToString("\n")
                                                cm?.setPrimaryClip(ClipData.newPlainText("DroidForge Serial Console", text))
                                                copyLogStatus = "Copied ${logs.size}"
                                            } catch (_: Throwable) {
                                                copyLogStatus = "Copy failed"
                                            }
                                        }
                                    ) { Text("Copy Log") }
                                    TextButton(
                                        enabled = logs.isNotEmpty(),
                                        onClick = {
                                            logs.clear()
                                            copyLogStatus = ""
                                        }
                                    ) { Text("Clear") }
                                }
                            }
                            LazyColumn(modifier = Modifier.weight(1f).fillMaxWidth()) {
                                items(logs) { line ->
                                    Text(
                                        text = line,
                                        fontFamily = FontFamily.Monospace,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = if (line.startsWith("[ERR]") || line.contains(" ERR]")) {
                                            MaterialTheme.colorScheme.error
                                        } else {
                                            MaterialTheme.colorScheme.onSurface
                                        }
                                    )
                                }
                            }
                        }

                        // Verified HTTPS Single File Dialog
                        if (showAndroidDownloadDialog) {
                            AlertDialog(
                                onDismissRequest = { showAndroidDownloadDialog = false },
                                title = { Text("Download Verified Android File") },
                                text = {
                                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                        Text(
                                            text = "Requires QEMU virt-compatible ARM64 artifacts (e.g., AOSP GKI android14-6.1 Image or VirtIO system.img).",
                                            style = MaterialTheme.typography.bodySmall
                                        )
                                        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                            AndroidComponentType.entries.forEach { t ->
                                                FilterChip(
                                                    selected = dlTargetType == t,
                                                    onClick = { dlTargetType = t },
                                                    label = { Text(t.fileName) }
                                                )
                                            }
                                        }
                                        OutlinedTextField(
                                            value = dlUrlInput,
                                            onValueChange = { dlUrlInput = it },
                                            label = { Text("Direct HTTPS URL") },
                                            singleLine = true,
                                            modifier = Modifier.fillMaxWidth()
                                        )
                                        OutlinedTextField(
                                            value = dlShaInput,
                                            onValueChange = { dlShaInput = it },
                                            label = { Text("Expected SHA-256 (Optional)") },
                                            singleLine = true,
                                            modifier = Modifier.fillMaxWidth()
                                        )
                                    }
                                },
                                confirmButton = {
                                    Button(
                                        enabled = dlUrlInput.isNotBlank() && !isDownloading,
                                        onClick = {
                                            val url = dlUrlInput.trim()
                                            val sha = dlShaInput.trim()
                                            val type = dlTargetType
                                            showAndroidDownloadDialog = false
                                            downloadPauseRequested.set(false)
                                            downloadCancelRequested.set(false)
                                            isDownloading = true
                                            downloadProgress = DownloadProgress(DownloadPhase.FETCHING_METADATA, 0L, -1L, 0L, -1L)
                                            setFeedback("Downloading ${type.fileName}...", UiFeedbackLevel.INFO)
                                            appendLog("[ANDROID DL] Fetching ${type.fileName} from $url")
                                            workerExecutor.execute {
                                                val outcome = androidGuestManager.downloadComponentFromUrl(
                                                    url,
                                                    type,
                                                    sha,
                                                    object : UbuntuDownloadListener {
                                                        override fun onProgress(progress: DownloadProgress) {
                                                            runOnUiThread { downloadProgress = progress }
                                                        }
                                                    },
                                                    downloadPauseRequested,
                                                    downloadCancelRequested
                                                )
                                                val report = androidGuestManager.evaluateReadiness()
                                                runOnUiThread {
                                                    isDownloading = false
                                                    androidReadiness = report
                                                    syncLifecycleFromReadiness(report)
                                                    when (outcome) {
                                                        is AndroidBundleDownloadOutcome.Completed -> {
                                                            val msg = "Downloaded & verified ${outcome.componentType.fileName}."
                                                            appendLog("[ANDROID DL OK] $msg (${outcome.detectedFormat})")
                                                            setFeedback(msg, UiFeedbackLevel.SUCCESS)
                                                        }
                                                        is AndroidBundleDownloadOutcome.BundleCompleted -> {
                                                            val msg = "Downloaded & verified complete Android bundle."
                                                            appendLog("[ANDROID BUNDLE OK] ${outcome.imported.joinToString { it.second }}")
                                                            setFeedback(msg, UiFeedbackLevel.SUCCESS)
                                                        }
                                                        is AndroidBundleDownloadOutcome.Paused -> {
                                                            appendLog("[ANDROID DL] Paused at ${DiskImageManager.formatBytes(outcome.bytesDownloaded)}")
                                                            setFeedback("Download paused.", UiFeedbackLevel.INFO)
                                                        }
                                                        AndroidBundleDownloadOutcome.Cancelled -> {
                                                            appendLog("[ANDROID DL] Cancelled.")
                                                            setFeedback("Download cancelled.", UiFeedbackLevel.INFO)
                                                        }
                                                        is AndroidBundleDownloadOutcome.Failed -> {
                                                            appendLog("[ANDROID DL ERR] ${outcome.reason}", isError = true)
                                                            setFeedback(outcome.reason, UiFeedbackLevel.ERROR)
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    ) { Text("Download & Verify") }
                                },
                                dismissButton = {
                                    TextButton(onClick = { showAndroidDownloadDialog = false }) { Text("Close") }
                                }
                            )
                        }

                        // Verified LineageOS 24.0 Bundle Download Dialog
                        if (showVerifiedBundleDialog) {
                            val (storageAdequate, storageCheckMsg) = androidGuestManager.checkDownloadStorageAdequate()
                            AlertDialog(
                                onDismissRequest = { showVerifiedBundleDialog = false },
                                title = { Text("Download LineageOS 24.0 ARM64 Bundle") },
                                text = {
                                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                        Text(
                                            text = "Release: ${AndroidGuestManager.LINEAGE_QEMU_VERSION}",
                                            style = MaterialTheme.typography.bodySmall
                                        )
                                        Text(
                                            text = "Package: ${DiskImageManager.formatBytes(AndroidGuestManager.LINEAGE_QEMU_BUNDLE_SIZE_BYTES)} ZIP -> ${DiskImageManager.formatBytes(AndroidGuestManager.LINEAGE_QEMU_BUNDLE_UNCOMPRESSED_BYTES)} extracted (~3.4 GB peak required).",
                                            style = MaterialTheme.typography.bodySmall
                                        )
                                        Text(
                                            text = storageCheckMsg,
                                            style = MaterialTheme.typography.bodySmall,
                                            color = if (storageAdequate) Color(0xFF4ADE80) else MaterialTheme.colorScheme.error
                                        )
                                        Text(
                                            text = "SHA-256: ${AndroidGuestManager.LINEAGE_QEMU_BUNDLE_SHA256.take(24)}...",
                                            style = MaterialTheme.typography.bodySmall,
                                            fontFamily = FontFamily.Monospace
                                        )
                                        if (!is64BitHost) {
                                            Text(
                                                text = "Warning: Host ABI is $runtimeAbi (32-bit userspace). Launching Android ARM64 is blocked on 32-bit hosts because QEMU caps RAM at ${GuestVmEngine.MAX_ARM32_HOST_RAM_MB} MB.",
                                                style = MaterialTheme.typography.bodySmall,
                                                color = MaterialTheme.colorScheme.error
                                            )
                                        }
                                    }
                                },
                                confirmButton = {
                                    Button(
                                        enabled = !isDownloading && storageAdequate,
                                        onClick = {
                                            showVerifiedBundleDialog = false
                                            downloadPauseRequested.set(false)
                                            downloadCancelRequested.set(false)
                                            isDownloading = true
                                            lifecycleState = VmLifecycleState.PREPARING
                                            downloadProgress = DownloadProgress(
                                                DownloadPhase.FETCHING_METADATA,
                                                0L,
                                                AndroidGuestManager.LINEAGE_QEMU_BUNDLE_SIZE_BYTES,
                                                0L,
                                                -1L
                                            )
                                            setFeedback("Downloading LineageOS 24.0 ARM64 Bundle...", UiFeedbackLevel.INFO)
                                            appendLog("[ANDROID BUNDLE] Downloading ${AndroidGuestManager.LINEAGE_QEMU_VERSION}")
                                            workerExecutor.execute {
                                                val outcome = androidGuestManager.downloadVerifiedLineageBundle(
                                                    object : UbuntuDownloadListener {
                                                        override fun onProgress(progress: DownloadProgress) {
                                                            runOnUiThread { downloadProgress = progress }
                                                        }
                                                    },
                                                    downloadPauseRequested,
                                                    downloadCancelRequested
                                                )
                                                val report = androidGuestManager.evaluateReadiness()
                                                runOnUiThread {
                                                    isDownloading = false
                                                    androidReadiness = report
                                                    syncLifecycleFromReadiness(report)
                                                    when (outcome) {
                                                        is AndroidBundleDownloadOutcome.BundleCompleted -> {
                                                            val msg = "Verified & installed LineageOS 24.0 ARM64 bundle."
                                                            appendLog("[ANDROID BUNDLE OK] ${outcome.imported.joinToString { it.second }}")
                                                            setFeedback(msg, UiFeedbackLevel.SUCCESS)
                                                        }
                                                        is AndroidBundleDownloadOutcome.Completed -> {
                                                            val msg = "Downloaded ${outcome.componentType.fileName}."
                                                            appendLog("[ANDROID BUNDLE OK] $msg")
                                                            setFeedback(msg, UiFeedbackLevel.SUCCESS)
                                                        }
                                                        is AndroidBundleDownloadOutcome.Paused -> {
                                                            val msg = "Bundle download paused (${DiskImageManager.formatBytes(outcome.bytesDownloaded)})."
                                                            appendLog("[ANDROID BUNDLE] $msg")
                                                            setFeedback(msg, UiFeedbackLevel.INFO)
                                                        }
                                                        AndroidBundleDownloadOutcome.Cancelled -> {
                                                            appendLog("[ANDROID BUNDLE] Cancelled & partial removed.")
                                                            setFeedback("Bundle download cancelled.", UiFeedbackLevel.INFO)
                                                        }
                                                        is AndroidBundleDownloadOutcome.Failed -> {
                                                            appendLog("[ANDROID BUNDLE ERR] ${outcome.reason}", isError = true)
                                                            setFeedback(outcome.reason, UiFeedbackLevel.ERROR)
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    ) { Text("Start Download") }
                                },
                                dismissButton = {
                                    TextButton(onClick = { showVerifiedBundleDialog = false }) { Text("Cancel") }
                                }
                            )
                        }
                    }
                }
            }
        }
    }

    override fun onDestroy() {
        super.onDestroy()
        importCancelled.set(true)
        downloadPauseRequested.set(true)
        try {
            displayBridge.release()
        } catch (_: Throwable) {
        }
        try {
            vmEngine.stopVirtualMachine(force = true)
        } catch (_: Throwable) {
        }
        workerExecutor.shutdownNow()
    }
}

@Composable
private fun SpecMetricTile(
    label: String,
    value: String,
    modifier: Modifier = Modifier
) {
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(10.dp),
        color = MaterialTheme.colorScheme.surfaceVariant
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 7.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp)
        ) {
            Text(
                text = label,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1
            )
            Text(
                text = value,
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}
