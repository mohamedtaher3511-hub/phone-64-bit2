import React, { useState } from 'react';
import { CornerDownLeft, Delete, ArrowUp, X } from 'lucide-react';

interface VirtualKeyboardProps {
  isOpen: boolean;
  darkMode: boolean;
  onClose: () => void;
  onKeyPress: (key: string) => void;
  onBackspace: () => void;
  onEnter: () => void;
}

const ROWS_LOWER = [
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm', '.'],
];

const ROWS_NUM = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['@', '#', '$', '_', '&', '-', '+', '(', ')', '/'],
  ['*', '"', "'", ':', ';', '!', '?', '.'],
];

export const VirtualKeyboard: React.FC<VirtualKeyboardProps> = ({
  isOpen,
  darkMode,
  onClose,
  onKeyPress,
  onBackspace,
  onEnter,
}) => {
  const [shift, setShift] = useState(false);
  const [symbols, setSymbols] = useState(false);

  if (!isOpen) return null;

  const rows = symbols ? ROWS_NUM : ROWS_LOWER;
  const keyBg = darkMode
    ? 'bg-slate-800 hover:bg-slate-700 text-white'
    : 'bg-white hover:bg-slate-100 text-slate-900 shadow-xs';

  return (
    <div
      dir="ltr"
      onMouseDown={(e) => e.preventDefault()}
      className={`z-40 border-t px-1.5 py-2 space-y-1.5 shrink-0 select-none ${
        darkMode
          ? 'bg-slate-900 border-slate-800 text-white'
          : 'bg-slate-200 border-slate-300 text-slate-900'
      }`}
    >
      <div className="flex items-center justify-between px-1.5 pb-0.5 text-[10px] opacity-70">
        <span>Gboard · Android Virtual Keyboard</span>
        <button
          type="button"
          onClick={onClose}
          className="p-0.5 rounded hover:bg-slate-500/20 cursor-pointer"
          aria-label="Hide keyboard"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {rows.map((row, rIdx) => (
        <div key={rIdx} className="flex items-center justify-center gap-1">
          {rIdx === 2 && !symbols && (
            <button
              type="button"
              onClick={() => setShift((s) => !s)}
              className={`h-8 px-2 rounded-lg text-[11px] font-semibold cursor-pointer ${
                shift ? 'bg-teal-500 text-slate-950' : keyBg
              }`}
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
          )}
          {row.map((k) => {
            const char = shift && !symbols ? k.toUpperCase() : k;
            return (
              <button
                key={k}
                type="button"
                onClick={() => {
                  onKeyPress(char);
                  if (shift) setShift(false);
                }}
                className={`h-8 flex-1 max-w-[30px] rounded-lg text-xs font-medium flex items-center justify-center cursor-pointer active:scale-95 ${keyBg}`}
              >
                {char}
              </button>
            );
          })}
          {rIdx === 2 && (
            <button
              type="button"
              onClick={onBackspace}
              className={`h-8 px-2.5 rounded-lg flex items-center justify-center cursor-pointer ${keyBg}`}
            >
              <Delete className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      ))}

      <div className="flex items-center gap-1.5 px-1">
        <button
          type="button"
          onClick={() => setSymbols((s) => !s)}
          className={`h-8 px-2.5 rounded-lg text-[11px] font-semibold cursor-pointer ${keyBg}`}
        >
          {symbols ? 'ABC' : '?123'}
        </button>
        <button
          type="button"
          onClick={() => onKeyPress(' ')}
          className={`h-8 flex-1 rounded-lg text-[11px] cursor-pointer ${keyBg}`}
        >
          English
        </button>
        <button
          type="button"
          onClick={onEnter}
          className="h-8 px-3.5 rounded-lg bg-teal-600 text-white flex items-center justify-center cursor-pointer"
        >
          <CornerDownLeft className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
