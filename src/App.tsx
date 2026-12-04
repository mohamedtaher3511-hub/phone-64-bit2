/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useState } from 'react';
import { ApkBuildState, ConsoleLogLine, StudioTab, VmConfig, VmStatus } from './types/vm';
import { DEFAULT_VM_CONFIG, GUEST_OS_IMAGES } from './data/vmProfiles';
import { TopNav } from './components/TopNav';
import { DashboardView } from './components/DashboardView';
import { HardwareConfigView } from './components/HardwareConfigView';
import { GuestOsView } from './components/GuestOsView';
import { ConsoleView } from './components/ConsoleView';
import { ApkBuilderView } from './components/ApkBuilderView';
import { ArchitectureModal } from './components/ArchitectureModal';

export interface HostCapabilities {
  hostArch: string;
  hostPlatform: string;
  qemuInstalled: boolean;
  qemuBinaryPath: string | null;
  qemuVersion: string | null;
  kvmAvailable: boolean;
  androidNdkInstalled: boolean;
  vmRunning: boolean;
  vmPid: number | null;
  lastExitCode: number | null;
}

function makeTimestamp() {
  return new Date().toTimeString().slice(0, 8);
}

export default function App() {
  const [activeTab, setActiveTab] = useState<StudioTab>('dashboard');
  const [config, setConfig] = useState<VmConfig>(() => {
    try {
      const saved = localStorage.getItem('droidforge_pro_vm');
      return saved ? { ...DEFAULT_VM_CONFIG, ...JSON.parse(saved) } : DEFAULT_VM_CONFIG;
    } catch {
      return DEFAULT_VM_CONFIG;
    }
  });

  const [capabilities, setCapabilities] = useState<HostCapabilities | null>(null);
  const [vmStatus, setVmStatus] = useState<VmStatus>('stopped');
  const [logs, setLogs] = useState<ConsoleLogLine[]>([]);

  const [apkBuildState] = useState<ApkBuildState>({
    isBuilding: false,
    stepIndex: 0,
    steps: [
      'Checkout repository and submodules',
      'Install Android SDK, NDK r27c, Meson, Ninja, and build dependencies',
      'Cross-compile official QEMU 9.1.0 + static sysroot deps independently for arm64-v8a & armeabi-v7a',
      'Assemble split ABI APKs with libqemu-system-aarch64.so, libqemu-img.so & libqemu_native_bridge.so',
      'Verify ELF64/ELF32, PT_INTERP (/system/bin/linker64 & /system/bin/linker), and publish both APKs',
    ],
    error: null,
    lastBuiltTimestamp: null,
    arm64ApkSize: 'Built in GitHub Actions (build-arm64)',
    arm32ApkSize: 'Built in GitHub Actions (build-arm32)',
  });

  useEffect(() => {
    localStorage.setItem('droidforge_pro_vm', JSON.stringify(config));
  }, [config]);

  const appendLog = useCallback(
    (source: ConsoleLogLine['source'], level: ConsoleLogLine['level'], message: string) => {
      setLogs((prev) => [
        {
          id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: makeTimestamp(),
          source,
          level,
          message,
        },
        ...prev.slice(0, 299),
      ]);
    },
    []
  );

  const refreshCapabilities = useCallback(async () => {
    try {
      const resp = await fetch('/api/vm/capabilities');
      if (!resp.ok) return;
      const data: HostCapabilities = await resp.json();
      setCapabilities(data);
      setVmStatus(data.vmRunning ? 'running' : 'stopped');
      setLogs([
        {
          id: 'cap-probe',
          timestamp: makeTimestamp(),
          source: 'system',
          level: data.qemuInstalled ? 'success' : 'warn',
          message: data.qemuInstalled
            ? `Host runtime (${data.hostPlatform}/${data.hostArch}): ${data.qemuVersion || data.qemuBinaryPath} detected (KVM: ${data.kvmAvailable ? 'available' : 'unavailable'}).`
            : `Host runtime (${data.hostPlatform}/${data.hostArch}): qemu-system-aarch64 is NOT installed in this preview container. Use the APK & GitHub Actions tab to compile the native Android ARM64 APK.`,
        },
      ]);
    } catch {
      appendLog('system', 'error', 'Failed to query backend VM capabilities endpoint.');
    }
  }, [appendLog]);

  useEffect(() => {
    refreshCapabilities();
  }, [refreshCapabilities]);

  useEffect(() => {
    if (vmStatus !== 'running' && vmStatus !== 'booting') return;
    const timer = window.setInterval(async () => {
      try {
        const resp = await fetch('/api/vm/logs');
        if (!resp.ok) return;
        const data = await resp.json();
        if (Array.isArray(data.logs)) {
          setLogs(
            data.logs.map((item: ConsoleLogLine & { id: number | string }) => ({
              ...item,
              id: String(item.id),
            }))
          );
        }
        if (!data.running) {
          setVmStatus(data.lastExitCode && data.lastExitCode !== 0 ? 'error' : 'stopped');
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 500);
    return () => window.clearInterval(timer);
  }, [vmStatus]);

  const handleStartVm = useCallback(async () => {
    if (vmStatus === 'running' || vmStatus === 'booting') return;
    setActiveTab('console');
    setVmStatus('booting');
    appendLog('qemu', 'info', `Requesting real QEMU execution for "${config.name}"...`);

    try {
      const resp = await fetch('/api/vm/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cpuCores: config.cpuCores,
          ramMb: config.ramMb,
          accelerator: config.accelerator,
          guestOs: config.guestOs,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        setVmStatus('error');
        appendLog('qemu', 'error', data.error || 'Failed to launch real QEMU process.');
        return;
      }
      setVmStatus('running');
      appendLog('qemu', 'success', `Real QEMU process started with PID ${data.pid}.`);
    } catch (err) {
      setVmStatus('error');
      appendLog(
        'qemu',
        'error',
        err instanceof Error ? err.message : 'Unable to communicate with backend VM runner.'
      );
    }
  }, [appendLog, config.accelerator, config.cpuCores, config.guestOs, config.name, config.ramMb, vmStatus]);

  const handleStopVm = useCallback(async () => {
    try {
      const resp = await fetch('/api/vm/stop', { method: 'POST' });
      const data = await resp.json();
      if (!resp.ok) {
        appendLog('qemu', 'warn', data.error || 'No active QEMU process to stop.');
        setVmStatus('stopped');
        return;
      }
      setVmStatus('stopped');
      appendLog('qemu', 'warn', `Sent SIGTERM to QEMU PID ${data.pid}.`);
    } catch {
      setVmStatus('stopped');
      appendLog('qemu', 'error', 'Failed to send stop signal to backend QEMU process.');
    }
  }, [appendLog]);

  const handleRestartVm = useCallback(async () => {
    await handleStopVm();
    window.setTimeout(() => {
      handleStartVm();
    }, 300);
  }, [handleStartVm, handleStopVm]);

  const handleSendCommand = useCallback(
    async (cmd: string) => {
      try {
        const resp = await fetch('/api/vm/command', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ command: cmd }),
        });
        const data = await resp.json();
        if (!resp.ok) {
          appendLog('system', 'error', data.error || 'Command rejected: no live QEMU process.');
        }
      } catch {
        appendLog('system', 'error', 'Failed to forward command to QEMU stdin pipe.');
      }
    },
    [appendLog]
  );

  const handleOpenApkBuilder = useCallback(() => {
    setActiveTab('apk');
  }, []);

  const guest = GUEST_OS_IMAGES[config.guestOs] || GUEST_OS_IMAGES['ubuntu-2404-arm64'];

  return (
    <div className="min-h-screen flex flex-col bg-slate-950 text-slate-100 font-sans">
      <TopNav
        activeTab={activeTab}
        vmStatus={vmStatus}
        isBuildingApk={apkBuildState.isBuilding}
        onSelectTab={setActiveTab}
        onStartVm={handleStartVm}
        onStopVm={handleStopVm}
        onRestartVm={handleRestartVm}
        onOpenApkBuilder={handleOpenApkBuilder}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-8">
        {activeTab === 'dashboard' && (
          <DashboardView
            config={config}
            vmStatus={vmStatus}
            guestOs={guest}
            capabilities={capabilities}
            onStartVm={handleStartVm}
            onStopVm={handleStopVm}
            onRestartVm={handleRestartVm}
            onSelectTab={setActiveTab}
          />
        )}
        {activeTab === 'hardware' && (
          <HardwareConfigView config={config} onChange={(patch) => setConfig((c) => ({ ...c, ...patch }))} />
        )}
        {activeTab === 'os' && (
          <GuestOsView config={config} onChange={(patch) => setConfig((c) => ({ ...c, ...patch }))} />
        )}
        {activeTab === 'console' && (
          <ConsoleView
            logs={logs}
            vmStatus={vmStatus}
            onSendCommand={handleSendCommand}
            onClearLogs={() => setLogs([])}
          />
        )}
        {activeTab === 'apk' && (
          <ApkBuilderView
            config={config}
            buildState={apkBuildState}
            onStartBuild={handleOpenApkBuilder}
          />
        )}
        {activeTab === 'architecture' && <ArchitectureModal />}
      </main>
    </div>
  );
}
