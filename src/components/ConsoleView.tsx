import React, { useState } from 'react';
import { Send, Terminal } from 'lucide-react';
import { ConsoleLogLine, VmStatus } from '../types/vm';

interface ConsoleViewProps {
  logs: ConsoleLogLine[];
  vmStatus: VmStatus;
  onSendCommand: (cmd: string) => void;
  onClearLogs: () => void;
}

const LEVEL_COLORS: Record<ConsoleLogLine['level'], string> = {
  info: 'text-slate-300',
  success: 'text-emerald-400',
  warn: 'text-amber-400',
  error: 'text-rose-400',
};

export const ConsoleView: React.FC<ConsoleViewProps> = ({
  logs,
  vmStatus,
  onSendCommand,
  onClearLogs,
}) => {
  const [input, setInput] = useState('');

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      <div className="flex items-center justify-between rounded-2xl border border-slate-800 bg-slate-900/80 px-6 py-4">
        <div className="flex items-center gap-2.5">
          <Terminal className="w-5 h-5 text-teal-400" />
          <h2 className="text-base font-bold text-white">QEMU UART Serial Console & QMP Monitor</h2>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs font-mono text-slate-400">
            Status: <span className="text-teal-400 uppercase">{vmStatus}</span>
          </span>
          <button
            type="button"
            onClick={onClearLogs}
            className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-300 cursor-pointer"
          >
            Clear Buffer
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-800 bg-[#070A10] p-4 flex flex-col h-[520px] shadow-2xl">
        <div
          dir="ltr"
          className="flex-1 overflow-y-auto terminal-scroll font-mono text-xs space-y-1 pr-2"
        >
          {logs.map((log) => (
            <div key={log.id} className="leading-relaxed flex items-start gap-2">
              <span className="text-slate-600 select-none">[{log.timestamp}]</span>
              <span className="text-teal-500 uppercase font-bold select-none">({log.source})</span>
              <span className={LEVEL_COLORS[log.level]}>{log.message}</span>
            </div>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!input.trim() || vmStatus !== 'running') return;
            onSendCommand(input.trim());
            setInput('');
          }}
          className="mt-3 pt-3 border-t border-slate-800/80 flex items-center gap-2"
          dir="ltr"
        >
          <span className="text-teal-400 font-mono font-bold">root@droidforge:~#</span>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={vmStatus !== 'running'}
            placeholder={
              vmStatus === 'running'
                ? 'Type guest command (e.g. uname -a, free -h, dmesg)...'
                : 'Start virtual machine to interact with shell'
            }
            className="flex-1 bg-transparent font-mono text-xs text-white focus:outline-none disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={vmStatus !== 'running' || !input.trim()}
            className="p-2 rounded-xl bg-teal-600 hover:bg-teal-500 disabled:opacity-40 text-white cursor-pointer"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
};
