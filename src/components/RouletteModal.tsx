import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { soundEngine } from '../audio/soundEngine';
import {
  formatRouletteBetLabel,
  getRouletteBetMultiplier,
  getRoulettePocketColor,
  ROULETTE_MAX_BET,
  ROULETTE_MIN_BET,
  ROULETTE_WHEEL_ORDER,
  type RouletteBetType,
  type RouletteColor,
  type RouletteSpinRequest,
  type RouletteSpinResult,
} from '../data/roulette';
import { KrustyKashIcon } from './KrustyKashIcon';
import { IconClose } from './PixelIcons';

interface RouletteModalProps {
  balance: number;
  onSpin: (req: RouletteSpinRequest) => Promise<RouletteSpinResult>;
  onSpinSettled?: (result: RouletteSpinResult) => void;
  onGrantDemoKash?: (amount: number) => Promise<number>;
  onClose: () => void;
}

const TAU = Math.PI * 2;
const POCKET_COUNT = ROULETTE_WHEEL_ORDER.length;
const SEG = TAU / POCKET_COUNT;
const WHEEL_SIZE = 300;
const SPIN_DURATION_MS = 3400;

const QUICK_CHIPS = [1, 2, 5, 10, 25] as const;

const OUTSIDE_EVEN_BETS: ReadonlyArray<{
  type: RouletteBetType;
  label: string;
  mult: number;
  tone: string;
}> = [
  { type: 'red', label: 'RED', mult: 2, tone: 'bg-rose-600/85 hover:bg-rose-500 border-rose-300/60 text-white' },
  { type: 'black', label: 'BLACK', mult: 2, tone: 'bg-slate-900/90 hover:bg-slate-800 border-slate-500/70 text-slate-100' },
  { type: 'even', label: 'EVEN', mult: 2, tone: 'bg-emerald-900/80 hover:bg-emerald-800/90 border-emerald-400/40 text-emerald-50' },
  { type: 'odd', label: 'ODD', mult: 2, tone: 'bg-emerald-900/80 hover:bg-emerald-800/90 border-emerald-400/40 text-emerald-50' },
  { type: 'low', label: '1–18', mult: 2, tone: 'bg-emerald-900/80 hover:bg-emerald-800/90 border-emerald-400/40 text-emerald-50' },
  { type: 'high', label: '19–36', mult: 2, tone: 'bg-emerald-900/80 hover:bg-emerald-800/90 border-emerald-400/40 text-emerald-50' },
];

const DOZEN_BETS: ReadonlyArray<{ type: RouletteBetType; label: string; mult: number }> = [
  { type: 'dozen_1', label: '1st 12', mult: 3 },
  { type: 'dozen_2', label: '2nd 12', mult: 3 },
  { type: 'dozen_3', label: '3rd 12', mult: 3 },
];

// Classic roulette table layout: 3 rows × 12 columns
const BOARD_ROWS: readonly (readonly number[])[] = [
  [3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 33, 36],
  [2, 5, 8, 11, 14, 17, 20, 23, 26, 29, 32, 35],
  [1, 4, 7, 10, 13, 16, 19, 22, 25, 28, 31, 34],
];

