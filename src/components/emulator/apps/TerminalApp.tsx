import React, { useState } from 'react';
import { AndroidProjectConfig, DeviceProfile, HardwareState } from '../../../types/android';

interface TerminalAppProps {
  hardware: HardwareState;
  profile: DeviceProfile;
  projectConfig: AndroidProjectConfig;
}

export const TerminalApp: React.FC<TerminalAppProps> = ({
  hardware,
  profile,
  projectConfig,
}) => {
  const [input, setInput] = useState('');
  const [lines, setLines] = useState<string[]>([
    `emu64a:/ $ # Android ${profile.androidVersion} ADB Shell`,
    `emu64a:/ $ # Type "help" for available commands`,
  ]);

  const runCommand = (raw: string) => {
    const cmd = raw.trim();
    if (!cmd) return;
    if (cmd === 'clear') {
      setLines([]);
      return;
    }

    let output: string[] = [];
    if (cmd === 'help') {
      output = [
        'Available commands:',
        '  getprop                Show Android system properties',
        '  pm list packages       List installed packages',
        '  dumpsys battery        Inspect virtual battery status',
        '  wm size                Print display resolution & dpi',
        '  ifconfig               Show network interface status',
        '  date                   Print system timestamp',
        '  clear                  Clear terminal output',
      ];
    } else if (cmd === 'getprop') {
      output = [
        `[ro.product.model]: [${profile.name}]`,
        `[ro.build.version.release]: [${profile.androidVersion}]`,
        `[ro.build.version.sdk]: [${profile.apiLevel}]`,
        `[ro.product.cpu.abi]: [${profile.abi}]`,
      ];
    } else if (cmd === 'pm list packages') {
      output = [
        `package:${projectConfig.packageName}`,
        'package:com.android.settings',
        'package:com.android.camera2',
        'package:com.android.calculator2',
        'package:com.android.deskclock',
        'package:com.android.webview',
      ];
    } else if (cmd === 'dumpsys battery') {
      output = [
        'Current Battery Service state:',
        `  AC powered: ${hardware.isCharging}`,
        `  level: ${hardware.batteryLevel}`,
        '  scale: 100',
        '  temperature: 294',
      ];
    } else if (cmd === 'wm size') {
      output = [`Physical size: ${profile.resolution}`, `Physical density: ${profile.dpi}`];
    } else if (cmd === 'ifconfig') {
      output = hardware.airplaneMode
        ? ['wlan0: DOWN (Airplane mode active)']
        : [
            `wlan0: UP ssid="${hardware.wifiNetwork}" inet 10.0.2.15`,
            `rmnet0: ${hardware.cellularType} signal=${hardware.signalStrength}/4`,
          ];
    } else if (cmd === 'date') {
      output = [new Date().toString()];
    } else {
      output = [`sh: ${cmd}: command not found (try "help")`];
    }

    setLines((prev) => [...prev, `emu64a:/ $ ${cmd}`, ...output]);
  };

  return (
    <div dir="ltr" className="flex-1 flex flex-col bg-slate-950 text-emerald-400 font-mono text-[11px] p-3 overflow-hidden">
      <div className="flex-1 overflow-y-auto emulator-scroll space-y-1 leading-relaxed">
        {lines.map((line, i) => (
          <div key={i} className="whitespace-pre-wrap break-all">
            {line}
          </div>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          runCommand(input);
          setInput('');
        }}
        className="flex items-center gap-1.5 pt-2 border-t border-slate-800 mt-2 shrink-0"
      >
        <span className="text-teal-400 font-bold">$</span>
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="getprop | pm list packages | dumpsys battery"
          className="flex-1 bg-transparent text-emerald-300 focus:outline-none text-[11px]"
          autoFocus
        />
      </form>
    </div>
  );
};
