import React from 'react';
import {
  Bluetooth,
  Flashlight,
  MapPin,
  Moon,
  Plane,
  RotateCw,
  Settings,
  Signal,
  Sun,
  Trash2,
  VolumeX,
  Wifi,
  X,
} from 'lucide-react';
import { AppId, HardwareState, NotificationItem } from '../../types/android';

interface QuickSettingsShadeProps {
  isOpen: boolean;
  hardware: HardwareState;
  timeStr: string;
  dateStr: string;
  notifications: NotificationItem[];
  onClose: () => void;
  onUpdateHardware: (patch: Partial<HardwareState>, logTag?: string, logMsg?: string) => void;
  onDismissNotification: (id: string) => void;
  onClearNotifications: () => void;
  onLaunchApp: (appId: AppId) => void;
}

export const QuickSettingsShade: React.FC<QuickSettingsShadeProps> = ({
  isOpen,
  hardware,
  timeStr,
  dateStr,
  notifications,
  onClose,
  onUpdateHardware,
  onDismissNotification,
  onClearNotifications,
  onLaunchApp,
}) => {
  if (!isOpen) return null;

  const tiles = [
    {
      id: 'wifi',
      label: hardware.wifiEnabled ? hardware.wifiNetwork : 'Wi-Fi Off',
      sub: 'Internet',
      active: hardware.wifiEnabled && !hardware.airplaneMode,
      icon: Wifi,
      onClick: () =>
        onUpdateHardware(
          { wifiEnabled: !hardware.wifiEnabled, airplaneMode: false },
          'WifiService',
          `setWifiEnabled(${!hardware.wifiEnabled})`
        ),
    },
    {
      id: 'cellular',
      label: hardware.airplaneMode ? 'Offline' : hardware.cellularType,
      sub: 'Mobile Data',
      active: !hardware.airplaneMode && hardware.cellularType !== 'Offline',
      icon: Signal,
      onClick: () => {
        const nextType =
          hardware.cellularType === '5G'
            ? 'LTE'
            : hardware.cellularType === 'LTE'
            ? 'Offline'
            : '5G';
        onUpdateHardware(
          { cellularType: nextType, airplaneMode: false },
          'TelephonyManager',
          `Network mode switched to ${nextType}`
        );
      },
    },
    {
      id: 'bluetooth',
      label: hardware.bluetoothEnabled ? 'Bluetooth On' : 'Bluetooth',
      sub: hardware.bluetoothEnabled ? 'Ready' : 'Off',
      active: hardware.bluetoothEnabled,
      icon: Bluetooth,
      onClick: () =>
        onUpdateHardware(
          { bluetoothEnabled: !hardware.bluetoothEnabled },
          'BluetoothAdapter',
          `Bluetooth state=${!hardware.bluetoothEnabled ? 'ON' : 'OFF'}`
        ),
    },
    {
      id: 'flashlight',
      label: 'Flashlight',
      sub: hardware.flashlightOn ? 'On' : 'Off',
      active: hardware.flashlightOn,
      icon: Flashlight,
      onClick: () =>
        onUpdateHardware(
          { flashlightOn: !hardware.flashlightOn },
          'CameraManager',
          `setTorchMode(0, ${!hardware.flashlightOn})`
        ),
    },
    {
      id: 'dark',
      label: 'Dark Theme',
      sub: hardware.darkMode ? 'On' : 'Off',
      active: hardware.darkMode,
      icon: Moon,
      onClick: () =>
        onUpdateHardware(
          { darkMode: !hardware.darkMode },
          'UiModeManager',
          `Night mode changed to ${!hardware.darkMode ? 'MODE_NIGHT_YES' : 'MODE_NIGHT_NO'}`
        ),
    },
    {
      id: 'rotate',
      label: 'Auto-rotate',
      sub: hardware.orientation === 'landscape' ? 'Landscape' : 'Portrait',
      active: hardware.autoRotate,
      icon: RotateCw,
      onClick: () =>
        onUpdateHardware(
          {
            autoRotate: !hardware.autoRotate,
            orientation: hardware.orientation === 'portrait' ? 'landscape' : 'portrait',
          },
          'WindowManager',
          `Display orientation rotated`
        ),
    },
    {
      id: 'location',
      label: 'Location',
      sub: hardware.locationEnabled ? 'GPS Active' : 'Paused',
      active: hardware.locationEnabled,
      icon: MapPin,
      onClick: () =>
        onUpdateHardware(
          { locationEnabled: !hardware.locationEnabled },
          'LocationManagerService',
          `GPS provider enabled=${!hardware.locationEnabled}`
        ),
    },
    {
      id: 'airplane',
      label: 'Airplane',
      sub: hardware.airplaneMode ? 'On' : 'Off',
      active: hardware.airplaneMode,
      icon: Plane,
      onClick: () =>
        onUpdateHardware(
          {
            airplaneMode: !hardware.airplaneMode,
            wifiEnabled: hardware.airplaneMode ? true : false,
          },
          'ConnectivityService',
          `Airplane mode=${!hardware.airplaneMode}`
        ),
    },
  ];

  return (
    <div
      dir="ltr"
      className="absolute inset-0 z-40 flex flex-col bg-slate-950/92 backdrop-blur-xl text-white p-4 overflow-y-auto emulator-scroll animate-in fade-in duration-150"
    >
      {/* Header row */}
      <div className="flex items-center justify-between mb-3 pt-1">
        <div>
          <div className="text-lg font-semibold tabular-nums leading-tight">{timeStr}</div>
          <div className="text-[11px] text-slate-400">{dateStr}</div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              onUpdateHardware(
                { dndEnabled: !hardware.dndEnabled },
                'NotificationManager',
                `Do Not Disturb=${!hardware.dndEnabled}`
              )
            }
            className={`p-2 rounded-full transition-colors ${
              hardware.dndEnabled ? 'bg-amber-500/20 text-amber-300' : 'bg-white/10 text-slate-300 hover:bg-white/15'
            }`}
            title="Do Not Disturb"
          >
            <VolumeX className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onLaunchApp('settings');
            }}
            className="p-2 rounded-full bg-white/10 text-slate-200 hover:bg-white/15 transition-colors"
            title="Open Settings"
          >
            <Settings className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full bg-white/10 text-slate-200 hover:bg-white/15 transition-colors"
            title="Close Shade"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Brightness slider */}
      <div className="flex items-center gap-3 bg-white/10 rounded-2xl px-3.5 py-2.5 mb-3">
        <Sun className="w-4 h-4 text-amber-300 shrink-0" />
        <input
          type="range"
          min={25}
          max={100}
          value={hardware.brightness}
          onChange={(e) =>
            onUpdateHardware({ brightness: Number(e.target.value) })
          }
          className="w-full accent-teal-400 cursor-pointer h-1.5"
          aria-label="Screen brightness"
        />
        <span className="text-[11px] text-slate-300 tabular-nums w-8 text-right">
          {hardware.brightness}%
        </span>
      </div>

      {/* Quick settings 2x4 grid */}
      <div className="grid grid-cols-2 gap-2 mb-4">
        {tiles.map((tile) => {
          const Icon = tile.icon;
          return (
            <button
              key={tile.id}
              type="button"
              onClick={tile.onClick}
              className={`flex items-center gap-2.5 px-3 py-2.5 rounded-2xl text-left transition-all cursor-pointer ${
                tile.active
                  ? 'bg-teal-400 text-slate-950 font-semibold'
                  : 'bg-white/10 text-slate-200 hover:bg-white/15'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <div className="min-w-0">
                <div className="text-xs truncate leading-tight">{tile.label}</div>
                <div
                  className={`text-[10px] truncate ${
                    tile.active ? 'text-slate-800' : 'text-slate-400'
                  }`}
                >
                  {tile.sub}
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Notifications list */}
      <div className="flex-1 flex flex-col min-h-0">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-medium text-slate-400">
            Notifications ({notifications.length})
          </span>
          {notifications.length > 0 && (
            <button
              type="button"
              onClick={onClearNotifications}
              className="flex items-center gap-1 text-[11px] text-teal-300 hover:text-teal-200 cursor-pointer"
            >
              <Trash2 className="w-3 h-3" />
              Clear all
            </button>
          )}
        </div>

        {notifications.length === 0 ? (
          <div className="flex-1 flex items-center justify-center text-xs text-slate-500 py-8">
            No notifications
          </div>
        ) : (
          <div className="space-y-2">
            {notifications.map((notif) => (
              <div
                key={notif.id}
                className="bg-white/10 hover:bg-white/15 rounded-2xl p-3 transition-colors"
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onLaunchApp(notif.appId);
                    }}
                    className="flex-1 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-1.5 text-[10px] text-slate-400 mb-0.5">
                      <span className="font-medium text-teal-300">{notif.appName}</span>
                      <span>·</span>
                      <span className="tabular-nums">{notif.time}</span>
                    </div>
                    <div className="text-xs font-semibold text-white">{notif.title}</div>
                    <div className="text-[11px] text-slate-300 line-clamp-2 mt-0.5">
                      {notif.body}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDismissNotification(notif.id)}
                    className="p-1 rounded-full text-slate-400 hover:text-white hover:bg-white/10"
                    aria-label="Dismiss notification"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Bottom pull handle */}
      <button
        type="button"
        onClick={onClose}
        className="mt-3 mx-auto w-12 h-1.5 rounded-full bg-white/30 hover:bg-white/50 cursor-pointer shrink-0"
        aria-label="Close quick settings"
      />
    </div>
  );
};
