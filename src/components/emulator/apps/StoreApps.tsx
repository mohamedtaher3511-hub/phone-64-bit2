import React, { useRef, useState } from 'react';
import { Eraser, Plus, RotateCcw, Save, Trash2 } from 'lucide-react';
import { GalleryPhoto, HardwareState } from '../../../types/android';

/* ---------------- 1. Keep Notes App ---------------- */
export const NotesApp: React.FC<{ hardware: HardwareState }> = ({ hardware }) => {
  const [notes, setNotes] = useState([
    { id: 'n1', title: 'Android Build Steps', body: 'Test Chrome & Play Store, then push ZIP to GitHub.' },
    { id: 'n2', title: 'Emulator Checklist', body: 'Verify GPS, Battery, Dark Mode, and Virtual Gboard.' },
  ]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const isDark = hardware.darkMode;

  return (
    <div
      dir="ltr"
      className={`flex-1 flex flex-col overflow-hidden ${
        isDark ? 'bg-slate-950 text-white' : 'bg-slate-50 text-slate-900'
      }`}
    >
      <div className="px-4 py-3 border-b border-slate-500/15 font-bold text-sm">Keep Notes</div>
      <div className="flex-1 overflow-y-auto emulator-scroll p-3.5 space-y-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!title.trim() && !body.trim()) return;
            setNotes((n) => [
              { id: `n-${Date.now()}`, title: title.trim() || 'Untitled', body: body.trim() },
              ...n,
            ]);
            setTitle('');
            setBody('');
          }}
          className={`p-3 rounded-2xl border space-y-2 ${
            isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
          }`}
        >
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title"
            className="w-full bg-transparent text-xs font-semibold focus:outline-none"
          />
          <input
            type="text"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Take a note..."
            className="w-full bg-transparent text-xs focus:outline-none opacity-80"
          />
          <button
            type="submit"
            className="px-3 py-1 rounded-lg bg-amber-500 text-slate-950 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3 h-3" /> Save Note
          </button>
        </form>

        {notes.map((n) => (
          <div
            key={n.id}
            className={`p-3 rounded-2xl border flex items-start justify-between gap-2 ${
              isDark ? 'bg-slate-900 border-slate-800' : 'bg-white border-slate-200'
            }`}
          >
            <div className="min-w-0">
              <div className="text-xs font-bold">{n.title}</div>
              <div className="text-[11px] opacity-75 mt-1">{n.body}</div>
            </div>
            <button
              type="button"
              onClick={() => setNotes((list) => list.filter((x) => x.id !== n.id))}
              className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

/* ---------------- 2. SketchPad Canvas App ---------------- */
export const SketchPadApp: React.FC<{
  hardware: HardwareState;
  onSaveToGallery: (photo: GalleryPhoto) => void;
}> = ({ hardware, onSaveToGallery }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [color, setColor] = useState('#0D9488');
  const [savedNotice, setSavedNotice] = useState(false);

  const getPos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * e.currentTarget.width,
      y: ((e.clientY - rect.top) / rect.height) * e.currentTarget.height,
    };
  };

  const startDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const pos = getPos(e);
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
    setDrawing(true);
  };

  const moveDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const pos = getPos(e);
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  };

  const saveCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    onSaveToGallery({
      id: `sketch-${Date.now()}`,
      src: canvas.toDataURL('image/png'),
      caption: `Sketch_${new Date().toTimeString().slice(0, 8).replace(/:/g, '')}.png`,
      timestamp: new Date().toLocaleTimeString(),
      resolution: '320 × 400',
      kind: 'photo',
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 1800);
  };

  return (
    <div
      dir="ltr"
      className={`flex-1 flex flex-col overflow-hidden ${
        hardware.darkMode ? 'bg-slate-950 text-white' : 'bg-slate-50 text-slate-900'
      }`}
    >
      <div className="px-3.5 py-2.5 border-b border-slate-500/15 flex items-center justify-between">
        <span className="text-xs font-bold">SketchPad</span>
        <div className="flex items-center gap-1.5">
          {['#0D9488', '#2563EB', '#F59E0B', '#EF4444', '#FFFFFF'].map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              className={`w-4 h-4 rounded-full border border-slate-400 cursor-pointer ${
                color === c ? 'ring-2 ring-teal-400' : ''
              }`}
              style={{ backgroundColor: c }}
            />
          ))}
          <button type="button" onClick={clearCanvas} className="p-1.5 rounded-lg hover:bg-slate-500/15 cursor-pointer">
            <Eraser className="w-3.5 h-3.5" />
          </button>
          <button type="button" onClick={saveCanvas} className="p-1.5 rounded-lg bg-teal-600 text-white cursor-pointer">
            <Save className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="relative flex-1 p-2">
        <canvas
          ref={canvasRef}
          width={320}
          height={420}
          onPointerDown={startDraw}
          onPointerMove={moveDraw}
          onPointerUp={() => setDrawing(false)}
          onPointerLeave={() => setDrawing(false)}
          className="w-full h-full rounded-2xl bg-slate-900 border border-slate-800 touch-none cursor-crosshair"
        />
        {savedNotice && (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-emerald-600 text-white text-[11px] font-semibold">
            Saved to Photos
          </div>
        )}
      </div>
    </div>
  );
};

