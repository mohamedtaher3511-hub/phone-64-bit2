package com.droidforge.virtualphone

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import com.droidforge.virtualphone.vm.GuestVmEngine
import com.droidforge.virtualphone.vm.VmEventListener
import com.droidforge.virtualphone.vm.VmLaunchConfig
import java.io.File

class MainActivity : ComponentActivity() {
    private lateinit var vmEngine: GuestVmEngine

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
        extractAssetIfNeeded("qemu/edk2-aarch64-code.fd", File(filesDir, "edk2-aarch64-code.fd"))
        enableEdgeToEdge()

        setContent {
            MaterialTheme {
                var isRunning by remember { mutableStateOf(false) }
                var activePid by remember { mutableIntStateOf(-1) }
                var uartInput by remember { mutableStateOf("") }
                val logs = remember { mutableStateListOf<String>() }
                val qemuInstalled = remember { vmEngine.isQemuBinaryInstalled() }
                val runtimeAbi = remember { vmEngine.getRuntimeAbi() }
                val is64BitHost = remember { vmEngine.isHost64Bit() }

                val diskPath = File(filesDir, "ubuntu-24.04-arm64.qcow2").absolutePath
                val kernelPath = File(filesDir, "vmlinuz-arm64").absolutePath
                val initrdPath = File(filesDir, "initrd-arm64").absolutePath
                val biosPath = File(filesDir, "edk2-aarch64-code.fd").absolutePath

                val listener = remember {
                    object : VmEventListener {
                        override fun onOutput(line: String, isError: Boolean) {
                            runOnUiThread {
                                logs.add(0, if (isError) "[ERR] $line" else line)
                                if (logs.size > 300) logs.removeAt(logs.lastIndex)
                            }
                        }

                        override fun onStateChanged(running: Boolean, pid: Int, exitCode: Int?) {
                            runOnUiThread {
                                isRunning = running
                                activePid = pid
                                if (!running && exitCode != null) {
                                    logs.add(0, "[QEMU] State -> STOPPED (exitCode=$exitCode)")
                                }
                            }
                        }
                    }
                }

                Surface(modifier = Modifier.fillMaxSize()) {
                    Column(modifier = Modifier.padding(16.dp).fillMaxSize()) {
                        Text("DroidForge Pro — Native QEMU 9.1", style = MaterialTheme.typography.titleLarge)
                        Spacer(modifier = Modifier.height(6.dp))
                        Text(
                            text = "Host ABI: $runtimeAbi (${if (is64BitHost) "64-bit" else "32-bit"}, ABIs=${vmEngine.getSupportedAbisSummary()})",
                            style = MaterialTheme.typography.bodySmall,
                            fontFamily = FontFamily.Monospace
                        )
                        Text(
                            text = "Binary (${vmEngine.getNativeQemuBinaryPath()}): ${if (qemuInstalled) "READY" else "MISSING"}",
                            style = MaterialTheme.typography.bodySmall,
                            fontFamily = FontFamily.Monospace
                        )
                        Text(
                            text = "Disk (${File(diskPath).name}): ${if (File(diskPath).exists()) "PRESENT" else "MISSING (push guest image to filesDir)"}",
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
                                enabled = !isRunning,
                                onClick = {
                                    vmEngine.startVirtualMachine(
                                        VmLaunchConfig(
                                            ramMb = if (is64BitHost) 2048 else 512,
                                            diskPath = diskPath,
                                            kernelPath = if (File(kernelPath).exists()) kernelPath else null,
                                            initrdPath = if (File(initrdPath).exists()) initrdPath else null,
                                            biosPath = if (File(biosPath).exists()) biosPath else null
                                        ),
                                        listener
                                    )
                                }
                            ) {
                                Text("Start VM")
                            }
                            Button(
                                enabled = isRunning,
                                onClick = { vmEngine.stopVirtualMachine(listener = listener) }
                            ) {
                                Text("Stop VM")
                            }
                            OutlinedButton(
                                enabled = isRunning,
                                onClick = {
                                    val status = vmEngine.sendQmpCommand("query-status")
                                    logs.add(0, "[QMP] $status")
                                }
                            ) {
                                Text("QMP Status")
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
                                    vmEngine.sendSerialCommand(uartInput)
                                    uartInput = ""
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
        vmEngine.stopVirtualMachine(force = true)
    }
}
