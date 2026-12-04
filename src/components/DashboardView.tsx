import React from 'react';
import { Activity, AlertTriangle, Cpu, HardDrive, Play, RefreshCw, ShieldCheck, Square, Terminal, Zap } from 'lucide-react';
import { HostCapabilities } from '../App';
import { GuestOsImage, StudioTab, VmConfig, VmStatus } from '../types/vm';

interface DashboardViewProps {
  config: VmConfig;
  vmStatus: VmStatus;
  guestOs: GuestOsImage;
  capabilities: HostCapabilities | null;
  onStartVm: () => void;
  onStopVm: () => void;
  onRestartVm: () => void;
  onSelectTab: (tab: StudioTab) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  config,
  vmStatus,
  guestOs,
  capabilities,
  onStartVm,
  onStopVm,
  onRestartVm,
  onSelectTab,
}) => {
  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Real Host Runtime Status Banner */}
      {capabilities && !capabilities.qemuInstalled && (
        <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-100 leading-relaxed">
              <strong className="text-amber-300">Preview Container Runtime ({capabilities.hostPlatform}/{capabilities.hostArch}):</strong>{' '}
              <code className="font-mono">qemu-system-aarch64</code> is not installed in this sandbox, so live VM booting is disabled here rather than simulated. Export the native Android NDK project and run GitHub Actions to compile QEMU 9.1.0 into <code className="font-mono">DroidForge-Pro-arm64-v8a.apk</code> and <code className="font-mono">DroidForge-Pro-armeabi-v7a.apk</code>.
            </div>
          </div>
          <button
            type="button"
            onClick={() => onSelectTab('apk')}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold shrink-0 cursor-pointer"
          >
            Open APK & CI Builder
          </button>
        </div>
      )}

      {/* Hero Status Banner */}
      <div className="rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-900/90 to-slate-950 p-6 md:p-8 relative overflow-hidden shadow-2xl">
        <div className="absolute top-0 right-0 w-96 h-96 bg-teal-500/5 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 relative z-10">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-semibold ${
                  vmStatus === 'running'
                    ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                    : vmStatus === 'booting'
                    ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30 animate-pulse'
                    : vmStatus === 'error'
                    ? 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                    : 'bg-slate-800 text-slate-400 border border-slate-700'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    vmStatus === 'running'
                      ? 'bg-emerald-400 animate-pulse'
                      : vmStatus === 'booting'
                      ? 'bg-amber-400'
                      : vmStatus === 'error'
                      ? 'bg-rose-400'
                      : 'bg-slate-500'
                  }`}
                />
                {vmStatus.toUpperCase()}
              </span>
              <span className="text-xs font-mono text-slate-400">UUID: {config.uuid}</span>
            </div>

            <h1 className="text-2xl md:text-3xl font-bold text-white tracking-tight">
              {config.name}
            </h1>
            <p className="text-sm text-slate-300 max-w-2xl leading-relaxed">
              64-bit ARM virtual smartphone controller targeting QEMU 9.1.0 (<code className="font-mono text-teal-300">aarch64-softmmu</code>) with guest{' '}
              <span className="text-teal-400 font-semibold">{guestOs.name}</span>.
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {vmStatus === 'running' ? (
              <button
                type="button"
                onClick={onStopVm}
                className="px-5 py-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold flex items-center gap-2 shadow-lg shadow-rose-900/30 cursor-pointer transition-all"
              >
                <Square className="w-4 h-4 fill-current" />
                <span>Stop Virtual Machine</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onStartVm}
                disabled={vmStatus === 'booting'}
                className="px-6 py-3 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white text-sm font-semibold flex items-center gap-2 shadow-lg shadow-teal-900/30 cursor-pointer transition-all"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>{vmStatus === 'booting' ? 'Starting QEMU...' : 'Start Virtual Machine'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onRestartVm}
              disabled={vmStatus !== 'running'}
              className="p-3 rounded-xl border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700 disabled:opacity-40 cursor-pointer transition-colors"
              title="Reboot VM"
            >
              <RefreshCw className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Hardware Configuration Summary */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-8 pt-6 border-t border-slate-800/80">
          {[
            { label: 'CPU Architecture', val: config.arch.toUpperCase(), sub: `${config.cpuCores} vCPU Cores`, icon: Cpu },
            { label: 'Assigned RAM', val: `${config.ramMb} MB`, sub: 'Guest Memory', icon: Activity },
            { label: 'Storage Image', val: `${config.storageGb} GB`, sub: 'VirtIO Block Disk', icon: HardDrive },
            {
              label: 'Host Engine',
              val: capabilities?.qemuInstalled ? 'QEMU Ready' : 'Not Installed',
              sub: config.accelerator === 'kvm' ? 'KVM Mode' : 'TCG Software JIT',
              icon: Zap,
            },
          ].map((item, idx) => {
            const Icon = item.icon;
            return (
              <div key={idx} className="bg-slate-950/50 rounded-xl p-4 border border-slate-800/60">
                <div className="flex items-center justify-between text-slate-400 mb-2">
                  <span className="text-xs font-medium">{item.label}</span>
                  <Icon className="w-4 h-4 text-teal-400" />
                </div>
                <div className="text-lg font-bold text-white font-mono tabular-nums">{item.val}</div>
                <div className="text-[11px] text-slate-400 mt-0.5">{item.sub}</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Guest OS & Management Shortcuts */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 space-y-4 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="w-10 h-10 rounded-xl bg-teal-500/15 text-teal-400 flex items-center justify-center font-bold">
              OS
            </div>
            <h2 className="text-base font-bold text-white">Active Guest Operating System</h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              {guestOs.name} ({guestOs.version}) — {guestOs.description}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSelectTab('os')}
            className="w-full py-2.5 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white transition-colors cursor-pointer"
          >
            Change Guest Image
          </button>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 space-y-4 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/15 text-indigo-400 flex items-center justify-center">
              <Terminal className="w-5 h-5" />
            </div>
            <h2 className="text-base font-bold text-white">UART Serial Console</h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              Inspect real QEMU process output, backend capability diagnostics, and guest stdio logs.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSelectTab('console')}
            className="w-full py-2.5 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white transition-colors cursor-pointer"
          >
            Open UART Console
          </button>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 space-y-4 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <h2 className="text-base font-bold text-white">GitHub Actions APK Builder</h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              Export the Android NDK + JNI + QEMU 9.1.0 project and build <code className="font-mono">DroidForge-Pro-arm64-v8a.apk</code> &amp; <code className="font-mono">DroidForge-Pro-armeabi-v7a.apk</code> via CI.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onSelectTab('apk')}
            className="w-full py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-xs font-semibold text-white transition-colors cursor-pointer shadow"
          >
            Go to APK Studio
          </button>
        </div>
      </div>
    </div>
  );
};
