import React, { useCallback, useEffect, useRef, useState } from 'react';
import { soundEngine } from '../audio/soundEngine';

export type ArcadeMode = 'snake' | 'breath';

export interface ArcadeGameModalProps {
  initialMode?: ArcadeMode;
  onOpenPracticeArena: () => void;
  onClose: () => void;
}

const SNAKE_BEST_KEY = 'vo:snake-best:v1';
const GRID_COLS = 20;
const GRID_ROWS = 16;
const CELL = 24;
const CANVAS_W = GRID_COLS * CELL; // 480
const CANVAS_H = GRID_ROWS * CELL; // 384
const GOLDEN_EVERY_EATS = 5;
const GOLDEN_TTL_SEC = 10;

const BREATH_TOTAL_SEC = 60;
const BREATH_PHASE_SEC = 4;

interface Point {
  x: number;
  y: number;
}

interface PopParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
}

type Dir = 'up' | 'down' | 'left' | 'right';

const DIR_VEC: Record<Dir, Point> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

const OPPOSITE: Record<Dir, Dir> = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left',
};

const BREATH_PHASES = [
  { name: 'INHALE', cue: 'Breathe in slowly through your nose', color: '#38bdf8', ring: 'rgba(56, 189, 248, 0.35)' },
  { name: 'HOLD', cue: 'Hold gently, drop your shoulders', color: '#a78bfa', ring: 'rgba(167, 139, 250, 0.35)' },
  { name: 'EXHALE', cue: 'Exhale smoothly and release tension', color: '#818cf8', ring: 'rgba(129, 140, 248, 0.35)' },
  { name: 'REST', cue: 'Soften your jaw, let breath settle', color: '#22d3ee', ring: 'rgba(34, 211, 238, 0.3)' },
] as const;

const STRETCH_TIPS = [
  'Roll your shoulders back & down',
  'Unclench your jaw & relax your brow',
  'Look 20 ft away to rest your eyes',
  'Open your palms & flex wrists gently',
];

