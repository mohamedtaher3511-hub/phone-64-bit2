import React, { useState } from 'react';
import {
  Battery,
  ChevronRight,
  Code2,
  Image as ImageIcon,
  Info,
  MapPin,
  Moon,
  Wifi,
} from 'lucide-react';
import { DeviceProfile, HardwareState } from '../../../types/android';

interface SettingsAppProps {
  hardware: HardwareState;
  profile: DeviceProfile;
  onUpdateHardware: (patch: Partial<HardwareState>, logTag?: string, logMsg?: string) => void;
}

type SettingsScreen = 'root' | 'network' | 'display' | 'battery' | 'developer' | 'about';

export const SettingsApp: React.FC<SettingsAppProps> = ({
  hardware,
  profile,
  onUpdateHardware,
}) => {
  const [screen, setScreen] = useState<SettingsScreen>('root');
  const isDark = hardware.darkMode;
  const surface = isDark ? 'bg-slate-950 text-slate-100' : 'bg-slate-50 text-slate-900';
  const card = isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200';
  const muted = isDark ? 'text-slate-400' : 'text-slate-500';

  const Header = ({ title }: { title: string }) => (
    <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-200/10 shrink-0">
      {screen !== 'root' && (
        <button
          type="button"
          onClick={() => setScreen('root')}
          className="text-xs font-semibold text-teal-500 hover:underline cursor-pointer"
        >
          ← Back
        </button>
      )}
      <h2 className="text-sm font-bold">{title}</h2>
    </div>
  );

  return (
    <div dir="ltr" className={`flex-1 flex flex-col overflow-hidden ${surface}`}>
      <Header
        title={
          screen === 'root'
            ? 'Settings'
            : screen === 'network'
            ? 'Network & internet'
            : screen === 'display'
            ? 'Display & wallpaper'
            : screen === 'battery'
            ? 'Battery'
            : screen === 'developer'
            ? 'Developer options'
            : 'About emulated device'
        }
      />

      <div className="flex-1 overflow-y-auto emulator-scroll p-3.5 space-y-2.5">
        {screen === 'root' && (
          <>
            {[
              {
                id: 'network',
                title: 'Network & internet',
                sub: hardware.airplaneMode
                  ? 'Airplane mode is on'
                  : hardware.wifiEnabled
                  ? `Wi-Fi · ${hardware.wifiNetwork}`
                  : 'Mobile data only',
                icon: Wifi,
              },
              {
                id: 'display',
                title: 'Display & wallpaper',
                sub: `${hardware.darkMode ? 'Dark theme' : 'Light theme'} · ${hardware.brightness}% brightness`,
                icon: Moon,
              },
              {
                id: 'battery',
                title: 'Battery',
                sub: `${hardware.batteryLevel}% ${hardware.isCharging ? '· Charging (AC)' : '· Discharging'}`,
                icon: Battery,
              },
              {
                id: 'developer',
                title: 'Developer options',
                sub: 'Layout bounds, Pointer coordinates, FPS',
                icon: Code2,
              },
              {
                id: 'about',
                title: 'About emulated device',
                sub: `${profile.name} · ${profile.androidVersion}`,
                icon: Info,
              },
            ].map((row) => {
              const Icon = row.icon;
              return (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => setScreen(row.id as SettingsScreen)}
                  className={`w-full p-3 rounded-2xl border flex items-center justify-between gap-3 text-left cursor-pointer hover:border-teal-500/40 transition-colors ${card}`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-teal-500/15 text-teal-500 flex items-center justify-center shrink-0">
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{row.title}</div>
                      <div className={`text-[11px] truncate ${muted}`}>{row.sub}</div>
                    </div>
                  </div>
                  <ChevronRight className={`w-4 h-4 shrink-0 ${muted}`} />
                </button>
              );
            })}

            <div className={`p-3 rounded-2xl border flex items-center justify-between ${card}`}>
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-500 flex items-center justify-center">
                  <MapPin className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs font-semibold">Location (GPS)</div>
                  <div className={`text-[11px] ${muted}`}>{hardware.gpsCity}</div>
                </div>
              </div>
              <input
                type="checkbox"
                checked={hardware.locationEnabled}
                onChange={(e) =>
                  onUpdateHardware(
                    { locationEnabled: e.target.checked },
                    'LocationManager',
                    `GPS enabled=${e.target.checked}`
                  )
                }
                className="w-4 h-4 accent-teal-500 cursor-pointer"
              />
            </div>
          </>
        )}

        {screen === 'network' && (
          <div className="space-y-3">
            <div className={`p-3 rounded-2xl border flex items-center justify-between ${card}`}>
              <div>
                <div className="text-xs font-semibold">Wi-Fi</div>
                <div className={`text-[11px] ${muted}`}>{hardware.wifiNetwork}</div>
              </div>
              <input
                type="checkbox"
                checked={hardware.wifiEnabled}
                onChange={(e) =>
                  onUpdateHardware(
                    { wifiEnabled: e.target.checked, airplaneMode: false },
                    'WifiService',
                    `Wi-Fi enabled=${e.target.checked}`
                  )
                }
                className="w-4 h-4 accent-teal-500 cursor-pointer"
              />
            </div>

            <div className={`p-3 rounded-2xl border space-y-2 ${card}`}>
              <div className="text-xs font-semibold">Saved Networks</div>
              {['AndroidWifi-5G', 'Studio-Lab-Fiber', 'Guest-LAN'].map((ssid) => (
                <button
                  key={ssid}
                  type="button"
                  onClick={() =>
                    onUpdateHardware(
                      { wifiNetwork: ssid, wifiEnabled: true, airplaneMode: false },
                      'WifiService',
                      `Connected to SSID "${ssid}"`
                    )
                  }
                  className="w-full flex items-center justify-between py-1.5 text-xs cursor-pointer"
                >
                  <span>{ssid}</span>
                  {hardware.wifiNetwork === ssid && hardware.wifiEnabled && (
                    <span className="text-[11px] text-teal-500 font-semibold">Connected</span>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        {screen === 'display' && (
          <div className="space-y-3">
            <div className={`p-3 rounded-2xl border flex items-center justify-between ${card}`}>
              <div>
                <div className="text-xs font-semibold">Dark theme</div>
                <div className={`text-[11px] ${muted}`}>System-wide Material You dark palette</div>
              </div>
              <input
                type="checkbox"
                checked={hardware.darkMode}
                onChange={(e) =>
                  onUpdateHardware(
                    { darkMode: e.target.checked },
                    'UiModeManager',
                    `Night mode=${e.target.checked}`
                  )
                }
                className="w-4 h-4 accent-teal-500 cursor-pointer"
              />
            </div>

            <div className={`p-3 rounded-2xl border space-y-2 ${card}`}>
              <div className="flex items-center gap-2 text-xs font-semibold">
                <ImageIcon className="w-4 h-4 text-teal-500" />
                <span>Home Wallpaper</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'material', label: 'Material Waves' },
                  { id: 'dunes', label: 'Twilight Dunes' },
                ].map((wp) => (
                  <button
                    key={wp.id}
                    type="button"
                    onClick={() =>
                      onUpdateHardware(
                        { wallpaper: wp.id as 'material' | 'dunes' },
                        'WallpaperManager',
                        `Wallpaper updated to ${wp.id}`
                      )
                    }
                    className={`py-2 px-3 rounded-xl text-xs font-medium border cursor-pointer ${
                      hardware.wallpaper === wp.id
                        ? 'border-teal-500 bg-teal-500/10 text-teal-500'
                        : card
                    }`}
                  >
                    {wp.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {screen === 'battery' && (
          <div className={`p-4 rounded-2xl border space-y-3 ${card}`}>
            <div className="text-2xl font-bold tabular-nums">{hardware.batteryLevel}%</div>
            <div className={`text-xs ${muted}`}>
              {hardware.isCharging ? 'AC Charging · Fast charging active' : 'On battery · ~11h 40m left'}
            </div>
            <input
              type="range"
              min={5}
              max={100}
              value={hardware.batteryLevel}
              onChange={(e) =>
                onUpdateHardware({ batteryLevel: Number(e.target.value) })
              }
              className="w-full accent-teal-500 cursor-pointer"
            />
          </div>
        )}

        {screen === 'developer' && (
          <div className="space-y-2.5">
            {[
              {
                key: 'showLayoutBounds',
                title: 'Show layout bounds',
                sub: 'Draw View & Compose clip bounds on screen',
                val: hardware.showLayoutBounds,
              },
              {
                key: 'showPointerLocation',
                title: 'Pointer location',
                sub: 'Overlay live touch X/Y coordinates',
                val: hardware.showPointerLocation,
              },
              {
                key: 'showFpsOverlay',
                title: 'Show refresh rate (FPS)',
                sub: 'Display live frame rate HUD',
                val: hardware.showFpsOverlay,
              },
            ].map((opt) => (
              <div key={opt.key} className={`p-3 rounded-2xl border flex items-center justify-between ${card}`}>
                <div className="pr-2">
                  <div className="text-xs font-semibold">{opt.title}</div>
                  <div className={`text-[11px] ${muted}`}>{opt.sub}</div>
                </div>
                <input
                  type="checkbox"
                  checked={opt.val}
                  onChange={(e) =>
                    onUpdateHardware(
                      { [opt.key]: e.target.checked } as Partial<HardwareState>,
                      'DeveloperOptions',
                      `${opt.key}=${e.target.checked}`
                    )
                  }
                  className="w-4 h-4 accent-teal-500 cursor-pointer shrink-0"
                />
              </div>
            ))}
          </div>
        )}

        {screen === 'about' && (
          <div className={`p-3.5 rounded-2xl border space-y-2 text-xs ${card}`}>
            {[
              ['Device name', profile.name],
              ['Manufacturer', profile.manufacturer],
              ['Android version', `${profile.androidVersion} (API ${profile.apiLevel})`],
              ['Resolution', `${profile.resolution} · ${profile.dpi}`],
              ['CPU / ABI', profile.abi],
              ['Build number', 'AP3A.241105.008'],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between py-1 border-b border-slate-500/10 last:border-0">
                <span className={muted}>{k}</span>
                <span className="font-mono font-medium text-right">{v}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
