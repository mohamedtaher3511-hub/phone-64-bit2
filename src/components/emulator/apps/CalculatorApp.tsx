import React, { useState } from 'react';
import { Delete } from 'lucide-react';
import { HardwareState } from '../../../types/android';

interface CalculatorAppProps {
  hardware: HardwareState;
}

export const CalculatorApp: React.FC<CalculatorAppProps> = ({ hardware }) => {
  const [expr, setExpr] = useState('0');
  const [history, setHistory] = useState<string[]>([]);

  const isDark = hardware.darkMode;

  const append = (val: string) => {
    setExpr((prev) => (prev === '0' && !'.+-*/'.includes(val) ? val : prev + val));
  };

  const evaluate = () => {
    try {
      const sanitized = expr.replace(/[^0-9+\-*/.()]/g, '');
      if (!sanitized) return;
      const result = Function(`"use strict"; return (${sanitized})`)();
      if (typeof result === 'number' && Number.isFinite(result)) {
        const rounded = String(Number(result.toFixed(8)));
        setHistory((h) => [`${expr} = ${rounded}`, ...h.slice(0, 4)]);
        setExpr(rounded);
      }
    } catch {
      setExpr('Error');
    }
  };

  const buttons = [
    'C', '(', ')', '/',
    '7', '8', '9', '*',
    '4', '5', '6', '-',
    '1', '2', '3', '+',
    '0', '.', 'DEL', '=',
  ];

  return (
    <div
      dir="ltr"
      className={`flex-1 flex flex-col justify-between p-4 ${
        isDark ? 'bg-slate-950 text-white' : 'bg-slate-50 text-slate-900'
      }`}
    >
      {/* Display */}
      <div className="flex-1 flex flex-col justify-end items-end pb-4 overflow-hidden">
        <div className="space-y-1 text-right mb-2 opacity-50 text-[11px] font-mono">
          {history.map((item, idx) => (
            <div key={idx}>{item}</div>
          ))}
        </div>
        <div className="text-4xl font-semibold tabular-nums break-all text-right">
          {expr}
        </div>
      </div>

      {/* Keypad */}
      <div className="grid grid-cols-4 gap-2">
        {buttons.map((btn) => {
          const isOp = ['/', '*', '-', '+'].includes(btn);
          const isEq = btn === '=';
          const isClear = btn === 'C';

          return (
            <button
              key={btn}
              type="button"
              onClick={() => {
                if (btn === 'C') setExpr('0');
                else if (btn === 'DEL')
                  setExpr((prev) => (prev.length <= 1 ? '0' : prev.slice(0, -1)));
                else if (btn === '=') evaluate();
                else append(btn);
              }}
              className={`h-12 rounded-2xl text-base font-semibold flex items-center justify-center cursor-pointer transition-transform active:scale-95 ${
                isEq
                  ? 'bg-teal-500 text-slate-950'
                  : isClear
                  ? 'bg-rose-500/20 text-rose-500'
                  : isOp
                  ? 'bg-teal-500/15 text-teal-400'
                  : isDark
                  ? 'bg-slate-900 hover:bg-slate-800 text-white'
                  : 'bg-white hover:bg-slate-100 text-slate-900 border border-slate-200'
              }`}
            >
              {btn === 'DEL' ? <Delete className="w-4 h-4" /> : btn}
            </button>
          );
        })}
      </div>
    </div>
  );
};
