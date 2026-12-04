import React from 'react';
import { BatteryCharging, Plane, Signal, Wifi, WifiOff } from 'lucide-react';
import { HardwareState, NotificationItem } from '../../types/android';

interface StatusBarProps {
  hardware: HardwareState;
  timeStr: string;
  notifications: NotificationItem[];
  onOpenShade: () => void;
  cutoutStyle: 'punch-center' | 'punch-small' | 'bezel-top' | 'corner-dot';
  isDarkSurface: boolean;
}

export const StatusBar: React.FC<StatusBarProps> = ({
  hardware,
  timeStr,
  notifications,
  onOpenShade,
  cutoutStyle,
  isDarkSurface,
}) => {
  const unreadCount = notifications.filter((n) => n.unread).length;
  const textColor = isDarkSurface ? 'text-white' : 'text-slate-900';

  return (
    <button
      type="button"
      onClick={onOpenShade}
      title="Pull down Quick Settings & Notifications"
      className={`w-full h-9 px-4 flex items-center justify-between text-[11px] font-medium select-none cursor-pointer transition-colors hover:bg-black/5 dark:hover:bg-white/5 shrink-0 z-30 ${textColor}`}
      dir="ltr"
    >
      {/* Left: Time + Unread notification count */}
      <div className="flex items-center gap-2 min-w-0">
        <span className="tabular-nums font-semibold tracking-tight">{timeStr}</span>
        {unreadCount > 0 && (
          <span className="text-[10px] opacity-80 tabular-nums">
            · {unreadCount}
          </span>
        )}
      </div>

      {/* Center spacer for camera cutout */}
      {cutoutStyle === 'punch-center' || cutoutStyle === 'punch-small' ? (
        <div className="w-8" aria-hidden="true" />
      ) : null}

      {/* Right: Connectivity + Battery */}
      <div className="flex items-center gap-1.5">
        {hardware.airplaneMode ? (
          <Plane className="w-3.5 h-3.5" />
        ) : (
          <>
            {hardware.wifiEnabled ? (
              <Wifi className="w-3.5 h-3.5" />
            ) : (
              <WifiOff className="w-3.5 h-3.5 opacity-50" />
            )}
            <div className="flex items-center gap-0.5">
              <Signal className="w-3.5 h-3.5" />
              <span className="text-[9px] font-semibold">
                {hardware.cellularType === 'Offline' ? '×' : hardware.cellularType}
              </span>
            </div>
          </>
        )}

        <div className="flex items-center gap-1 pl-0.5">
          {hardware.isCharging ? (
            <BatteryCharging className="w-4 h-4 text-emerald-400" />
          ) : (
            <div className="w-4 h-2.5 rounded-[3px] border border-current p-[1.5px] flex items-center">
              <div
                className={`h-full rounded-[1px] transition-all ${
                  hardware.batteryLevel <= 15 ? 'bg-rose-500' : 'bg-current'
                }`}
                style={{ width: `${Math.max(8, hardware.batteryLevel)}%` }}
              />
            </div>
          )}
          <span className="text-[10px] tabular-nums">{hardware.batteryLevel}%</span>
        </div>
      </div>
    </button>
  );
};
