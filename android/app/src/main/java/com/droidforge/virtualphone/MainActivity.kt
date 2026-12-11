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
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import com.droidforge.virtualphone.vm.AndroidBootProfile
import com.droidforge.virtualphone.vm.AndroidBootStage
import com.droidforge.virtualphone.vm.AndroidBundleDownloadOutcome
import com.droidforge.virtualphone.vm.AndroidComponentType
import com.droidforge.virtualphone.vm.AndroidDisplayBridge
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
import com.droidforge.virtualphone.vm.VmEventListener
import com.droidforge.virtualphone.vm.VmLaunchConfig
import com.droidforge.virtualphone.vm.VmLifecycleState
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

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
            MaterialTheme {
                var selectedOs by remember { mutableStateOf(GuestOsType.UBUNTU) }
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
                var activePid by remember { mutableIntStateOf(-1) }
                var uartInput by remember { mutableStateOf("") }
                val logs = remember { mutableStateListOf<String>() }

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
                var selectedCores by remember {
                    mutableIntStateOf(uiPrefs.getInt("cpu_cores", if (is64BitHost) 4 else 2).coerceIn(1, 8))
                }
                var selectedRamMb by remember {
                    mutableIntStateOf(
                        uiPrefs.getInt(
                            "ram_mb",
                            androidHostCompat.recommendedRamMb.coerceAtLeast(GuestVmEngine.MIN_ANDROID_ARM64_RAM_MB)
                        ).coerceAtLeast(GuestVmEngine.MIN_ANDROID_ARM64_RAM_MB)
                    )
                }
                var selectedUserdataGb by remember {
                    mutableIntStateOf(uiPrefs.getInt("userdata_gb", AndroidGuestManager.DEFAULT_USERDATA_SIZE_GB).coerceIn(2, 64))
                }
                var adbStatus by remember {
                    mutableStateOf(
                        GuestAdbStatus(
                            connected = false,
                            bootCompleted = false,
                            abiList = emptyList(),
                            installedPackages = emptyList(),
                            detail = "Guest ADB offline (boot Android VM first)."
                        )
                    )
                }
                var isInstallingApk by remember { mutableStateOf(false) }
                var isQueryingAdb by remember { mutableStateOf(false) }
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

                val listener = remember {
                    object : VmEventListener {
                        override fun onOutput(line: String, isError: Boolean) {
                            appendLog(line, isError)
                        }

                        override fun onStateChanged(running: Boolean, pid: Int, exitCode: Int?) {
                            runOnUiThread {
                                isProcessAlive = running
                                if (!running) {
                                    isGuestRunning = false
                                    displayBridge.stop()
                                    adbStatus = GuestAdbStatus(
                                        connected = false,
                                        bootCompleted = false,
                                        abiList = emptyList(),
                                        installedPackages = emptyList(),
                                        detail = "Guest ADB offline (VM stopped)."
                                    )
                                }
                                activePid = pid
                                if (!running && exitCode != null) {
                                    logs.add(0, "[QEMU] State -> STOPPED (exitCode=$exitCode)")
                                    if (logs.size > 300) logs.removeAt(logs.lastIndex)
                                }
                            }
                        }

                        override fun onGuestConfirmed(pid: Int, qmpSummary: String?) {
                            runOnUiThread {
                                // Ubuntu uses QMP confirmation for RUNNING badge; Android requires genuine UART boot proof
                                if (selectedOs == GuestOsType.UBUNTU && isProcessAlive && activePid == pid) {
                                    isGuestRunning = true
                                }
                            }
                        }

                        override fun onBootStageChanged(stage: AndroidBootStage, detail: String) {
                            runOnUiThread {
                                bootStage = stage
                                if (stage == AndroidBootStage.SYSTEM_READY) {
                                    isGuestRunning = true
                                } else if (stage == AndroidBootStage.BOOT_FAILED || stage == AndroidBootStage.OFFLINE) {
                                    isGuestRunning = false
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
                            }
                        }
                    }
                }

                val guestApkPickerLauncher = rememberLauncherForActivityResult(
                    contract = ActivityResultContracts.OpenDocument()
                ) { uri: Uri? ->
                    if (uri == null) return@rememberLauncherForActivityResult
                    if (!isProcessAlive || !isGuestRunning) {
                        appendLog("[ADB ERR] Start Android VM and wait for boot completion before installing APKs.", isError = true)
                        return@rememberLauncherForActivityResult
                    }
                    isInstallingApk = true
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
                            }
                        } catch (t: Throwable) {
                            runOnUiThread {
                                isInstallingApk = false
                                appendLog("[ADB ERR] Unexpected APK install failure: ${t.message}", isError = true)
                            }
                        }
                    }
                }

                val androidImportPickerLauncher = rememberLauncherForActivityResult(
                    contract = ActivityResultContracts.OpenDocument()
                ) { uri: Uri? ->
                    if (uri == null) return@rememberLauncherForActivityResult
                    val target = pendingImportType ?: return@rememberLauncherForActivityResult
                    isImporting = true
                    isVerifyingAndroidFiles = true
                    lifecycleState = VmLifecycleState.VERIFYING_FILES
                    importFileName = target.displayName
                    importCopiedBytes = 0L
                    importTotalBytes = -1L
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
                            }
                        )
                        val report = androidGuestManager.evaluateReadiness()
                        runOnUiThread {
                            isImporting = false
                            isVerifyingAndroidFiles = false
                            androidReadiness = report
                            syncLifecycleFromReadiness(report)
                            if (res.isSuccess) {
                                appendLog("[ANDROID] Verified & imported ${target.displayName} (${DiskImageManager.formatBytes(res.getOrThrow().length())}) -> ${res.getOrThrow().name}")
                            } else {
                                appendLog("[ANDROID ERR] Rejected ${target.displayName}: ${res.exceptionOrNull()?.message}", isError = true)
                            }
                        }
                    }
                }

                val androidBundlePickerLauncher = rememberLauncherForActivityResult(
                    contract = ActivityResultContracts.OpenMultipleDocuments()
                ) { uris: List<Uri> ->
                    if (uris.isEmpty()) return@rememberLauncherForActivityResult
                    isImporting = true
                    isVerifyingAndroidFiles = true
                    lifecycleState = VmLifecycleState.VERIFYING_FILES
                    importFileName = "Android Bundle (${uris.size} files)"
                    importCopiedBytes = 0L
                    importTotalBytes = -1L
                    appendLog("[BUNDLE] Verifying ${uris.size} selected Android guest files...")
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
                            }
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
                        }
                    }
                }

                // Real startup verification of QEMU binary execution, disk state, and paused downloads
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
                                appendLog("QEMU binary verification failed (${runtimeAbi}): ${probed.reason}", isError = true)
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
                                appendLog("Disk image invalid (${resolvedDisk.displayName}): ${resolvedDisk.reason}", isError = true)
                            DiskStatus.Missing -> Unit
                        }
                        if (pending != null) {
                            val totalDesc = if (pending.totalBytes > 0L) DiskImageManager.formatBytes(pending.totalBytes) else "unknown"
                            appendLog(
                                "[DOWNLOAD] Saved partial Ubuntu image: ${DiskImageManager.formatBytes(pending.bytesDownloaded)} / $totalDesc. " +
                                    "Tap 'Download Ubuntu ARM64' to resume."
                            )
                        }
                    }
                }

                val importPickerLauncher = rememberLauncherForActivityResult(
                    contract = ActivityResultContracts.OpenDocument()
                ) { uri: Uri? ->
                    if (uri == null) {
                        appendLog("[DISK] File selection cancelled.")
                        return@rememberLauncherForActivityResult
                    }
                    if (isProcessAlive || isImporting || isDownloading) {
                        appendLog("Cannot import disk while VM is active or download/import is running.", isError = true)
                        return@rememberLauncherForActivityResult
                    }

                    importCancelled.set(false)
                    isImporting = true
                    importFileName = uri.lastPathSegment?.substringAfterLast('/') ?: "ubuntu.qcow2"
                    importCopiedBytes = 0L
                    importTotalBytes = -1L
                    appendLog("[DISK] Copying selected image via Storage Access Framework into app storage...")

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
                                appendLog(
                                    "[DISK] Ready: ${ready.displayName} " +
                                        "(${DiskImageManager.formatBytes(ready.fileSizeBytes)}, " +
                                        "QCOW2 v${ready.qcow2Version}, virtual ${DiskImageManager.formatBytes(ready.virtualSizeBytes)}) " +
                                        "-> ${ready.path}"
                                )
                            }.onFailure { err ->
                                diskStatus = diskManager.resolveActiveDisk()
                                appendLog("Disk import failed: ${err.message ?: "Unknown error"}", isError = true)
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
                    appendLog("[DOWNLOAD] Requesting official Ubuntu 24.04 ARM64 image from ${UbuntuDownloadManager.CANONICAL_BASE_URL}")

                    workerExecutor.execute {
                        val outcome = downloadManager.downloadAndVerify(
                            listener = object : UbuntuDownloadListener {
                                override fun onProgress(progress: DownloadProgress) {
                                    runOnUiThread {
                                        downloadProgress = progress
                                    }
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
                                    appendLog(
                                        "[DOWNLOAD] Verified SHA-256=${outcome.verifiedSha256.take(16)}... & QCOW2 v${outcome.diskStatus.qcow2Version} " +
                                            "(${DiskImageManager.formatBytes(outcome.diskStatus.fileSizeBytes)}) -> ${outcome.diskStatus.path}"
                                    )
                                }
                                is UbuntuDownloadOutcome.Paused -> {
                                    pendingDownload = downloadManager.getPendingDownloadState()
                                    val totalText = if (outcome.totalBytes > 0L) DiskImageManager.formatBytes(outcome.totalBytes) else "unknown"
                                    appendLog("[DOWNLOAD] Paused at ${DiskImageManager.formatBytes(outcome.bytesDownloaded)} / $totalText (saved in app storage).")
                                }
                                UbuntuDownloadOutcome.Cancelled -> {
                                    pendingDownload = null
                                    diskStatus = diskManager.resolveActiveDisk()
                                    appendLog("[DOWNLOAD] Cancelled and partial file removed.")
                                }
                                is UbuntuDownloadOutcome.Failed -> {
                                    pendingDownload = downloadManager.getPendingDownloadState()
                                    diskStatus = diskManager.resolveActiveDisk()
                                    appendLog("Ubuntu download failed: ${outcome.reason}", isError = true)
                                }
                            }
                        }
                    }
                }

                val binaryText = when (val b = binaryStatus) {
                    QemuBinaryStatus.Checking -> "Binary (${vmEngine.getNativeQemuBinaryPath()}): CHECKING..."
                    is QemuBinaryStatus.Ready -> "Binary (${vmEngine.getNativeQemuBinaryPath()}): READY (${b.versionBanner})"
                    is QemuBinaryStatus.Failed -> "Binary (${vmEngine.getNativeQemuBinaryPath()}): FAILED (${b.reason})"
                }

                val diskText = if (isDownloading) {
                    when (downloadProgress.phase) {
                        DownloadPhase.FETCHING_METADATA ->
                            "Disk (${UbuntuDownloadManager.FINAL_QCOW2_FILENAME}): CONNECTING..."
                        DownloadPhase.DOWNLOADING -> {
                            val pct = if (downloadProgress.totalBytes > 0L) {
                                ((downloadProgress.bytesDownloaded * 100L) / downloadProgress.totalBytes).coerceIn(0L, 100L)
                            } else null
                            val pctText = if (pct != null) "$pct%" else DiskImageManager.formatBytes(downloadProgress.bytesDownloaded)
                            "Disk (${UbuntuDownloadManager.FINAL_QCOW2_FILENAME}): DOWNLOADING ($pctText)"
                        }
                        DownloadPhase.VERIFYING_SHA256 ->
                            "Disk (${UbuntuDownloadManager.FINAL_QCOW2_FILENAME}): VERIFYING SHA-256..."
                        DownloadPhase.VERIFYING_QCOW2 ->
                            "Disk (${UbuntuDownloadManager.FINAL_QCOW2_FILENAME}): VERIFYING QCOW2..."
                    }
                } else if (isImporting) {
                    val pct = if (importTotalBytes > 0L) {
                        ((importCopiedBytes * 100L) / importTotalBytes).coerceIn(0L, 100L)
                    } else null
                    val pctText = if (pct != null) "$pct%" else DiskImageManager.formatBytes(importCopiedBytes)
                    "Disk ($importFileName): IMPORTING ($pctText)"
                } else {
                    when (val d = diskStatus) {
                        is DiskStatus.Ready ->
                            "Disk (${d.displayName}): READY (${DiskImageManager.formatBytes(d.fileSizeBytes)}, QCOW2 v${d.qcow2Version})"
                        is DiskStatus.Invalid ->
                            "Disk (${d.displayName}): INVALID (${d.reason})"
                        DiskStatus.Missing -> {
                            val p = pendingDownload
                            if (p != null) {
                                val totalDesc = if (p.totalBytes > 0L) DiskImageManager.formatBytes(p.totalBytes) else "unknown"
                                "Disk (${UbuntuDownloadManager.FINAL_QCOW2_FILENAME}): PAUSED (${DiskImageManager.formatBytes(p.bytesDownloaded)} / $totalDesc)"
                            } else {
                                "Disk (ubuntu-24.04-arm64.qcow2): MISSING"
                            }
                        }
                    }
                }

                val processText = when {
                    !isProcessAlive -> "Process: STOPPED"
                    isGuestRunning -> "Process: RUNNING (PID $activePid)"
                    else -> "Process: STARTING (PID $activePid)"
                }

                Surface(modifier = Modifier.fillMaxSize()) {
                    Column(
                        modifier = Modifier
                            .systemBarsPadding()
                            .padding(16.dp)
                            .fillMaxSize()
                    ) {
                        Text("DroidForge Pro — Native QEMU 9.1", style = MaterialTheme.typography.titleLarge)
                        Spacer(modifier = Modifier.height(8.dp))

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            if (selectedOs == GuestOsType.UBUNTU) {
                                Button(
                                    modifier = Modifier.weight(1f),
                                    onClick = {}
                                ) {
                                    Text("Ubuntu Server 24.04")
                                }
                                OutlinedButton(
                                    modifier = Modifier.weight(1f),
                                    enabled = !isProcessAlive,
                                    onClick = {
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
                                    }
                                ) {
                                    Text("Android ARM64 Guest")
                                }
                            } else {
                                OutlinedButton(
                                    modifier = Modifier.weight(1f),
                                    enabled = !isProcessAlive,
                                    onClick = { selectedOs = GuestOsType.UBUNTU }
                                ) {
                                    Text("Ubuntu Server 24.04")
                                }
                                Button(
                                    modifier = Modifier.weight(1f),
                                    onClick = {}
                                ) {
                                    Text("Android ARM64 Guest")
                                }
                            }
                        }

                        Spacer(modifier = Modifier.height(8.dp))
                        Text(
                            text = "Host ABI: $runtimeAbi (${if (is64BitHost) "64-bit" else "32-bit"}, ABIs=${vmEngine.getSupportedAbisSummary()})",
                            style = MaterialTheme.typography.bodySmall,
                            fontFamily = FontFamily.Monospace
                        )
                        Text(
                            text = binaryText,
                            style = MaterialTheme.typography.bodySmall,
                            fontFamily = FontFamily.Monospace
                        )

                        if (selectedOs == GuestOsType.UBUNTU) {
                            Text(
                                text = diskText,
                                style = MaterialTheme.typography.bodySmall,
                                fontFamily = FontFamily.Monospace
                            )
                            Text(
                                text = processText,
                                style = MaterialTheme.typography.bodySmall,
                                fontFamily = FontFamily.Monospace
                            )
                            Spacer(modifier = Modifier.height(12.dp))

                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                val buildUbuntuConfig = { diskPath: String ->
                                    val hasBios = File(biosPath).exists() && File(biosPath).length() >= 1024L * 1024L
                                    val hasKernel = File(kernelPath).exists() && File(initrdPath).exists()
                                    val seedPath = try {
                                        val seed = cloudInitGenerator.ensureSeedIso()
                                        appendLog(
                                            "[CLOUD-INIT] CIDATA seed ready (${seed.isoSizeBytes} B) -> login: user='${seed.username}' pass='${seed.password}'"
                                        )
                                        seed.isoPath
                                    } catch (e: Exception) {
                                        appendLog("Failed creating cloud-init seed ISO: ${e.message}", isError = true)
                                        null
                                    }
                                    Triple(hasBios, hasKernel, seedPath)
                                }
                                Button(
                                    enabled = !isProcessAlive && !isImporting && !isDownloading,
                                    onClick = {
                                        val resolved = diskManager.resolveActiveDisk()
                                        diskStatus = resolved
                                        when (resolved) {
                                            DiskStatus.Missing -> {
                                                appendLog(
                                                    "Guest disk image not found. Tap 'Download Ubuntu ARM64' or 'Import Ubuntu Disk' first.",
                                                    isError = true
                                                )
                                            }
                                            is DiskStatus.Invalid -> {
                                                appendLog(
                                                    "Cannot start VM: disk image '${resolved.displayName}' is invalid (${resolved.reason}).",
                                                    isError = true
                                                )
                                            }
                                            is DiskStatus.Ready -> {
                                                workerExecutor.execute {
                                                    val (hasBios, hasKernel, seedPath) = buildUbuntuConfig(resolved.path)
                                                    if (!hasBios && !hasKernel) {
                                                        appendLog(
                                                            "Cannot boot Ubuntu ARM64: missing UEFI firmware (edk2-aarch64-code.fd) and kernel/initrd.",
                                                            isError = true
                                                        )
                                                        return@execute
                                                    }
                                                    vmEngine.startVirtualMachine(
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
                                                }
                                            }
                                        }
                                    }
                                ) {
                                    Text("Start VM")
                                }
                                Button(
                                    enabled = isProcessAlive,
                                    onClick = {
                                        workerExecutor.execute {
                                            vmEngine.stopVirtualMachine(listener = listener)
                                        }
                                    }
                                ) {
                                    Text("Stop VM")
                                }
                                OutlinedButton(
                                    enabled = isProcessAlive && !isImporting && !isDownloading,
                                    onClick = {
                                        val resolved = diskManager.resolveActiveDisk()
                                        if (resolved is DiskStatus.Ready) {
                                            workerExecutor.execute {
                                                val (hasBios, hasKernel, seedPath) = buildUbuntuConfig(resolved.path)
                                                vmEngine.restartVirtualMachine(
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
                                            }
                                        }
                                    }
                                ) {
                                    Text("Restart VM")
                                }
                                OutlinedButton(
                                    enabled = isProcessAlive,
                                    onClick = {
                                        workerExecutor.execute {
                                            val status = vmEngine.sendQmpCommand("query-status")
                                            val stillAlive = vmEngine.isRunning()
                                            runOnUiThread {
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
                                ) {
                                    Text("QMP Status")
                                }
                            }

                            Spacer(modifier = Modifier.height(8.dp))
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                OutlinedButton(
                                    enabled = !isProcessAlive && !isImporting && !isDownloading,
                                    onClick = { importPickerLauncher.launch(arrayOf("*/*")) }
                                ) {
                                    Text("Import Ubuntu Disk")
                                }
                                Button(
                                    enabled = !isProcessAlive && !isImporting && !isDownloading,
                                    onClick = { startUbuntuDownload() }
                                ) {
                                    Text("Download Ubuntu ARM64")
                                }
                                if (isImporting) {
                                    TextButton(onClick = { importCancelled.set(true) }) {
                                        Text("Cancel")
                                    }
                                }
                                if (isDownloading) {
                                    OutlinedButton(onClick = { downloadPauseRequested.set(true) }) {
                                        Text("Pause")
                                    }
                                    TextButton(onClick = { downloadCancelRequested.set(true) }) {
                                        Text("Cancel")
                                    }
                                } else if (pendingDownload != null) {
                                    TextButton(onClick = {
                                        downloadManager.discardPendingDownload()
                                        pendingDownload = null
                                        appendLog("[DOWNLOAD] Discarded partial download.")
                                    }) {
                                        Text("Discard Partial")
                                    }
                                }
                            }
                        } else {
                            // Android Guest Profile UI (scrollable so SurfaceView, buttons, and UART logs fit on all screens)
                            Column(
                                modifier = Modifier
                                    .weight(1f)
                                    .fillMaxWidth()
                                    .verticalScroll(rememberScrollState())
                            ) {
                            val readinessText = when {
                                isDownloading -> "Downloading Android system file..."
                                isVerifyingAndroidFiles || isImporting -> "Verifying Android file compatibility..."
                                else -> androidReadiness?.summary ?: "Checking Android guest files..."
                            }
                            Text(
                                text = "Android Status: $readinessText",
                                style = MaterialTheme.typography.bodySmall,
                                fontFamily = FontFamily.Monospace,
                                color = when {
                                    lifecycleState == VmLifecycleState.ERROR || androidReadiness?.state == AndroidReadinessState.INCOMPATIBLE_FILES ->
                                        MaterialTheme.colorScheme.error
                                    androidReadiness?.state == AndroidReadinessState.READY_TO_BOOT ->
                                        MaterialTheme.colorScheme.primary
                                    else -> MaterialTheme.colorScheme.onSurface
                                }
                            )
                            Text(
                                text = "Boot Profile: ${androidReadiness?.bootProfile?.displayName ?: "Checking..."}",
                                style = MaterialTheme.typography.bodySmall,
                                fontFamily = FontFamily.Monospace
                            )
                            val displayLine = if (displayStats.connected && displayStats.framesRendered > 0L) {
                                "LIVE (${displayStats.guestWidth}x${displayStats.guestHeight}, ${displayStats.fps} FPS)"
                            } else {
                                "NO FRAMEBUFFER (${displayStats.lastError ?: "IDLE"})"
                            }
                            Text(
                                text = "Lifecycle: ${lifecycleState.name} | Stage: ${bootStage.name} | Display: $displayLine | $processText",
                                style = MaterialTheme.typography.bodySmall,
                                fontFamily = FontFamily.Monospace,
                                color = when (lifecycleState) {
                                    VmLifecycleState.RUNNING -> MaterialTheme.colorScheme.primary
                                    VmLifecycleState.BOOTING, VmLifecycleState.PREPARING, VmLifecycleState.VERIFYING_FILES ->
                                        MaterialTheme.colorScheme.tertiary
                                    VmLifecycleState.ERROR -> MaterialTheme.colorScheme.error
                                    else -> MaterialTheme.colorScheme.onSurfaceVariant
                                }
                            )
                            if (lifecycleState == VmLifecycleState.ERROR && lifecycleDetail.isNotBlank()) {
                                Text(
                                    text = "Boot Failure: $lifecycleDetail",
                                    style = MaterialTheme.typography.bodySmall,
                                    fontFamily = FontFamily.Monospace,
                                    color = MaterialTheme.colorScheme.error
                                )
                            }
                            Text(
                                text = if (androidHostCompat.canLaunch) {
                                    "[HOST CHECK] ${androidHostCompat.reason}"
                                } else {
                                    "[COMPATIBILITY WARNING] ${androidHostCompat.reason}"
                                },
                                style = MaterialTheme.typography.bodySmall,
                                fontFamily = FontFamily.Monospace,
                                color = if (androidHostCompat.canLaunch) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error
                            )
                            fun compLine(label: String, st: com.droidforge.virtualphone.vm.AndroidComponentStatus?, uninitText: String = "MISSING"): String {
                                if (st == null || !st.exists) return "$label: $uninitText"
                                return if (st.valid) {
                                    "$label: VERIFIED (${st.detectedFormat}, ${DiskImageManager.formatBytes(st.sizeBytes)})"
                                } else {
                                    "$label: INCOMPATIBLE (${st.validationError ?: st.detectedFormat})"
                                }
                            }
                            if (androidReadiness?.bootProfile == AndroidBootProfile.UEFI_DISK || androidReadiness?.uefiSystemDisk?.exists == true) {
                                Text(
                                    text = compLine("UEFI Disk", androidReadiness?.uefiSystemDisk, "MISSING (${AndroidGuestManager.UEFI_SYSTEM_DISK_FILENAME})"),
                                    style = MaterialTheme.typography.bodySmall,
                                    fontFamily = FontFamily.Monospace
                                )
                                Text(
                                    text = compLine("EFI Vars", androidReadiness?.efiVars, "OPTIONAL (${AndroidGuestManager.EFI_VARS_FILENAME})"),
                                    style = MaterialTheme.typography.bodySmall,
                                    fontFamily = FontFamily.Monospace
                                )
                            }
                            Text(
                                text = compLine("Kernel", androidReadiness?.kernel, "MISSING (${AndroidGuestManager.KERNEL_FILENAME})"),
                                style = MaterialTheme.typography.bodySmall,
                                fontFamily = FontFamily.Monospace
                            )
                            Text(
                                text = compLine("System", androidReadiness?.systemDisk, "MISSING (${AndroidGuestManager.SYSTEM_DISK_FILENAME})"),
                                style = MaterialTheme.typography.bodySmall,
                                fontFamily = FontFamily.Monospace
                            )
                            Text(
                                text = compLine("Ramdisk", androidReadiness?.initrd, "OPTIONAL (absent)"),
                                style = MaterialTheme.typography.bodySmall,
                                fontFamily = FontFamily.Monospace
                            )
                            Text(
                                text = compLine("Userdata", androidReadiness?.userdataDisk, "NOT INITIALIZED"),
                                style = MaterialTheme.typography.bodySmall,
                                fontFamily = FontFamily.Monospace
                            )
                            if (androidReadiness != null && androidReadiness!!.missingFiles.isNotEmpty()) {
                                Text(
                                    text = "Missing: ${androidReadiness!!.missingFiles.joinToString(", ")}",
                                    style = MaterialTheme.typography.bodySmall,
                                    fontFamily = FontFamily.Monospace,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                            Spacer(modifier = Modifier.height(8.dp))

                            // Real-time Android Guest Graphical Display
                            Card(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(280.dp),
                                shape = RoundedCornerShape(12.dp),
                                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)
                            ) {
                                Box(modifier = Modifier.fillMaxSize()) {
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
                                                    displayBridge.handleTouchEvent(event, v.width, v.height)
                                                }
                                            }
                                        },
                                        modifier = Modifier.fillMaxSize()
                                    )
                                    Row(
                                        modifier = Modifier
                                            .align(Alignment.TopEnd)
                                            .background(Color.Black.copy(alpha = 0.72f), RoundedCornerShape(bottomStart = 8.dp))
                                            .padding(horizontal = 8.dp, vertical = 4.dp),
                                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                                    ) {
                                        Text(
                                            text = if (displayStats.connected) {
                                                "LIVE (${displayStats.fps} FPS · ${displayStats.inputPath})"
                                            } else {
                                                "NO FRAMEBUFFER (${displayStats.lastError ?: "IDLE"})"
                                            },
                                            style = MaterialTheme.typography.labelSmall,
                                            color = if (displayStats.connected) Color.Green else Color.Yellow,
                                            fontFamily = FontFamily.Monospace
                                        )
                                        if (displayStats.guestWidth > 0 && displayStats.connected) {
                                            Text(
                                                text = "${displayStats.guestWidth}x${displayStats.guestHeight}",
                                                style = MaterialTheme.typography.labelSmall,
                                                color = Color.White,
                                                fontFamily = FontFamily.Monospace
                                            )
                                        }
                                    }
                                }
                            }

                            Spacer(modifier = Modifier.height(8.dp))

                            // Hardware Navigation Buttons (Single input path: RFB if connected, else QMP)
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                OutlinedButton(
                                    enabled = isProcessAlive,
                                    onClick = { displayBridge.pressBack() },
                                    modifier = Modifier.weight(1f),
                                    contentPadding = PaddingValues(horizontal = 4.dp, vertical = 2.dp)
                                ) {
                                    Text("◀ BACK", style = MaterialTheme.typography.labelSmall)
                                }
                                Button(
                                    enabled = isProcessAlive,
                                    onClick = { displayBridge.pressHome() },
                                    modifier = Modifier.weight(1f),
                                    contentPadding = PaddingValues(horizontal = 4.dp, vertical = 2.dp)
                                ) {
                                    Text("⌂ HOME", style = MaterialTheme.typography.labelSmall)
                                }
                                OutlinedButton(
                                    enabled = isProcessAlive,
                                    onClick = { displayBridge.pressMenu() },
                                    modifier = Modifier.weight(1f),
                                    contentPadding = PaddingValues(horizontal = 4.dp, vertical = 2.dp)
                                ) {
                                    Text("▢ RECENTS", style = MaterialTheme.typography.labelSmall)
                                }
                                OutlinedButton(
                                    enabled = isProcessAlive,
                                    onClick = { displayBridge.pressPower() },
                                    modifier = Modifier.weight(1f),
                                    contentPadding = PaddingValues(horizontal = 4.dp, vertical = 2.dp)
                                ) {
                                    Text("⚡ PWR", style = MaterialTheme.typography.labelSmall)
                                }
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                OutlinedButton(
                                    enabled = isProcessAlive,
                                    onClick = { displayBridge.pressVolumeDown() },
                                    modifier = Modifier.weight(1f),
                                    contentPadding = PaddingValues(horizontal = 4.dp, vertical = 2.dp)
                                ) {
                                    Text("🔉 VOL-", style = MaterialTheme.typography.labelSmall)
                                }
                                OutlinedButton(
                                    enabled = isProcessAlive,
                                    onClick = { displayBridge.pressVolumeUp() },
                                    modifier = Modifier.weight(1f),
                                    contentPadding = PaddingValues(horizontal = 4.dp, vertical = 2.dp)
                                ) {
                                    Text("🔊 VOL+", style = MaterialTheme.typography.labelSmall)
                                }
                            }

                            Spacer(modifier = Modifier.height(6.dp))
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                OutlinedTextField(
                                    value = androidTextInput,
                                    onValueChange = { androidTextInput = it },
                                    modifier = Modifier.weight(1f),
                                    label = { Text("Keyboard Text Input") },
                                    singleLine = true
                                )
                                OutlinedButton(
                                    enabled = isProcessAlive && androidTextInput.isNotEmpty(),
                                    onClick = {
                                        val payload = androidTextInput
                                        androidTextInput = ""
                                        displayBridge.sendTextInput(payload)
                                        appendLog("[INPUT] Sent ${payload.length} chars via single input route (${displayStats.inputPath})")
                                    }
                                ) {
                                    Text("Type")
                                }
                            }

                            Spacer(modifier = Modifier.height(10.dp))

                            // VM Hardware & Storage Parameters
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                                verticalArrangement = Arrangement.spacedBy(4.dp)
                            ) {
                                listOf(2, 4, 6).forEach { cores ->
                                    FilterChip(
                                        selected = selectedCores == cores,
                                        enabled = !isProcessAlive,
                                        onClick = {
                                            selectedCores = cores
                                            uiPrefs.edit().putInt("cpu_cores", cores).apply()
                                        },
                                        label = { Text("${cores} vCPU") }
                                    )
                                }
                                if (is64BitHost) {
                                    listOf(2048, 3072, 4096).forEach { ramOpt ->
                                        val fitsHost = androidHostCompat.totalHostRamMb <= 0L || ramOpt < androidHostCompat.totalHostRamMb
                                        FilterChip(
                                            selected = selectedRamMb == ramOpt,
                                            enabled = !isProcessAlive && fitsHost,
                                            onClick = {
                                                selectedRamMb = ramOpt
                                                uiPrefs.edit().putInt("ram_mb", ramOpt).apply()
                                            },
                                            label = { Text("${ramOpt}MB") }
                                        )
                                    }
                                }
                                listOf(4, 8, 16).forEach { gbOpt ->
                                    FilterChip(
                                        selected = selectedUserdataGb == gbOpt,
                                        enabled = !isProcessAlive,
                                        onClick = {
                                            selectedUserdataGb = gbOpt
                                            uiPrefs.edit().putInt("userdata_gb", gbOpt).apply()
                                        },
                                        label = { Text("Data ${gbOpt}GB") }
                                    )
                                }
                            }

                            Spacer(modifier = Modifier.height(6.dp))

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
                                        enableVirtioGpu = true,
                                        enableVirtioInput = true
                                    )
                                )
                            }

                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Button(
                                    enabled = androidHostCompat.canLaunch && !isProcessAlive && !isImporting && !isDownloading && (androidReadiness?.isBootable == true),
                                    onClick = {
                                        val vmCfg = buildAndroidVmConfig()
                                        workerExecutor.execute {
                                            appendLog("[ANDROID] Launching ${vmCfg.androidConfig?.bootProfile?.displayName} (${vmCfg.cpuCores} vCPU, ${vmCfg.ramMb}M RAM) via QEMU virt...")
                                            vmEngine.startVirtualMachine(vmCfg, listener)
                                        }
                                    }
                                ) {
                                    Text(if (androidHostCompat.canLaunch) "Start VM" else "Start VM (Unsupported)")
                                }
                                Button(
                                    enabled = isProcessAlive,
                                    onClick = {
                                        workerExecutor.execute {
                                            vmEngine.stopVirtualMachine(listener = listener)
                                        }
                                    }
                                ) {
                                    Text("Stop VM")
                                }
                                OutlinedButton(
                                    enabled = androidHostCompat.canLaunch && isProcessAlive && !isImporting && !isDownloading,
                                    onClick = {
                                        val vmCfg = buildAndroidVmConfig()
                                        workerExecutor.execute {
                                            displayBridge.stop()
                                            appendLog("[ANDROID] Restarting Android ARM64 VM...")
                                            vmEngine.restartVirtualMachine(vmCfg, listener)
                                        }
                                    }
                                ) {
                                    Text("Restart VM")
                                }
                                OutlinedButton(
                                    enabled = isProcessAlive,
                                    onClick = {
                                        workerExecutor.execute {
                                            val status = vmEngine.sendQmpCommand("query-status")
                                            val stillAlive = vmEngine.isRunning()
                                            runOnUiThread {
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
                                    Text("QMP Status")
                                }
                            }

                            Spacer(modifier = Modifier.height(8.dp))
                            // Virtual Phone Guest App Installer & Launcher (ADB over 127.0.0.1:5555 inside guest)
                            Card(
                                modifier = Modifier.fillMaxWidth(),
                                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f))
                            ) {
                                Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Text(
                                        text = "Virtual Phone Apps (In-Guest ADB 127.0.0.1:5555)",
                                        style = MaterialTheme.typography.titleSmall
                                    )
                                    Text(
                                        text = adbStatus.detail,
                                        style = MaterialTheme.typography.bodySmall,
                                        fontFamily = FontFamily.Monospace,
                                        color = if (adbStatus.bootCompleted) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                    FlowRow(
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        verticalArrangement = Arrangement.spacedBy(6.dp)
                                    ) {
                                        Button(
                                            enabled = isProcessAlive && isGuestRunning && !isInstallingApk && !isImporting && !isDownloading,
                                            onClick = { guestApkPickerLauncher.launch(arrayOf("application/vnd.android.package-archive", "*/*")) }
                                        ) {
                                            Text(if (isInstallingApk) "Installing in VM..." else "Install APK Inside Guest VM")
                                        }
                                        OutlinedButton(
                                            enabled = isProcessAlive && !isQueryingAdb,
                                            onClick = {
                                                isQueryingAdb = true
                                                workerExecutor.execute {
                                                    val st = guestAdbClient.probeGuestStatus()
                                                    runOnUiThread {
                                                        isQueryingAdb = false
                                                        adbStatus = st
                                                        appendLog("[ADB] ${st.detail}", isError = !st.connected)
                                                    }
                                                }
                                            }
                                        ) {
                                            Text(if (isQueryingAdb) "Probing ADB..." else "Connect ADB / Refresh Apps")
                                        }
                                    }
                                    if (adbStatus.installedPackages.isNotEmpty()) {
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
                                                    enabled = isProcessAlive && adbStatus.bootCompleted,
                                                    onClick = {
                                                        workerExecutor.execute {
                                                            val (ok, msg) = guestAdbClient.launchGuestPackage(pkg)
                                                            appendLog(if (ok) "[ADB] $msg" else "[ADB ERR] $msg", isError = !ok)
                                                        }
                                                    },
                                                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 2.dp)
                                                ) {
                                                    Text("Launch", style = MaterialTheme.typography.labelSmall)
                                                }
                                            }
                                        }
                                    }
                                }
                            }

                            Spacer(modifier = Modifier.height(8.dp))
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                Button(
                                    enabled = !isProcessAlive && !isImporting && !isDownloading,
                                    onClick = { androidBundlePickerLauncher.launch(arrayOf("*/*")) }
                                ) {
                                    Text("Import Android Guest Bundle")
                                }
                                Button(
                                    enabled = !isProcessAlive && !isImporting && !isDownloading,
                                    onClick = { showVerifiedBundleDialog = true }
                                ) {
                                    Text("Download Android Guest Bundle")
                                }
                                OutlinedButton(
                                    enabled = !isProcessAlive && !isImporting && !isDownloading,
                                    onClick = { showAndroidDownloadDialog = true }
                                ) {
                                    Text("Download Verified File (HTTPS)")
                                }
                                if (isDownloading) {
                                    OutlinedButton(onClick = { downloadPauseRequested.set(true) }) {
                                        Text("Pause")
                                    }
                                    TextButton(onClick = { downloadCancelRequested.set(true) }) {
                                        Text("Cancel")
                                    }
                                }
                                OutlinedButton(
                                    enabled = !isProcessAlive && !isInitializingUserdata,
                                    onClick = {
                                        isInitializingUserdata = true
                                        lifecycleState = VmLifecycleState.PREPARING
                                        val sizeGb = selectedUserdataGb
                                        appendLog("[ANDROID] Checking/formatting ${sizeGb}GB persistent QCOW2 userdata...")
                                        workerExecutor.execute {
                                            val (ok, msg) = androidGuestManager.initUserdataDisk(vmEngine, sizeGb)
                                            val report = androidGuestManager.evaluateReadiness()
                                            runOnUiThread {
                                                isInitializingUserdata = false
                                                androidReadiness = report
                                                syncLifecycleFromReadiness(report)
                                                appendLog(if (ok) "[ANDROID] $msg" else "[ANDROID ERR] $msg", isError = !ok)
                                            }
                                        }
                                    }
                                ) {
                                    Text(if (isInitializingUserdata) "Formatting..." else "Initialize Userdata (${selectedUserdataGb}GB)")
                                }
                                OutlinedButton(
                                    enabled = !isProcessAlive && !isVerifyingAndroidFiles,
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
                                            }
                                        }
                                    }
                                ) {
                                    Text("Verify Compatibility")
                                }
                            }

                            Spacer(modifier = Modifier.height(8.dp))
                            Text(
                                text = "Individual Component Importers (SAF):",
                                style = MaterialTheme.typography.bodySmall,
                                fontFamily = FontFamily.Monospace
                            )
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                OutlinedButton(
                                    enabled = !isProcessAlive && !isImporting,
                                    onClick = {
                                        pendingImportType = AndroidComponentType.KERNEL
                                        androidImportPickerLauncher.launch(arrayOf("*/*"))
                                    }
                                ) {
                                    Text("Import Kernel (Image)")
                                }
                                OutlinedButton(
                                    enabled = !isProcessAlive && !isImporting,
                                    onClick = {
                                        pendingImportType = AndroidComponentType.SYSTEM
                                        androidImportPickerLauncher.launch(arrayOf("*/*"))
                                    }
                                ) {
                                    Text("Import System (system.img)")
                                }
                                OutlinedButton(
                                    enabled = !isProcessAlive && !isImporting,
                                    onClick = {
                                        pendingImportType = AndroidComponentType.INITRD
                                        androidImportPickerLauncher.launch(arrayOf("*/*"))
                                    }
                                ) {
                                    Text("Import Ramdisk")
                                }
                                OutlinedButton(
                                    enabled = !isProcessAlive && !isImporting,
                                    onClick = {
                                        pendingImportType = AndroidComponentType.VENDOR
                                        androidImportPickerLauncher.launch(arrayOf("*/*"))
                                    }
                                ) {
                                    Text("Import Vendor")
                                }
                                OutlinedButton(
                                    enabled = !isProcessAlive && !isImporting,
                                    onClick = {
                                        pendingImportType = AndroidComponentType.DTB
                                        androidImportPickerLauncher.launch(arrayOf("*/*"))
                                    }
                                ) {
                                    Text("Import DTB")
                                }
                            }
                            }

                            if (showAndroidDownloadDialog) {
                                AlertDialog(
                                    onDismissRequest = { showAndroidDownloadDialog = false },
                                    title = { Text("Download Verified Android File") },
                                    text = {
                                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                            Text(
                                                text = "Requires QEMU virt-compatible ARM64 artifacts (e.g. AOSP GKI android14-6.1 Image + Cuttlefish/VirtIO system.img). Raw Image & raw/qcow2 disks only (not sparse or boot.img).",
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
                                                            is AndroidBundleDownloadOutcome.Completed ->
                                                                appendLog("[ANDROID DL OK] ${outcome.componentType.fileName} (${outcome.detectedFormat}, sha256=${outcome.actualSha256.take(16)}...)")
                                                            is AndroidBundleDownloadOutcome.BundleCompleted ->
                                                                appendLog("[ANDROID BUNDLE OK] ${outcome.imported.joinToString { it.second }} (sha256=${outcome.actualSha256.take(16)}...)")
                                                            is AndroidBundleDownloadOutcome.Paused ->
                                                                appendLog("[ANDROID DL] Paused at ${DiskImageManager.formatBytes(outcome.bytesDownloaded)}")
                                                            AndroidBundleDownloadOutcome.Cancelled ->
                                                                appendLog("[ANDROID DL] Cancelled.")
                                                            is AndroidBundleDownloadOutcome.Failed ->
                                                                appendLog("[ANDROID DL ERR] ${outcome.reason}", isError = true)
                                                        }
                                                    }
                                                }
                                            }
                                        ) {
                                            Text("Download & Verify")
                                        }
                                    },
                                    dismissButton = {
                                        TextButton(onClick = { showAndroidDownloadDialog = false }) {
                                            Text("Close")
                                        }
                                    }
                                )
                            }

                            if (showVerifiedBundleDialog) {
                                val (storageAdequate, storageCheckMsg) = androidGuestManager.checkDownloadStorageAdequate()
                                AlertDialog(
                                    onDismissRequest = { showVerifiedBundleDialog = false },
                                    title = { Text("Download LineageOS 24.0 ARM64 Bundle") },
                                    text = {
                                        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                            Text(
                                                text = "Source: ${AndroidGuestManager.LINEAGE_QEMU_VERSION}",
                                                style = MaterialTheme.typography.bodySmall
                                            )
                                            Text(
                                                text = "URL: ${AndroidGuestManager.LINEAGE_QEMU_BUNDLE_URL}",
                                                style = MaterialTheme.typography.bodySmall,
                                                fontFamily = FontFamily.Monospace
                                            )
                                            Text(
                                                text = "Size: ${DiskImageManager.formatBytes(AndroidGuestManager.LINEAGE_QEMU_BUNDLE_SIZE_BYTES)} ZIP -> ${DiskImageManager.formatBytes(AndroidGuestManager.LINEAGE_QEMU_BUNDLE_UNCOMPRESSED_BYTES)} extracted (vda.qcow2 + efi_vars.fd + vdb.qcow2). Peak space needed: ~3.4 GB.",
                                                style = MaterialTheme.typography.bodySmall
                                            )
                                            Text(
                                                text = storageCheckMsg,
                                                style = MaterialTheme.typography.bodySmall,
                                                color = if (storageAdequate) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.error
                                            )
                                            Text(
                                                text = "SHA-256: ${AndroidGuestManager.LINEAGE_QEMU_BUNDLE_SHA256}",
                                                style = MaterialTheme.typography.bodySmall,
                                                fontFamily = FontFamily.Monospace
                                            )
                                            if (!is64BitHost) {
                                                Text(
                                                    text = "Warning: Host ABI is armeabi-v7a (32-bit userspace). QEMU caps RAM at 768 MB & tcg,thread=single, whereas LineageOS 24.0 ARM64 requires >= 2048 MB RAM (arm64-v8a). Expect OOM or stalled boot on ARM32.",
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
                                                appendLog("[ANDROID BUNDLE] Downloading ${AndroidGuestManager.LINEAGE_QEMU_VERSION} from ${AndroidGuestManager.LINEAGE_QEMU_BUNDLE_URL}")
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
                                                            is AndroidBundleDownloadOutcome.BundleCompleted ->
                                                                appendLog("[ANDROID BUNDLE OK] Extracted ${outcome.imported.joinToString { it.second }} (sha256=${outcome.actualSha256.take(16)}...)")
                                                            is AndroidBundleDownloadOutcome.Completed ->
                                                                appendLog("[ANDROID BUNDLE OK] ${outcome.componentType.fileName} (${outcome.detectedFormat})")
                                                            is AndroidBundleDownloadOutcome.Paused ->
                                                                appendLog("[ANDROID BUNDLE] Paused at ${DiskImageManager.formatBytes(outcome.bytesDownloaded)} (resumable)")
                                                            AndroidBundleDownloadOutcome.Cancelled ->
                                                                appendLog("[ANDROID BUNDLE] Cancelled & partial removed.")
                                                            is AndroidBundleDownloadOutcome.Failed ->
                                                                appendLog("[ANDROID BUNDLE ERR] ${outcome.reason}", isError = true)
                                                        }
                                                    }
                                                }
                                            }
                                        ) {
                                            Text("Start Download")
                                        }
                                    },
                                    dismissButton = {
                                        TextButton(onClick = { showVerifiedBundleDialog = false }) {
                                            Text("Cancel")
                                        }
                                    }
                                )
                            }
                        }

                        if (isDownloading) {
                            Spacer(modifier = Modifier.height(8.dp))
                            val p = downloadProgress
                            if (p.totalBytes > 0L && (p.phase == DownloadPhase.DOWNLOADING || p.phase == DownloadPhase.VERIFYING_SHA256)) {
                                val fraction = (p.bytesDownloaded.toFloat() / p.totalBytes.toFloat()).coerceIn(0f, 1f)
                                LinearProgressIndicator(
                                    progress = { fraction },
                                    modifier = Modifier.fillMaxWidth()
                                )
                                Spacer(modifier = Modifier.height(4.dp))
                                val statusLine = if (p.phase == DownloadPhase.VERIFYING_SHA256) {
                                    "Verifying SHA-256: ${DiskImageManager.formatBytes(p.bytesDownloaded)} / ${DiskImageManager.formatBytes(p.totalBytes)} (${(fraction * 100).toInt()}%)"
                                } else {
                                    val speedStr = if (p.speedBytesPerSec > 0L) "${DiskImageManager.formatBytes(p.speedBytesPerSec)}/s" else "--"
                                    val etaStr = UbuntuDownloadManager.formatDuration(p.etaSeconds)
                                    "${DiskImageManager.formatBytes(p.bytesDownloaded)} / ${DiskImageManager.formatBytes(p.totalBytes)} (${(fraction * 100).toInt()}%) | $speedStr | ETA $etaStr"
                                }
                                Text(
                                    text = statusLine,
                                    style = MaterialTheme.typography.bodySmall,
                                    fontFamily = FontFamily.Monospace
                                )
                            } else {
                                LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                                Spacer(modifier = Modifier.height(4.dp))
                                Text(
                                    text = when (p.phase) {
                                        DownloadPhase.FETCHING_METADATA -> "Fetching Canonical SHA256SUMS and file metadata..."
                                        DownloadPhase.DOWNLOADING -> "Downloading: ${DiskImageManager.formatBytes(p.bytesDownloaded)}"
                                        DownloadPhase.VERIFYING_SHA256 -> "Verifying SHA-256..."
                                        DownloadPhase.VERIFYING_QCOW2 -> "Verifying binary QCOW2 header..."
                                    },
                                    style = MaterialTheme.typography.bodySmall,
                                    fontFamily = FontFamily.Monospace
                                )
                            }
                        }

                        if (isImporting) {
                            Spacer(modifier = Modifier.height(8.dp))
                            if (importTotalBytes > 0L) {
                                val fraction = (importCopiedBytes.toFloat() / importTotalBytes.toFloat()).coerceIn(0f, 1f)
                                LinearProgressIndicator(
                                    progress = { fraction },
                                    modifier = Modifier.fillMaxWidth()
                                )
                                Spacer(modifier = Modifier.height(4.dp))
                                Text(
                                    text = "Copying $importFileName: ${DiskImageManager.formatBytes(importCopiedBytes)} / ${DiskImageManager.formatBytes(importTotalBytes)} (${(fraction * 100).toInt()}%)",
                                    style = MaterialTheme.typography.bodySmall,
                                    fontFamily = FontFamily.Monospace
                                )
                            } else {
                                LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                                Spacer(modifier = Modifier.height(4.dp))
                                Text(
                                    text = "Copying $importFileName: ${DiskImageManager.formatBytes(importCopiedBytes)}",
                                    style = MaterialTheme.typography.bodySmall,
                                    fontFamily = FontFamily.Monospace
                                )
                            }
                        }

                        Spacer(modifier = Modifier.height(12.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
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
                            ) {
                                Text("Send")
                            }
                        }

                        Spacer(modifier = Modifier.height(8.dp))
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = if (copyLogStatus.isNotBlank()) "Diagnostic Log ($copyLogStatus)" else "Diagnostic Log (${logs.size})",
                                style = MaterialTheme.typography.labelMedium,
                                fontFamily = FontFamily.Monospace
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                TextButton(
                                    enabled = logs.isNotEmpty(),
                                    onClick = {
                                        try {
                                            val cm = getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                                            val text = logs.asReversed().joinToString("\n")
                                            cm?.setPrimaryClip(ClipData.newPlainText("DroidForge Diagnostic Log", text))
                                            copyLogStatus = "Copied ${logs.size} lines"
                                        } catch (t: Throwable) {
                                            copyLogStatus = "Copy failed"
                                        }
                                    }
                                ) {
                                    Text("Copy Log")
                                }
                                TextButton(
                                    enabled = logs.isNotEmpty(),
                                    onClick = {
                                        logs.clear()
                                        copyLogStatus = ""
                                    }
                                ) {
                                    Text("Clear")
                                }
                            }
                        }
                        val logsModifier = if (selectedOs == GuestOsType.UBUNTU) {
                            Modifier.weight(1f).fillMaxWidth()
                        } else {
                            Modifier.height(150.dp).fillMaxWidth()
                        }
                        LazyColumn(modifier = logsModifier) {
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

    override fun onDestroy() {
        super.onDestroy()
        importCancelled.set(true)
        // Pause download cleanly so partial file remains resumable after app close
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
