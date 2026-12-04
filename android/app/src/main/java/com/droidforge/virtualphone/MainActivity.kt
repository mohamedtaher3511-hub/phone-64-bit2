package com.droidforge.virtualphone

import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import com.droidforge.virtualphone.vm.DiskImageManager
import com.droidforge.virtualphone.vm.DiskImportListener
import com.droidforge.virtualphone.vm.DiskStatus
import com.droidforge.virtualphone.vm.GuestVmEngine
import com.droidforge.virtualphone.vm.QemuBinaryStatus
import com.droidforge.virtualphone.vm.VmEventListener
import com.droidforge.virtualphone.vm.VmLaunchConfig
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

class MainActivity : ComponentActivity() {
    private lateinit var vmEngine: GuestVmEngine
    private lateinit var diskManager: DiskImageManager
    private val workerExecutor = Executors.newCachedThreadPool()
    private val importCancelled = AtomicBoolean(false)

    private fun extractAssetIfNeeded(assetPath: String, destFile: File) {
        if (destFile.exists()) return
        try {
            assets.open(assetPath).use { input ->
                destFile.outputStream().use { output ->
                    input.copyTo(output)
                }
            }
        } catch (_: Exception) {
            // Optional asset may not be bundled in non-UEFI builds
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        vmEngine = GuestVmEngine(applicationContext)
        diskManager = DiskImageManager(applicationContext)
        extractAssetIfNeeded("qemu/edk2-aarch64-code.fd", File(filesDir, "edk2-aarch64-code.fd"))
        enableEdgeToEdge()

        setContent {
            MaterialTheme {
                var isRunning by remember { mutableStateOf(false) }
                var activePid by remember { mutableIntStateOf(-1) }
                var uartInput by remember { mutableStateOf("") }
                val logs = remember { mutableStateListOf<String>() }

                var binaryStatus by remember { mutableStateOf<QemuBinaryStatus>(QemuBinaryStatus.Checking) }
                var diskStatus by remember { mutableStateOf<DiskStatus>(diskManager.resolveActiveDisk()) }

                var isImporting by remember { mutableStateOf(false) }
                var importFileName by remember { mutableStateOf("") }
                var importCopiedBytes by remember { mutableLongStateOf(0L) }
                var importTotalBytes by remember { mutableLongStateOf(-1L) }

                val runtimeAbi = remember { vmEngine.getRuntimeAbi() }
                val is64BitHost = remember { vmEngine.isHost64Bit() }

                val kernelPath = File(filesDir, "vmlinuz-arm64").absolutePath
                val initrdPath = File(filesDir, "initrd-arm64").absolutePath
                val biosPath = File(filesDir, "edk2-aarch64-code.fd").absolutePath

                fun appendLog(line: String, isError: Boolean = false) {
                    runOnUiThread {
                        logs.add(0, if (isError) "[ERR] $line" else line)
                        if (logs.size > 300) logs.removeAt(logs.lastIndex)
                    }
                }

                val listener = remember {
                    object : VmEventListener {
                        override fun onOutput(line: String, isError: Boolean) {
                            appendLog(line, isError)
                        }

                        override fun onStateChanged(running: Boolean, pid: Int, exitCode: Int?) {
                            runOnUiThread {
                                isRunning = running
                                activePid = pid
                                if (!running && exitCode != null) {
                                    logs.add(0, "[QEMU] State -> STOPPED (exitCode=$exitCode)")
                                    if (logs.size > 300) logs.removeAt(logs.lastIndex)
                                }
                            }
                        }
                    }
                }

                // Real startup verification of QEMU binary execution and disk state
                LaunchedEffect(Unit) {
                    workerExecutor.execute {
                        val probed = vmEngine.probeQemuBinary()
                        val resolvedDisk = diskManager.resolveActiveDisk()
                        runOnUiThread {
                            binaryStatus = probed
                            diskStatus = resolvedDisk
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
                    }
                }

                val importPickerLauncher = rememberLauncherForActivityResult(
                    contract = ActivityResultContracts.OpenDocument()
                ) { uri: Uri? ->
                    if (uri == null) {
                        appendLog("[DISK] File selection cancelled.")
                        return@rememberLauncherForActivityResult
                    }
                    if (isRunning || isImporting) {
                        appendLog("Cannot import disk while VM is running or another import is active.", isError = true)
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

                val binaryText = when (val b = binaryStatus) {
                    QemuBinaryStatus.Checking -> "Binary (${vmEngine.getNativeQemuBinaryPath()}): CHECKING..."
                    is QemuBinaryStatus.Ready -> "Binary (${vmEngine.getNativeQemuBinaryPath()}): READY (${b.versionBanner})"
                    is QemuBinaryStatus.Failed -> "Binary (${vmEngine.getNativeQemuBinaryPath()}): FAILED (${b.reason})"
                }

                val diskText = if (isImporting) {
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
                        DiskStatus.Missing ->
                            "Disk (ubuntu-24.04-arm64.qcow2): MISSING"
                    }
                }

                Surface(modifier = Modifier.fillMaxSize()) {
                    Column(
                        modifier = Modifier
                            .systemBarsPadding()
                            .padding(16.dp)
                            .fillMaxSize()
                    ) {
                        Text("DroidForge Pro — Native QEMU 9.1", style = MaterialTheme.typography.titleLarge)
                        Spacer(modifier = Modifier.height(6.dp))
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
                        Text(
                            text = diskText,
                            style = MaterialTheme.typography.bodySmall,
                            fontFamily = FontFamily.Monospace
                        )
                        Text(
                            text = "Process: ${if (isRunning) "RUNNING (PID $activePid)" else "STOPPED"}",
                            style = MaterialTheme.typography.bodySmall,
                            fontFamily = FontFamily.Monospace
                        )
                        Spacer(modifier = Modifier.height(12.dp))

                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(
                                enabled = !isRunning && !isImporting,
                                onClick = {
                                    val resolved = diskManager.resolveActiveDisk()
                                    diskStatus = resolved
                                    when (resolved) {
                                        DiskStatus.Missing -> {
                                            appendLog(
                                                "Guest disk image not found. Tap 'Import Ubuntu Disk' to select a valid .qcow2 file.",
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
                                                vmEngine.startVirtualMachine(
                                                    VmLaunchConfig(
                                                        ramMb = if (is64BitHost) 2048 else 512,
                                                        diskPath = resolved.path,
                                                        kernelPath = if (File(kernelPath).exists()) kernelPath else null,
                                                        initrdPath = if (File(initrdPath).exists()) initrdPath else null,
                                                        biosPath = if (File(biosPath).exists()) biosPath else null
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
                                enabled = isRunning,
                                onClick = {
                                    workerExecutor.execute {
                                        vmEngine.stopVirtualMachine(listener = listener)
                                    }
                                }
                            ) {
                                Text("Stop VM")
                            }
                            OutlinedButton(
                                enabled = isRunning,
                                onClick = {
                                    workerExecutor.execute {
                                        val status = vmEngine.sendQmpCommand("query-status")
                                        val stillAlive = vmEngine.isRunning()
                                        runOnUiThread {
                                            isRunning = stillAlive
                                            if (!stillAlive) activePid = -1
                                        }
                                        appendLog("[QMP] $status", isError = status.contains("\"error\""))
                                    }
                                }
                            ) {
                                Text("QMP Status")
                            }
                        }

                        Spacer(modifier = Modifier.height(8.dp))
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            OutlinedButton(
                                enabled = !isRunning && !isImporting,
                                onClick = { importPickerLauncher.launch(arrayOf("*/*")) }
                            ) {
                                Text("Import Ubuntu Disk")
                            }
                            if (isImporting) {
                                TextButton(onClick = { importCancelled.set(true) }) {
                                    Text("Cancel")
                                }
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
                                enabled = isRunning && uartInput.isNotBlank(),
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
                                                isRunning = stillAlive
                                                if (!stillAlive) activePid = -1
                                            }
                                            appendLog("UART channel not ready or QEMU process exited.", isError = true)
                                        }
                                    }
                                }
                            ) {
                                Text("Send")
                            }
                        }

                        Spacer(modifier = Modifier.height(12.dp))
                        LazyColumn(modifier = Modifier.weight(1f).fillMaxWidth()) {
                            items(logs) { line ->
                                Text(
                                    text = line,
                                    fontFamily = FontFamily.Monospace,
                                    style = MaterialTheme.typography.bodySmall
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
        vmEngine.stopVirtualMachine(force = true)
        workerExecutor.shutdownNow()
    }
}
