import React from 'react';
import {
  Activity,
  BatteryCharging,
  BellPlus,
  Camera,
  MapPin,
  Power,
  RotateCcw,
  RotateCw,
  Volume1,
  Volume2,
  Wifi,
} from 'lucide-react';
import { GPS_PRESETS } from '../../data/deviceProfiles';
import { HardwareState, StudioLang } from '../../types/android';
import { STUDIO_COPY } from '../../utils/i18n';

interface ExtendedControlsPanelProps {
  lang: StudioLang;
  hardware: HardwareState;
  onUpdateHardware: (patch: Partial<HardwareState>, logTag?: string, logMsg?: string) => void;
  onPowerPress: () => void;
  onOpenPowerMenu: () => void;
  onRestartDevice: () => void;
  onVolumeChange: (delta: number) => void;
  onTakeScreenshot: () => void;
  onShakeDevice: () => void;
  onDispatchNotification: (title: string, body: string) => void;
  onSimulateIncomingSms: () => void;
}

export const ExtendedControlsPanel: React.FC<ExtendedControlsPanelProps> = ({
  lang,
  hardware,
  onUpdateHardware,
  onPowerPress,
  onOpenPowerMenu,
  onRestartDevice,
  onVolumeChange,
  onTakeScreenshot,
  onShakeDevice,
  onDispatchNotification,
  onSimulateIncomingSms,
}) => {
  const t = STUDIO_COPY[lang];

  return (
    <div className="space-y-5 text-xs">
      {/* Hardware Quick Actions */}
      <div>
        <div className="font-semibold text-slate-800 dark:text-slate-200 mb-2.5">
          {t.hardwareControls}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onPowerPress}
            className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-teal-500/50 cursor-pointer transition-colors"
          >
            <Power className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <span className="truncate">{t.powerBtn}</span>
          </button>
          <button
            type="button"
            onClick={onOpenPowerMenu}
            className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-teal-500/50 cursor-pointer transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5 text-rose-500 shrink-0" />
            <span className="truncate">{t.restartDevice}</span>
          </button>
          <button
            type="button"
            onClick={() => onVolumeChange(10)}
            className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-teal-500/50 cursor-pointer transition-colors"
          >
            <Volume2 className="w-3.5 h-3.5 text-teal-500 shrink-0" />
            <span className="truncate">{t.volumeUp}</span>
          </button>
          <button
            type="button"
            onClick={() => onVolumeChange(-10)}
            className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-teal-500/50 cursor-pointer transition-colors"
          >
            <Volume1 className="w-3.5 h-3.5 text-teal-500 shrink-0" />
            <span className="truncate">{t.volumeDown}</span>
          </button>
          <button
            type="button"
            onClick={() =>
              onUpdateHardware(
                {
                  orientation:
                    hardware.orientation === 'portrait' ? 'landscape' : 'portrait',
                },
                'WindowManager',
                `Orientation rotated to ${
                  hardware.orientation === 'portrait' ? 'landscape' : 'portrait'
                }`
              )
            }
            className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-teal-500/50 cursor-pointer transition-colors"
          >
            <RotateCw className="w-3.5 h-3.5 text-sky-500 shrink-0" />
            <span className="truncate">{t.rotateBtn}</span>
          </button>
          <button
            type="button"
            onClick={onTakeScreenshot}
            className="flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-teal-500/50 cursor-pointer transition-colors"
          >
            <Camera className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
            <span className="truncate">{t.screenshotBtn}</span>
          </button>
        </div>
        <button
          type="button"
          onClick={onRestartDevice}
          className="mt-2 w-full py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70 text-[11px] font-medium cursor-pointer"
        >
          Cold Boot / Restart Android Kernel
        </button>
      </div>

      {/* Battery & Charging */}
      <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
            <BatteryCharging className="w-3.5 h-3.5 text-emerald-500" />
            {t.batterySection}
          </span>
          <span className="font-mono tabular-nums text-teal-600 dark:text-teal-400 font-semibold">
            {hardware.batteryLevel}%
          </span>
        </div>
        <input
          type="range"
          min={1}
          max={100}
          value={hardware.batteryLevel}
          onChange={(e) =>
            onUpdateHardware(
              { batteryLevel: Number(e.target.value) },
              'BatteryService',
              `Battery level set to ${e.target.value}%`
            )
          }
          className="w-full accent-teal-500 cursor-pointer"
        />
        <label className="flex items-center justify-between cursor-pointer text-slate-600 dark:text-slate-300">
          <span>{t.chargingToggle}</span>
          <input
            type="checkbox"
            checked={hardware.isCharging}
            onChange={(e) =>
              onUpdateHardware(
                { isCharging: e.target.checked },
                'BatteryService',
                `AC charger connected=${e.target.checked}`
              )
            }
            className="w-4 h-4 accent-teal-500 cursor-pointer"
          />
        </label>
      </div>

      {/* Network & Push Notifications */}
      <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
        <div className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
          <Wifi className="w-3.5 h-3.5 text-sky-500" />
          {t.networkSection}
        </div>
        <div className="grid grid-cols-4 gap-1 bg-slate-100 dark:bg-slate-900 p-1 rounded-xl">
          {(['5G', 'LTE', '3G', 'Offline'] as const).map((net) => (
            <button
              key={net}
              type="button"
              onClick={() =>
                onUpdateHardware(
                  { cellularType: net, airplaneMode: false },
                  'TelephonyRegistry',
                  `Cellular data type=${net}`
                )
              }
              className={`py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors ${
                hardware.cellularType === net && !hardware.airplaneMode
                  ? 'bg-white dark:bg-slate-800 text-teal-600 dark:text-teal-400 shadow-sm'
                  : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {net}
            </button>
          ))}
        </div>

        <label className="flex items-center justify-between cursor-pointer text-slate-600 dark:text-slate-300">
          <span>{t.airplaneMode}</span>
          <input
            type="checkbox"
            checked={hardware.airplaneMode}
            onChange={(e) =>
              onUpdateHardware(
                { airplaneMode: e.target.checked },
                'ConnectivityManager',
                `Airplane mode=${e.target.checked}`
              )
            }
            className="w-4 h-4 accent-teal-500 cursor-pointer"
          />
        </label>

        <button
          type="button"
          onClick={() =>
            onDispatchNotification(
              'Firebase Cloud Messaging',
              `Push payload delivered in ${hardware.gpsCity}`
            )
          }
          className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl bg-teal-600/15 text-teal-700 dark:text-teal-300 hover:bg-teal-600/25 font-medium cursor-pointer transition-colors"
        >
          <BellPlus className="w-3.5 h-3.5" />
          <span>{t.sendNotification}</span>
        </button>

        <button
          type="button"
          onClick={onSimulateIncomingSms}
          className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-teal-500/50 text-slate-700 dark:text-slate-300 font-medium cursor-pointer transition-colors"
        >
          <span>{lang === 'ar' ? 'إرسال رسالة SMS واردة للهاتف' : 'Simulate Incoming SMS'}</span>
        </button>
      </div>

      {/* GPS Location */}
      <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
        <div className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
          <MapPin className="w-3.5 h-3.5 text-teal-500" />
          {t.locationSection}
        </div>
        <select
          value={hardware.gpsCity}
          onChange={(e) => {
            const preset = GPS_PRESETS.find((p) => p.city === e.target.value);
            if (preset) {
              onUpdateHardware(
                {
                  gpsCity: preset.city,
                  gpsLat: preset.lat,
                  gpsLng: preset.lng,
                  locationEnabled: true,
                },
                'GnssLocationProvider',
                `Mock GPS set to ${preset.city} (${preset.lat}, ${preset.lng})`
              );
            }
          }}
          className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs focus:outline-none"
        >
          {GPS_PRESETS.map((p) => (
            <option key={p.city} value={p.city}>
              {p.city}
            </option>
          ))}
        </select>
        <div className="grid grid-cols-2 gap-2 font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
          <div className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-900">
            Lat: {hardware.gpsLat.toFixed(4)}
          </div>
          <div className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-900">
            Lng: {hardware.gpsLng.toFixed(4)}
          </div>
        </div>
      </div>

      {/* Sensors & Motion */}
      <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-indigo-400" />
            {t.sensorsSection}
          </span>
          <button
            type="button"
            onClick={onShakeDevice}
            className="px-2.5 py-1 rounded-lg bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 font-semibold cursor-pointer hover:bg-indigo-500/25"
          >
            {t.shakeDevice}
          </button>
        </div>

        <div className="space-y-1.5">
          <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-500">
            <span>Tilt X (Roll)</span>
            <span>{hardware.accelX.toFixed(1)} m/s²</span>
          </div>
          <input
            type="range"
            min={-9.8}
            max={9.8}
            step={0.2}
            value={hardware.accelX}
            onChange={(e) =>
              onUpdateHardware({ accelX: Number(e.target.value) })
            }
            className="w-full accent-indigo-500 cursor-pointer"
          />
        </div>
      </div>

      {/* Developer Overlays */}
      <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
        <div className="font-semibold text-slate-800 dark:text-slate-200">
          {t.devOverlaySection}
        </div>
        {[
          { key: 'showLayoutBounds', label: t.layoutBounds, val: hardware.showLayoutBounds },
          { key: 'showPointerLocation', label: t.pointerLocation, val: hardware.showPointerLocation },
          { key: 'showFpsOverlay', label: t.fpsOverlay, val: hardware.showFpsOverlay },
        ].map((item) => (
          <label
            key={item.key}
            className="flex items-center justify-between cursor-pointer text-slate-600 dark:text-slate-300 py-0.5"
          >
            <span>{item.label}</span>
            <input
              type="checkbox"
              checked={item.val}
              onChange={(e) =>
                onUpdateHardware(
                  { [item.key]: e.target.checked } as Partial<HardwareState>,
                  'DeveloperOptions',
                  `${item.key}=${e.target.checked}`
                )
              }
              className="w-4 h-4 accent-teal-500 cursor-pointer"
            />
          </label>
        ))}
      </div>
    </div>
  );
};
