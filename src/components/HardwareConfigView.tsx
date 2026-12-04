import React from 'react';
import { Cpu, HardDrive, Sliders, Zap } from 'lucide-react';
import { AcceleratorMode, CpuArch, VmConfig } from '../types/vm';

interface HardwareConfigViewProps {
  config: VmConfig;
  onChange: (patch: Partial<VmConfig>) => void;
}

export const HardwareConfigView: React.FC<HardwareConfigViewProps> = ({ config, onChange }) => {
  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 space-y-1">
        <h2 className="text-lg font-bold text-white flex items-center gap-2">
          <Sliders className="w-5 h-5 text-teal-400" />
          <span>Virtual Hardware & CPU Configuration</span>
        </h2>
        <p className="text-xs text-slate-400">
          Tune the emulated ARM64 board parameters, vCPU count, memory, and hypervisor acceleration.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* CPU Architecture */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 space-y-3">
          <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider">
            CPU Architecture
          </label>
          <div className="grid grid-cols-2 gap-2">
            {(['aarch64', 'armv7l'] as const).map((arch) => (
              <button
                key={arch}
                type="button"
                onClick={() => onChange({ arch })}
                className={`p-3 rounded-xl border text-center font-mono text-xs font-bold cursor-pointer transition-colors ${
                  config.arch === arch
                    ? 'border-teal-500 bg-teal-500/15 text-teal-300'
                    : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700'
                }`}
              >
                {arch === 'aarch64' ? 'ARM64 (64-bit)' : 'ARMv7 (32-bit)'}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-slate-400">
            AArch64 enables true 64-bit multi-core guest operating system execution.
          </p>
        </div>

        {/* Hypervisor Accelerator */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 space-y-3">
          <label className="block text-xs font-semibold text-slate-300 uppercase tracking-wider">
            Hypervisor Acceleration
          </label>
          <div className="grid grid-cols-2 gap-2">
            {(['tcg-software', 'kvm'] as const).map((acc) => (
              <button
                key={acc}
                type="button"
                onClick={() => onChange({ accelerator: acc as AcceleratorMode })}
                className={`p-3 rounded-xl border text-center text-xs font-semibold cursor-pointer transition-colors ${
                  config.accelerator === acc
                    ? 'border-teal-500 bg-teal-500/15 text-teal-300'
                    : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700'
                }`}
              >
                {acc === 'kvm' ? 'KVM Native (Host)' : 'TCG Software JIT'}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-slate-400">
            TCG Software JIT emulation runs safely on any host CPU architecture.
          </p>
        </div>

        {/* vCPU Cores */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
              <Cpu className="w-4 h-4 text-teal-400" />
              <span>vCPU Cores</span>
            </label>
            <span className="font-mono text-sm font-bold text-teal-400">{config.cpuCores} Cores</span>
          </div>
          <input
            type="range"
            min={1}
            max={8}
            step={1}
            value={config.cpuCores}
            onChange={(e) => onChange({ cpuCores: Number(e.target.value) })}
            className="w-full accent-teal-500 cursor-pointer"
          />
          <div className="flex justify-between text-[10px] font-mono text-slate-500">
            <span>1 Core</span>
            <span>4 Cores (Rec)</span>
            <span>8 Cores</span>
          </div>
        </div>

        {/* RAM Allocation */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
              <Zap className="w-4 h-4 text-teal-400" />
              <span>Assigned RAM</span>
            </label>
            <span className="font-mono text-sm font-bold text-teal-400 tabular-nums">{config.ramMb} MB</span>
          </div>
          <input
            type="range"
            min={512}
            max={16384}
            step={512}
            value={config.ramMb}
            onChange={(e) => onChange({ ramMb: Number(e.target.value) })}
            className="w-full accent-teal-500 cursor-pointer"
          />
          <div className="flex justify-between text-[10px] font-mono text-slate-500">
            <span>512 MB</span>
            <span>4096 MB (Rec)</span>
            <span>16 GB</span>
          </div>
        </div>

        {/* Storage Size */}
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 space-y-4 md:col-span-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
              <HardDrive className="w-4 h-4 text-teal-400" />
              <span>Virtual NVMe Storage Disk Size</span>
            </label>
            <span className="font-mono text-sm font-bold text-teal-400 tabular-nums">{config.storageGb} GB</span>
          </div>
          <input
            type="range"
            min={8}
            max={256}
            step={8}
            value={config.storageGb}
            onChange={(e) => onChange({ storageGb: Number(e.target.value) })}
            className="w-full accent-teal-500 cursor-pointer"
          />
          <div className="flex justify-between text-[10px] font-mono text-slate-500">
            <span>8 GB</span>
            <span>64 GB (Rec)</span>
            <span>256 GB</span>
          </div>
        </div>
      </div>
    </div>
  );
};
