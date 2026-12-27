import React, { useEffect, useRef, useState } from 'react';
import type {
  WhiteboardBatchPayload,
  WhiteboardPoint,
  WhiteboardSticky,
  WhiteboardStroke,
} from '../types/realtime';
import { RgbColorWheel } from './RgbColorWheel';

interface WhiteboardModalProps {
  userId: string;
  userName: string;
  canClear: boolean;
  strokes: WhiteboardStroke[];
  stickies: WhiteboardSticky[];
  liveStrokes: Record<string, WhiteboardBatchPayload>;
  onBroadcastBatch: (batch: WhiteboardBatchPayload) => void;
  onSaveStroke: (stroke: Omit<WhiteboardStroke, 'createdAt'>) => Promise<void>;
  onClearBoard: () => Promise<void>;
  onUpsertSticky: (sticky: Omit<WhiteboardSticky, 'updatedAt'>) => Promise<void>;
  onDeleteSticky: (id: string) => Promise<void>;
  onClose: () => void;
}

const CANVAS_BG = '#f8fafc';
const COLORS = ['#0f172a', '#ef4444', '#2563eb', '#16a34a', '#d97706', '#9333ea', CANVAS_BG];
const STICKY_COLORS = ['#fef08a', '#bae6fd', '#bbf7d0', '#fbcfe8'];
const WB_BATCH_INTERVAL_MS = 110;
const WB_MIN_POINT_DIST_PX = 3;

function generateStrokeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export const WhiteboardModal: React.FC<WhiteboardModalProps> = ({
  userId,
  userName,
  canClear,
  strokes,
  stickies,
  liveStrokes,
  onBroadcastBatch,
  onSaveStroke,
  onClearBoard,
  onUpsertSticky,
  onDeleteSticky,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [color, setColor] = useState('#0f172a');
  const [width, setWidth] = useState(4);
  const [stickyDraft, setStickyDraft] = useState('');
  const [stickyColor, setStickyColor] = useState('#fef08a');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Active local stroke tracking + 110ms batch broadcast timer
  const drawingRef = useRef(false);
  const currentStrokeIdRef = useRef<string>('');
  const allPointsRef = useRef<WhiteboardPoint[]>([]);
  const batchQueueRef = useRef<WhiteboardPoint[]>([]);
  const lastFlushRef = useRef<number>(0);

  // Redraw canvas whenever strokes or live strokes change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = CANVAS_BG;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle dot grid
    ctx.fillStyle = '#e2e8f0';
    for (let y = 20; y < canvas.height; y += 24) {
      for (let x = 20; x < canvas.width; x += 24) {
        ctx.fillRect(x, y, 2, 2);
      }
    }

    const drawPath = (pts: WhiteboardPoint[], col: string, w: number) => {
      if (pts.length === 0) return;
      ctx.strokeStyle = col;
      ctx.fillStyle = col;
      ctx.lineWidth = w;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (pts.length === 1) {
        ctx.beginPath();
        ctx.arc(pts[0].x, pts[0].y, w / 2, 0, Math.PI * 2);
        ctx.fill();
        return;
      }
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.stroke();
    };

    for (const s of strokes) {
      drawPath(s.points, s.color, s.width);
    }
    for (const ls of Object.values(liveStrokes)) {
      drawPath(ls.points, ls.color, ls.width);
    }
    if (drawingRef.current && allPointsRef.current.length > 0) {
      drawPath(allPointsRef.current, color, width);
    }
  }, [strokes, liveStrokes, color, width]);

  const toCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>): WhiteboardPoint => {
    const rect = e.currentTarget.getBoundingClientRect();
    const scaleX = e.currentTarget.width / rect.width;
    const scaleY = e.currentTarget.height / rect.height;
    return {
      x: Math.round((e.clientX - rect.left) * scaleX),
      y: Math.round((e.clientY - rect.top) * scaleY),
    };
  };

  const drawImmediateSegment = (a: WhiteboardPoint, b: WhiteboardPoint) => {
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toCanvasPoint(e);
    drawingRef.current = true;
    currentStrokeIdRef.current = generateStrokeId();
    allPointsRef.current = [pt];
    batchQueueRef.current = [pt];
    lastFlushRef.current = performance.now();
    drawImmediateSegment(pt, pt);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const pt = toCanvasPoint(e);
    const prev = allPointsRef.current[allPointsRef.current.length - 1];
    if (prev && Math.hypot(pt.x - prev.x, pt.y - prev.y) < WB_MIN_POINT_DIST_PX) {
      return;
    }
    allPointsRef.current.push(pt);
    batchQueueRef.current.push(pt);
    if (prev) drawImmediateSegment(prev, pt);

    const now = performance.now();
    if (now - lastFlushRef.current >= WB_BATCH_INTERVAL_MS && batchQueueRef.current.length > 0) {
      onBroadcastBatch({
        strokeId: currentStrokeIdRef.current,
        userId,
        color,
        width,
        points: batchQueueRef.current,
        isEnd: false,
      });
      batchQueueRef.current = [];
      lastFlushRef.current = now;
    }
  };

  const finishStroke = async () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    const pts = allPointsRef.current;
    const strokeId = currentStrokeIdRef.current;
    allPointsRef.current = [];

    if (batchQueueRef.current.length > 0 || pts.length > 0) {
      onBroadcastBatch({
        strokeId,
        userId,
        color,
        width,
        points: batchQueueRef.current,
        isEnd: true,
      });
      batchQueueRef.current = [];
    }

    if (pts.length > 0) {
      try {
        setErrorMsg(null);
        await onSaveStroke({
          id: strokeId,
          userId,
          color,
          width,
          points: pts,
        });
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to save stroke');
      }
    }
  };

  const handleClearBoard = async () => {
    try {
      setErrorMsg(null);
      await onClearBoard();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to clear whiteboard');
    }
  };

  const handleAddSticky = async (e: React.FormEvent) => {
    e.preventDefault();
    const txt = stickyDraft.trim();
    if (!txt) return;
    const id = `sticky-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    try {
      setErrorMsg(null);
      await onUpsertSticky({
        id,
        userId,
        authorName: userName,
        text: txt,
        color: stickyColor,
        x: 24 + ((stickies.length * 28) % 520),
        y: 24 + ((stickies.length * 24) % 240),
      });
      setStickyDraft('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to pin sticky note');
    }
  };

  const handleDeleteSticky = async (id: string) => {
    try {
      setErrorMsg(null);
      await onDeleteSticky(id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete sticky note');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-4xl bg-[#161b26] border-2 border-slate-700 rounded-lg shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        <div className="px-5 py-3 bg-[#1d2434] border-b border-slate-700 flex items-center justify-between">
          <div>
            <h2 className="font-pixel text-sm font-bold text-amber-300">
              SHARED MEETING WHITEBOARD
            </h2>
            <p className="text-[11px] text-slate-400">
              Live strokes + synced sticky notes ({strokes.length}/500 strokes stored)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-pixel text-slate-400 hover:text-white cursor-pointer"
          >
            CLOSE
          </button>
        </div>

        {/* Drawing Toolbar */}
        <div className="px-4 py-2 bg-[#121620] border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                className={`w-6 h-6 rounded border-2 cursor-pointer ${
                  color === c ? 'border-amber-400 scale-110' : 'border-slate-600'
                }`}
                style={{ backgroundColor: c }}
                title={c === CANVAS_BG ? 'Eraser' : c}
              />
            ))}
            <RgbColorWheel
              size="md"
              label="Marker"
              value={color}
              isCustomActive={!COLORS.includes(color)}
              onChange={(c) => setColor(c)}
            />
            <div className="h-5 w-px bg-slate-700 mx-1" />
            {[2, 4, 8, 16].map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => setWidth(sz)}
                className={`px-2 py-1 rounded text-[10px] font-pixel border cursor-pointer ${
                  width === sz
                    ? 'bg-sky-500 text-slate-950 border-sky-400 font-bold'
                    : 'bg-[#1a2030] border-slate-700 text-slate-300'
                }`}
              >
                {sz}px
              </button>
            ))}
          </div>

          {canClear ? (
            <button
              type="button"
              onClick={() => void handleClearBoard()}
              className="px-3 py-1 rounded bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-red-200 text-xs font-pixel cursor-pointer"
            >
              CLEAR BOARD
            </button>
          ) : (
            <span className="text-[10px] font-pixel text-slate-500">
              CLEAR: ADMIN ONLY
            </span>
          )}
        </div>

        {errorMsg && (
          <div className="px-4 py-1.5 bg-red-950/80 border-b border-red-500/40 text-red-200 text-xs flex items-center justify-between">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="text-red-300 hover:text-white text-xs cursor-pointer"
            >
              ×
            </button>
          </div>
        )}

        {/* Canvas + Stickies Overlay */}
        <div className="relative bg-slate-900 p-3 flex-1 overflow-auto flex justify-center">
          <div className="relative inline-block border-2 border-slate-700 rounded overflow-hidden">
            <canvas
              ref={canvasRef}
              width={820}
              height={420}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={() => void finishStroke()}
              onPointerCancel={() => void finishStroke()}
              onContextMenu={(e) => e.preventDefault()}
              className="block cursor-crosshair touch-none max-w-full h-auto"
            />
            {stickies.map((st) => (
              <div
                key={st.id}
                style={{
                  left: `${(st.x / 820) * 100}%`,
                  top: `${(st.y / 420) * 100}%`,
                  backgroundColor: st.color,
                }}
                className="absolute w-36 p-2 rounded shadow-md text-slate-900 text-xs border border-black/15"
              >
                <div className="flex items-center justify-between text-[9px] font-bold text-slate-700 mb-0.5">
                  <span className="truncate">{st.authorName}</span>
                  <button
                    type="button"
                    onClick={() => void handleDeleteSticky(st.id)}
                    className="text-slate-600 hover:text-red-700 font-bold cursor-pointer"
                  >
                    ×
                  </button>
                </div>
                <div className="break-words leading-snug">{st.text}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Add Sticky Note */}
        <form
          onSubmit={handleAddSticky}
          className="px-4 py-2.5 bg-[#121620] border-t border-slate-800 flex flex-wrap items-center gap-2"
        >
          <span className="text-[10px] font-pixel text-slate-400">ADD STICKY:</span>
          <div className="flex items-center gap-1">
            {STICKY_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setStickyColor(c)}
                className={`w-5 h-5 rounded border cursor-pointer ${
                  stickyColor === c ? 'border-white scale-110' : 'border-slate-600'
                }`}
                style={{ backgroundColor: c }}
              />
            ))}
            <RgbColorWheel
              size="sm"
              label="Sticky"
              value={stickyColor}
              isCustomActive={!STICKY_COLORS.includes(stickyColor)}
              onChange={(c) => setStickyColor(c)}
            />
          </div>
          <input
            type="text"
            maxLength={120}
            value={stickyDraft}
            onChange={(e) => setStickyDraft(e.target.value)}
            placeholder="Pin a team note..."
            className="flex-1 min-w-[180px] bg-[#1a2030] border border-slate-700 rounded px-2.5 py-1 text-xs text-white"
          />
          <button
            type="submit"
            className="px-3 py-1 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-pixel font-bold text-xs cursor-pointer"
          >
            PIN NOTE
          </button>
        </form>
      </div>
    </div>
  );
};
