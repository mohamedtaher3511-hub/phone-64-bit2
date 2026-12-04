import React, { useState } from 'react';
import { Search, Trash2 } from 'lucide-react';
import { LogEntry } from '../../types/android';

interface LogcatPanelProps {
  logs: LogEntry[];
  onClear: () => void;
}

const LEVEL_STYLES: Record<LogEntry['level'], string> = {
  V: 'text-slate-400',
  D: 'text-sky-400',
  I: 'text-emerald-400',
  W: 'text-amber-400',
  E: 'text-rose-400',
};

export const LogcatPanel: React.FC<LogcatPanelProps> = ({ logs, onClear }) => {
  const [filter, setFilter] = useState('');
  const [levelFilter, setLevelFilter] = useState<'ALL' | LogEntry['level']>('ALL');

  const visibleLogs = logs.filter((entry) => {
    const matchesLevel = levelFilter === 'ALL' || entry.level === levelFilter;
    const q = filter.toLowerCase();
    const matchesQuery =
      !q ||
      entry.tag.toLowerCase().includes(q) ||
      entry.message.toLowerCase().includes(q);
    return matchesLevel && matchesQuery;
  });

  return (
    <div dir="ltr" className="flex flex-col h-full min-h-[360px]">
      <div className="flex items-center gap-2 mb-2.5">
        <div className="flex-1 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter tag or message..."
            className="w-full bg-transparent text-xs focus:outline-none"
          />
        </div>
        <select
          value={levelFilter}
          onChange={(e) => setLevelFilter(e.target.value as 'ALL' | LogEntry['level'])}
          className="px-2 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-mono"
        >
          <option value="ALL">ALL</option>
          <option value="I">Info</option>
          <option value="D">Debug</option>
          <option value="W">Warn</option>
          <option value="E">Error</option>
        </select>
        <button
          type="button"
          onClick={onClear}
          className="p-1.5 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-500 hover:text-rose-500 cursor-pointer"
          title="Clear Logcat"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex-1 rounded-xl bg-slate-950 border border-slate-800 p-2.5 overflow-y-auto emulator-scroll font-mono text-[11px] space-y-1 max-h-[540px]">
        {visibleLogs.length === 0 ? (
          <div className="text-slate-500 text-center py-8">No matching Logcat entries</div>
        ) : (
          visibleLogs.map((entry) => (
            <div key={entry.id} className="leading-snug break-words">
              <span className="text-slate-500 tabular-nums mr-1.5">{entry.timestamp}</span>
              <span className={`font-bold mr-1.5 ${LEVEL_STYLES[entry.level]}`}>
                {entry.level}/{entry.tag}:
              </span>
              <span className="text-slate-200">{entry.message}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
