import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ambientEngine } from '../audio/ambientEngine';
import { soundEngine } from '../audio/soundEngine';
import type { DartScore } from '../types/realtime';

interface DartboardModalProps {
  playerName: string;
  scores: DartScore[];
  onSubmitScore: (score: number, playerName: string) => Promise<void>;
  onClose: () => void;
  muted?: boolean;
  onToggleMute?: () => void;
}

interface DartThrow {
  label: string;
  pts: number;
  x: number;
  y: number;
  tier: 'bullseye' | 'inner' | 'green' | 'outer' | 'rim' | 'miss';
}

interface ImpactRing {
  x: number;
  y: number;
  life: number;
  maxLife: number;
  color: string;
  maxR: number;
}

interface ConfettiPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  rot: number;
  vRot: number;
  w: number;
  h: number;
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  life: number;
  maxLife: number;
  color: string;
}

interface FlyingDart {
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  life: number;
  duration: number;
}

const DARTS_BEST_KEY = 'vo:darts-best:v1';
const BOARD_SIZE = 280;
const CX = 140;
const CY = 140;
const SECTOR_COUNT = 12;
const CONFETTI_COLORS = ['#facc15', '#fb7185', '#38bdf8', '#4ade80', '#c084fc', '#fb923c'];

const RING_LEGEND: { pts: number; label: string; swatch: string; radius: number }[] = [
  { pts: 60, label: 'BULL', swatch: 'bg-yellow-400 text-slate-950', radius: 16 },
  { pts: 40, label: 'INNER', swatch: 'bg-red-500 text-white', radius: 38 },
  { pts: 25, label: 'MID', swatch: 'bg-green-500 text-slate-950', radius: 62 },
  { pts: 15, label: 'OUTER', swatch: 'bg-slate-100 text-slate-950', radius: 86 },
  { pts: 5, label: 'RIM', swatch: 'bg-slate-700 text-slate-100', radius: 112 },
];

function playSfxSafe(name: 'dartThud' | 'emoteChime' | 'uiClick'): void {
  try {
    if (soundEngine && typeof soundEngine.playSfx === 'function') {
      soundEngine.playSfx(name);
    }
  } catch {
    // Ignore audio errors
  }
}

function readMutedSafe(): boolean {
  try {
    return typeof soundEngine?.isMuted === 'function' ? soundEngine.isMuted() : false;
  } catch {
    return false;
  }
}

function readBestDarts(): number {
  try {
    const raw = localStorage.getItem(DARTS_BEST_KEY);
    if (raw === null) return 0;
    const parsed = parseInt(raw, 10);
    if (!Number.isFinite(parsed)) return 0;
    return Math.max(0, Math.min(180, parsed));
  } catch {
    return 0;
  }
}

function writeBestDarts(score: number): void {
  try {
    localStorage.setItem(DARTS_BEST_KEY, String(score));
  } catch {
    // Ignore storage errors
  }
}

function scoreThrow(x: number, y: number): DartThrow {
  const dist = Math.hypot(x - CX, y - CY);
  if (dist <= 16) return { label: 'BULLSEYE', pts: 60, x, y, tier: 'bullseye' };
  if (dist <= 38) return { label: 'Inner Red', pts: 40, x, y, tier: 'inner' };
  if (dist <= 62) return { label: 'Green Ring', pts: 25, x, y, tier: 'green' };
  if (dist <= 86) return { label: 'Outer Ring', pts: 15, x, y, tier: 'outer' };
  if (dist <= 112) return { label: 'Rim', pts: 5, x, y, tier: 'rim' };
  return { label: 'Miss', pts: 0, x, y, tier: 'miss' };
}

function tierTextClass(tier: DartThrow['tier']): string {
  switch (tier) {
    case 'bullseye':
      return 'text-yellow-300';
    case 'inner':
      return 'text-rose-300';
    case 'green':
      return 'text-emerald-300';
    case 'outer':
      return 'text-slate-100';
    case 'rim':
      return 'text-slate-300';
    default:
      return 'text-slate-500';
  }
}

