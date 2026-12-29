import React, { useEffect, useState } from 'react';
import { RESPAWN_COUNTDOWN_MS } from '../engine/combat';
import { IconSword } from './PixelIcons';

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
      className="fixed inset-0 z-50 flex items-center justify-center bg-gradient-to-b from-rose-950/65 via-black/80 to-[#070a10]/92 backdrop-blur-md p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="respawn-title"
      data-hud-modal="true"
    >
      <div className="hud-glass-strong w-full max-w-md rounded-3xl border-rose-400/40 shadow-[0_0_64px_rgba(244,63,94,0.28)] p-7 text-center">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full border-2 border-rose-400/55 bg-rose-500/18 text-rose-300 shadow-[0_0_24px_rgba(244,63,94,0.3)]">
          <IconSword className="w-7 h-7" />
        </div>

        <h2
          id="respawn-title"
          className="font-pixel text-2xl tracking-widest text-rose-300 drop-shadow-[0_2px_12px_rgba(244,63,94,0.45)]"
        >
          YOU DIED
        </h2>

        <p className="mt-2.5 text-sm text-slate-300">
          Eliminated by <span className="font-semibold text-white">{killerName}</span> using{' '}
          <span className="font-semibold text-[var(--hud-accent)]">{weaponLabel}</span>
        </p>

        <div className="mt-6">
          <div className="mb-2 flex items-center justify-between text-[10px] font-pixel text-slate-400">
            <span>RESPAWN</span>
            <span className={ready ? 'text-emerald-300 font-bold' : 'text-[var(--hud-accent)]'}>
              {ready ? 'READY' : `${secondsLeft}s`}
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10 border border-white/10">
            <div
              className={`h-full rounded-full transition-all duration-75 ${
                ready
                  ? 'bg-gradient-to-r from-emerald-500 to-teal-300'
                  : 'bg-gradient-to-r from-rose-500 to-amber-400'
              }`}
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>

        <div className="mt-5 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 text-xs text-slate-300 leading-relaxed">
          Health regenerates automatically out of combat (after 5s) and resets to{' '}
          <span className="text-emerald-300 font-semibold">100 HP</span> with a 2.5s spawn shield.
        </div>

        <button
          type="button"
          disabled={!ready}
          onClick={onRespawn}
          className={`hud-focus-ring mt-6 w-full rounded-full px-5 py-3 font-pixel text-[11px] font-bold tracking-wider transition ${
            ready
              ? 'cursor-pointer bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-[0_0_24px_rgba(16,185,129,0.4)] active:scale-[0.98]'
              : 'cursor-not-allowed bg-white/[0.06] text-slate-500 border border-white/10'
          }`}
        >
          {ready ? 'RESPAWN AT OFFICE [SPACE / ENTER]' : `RESPAWNING IN ${secondsLeft}s...`}
        </button>
      </div>
    </div>
  );
};