function pocketBgClass(color: RouletteColor): string {
  if (color === 'green') return 'bg-emerald-600 border-emerald-300/70 text-white';
  if (color === 'red') return 'bg-rose-600 border-rose-300/70 text-white';
  return 'bg-slate-900 border-slate-500/70 text-slate-100';
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeOutQuint(t: number): number {
  return 1 - Math.pow(1 - t, 5);
}

function drawRouletteWheel(
  ctx: CanvasRenderingContext2D,
  size: number,
  wheelAngle: number,
  ballAngle: number,
  ballRadiusRatio: number,
  highlightPocket: number | null
): void {
  const cx = size / 2;
  const cy = size / 2;
  const rOuter = size * 0.485;
  const rBowl = size * 0.44;
  const rPocketOuter = size * 0.405;
  const rNumberRing = size * 0.35;
  const rPocketInner = size * 0.275;
  const rCone = size * 0.24;

  ctx.clearRect(0, 0, size, size);

  // Ambient drop shadow behind mahogany bowl
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy + 3, rOuter, 0, TAU);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.fill();
  ctx.restore();

  // Mahogany outer bezel
  const rimGrad = ctx.createRadialGradient(cx - 24, cy - 28, rBowl * 0.5, cx, cy, rOuter);
  rimGrad.addColorStop(0, '#9a5429');
  rimGrad.addColorStop(0.55, '#6b3417');
  rimGrad.addColorStop(1, '#311509');
  ctx.beginPath();
  ctx.arc(cx, cy, rOuter, 0, TAU);
  ctx.fillStyle = rimGrad;
  ctx.fill();

  // Brass outer trim + studs
  ctx.beginPath();
  ctx.arc(cx, cy, rOuter - 2, 0, TAU);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#d97706';
  ctx.stroke();

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const sx = cx + Math.cos(a) * ((rOuter + rBowl) / 2);
    const sy = cy + Math.sin(a) * ((rOuter + rBowl) / 2);
    ctx.beginPath();
    ctx.arc(sx, sy, 2.2, 0, TAU);
    ctx.fillStyle = '#fde68a';
    ctx.fill();
  }

  // Ball track recess
  ctx.beginPath();
  ctx.arc(cx, cy, rBowl, 0, TAU);
  ctx.fillStyle = '#1e100a';
  ctx.fill();

  ctx.beginPath();
  ctx.arc(cx, cy, rPocketOuter + 4, 0, TAU);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.45)';
  ctx.stroke();

  // Rotating pockets
  for (let i = 0; i < POCKET_COUNT; i++) {
    const num = ROULETTE_WHEEL_ORDER[i];
    const color = getRoulettePocketColor(num);
    const aCenter = wheelAngle - Math.PI / 2 + i * SEG;
    const a0 = aCenter - SEG / 2;
    const a1 = aCenter + SEG / 2;

    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, rPocketOuter, a0, a1);
    ctx.closePath();

    if (highlightPocket !== null && num === highlightPocket) {
      ctx.fillStyle = '#fbbf24';
    } else if (color === 'green') {
      ctx.fillStyle = '#15803d';
    } else if (color === 'red') {
      ctx.fillStyle = '#dc2626';
    } else {
      ctx.fillStyle = '#0f172a';
    }
    ctx.fill();

    // Subtle brass fret divider
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a0) * rPocketInner, cy + Math.sin(a0) * rPocketInner);
    ctx.lineTo(cx + Math.cos(a0) * rPocketOuter, cy + Math.sin(a0) * rPocketOuter);
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#fbbf24';
    ctx.stroke();

    // Rotated pocket numeral
    ctx.save();
    ctx.translate(
      cx + Math.cos(aCenter) * rNumberRing,
      cy + Math.sin(aCenter) * rNumberRing
    );
    ctx.rotate(aCenter + Math.PI / 2);
    ctx.font = 'bold 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = highlightPocket === num ? '#111827' : '#f8fafc';
    ctx.fillText(String(num), 0, 0);
    ctx.restore();
  }

  // Inner brass divider ring
  ctx.beginPath();
  ctx.arc(cx, cy, rPocketInner, 0, TAU);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#f59e0b';
  ctx.stroke();

  // Inner wooden cone
  const coneGrad = ctx.createRadialGradient(cx - 10, cy - 12, 4, cx, cy, rCone);
  coneGrad.addColorStop(0, '#9a5429');
  coneGrad.addColorStop(0.7, '#5c2d16');
  coneGrad.addColorStop(1, '#2d1308');
  ctx.beginPath();
  ctx.arc(cx, cy, rCone, 0, TAU);
  ctx.fillStyle = coneGrad;
  ctx.fill();

  // Spinning brass turret cross
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(wheelAngle);
  ctx.strokeStyle = '#fbbf24';
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-rCone * 0.72, 0);
  ctx.lineTo(rCone * 0.72, 0);
  ctx.moveTo(0, -rCone * 0.72);
  ctx.lineTo(0, rCone * 0.72);
  ctx.stroke();

  for (const [dx, dy] of [
    [-rCone * 0.72, 0],
    [rCone * 0.72, 0],
    [0, -rCone * 0.72],
    [0, rCone * 0.72],
  ]) {
    ctx.beginPath();
    ctx.arc(dx, dy, 4.5, 0, TAU);
    ctx.fillStyle = '#fde68a';
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#92400e';
    ctx.stroke();
  }

  const hubGrad = ctx.createRadialGradient(-4, -4, 1, 0, 0, 16);
  hubGrad.addColorStop(0, '#fef3c7');
  hubGrad.addColorStop(0.55, '#f59e0b');
  hubGrad.addColorStop(1, '#78350f');
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, TAU);
  ctx.fillStyle = hubGrad;
  ctx.fill();
  ctx.restore();

  // Ivory ball on wheel track / pocket slot
  const ballR = size * ballRadiusRatio;
  const bx = cx + Math.cos(ballAngle) * ballR;
  const by = cy + Math.sin(ballAngle) * ballR;
  ctx.beginPath();
  ctx.arc(bx + 1, by + 1.5, 5.2, 0, TAU);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.fill();
  const ballGrad = ctx.createRadialGradient(bx - 1.5, by - 1.8, 0.8, bx, by, 5.2);
  ballGrad.addColorStop(0, '#ffffff');
  ballGrad.addColorStop(0.7, '#e2e8f0');
  ballGrad.addColorStop(1, '#94a3b8');
  ctx.beginPath();
  ctx.arc(bx, by, 5.2, 0, TAU);
  ctx.fillStyle = ballGrad;
  ctx.fill();

  // Fixed golden pointer triangle at 12 o'clock
  ctx.beginPath();
  ctx.moveTo(cx, cy - rPocketOuter + 8);
  ctx.lineTo(cx - 8, cy - rOuter + 1);
  ctx.lineTo(cx + 8, cy - rOuter + 1);
  ctx.closePath();
  ctx.fillStyle = '#fde047';
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = '#78350f';
  ctx.stroke();
}

