import React, { useEffect, useState } from 'react';
import { Delete, Phone, PhoneOff, Send, User } from 'lucide-react';
import { CallRecord, HardwareState, SmsMessage } from '../../../types/android';

function playDtmf(digit: string) {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const freqs: Record<string, [number, number]> = {
      '1': [697, 1209], '2': [697, 1336], '3': [697, 1477],
      '4': [770, 1209], '5': [770, 1336], '6': [770, 1477],
      '7': [852, 1209], '8': [852, 1336], '9': [852, 1477],
      '*': [941, 1209], '0': [941, 1336], '#': [941, 1477],
    };
    const pair = freqs[digit];
    if (!pair) return;
    const gain = ctx.createGain();
    gain.gain.value = 0.05;
    gain.connect(ctx.destination);
    pair.forEach((f) => {
      const osc = ctx.createOscillator();
      osc.frequency.value = f;
      osc.connect(gain);
      osc.start();
      osc.stop(ctx.currentTime + 0.1);
    });
  } catch {
    // Ignore audio context block
  }
}

interface PhoneAppProps {
  hardware: HardwareState;
  callLogs: CallRecord[];
  onAddCallLog: (record: CallRecord) => void;
  onLog: (level: 'I' | 'D' | 'W' | 'E', tag: string, msg: string) => void;
}

