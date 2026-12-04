import React, { useState } from 'react';
import { Check, Download, Search, Trash2 } from 'lucide-react';
import { AppId, HardwareState } from '../../../types/android';

interface PlayStoreAppProps {
  hardware: HardwareState;
  installedApps: AppId[];
  onInstallApp: (appId: AppId, name: string) => void;
  onUninstallApp: (appId: AppId, name: string) => void;
  onLaunchApp: (appId: AppId) => void;
}

interface StoreCatalogItem {
  id: AppId;
  name: string;
  developer: string;
  category: string;
  size: string;
  rating: string;
  description: string;
  color: string;
}

const CATALOG: StoreCatalogItem[] = [
  {
    id: 'notes',
    name: 'Google Keep Notes',
    developer: 'Google LLC',
    category: 'Productivity',
    size: '14 MB',
    rating: '4.7',
    description: 'Create color-coded notes and interactive checklists saved locally.',
    color: 'bg-amber-500',
  },
  {
    id: 'sketch',
    name: 'SketchPad Canvas',
    developer: 'DroidForge Studio',
    category: 'Art & Design',
    size: '19 MB',
    rating: '4.8',
    description: 'Touch-enabled drawing canvas with color brushes and direct export to Photos.',
    color: 'bg-indigo-600',
  },
  {
    id: 'game2048',
    name: '2048 Classic',
    developer: 'Play Games',
    category: 'Puzzle',
    size: '9 MB',
    rating: '4.9',
    description: 'Playable sliding tile puzzle game with live score tracking.',
    color: 'bg-orange-600',
  },
  {
    id: 'youtube',
    name: 'YouTube',
    developer: 'Google LLC',
    category: 'Video Players',
    size: '42 MB',
    rating: '4.6',
    description: 'Stream interactive media clips linked directly to phone hardware volume.',
    color: 'bg-red-600',
  },
  {
    id: 'maps',
    name: 'Google Maps',
    developer: 'Google LLC',
    category: 'Navigation',
    size: '54 MB',
    rating: '4.8',
    description: 'Live GPS vector map synchronized with emulator coordinates.',
    color: 'bg-emerald-600',
  },
];

export const PlayStoreApp: React.FC<PlayStoreAppProps> = ({
  hardware,
  installedApps,
  onInstallApp,
  onUninstallApp,
  onLaunchApp,
}) => {
  const [query, setQuery] = useState('');
  const [installingId, setInstallingId] = useState<AppId | null>(null);
  const isDark = hardware.darkMode;
  const card = isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200';

  const items = CATALOG.filter(
    (item) =>
      item.name.toLowerCase().includes(query.toLowerCase()) ||
      item.category.toLowerCase().includes(query.toLowerCase())
  );

  const handleInstall = (item: StoreCatalogItem) => {
    setInstallingId(item.id);
    setTimeout(() => {
      setInstallingId(null);
      onInstallApp(item.id, item.name);
    }, 850);
  };

  return (
    <div
      dir="ltr"
      className={`flex-1 flex flex-col overflow-hidden ${
        isDark ? 'bg-slate-950 text-white' : 'bg-slate-50 text-slate-900'
      }`}
    >
      <div className="p-3.5 border-b border-slate-500/10 space-y-2.5 shrink-0">
        <div className="flex items-center justify-between">
          <span className="text-sm font-bold">Google Play Store</span>
          <span className="text-[11px] text-emerald-500 font-semibold">Play Protect</span>
        </div>
        <div
          className={`flex items-center gap-2 px-3 py-2 rounded-full border ${
            isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
          }`}
        >
          <Search className="w-3.5 h-3.5 opacity-60" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search apps & games"
            className="w-full bg-transparent text-xs focus:outline-none"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto emulator-scroll p-3.5 space-y-2.5">
        {items.map((item) => {
          const isInstalled = installedApps.includes(item.id);
          const isBusy = installingId === item.id;
          return (
            <div key={item.id} className={`p-3 rounded-2xl border space-y-2 ${card}`}>
              <div className="flex items-center gap-3">
                <div
                  className={`w-11 h-11 rounded-2xl ${item.color} text-white font-bold text-sm flex items-center justify-center shrink-0`}
                >
                  {item.name.slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold truncate">{item.name}</div>
                  <div className="text-[10px] opacity-65">
                    {item.developer} · {item.rating} ★ · {item.size}
                  </div>
                </div>
              </div>
              <p className="text-[11px] opacity-75 leading-snug">{item.description}</p>
              <div className="flex items-center gap-2 pt-1">
                {isInstalled ? (
                  <>
                    <button
                      type="button"
                      onClick={() => onLaunchApp(item.id)}
                      className="flex-1 py-1.5 rounded-full bg-emerald-600 text-white text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Open</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onUninstallApp(item.id, item.name)}
                      className="px-3 py-1.5 rounded-full bg-rose-500/15 text-rose-500 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleInstall(item)}
                    className="w-full py-1.5 rounded-full bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{isBusy ? 'Installing APK...' : 'Install'}</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