export const RouletteModal: React.FC<RouletteModalProps> = ({
  balance,
  onSpin,
  onSpinSettled,
  onGrantDemoKash,
  onClose,
}) => {
  const [bet, setBet] = useState<number>(() =>
    Math.max(ROULETTE_MIN_BET, Math.min(balance > 0 ? Math.min(5, balance) : 1, ROULETTE_MAX_BET))
  );
  const [betType, setBetType] = useState<RouletteBetType>('red');
  const [betNumber, setBetNumber] = useState<number | null>(null);
  const [spinning, setSpinning] = useState(false);
  const [frozenBalance, setFrozenBalance] = useState<number | null>(null);
  const [lastResult, setLastResult] = useState<RouletteSpinResult | null>(null);
  const [history, setHistory] = useState<Array<{ pocket: number; color: RouletteColor }>>([]);
  const [sessionNet, setSessionNet] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [grantingDemo, setGrantingDemo] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const wheelAngleRef = useRef(0);
  const ballAngleRef = useRef(-Math.PI / 2);
  const ballRadiusRef = useRef(0.35);
  const highlightPocketRef = useRef<number | null>(null);
  const pendingResultRef = useRef<RouletteSpinResult | null>(null);
  const settledCbRef = useRef(onSpinSettled);
  settledCbRef.current = onSpinSettled;
  const lastTickIdxRef = useRef<number | null>(null);
  const lastTickAtRef = useRef(0);
  const mountedRef = useRef(true);

  const renderFrame = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const targetPx = Math.round(WHEEL_SIZE * dpr);
    if (canvas.width !== targetPx || canvas.height !== targetPx) {
      canvas.width = targetPx;
      canvas.height = targetPx;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawRouletteWheel(
      ctx,
      WHEEL_SIZE,
      wheelAngleRef.current,
      ballAngleRef.current,
      ballRadiusRef.current,
      highlightPocketRef.current
    );
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    renderFrame();
    return () => {
      mountedRef.current = false;
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (pendingResultRef.current) {
        const res = pendingResultRef.current;
        pendingResultRef.current = null;
        settledCbRef.current?.(res);
      }
    };
  }, [renderFrame]);

  const displayedBalance = frozenBalance !== null ? frozenBalance : balance;
  const clampedBet = useMemo(
    () => Math.max(ROULETTE_MIN_BET, Math.min(ROULETTE_MAX_BET, Math.floor(bet || 1))),
    [bet]
  );
  const potentialMult = getRouletteBetMultiplier(betType);
  const potentialPayout = clampedBet * potentialMult;
  const betLabel = formatRouletteBetLabel(betType, betNumber);

  const canSpin =
    !spinning &&
    balance >= ROULETTE_MIN_BET &&
    clampedBet >= ROULETTE_MIN_BET &&
    clampedBet <= balance &&
    (betType !== 'number' || (betNumber !== null && betNumber >= 0 && betNumber <= 36));

  const settleResult = useCallback(
    (res: RouletteSpinResult) => {
      pendingResultRef.current = null;
      if (!mountedRef.current) {
        settledCbRef.current?.(res);
        return;
      }
      highlightPocketRef.current = res.pocket;
      renderFrame();
      setFrozenBalance(null);
      setSpinning(false);
      setLastResult(res);
      setHistory((prev) => [{ pocket: res.pocket, color: res.color }, ...prev].slice(0, 12));
      setSessionNet((prev) => prev + res.net);

      if (res.won) {
        if (res.multiplier >= 3) {
          soundEngine.playSfx('rouletteJackpot');
        } else {
          soundEngine.playSfx('rouletteWin');
        }
      } else {
        soundEngine.playSfx('rouletteLose');
      }

      settledCbRef.current?.(res);
    },
    [renderFrame]
  );

  const startSpin = useCallback(async () => {
    if (!canSpin) return;
    setError(null);
    setLastResult(null);
    highlightPocketRef.current = null;
    setSpinning(true);
    setFrozenBalance(Math.max(0, balance - clampedBet));
    soundEngine.playSfx('uiClick');

    let res: RouletteSpinResult;
    try {
      res = await onSpin({
        bet: clampedBet,
        betType,
        betNumber: betType === 'number' ? betNumber : null,
      });
    } catch (err) {
      if (mountedRef.current) {
        setSpinning(false);
        setFrozenBalance(null);
        setError(err instanceof Error ? err.message : 'Spin failed');
      }
      return;
    }

    if (!mountedRef.current) {
      settledCbRef.current?.(res);
      return;
    }

    pendingResultRef.current = res;
    const targetIdx = ROULETTE_WHEEL_ORDER.indexOf(res.pocket);
    const safeIdx = targetIdx >= 0 ? targetIdx : 0;

    const startWheel = wheelAngleRef.current;
    const targetMod = ((-safeIdx * SEG) % TAU + TAU) % TAU;
    const currentMod = ((startWheel % TAU) + TAU) % TAU;
    let delta = targetMod - currentMod;
    if (delta < 0) delta += TAU;
    const endWheel = startWheel + 5 * TAU + delta;

    const startBall = ballAngleRef.current;
    const baseBallMod = ((-Math.PI / 2 - startBall) % TAU + TAU) % TAU;
    // Orbit counter-clockwise cleanly back under the 12 o'clock pointer
    const endBall = startBall - (7 * TAU - baseBallMod);

    const startTime = performance.now();
    lastTickIdxRef.current = null;

    const step = (now: number) => {
      if (!mountedRef.current) return;
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / SPIN_DURATION_MS);

      const wEase = easeOutCubic(t);
      const bEase = easeOutQuint(t);
      wheelAngleRef.current = startWheel + (endWheel - startWheel) * wEase;
      ballAngleRef.current = startBall + (endBall - startBall) * bEase;
      ballRadiusRef.current =
        t < 0.62 ? 0.422 : 0.422 - ((t - 0.62) / 0.38) * (0.422 - 0.31);

      const relPocketIdx = Math.floor((wheelAngleRef.current - ballAngleRef.current) / SEG);
      if (lastTickIdxRef.current !== relPocketIdx) {
        lastTickIdxRef.current = relPocketIdx;
        if (now - lastTickAtRef.current >= 42) {
          lastTickAtRef.current = now;
          soundEngine.playSfx('rouletteTick');
        }
      }

      renderFrame();

      if (t < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        rafRef.current = null;
        wheelAngleRef.current = endWheel;
        ballAngleRef.current = -Math.PI / 2;
        ballRadiusRef.current = 0.31;
        settleResult(res);
      }
    };

    rafRef.current = requestAnimationFrame(step);
  }, [balance, betNumber, betType, canSpin, clampedBet, onSpin, renderFrame, settleResult]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && canSpin) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        e.preventDefault();
        void startSpin();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canSpin, startSpin]);

  const selectOutsideBet = (nextType: RouletteBetType) => {
    if (spinning) return;
    soundEngine.playSfx('uiClick');
    setBetType(nextType);
    setBetNumber(null);
  };

  const selectNumberBet = (num: number) => {
    if (spinning) return;
    soundEngine.playSfx('uiClick');
    setBetType('number');
    setBetNumber(num);
  };

  const handleGrantDemo = async () => {
    if (!onGrantDemoKash || grantingDemo || spinning) return;
    setGrantingDemo(true);
    setError(null);
    try {
      await onGrantDemoKash(10);
      soundEngine.playSfx('emoteChime');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not grant demo Kash');
    } finally {
      setGrantingDemo(false);
    }
  };

  const adjustBet = (nextVal: number) => {
    const cappedMax = Math.max(ROULETTE_MIN_BET, Math.min(ROULETTE_MAX_BET, balance || ROULETTE_MIN_BET));
    setBet(Math.max(ROULETTE_MIN_BET, Math.min(cappedMax, Math.floor(nextVal))));
  };

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[3px]" />
        <Dialog.Content
          data-hud-modal="true"
          className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-[min(60rem,calc(100vw-1.5rem))] max-h-[92vh] hud-glass-strong rounded-2xl border border-amber-400/35 overflow-hidden flex flex-col focus:outline-none text-slate-100"
        >
          {/* Header */}
          <div className="px-5 py-3.5 bg-gradient-to-r from-emerald-950/75 via-emerald-900/50 to-amber-950/55 border-b border-amber-400/25 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-10 rounded-xl bg-amber-500/15 border border-amber-400/45 flex items-center justify-center shrink-0">
                <KrustyKashIcon className="w-9 h-6 drop-shadow-[0_2px_8px_rgba(250,204,21,0.45)]" />
              </div>
              <div className="min-w-0">
                <Dialog.Title className="font-pixel text-sm font-bold text-amber-300 tracking-wide truncate">
                  KRUSTY ROULETTE
                </Dialog.Title>
                <Dialog.Description className="text-[11px] text-emerald-100/75 truncate">
                  European single-zero wheel · Wager &amp; multiply your Krusty Kash
                </Dialog.Description>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/40 border border-emerald-400/35">
                <KrustyKashIcon className="w-6 h-4" />
                <span className="font-pixel text-xs font-bold text-emerald-200 tabular-nums">
                  {displayedBalance}
                </span>
              </div>
              <span
                className={`hidden sm:inline-flex font-pixel text-[10px] px-2.5 py-1.5 rounded-xl border tabular-nums ${
                  sessionNet > 0
                    ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                    : sessionNet < 0
                    ? 'bg-rose-500/20 border-rose-400/40 text-rose-200'
                    : 'bg-white/[0.06] border-white/15 text-slate-300'
                }`}
              >
                Session: {sessionNet >= 0 ? `+${sessionNet}` : sessionNet}
              </span>
              <Dialog.Close asChild>
                <button
                  type="button"
                  aria-label="Close Krusty Roulette"
                  className="hud-focus-ring w-9 h-9 rounded-lg bg-white/[0.06] hover:bg-white/[0.14] border border-white/15 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer transition"
                >
                  <IconClose className="w-4 h-4" />
                </button>
              </Dialog.Close>
            </div>
          </div>

          {/* Main Body */}
          <div className="p-4 sm:p-5 overflow-y-auto grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-5 items-start">
            {/* Left Column: Wheel + Landed Result + Recent History */}
            <div className="flex flex-col items-center gap-3">
              <div className="relative rounded-full p-2 bg-gradient-to-b from-amber-500/20 to-black/50 border border-amber-400/30 shadow-[0_12px_40px_rgba(0,0,0,0.45)]">
                <canvas
                  ref={canvasRef}
                  style={{ width: WHEEL_SIZE, height: WHEEL_SIZE }}
                  className="block rounded-full select-none"
                />
                {lastResult && !spinning && (
                  <div className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center">
                    <div
                      className={`px-3.5 py-1.5 rounded-full border shadow-lg backdrop-blur-md flex items-center gap-2 ${
                        lastResult.won
                          ? 'bg-emerald-950/90 border-amber-300/75 text-amber-200'
                          : 'bg-slate-950/90 border-rose-400/60 text-rose-200'
                      }`}
                    >
                      <span
                        className={`w-6 h-6 rounded-full border text-[11px] font-bold flex items-center justify-center tabular-nums ${pocketBgClass(
                          lastResult.color
                        )}`}
                      >
                        {lastResult.pocket}
                      </span>
                      <span className="font-pixel text-[10px] tracking-wide">
                        {lastResult.won
                          ? `WIN +${lastResult.net} (${lastResult.multiplier}×)`
                          : `LOSE -${lastResult.bet}`}
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Recent 12 Pockets */}
              <div className="w-full rounded-xl bg-black/30 border border-white/10 p-2.5">
                <div className="flex items-center justify-between text-[10px] text-slate-400 mb-1.5 px-0.5">
                  <span className="font-pixel tracking-wide text-[9px]">RECENT SPINS</span>
                  <span className="tabular-nums">{history.length}/12</span>
                </div>
                {history.length === 0 ? (
                  <div className="text-[11px] text-slate-500 text-center py-1">
                    No spins yet — pick a bet and spin!
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {history.map((h, i) => (
                      <span
                        key={`${h.pocket}-${i}`}
                        className={`w-7 h-7 rounded-full border text-[11px] font-bold tabular-nums flex items-center justify-center ${pocketBgClass(
                          h.color
                        )} ${i === 0 ? 'ring-2 ring-amber-300/80' : 'opacity-85'}`}
                      >
                        {h.pocket}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Right Column: Felt Betting Table + Wager Controls */}
            <div className="space-y-4">
              {error && (
                <div className="rounded-xl bg-rose-500/15 border border-rose-400/40 text-rose-200 text-xs px-3.5 py-2">
                  {error}
                </div>
              )}

              {balance <= 0 && !spinning && (
                <div className="rounded-xl bg-amber-500/15 border border-amber-400/40 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-amber-100">
                    No Krusty Kash — win 1v1 Duels to earn more!
                  </span>
                  {onGrantDemoKash && (
                    <button
                      type="button"
                      disabled={grantingDemo}
                      onClick={() => void handleGrantDemo()}
                      className="hud-focus-ring px-3 py-1 rounded-lg bg-emerald-500/25 hover:bg-emerald-500/35 border border-emerald-400/60 text-emerald-100 font-pixel text-[9px] cursor-pointer transition disabled:opacity-50"
                    >
                      {grantingDemo ? 'ADDING...' : '+10 DEMO KASH'}
                    </button>
                  )}
                </div>
              )}

              {/* Emerald Casino Felt Board */}
              <div className="rounded-xl bg-gradient-to-br from-emerald-950/90 via-emerald-900/75 to-emerald-950/90 border-2 border-amber-500/35 p-3 space-y-2.5 shadow-inner">
                {/* 0 + 3×12 Number Grid */}
                <div className="grid grid-cols-[44px_1fr] gap-1.5">
                  <button
                    type="button"
                    disabled={spinning}
                    onClick={() => selectOutsideBet('green')}
                    className={`rounded-lg border font-bold text-sm flex flex-col items-center justify-center cursor-pointer transition disabled:opacity-60 ${
                      betType === 'green' || (betType === 'number' && betNumber === 0)
                        ? 'bg-emerald-500 border-amber-300 ring-2 ring-amber-300/80 text-white'
                        : 'bg-emerald-700/90 hover:bg-emerald-600 border-emerald-300/50 text-emerald-50'
                    }`}
                  >
                    <span>0</span>
                    <span className="text-[9px] font-pixel text-amber-200 mt-0.5">36×</span>
                  </button>

                  <div className="grid grid-cols-12 gap-1">
                    {BOARD_ROWS.flatMap((row) =>
                      row.map((num) => {
                        const col = getRoulettePocketColor(num);
                        const selected = betType === 'number' && betNumber === num;
                        return (
                          <button
                            key={num}
                            type="button"
                            disabled={spinning}
                            onClick={() => selectNumberBet(num)}
                            className={`h-8 rounded border text-[11px] font-bold tabular-nums cursor-pointer transition disabled:opacity-60 ${
                              col === 'red'
                                ? 'bg-rose-600/85 hover:bg-rose-500 border-rose-300/40 text-white'
                                : 'bg-slate-900/90 hover:bg-slate-800 border-slate-500/50 text-slate-100'
                            } ${selected ? 'ring-2 ring-amber-300 border-amber-200 scale-[1.06] z-10' : ''}`}
                          >
                            {num}
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Dozens (3×) */}
                <div className="grid grid-cols-3 gap-1.5">
                  {DOZEN_BETS.map((b) => {
                    const active = betType === b.type;
                    return (
                      <button
                        key={b.type}
                        type="button"
                        disabled={spinning}
                        onClick={() => selectOutsideBet(b.type)}
                        className={`h-9 rounded-lg border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition disabled:opacity-60 ${
                          active
                            ? 'bg-amber-500/30 border-amber-300 ring-2 ring-amber-300/80 text-amber-100'
                            : 'bg-emerald-900/80 hover:bg-emerald-800 border-amber-400/35 text-emerald-50'
                        }`}
                      >
                        <span>{b.label}</span>
                        <span className="text-[9px] font-pixel text-amber-300">{b.mult}×</span>
                      </button>
                    );
                  })}
                </div>

                {/* Even-money Outside Bets (2×) */}
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                  {OUTSIDE_EVEN_BETS.map((b) => {
                    const active = betType === b.type;
                    return (
                      <button
                        key={b.type}
                        type="button"
                        disabled={spinning}
                        onClick={() => selectOutsideBet(b.type)}
                        className={`h-10 rounded-lg border text-[11px] font-bold flex flex-col items-center justify-center leading-tight cursor-pointer transition disabled:opacity-60 ${
                          b.tone
                        } ${active ? 'ring-2 ring-amber-300 border-amber-200' : ''}`}
                      >
                        <span>{b.label}</span>
                        <span className="text-[8px] font-pixel text-amber-200">{b.mult}×</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Wager Selector & Spin Action */}
              <div className="rounded-xl bg-white/[0.04] border border-white/12 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {QUICK_CHIPS.map((chip) => {
                      const active = clampedBet === chip;
                      return (
                        <button
                          key={chip}
                          type="button"
                          disabled={spinning || chip > balance}
                          onClick={() => adjustBet(chip)}
                          className={`h-8 px-2.5 rounded-full border text-xs font-bold tabular-nums cursor-pointer transition disabled:opacity-40 ${
                            active
                              ? 'bg-amber-400/25 border-amber-300 text-amber-100'
                              : 'bg-black/35 border-white/15 text-slate-200 hover:bg-white/[0.1]'
                          }`}
                        >
                          {chip}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      disabled={spinning || balance < 2}
                      onClick={() => adjustBet(Math.floor(balance / 2))}
                      className="h-8 px-2.5 rounded-full border border-white/15 bg-black/35 hover:bg-white/[0.1] text-[11px] font-bold text-slate-200 cursor-pointer transition disabled:opacity-40"
                    >
                      ½
                    </button>
                    <button
                      type="button"
                      disabled={spinning || balance < 1}
                      onClick={() => adjustBet(balance)}
                      className="h-8 px-2.5 rounded-full border border-amber-400/40 bg-amber-500/15 hover:bg-amber-500/25 text-[11px] font-bold text-amber-200 cursor-pointer transition disabled:opacity-40"
                    >
                      MAX
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <label htmlFor="roulette-bet" className="text-[11px] text-slate-400">
                      Wager
                    </label>
                    <input
                      id="roulette-bet"
                      type="number"
                      min={ROULETTE_MIN_BET}
                      max={Math.max(ROULETTE_MIN_BET, Math.min(ROULETTE_MAX_BET, balance || ROULETTE_MIN_BET))}
                      disabled={spinning}
                      value={bet}
                      onChange={(e) => {
                        const raw = parseInt(e.target.value, 10);
                        setBet(Number.isFinite(raw) ? raw : ROULETTE_MIN_BET);
                      }}
                      className="w-20 h-8 rounded-lg bg-black/40 border border-white/15 px-2.5 text-xs font-bold text-white text-right tabular-nums focus:outline-none focus:border-amber-400"
                    />
                  </div>
                </div>

                {/* Bet summary + Spin button */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-white/10">
                  <div className="text-xs text-slate-300 space-y-0.5">
                    <div>
                      Betting{' '}
                      <span className="font-bold text-amber-300 tabular-nums">{clampedBet}</span>{' '}
                      on <span className="font-bold text-white">{betLabel}</span>
                    </div>
                    <div className="text-[11px] text-emerald-300/90 tabular-nums">
                      Win pays {potentialPayout} ({potentialMult}× · net +{potentialPayout - clampedBet})
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {onGrantDemoKash && balance > 0 && (
                      <button
                        type="button"
                        disabled={grantingDemo || spinning}
                        onClick={() => void handleGrantDemo()}
                        className="h-11 px-3 rounded-xl border border-emerald-400/35 bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 font-pixel text-[9px] cursor-pointer transition disabled:opacity-45"
                      >
                        +10 Demo
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={!canSpin}
                      onClick={() => void startSpin()}
                      className="hud-focus-ring h-11 px-6 rounded-xl bg-gradient-to-b from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 border border-amber-200/80 text-slate-950 font-pixel text-xs font-bold tracking-wide shadow-[0_6px_22px_rgba(245,158,11,0.35)] cursor-pointer transition disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      {spinning ? 'SPINNING...' : 'SPIN WHEEL'}
                    </button>
                  </div>
                </div>
                <div className="text-[10px] text-slate-500 text-right">
                  Press <kbd className="px-1 py-0.5 rounded bg-white/10 text-slate-300">Space</kbd> to spin · European odds (2.7% house edge)
                </div>
              </div>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
