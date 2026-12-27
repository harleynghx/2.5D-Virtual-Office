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
  const backdropPointerDownRef = useRef(false);
  const currentStrokeIdRef = useRef<string>('');
  const allPointsRef = useRef<WhiteboardPoint[]>([]);
  const batchQueueRef = useRef<WhiteboardPoint[]>([]);
  const lastFlushRef = useRef<number>(0);

  const onBroadcastBatchRef = useRef(onBroadcastBatch);
  onBroadcastBatchRef.current = onBroadcastBatch;
  const userIdRef = useRef(userId);
  userIdRef.current = userId;
  const colorRef = useRef(color);
  colorRef.current = color;
  const widthRef = useRef(width);
  widthRef.current = width;

  useEffect(() => {
    return () => {
      if (!drawingRef.current) return;
      drawingRef.current = false;
      const strokeId = currentStrokeIdRef.current;
      const pending = batchQueueRef.current;
      batchQueueRef.current = [];
      allPointsRef.current = [];
      if (strokeId) {
        onBroadcastBatchRef.current({
          strokeId,
          userId: userIdRef.current,
          color: colorRef.current,
          width: widthRef.current,
          points: pending,
          isEnd: true,
        });
      }
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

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

  const toCanvasPoint = (e: React.PointerEvent<HTMLCanvasElement>): WhiteboardPoint | null => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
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
    const pt = toCanvasPoint(e);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);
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
    if (!pt) return;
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
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="whiteboard-modal-title"
      onPointerDown={(e) => {
        backdropPointerDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (
          backdropPointerDownRef.current &&
          !drawingRef.current &&
          e.target === e.currentTarget
        ) {
          onClose();
        }
        backdropPointerDownRef.current = false;
      }}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div className="w-full max-w-4xl bg-[#0b1220]/95 backdrop-blur-md border border-white/15 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[calc(100vh-2rem)]">
        <div className="shrink-0 px-5 py-3 bg-white/[0.04] border-b border-white/10 flex items-center justify-between gap-3">
          <div>
            <h2 id="whiteboard-modal-title" className="font-pixel text-sm font-bold text-amber-300">
              SHARED MEETING WHITEBOARD
            </h2>
            <p className="text-[11px] text-slate-400">
              Live strokes + synced sticky notes ({strokes.length}/500 strokes stored)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Shared Meeting Whiteboard"
            className="text-xs font-pixel text-slate-400 hover:text-white cursor-pointer rounded px-1.5 py-0.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 shrink-0"
          >
            [ESC] CLOSE
          </button>
        </div>

        {/* Drawing Toolbar */}
        <div className="shrink-0 px-4 py-2 bg-[#070b13]/60 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {COLORS.map((c) => {
              const active = color === c;
              const label = c === CANVAS_BG ? 'Eraser' : `Marker color ${c}`;
              return (
                <button
                  key={c}
                  type="button"
                  aria-label={label}
                  aria-pressed={active}
                  onClick={() => setColor(c)}
                  className={`w-6 h-6 rounded border-2 cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-1 focus-visible:ring-offset-[#0b1220] ${
                    active ? 'border-amber-400 scale-110' : 'border-white/20 hover:border-white/50'
                  }`}
                  style={{ backgroundColor: c }}
                  title={c === CANVAS_BG ? 'Eraser' : c}
                />
              );
            })}
            <RgbColorWheel
              size="md"
              label="Marker"
              value={color}
              isCustomActive={!COLORS.includes(color)}
              onChange={(c) => setColor(c)}
            />
            <div className="h-5 w-px bg-white/15 mx-1" />
            {[2, 4, 8, 16].map((sz) => {
              const active = width === sz;
              return (
                <button
                  key={sz}
                  type="button"
                  aria-label={`Stroke width ${sz}px`}
                  aria-pressed={active}
                  onClick={() => setWidth(sz)}
                  className={`px-2 py-1 rounded-md text-[10px] font-pixel border cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                    active
                      ? 'bg-sky-500 text-slate-950 border-sky-400 font-bold'
                      : 'bg-[#070b13]/80 border-white/10 text-slate-300 hover:border-white/30'
                  }`}
                >
                  {sz}px
                </button>
              );
            })}
          </div>

          {canClear ? (
            <button
              type="button"
              onClick={() => void handleClearBoard()}
              className="px-3 py-1 rounded-md bg-red-500/20 hover:bg-red-500/30 border border-red-500/40 text-red-200 text-xs font-pixel cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400/70"
            >
              CLEAR BOARD
            </button>
          ) : (
            <span className="text-[10px] font-pixel text-slate-400">
              CLEAR: ADMIN ONLY
            </span>
          )}
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="shrink-0 px-4 py-1.5 bg-red-950/80 border-b border-red-500/40 text-red-200 text-xs flex items-center justify-between"
          >
            <span>{errorMsg}</span>
            <button
              type="button"
              aria-label="Dismiss error"
              onClick={() => setErrorMsg(null)}
              className="text-red-300 hover:text-white text-xs cursor-pointer rounded px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
            >
              ×
            </button>
          </div>
        )}

        {/* Canvas + Stickies Overlay */}
        <div className="relative bg-[#070b13]/90 p-3 flex-1 min-h-0 overflow-auto flex justify-center">
          <div className="relative inline-block border border-white/15 rounded-lg overflow-hidden shadow-inner self-start">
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
            {stickies.map((st) => {
              const leftPct = Math.min(Math.max(0, (st.x / 820) * 100), 100);
              const topPct = Math.min(Math.max(0, (st.y / 420) * 100), 100);
              return (
                <div
                  key={st.id}
                  style={{
                    left: `clamp(0.25rem, ${leftPct}%, calc(100% - min(9rem, 100% - 0.5rem) - 0.25rem))`,
                    top: `clamp(0.25rem, ${topPct}%, calc(100% - 3.5rem))`,
                    backgroundColor: st.color,
                  }}
                  className="absolute w-36 max-w-[calc(100%-0.5rem)] p-2 rounded shadow-md text-slate-900 text-xs border border-black/15"
                >
                  <div className="flex items-center justify-between gap-1 text-[9px] font-bold text-slate-700 mb-0.5">
                    <span className="truncate">{st.authorName}</span>
                    <button
                      type="button"
                      aria-label={`Delete sticky note by ${st.authorName}`}
                      onClick={() => void handleDeleteSticky(st.id)}
                      className="shrink-0 text-slate-600 hover:text-red-700 font-bold cursor-pointer rounded px-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600"
                    >
                      ×
                    </button>
                  </div>
                  <div className="break-words leading-snug">{st.text}</div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Add Sticky Note */}
        <form
          onSubmit={handleAddSticky}
          className="shrink-0 px-4 py-2.5 bg-white/[0.04] border-t border-white/10 flex flex-wrap items-center gap-2"
        >
          <span className="text-[10px] font-pixel text-slate-400">ADD STICKY:</span>
          <div className="flex items-center gap-1">
            {STICKY_COLORS.map((c) => {
              const active = stickyColor === c;
              return (
                <button
                  key={c}
                  type="button"
                  aria-label={`Sticky note color ${c}`}
                  aria-pressed={active}
                  title={c}
                  onClick={() => setStickyColor(c)}
                  className={`w-5 h-5 rounded border cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-1 focus-visible:ring-offset-[#0b1220] ${
                    active ? 'border-white scale-110' : 'border-white/25 hover:border-white/60'
                  }`}
                  style={{ backgroundColor: c }}
                />
              );
            })}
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
            aria-label="Sticky note text"
            maxLength={120}
            value={stickyDraft}
            onChange={(e) => setStickyDraft(e.target.value)}
            placeholder="Pin a team note..."
            className="flex-1 min-w-[180px] bg-[#070b13]/80 border border-white/10 rounded-md px-2.5 py-1 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60 focus-visible:ring-2 focus-visible:ring-sky-400/40"
          />
          <button
            type="submit"
            className="px-3 py-1 rounded-md bg-amber-500 hover:bg-amber-400 text-slate-950 font-pixel font-bold text-xs cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b1220]"
          >
            PIN NOTE
          </button>
        </form>
      </div>
    </div>
  );
};