function playSfxSafe(
  name: 'uiClick' | 'emoteChime' | 'gymBell' | 'arcadeBlip' | 'arcadeOver'
): void {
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

function readSnakeBest(): number {
  try {
    const raw = localStorage.getItem(SNAKE_BEST_KEY);
    if (raw === null) return 0;
    const parsed = parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function writeSnakeBest(score: number): void {
  try {
    localStorage.setItem(SNAKE_BEST_KEY, String(score));
  } catch {
    // Ignore storage errors
  }
}

function randomEmptyCell(snake: Point[], avoid?: Point | null): Point {
  const occupied = new Set<string>(snake.map((s) => `${s.x},${s.y}`));
  if (avoid) occupied.add(`${avoid.x},${avoid.y}`);
  const free: Point[] = [];
  for (let y = 0; y < GRID_ROWS; y++) {
    for (let x = 0; x < GRID_COLS; x++) {
      if (!occupied.has(`${x},${y}`)) free.push({ x, y });
    }
  }
  if (free.length === 0) return { x: 0, y: 0 };
  return free[Math.floor(Math.random() * free.length)];
}

export const ArcadeGameModal: React.FC<ArcadeGameModalProps> = ({
  initialMode = 'snake',
  onOpenPracticeArena,
  onClose,
}) => {
  const [mode, setMode] = useState<ArcadeMode>(initialMode);
  const [muted, setMuted] = useState<boolean>(() => readMutedSafe());

  useEffect(() => {
    const syncMuted = () => setMuted(readMutedSafe());
    syncMuted();
    window.addEventListener('focus', syncMuted);
    window.addEventListener('storage', syncMuted);
    return () => {
      window.removeEventListener('focus', syncMuted);
      window.removeEventListener('storage', syncMuted);
    };
  }, []);

  // --- Snake State ---
  const snakeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [snakeStatus, setSnakeStatus] = useState<'ready' | 'playing' | 'paused' | 'over'>('ready');
  const [snakeScore, setSnakeScore] = useState(0);
  const [snakeBest, setSnakeBest] = useState<number>(() => readSnakeBest());
  const [snakeEats, setSnakeEats] = useState(0);
  const [snakeGoldenActive, setSnakeGoldenActive] = useState(false);

  const snakeStatusRef = useRef(snakeStatus);
  snakeStatusRef.current = snakeStatus;
  const snakeBestRef = useRef(snakeBest);
  snakeBestRef.current = snakeBest;
  const backdropPointerDownRef = useRef(false);

  const gameRef = useRef<{
    snake: Point[];
    dir: Dir;
    queue: Dir[];
    apple: Point;
    golden: Point | null;
    goldenTimer: number;
    score: number;
    eats: number;
    grow: number;
    acc: number;
    shake: number;
    flash: number;
    particles: PopParticle[];
  }>({
    snake: [
      { x: 10, y: 8 },
      { x: 9, y: 8 },
      { x: 8, y: 8 },
    ],
    dir: 'right',
    queue: [],
    apple: { x: 14, y: 8 },
    golden: null,
    goldenTimer: 0,
    score: 0,
    eats: 0,
    grow: 0,
    acc: 0,
    shake: 0,
    flash: 0,
    particles: [],
  });

  const resetSnakeState = useCallback((autoStart: boolean) => {
    const startSnake: Point[] = [
      { x: 10, y: 8 },
      { x: 9, y: 8 },
      { x: 8, y: 8 },
    ];
    gameRef.current = {
      snake: startSnake,
      dir: 'right',
      queue: [],
      apple: randomEmptyCell(startSnake),
      golden: null,
      goldenTimer: 0,
      score: 0,
      eats: 0,
      grow: 0,
      acc: 0,
      shake: 0,
      flash: 0,
      particles: [],
    };
    setSnakeScore(0);
    setSnakeEats(0);
    setSnakeGoldenActive(false);
    setSnakeStatus(autoStart ? 'playing' : 'ready');
    snakeStatusRef.current = autoStart ? 'playing' : 'ready';
  }, []);

  const queueDirection = useCallback((next: Dir) => {
    const st = snakeStatusRef.current;
    if (st === 'paused' || st === 'over') return;
    const g = gameRef.current;
    const lastPlanned = g.queue.length > 0 ? g.queue[g.queue.length - 1] : g.dir;
    if (next === lastPlanned || next === OPPOSITE[lastPlanned]) return;
    if (g.queue.length < 2) {
      g.queue.push(next);
    }
    if (st === 'ready') {
      setSnakeStatus('playing');
      snakeStatusRef.current = 'playing';
      playSfxSafe('uiClick');
    }
  }, []);

  // --- Breath Pacer State ---
  const [breathRunning, setBreathRunning] = useState(false);
  const [breathElapsed, setBreathElapsed] = useState(0); // seconds 0..60
  const [breathChime, setBreathChime] = useState(true);
  const breathElapsedRef = useRef(0);
  const breathRunningRef = useRef(breathRunning);
  breathRunningRef.current = breathRunning;
  const breathCycleRef = useRef(-1);
  const breathChimeRef = useRef(breathChime);
  breathChimeRef.current = breathChime;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  // Sync if initialMode changes while mounted
  useEffect(() => {
    setMode(initialMode);
    if (initialMode === 'snake' && breathRunningRef.current) {
      setBreathRunning(false);
    }
  }, [initialMode]);

  const handleToggleBreath = useCallback(() => {
    if (breathElapsedRef.current >= BREATH_TOTAL_SEC) {
      breathElapsedRef.current = 0;
      breathCycleRef.current = 0;
      setBreathElapsed(0);
      setBreathRunning(true);
      if (breathChimeRef.current) playSfxSafe('gymBell');
      return;
    }
    if (!breathRunningRef.current) {
      if (breathElapsedRef.current === 0 && breathCycleRef.current === -1) {
        breathCycleRef.current = 0;
        if (breathChimeRef.current) playSfxSafe('gymBell');
      } else {
        playSfxSafe('uiClick');
      }
      setBreathRunning(true);
    } else {
      playSfxSafe('uiClick');
      setBreathRunning(false);
    }
  }, []);

  // Global keyboard handler (Escape + Snake/Breath controls)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (e.defaultPrevented) return;
        e.preventDefault();
        e.stopPropagation();
        playSfxSafe('uiClick');
        onCloseRef.current();
        return;
      }

      if (e.code === 'Space' || e.key === ' ') {
        if (e.target instanceof HTMLButtonElement) return;
        e.preventDefault();
        if (e.repeat) return;
        if (mode === 'breath') {
          handleToggleBreath();
          return;
        }
        const st = snakeStatusRef.current;
        if (st === 'ready' || st === 'over') {
          playSfxSafe('uiClick');
          resetSnakeState(true);
        } else if (st === 'playing') {
          playSfxSafe('uiClick');
          setSnakeStatus('paused');
        } else if (st === 'paused') {
          playSfxSafe('uiClick');
          setSnakeStatus('playing');
        }
        return;
      }

      if (mode !== 'snake') return;

      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        e.preventDefault();
        queueDirection('up');
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        e.preventDefault();
        queueDirection('down');
      } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        queueDirection('left');
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        queueDirection('right');
      }
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [mode, queueDirection, resetSnakeState, handleToggleBreath]);

  // Pause snake / breath timer automatically when leaving their tab
  const handleSwitchMode = (nextMode: ArcadeMode) => {
    if (nextMode === mode) return;
    playSfxSafe('uiClick');
    if (mode === 'snake' && snakeStatusRef.current === 'playing') {
      setSnakeStatus('paused');
    }
    if (nextMode === 'snake' && breathRunningRef.current) {
      setBreathRunning(false);
    }
    setMode(nextMode);
  };

  // Snake canvas loop
  useEffect(() => {
    if (mode !== 'snake') return;
    const canvas = snakeCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const spawnPop = (cell: Point, color: string, count: number) => {
      const g = gameRef.current;
      const cx = cell.x * CELL + CELL / 2;
      const cy = cell.y * CELL + CELL / 2;
      for (let i = 0; i < count; i++) {
        const a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
        const spd = 45 + Math.random() * 120;
        g.particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          life: 0,
          maxLife: 0.35 + Math.random() * 0.25,
          color,
        });
      }
    };

    let last = performance.now();
    let raf = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      const g = gameRef.current;

      // Update FX
      g.shake = Math.max(0, g.shake - dt * 22);
      g.flash = Math.max(0, g.flash - dt * 3.5);
      for (let i = g.particles.length - 1; i >= 0; i--) {
        const p = g.particles[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          g.particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= Math.pow(0.12, dt);
        p.vy *= Math.pow(0.12, dt);
      }

      if (snakeStatusRef.current === 'playing') {
        // Golden apple countdown
        if (g.golden) {
          g.goldenTimer = Math.max(0, g.goldenTimer - dt);
          if (g.goldenTimer === 0) {
            g.golden = null;
            setSnakeGoldenActive(false);
          }
        }

        // Smooth speed ramp as score grows (155ms down to 68ms)
        const stepInterval = Math.max(0.068, 0.155 - g.eats * 0.0042);
        g.acc += dt;

        while (g.acc >= stepInterval && snakeStatusRef.current === 'playing') {
          g.acc -= stepInterval;

          if (g.queue.length > 0) {
            g.dir = g.queue.shift()!;
          }

          const head = g.snake[0];
          const v = DIR_VEC[g.dir];
          const nextHead: Point = { x: head.x + v.x, y: head.y + v.y };

          // Wall collision
          if (
            nextHead.x < 0 ||
            nextHead.x >= GRID_COLS ||
            nextHead.y < 0 ||
            nextHead.y >= GRID_ROWS
          ) {
            g.shake = 7;
            g.flash = 1;
            setSnakeStatus('over');
            snakeStatusRef.current = 'over';
            playSfxSafe('arcadeOver');
            break;
          }

          // Self collision (ignore tail tip if not growing this step)
          const checkLen = g.grow > 0 ? g.snake.length : g.snake.length - 1;
          let hitSelf = false;
          for (let i = 0; i < checkLen; i++) {
            if (g.snake[i].x === nextHead.x && g.snake[i].y === nextHead.y) {
              hitSelf = true;
              break;
            }
          }
          if (hitSelf) {
            g.shake = 7;
            g.flash = 1;
            setSnakeStatus('over');
            snakeStatusRef.current = 'over';
            playSfxSafe('arcadeOver');
            break;
          }

          g.snake.unshift(nextHead);

          // Check golden bonus apple
          if (g.golden && nextHead.x === g.golden.x && nextHead.y === g.golden.y) {
            g.score += 30;
            g.grow += 2;
            spawnPop(g.golden, '#facc15', 16);
            g.golden = null;
            g.goldenTimer = 0;
            setSnakeGoldenActive(false);
            setSnakeScore(g.score);
            if (g.score > snakeBestRef.current) {
              snakeBestRef.current = g.score;
              setSnakeBest(g.score);
              writeSnakeBest(g.score);
            }
            playSfxSafe('emoteChime');
          }

          // Check regular apple
          if (nextHead.x === g.apple.x && nextHead.y === g.apple.y) {
            g.eats += 1;
            g.score += 10;
            g.grow += 1;
            spawnPop(g.apple, '#fb7185', 10);
            setSnakeEats(g.eats);
            setSnakeScore(g.score);

            let newBest = false;
            if (g.score > snakeBestRef.current) {
              snakeBestRef.current = g.score;
              setSnakeBest(g.score);
              writeSnakeBest(g.score);
              newBest = true;
            }

            // Spawn glowing golden bonus apple every 5 eats
            if (g.eats % GOLDEN_EVERY_EATS === 0 && !g.golden) {
              g.golden = randomEmptyCell(g.snake, g.apple);
              g.goldenTimer = GOLDEN_TTL_SEC;
              setSnakeGoldenActive(true);
              playSfxSafe('emoteChime');
            } else if (newBest && g.score >= 30) {
              playSfxSafe('emoteChime');
            } else {
              playSfxSafe('arcadeBlip');
            }

            g.apple = randomEmptyCell(g.snake, g.golden);
          }

          if (g.grow > 0) {
            g.grow -= 1;
          } else {
            g.snake.pop();
          }
        }
      }

      // Render Snake Arena
      ctx.save();
      if (g.shake > 0.1) {
        ctx.translate(
          (Math.random() - 0.5) * g.shake,
          (Math.random() - 0.5) * g.shake
        );
      }

      // Subtle checkerboard grid background
      for (let y = 0; y < GRID_ROWS; y++) {
        for (let x = 0; x < GRID_COLS; x++) {
          ctx.fillStyle = (x + y) % 2 === 0 ? '#0d1320' : '#101828';
          ctx.fillRect(x * CELL, y * CELL, CELL, CELL);
        }
      }

      // Regular apple
      const ax = g.apple.x * CELL + CELL / 2;
      const ay = g.apple.y * CELL + CELL / 2;
      const pulse = 1 + Math.sin(now * 0.008) * 0.08;
      ctx.fillStyle = 'rgba(244, 63, 94, 0.25)';
      ctx.beginPath();
      ctx.arc(ax, ay, 10 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f43f5e';
      ctx.beginPath();
      ctx.arc(ax, ay, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fda4af';
      ctx.beginPath();
      ctx.arc(ax - 2, ay - 2, 2.2, 0, Math.PI * 2);
      ctx.fill();
      // Leaf
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(ax, ay - 10, 4, 3);

      // Glowing golden bonus apple
      if (g.golden) {
        const gx = g.golden.x * CELL + CELL / 2;
        const gy = g.golden.y * CELL + CELL / 2;
        const gPulse = 1 + Math.sin(now * 0.014) * 0.16;
        ctx.fillStyle = 'rgba(250, 204, 21, 0.32)';
        ctx.beginPath();
        ctx.arc(gx, gy, 13 * gPulse, 0, Math.PI * 2);
        ctx.fill();

        // Countdown ring
        const frac = g.goldenTimer / GOLDEN_TTL_SEC;
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(gx, gy, 11, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
        ctx.stroke();

        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(gx, gy, 7.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fef9c3';
        ctx.beginPath();
        ctx.arc(gx - 2.2, gy - 2.2, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Snake segments
      for (let i = g.snake.length - 1; i >= 0; i--) {
        const seg = g.snake[i];
        const px = seg.x * CELL;
        const py = seg.y * CELL;
        const isHead = i === 0;
        const t = i / Math.max(1, g.snake.length - 1);

        ctx.fillStyle = isHead
          ? '#6ee7b7'
          : `rgb(${Math.round(16 + (1 - t) * 20)}, ${Math.round(185 - t * 65)}, ${Math.round(129 - t * 35)})`;
        ctx.fillRect(px + 2, py + 2, CELL - 4, CELL - 4);

        if (isHead) {
          // Eyes oriented toward direction
          const ev = DIR_VEC[g.dir];
          ctx.fillStyle = '#064e3b';
          const exBase = px + CELL / 2 + ev.x * 4;
          const eyBase = py + CELL / 2 + ev.y * 4;
          if (ev.x !== 0) {
            ctx.fillRect(exBase - 1.5, eyBase - 5, 3, 3);
            ctx.fillRect(exBase - 1.5, eyBase + 2, 3, 3);
          } else {
            ctx.fillRect(exBase - 5, eyBase - 1.5, 3, 3);
            ctx.fillRect(exBase + 2, eyBase - 1.5, 3, 3);
          }
        } else {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
          ctx.fillRect(px + 4, py + 4, CELL - 12, 3);
        }
      }

      // Pop particles
      for (const p of g.particles) {
        ctx.globalAlpha = Math.max(0, 1 - p.life / p.maxLife);
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - 2, p.y - 2, 4, 4);
      }
      ctx.globalAlpha = 1;

      // Red damage flash on crash
      if (g.flash > 0.02) {
        ctx.fillStyle = `rgba(239, 68, 68, ${g.flash * 0.28})`;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
      }

      // Subtle CRT scanline sheen
      ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
      for (let sy = 0; sy < CANVAS_H; sy += 4) {
        ctx.fillRect(0, sy, CANVAS_W, 1);
      }

      ctx.restore();
      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [mode]);

  // Breath pacer timer (tracks elapsed time in ref to avoid side effects inside state updaters)
  useEffect(() => {
    if (!breathRunning) return;
    let last = performance.now();
    let raf = 0;
    let cancelled = false;

    const step = (now: number) => {
      if (cancelled) return;
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
      last = now;

      const next = Math.min(BREATH_TOTAL_SEC, breathElapsedRef.current + dt);
      breathElapsedRef.current = next;

      const cycleIdx = Math.floor(next / (BREATH_PHASE_SEC * 4));
      if (next < BREATH_TOTAL_SEC && cycleIdx !== breathCycleRef.current) {
        breathCycleRef.current = cycleIdx;
        if (breathChimeRef.current) {
          playSfxSafe('gymBell');
        }
      }

      setBreathElapsed(next);

      if (next >= BREATH_TOTAL_SEC) {
        setBreathRunning(false);
        if (breathChimeRef.current) {
          playSfxSafe('gymBell');
        }
        return;
      }

      raf = requestAnimationFrame(step);
    };

    raf = requestAnimationFrame(step);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [breathRunning]);

  const handleResetBreath = () => {
    playSfxSafe('uiClick');
    breathElapsedRef.current = 0;
    breathCycleRef.current = -1;
    setBreathRunning(false);
    setBreathElapsed(0);
  };

  const handleOpenArena = () => {
    onClose();
    onOpenPracticeArena();
  };

  // Compute breath ring visuals
  const breathDone = breathElapsed >= BREATH_TOTAL_SEC;
  const totalPhaseIdx = Math.floor(breathElapsed / BREATH_PHASE_SEC);
  const phaseIdx = breathDone ? 3 : totalPhaseIdx % 4;
  const phase = BREATH_PHASES[phaseIdx];
  const phaseProgress = breathDone ? 1 : (breathElapsed % BREATH_PHASE_SEC) / BREATH_PHASE_SEC;
  const phaseSecLeft = breathDone
    ? 0
    : Math.max(1, Math.ceil(BREATH_PHASE_SEC - (breathElapsed % BREATH_PHASE_SEC)));
  const cycleNumber = Math.min(4, Math.floor(breathElapsed / (BREATH_PHASE_SEC * 4)) + 1);
  const remainingSec = Math.max(0, Math.ceil(BREATH_TOTAL_SEC - breathElapsed));
  const stretchTip = STRETCH_TIPS[(cycleNumber - 1) % STRETCH_TIPS.length];

  // Smooth eased scale for inhale / hold / exhale / rest
  const smoothStep = (t: number) => t * t * (3 - 2 * t);
  let ringScale = 0.62;
  if (phaseIdx === 0) ringScale = 0.62 + smoothStep(phaseProgress) * 0.42; // inhale expand
  else if (phaseIdx === 1) ringScale = 1.04; // hold full
  else if (phaseIdx === 2) ringScale = 1.04 - smoothStep(phaseProgress) * 0.42; // exhale contract
  else ringScale = 0.62; // rest

  const overallPct = Math.round((breathElapsed / BREATH_TOTAL_SEC) * 100);
  const nextGoldenIn = GOLDEN_EVERY_EATS - (snakeEats % GOLDEN_EVERY_EATS);

  const handleToggleMute = () => {
    const next = !muted;
    try {
      soundEngine.setMuted(next);
    } catch {
      // Ignore audio errors
    }
    setMuted(next);
    if (!next) playSfxSafe('uiClick');
  };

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
      aria-label="Arcade & Rooftop Wellness"
    >
      <div className="w-full max-w-xl bg-[#0b1220]/95 backdrop-blur-md border border-white/15 rounded-xl shadow-2xl max-h-[calc(100vh-2rem)] overflow-y-auto">
        {/* Header with tabs & Combat Arena action */}
        <div className="px-4 py-3 bg-white/[0.04] border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-pressed={mode === 'snake'}
              onClick={() => handleSwitchMode('snake')}
              className={`px-3 py-1.5 rounded text-[11px] font-pixel font-bold border transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                mode === 'snake'
                  ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-200'
                  : 'bg-[#070b13]/70 border-white/10 text-slate-400 hover:text-slate-200'
              }`}
            >
              PIXEL SNAKE
            </button>
            <button
              type="button"
              aria-pressed={mode === 'breath'}
              onClick={() => handleSwitchMode('breath')}
              className={`px-3 py-1.5 rounded text-[11px] font-pixel font-bold border transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                mode === 'breath'
                  ? 'bg-violet-500/20 border-violet-400/70 text-violet-200'
                  : 'bg-[#070b13]/70 border-white/10 text-slate-400 hover:text-slate-200'
              }`}
            >
              BREATH PACER
            </button>
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={handleOpenArena}
              className="px-3 py-1.5 rounded text-[11px] font-pixel font-bold border bg-rose-500/20 hover:bg-rose-500/30 border-rose-400/60 text-rose-200 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
            >
              COMBAT ARENA
            </button>
            <span className="h-4 w-px bg-white/15" aria-hidden="true" />
            <button
              type="button"
              onClick={handleToggleMute}
              title={muted ? 'Sound muted — click to unmute' : 'Sound on — click to mute'}
              aria-label={muted ? 'Unmute sound' : 'Mute sound'}
              aria-pressed={muted}
              className={`px-2 py-1 rounded border text-[10px] font-pixel cursor-pointer transition shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                muted
                  ? 'bg-white/[0.06] border-white/15 text-slate-400 hover:text-slate-200'
                  : 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200 hover:bg-emerald-500/25'
              }`}
            >
              {muted ? 'MUTED' : 'SFX'}
            </button>
            <button
              type="button"
              aria-label="Close Arcade & Rooftop Wellness"
              onClick={() => {
                playSfxSafe('uiClick');
                onClose();
              }}
              className="text-xs font-pixel text-slate-400 hover:text-white cursor-pointer shrink-0 rounded px-1.5 py-0.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
            >
              CLOSE
            </button>
          </div>
        </div>

        {mode === 'snake' ? (
          <div className="p-4 space-y-3">
            {/* HUD */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-pixel bg-[#0f131d] border border-slate-800 px-3 py-2 rounded">
              <div className="flex items-center gap-3">
                <span className="text-emerald-300">SCORE: {snakeScore}</span>
                {snakeGoldenActive ? (
                  <span className="px-1.5 py-0.5 rounded bg-yellow-500/20 border border-yellow-400/70 text-yellow-200 text-[10px] animate-pulse">
                    GOLDEN +30!
                  </span>
                ) : (
                  <span className="text-[10px] text-slate-400">
                    GOLD IN {nextGoldenIn}
                  </span>
                )}
              </div>
              <span className="text-amber-300">BEST: {snakeBest}</span>
            </div>

            {/* Canvas with clean status overlay */}
            <div className="relative rounded overflow-hidden border-2 border-slate-700/90 bg-[#0d1320]">
              <canvas
                ref={snakeCanvasRef}
                width={CANVAS_W}
                height={CANVAS_H}
                className="w-full block touch-none select-none"
                style={{ imageRendering: 'pixelated' }}
              />

              {snakeStatus !== 'playing' && (
                <div className="absolute inset-0 bg-slate-950/65 flex flex-col items-center justify-center gap-3 p-4 text-center">
                  {snakeStatus === 'ready' && (
                    <>
                      <div className="font-pixel text-lg font-bold text-emerald-300 tracking-wider">
                        PIXEL SNAKE
                      </div>
                      <p className="text-xs text-slate-300 max-w-xs">
                        Use <span className="text-white">WASD</span> /{' '}
                        <span className="text-white">Arrow keys</span> or the D-pad below. Golden
                        bonus apples (+30) spawn every 5 eats!
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          playSfxSafe('uiClick');
                          resetSnakeState(true);
                        }}
                        className="px-5 py-2 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-pixel font-bold text-xs cursor-pointer"
                      >
                        START
                      </button>
                    </>
                  )}
                  {snakeStatus === 'paused' && (
                    <>
                      <div className="font-pixel text-base font-bold text-cyan-300">PAUSED</div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            playSfxSafe('uiClick');
                            setSnakeStatus('playing');
                          }}
                          className="px-4 py-2 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-pixel font-bold text-xs cursor-pointer"
                        >
                          RESUME
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            playSfxSafe('uiClick');
                            resetSnakeState(true);
                          }}
                          className="px-4 py-2 rounded bg-slate-700 hover:bg-slate-600 text-white font-pixel font-bold text-xs cursor-pointer"
                        >
                          RESTART
                        </button>
                      </div>
                    </>
                  )}
                  {snakeStatus === 'over' && (
                    <>
                      <div className="font-pixel text-base font-bold text-rose-400">GAME OVER</div>
                      <div className="text-xs font-pixel text-slate-200">
                        SCORE: <span className="text-emerald-300">{snakeScore}</span> · BEST:{' '}
                        <span className="text-amber-300">{snakeBest}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          playSfxSafe('uiClick');
                          resetSnakeState(true);
                        }}
                        className="px-5 py-2 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-pixel font-bold text-xs cursor-pointer"
                      >
                        RETRY
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Action bar & mobile D-pad */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center gap-1.5">
                  {snakeStatus === 'playing' ? (
                    <button
                      type="button"
                      onClick={() => {
                        playSfxSafe('uiClick');
                        setSnakeStatus('paused');
                      }}
                      className="px-3 py-1.5 rounded bg-slate-700 hover:bg-slate-600 text-white font-pixel text-[11px] cursor-pointer"
                    >
                      PAUSE
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        playSfxSafe('uiClick');
                        if (snakeStatus === 'paused') setSnakeStatus('playing');
                        else resetSnakeState(true);
                      }}
                      className="px-3 py-1.5 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-pixel font-bold text-[11px] cursor-pointer"
                    >
                      {snakeStatus === 'paused' ? 'RESUME' : snakeStatus === 'over' ? 'RETRY' : 'START'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      playSfxSafe('uiClick');
                      resetSnakeState(false);
                    }}
                    className="px-2.5 py-1.5 rounded bg-[#0f131d] border border-slate-700 hover:border-slate-500 text-slate-300 font-pixel text-[10px] cursor-pointer"
                  >
                    RESET
                  </button>
                </div>
                <div className="text-[10px] text-slate-400">
                  SPACE pause · WASD / Arrows move · ESC close
                </div>
              </div>

              {/* Compact on-screen D-pad */}
              <div className="grid grid-cols-3 gap-1 w-36 shrink-0" aria-label="Directional Pad">
                <div />
                <button
                  type="button"
                  onClick={() => queueDirection('up')}
                  aria-label="Up"
                  className="h-10 rounded bg-[#1b2233] border border-slate-700 hover:border-emerald-400/70 active:bg-emerald-500/30 text-slate-200 text-xs cursor-pointer"
                >
                  ▲
                </button>
                <div />
                <button
                  type="button"
                  onClick={() => queueDirection('left')}
                  aria-label="Left"
                  className="h-10 rounded bg-[#1b2233] border border-slate-700 hover:border-emerald-400/70 active:bg-emerald-500/30 text-slate-200 text-xs cursor-pointer"
                >
                  ◀
                </button>
                <button
                  type="button"
                  onClick={() => queueDirection('down')}
                  aria-label="Down"
                  className="h-10 rounded bg-[#1b2233] border border-slate-700 hover:border-emerald-400/70 active:bg-emerald-500/30 text-slate-200 text-xs cursor-pointer"
                >
                  ▼
                </button>
                <button
                  type="button"
                  onClick={() => queueDirection('right')}
                  aria-label="Right"
                  className="h-10 rounded bg-[#1b2233] border border-slate-700 hover:border-emerald-400/70 active:bg-emerald-500/30 text-slate-200 text-xs cursor-pointer"
                >
                  ▶
                </button>
              </div>
            </div>
          </div>
        ) : (
          /* Serene 60-Second Rooftop Stretch & Breath Pacer */
          <div className="p-5 space-y-4">
            <div className="text-center">
              <h2 className="font-pixel text-sm font-bold text-cyan-200">
                ROOFTOP STRETCH & BREATH PACER
              </h2>
              <p className="text-[11px] text-slate-400 mt-0.5">
                4s Inhale → 4s Hold → 4s Exhale → 4s Rest · 60-second reset · SPACE start/pause
              </p>
            </div>

            {/* Radial expanding/contracting cyan/lavender ring */}
            <div className="relative h-60 flex items-center justify-center rounded-lg bg-gradient-to-b from-[#0d1426] via-[#131932] to-[#0f172a] border border-violet-500/25 overflow-hidden">
              {/* Outer guide ring */}
              <div className="absolute w-48 h-48 rounded-full border border-slate-700/60" />
              {/* Ambient radial glow */}
              <div
                className="absolute w-44 h-44 rounded-full"
                style={{
                  transform: `scale(${ringScale * 1.18})`,
                  background: `radial-gradient(circle, ${phase.ring} 0%, rgba(15,23,42,0) 70%)`,
                }}
              />
              {/* Main breathing ring */}
              <div
                className="absolute w-40 h-40 rounded-full border-4 transition-colors duration-500 flex items-center justify-center"
                style={{
                  transform: `scale(${ringScale})`,
                  borderColor: breathDone ? '#34d399' : phase.color,
                  boxShadow: `0 0 28px ${breathDone ? 'rgba(52, 211, 153, 0.35)' : phase.ring}`,
                }}
              />
              {/* Central readout */}
              <div className="relative z-10 text-center select-none px-4">
                {breathDone ? (
                  <>
                    <div className="font-pixel text-base font-bold text-emerald-300">
                      COMPLETE!
                    </div>
                    <div className="text-[11px] text-slate-300 mt-1">
                      60s reset done — feel lighter!
                    </div>
                  </>
                ) : (
                  <>
                    <div
                      className="font-pixel text-sm font-bold tracking-widest"
                      style={{ color: phase.color }}
                    >
                      {breathElapsed === 0 && !breathRunning ? 'READY' : phase.name}
                    </div>
                    <div className="font-pixel text-3xl font-bold text-white mt-1">
                      {breathElapsed === 0 && !breathRunning ? '4' : phaseSecLeft}
                    </div>
                    <div className="text-[10px] text-slate-300 mt-1">
                      CYCLE {cycleNumber} · {Math.floor(remainingSec / 60)}:{String(remainingSec % 60).padStart(2, '0')}
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Coaching cue + stretch tip */}
            <div className="bg-[#0f131d] border border-slate-800 rounded p-3 text-center space-y-1">
              <div className="text-xs text-slate-200">
                {breathDone
                  ? 'Take a slow sip of water before heading back to your desk.'
                  : breathElapsed === 0 && !breathRunning
                    ? 'Press Start when you are settled on the rooftop mat.'
                    : phase.cue}
              </div>
              <div className="text-[11px] font-pixel text-violet-300/90">
                STRETCH TIP: {stretchTip}
              </div>
              <div className="pt-2">
                <div className="w-full h-1.5 bg-slate-800 rounded overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-cyan-400 via-violet-400 to-emerald-400 transition-[width] duration-150"
                    style={{ width: `${overallPct}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Controls */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleBreath}
                  className="px-4 py-2 rounded bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-pixel font-bold text-xs cursor-pointer"
                >
                  {breathDone ? 'AGAIN' : breathRunning ? 'PAUSE' : breathElapsed > 0 ? 'RESUME' : 'START'}
                </button>
                <button
                  type="button"
                  onClick={handleResetBreath}
                  className="px-3 py-2 rounded bg-[#0f131d] border border-slate-700 hover:border-slate-500 text-slate-300 font-pixel text-xs cursor-pointer"
                >
                  RESET
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (muted) {
                    try {
                      soundEngine.setMuted(false);
                    } catch {
                      // Ignore audio errors
                    }
                    setMuted(false);
                    setBreathChime(true);
                    playSfxSafe('gymBell');
                    return;
                  }
                  const next = !breathChime;
                  setBreathChime(next);
                  if (next) playSfxSafe('gymBell');
                }}
                title={muted ? 'Global sound is muted — click to unmute chime' : undefined}
                aria-pressed={!muted && breathChime}
                className={`px-3 py-2 rounded border font-pixel text-[11px] cursor-pointer transition ${
                  muted
                    ? 'bg-slate-800/80 border-slate-600 text-slate-400 hover:text-slate-200'
                    : breathChime
                      ? 'bg-violet-500/20 border-violet-400/60 text-violet-200'
                      : 'bg-[#0f131d] border-slate-700 text-slate-400'
                }`}
              >
                {muted ? 'CHIME: MUTED' : `CHIME: ${breathChime ? 'ON' : 'OFF'}`}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
