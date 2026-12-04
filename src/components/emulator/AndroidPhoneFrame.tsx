import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  ChevronLeft,
  Circle,
  Fingerprint,
  Keyboard,
  Lock,
  Power,
  RotateCcw,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import {
  AndroidProjectConfig,
  AppId,
  BuildProgressState,
  CallRecord,
  DeviceProfile,
  GalleryPhoto,
  HardwareState,
  NotificationItem,
  SmsMessage,
} from '../../types/android';
import { WALLPAPER_ASSETS } from '../../data/deviceProfiles';
import { StatusBar } from './StatusBar';
import { QuickSettingsShade } from './QuickSettingsShade';
import { HomeScreenAndDrawer } from './HomeScreenAndDrawer';
import { VirtualKeyboard } from './VirtualKeyboard';
import { BuiltCustomApp } from './apps/BuiltCustomApp';
import { ChromeApp } from './apps/ChromeApp';
import { PlayStoreApp } from './apps/PlayStoreApp';
import { MessagesApp, PhoneApp } from './apps/PhoneAndMessagesApp';
import { MapsApp, YouTubeApp } from './apps/MapsAndYouTubeApp';
import { Game2048App, NotesApp, SketchPadApp } from './apps/StoreApps';
import { SettingsApp } from './apps/SettingsApp';
import { CalculatorApp } from './apps/CalculatorApp';
import { ClockApp } from './apps/ClockApp';
import { CameraApp, GalleryApp } from './apps/CameraAndGalleryApp';
import { TerminalApp } from './apps/TerminalApp';
import { FilesApp } from './apps/FilesApp';

interface AndroidPhoneFrameProps {
  profile: DeviceProfile;
  hardware: HardwareState;
  projectConfig: AndroidProjectConfig;
  installedApps: AppId[];
  activeApp: AppId;
  recentApps: AppId[];
  notifications: NotificationItem[];
  photos: GalleryPhoto[];
  smsMessages: SmsMessage[];
  callLogs: CallRecord[];
  scale: number;
  shakeNonce: number;
  buildProgress: BuildProgressState;
  onLaunchApp: (appId: AppId) => void;
  onInstallApp: (appId: AppId, name: string) => void;
  onUninstallApp: (appId: AppId, name: string) => void;
  onNavigateBack: () => void;
  onGoHome: () => void;
  onCloseRecentApp: (appId: AppId) => void;
  onClearRecentApps: () => void;
  onUpdateHardware: (patch: Partial<HardwareState>, logTag?: string, logMsg?: string) => void;
  onDismissNotification: (id: string) => void;
  onClearNotifications: () => void;
  onDispatchNotification: (title: string, body: string) => void;
  onCapturePhoto: (photo: GalleryPhoto) => void;
  onDeletePhoto: (id: string) => void;
  onSendSms: (body: string) => void;
  onAddCallLog: (record: CallRecord) => void;
  onTakeScreenshot: () => void;
  onPowerPress: () => void;
  onRestartDevice: () => void;
  onVolumeChange: (delta: number) => void;
  onLog: (level: 'V' | 'D' | 'I' | 'W' | 'E', tag: string, msg: string) => void;
  onExportZip: () => void;
}

const APP_TITLES: Record<AppId, string> = {
  home: 'Launcher',
  'custom-app': 'Custom App',
  chrome: 'Google Chrome',
  playstore: 'Play Store',
  phone: 'Phone',
  messages: 'Messages',
  maps: 'Google Maps',
  youtube: 'YouTube',
  settings: 'Settings',
  calculator: 'Calculator',
  clock: 'Clock',
  camera: 'Camera',
  gallery: 'Photos',
  terminal: 'ADB Shell',
  files: 'Files',
  notes: 'Keep Notes',
  sketch: 'SketchPad',
  game2048: '2048',
};

