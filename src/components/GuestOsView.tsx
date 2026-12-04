import React from 'react';
import { Check, HardDrive, Settings } from 'lucide-react';
import { GUEST_OS_IMAGES } from '../data/vmProfiles';
import { GuestOsId, VmConfig } from '../types/vm';

interface GuestOsViewProps {
  config: VmConfig;
  onChange: (patch: Partial<VmConfig>) => void;
}

export const GuestOsView: React.FC<GuestOsViewProps> = ({ config, onChange }) => {
  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 space-y-1">
        <h2 className="text-lg font-bold text-white flex items-center gap-2">
          <Settings className="w-5 h-5 text-teal-400" />
          <span>Guest Operating System Image Manager</span>
        </h2>
        <p className="text-xs text-slate-400">
          Select a verified 64-bit ARM guest operating system image to boot inside the QEMU virt virtual board.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {Object.values(GUEST_OS_IMAGES).map((os) => {
          const selected = config.guestOs === os.id;
          return (
            <button
              key={os.id}
              type="button"
              onClick={() => onChange({ guestOs: os.id as GuestOsId })}
              className={`p-5 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                selected
                  ? 'border-teal-500 bg-teal-500/10 ring-1 ring-teal-500/50'
                  : 'border-slate-800 bg-slate-900/80 hover:border-slate-700'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-white">{os.name}</div>
                    <div className="text-xs font-mono text-teal-400 mt-0.5">{os.version}</div>
                  </div>
                  {selected && (
                    <div className="w-6 h-6 rounded-full bg-teal-500 text-slate-950 flex items-center justify-center shrink-0">
                      <Check className="w-4 h-4" />
                    </div>
                  )}
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">{os.description}</p>
              </div>

              <div className="flex items-center justify-between pt-4 mt-4 border-t border-slate-800/80 text-[11px] font-mono text-slate-400">
                <span className="flex items-center gap-1">
                  <HardDrive className="w-3.5 h-3.5 text-teal-400" />
                  <span>{os.sizeMb} MB image</span>
                </span>
                <span>Rec RAM: {os.recommendedRamMb} MB</span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
