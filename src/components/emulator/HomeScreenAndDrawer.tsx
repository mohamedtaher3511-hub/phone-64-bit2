import React, { useState } from 'react';
import {
  Calculator,
  Camera,
  ChevronUp,
  Clock,
  FolderOpen,
  Gamepad2,
  Image as ImageIcon,
  MapPin,
  MessageSquare,
  Palette,
  Phone,
  Play,
  Search,
  Settings,
  Smartphone,
  StickyNote,
  Terminal,
} from 'lucide-react';
import { AndroidProjectConfig, AppId, HardwareState } from '../../types/android';
import { WALLPAPER_ASSETS } from '../../data/deviceProfiles';

interface HomeScreenProps {
  hardware: HardwareState;
  projectConfig: AndroidProjectConfig;
  installedApps: AppId[];
  timeStr: string;
  dateStr: string;
  onLaunchApp: (appId: AppId) => void;
}

interface LauncherApp {
  id: AppId;
  label: string;
  subtitle: string;
  bgClass?: string;
  customColor?: string;
  renderIcon: () => React.ReactNode;
  isUserApp?: boolean;
}

const ChromeLogoIcon = () => (
  <svg viewBox="0 0 24 24" className="w-7 h-7" aria-hidden="true">
    <circle cx="12" cy="12" r="10" fill="#ffffff" />
    <path d="M12 2a10 10 0 0 1 8.66 5H12V2z" fill="#EA4335" />
    <path d="M3.34 7A10 10 0 0 0 12 22l4.33-7.5L12 12 3.34 7z" fill="#34A853" />
    <path d="M20.66 7H12l4.33 7.5L12 22a10 10 0 0 0 8.66-15z" fill="#FBBC05" />
    <circle cx="12" cy="12" r="4.2" fill="#4285F4" stroke="#ffffff" strokeWidth="1.5" />
  </svg>
);

const PlayStoreLogoIcon = () => (
  <svg viewBox="0 0 24 24" className="w-6 h-6" aria-hidden="true">
    <path d="M4 3.5v17l9.5-8.5L4 3.5z" fill="#34A853" />
    <path d="M4 3.5l9.5 8.5 3.5-3.2L6.2 2.7C5.1 2.1 4 2.6 4 3.5z" fill="#4285F4" />
    <path d="M4 20.5c0 .9 1.1 1.4 2.2.8L17 15.2l-3.5-3.2L4 20.5z" fill="#EA4335" />
    <path d="M17 8.8L13.5 12l3.5 3.2 3.2-1.8c1.1-.6 1.1-2.2 0-2.8L17 8.8z" fill="#FBBC05" />
  </svg>
);