export const DartboardModal: React.FC<DartboardModalProps> = ({
  playerName,
  scores,
  onSubmitScore,
  onClose,
  muted: mutedProp,
  onToggleMute,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const powerBarRef = useRef<HTMLDivElement | null>(null);
  const [throws, setThrows] = useState<DartThrow[]>([]);
  const [roundDone, setRoundDone] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [personalBest, setPersonalBest] = useState<number>(() => readBestDarts());
  const [newBestInRound, setNewBestInRound] = useState(false);
  const [localMuted, setLocalMuted] = useState<boolean>(() => readMutedSafe());
  const muted = mutedProp ?? localMuted;

  const throwsRef = useRef(throws);
  throwsRef.current = throws;
  const doneRef = useRef(roundDone);
  doneRef.current = roundDone;
  const submittingRef = useRef(false);
  const mountedRef = useRef(true);
  const personalBestRef = useRef(personalBest);
  personalBestRef.current = personalBest;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const backdropPointerDownRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    if (mutedProp !== undefined) {
      return () => {
        mountedRef.current = false;
      };
    }
    const syncMuted = () => setLocalMuted(readMutedSafe());
    syncMuted();
    window.addEventListener('focus', syncMuted);
    window.addEventListener('storage', syncMuted);
    return () => {
      mountedRef.current = false;
      window.removeEventListener('focus', syncMuted);
      window.removeEventListener('storage', syncMuted);
    };
  }, [mutedProp]);

  // Live canvas animation state
  const aimRef = useRef({ x: CX, y: CY });
  const fxRef = useRef<{
    rings: ImpactRing[];
    confetti: ConfettiPiece[];
    texts: FloatingText[];
    flying: FlyingDart | null;
    shake: number;
    recoil: number;
  }>({
    rings: [],
    confetti: [],
    texts: [],
    flying: null,
    shake: 0,
    recoil: 0,
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let last = performance.now();
    const start = last;

    const draw = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      const t = (now - start) / 1000;
      const fx = fxRef.current;

      // Lissajous reticle sway
      aimRef.current = {
        x: CX + Math.sin(t * 2.7) * 68,
        y: CY + Math.cos(t * 3.4) * 68,
      };

      // Update live precision meter based on distance to bullseye
      if (powerBarRef.current && !doneRef.current) {
        const dist = Math.hypot(aimRef.current.x - CX, aimRef.current.y - CY);
        const precision = Math.max(0.06, Math.min(1, 1 - dist / 110));
        powerBarRef.current.style.width = `${Math.round(precision * 100)}%`;
        powerBarRef.current.style.backgroundColor =
          precision > 0.78 ? '#facc15' : precision > 0.52 ? '#ef4444' : precision > 0.3 ? '#22c55e' : '#38bdf8';
      }

      // Decay FX
      fx.shake = Math.max(0, fx.shake - dt * 16);
      fx.recoil = Math.max(0, fx.recoil - dt * 5);

      for (let i = fx.rings.length - 1; i >= 0; i--) {
        fx.rings[i].life += dt;
        if (fx.rings[i].life >= fx.rings[i].maxLife) fx.rings.splice(i, 1);
      }
      for (let i = fx.confetti.length - 1; i >= 0; i--) {
        const c = fx.confetti[i];
        c.life += dt;
        if (c.life >= c.maxLife) {
          fx.confetti.splice(i, 1);
          continue;
        }
        c.vy += 260 * dt;
        c.x += c.vx * dt;
        c.y += c.vy * dt;
        c.rot += c.vRot * dt;
      }
      for (let i = fx.texts.length - 1; i >= 0; i--) {
        const ft = fx.texts[i];
        ft.life += dt;
        ft.y -= 32 * dt;
        if (ft.life >= ft.maxLife) fx.texts.splice(i, 1);
      }
      if (fx.flying) {
        fx.flying.life += dt;
        if (fx.flying.life >= fx.flying.duration) {
          fx.flying = null;
        }
      }

      ctx.save();
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, BOARD_SIZE, BOARD_SIZE);

      // Subtle board impact shake
      if (fx.shake > 0.1) {
        ctx.translate(
          (Math.random() - 0.5) * fx.shake,
          (Math.random() - 0.5) * fx.shake
        );
      }

      // Outer cabinet shadow ring
      ctx.fillStyle = '#020617';
      ctx.beginPath();
      ctx.arc(CX, CY, 128, 0, Math.PI * 2);
      ctx.fill();

      // Outer bezel
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.arc(CX, CY, 124, 0, Math.PI * 2);
      ctx.fill();

      // Draw alternating sector wedges for Rim (112) and Outer (86)
      for (let i = 0; i < SECTOR_COUNT; i++) {
        const a0 = (i / SECTOR_COUNT) * Math.PI * 2 - Math.PI / 2;
        const a1 = ((i + 1) / SECTOR_COUNT) * Math.PI * 2 - Math.PI / 2;
        const even = i % 2 === 0;

        // Rim sector (5 pts)
        ctx.fillStyle = even ? '#0f172a' : '#334155';
        ctx.beginPath();
        ctx.moveTo(CX, CY);
        ctx.arc(CX, CY, 112, a0, a1);
        ctx.closePath();
        ctx.fill();

        // Outer ring sector (15 pts)
        ctx.fillStyle = even ? '#f1f5f9' : '#1e293b';
        ctx.beginPath();
        ctx.moveTo(CX, CY);
        ctx.arc(CX, CY, 86, a0, a1);
        ctx.closePath();
        ctx.fill();
      }

      // Concentric scoring rings
      const solidRings: [number, string][] = [
        [62, '#22c55e'],
        [38, '#ef4444'],
        [16, '#facc15'],
      ];
      for (const [r, col] of solidRings) {
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(CX, CY, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Crisp metallic spider wires
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.45)';
      ctx.lineWidth = 1;
      for (const r of [112, 86, 62, 38, 16]) {
        ctx.beginPath();
        ctx.arc(CX, CY, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      for (let i = 0; i < SECTOR_COUNT; i++) {
        const a = (i / SECTOR_COUNT) * Math.PI * 2 - Math.PI / 2;
        ctx.beginPath();
        ctx.moveTo(CX + Math.cos(a) * 16, CY + Math.sin(a) * 16);
        ctx.lineTo(CX + Math.cos(a) * 112, CY + Math.sin(a) * 112);
        ctx.stroke();
      }

      // Small ring point markers on board
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#0f172a';
      ctx.fillText('60', CX, CY);
      ctx.fillStyle = '#fef2f2';
      ctx.fillText('40', CX, CY - 27);
      ctx.fillStyle = '#052e16';
      ctx.fillText('25', CX, CY - 50);
      ctx.fillStyle = '#0f172a';
      ctx.fillText('15', CX + 4, CY - 74);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText('5', CX, CY - 99);

      // Clean compass notch / tick marks on outer bezel (scoring is purely concentric)
      for (let i = 0; i < SECTOR_COUNT; i++) {
        const a = (i / SECTOR_COUNT) * Math.PI * 2 - Math.PI / 2;
        const isCardinal = i % 3 === 0;
        const innerR = isCardinal ? 114 : 116;
        const outerR = isCardinal ? 122 : 120;
        ctx.strokeStyle = isCardinal ? '#cbd5e1' : '#64748b';
        ctx.lineWidth = isCardinal ? 2 : 1;
        ctx.beginPath();
        ctx.moveTo(CX + Math.cos(a) * innerR, CY + Math.sin(a) * innerR);
        ctx.lineTo(CX + Math.cos(a) * outerR, CY + Math.sin(a) * outerR);
        ctx.stroke();
      }

      // Impact rings
      for (const ring of fx.rings) {
        const p = ring.life / ring.maxLife;
        ctx.strokeStyle = ring.color;
        ctx.globalAlpha = Math.max(0, 1 - p);
        ctx.lineWidth = 3 * (1 - p) + 1;
        ctx.beginPath();
        ctx.arc(ring.x, ring.y, 4 + p * ring.maxR, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Landed darts with pin + tail flight
      for (const d of throwsRef.current) {
        // Shadow
        ctx.fillStyle = 'rgba(2, 6, 23, 0.55)';
        ctx.beginPath();
        ctx.ellipse(d.x + 2, d.y + 3, 4.5, 2.5, 0.4, 0, Math.PI * 2);
        ctx.fill();
        // Tail shaft
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x + 8, d.y + 10);
        ctx.stroke();
        // Flight fins
        ctx.fillStyle = d.pts >= 40 ? '#facc15' : '#f472b6';
        ctx.beginPath();
        ctx.moveTo(d.x + 6, d.y + 7);
        ctx.lineTo(d.x + 12, d.y + 10);
        ctx.lineTo(d.x + 9, d.y + 14);
        ctx.closePath();
        ctx.fill();
        // Pin tip
        ctx.fillStyle = '#e0f2fe';
        ctx.beginPath();
        ctx.arc(d.x, d.y, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }

      // Flying dart animation
      if (fx.flying) {
        const f = fx.flying;
        const p = Math.min(1, f.life / f.duration);
        const ease = 1 - Math.pow(1 - p, 2);
        const dx = f.startX + (f.targetX - f.startX) * ease;
        const dy = f.startY + (f.targetY - f.startY) * ease;
        const scale = 1.9 - ease * 0.9;
        ctx.save();
        ctx.translate(dx, dy);
        ctx.scale(scale, scale);
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(10, 12);
        ctx.stroke();
        ctx.fillStyle = '#fb7185';
        ctx.beginPath();
        ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // Confetti burst on Bullseye / Inner Red (>= 40)
      for (const c of fx.confetti) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - c.life / c.maxLife);
        ctx.translate(c.x, c.y);
        ctx.rotate(c.rot);
        ctx.fillStyle = c.color;
        ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
        ctx.restore();
      }

      // Floating score popups
      for (const ft of fx.texts) {
        const a = Math.max(0, 1 - ft.life / ft.maxLife);
        ctx.globalAlpha = a;
        ctx.font = 'bold 13px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#020617';
        ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
      }
      ctx.globalAlpha = 1;

      // Moving crosshair if round active
      if (!doneRef.current) {
        const { x, y } = aimRef.current;
        const r = 10 + fx.recoil * 6;
        const dist = Math.hypot(x - CX, y - CY);
        ctx.strokeStyle = dist <= 16 ? '#facc15' : dist <= 38 ? '#fb7185' : '#f472b6';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.moveTo(x - r - 4, y);
        ctx.lineTo(x + r + 4, y);
        ctx.moveTo(x, y - r - 4);
        ctx.lineTo(x, y + r + 4);
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(x, y, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
      raf = requestAnimationFrame(draw);
    };

    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  const spawnHitEffects = (result: DartThrow) => {
    const fx = fxRef.current;
    fx.flying = {
      startX: BOARD_SIZE - 18,
      startY: BOARD_SIZE - 10,
      targetX: result.x,
      targetY: result.y,
      life: 0,
      duration: 0.11,
    };
    fx.recoil = 1;
    fx.shake = result.pts >= 60 ? 6 : result.pts >= 40 ? 4 : 2.2;

    const ringColor =
      result.pts >= 60 ? '#facc15' : result.pts >= 40 ? '#fb7185' : '#38bdf8';
    fx.rings.push({
      x: result.x,
      y: result.y,
      life: 0,
      maxLife: result.pts >= 40 ? 0.55 : 0.36,
      color: ringColor,
      maxR: result.pts >= 60 ? 38 : result.pts >= 40 ? 28 : 20,
    });

    fx.texts.push({
      x: Math.max(28, Math.min(BOARD_SIZE - 28, result.x)),
      y: Math.max(24, result.y - 12),
      text: result.pts >= 60 ? 'BULL! +60' : result.pts > 0 ? `+${result.pts}` : 'MISS',
      life: 0,
      maxLife: 0.85,
      color: result.pts >= 60 ? '#fde047' : result.pts >= 40 ? '#fda4af' : '#f8fafc',
    });

    // Confetti burst for Bullseye or Inner Red (>= 40)
    if (result.pts >= 40) {
      const count = result.pts >= 60 ? 34 : 20;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
        const speed = 70 + Math.random() * (result.pts >= 60 ? 180 : 120);
        fx.confetti.push({
          x: result.x,
          y: result.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 65,
          life: 0,
          maxLife: 0.85 + Math.random() * 0.55,
          color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
          rot: Math.random() * Math.PI * 2,
          vRot: (Math.random() - 0.5) * 14,
          w: 4 + Math.random() * 3,
          h: 2.5 + Math.random() * 2,
        });
      }
    }
  };

  const handleThrow = useCallback(async () => {
    if (doneRef.current || submittingRef.current || throwsRef.current.length >= 3) return;
    const { x, y } = aimRef.current;
    const result = scoreThrow(x, y);

    playSfxSafe('dartThud');
    if (result.pts >= 40) {
      playSfxSafe('emoteChime');
    }
    spawnHitEffects(result);

    const next = [...throwsRef.current, result];
    throwsRef.current = next;
    setThrows(next);

    if (next.length >= 3) {
      doneRef.current = true;
      submittingRef.current = true;
      setRoundDone(true);
      setSaveError(null);
      const total = next.reduce((acc, item) => acc + item.pts, 0);

      if (total > personalBestRef.current) {
        personalBestRef.current = total;
        setPersonalBest(total);
        setNewBestInRound(true);
        writeBestDarts(total);
        playSfxSafe('emoteChime');
      } else {
        setNewBestInRound(false);
      }

      setSaving(true);
      try {
        await onSubmitScore(total, playerName);
      } catch (err) {
        if (mountedRef.current) {
          setSaveError(err instanceof Error ? err.message : 'Could not save score');
        }
      } finally {
        submittingRef.current = false;
        if (mountedRef.current) {
          setSaving(false);
        }
      }
    }
  }, [onSubmitScore, playerName]);

  const resetRound = useCallback(() => {
    if (submittingRef.current) return;
    playSfxSafe('uiClick');
    throwsRef.current = [];
    doneRef.current = false;
    setThrows([]);
    setRoundDone(false);
    setSaveError(null);
    setNewBestInRound(false);
    fxRef.current.rings = [];
    fxRef.current.texts = [];
    fxRef.current.confetti = [];
    fxRef.current.flying = null;
    fxRef.current.shake = 0;
    fxRef.current.recoil = 0;
  }, []);

  // Keyboard: Space to throw (or Play Again when done), Escape to close
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (e.defaultPrevented) return;
        e.preventDefault();
        e.stopPropagation();
        playSfxSafe('uiClick');
        onCloseRef.current();
      } else if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        if (e.repeat) return;
        if (doneRef.current) {
          if (!submittingRef.current) resetRound();
        } else {
          void handleThrow();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [handleThrow, resetRound]);

  const handleToggleMute = () => {
    if (onToggleMute) {
      const wasMuted = muted;
      onToggleMute();
      if (wasMuted) playSfxSafe('uiClick');
      return;
    }
    const next = !muted;
    try {
      soundEngine.setMuted(next);
      ambientEngine.setMuted(next);
    } catch {
      // Ignore audio errors
    }
    setLocalMuted(next);
    if (!next) playSfxSafe('uiClick');
  };

  const totalScore = throws.reduce((a, b) => a + b.pts, 0);

  return (
    <div
      onPointerDown={(e) => {
        backdropPointerDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (backdropPointerDownRef.current && e.target === e.currentTarget) {
          playSfxSafe('uiClick');
          onClose();
        }
        backdropPointerDownRef.current = false;
      }}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Office Darts"
    >
      <div className="w-full max-w-2xl bg-[#0b1220]/95 backdrop-blur-md border border-white/15 rounded-xl shadow-2xl max-h-[calc(100vh-2rem)] overflow-y-auto">
        <div className="px-5 py-3 bg-white/[0.04] border-b border-white/10 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-pixel text-sm font-bold text-amber-300">
              GAME CORNER — OFFICE DARTS (3-DART ROUND)
            </h2>
            <p className="text-[11px] text-slate-400">
              Click board or press <span className="text-amber-200">SPACE</span> to throw!
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleToggleMute}
              title={muted ? 'Sound muted — click to unmute' : 'Sound on — click to mute'}
              aria-label={muted ? 'Unmute sound' : 'Mute sound'}
              aria-pressed={muted}
              className={`px-2 py-1 rounded border text-[10px] font-pixel cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                muted
                  ? 'bg-white/[0.06] border-white/15 text-slate-400 hover:text-slate-200'
                  : 'bg-amber-500/15 border-amber-400/40 text-amber-200 hover:bg-amber-500/25'
              }`}
            >
              {muted ? 'MUTED' : 'SFX'}
            </button>
            <button
              type="button"
              aria-label="Close Office Darts"
              onClick={() => {
                playSfxSafe('uiClick');
                onClose();
              }}
              className="text-xs font-pixel text-slate-400 hover:text-white cursor-pointer rounded px-1.5 py-0.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
            >
              CLOSE
            </button>
          </div>
        </div>

        <div className="p-5 grid grid-cols-1 md:grid-cols-[280px_1fr] gap-5">
          <div className="flex flex-col items-center space-y-2.5">
            <canvas
              ref={canvasRef}
              width={BOARD_SIZE}
              height={BOARD_SIZE}
              onClick={() => void handleThrow()}
              className="rounded border-2 border-slate-700 cursor-crosshair select-none"
            />

            {/* Precision / release timing bar */}
            <div className="w-full">
              <div className="flex items-center justify-between text-[10px] font-pixel text-slate-400 mb-1">
                <span>AIM FOCUS</span>
                <span title="Personal best 3-dart round (max 180)">BEST: {personalBest}</span>
              </div>
              <div className="w-full h-2 bg-[#0f172a] border border-slate-700 rounded overflow-hidden">
                <div
                  ref={powerBarRef}
                  className="h-full transition-[background-color] duration-75"
                  style={{ width: '50%', backgroundColor: '#22c55e' }}
                />
              </div>
            </div>

            {/* Ring Legend: 60 / 40 / 25 / 15 / 5 */}
            <div className="w-full flex items-center justify-between gap-1">
              {RING_LEGEND.map((ring) => (
                <div
                  key={ring.pts}
                  className="flex-1 rounded bg-[#11151f] border border-slate-800 px-1 py-1 text-center"
                >
                  <div
                    className={`mx-auto w-7 rounded text-[10px] font-pixel font-bold leading-4 ${ring.swatch}`}
                  >
                    {ring.pts}
                  </div>
                  <div className="text-[8px] font-pixel text-slate-400 mt-0.5">{ring.label}</div>
                </div>
              ))}
            </div>

            <div className="w-full flex gap-2">
              {!roundDone ? (
                <button
                  type="button"
                  disabled={saving || throws.length >= 3}
                  onClick={() => void handleThrow()}
                  className="flex-1 py-2 rounded bg-amber-500 hover:bg-amber-400 active:scale-[0.98] transition text-slate-950 font-pixel font-bold text-xs cursor-pointer disabled:opacity-50"
                >
                  THROW DART ({Math.min(3, throws.length + 1)}/3)
                </button>
              ) : (
                <button
                  type="button"
                  disabled={saving}
                  onClick={resetRound}
                  className="flex-1 py-2 rounded bg-sky-500 hover:bg-sky-400 active:scale-[0.98] transition text-slate-950 font-pixel font-bold text-xs cursor-pointer disabled:opacity-50"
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
            {/* Round Summary / Active Round Card */}
            <div
              className={`rounded p-3 border ${
                roundDone
                  ? 'bg-gradient-to-br from-[#1b2336] to-[#121724] border-amber-400/60'
                  : 'bg-[#11151f] border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-pixel text-slate-300">
                  {roundDone ? 'ROUND SUMMARY' : 'CURRENT ROUND'}
                </span>
                <div className="flex items-center gap-2">
                  {roundDone && newBestInRound && (
                    <span className="px-1.5 py-0.5 rounded bg-yellow-400/20 border border-yellow-300/70 text-[10px] font-pixel text-yellow-200">
                      NEW BEST!
                    </span>
                  )}
                  <span className="text-sm font-pixel font-bold text-amber-300">
                    TOTAL: {totalScore}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {[0, 1, 2].map((i) => {
                  const d = throws[i];
                  return (
                    <div
                      key={i}
                      className={`border rounded p-2 text-center ${
                        d?.pts === 60
                          ? 'bg-yellow-500/15 border-yellow-400/70'
                          : d?.pts === 40
                            ? 'bg-rose-500/15 border-rose-400/60'
                            : 'bg-[#181f2e] border-slate-700'
                      }`}
                    >
                      <div className="text-[10px] text-slate-400">DART {i + 1}</div>
                      <div
                        className={`text-sm font-pixel font-bold mt-0.5 ${
                          d ? tierTextClass(d.tier) : 'text-slate-500'
                        }`}
                      >
                        {d ? d.pts : '—'}
                      </div>
                      <div className="text-[9px] text-slate-400 truncate mt-0.5">
                        {d ? d.label : 'READY'}
                      </div>
                    </div>
                  );
                })}
              </div>

              {roundDone && (
                <div className="mt-2.5 pt-2 border-t border-slate-700/80 flex items-center justify-between text-[11px] font-pixel">
                  <span className="text-slate-400">
                    SCORE: <span className="text-white">{totalScore} / 180</span>
                  </span>
                  <span className="text-emerald-300" title="Personal best 3-dart round (max 180)">
                    BEST: {personalBest}
                  </span>
                </div>
              )}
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