export const PhoneApp: React.FC<PhoneAppProps> = ({
  hardware,
  callLogs,
  onAddCallLog,
  onLog,
}) => {
  const [tab, setTab] = useState<'keypad' | 'recents' | 'contacts'>('keypad');
  const [dialed, setDialed] = useState('');
  const [activeCall, setActiveCall] = useState<{ number: string; sec: number } | null>(null);

  useEffect(() => {
    if (!activeCall) return;
    const id = setInterval(() => {
      setActiveCall((c) => (c ? { ...c, sec: c.sec + 1 } : null));
    }, 1000);
    return () => clearInterval(id);
  }, [activeCall]);

  const contacts = [
    { name: 'Tech Support', number: '+20 100 555 0192' },
    { name: 'DroidForge CI', number: '+1 650 555 0144' },
    { name: 'Emergency Test', number: '112' },
  ];

  const startCall = (num: string) => {
    if (!num.trim()) return;
    if (hardware.airplaneMode) {
      onLog('W', 'Telecom', 'Cannot place call: Airplane mode is active');
      return;
    }
    setActiveCall({ number: num, sec: 0 });
    onLog('I', 'Telecom', `Dialing ${num} over ${hardware.cellularType}`);
  };

  const endCall = () => {
    if (!activeCall) return;
    onAddCallLog({
      id: `call-${Date.now()}`,
      number: activeCall.number,
      name: contacts.find((c) => c.number === activeCall.number)?.name || activeCall.number,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      durationSec: activeCall.sec,
      direction: 'outgoing',
    });
    setActiveCall(null);
  };

  const isDark = hardware.darkMode;

  if (activeCall) {
    return (
      <div dir="ltr" className="flex-1 flex flex-col items-center justify-between bg-slate-950 text-white p-6">
        <div className="text-center pt-6 space-y-2">
          <div className="w-16 h-16 rounded-full bg-teal-500/20 text-teal-400 flex items-center justify-center mx-auto">
            <User className="w-8 h-8" />
          </div>
          <div className="text-lg font-bold">{activeCall.number}</div>
          <div className="text-xs text-emerald-400 font-mono tabular-nums">
            {hardware.cellularType} HD Voice · {String(Math.floor(activeCall.sec / 60)).padStart(2, '0')}:
            {String(activeCall.sec % 60).padStart(2, '0')}
          </div>
        </div>
        <button
          type="button"
          onClick={endCall}
          className="w-14 h-14 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center cursor-pointer mb-4"
          aria-label="End call"
        >
          <PhoneOff className="w-6 h-6" />
        </button>
      </div>
    );
  }

  return (
    <div
      dir="ltr"
      className={`flex-1 flex flex-col overflow-hidden ${
        isDark ? 'bg-slate-950 text-white' : 'bg-slate-50 text-slate-900'
      }`}
    >
      <div className="grid grid-cols-3 border-b border-slate-500/15 text-xs font-semibold">
        {(['keypad', 'recents', 'contacts'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`py-2.5 capitalize cursor-pointer ${
              tab === t ? 'text-teal-500 border-b-2 border-teal-500' : 'opacity-60'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === 'keypad' && (
        <div className="flex-1 flex flex-col justify-end p-4 space-y-3">
          <div className="flex items-center justify-between px-2">
            <span className="text-2xl font-mono font-bold tabular-nums tracking-wider truncate">
              {dialed || ' '}
            </span>
            {dialed && (
              <button
                type="button"
                onClick={() => setDialed((d) => d.slice(0, -1))}
                className="p-2 opacity-70 cursor-pointer"
              >
                <Delete className="w-5 h-5" />
              </button>
            )}
          </div>
          <div className="grid grid-cols-3 gap-2">
            {['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'].map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  playDtmf(k);
                  setDialed((d) => d + k);
                }}
                className={`h-12 rounded-2xl text-lg font-semibold cursor-pointer active:scale-95 transition-transform ${
                  isDark ? 'bg-slate-900 hover:bg-slate-800' : 'bg-white border border-slate-200'
                }`}
              >
                {k}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => startCall(dialed)}
            disabled={!dialed || hardware.airplaneMode}
            className="mx-auto w-14 h-14 rounded-full bg-emerald-600 disabled:opacity-40 text-white flex items-center justify-center cursor-pointer"
          >
            <Phone className="w-6 h-6" />
          </button>
        </div>
      )}

      {tab === 'recents' && (
        <div className="flex-1 overflow-y-auto emulator-scroll p-3 space-y-2">
          {callLogs.length === 0 ? (
            <div className="text-xs opacity-60 text-center py-8">No recent calls</div>
          ) : (
            callLogs.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => startCall(c.number)}
                className={`w-full p-3 rounded-2xl border flex items-center justify-between text-left cursor-pointer ${
                  isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
                }`}
              >
                <div>
                  <div className="text-xs font-bold">{c.name}</div>
                  <div className="text-[10px] opacity-60 font-mono">
                    {c.time} · {c.durationSec}s
                  </div>
                </div>
                <Phone className="w-4 h-4 text-emerald-500" />
              </button>
            ))
          )}
        </div>
      )}

      {tab === 'contacts' && (
        <div className="flex-1 overflow-y-auto emulator-scroll p-3 space-y-2">
          {contacts.map((c) => (
            <button
              key={c.number}
              type="button"
              onClick={() => startCall(c.number)}
              className={`w-full p-3 rounded-2xl border flex items-center justify-between text-left cursor-pointer ${
                isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
              }`}
            >
              <div>
                <div className="text-xs font-bold">{c.name}</div>
                <div className="text-[10px] opacity-60 font-mono">{c.number}</div>
              </div>
              <Phone className="w-4 h-4 text-teal-500" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

interface MessagesAppProps {
  hardware: HardwareState;
  messages: SmsMessage[];
  onSendSms: (body: string) => void;
}

export const MessagesApp: React.FC<MessagesAppProps> = ({
  hardware,
  messages,
  onSendSms,
}) => {
  const [draft, setDraft] = useState('');
  const isDark = hardware.darkMode;

  return (
    <div
      dir="ltr"
      className={`flex-1 flex flex-col overflow-hidden ${
        isDark ? 'bg-slate-950 text-white' : 'bg-slate-50 text-slate-900'
      }`}
    >
      <div className="px-4 py-3 border-b border-slate-500/15 flex items-center justify-between shrink-0">
        <span className="text-sm font-bold">Messages</span>
        <span className="text-[11px] opacity-60">SMS · {hardware.cellularType}</span>
      </div>

      <div className="flex-1 overflow-y-auto emulator-scroll p-3 space-y-2">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`max-w-[85%] rounded-2xl px-3 py-2 text-xs ${
              m.fromMe
                ? 'ml-auto bg-teal-600 text-white'
                : isDark
                ? 'bg-slate-800 text-slate-100'
                : 'bg-white border border-slate-200 text-slate-900'
            }`}
          >
            {!m.fromMe && (
              <div className="text-[10px] font-semibold text-teal-400 mb-0.5">{m.sender}</div>
            )}
            <div>{m.body}</div>
            <div className="text-[9px] opacity-70 mt-1 text-right tabular-nums">{m.time}</div>
          </div>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!draft.trim() || hardware.airplaneMode) return;
          onSendSms(draft.trim());
          setDraft('');
        }}
        className="p-2.5 border-t border-slate-500/15 flex items-center gap-2 shrink-0"
      >
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={hardware.airplaneMode ? 'Turn off Airplane mode' : 'Text message'}
          disabled={hardware.airplaneMode}
          className={`flex-1 px-3 py-2 rounded-full text-xs border focus:outline-none ${
            isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
          }`}
        />
        <button
          type="submit"
          disabled={!draft.trim() || hardware.airplaneMode}
          className="p-2 rounded-full bg-teal-600 disabled:opacity-40 text-white cursor-pointer"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>
    </div>
  );
};
