import React from 'react';
import { Cpu, Download, Play, RefreshCw, Settings, Square, Terminal, Wrench } from 'lucide-react';
import { StudioTab, VmStatus } from '../types/vm';

interface TopNavProps {
  activeTab: StudioTab;
  vmStatus: VmStatus;
  isBuildingApk: boolean;
  onSelectTab: (tab: StudioTab) => void;
  onStartVm: () => void;
  onStopVm: () => void;
  onRestartVm: () => void;
  onOpenApkBuilder: () => void;
}

export const TopNav: React.FC<TopNavProps> = ({
  activeTab,
  vmStatus,
  isBuildingApk,
  onSelectTab,
  onStartVm,
  onStopVm,
  onRestartVm,
  onOpenApkBuilder,
}) => {
  const tabs: { id: StudioTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'dashboard', label: 'VM Dashboard', icon: Cpu },
    { id: 'hardware', label: 'Hardware Config', icon: Wrench },
    { id: 'os', label: 'Guest OS', icon: Settings },
    { id: 'console', label: 'UART Console', icon: Terminal },
    { id: 'apk', label: 'APK & GitHub Actions', icon: Download },
    { id: 'architecture', label: 'Architecture', icon: Cpu },
  ];

  return (
    <header className="border-b border-slate-800 bg-[#0B0F17] px-6 h-16 flex items-center justify-between gap-8 shrink-0">
      {/* Zone 1: Brand wordmark */}
      <div className="flex items-center gap-3 shrink-0">
        <div className="w-9 h-9 rounded-xl bg-teal-500/15 border border-teal-500/30 flex items-center justify-center text-teal-400 font-mono font-bold text-base shadow-inner">
          DF
        </div>
        <div>
          <div className="text-base font-bold tracking-tight text-white flex items-center gap-2">
            <span>DroidForge Pro</span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-teal-500/20 text-teal-300 border border-teal-500/30">
              ARM64 AVD
            </span>
          </div>
          <div className="text-[11px] text-slate-400 font-mono">QEMU 9.1 Hypervisor Studio</div>
        </div>
      </div>

      {/* Zone 2: Navigation links */}
      <nav className="hidden lg:flex items-center gap-6 text-sm font-medium">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`flex items-center gap-2 py-1.5 border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'border-teal-400 text-white font-semibold'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Zone 3: VM Control Quick Actions + Primary Action */}
      <div className="flex items-center gap-2.5 shrink-0">
        {vmStatus === 'running' ? (
          <button
            type="button"
            onClick={onStopVm}
            className="px-3 py-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 hover:bg-rose-500/25 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            <span>Stop VM</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onStartVm}
            disabled={vmStatus === 'booting'}
            className="px-3.5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors shadow-lg shadow-teal-900/20"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>{vmStatus === 'booting' ? 'Booting...' : 'Start VM'}</span>
          </button>
        )}

        <button
          type="button"
          onClick={onRestartVm}
          disabled={vmStatus === 'stopped' || vmStatus === 'booting'}
          className="p-2 rounded-xl border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800 disabled:opacity-40 cursor-pointer transition-colors"
          title="Restart Virtual Machine"
        >
          <RefreshCw className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onOpenApkBuilder}
          disabled={isBuildingApk}
          className="px-4 py-2 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-500 hover:to-emerald-500 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-2 cursor-pointer shadow-lg shadow-teal-900/30 transition-all"
        >
          <Download className="w-4 h-4" />
          <span>{isBuildingApk ? 'Building...' : 'APK & CI Project'}</span>
        </button>
      </div>
    </header>
  );
};