export const HomeScreenAndDrawer: React.FC<HomeScreenProps> = ({
  hardware,
  projectConfig,
  installedApps,
  timeStr,
  dateStr,
  onLaunchApp,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const catalog: LauncherApp[] = [
    {
      id: 'chrome',
      label: 'Chrome',
      subtitle: 'com.android.chrome',
      bgClass: 'bg-white',
      renderIcon: () => <ChromeLogoIcon />,
    },
    {
      id: 'playstore',
      label: 'Play Store',
      subtitle: 'com.android.vending',
      bgClass: 'bg-white',
      renderIcon: () => <PlayStoreLogoIcon />,
    },
    {
      id: 'custom-app',
      label: projectConfig.appName,
      subtitle: projectConfig.packageName,
      customColor: projectConfig.primaryColor,
      renderIcon: () => <Smartphone className="w-6 h-6" />,
      isUserApp: true,
    },
    {
      id: 'phone',
      label: 'Phone',
      subtitle: 'com.google.android.dialer',
      bgClass: 'bg-emerald-600',
      renderIcon: () => <Phone className="w-6 h-6" />,
    },
    {
      id: 'messages',
      label: 'Messages',
      subtitle: 'com.google.android.apps.messaging',
      bgClass: 'bg-blue-600',
      renderIcon: () => <MessageSquare className="w-6 h-6" />,
    },
    {
      id: 'camera',
      label: 'Camera',
      subtitle: 'com.android.camera2',
      bgClass: 'bg-zinc-800',
      renderIcon: () => <Camera className="w-6 h-6" />,
    },
    {
      id: 'gallery',
      label: 'Photos',
      subtitle: 'com.google.android.apps.photos',
      bgClass: 'bg-amber-600',
      renderIcon: () => <ImageIcon className="w-6 h-6" />,
    },
    {
      id: 'maps',
      label: 'Maps',
      subtitle: 'com.google.android.apps.maps',
      bgClass: 'bg-teal-600',
      renderIcon: () => <MapPin className="w-6 h-6" />,
    },
    {
      id: 'youtube',
      label: 'YouTube',
      subtitle: 'com.google.android.youtube',
      bgClass: 'bg-red-600',
      renderIcon: () => <Play className="w-6 h-6 fill-white" />,
    },
    {
      id: 'settings',
      label: 'Settings',
      subtitle: 'com.android.settings',
      bgClass: 'bg-slate-700',
      renderIcon: () => <Settings className="w-6 h-6" />,
    },
    {
      id: 'calculator',
      label: 'Calculator',
      subtitle: 'com.google.android.calculator',
      bgClass: 'bg-indigo-600',
      renderIcon: () => <Calculator className="w-6 h-6" />,
    },
    {
      id: 'clock',
      label: 'Clock',
      subtitle: 'com.google.android.deskclock',
      bgClass: 'bg-blue-700',
      renderIcon: () => <Clock className="w-6 h-6" />,
    },
    {
      id: 'terminal',
      label: 'ADB Shell',
      subtitle: 'com.android.shell',
      bgClass: 'bg-emerald-800',
      renderIcon: () => <Terminal className="w-6 h-6" />,
    },
    {
      id: 'files',
      label: 'Files',
      subtitle: 'com.google.android.documentsui',
      bgClass: 'bg-cyan-700',
      renderIcon: () => <FolderOpen className="w-6 h-6" />,
    },
    {
      id: 'notes',
      label: 'Keep Notes',
      subtitle: 'com.google.android.keep',
      bgClass: 'bg-amber-500',
      renderIcon: () => <StickyNote className="w-6 h-6" />,
    },
    {
      id: 'sketch',
      label: 'SketchPad',
      subtitle: 'com.droidforge.sketch',
      bgClass: 'bg-indigo-600',
      renderIcon: () => <Palette className="w-6 h-6" />,
    },
    {
      id: 'game2048',
      label: '2048',
      subtitle: 'com.play.game2048',
      bgClass: 'bg-orange-600',
      renderIcon: () => <Gamepad2 className="w-6 h-6" />,
    },
  ];

  const availableApps = catalog.filter((app) => installedApps.includes(app.id));
  const homeGridApps = availableApps.slice(0, 12);
  const dockApps: AppId[] = ['phone', 'messages', 'chrome', 'camera', 'custom-app'];

  const filteredApps = availableApps.filter(
    (app) =>
      app.label.toLowerCase().includes(searchQuery.toLowerCase()) ||
      app.subtitle.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const wallpaperSrc =
    hardware.wallpaper === 'material'
      ? WALLPAPER_ASSETS.material
      : WALLPAPER_ASSETS.dunes;

  const isLandscape = hardware.orientation === 'landscape';

  return (
    <div dir="ltr" className="relative flex-1 flex flex-col overflow-hidden select-none">
      <img
        src={wallpaperSrc}
        alt="Android wallpaper"
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover"
      />
      <div
        className={`absolute inset-0 ${
          hardware.darkMode ? 'bg-slate-950/35' : 'bg-slate-900/15'
        }`}
      />

      {!drawerOpen ? (
        <div className="relative z-10 flex-1 flex flex-col justify-between p-4">
          {/* Top At-a-Glance Widget */}
          <div className={`${isLandscape ? 'flex items-center justify-between' : 'pt-1 px-1'}`}>
            <div>
              <div className="text-white text-3xl font-semibold tabular-nums drop-shadow">
                {timeStr}
              </div>
              <div className="text-white/90 text-xs font-medium mt-0.5 drop-shadow">
                {dateStr}
              </div>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-white/90 mt-1 drop-shadow">
              <MapPin className="w-3.5 h-3.5 text-teal-300" />
              <span>
                {hardware.locationEnabled ? hardware.gpsCity : 'Location Paused'}
              </span>
              <span>·</span>
              <span className="tabular-nums">24°C</span>
            </div>
          </div>

          {/* Home Screen App Grid */}
          <div
            className={`grid ${
              isLandscape ? 'grid-cols-6 gap-2 my-1' : 'grid-cols-4 gap-x-2.5 gap-y-3.5 my-auto'
            }`}
          >
            {homeGridApps.map((app) => (
              <button
                key={app.id}
                type="button"
                onClick={() => onLaunchApp(app.id)}
                className="flex flex-col items-center gap-1 group cursor-pointer focus:outline-none"
              >
                <div
                  className={`w-12 h-12 rounded-[16px] flex items-center justify-center text-white shadow-md transition-transform duration-150 group-hover:scale-105 group-active:scale-95 ${
                    app.bgClass ?? ''
                  } ${app.isUserApp ? 'ring-2 ring-white/75' : ''}`}
                  style={
                    app.customColor ? { backgroundColor: app.customColor } : undefined
                  }
                >
                  {app.renderIcon()}
                </div>
                <span className="text-[11px] font-medium text-white drop-shadow truncate max-w-[70px]">
                  {app.label}
                </span>
              </button>
            ))}
          </div>

          {/* Google Search Pill + Dock */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onLaunchApp('chrome')}
                className="flex-1 flex items-center justify-between px-3.5 py-2 rounded-full bg-white/25 hover:bg-white/30 backdrop-blur-md text-white text-xs transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Search className="w-3.5 h-3.5" />
                  <span>Search with Chrome...</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="px-3 py-2 rounded-full bg-white/20 hover:bg-white/30 backdrop-blur-md text-white text-xs flex items-center gap-1 cursor-pointer"
                title="Open All Apps"
              >
                <ChevronUp className="w-4 h-4" />
                <span>Apps</span>
              </button>
            </div>

            <div className="grid grid-cols-5 gap-1.5 px-2 py-2 rounded-3xl bg-black/30 backdrop-blur-md">
              {dockApps.map((appId) => {
                const app = availableApps.find((a) => a.id === appId);
                if (!app) return null;
                return (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => onLaunchApp(app.id)}
                    className="flex flex-col items-center justify-center py-0.5 group cursor-pointer"
                    title={app.label}
                  >
                    <div
                      className={`w-10 h-10 rounded-[13px] flex items-center justify-center text-white shadow transition-transform group-hover:scale-105 group-active:scale-95 ${
                        app.bgClass ?? ''
                      }`}
                      style={
                        app.customColor ? { backgroundColor: app.customColor } : undefined
                      }
                    >
                      {app.renderIcon()}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        /* Full App Drawer */
        <div
          className={`relative z-20 flex-1 flex flex-col p-4 backdrop-blur-2xl ${
            hardware.darkMode ? 'bg-slate-950/92 text-white' : 'bg-white/92 text-slate-900'
          }`}
        >
          <div className="flex items-center gap-2 mb-3">
            <div
              className={`flex-1 flex items-center gap-2 px-3 py-2 rounded-xl border ${
                hardware.darkMode
                  ? 'bg-slate-900 border-slate-800 text-white'
                  : 'bg-slate-100 border-slate-200 text-slate-900'
              }`}
            >
              <Search className="w-4 h-4 opacity-60 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search all installed apps..."
                className="w-full bg-transparent text-xs focus:outline-none"
                autoFocus
              />
            </div>
            <button
              type="button"
              onClick={() => {
                setDrawerOpen(false);
                setSearchQuery('');
              }}
              className="px-3 py-2 rounded-xl text-xs font-medium bg-teal-600 text-white cursor-pointer"
            >
              Done
            </button>
          </div>

          <div className="flex-1 overflow-y-auto emulator-scroll space-y-1">
            {filteredApps.map((app) => (
              <button
                key={app.id}
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  onLaunchApp(app.id);
                }}
                className={`w-full flex items-center gap-3 p-2.5 rounded-2xl transition-colors cursor-pointer text-left ${
                  hardware.darkMode ? 'hover:bg-white/10' : 'hover:bg-slate-200/70'
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0 ${
                    app.bgClass ?? ''
                  }`}
                  style={
                    app.customColor ? { backgroundColor: app.customColor } : undefined
                  }
                >
                  {app.renderIcon()}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold truncate">{app.label}</div>
                  <div className="text-[10px] opacity-60 truncate font-mono">
                    {app.subtitle}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