/* ---------------- 3. Playable 2048 Game ---------------- */
function spawnTile(board: number[]): number[] {
  const empty = board.map((v, i) => (v === 0 ? i : -1)).filter((i) => i !== -1);
  if (empty.length === 0) return board;
  const idx = empty[Math.floor(Math.random() * empty.length)];
  const copy = [...board];
  copy[idx] = Math.random() < 0.9 ? 2 : 4;
  return copy;
}

function slideLine(line: number[]): { next: number[]; gained: number } {
  const filtered = line.filter((n) => n !== 0);
  const out: number[] = [];
  let gained = 0;
  for (let i = 0; i < filtered.length; i++) {
    if (i + 1 < filtered.length && filtered[i] === filtered[i + 1]) {
      const merged = filtered[i] * 2;
      out.push(merged);
      gained += merged;
      i++;
    } else {
      out.push(filtered[i]);
    }
  }
  while (out.length < 4) out.push(0);
  return { next: out, gained };
}

export const Game2048App: React.FC<{ hardware: HardwareState }> = ({ hardware }) => {
  const [board, setBoard] = useState<number[]>(() => spawnTile(spawnTile(Array(16).fill(0))));
  const [score, setScore] = useState(0);

  const move = (dir: 'left' | 'right' | 'up' | 'down') => {
    let totalGain = 0;
    const next = Array(16).fill(0);

    for (let i = 0; i < 4; i++) {
      const line: number[] = [];
      for (let j = 0; j < 4; j++) {
        const idx =
          dir === 'left'
            ? i * 4 + j
            : dir === 'right'
            ? i * 4 + (3 - j)
            : dir === 'up'
            ? j * 4 + i
            : (3 - j) * 4 + i;
        line.push(board[idx]);
      }
      const { next: slid, gained } = slideLine(line);
      totalGain += gained;
      for (let j = 0; j < 4; j++) {
        const idx =
          dir === 'left'
            ? i * 4 + j
            : dir === 'right'
            ? i * 4 + (3 - j)
            : dir === 'up'
            ? j * 4 + i
            : (3 - j) * 4 + i;
        next[idx] = slid[j];
      }
    }

    if (next.some((v, idx) => v !== board[idx])) {
      setBoard(spawnTile(next));
      setScore((s) => s + totalGain);
    }
  };

  return (
    <div
      dir="ltr"
      className={`flex-1 flex flex-col justify-between p-4 ${
        hardware.darkMode ? 'bg-slate-950 text-white' : 'bg-slate-50 text-slate-900'
      }`}
    >
      <div className="flex items-center justify-between">
        <div>
          <div className="text-lg font-bold">2048</div>
          <div className="text-[11px] opacity-65 tabular-nums">Score: {score}</div>
        </div>
        <button
          type="button"
          onClick={() => {
            setBoard(spawnTile(spawnTile(Array(16).fill(0))));
            setScore(0);
          }}
          className="p-2 rounded-xl bg-slate-500/15 cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>

      <div className="grid grid-cols-4 gap-2 p-2.5 rounded-2xl bg-slate-800">
        {board.map((val, idx) => (
          <div
            key={idx}
            className={`aspect-square rounded-xl flex items-center justify-center font-bold text-sm tabular-nums ${
              val === 0
                ? 'bg-slate-700/60 text-transparent'
                : val >= 64
                ? 'bg-amber-500 text-slate-950'
                : val >= 16
                ? 'bg-orange-500 text-white'
                : 'bg-teal-500 text-slate-950'
            }`}
          >
            {val}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-1.5 max-w-[180px] mx-auto w-full">
        <div />
        <button
          type="button"
          onClick={() => move('up')}
          className="py-2 rounded-xl bg-slate-500/20 text-xs font-bold cursor-pointer"
        >
          ▲
        </button>
        <div />
        <button
          type="button"
          onClick={() => move('left')}
          className="py-2 rounded-xl bg-slate-500/20 text-xs font-bold cursor-pointer"
        >
          ◀
        </button>
        <button
          type="button"
          onClick={() => move('down')}
          className="py-2 rounded-xl bg-slate-500/20 text-xs font-bold cursor-pointer"
        >
          ▼
        </button>
        <button
          type="button"
          onClick={() => move('right')}
          className="py-2 rounded-xl bg-slate-500/20 text-xs font-bold cursor-pointer"
        >
          ▶
        </button>
      </div>
    </div>
  );
};
