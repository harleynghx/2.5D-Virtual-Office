import React, { useEffect, useState } from 'react';
import { RESPAWN_COUNTDOWN_MS } from '../engine/combat';

interface RespawnOverlayProps {
  killerName: string;
  weaponLabel: string;
  diedAt: number;
  countdownMs?: number;
  onRespawn: () => void;
}

export const RespawnOverlay: React.FC<RespawnOverlayProps> = ({
  killerName,
  weaponLabel,
  diedAt,
  countdownMs = RESPAWN_COUNTDOWN_MS,
  onRespawn,
}) => {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => {
      setNow(Date.now());
    }, 50);
    return () => window.clearInterval(id);
  }, []);

  const elapsed = Math.max(0, now - diedAt);
  const remainingMs = Math.max(0, countdownMs - elapsed);
  const ready = remainingMs <= 0;
  const progress = Math.min(100, (elapsed / Math.max(1, countdownMs)) * 100);
  const secondsLeft = (remainingMs / 1000).toFixed(1);

  useEffect(() => {
    if (!ready) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        onRespawn();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [ready, onRespawn]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-gradient-to-b from-red-950/75 via-[#090c14]/90 to-[#070a10]/95 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="respawn-title"
    >
      <div className="w-full max-w-md rounded-xl border border-red-500/40 bg-[#0f1523]/95 shadow-[0_0_60px_rgba(220,38,38,0.28)] p-7 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-red-500/50 bg-red-500/15 text-2xl shadow-inner">
          💀
        </div>

        <h2
          id="respawn-title"
          className="font-pixel text-2xl tracking-widest text-red-400 drop-shadow-[0_2px_10px_rgba(239,68,68,0.45)]"
        >
          YOU DIED
        </h2>

        <p className="mt-2.5 text-sm text-slate-300">
          Eliminated by{' '}
          <span className="font-semibold text-white">{killerName}</span> using{' '}
          <span className="font-semibold text-amber-300">{weaponLabel}</span>
        </p>

        <div className="mt-6">
          <div className="mb-1.5 flex items-center justify-between text-[11px] font-mono text-slate-400">
            <span>RESPAWN READY</span>
            <span className={ready ? 'text-emerald-400 font-bold' : 'text-amber-300'}>
              {ready ? 'READY' : `${secondsLeft}s`}
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-800/90 border border-slate-700/70">
            <div
              className={`h-full transition-all duration-75 ${
                ready
                  ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                  : 'bg-gradient-to-r from-red-500 to-amber-400'
              }`}
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>

        <div className="mt-5 rounded-lg border border-slate-700/60 bg-slate-900/65 px-3.5 py-2.5 text-xs text-slate-300">
          Health regenerates automatically out of combat (after 5s) and resets to{' '}
          <span className="text-emerald-400 font-semibold">100 HP</span> with 2.5s spawn shield.
        </div>

        <button
          type="button"
          disabled={!ready}
          onClick={onRespawn}
          className={`mt-6 w-full rounded-lg px-5 py-3 font-pixel text-xs tracking-wider transition-all ${
            ready
              ? 'cursor-pointer bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-[0_0_24px_rgba(16,185,129,0.45)] active:scale-[0.98]'
              : 'cursor-not-allowed bg-slate-800 text-slate-500 border border-slate-700'
          }`}
        >
          {ready ? 'RESPAWN AT OFFICE [SPACE / ENTER]' : `RESPAWNING IN ${secondsLeft}s...`}
        </button>
      </div>
    </div>
  );
};
