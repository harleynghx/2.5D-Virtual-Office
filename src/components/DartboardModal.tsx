import React, { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { soundEngine } from '../audio/soundEngine';
import type { DartScore } from '../types/realtime';
import { IconClose } from './PixelIcons';

interface DartboardModalProps {
  playerName: string;
  scores: DartScore[];
  onSubmitScore: (score: number, playerName: string) => Promise<void>;
  onClose: () => void;
}

export const DartboardModal: React.FC<DartboardModalProps> = ({
  playerName,
  scores,
  onSubmitScore,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [throws, setThrows] = useState<{ label: string; pts: number; x: number; y: number }[]>([]);
  const [roundDone, setRoundDone] = useState(false);
  const [saving, setSaving] = useState(false);

  const throwsRef = useRef(throws);
  throwsRef.current = throws;
  const doneRef = useRef(roundDone);
  doneRef.current = roundDone;

  // Moving crosshair state
  const aimRef = useRef({ x: 140, y: 140 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    const start = performance.now();

    const draw = (now: number) => {
      const t = (now - start) / 1000;
      const cx = 140;
      const cy = 140;
      // Lissajous sway
      aimRef.current = {
        x: cx + Math.sin(t * 2.7) * 68,
        y: cy + Math.cos(t * 3.4) * 68,
      };

      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, 280, 280);

      const rings: [number, string][] = [
        [120, '#1e293b'],
        [108, '#f8fafc'],
        [86, '#1e293b'],
        [62, '#22c55e'],
        [38, '#ef4444'],
        [16, '#facc15'],
      ];
      for (const [r, col] of rings) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Landed darts
      for (const d of throwsRef.current) {
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(d.x, d.y, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      // Moving crosshair if round active
      if (!doneRef.current) {
        const { x, y } = aimRef.current;
        ctx.strokeStyle = '#f472b6';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, 10, 0, Math.PI * 2);
        ctx.moveTo(x - 14, y);
        ctx.lineTo(x + 14, y);
        ctx.moveTo(x, y - 14);
        ctx.lineTo(x, y + 14);
        ctx.stroke();
      }

      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  const handleThrow = async () => {
    if (roundDone || throws.length >= 3) return;
    soundEngine.playSfx('dartThud');

    const { x, y } = aimRef.current;
    const dist = Math.hypot(x - 140, y - 140);
    let pts = 0;
    let label = 'Miss';
    if (dist <= 16) {
      pts = 60;
      label = 'BULLSEYE 60';
    } else if (dist <= 38) {
      pts = 40;
      label = 'Inner Red 40';
    } else if (dist <= 62) {
      pts = 25;
      label = 'Green 25';
    } else if (dist <= 86) {
      pts = 15;
      label = 'Outer 15';
    } else if (dist <= 108) {
      pts = 10;
      label = 'Rim 10';
    }

    const next = [...throws, { label, pts, x, y }];
    setThrows(next);
    if (next.length === 3) {
      setRoundDone(true);
      const total = next.reduce((acc, item) => acc + item.pts, 0);
      setSaving(true);
      try {
        await onSubmitScore(total, playerName);
      } finally {
        setSaving(false);
      }
    }
  };

  const resetRound = () => {
    setThrows([]);
    setRoundDone(false);
  };

  const totalScore = throws.reduce((a, b) => a + b.pts, 0);

  return (
    <Dialog.Root open onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[3px]" />
        <Dialog.Content
          data-hud-modal="true"
          className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-[min(42rem,calc(100vw-2rem))] max-h-[90vh] hud-glass-strong rounded-3xl overflow-hidden flex flex-col focus:outline-none text-slate-100"
        >
          {/* Header */}
          <div className="px-6 py-4 bg-white/[0.03] border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <Dialog.Title className="font-pixel text-sm font-bold text-[var(--hud-accent)] truncate">
                OFFICE DARTS (3-DART ROUND)
              </Dialog.Title>
              <Dialog.Description className="text-xs text-slate-400 mt-0.5 truncate">
                Time your throw when the reticle crosses the bullseye
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close dartboard"
                className="hud-focus-ring w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer transition shrink-0"
              >
                <IconClose className="w-4 h-4" />
              </button>
            </Dialog.Close>
          </div>

          <div className="p-6 grid grid-cols-1 md:grid-cols-[280px_1fr] gap-5 overflow-y-auto">
            <div className="flex flex-col items-center space-y-3">
              <canvas
                ref={canvasRef}
                width={280}
                height={280}
                onClick={handleThrow}
                className="rounded-2xl border border-white/15 shadow-inner cursor-pointer"
              />
              <div className="w-full flex gap-2">
                {!roundDone ? (
                  <button
                    type="button"
                    onClick={handleThrow}
                    className="hud-focus-ring flex-1 py-2.5 rounded-full font-pixel font-bold text-[11px] cursor-pointer transition"
                    style={{
                      backgroundColor: 'var(--hud-accent)',
                      color: 'var(--hud-accent-ink)',
                    }}
                  >
                    THROW DART ({throws.length + 1}/3)
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={resetRound}
                    className="hud-focus-ring flex-1 py-2.5 rounded-full bg-sky-500 hover:bg-sky-400 text-slate-950 font-pixel font-bold text-[11px] cursor-pointer disabled:opacity-50 transition"
                  >
                    PLAY AGAIN
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-4">
              <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-4">
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[10px] font-pixel text-slate-400">CURRENT ROUND</span>
                  <span className="text-sm font-pixel font-bold text-[var(--hud-accent)]">
                    TOTAL: {totalScore}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[0, 1, 2].map((i) => (
                    <div
                      key={i}
                      className="rounded-xl bg-black/25 border border-white/10 p-2.5 text-center"
                    >
                      <div className="text-[10px] text-slate-400">DART {i + 1}</div>
                      <div className="text-sm font-pixel font-bold text-white mt-0.5">
                        {throws[i] ? throws[i].pts : '—'}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-4">
                <div className="text-[10px] font-pixel text-emerald-300 mb-2.5">
                  TEAM HIGH SCORES
                </div>
                {scores.length === 0 ? (
                  <p className="text-xs text-slate-400">
                    No scores recorded yet. Set the record!
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                    {scores.slice(0, 8).map((s, idx) => (
                      <div
                        key={s.id}
                        className="flex items-center justify-between text-[13px] py-1.5 px-3 rounded-xl bg-black/25 border border-white/[0.06]"
                      >
                        <span className="text-slate-200 truncate">
                          <span className="font-pixel text-[10px] text-slate-400 mr-2">
                            #{idx + 1}
                          </span>
                          {s.playerName}
                        </span>
                        <span className="font-pixel text-xs font-bold text-[var(--hud-accent)] shrink-0 ml-2">
                          {s.score}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
