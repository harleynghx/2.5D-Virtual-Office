import React, { useEffect, useRef, useState } from 'react';
import { soundEngine } from '../audio/soundEngine';
import type { DartScore } from '../types/realtime';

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
  const [saveError, setSaveError] = useState<string | null>(null);

  const throwsRef = useRef(throws);
  throwsRef.current = throws;
  const doneRef = useRef(roundDone);
  doneRef.current = roundDone;
  const submittingRef = useRef(false);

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
    if (doneRef.current || submittingRef.current || throwsRef.current.length >= 3) return;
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

    const next = [...throwsRef.current, { label, pts, x, y }];
    throwsRef.current = next;
    setThrows(next);
    if (next.length >= 3) {
      doneRef.current = true;
      submittingRef.current = true;
      setRoundDone(true);
      setSaveError(null);
      const total = next.reduce((acc, item) => acc + item.pts, 0);
      setSaving(true);
      try {
        await onSubmitScore(total, playerName);
      } catch (err) {
        setSaveError(err instanceof Error ? err.message : 'Could not save score');
      } finally {
        submittingRef.current = false;
        setSaving(false);
      }
    }
  };

  const resetRound = () => {
    if (submittingRef.current) return;
    throwsRef.current = [];
    doneRef.current = false;
    setThrows([]);
    setRoundDone(false);
    setSaveError(null);
  };

  const totalScore = throws.reduce((a, b) => a + b.pts, 0);

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-[#161b26] border-2 border-amber-500/50 rounded-lg shadow-2xl overflow-hidden">
        <div className="px-5 py-3 bg-[#1d2434] border-b border-slate-700 flex items-center justify-between">
          <div>
            <h2 className="font-pixel text-sm font-bold text-amber-300">
              GAME CORNER — OFFICE DARTS (3-DART ROUND)
            </h2>
            <p className="text-[11px] text-slate-400">
              Time your throw when the reticle crosses the bullseye!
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

        <div className="p-5 grid grid-cols-1 md:grid-cols-[280px_1fr] gap-5">
          <div className="flex flex-col items-center space-y-3">
            <canvas
              ref={canvasRef}
              width={280}
              height={280}
              onClick={() => void handleThrow()}
              className="rounded border-2 border-slate-700 cursor-pointer"
            />
            <div className="w-full flex gap-2">
              {!roundDone ? (
                <button
                  type="button"
                  disabled={saving || throws.length >= 3}
                  onClick={() => void handleThrow()}
                  className="flex-1 py-2 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-pixel font-bold text-xs cursor-pointer disabled:opacity-50"
                >
                  THROW DART ({Math.min(3, throws.length + 1)}/3)
                </button>
              ) : (
                <button
                  type="button"
                  disabled={saving}
                  onClick={resetRound}
                  className="flex-1 py-2 rounded bg-sky-500 hover:bg-sky-400 text-slate-950 font-pixel font-bold text-xs cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'SAVING...' : 'PLAY AGAIN'}
                </button>
              )}
            </div>
            {saveError && (
              <div className="w-full text-center text-[11px] text-red-300">{saveError}</div>
            )}
          </div>

          <div className="space-y-4">
            <div className="bg-[#11151f] border border-slate-800 rounded p-3">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-pixel text-slate-400">CURRENT ROUND</span>
                <span className="text-sm font-pixel font-bold text-amber-300">
                  TOTAL: {totalScore}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {[0, 1, 2].map((i) => (
                  <div
                    key={i}
                    className="bg-[#181f2e] border border-slate-700 rounded p-2 text-center"
                  >
                    <div className="text-[10px] text-slate-400">DART {i + 1}</div>
                    <div className="text-xs font-pixel font-bold text-white mt-0.5">
                      {throws[i] ? throws[i].pts : '—'}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-[#11151f] border border-slate-800 rounded p-3">
              <div className="text-xs font-pixel text-emerald-300 mb-2">
                TEAM HIGH SCORES
              </div>
              {scores.length === 0 ? (
                <p className="text-xs text-slate-500">No scores recorded yet. Set the record!</p>
              ) : (
                <div className="space-y-1 max-h-44 overflow-y-auto">
                  {scores.slice(0, 8).map((s, idx) => (
                    <div
                      key={s.id}
                      className="flex items-center justify-between text-xs py-1 px-2 rounded bg-[#171d2b]"
                    >
                      <span className="text-slate-200">
                        <span className="font-pixel text-slate-500 mr-2">#{idx + 1}</span>
                        {s.playerName}
                      </span>
                      <span className="font-pixel font-bold text-amber-300">{s.score}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
