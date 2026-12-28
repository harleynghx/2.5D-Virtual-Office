import React, { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import type {
  WhiteboardBatchPayload,
  WhiteboardPoint,
  WhiteboardSticky,
  WhiteboardStroke,
} from '../types/realtime';
import { IconClose, IconEdit } from './PixelIcons';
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

const COLORS = ['#0f172a', '#ef4444', '#2563eb', '#16a34a', '#d97706', '#9333ea', '#ffffff'];
const STICKY_COLORS = ['#fef08a', '#bae6fd', '#bbf7d0', '#fbcfe8'];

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

  // Active local stroke tracking + 70ms batch broadcast timer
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

    ctx.fillStyle = '#f8fafc';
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
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = toCanvasPoint(e);
    drawingRef.current = true;
    currentStrokeIdRef.current =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `wb-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    allPointsRef.current = [pt];
    batchQueueRef.current = [pt];
    lastFlushRef.current = performance.now();
    drawImmediateSegment(pt, pt);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const pt = toCanvasPoint(e);
    const prev = allPointsRef.current[allPointsRef.current.length - 1];
    allPointsRef.current.push(pt);
    batchQueueRef.current.push(pt);
    if (prev) drawImmediateSegment(prev, pt);

    const now = performance.now();
    if (now - lastFlushRef.current >= 70 && batchQueueRef.current.length > 0) {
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
      await onSaveStroke({
        id: strokeId,
        userId,
        color,
        width,
        points: pts,
      });
    }
  };

  const handleAddSticky = async (e: React.FormEvent) => {
    e.preventDefault();
    const txt = stickyDraft.trim();
    if (!txt) return;
    const id = `sticky-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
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
  };

  return (
    <Dialog.Root open onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[3px]" />
        <Dialog.Content
          data-hud-modal="true"
          className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-[min(60rem,calc(100vw-2rem))] max-h-[92vh] hud-glass-strong rounded-3xl overflow-hidden flex flex-col focus:outline-none text-slate-100"
        >
          {/* Header */}
          <div className="px-6 py-4 bg-white/[0.03] border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-2xl bg-[var(--hud-accent-soft)] border border-[var(--hud-border-strong)] flex items-center justify-center text-[var(--hud-accent)] shrink-0">
                <IconEdit className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Dialog.Title className="font-pixel text-sm font-bold text-[var(--hud-accent)]">
                    SHARED WHITEBOARD
                  </Dialog.Title>
                  <span className="text-[10px] font-pixel px-2 py-0.5 rounded-full bg-white/[0.08] border border-white/12 text-slate-300">
                    {strokes.length}/500
                  </span>
                </div>
                <Dialog.Description className="text-xs text-slate-400 mt-0.5 truncate">
                  Live collaborative strokes + synced sticky notes
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close whiteboard"
                className="hud-focus-ring w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer transition shrink-0"
              >
                <IconClose className="w-4 h-4" />
              </button>
            </Dialog.Close>
          </div>

          {/* Floating-style Drawing Toolbar */}
          <div className="px-5 py-2.5 bg-white/[0.02] border-b border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 bg-black/25 border border-white/10 rounded-full px-2.5 py-1.5">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setColor(c)}
                    className={`w-6 h-6 rounded-full border-2 cursor-pointer transition ${
                      color === c
                        ? 'border-[var(--hud-accent)] scale-110 shadow'
                        : 'border-white/20 hover:scale-105'
                    }`}
                    style={{ backgroundColor: c }}
                    title={c === '#ffffff' ? 'Eraser' : c}
                    aria-label={c === '#ffffff' ? 'Eraser' : `Color ${c}`}
                  />
                ))}
                <RgbColorWheel
                  size="md"
                  label="Marker"
                  value={color}
                  isCustomActive={!COLORS.includes(color)}
                  onChange={(c) => setColor(c)}
                />
              </div>

              <div className="flex items-center gap-1 bg-black/25 border border-white/10 rounded-full p-1">
                {[2, 4, 8, 16].map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setWidth(sz)}
                    className={`px-2.5 py-1 rounded-full text-[10px] font-pixel cursor-pointer transition ${
                      width === sz
                        ? 'bg-sky-500 text-slate-950 font-bold'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {sz}px
                  </button>
                ))}
              </div>
            </div>

            {canClear ? (
              <button
                type="button"
                onClick={onClearBoard}
                className="hud-focus-ring rounded-full px-4 py-1.5 bg-rose-500/18 hover:bg-rose-500/28 border border-rose-400/40 text-rose-200 text-[10px] font-pixel cursor-pointer transition"
              >
                CLEAR BOARD
              </button>
            ) : (
              <span className="text-[10px] font-pixel px-3 py-1 rounded-full bg-white/[0.04] border border-white/10 text-slate-400">
                CLEAR: ADMIN ONLY
              </span>
            )}
          </div>

          {/* Canvas + Stickies Overlay */}
          <div className="relative bg-black/30 p-4 flex-1 overflow-auto flex justify-center">
            <div className="relative inline-block rounded-2xl border border-white/15 shadow-2xl overflow-hidden">
              <canvas
                ref={canvasRef}
                width={820}
                height={420}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={finishStroke}
                onPointerCancel={finishStroke}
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
                  className="absolute w-36 p-2.5 rounded-xl shadow-lg text-slate-900 text-xs border border-black/15"
                >
                  <div className="flex items-center justify-between text-[9px] font-bold text-slate-700 mb-1">
                    <span className="truncate">{st.authorName}</span>
                    <button
                      type="button"
                      onClick={() => onDeleteSticky(st.id)}
                      aria-label="Delete sticky note"
                      className="text-slate-600 hover:text-rose-700 font-bold cursor-pointer p-0.5"
                    >
                      <IconClose className="w-2.5 h-2.5" />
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
            className="px-5 py-3 bg-white/[0.03] border-t border-white/10 flex flex-wrap items-center gap-2.5 shrink-0"
          >
            <span className="text-[10px] font-pixel text-slate-400">STICKY:</span>
            <div className="flex items-center gap-1.5">
              {STICKY_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setStickyColor(c)}
                  className={`w-5 h-5 rounded-full border-2 cursor-pointer transition ${
                    stickyColor === c ? 'border-white scale-110' : 'border-white/25'
                  }`}
                  style={{ backgroundColor: c }}
                  aria-label={`Sticky color ${c}`}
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
              className="flex-1 min-w-[180px] bg-black/30 border border-white/15 rounded-full px-4 py-1.5 text-[13px] text-white placeholder-slate-400 focus:outline-none focus:border-[var(--hud-accent)]"
            />
            <button
              type="submit"
              className="hud-focus-ring rounded-full px-4 py-2 font-pixel font-bold text-[10px] cursor-pointer transition"
              style={{
                backgroundColor: 'var(--hud-accent)',
                color: 'var(--hud-accent-ink)',
              }}
            >
              PIN NOTE
            </button>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
