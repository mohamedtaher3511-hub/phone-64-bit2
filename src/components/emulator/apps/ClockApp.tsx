import React, { useEffect, useState } from 'react';
import { Flag, Pause, Play, RotateCcw } from 'lucide-react';
import { HardwareState } from '../../../types/android';

interface ClockAppProps {
  hardware: HardwareState;
  timeStr: string;
  dateStr: string;
}

export const ClockApp: React.FC<ClockAppProps> = ({ hardware, timeStr, dateStr }) => {
  const [tab, setTab] = useState<'clock' | 'stopwatch' | 'timer'>('clock');

  // Stopwatch state
  const [swMs, setSwMs] = useState(0);
  const [swRunning, setSwRunning] = useState(false);
  const [laps, setLaps] = useState<number[]>([]);

  // Timer state
  const [timerSec, setTimerSec] = useState(60);
  const [timerRunning, setTimerRunning] = useState(false);

  useEffect(() => {
    if (!swRunning) return;
    const id = setInterval(() => setSwMs((m) => m + 50), 50);
    return () => clearInterval(id);
  }, [swRunning]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = setInterval(() => {
      setTimerSec((s) => {
        if (s <= 1) {
          setTimerRunning(false);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [timerRunning]);

  const formatSw = (ms: number) => {
    const mins = Math.floor(ms / 60000);
    const secs = Math.floor((ms % 60000) / 1000);
    const cs = Math.floor((ms % 1000) / 10);
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const isDark = hardware.darkMode;

  return (
    <div
      dir="ltr"
      className={`flex-1 flex flex-col ${
        isDark ? 'bg-slate-950 text-white' : 'bg-slate-50 text-slate-900'
      }`}
    >
      <div className="px-4 py-3 flex items-center justify-between border-b border-slate-500/10">
        <span className="text-sm font-bold">Clock</span>
        <div className="flex gap-1 bg-slate-500/10 p-1 rounded-xl">
          {(['clock', 'stopwatch', 'timer'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium capitalize cursor-pointer ${
                tab === t ? 'bg-teal-500 text-slate-950 font-semibold' : 'opacity-70'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 flex flex-col items-center justify-center p-5">
        {tab === 'clock' && (
          <div className="text-center space-y-2">
            <div className="text-5xl font-bold tabular-nums tracking-tight">{timeStr}</div>
            <div className="text-xs opacity-70">{dateStr}</div>
            <div className="pt-4 text-xs font-medium text-teal-400">
              Local GPS Zone · {hardware.gpsCity}
            </div>
          </div>
        )}

        {tab === 'stopwatch' && (
          <div className="w-full flex flex-col items-center space-y-5">
            <div className="text-4xl font-mono font-bold tabular-nums">{formatSw(swMs)}</div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setSwRunning((r) => !r)}
                className="w-12 h-12 rounded-full bg-teal-500 text-slate-950 flex items-center justify-center cursor-pointer"
              >
                {swRunning ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
              </button>
              <button
                type="button"
                onClick={() => setLaps((l) => [swMs, ...l])}
                disabled={!swRunning}
                className="w-10 h-10 rounded-full bg-slate-500/15 flex items-center justify-center cursor-pointer disabled:opacity-40"
              >
                <Flag className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setSwRunning(false);
                  setSwMs(0);
                  setLaps([]);
                }}
                className="w-10 h-10 rounded-full bg-slate-500/15 flex items-center justify-center cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
            {laps.length > 0 && (
              <div className="w-full max-h-32 overflow-y-auto emulator-scroll space-y-1 text-xs font-mono">
                {laps.map((lap, idx) => (
                  <div key={idx} className="flex justify-between px-3 py-1 rounded-lg bg-slate-500/10">
                    <span>Lap {laps.length - idx}</span>
                    <span className="tabular-nums">{formatSw(lap)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'timer' && (
          <div className="flex flex-col items-center space-y-5">
            <div className="text-5xl font-mono font-bold tabular-nums">{formatTimer(timerSec)}</div>
            <div className="flex gap-2">
              {[30, 60, 180].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => {
                    setTimerRunning(false);
                    setTimerSec(sec);
                  }}
                  className="px-3 py-1 rounded-xl bg-slate-500/15 text-xs font-medium cursor-pointer"
                >
                  {sec >= 60 ? `${sec / 60}m` : `${sec}s`}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setTimerRunning((r) => !r)}
              className="px-6 py-2.5 rounded-full bg-teal-500 text-slate-950 text-xs font-bold cursor-pointer"
            >
              {timerRunning ? 'Pause' : 'Start Timer'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