export const AndroidPhoneFrame: React.FC<AndroidPhoneFrameProps> = ({
  profile,
  hardware,
  projectConfig,
  installedApps,
  activeApp,
  recentApps,
  notifications,
  photos,
  smsMessages,
  callLogs,
  scale,
  shakeNonce,
  buildProgress,
  onLaunchApp,
  onInstallApp,
  onUninstallApp,
  onNavigateBack,
  onGoHome,
  onCloseRecentApp,
  onClearRecentApps,
  onUpdateHardware,
  onDismissNotification,
  onClearNotifications,
  onDispatchNotification,
  onCapturePhoto,
  onDeletePhoto,
  onSendSms,
  onAddCallLog,
  onTakeScreenshot,
  onPowerPress,
  onRestartDevice,
  onVolumeChange,
  onLog,
  onExportZip,
}) => {
  const [now, setNow] = useState(() => new Date());
  const [shadeOpen, setShadeOpen] = useState(false);
  const [recentsOpen, setRecentsOpen] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [pointerCoords, setPointerCoords] = useState<{ x: number; y: number } | null>(null);
  const [fpsValue, setFpsValue] = useState(120);
  const screenRef = useRef<HTMLDivElement | null>(null);
  const lastFocusedInputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!hardware.showFpsOverlay) return;
    const id = setInterval(() => {
      setFpsValue(118 + Math.floor(Math.random() * 3));
    }, 900);
    return () => clearInterval(id);
  }, [hardware.showFpsOverlay]);

  const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  const dateStr = now.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  const isLandscape = hardware.orientation === 'landscape';
  const frameWidth = isLandscape ? profile.portraitHeight : profile.portraitWidth;
  const frameHeight = isLandscape ? profile.portraitWidth : profile.portraitHeight;

  const isDarkStatus =
    activeApp === 'home' ||
    activeApp === 'camera' ||
    activeApp === 'terminal' ||
    hardware.darkMode ||
    hardware.isLocked;

  const injectVirtualKey = (mode: 'char' | 'backspace' | 'enter', char = '') => {
    const target =
      (document.activeElement instanceof HTMLInputElement ||
      document.activeElement instanceof HTMLTextAreaElement
        ? document.activeElement
        : lastFocusedInputRef.current) ||
      (screenRef.current?.querySelector('input, textarea') as
        | HTMLInputElement
        | HTMLTextAreaElement
        | null);

    if (!target) return;
    target.focus();

    if (mode === 'enter') {
      const form = target.closest('form');
      if (form) {
        form.requestSubmit();
      }
      return;
    }

    const currentVal = target.value;
    const nextVal =
      mode === 'backspace' ? currentVal.slice(0, -1) : currentVal + char;
    const proto =
      target instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) {
      setter.call(target, nextVal);
      target.dispatchEvent(new Event('input', { bubbles: true }));
    }
  };

  const renderAppContent = () => {
    switch (activeApp) {
      case 'chrome':
        return <ChromeApp hardware={hardware} onLog={onLog} />;
      case 'playstore':
        return (
          <PlayStoreApp
            hardware={hardware}
            installedApps={installedApps}
            onInstallApp={onInstallApp}
            onUninstallApp={onUninstallApp}
            onLaunchApp={onLaunchApp}
          />
        );
      case 'phone':
        return (
          <PhoneApp
            hardware={hardware}
            callLogs={callLogs}
            onAddCallLog={onAddCallLog}
            onLog={onLog}
          />
        );
      case 'messages':
        return (
          <MessagesApp
            hardware={hardware}
            messages={smsMessages}
            onSendSms={onSendSms}
          />
        );
      case 'maps':
        return <MapsApp hardware={hardware} onUpdateHardware={onUpdateHardware} />;
      case 'youtube':
        return <YouTubeApp hardware={hardware} />;
      case 'notes':
        return <NotesApp hardware={hardware} />;
      case 'sketch':
        return <SketchPadApp hardware={hardware} onSaveToGallery={onCapturePhoto} />;
      case 'game2048':
        return <Game2048App hardware={hardware} />;
      case 'custom-app':
        return (
          <BuiltCustomApp
            config={projectConfig}
            hardware={hardware}
            shakeNonce={shakeNonce}
            onLog={onLog}
            onDispatchNotification={onDispatchNotification}
          />
        );
      case 'settings':
        return (
          <SettingsApp
            hardware={hardware}
            profile={profile}
            onUpdateHardware={onUpdateHardware}
          />
        );
      case 'calculator':
        return <CalculatorApp hardware={hardware} />;
      case 'clock':
        return <ClockApp hardware={hardware} timeStr={timeStr} dateStr={dateStr} />;
      case 'camera':
        return (
          <CameraApp
            hardware={hardware}
            onCapturePhoto={onCapturePhoto}
            onOpenGallery={() => onLaunchApp('gallery')}
            latestPhoto={photos[0]}
          />
        );
      case 'gallery':
        return (
          <GalleryApp
            hardware={hardware}
            photos={photos}
            onDeletePhoto={onDeletePhoto}
          />
        );
      case 'terminal':
        return (
          <TerminalApp
            hardware={hardware}
            profile={profile}
            projectConfig={projectConfig}
          />
        );
      case 'files':
        return (
          <FilesApp
            hardware={hardware}
            projectConfig={projectConfig}
            photos={photos}
            onLaunchApp={onLaunchApp}
            onExportZip={onExportZip}
          />
        );
      default:
        return (
          <HomeScreenAndDrawer
            hardware={hardware}
            projectConfig={projectConfig}
            installedApps={installedApps}
            timeStr={timeStr}
            dateStr={dateStr}
            onLaunchApp={(appId) => {
              setRecentsOpen(false);
              onLaunchApp(appId);
            }}
          />
        );
    }
  };

  return (
    <div
      className="relative flex items-center justify-center transition-all duration-300 select-none"
      style={{
        width: frameWidth * scale + 28,
        height: frameHeight * scale + 16,
      }}
    >
      <div
        className="relative origin-center transition-all duration-300"
        style={{
          width: frameWidth,
          height: frameHeight,
          transform: `scale(${scale})`,
        }}
      >
        {!isLandscape && (
          <div className="absolute -right-[7px] top-28 flex flex-col gap-3 z-10">
            <button
              type="button"
              onClick={() => onVolumeChange(10)}
              title="Hardware Volume Up"
              className="w-[6px] h-11 rounded-r-md bg-slate-500 hover:bg-teal-400 transition-colors cursor-pointer"
            />
            <button
              type="button"
              onClick={() => onVolumeChange(-10)}
              title="Hardware Volume Down"
              className="w-[6px] h-11 rounded-r-md bg-slate-500 hover:bg-teal-400 transition-colors cursor-pointer"
            />
            <button
              type="button"
              onClick={onPowerPress}
              title="Hardware Power Button (Sleep / Wake)"
              className="w-[6px] h-14 mt-2 rounded-r-md bg-slate-400 hover:bg-amber-400 transition-colors cursor-pointer"
            />
          </div>
        )}

        {hardware.flashlightOn && (
          <div className="absolute -top-6 left-1/2 -translate-x-1/2 w-24 h-12 bg-amber-300/35 blur-xl rounded-full pointer-events-none z-0" />
        )}

        <div
          className={`w-full h-full p-[10px] bg-gradient-to-br ${profile.frameFinish} ${profile.bezelRadius} shadow-2xl shadow-black/50 ring-1 ring-white/15 flex flex-col relative`}
        >
          <div
            ref={screenRef}
            onFocusCapture={(e) => {
              if (
                e.target instanceof HTMLInputElement ||
                e.target instanceof HTMLTextAreaElement
              ) {
                lastFocusedInputRef.current = e.target;
              }
            }}
            onMouseMove={(e) => {
              if (!hardware.showPointerLocation) return;
              const rect = e.currentTarget.getBoundingClientRect();
              setPointerCoords({
                x: Math.round((e.clientX - rect.left) / scale),
                y: Math.round((e.clientY - rect.top) / scale),
              });
            }}
            onMouseLeave={() => setPointerCoords(null)}
            className={`relative flex-1 bg-black ${profile.screenRadius} overflow-hidden flex flex-col border border-black`}
            style={{
              filter: `brightness(${hardware.isScreenOn ? hardware.brightness / 100 : 1})`,
            }}
          >
            {profile.cutoutStyle === 'punch-center' && !isLandscape && (
              <div className="absolute top-2.5 left-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-black ring-1 ring-slate-800 z-50 pointer-events-none flex items-center justify-center">
                <div className="w-1.5 h-1.5 rounded-full bg-slate-900 ring-1 ring-indigo-950/60" />
              </div>
            )}
            {profile.cutoutStyle === 'punch-small' && !isLandscape && (
              <div className="absolute top-2.5 left-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-black ring-1 ring-slate-800 z-50 pointer-events-none" />
            )}
            {profile.cutoutStyle === 'corner-dot' && !isLandscape && (
              <div className="absolute top-2.5 right-4 w-3 h-3 rounded-full bg-black ring-1 ring-slate-800 z-50 pointer-events-none" />
            )}

            {!hardware.isScreenOn ? (
              <button
                type="button"
                onClick={onPowerPress}
                className="flex-1 bg-black flex flex-col items-center justify-center text-slate-600 cursor-pointer group"
              >
                <Power className="w-8 h-8 mb-2 opacity-40 group-hover:opacity-90 group-hover:text-teal-400 transition-all" />
                <span className="text-xs opacity-60">Screen Off · Tap to Wake</span>
              </button>
            ) : hardware.isBooting ? (
              <div className="flex-1 bg-black flex flex-col items-center justify-center text-white p-6">
                <div className="w-14 h-14 rounded-2xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center mb-5 animate-pulse">
                  <span className="font-mono text-lg font-bold text-emerald-400">ART</span>
                </div>
                <div className="text-sm font-semibold tracking-wide">android</div>
                <div className="text-[11px] text-slate-400 mt-1 font-mono">
                  Booting {profile.androidVersion} ({profile.abi})
                </div>
                <div className="w-36 h-1 bg-slate-800 rounded-full overflow-hidden mt-5">
                  <div className="h-full bg-emerald-400 w-2/3 animate-pulse rounded-full" />
                </div>
              </div>
            ) : (
              <div
                className={`relative flex-1 flex flex-col overflow-hidden ${
                  hardware.showLayoutBounds ? 'android-layout-bounds' : ''
                }`}
              >
                <StatusBar
                  hardware={hardware}
                  timeStr={timeStr}
                  notifications={notifications}
                  onOpenShade={() => setShadeOpen((o) => !o)}
                  cutoutStyle={profile.cutoutStyle}
                  isDarkSurface={isDarkStatus}
                />

                {hardware.isLocked ? (
                  <div dir="ltr" className="relative flex-1 flex flex-col justify-between p-6 text-white">
                    <img
                      src={WALLPAPER_ASSETS.dunes}
                      alt="Lockscreen wallpaper"
                      referrerPolicy="no-referrer"
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-slate-950/45" />

                    <div className="relative z-10 text-center pt-6">
                      <Lock className="w-4 h-4 mx-auto mb-3 opacity-80" />
                      <div className="text-6xl font-bold tabular-nums tracking-tight">
                        {timeStr}
                      </div>
                      <div className="text-sm font-medium opacity-90 mt-1">{dateStr}</div>
                      <div className="text-xs text-teal-300 mt-2">
                        {hardware.locationEnabled ? hardware.gpsCity : 'Location Off'} · 24°C
                      </div>
                    </div>

                    {notifications.length > 0 && (
                      <div className="relative z-10 space-y-1.5 my-auto">
                        {notifications.slice(0, 2).map((n) => (
                          <div
                            key={n.id}
                            className="bg-slate-900/75 backdrop-blur-md rounded-2xl px-3.5 py-2.5 border border-white/10"
                          >
                            <div className="text-[10px] text-teal-300 font-semibold">
                              {n.appName}
                            </div>
                            <div className="text-xs font-medium truncate">{n.title}</div>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="relative z-10 flex flex-col items-center pb-2">
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateHardware(
                            { isLocked: false },
                            'KeyguardService',
                            'Device unlocked via virtual biometric sensor'
                          )
                        }
                        className="w-14 h-14 rounded-full bg-white/15 hover:bg-teal-500/30 border border-white/30 backdrop-blur-md flex items-center justify-center cursor-pointer transition-all active:scale-95"
                        title="Unlock with Fingerprint"
                      >
                        <Fingerprint className="w-7 h-7 text-teal-300" />
                      </button>
                      <span className="text-[11px] text-white/80 mt-2">
                        Tap sensor to unlock
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="relative flex-1 flex flex-col overflow-hidden">
                    {renderAppContent()}

                    {recentsOpen && (
                      <div
                        dir="ltr"
                        className="absolute inset-0 z-30 bg-slate-950/90 backdrop-blur-xl text-white p-4 flex flex-col"
                      >
                        <div className="flex items-center justify-between mb-3">
                          <span className="text-xs font-semibold">Recent Apps</span>
                          <div className="flex items-center gap-2">
                            {recentApps.length > 0 && (
                              <button
                                type="button"
                                onClick={() => {
                                  onClearRecentApps();
                                  setRecentsOpen(false);
                                }}
                                className="text-[11px] text-teal-400 font-semibold cursor-pointer"
                              >
                                Clear all
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setRecentsOpen(false)}
                              className="p-1 rounded-lg bg-white/10 cursor-pointer"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {recentApps.length === 0 ? (
                          <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
                            No recent tasks
                          </div>
                        ) : (
                          <div className="flex-1 overflow-y-auto emulator-scroll space-y-2.5">
                            {recentApps.map((rApp) => (
                              <div
                                key={rApp}
                                className="p-3 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-between"
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRecentsOpen(false);
                                    onLaunchApp(rApp);
                                  }}
                                  className="flex-1 text-left cursor-pointer"
                                >
                                  <div className="text-xs font-bold">
                                    {rApp === 'custom-app'
                                      ? projectConfig.appName
                                      : APP_TITLES[rApp]}
                                  </div>
                                  <div className="text-[10px] text-slate-400 font-mono">
                                    {rApp === 'custom-app'
                                      ? projectConfig.packageName
                                      : `com.android.${rApp}`}
                                  </div>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onCloseRecentApp(rApp)}
                                  className="p-1.5 rounded-lg bg-white/10 hover:bg-rose-500/20 hover:text-rose-400 cursor-pointer"
                                  title="Close app"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Gboard On-Screen Touch Keyboard */}
                {!hardware.isLocked && (
                  <VirtualKeyboard
                    isOpen={keyboardOpen}
                    darkMode={hardware.darkMode}
                    onClose={() => setKeyboardOpen(false)}
                    onKeyPress={(k) => injectVirtualKey('char', k)}
                    onBackspace={() => injectVirtualKey('backspace')}
                    onEnter={() => injectVirtualKey('enter')}
                  />
                )}

                {/* Android Navigation Bar + Virtual Keyboard Toggle */}
                {!hardware.isLocked && (
                  <div
                    dir="ltr"
                    className={`h-10 px-5 flex items-center justify-between shrink-0 z-20 ${
                      activeApp === 'home' || hardware.darkMode
                        ? 'bg-slate-950/90 text-white/85'
                        : 'bg-white/95 text-slate-800 border-t border-slate-200'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (recentsOpen) setRecentsOpen(false);
                        else if (shadeOpen) setShadeOpen(false);
                        else onNavigateBack();
                      }}
                      className="p-2 rounded-full hover:bg-slate-500/15 cursor-pointer"
                      title="Android Back"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShadeOpen(false);
                        setRecentsOpen(false);
                        onGoHome();
                      }}
                      className="p-2 rounded-full hover:bg-slate-500/15 cursor-pointer"
                      title="Android Home"
                    >
                      <Circle className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShadeOpen(false);
                        setRecentsOpen((r) => !r);
                      }}
                      className="p-2 rounded-full hover:bg-slate-500/15 cursor-pointer"
                      title="Android Recents"
                    >
                      <Square className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setKeyboardOpen((k) => !k)}
                      className={`p-1.5 rounded-full cursor-pointer ${
                        keyboardOpen ? 'text-teal-400 bg-teal-500/15' : 'opacity-70 hover:opacity-100'
                      }`}
                      title="Toggle On-Screen Keyboard (Gboard)"
                    >
                      <Keyboard className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <QuickSettingsShade
                  isOpen={shadeOpen}
                  hardware={hardware}
                  timeStr={timeStr}
                  dateStr={dateStr}
                  notifications={notifications}
                  onClose={() => setShadeOpen(false)}
                  onUpdateHardware={onUpdateHardware}
                  onDismissNotification={onDismissNotification}
                  onClearNotifications={onClearNotifications}
                  onLaunchApp={(appId) => {
                    setShadeOpen(false);
                    onLaunchApp(appId);
                  }}
                />

                {hardware.showVolumeHud && (
                  <div
                    dir="ltr"
                    className="absolute right-3 top-20 z-50 w-10 py-3 px-2 rounded-2xl bg-slate-900/95 border border-white/15 text-white flex flex-col items-center gap-2 shadow-xl"
                  >
                    <Volume2 className="w-4 h-4 text-teal-400" />
                    <div className="h-24 w-1.5 bg-slate-700 rounded-full overflow-hidden flex flex-col justify-end">
                      <div
                        className="w-full bg-teal-400 rounded-full transition-all"
                        style={{ height: `${hardware.volume}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-mono tabular-nums">
                      {hardware.volume}
                    </span>
                  </div>
                )}

                {hardware.powerMenuOpen && (
                  <div
                    dir="ltr"
                    className="absolute inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-6"
                  >
                    <div className="w-full max-w-[230px] bg-slate-900 border border-slate-700 rounded-3xl p-4 text-white space-y-2 shadow-2xl">
                      <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                        <span className="text-xs font-semibold">Power Options</span>
                        <button
                          type="button"
                          onClick={() => onUpdateHardware({ powerMenuOpen: false })}
                          className="p-1 text-slate-400 hover:text-white cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateHardware(
                            { powerMenuOpen: false, isScreenOn: false, isLocked: true },
                            'PowerManager',
                            'Screen sleep requested'
                          );
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs cursor-pointer"
                      >
                        <Power className="w-4 h-4 text-rose-400" />
                        <span>Sleep / Lock Screen</span>
                      </button>
                      <button
                        type="button"
                        onClick={onRestartDevice}
                        className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4 text-amber-400" />
                        <span>Restart Android OS</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onUpdateHardware({ powerMenuOpen: false });
                          onTakeScreenshot();
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs cursor-pointer"
                      >
                        <Camera className="w-4 h-4 text-teal-400" />
                        <span>Screenshot</span>
                      </button>
                    </div>
                  </div>
                )}

                {buildProgress.isBuilding && (
                  <div
                    dir="ltr"
                    className="absolute inset-0 z-50 bg-slate-950/92 backdrop-blur-md text-white flex flex-col items-center justify-center p-6 text-center"
                  >
                    <div
                      className="w-12 h-12 rounded-2xl flex items-center justify-center mb-4 animate-pulse"
                      style={{ backgroundColor: projectConfig.primaryColor }}
                    >
                      <span className="font-mono text-xs font-bold">APK</span>
                    </div>
                    <div className="text-sm font-bold">{projectConfig.appName}</div>
                    <div className="text-[11px] font-mono text-teal-300 mt-1">
                      {buildProgress.stages[buildProgress.stageIndex]}
                    </div>
                    <div className="w-44 h-1.5 bg-slate-800 rounded-full overflow-hidden mt-4">
                      <div
                        className="h-full bg-teal-400 transition-all duration-300"
                        style={{
                          width: `${
                            ((buildProgress.stageIndex + 1) / buildProgress.stages.length) * 100
                          }%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {hardware.showFpsOverlay && (
                  <div
                    dir="ltr"
                    className="absolute top-10 left-3 z-40 px-2 py-0.5 rounded bg-black/75 text-emerald-400 font-mono text-[10px] tabular-nums pointer-events-none"
                  >
                    {fpsValue} fps · 8.3ms
                  </div>
                )}

                {hardware.showPointerLocation && pointerCoords && (
                  <div className="absolute inset-0 pointer-events-none z-50">
                    <div className="bg-black/80 text-emerald-300 font-mono text-[10px] px-2 py-0.5 tabular-nums">
                      P: 1 / 1 | X: {pointerCoords.x}.0 Y: {pointerCoords.y}.0
                    </div>
                    <div
                      className="absolute top-0 bottom-0 w-px bg-cyan-400/70"
                      style={{ left: pointerCoords.x }}
                    />
                    <div
                      className="absolute left-0 right-0 h-px bg-cyan-400/70"
                      style={{ top: pointerCoords.y }}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
