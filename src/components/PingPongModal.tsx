import React, { useEffect, useRef, useState } from 'react';
import { ambientEngine } from '../audio/ambientEngine';
import { soundEngine } from '../audio/soundEngine';

interface PingPongModalProps {
  onClose: () => void;
  muted?: boolean;
  onToggleMute?: () => void;
}

type Difficulty = 'easy' | 'normal' | 'pro';

interface TierConfig {
  id: Difficulty;
  label: string;
  aiSpeed: number;
  aiReactionLag: number;
  initialBallSpeed: number;
  maxBallSpeed: number;
  speedRamp: number;
  paddleH: number;
  playerKeySpeed: number;
  storageKey: string;
  legacyKey?: string;
  accent: string;
}

const TIERS: Record<Difficulty, TierConfig> = {
  easy: {
    id: 'easy',
    label: 'Easy',
    aiSpeed: 168,
    aiReactionLag: 12,
    initialBallSpeed: 195,
    maxBallSpeed: 350,
    speedRamp: 1.032,
    paddleH: 66,
    playerKeySpeed: 330,
    storageKey: 'vo:pingpong-best:easy:v1',
    accent: 'text-sky-300 border-sky-400/60 bg-sky-500/15',
  },
  normal: {
    id: 'normal',
    label: 'Normal',
    aiSpeed: 228,
    aiReactionLag: 7,
    initialBallSpeed: 235,
    maxBallSpeed: 445,
    speedRamp: 1.048,
    paddleH: 56,
    playerKeySpeed: 360,
    storageKey: 'vo:pingpong-best:normal:v1',
    legacyKey: 'vo:pingpong-best:v1',
    accent: 'text-emerald-300 border-emerald-400/60 bg-emerald-500/15',
  },
  pro: {
    id: 'pro',
    label: 'Pro',
    aiSpeed: 312,
    aiReactionLag: 3,
    initialBallSpeed: 282,
    maxBallSpeed: 540,
    speedRamp: 1.062,
    paddleH: 48,
    playerKeySpeed: 390,
    storageKey: 'vo:pingpong-best:pro:v1',
    accent: 'text-rose-300 border-rose-400/60 bg-rose-500/15',
  },
};

type GameMode = Difficulty | '2p';

const TWO_P_CONFIG = {
  id: '2p' as const,
  label: '2P',
  initialBallSpeed: 235,
  maxBallSpeed: 460,
  speedRamp: 1.045,
  paddleH: 56,
  playerKeySpeed: 360,
  accent: 'text-amber-300 border-amber-400/60 bg-amber-500/15',
};

const MODE_ORDER: GameMode[] = ['easy', 'normal', 'pro', '2p'];
const SERVE_DURATION = 0.6;
const TRAIL_LENGTH = 6;

interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
}

function playSfxSafe(name: 'uiClick' | 'emoteChime' | 'pingPongHit'): void {
  try {
    if (soundEngine && typeof soundEngine.playSfx === 'function') {
      soundEngine.playSfx(name);
    }
  } catch {
    // Ignore audio errors if sound engine is unavailable or suspended
  }
}

function parseNonNegInt(raw: string | null): number {
  if (raw === null) return 0;
  const parsed = parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function readMutedSafe(): boolean {
  try {
    return typeof soundEngine?.isMuted === 'function' ? soundEngine.isMuted() : false;
  } catch {
    return false;
  }
}

function readTierBest(tier: Difficulty): number {
  const cfg = TIERS[tier];
  try {
    const raw = localStorage.getItem(cfg.storageKey);
    if (raw !== null) return parseNonNegInt(raw);
    if (cfg.legacyKey) {
      const legacy = localStorage.getItem(cfg.legacyKey);
      if (legacy !== null) return parseNonNegInt(legacy);
    }
  } catch {
    // Ignore storage access errors
  }
  return 0;
}

function writeTierBest(tier: Difficulty, score: number): void {
  const cfg = TIERS[tier];
  try {
    localStorage.setItem(cfg.storageKey, String(score));
  } catch {
    // Ignore storage access errors
  }
}

function getComboBadge(rally: number): { label: string; className: string } | null {
  if (rally >= 20) {
    return {
      label: `${rally}x LEGEND!`,
      className: 'bg-fuchsia-500/25 border-fuchsia-400/80 text-fuchsia-200 animate-pulse',
    };
  }
  if (rally >= 15) {
    return {
      label: `${rally}x INSANE!`,
      className: 'bg-rose-500/25 border-rose-400/80 text-rose-200 animate-pulse',
    };
  }
  if (rally >= 10) {
    return {
      label: `${rally}x FIRE!`,
      className: 'bg-orange-500/25 border-orange-400/80 text-orange-200',
    };
  }
  if (rally >= 5) {
    return {
      label: `${rally}x HOT!`,
      className: 'bg-amber-500/25 border-amber-400/80 text-amber-200',
    };
  }
  return null;
}

export const PingPongModal: React.FC<PingPongModalProps> = ({
  onClose,
  muted: mutedProp,
  onToggleMute,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const backdropPointerDownRef = useRef(false);
  const [mode, setMode] = useState<GameMode>('normal');
  const is2P = mode === '2p';
  const [rally, setRally] = useState(0);
  const [bestByTier, setBestByTier] = useState<Record<Difficulty, number>>(() => ({
    easy: readTierBest('easy'),
    normal: readTierBest('normal'),
    pro: readTierBest('pro'),
  }));
  const [playerWins, setPlayerWins] = useState(0);
  const [p1Score, setP1Score] = useState(0);
  const [p2Score, setP2Score] = useState(0);
  const [lastFlash, setLastFlash] = useState<'none' | 'point' | 'miss' | 'best'>('none');
  const [paused, setPaused] = useState(false);
  const [restartNonce, setRestartNonce] = useState(0);
  const [localMuted, setLocalMuted] = useState<boolean>(() => readMutedSafe());
  const muted = mutedProp ?? localMuted;

  const bestRef = useRef(bestByTier);
  bestRef.current = bestByTier;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const flashTimerRef = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (mutedProp !== undefined) return;
    const syncMuted = () => setLocalMuted(readMutedSafe());
    syncMuted();
    window.addEventListener('focus', syncMuted);
    window.addEventListener('storage', syncMuted);
    return () => {
      window.removeEventListener('focus', syncMuted);
      window.removeEventListener('storage', syncMuted);
    };
  }, [mutedProp]);

  const triggerFlash = (kind: 'point' | 'miss' | 'best') => {
    setLastFlash(kind);
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
    }
    flashTimerRef.current = window.setTimeout(() => {
      setLastFlash('none');
      flashTimerRef.current = null;
    }, 900);
  };

  useEffect(() => {
    return () => {
      if (flashTimerRef.current !== null) {
        window.clearTimeout(flashTimerRef.current);
      }
    };
  }, []);

  // Escape key closes modal
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (e.defaultPrevented) return;
        e.preventDefault();
        e.stopPropagation();
        playSfxSafe('uiClick');
        onCloseRef.current();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const isTwoP = mode === '2p';
    const cfg = isTwoP ? TWO_P_CONFIG : TIERS[mode];
    const W = canvas.width;
    const H = canvas.height;
    const paddleW = 10;
    const paddleH = cfg.paddleH;
    const ballR = 6;
    const playerX = 24;
    const aiX = W - 24 - paddleW;

    let playerY = H / 2 - paddleH / 2;
    let prevPlayerY = playerY;
    let playerVy = 0;

    let aiY = H / 2 - paddleH / 2;
    let prevAiY = aiY;
    let aiVy = 0;

    let ballX = W / 2;
    let ballY = H / 2;
    let prevBallX = ballX;
    let prevBallY = ballY;
    let vx = cfg.initialBallSpeed;
    let vy = 90;
    let spin = 0; // Curve acceleration in px/s^2
    let currentRally = 0;
    let serveTimer = SERVE_DURATION;
    let serveDir = 1;
    let hitStop = 0;
    let statusBanner: string | null = null;
    let statusColor = '#fde68a';
    let statusTimer = 0;

    const trail: { x: number; y: number }[] = [];
    const sparks: Spark[] = [];
    const keys = { p1Up: false, p1Down: false, p2Up: false, p2Down: false };
    let p1PointerId: number | null = null;
    let p2PointerId: number | null = null;
    let targetP1Y = playerY + paddleH / 2;
    let targetP2Y = aiY + paddleH / 2;

    const spawnSparks = (
      x: number,
      y: number,
      count: number,
      baseAngle: number,
      spread: number,
      color: string,
      speedMin = 70,
      speedMax = 210
    ) => {
      for (let i = 0; i < count; i++) {
        if (sparks.length > 64) sparks.shift();
        const a = baseAngle + (Math.random() - 0.5) * spread;
        const spd = speedMin + Math.random() * (speedMax - speedMin);
        sparks.push({
          x,
          y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          life: 0,
          maxLife: 0.22 + Math.random() * 0.22,
          color,
          size: 2 + Math.random() * 2.5,
        });
      }
    };

    const startServe = (dir: number, banner?: string, color?: string) => {
      ballX = W / 2;
      ballY = H / 2;
      prevBallX = ballX;
      prevBallY = ballY;
      serveDir = dir;
      vx = dir * cfg.initialBallSpeed;
      vy = (Math.random() > 0.5 ? 1 : -1) * (65 + Math.random() * 90);
      spin = 0;
      serveTimer = SERVE_DURATION;
      trail.length = 0;
      if (banner) {
        statusBanner = banner;
        statusColor = color || '#fde68a';
        statusTimer = 0.75;
      }
    };

    setRally(0);
    setP1Score(0);
    setP2Score(0);
    startServe(Math.random() > 0.5 ? 1 : -1);

    const assignPointer = (e: PointerEvent, forceAssign: boolean) => {
      const rect = canvas.getBoundingClientRect();
      if (rect.height <= 0 || rect.width <= 0) return;
      const nextY = ((e.clientY - rect.top) / rect.height) * H;
      if (isTwoP) {
        if (e.pointerId === p1PointerId) {
          targetP1Y = nextY;
          return;
        }
        if (e.pointerId === p2PointerId) {
          targetP2Y = nextY;
          return;
        }
        if (!forceAssign) return;
        const isLeftHalf = e.clientX - rect.left < rect.width / 2;
        if (isLeftHalf) {
          p1PointerId = e.pointerId;
          targetP1Y = nextY;
        } else {
          p2PointerId = e.pointerId;
          targetP2Y = nextY;
        }
      } else {
        p1PointerId = e.pointerId;
        targetP1Y = nextY;
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if pointer capture unsupported
      }
      assignPointer(e, true);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (e.buttons > 0 || e.pointerType === 'touch') {
        assignPointer(e, false);
      }
    };

    const onPointerEnd = (e: PointerEvent) => {
      try {
        if (canvas.hasPointerCapture(e.pointerId)) {
          canvas.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore if pointer capture unsupported
      }
      if (e.pointerId === p1PointerId) p1PointerId = null;
      if (e.pointerId === p2PointerId) p2PointerId = null;
    };

    const onPointerLeave = (e: PointerEvent) => {
      if (e.pointerId === p1PointerId) p1PointerId = null;
      if (e.pointerId === p2PointerId) p2PointerId = null;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTwoP) {
        if (e.key === 'w' || e.key === 'W') {
          e.preventDefault();
          keys.p1Up = true;
          p1PointerId = null;
        } else if (e.key === 's' || e.key === 'S') {
          e.preventDefault();
          keys.p1Down = true;
          p1PointerId = null;
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          keys.p2Up = true;
          p2PointerId = null;
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          keys.p2Down = true;
          p2PointerId = null;
        }
      } else {
        if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
          e.preventDefault();
          keys.p1Up = true;
          p1PointerId = null;
        } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
          e.preventDefault();
          keys.p1Down = true;
          p1PointerId = null;
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (isTwoP) {
        if (e.key === 'w' || e.key === 'W') {
          keys.p1Up = false;
        } else if (e.key === 's' || e.key === 'S') {
          keys.p1Down = false;
        } else if (e.key === 'ArrowUp') {
          keys.p2Up = false;
        } else if (e.key === 'ArrowDown') {
          keys.p2Down = false;
        }
      } else {
        if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
          keys.p1Up = false;
        } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
          keys.p1Down = false;
        }
      }
    };

    const onWindowBlur = () => {
      keys.p1Up = false;
      keys.p1Down = false;
      keys.p2Up = false;
      keys.p2Down = false;
      p1PointerId = null;
      p2PointerId = null;
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerEnd);
    canvas.addEventListener('pointercancel', onPointerEnd);
    canvas.addEventListener('pointerleave', onPointerLeave);
    window.addEventListener('pointerup', onPointerEnd);
    window.addEventListener('pointercancel', onPointerEnd);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onWindowBlur);

    let last = performance.now();
    let raf = 0;

    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;

      if (!pausedRef.current) {
        // Left paddle (P1) movement (keyboard or mouse/touch drag)
        prevPlayerY = playerY;
        if (keys.p1Up && !keys.p1Down) {
          playerY -= cfg.playerKeySpeed * dt;
        } else if (keys.p1Down && !keys.p1Up) {
          playerY += cfg.playerKeySpeed * dt;
        } else if (p1PointerId !== null) {
          playerY = targetP1Y - paddleH / 2;
        }
        playerY = Math.max(8, Math.min(H - paddleH - 8, playerY));
        playerVy = (playerY - prevPlayerY) / dt;

        // Right paddle (P2) manual movement in 2P mode
        if (isTwoP) {
          prevAiY = aiY;
          if (keys.p2Up && !keys.p2Down) {
            aiY -= cfg.playerKeySpeed * dt;
          } else if (keys.p2Down && !keys.p2Up) {
            aiY += cfg.playerKeySpeed * dt;
          } else if (p2PointerId !== null) {
            aiY = targetP2Y - paddleH / 2;
          }
          aiY = Math.max(8, Math.min(H - paddleH - 8, aiY));
          aiVy = (aiY - prevAiY) / dt;
        }

      // Update sparks & banner even during serve pause / hitStop
      for (let i = sparks.length - 1; i >= 0; i--) {
        const s = sparks[i];
        s.life += dt;
        if (s.life >= s.maxLife) {
          sparks.splice(i, 1);
          continue;
        }
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.vx *= Math.pow(0.18, dt);
        s.vy *= Math.pow(0.18, dt);
      }

      if (statusTimer > 0) {
        statusTimer = Math.max(0, statusTimer - dt);
        if (statusTimer === 0) statusBanner = null;
      }

      if (hitStop > 0) {
        hitStop = Math.max(0, hitStop - dt);
      } else if (serveTimer > 0) {
        serveTimer = Math.max(0, serveTimer - dt);
        // Gently center AI during serve (skip in 2P so P2 retains control)
        if (!isTwoP) {
          const centerTarget = H / 2 - paddleH / 2;
          aiY += (centerTarget - aiY) * Math.min(1, dt * 6);
        }
      } else {
        // Apply spin curve & advance ball
        prevBallX = ballX;
        prevBallY = ballY;
        vy += spin * dt;
        spin *= Math.pow(0.32, dt);
        vy = Math.max(-440, Math.min(440, vy));

        ballX += vx * dt;
        ballY += vy * dt;

        // Record motion trail (6 points max)
        trail.push({ x: ballX, y: ballY });
        while (trail.length > TRAIL_LENGTH) {
          trail.shift();
        }

        // Top / bottom wall bounce with sparks
        if (ballY <= 8 + ballR) {
          ballY = 8 + ballR;
          vy = Math.abs(vy);
          spin = -spin * 0.35;
          spawnSparks(ballX, 8, 7, Math.PI / 2, 1.8, '#e2e8f0', 45, 130);
          playSfxSafe('uiClick');
        } else if (ballY >= H - 8 - ballR) {
          ballY = H - 8 - ballR;
          vy = -Math.abs(vy);
          spin = -spin * 0.35;
          spawnSparks(ballX, H - 8, 7, -Math.PI / 2, 1.8, '#e2e8f0', 45, 130);
          playSfxSafe('uiClick');
        }

        // AI paddle tracks ball cleanly with tier-tuned speed & reaction lag
        if (mode !== '2p') {
          const aiCfg = TIERS[mode];
          prevAiY = aiY;
          const aiCenter = aiY + paddleH / 2;
          const trackY = vx > 0 ? ballY : H / 2 + (ballY - H / 2) * 0.45;
          const aiStep = aiCfg.aiSpeed * dt;
          if (aiCenter < trackY - aiCfg.aiReactionLag) aiY += aiStep;
          else if (aiCenter > trackY + aiCfg.aiReactionLag) aiY -= aiStep;
          aiY = Math.max(8, Math.min(H - paddleH - 8, aiY));
          aiVy = (aiY - prevAiY) / dt;
        }

        // Player paddle collision (left) with prevBallX crossing check (prevents tunneling on dt spikes)
        if (
          vx < 0 &&
          ballX - ballR <= playerX + paddleW &&
          (ballX >= playerX - 6 || prevBallX - ballR >= playerX)
        ) {
          const tCross =
            prevBallX - ballR > playerX + paddleW && prevBallX !== ballX
              ? Math.max(
                  0,
                  Math.min(1, (prevBallX - ballR - (playerX + paddleW)) / (prevBallX - ballX))
                )
              : 1;
          const hitY = prevBallY + (ballY - prevBallY) * tCross;
          if (hitY >= playerY - 6 && hitY <= playerY + paddleH + 6) {
            ballX = playerX + paddleW + ballR;
            ballY = hitY;
            const offset = Math.max(
              -1,
              Math.min(1, (hitY - (playerY + paddleH / 2)) / (paddleH / 2))
            );
            vx = Math.min(cfg.maxBallSpeed, Math.abs(vx) * cfg.speedRamp);
            const paddleSpin = Math.max(-220, Math.min(220, playerVy * 0.42));
            vy = offset * 245 + paddleSpin * 0.45;
            spin = paddleSpin * 1.15;

            currentRally += 1;
            setRally(currentRally);
            hitStop = 0.022;

            const hitColor =
              currentRally >= 10 ? '#fb7185' : currentRally >= 5 ? '#fbbf24' : '#34d399';
            spawnSparks(playerX + paddleW, hitY, 12, 0, 1.5, hitColor, 85, 240);

            let isNewBest = false;
            if (mode !== '2p') {
              isNewBest = currentRally > bestRef.current[mode];
              if (isNewBest) {
                const nextBest = { ...bestRef.current, [mode]: currentRally };
                bestRef.current = nextBest;
                setBestByTier(nextBest);
                writeTierBest(mode, currentRally);
                if (currentRally >= 3) {
                  triggerFlash('best');
                }
              }
            }

            if (currentRally > 0 && currentRally % 5 === 0) {
              playSfxSafe('emoteChime');
            } else if (isNewBest && currentRally >= 3) {
              playSfxSafe('emoteChime');
            } else {
              playSfxSafe('pingPongHit');
            }
          }
        }

        // Right paddle collision (P2 in 2P mode, AI in solo) with prevBallX crossing check
        if (
          vx > 0 &&
          ballX + ballR >= aiX &&
          (ballX <= aiX + paddleW + 6 || prevBallX + ballR <= aiX + paddleW)
        ) {
          const tCross =
            prevBallX + ballR < aiX && prevBallX !== ballX
              ? Math.max(0, Math.min(1, (aiX - (prevBallX + ballR)) / (ballX - prevBallX)))
              : 1;
          const hitY = prevBallY + (ballY - prevBallY) * tCross;
          if (hitY >= aiY - 6 && hitY <= aiY + paddleH + 6) {
            ballX = aiX - ballR;
            ballY = hitY;
            const offset = Math.max(-1, Math.min(1, (hitY - (aiY + paddleH / 2)) / (paddleH / 2)));
            if (isTwoP) {
              vx = -Math.min(cfg.maxBallSpeed, Math.abs(vx) * cfg.speedRamp);
              const rightSpin = Math.max(-220, Math.min(220, aiVy * 0.42));
              vy = offset * 245 + rightSpin * 0.45;
              spin = rightSpin * 1.15;
              currentRally += 1;
              setRally(currentRally);
              hitStop = 0.022;
              spawnSparks(aiX, hitY, 12, Math.PI, 1.5, '#38bdf8', 85, 240);
              if (currentRally > 0 && currentRally % 5 === 0) {
                playSfxSafe('emoteChime');
              } else {
                playSfxSafe('pingPongHit');
              }
            } else {
              vx = -Math.min(cfg.maxBallSpeed, Math.abs(vx) * (1 + (cfg.speedRamp - 1) * 0.7));
              const aiSpin = Math.max(-140, Math.min(140, aiVy * 0.25));
              vy = offset * 220 + aiSpin * 0.35;
              spin = aiSpin * 0.8;
              hitStop = 0.018;
              spawnSparks(aiX, hitY, 10, Math.PI, 1.4, '#38bdf8', 75, 210);
              playSfxSafe('pingPongHit');
            }
          }
        }

        // Out of bounds
        if (ballX < -10) {
          currentRally = 0;
          setRally(0);
          if (isTwoP) {
            setP2Score((s) => s + 1);
            playSfxSafe('emoteChime');
            spawnSparks(12, ballY, 16, 0, 2.0, '#38bdf8', 70, 220);
            startServe(1, 'P2 SCORES!', '#7dd3fc');
          } else {
            triggerFlash('miss');
            spawnSparks(12, ballY, 14, 0, 2.0, '#f87171', 60, 180);
            startServe(1, 'MISS!', '#fca5a5');
          }
        } else if (ballX > W + 10) {
          currentRally = 0;
          setRally(0);
          if (isTwoP) {
            setP1Score((s) => s + 1);
            playSfxSafe('emoteChime');
            spawnSparks(W - 12, ballY, 16, Math.PI, 2.0, '#f87171', 70, 220);
            startServe(-1, 'P1 SCORES!', '#fca5a5');
          } else {
            setPlayerWins((w) => w + 1);
            triggerFlash('point');
            playSfxSafe('emoteChime');
            spawnSparks(W - 12, ballY, 16, Math.PI, 2.0, '#facc15', 70, 220);
            startServe(-1, 'POINT! +1', '#fde047');
          }
        }
      }
      }

      // Render table
      ctx.fillStyle = '#065f46';
      ctx.fillRect(0, 0, W, H);

      // Subtle center sheen
      ctx.fillStyle = 'rgba(16, 185, 129, 0.09)';
      ctx.fillRect(0, H / 2 - 42, W, 84);

      // Table border & lines
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 3;
      ctx.strokeRect(4, 4, W - 8, H - 8);

      // Dashed net line
      ctx.fillStyle = 'rgba(248, 250, 252, 0.52)';
      for (let ny = 10; ny < H - 10; ny += 14) {
        ctx.fillRect(W / 2 - 1.5, ny, 3, 8);
      }

      // Center circle
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.22)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, 28, 0, Math.PI * 2);
      ctx.stroke();

      // Ball trail (6 points)
      const hotLevel = currentRally >= 10 ? 2 : currentRally >= 5 ? 1 : 0;
      for (let i = 0; i < trail.length; i++) {
        const pt = trail[i];
        const frac = (i + 1) / (trail.length + 1);
        const r = Math.max(1.8, ballR * (0.35 + frac * 0.58));
        ctx.fillStyle =
          hotLevel === 2
            ? `rgba(251, 113, 133, ${frac * 0.52})`
            : hotLevel === 1
              ? `rgba(251, 191, 36, ${frac * 0.48})`
              : `rgba(254, 240, 138, ${frac * 0.42})`;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Sparks
      for (const s of sparks) {
        const alpha = Math.max(0, 1 - s.life / s.maxLife);
        ctx.globalAlpha = alpha;
        ctx.fillStyle = s.color;
        ctx.fillRect(s.x - s.size / 2, s.y - s.size / 2, s.size, s.size);
      }
      ctx.globalAlpha = 1;

      // Paddles with crisp bevel highlight
      ctx.fillStyle = '#022c22';
      ctx.fillRect(playerX + 2, playerY + 2, paddleW, paddleH);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(playerX, playerY, paddleW, paddleH);
      ctx.fillStyle = '#fca5a5';
      ctx.fillRect(playerX + 1, playerY + 2, 2, paddleH - 4);

      ctx.fillStyle = '#022c22';
      ctx.fillRect(aiX + 2, aiY + 2, paddleW, paddleH);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(aiX, aiY, paddleW, paddleH);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(aiX + paddleW - 3, aiY + 2, 2, paddleH - 4);

      // Serve countdown ring & arrow
      if (serveTimer > 0) {
        const progress = 1 - serveTimer / SERVE_DURATION;
        ctx.strokeStyle = `rgba(254, 240, 138, ${0.85 - progress * 0.5})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(ballX, ballY, 10 + progress * 24, 0, Math.PI * 2);
        ctx.stroke();

        // Directional serve indicator
        const arrowX = ballX + serveDir * (18 + progress * 6);
        ctx.fillStyle = 'rgba(254, 240, 138, 0.9)';
        ctx.beginPath();
        ctx.moveTo(arrowX + serveDir * 6, ballY);
        ctx.lineTo(arrowX - serveDir * 3, ballY - 5);
        ctx.lineTo(arrowX - serveDir * 3, ballY + 5);
        ctx.closePath();
        ctx.fill();
      }

      // Ball with combo halo
      if (hotLevel > 0) {
        ctx.fillStyle =
          hotLevel === 2 ? 'rgba(251, 113, 133, 0.32)' : 'rgba(251, 191, 36, 0.28)';
        ctx.beginPath();
        ctx.arc(ballX, ballY, ballR + 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = hotLevel === 2 ? '#ffe4e6' : '#fef08a';
      ctx.beginPath();
      ctx.arc(ballX, ballY, ballR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(ballX - 1.8, ballY - 1.8, 1.8, 0, Math.PI * 2);
      ctx.fill();

      // Subtle status banner (MISS / POINT! / P1 SCORES! / P2 SCORES!)
      if (statusBanner && statusTimer > 0) {
        const a = Math.min(1, statusTimer / 0.25);
        ctx.globalAlpha = a;
        ctx.font = 'bold 16px monospace';
        ctx.textAlign = 'center';
        const bannerW = Math.max(124, Math.ceil(ctx.measureText(statusBanner).width) + 24);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
        ctx.fillRect(W / 2 - bannerW / 2, 22, bannerW, 28);
        ctx.fillStyle = statusColor;
        ctx.fillText(statusBanner, W / 2, 41);
        ctx.globalAlpha = 1;
      } else if (serveTimer > 0) {
        ctx.font = 'bold 11px monospace';
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(248, 250, 252, 0.85)';
        ctx.fillText('SERVE', W / 2, H / 2 - 22);
      }

      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerEnd);
      canvas.removeEventListener('pointercancel', onPointerEnd);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('pointerup', onPointerEnd);
      window.removeEventListener('pointercancel', onPointerEnd);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onWindowBlur);
    };
  }, [mode, restartNonce]);

  const clearFlash = () => {
    if (flashTimerRef.current !== null) {
      window.clearTimeout(flashTimerRef.current);
      flashTimerRef.current = null;
    }
    setLastFlash('none');
  };

  const handleSelectMode = (nextMode: GameMode) => {
    if (nextMode === mode) return;
    playSfxSafe('uiClick');
    setPaused(false);
    clearFlash();
    setP1Score(0);
    setP2Score(0);
    setMode(nextMode);
  };

  const handleTogglePause = () => {
    playSfxSafe('uiClick');
    setPaused((p) => !p);
  };

  const handleRestart = () => {
    playSfxSafe('uiClick');
    setPaused(false);
    clearFlash();
    setP1Score(0);
    setP2Score(0);
    setRestartNonce((n) => n + 1);
  };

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

  const combo = getComboBadge(rally);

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
      aria-label="Ping-Pong Rally"
    >
      <div className="w-full max-w-xl bg-[#0b1220]/95 backdrop-blur-md border border-white/15 rounded-xl shadow-2xl max-h-[calc(100vh-2rem)] overflow-y-auto">
        <div className="px-5 py-3 bg-white/[0.04] border-b border-white/10 flex items-center justify-between gap-3">
          <div>
            <h2 className="font-pixel text-sm font-bold text-emerald-300">
              GAME CORNER — PING-PONG RALLY
            </h2>
            <p className="text-[11px] text-slate-400">
              {is2P ? (
                <>
                  <span className="text-rose-300">W/S (P1)</span> vs{' '}
                  <span className="text-sky-300">↑/↓ (P2)</span> · Move paddle while hitting for spin!
                </>
              ) : (
                <>
                  Mouse/touch drag or <span className="text-slate-200">W/S</span> ·{' '}
                  <span className="text-slate-200">↑/↓</span> · Move paddle while hitting for spin!
                </>
              )}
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
                  : 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200 hover:bg-emerald-500/25'
              }`}
            >
              {muted ? 'MUTED' : 'SFX'}
            </button>
            <button
              type="button"
              aria-label="Close Ping-Pong Rally"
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

        <div className="p-4 space-y-3">
          {/* Difficulty tier / 2P mode selector */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5" role="group" aria-label="Difficulty and mode">
              {MODE_ORDER.map((id) => {
                const active = id === mode;
                if (id === '2p') {
                  return (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleSelectMode(id)}
                      title="Local 2-Player pass-and-play (W/S vs ↑/↓)"
                      className={`px-2.5 py-1 rounded text-[11px] font-pixel border transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                        active
                          ? TWO_P_CONFIG.accent
                          : 'border-white/10 bg-[#070b13]/70 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {TWO_P_CONFIG.label}
                    </button>
                  );
                }
                const t = TIERS[id];
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSelectMode(id)}
                    title={`${t.label} best rally: ${bestByTier[id]}`}
                    className={`px-2.5 py-1 rounded text-[11px] font-pixel border transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                      active
                        ? t.accent
                        : 'border-white/10 bg-[#070b13]/70 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {t.label.toUpperCase()}
                    <span className="ml-1.5 text-[10px] opacity-80">{bestByTier[id]}</span>
                  </button>
                );
              })}
            </div>
            {is2P ? (
              <div
                className="text-[11px] font-pixel text-slate-200"
                title="Local 2-Player score"
              >
                <span className="text-rose-300">P1 {p1Score}</span>
                <span className="mx-1.5 text-slate-500">—</span>
                <span className="text-sky-300">{p2Score} P2</span>
              </div>
            ) : (
              <div
                className="text-[11px] font-pixel text-amber-200/90"
                title="Rounds where you beat the AI opponent"
              >
                WINS: <span className="text-white">{playerWins}</span>
              </div>
            )}
          </div>

          {/* Score / Combo HUD */}
          <div className="flex items-center justify-between gap-2 text-xs font-pixel bg-[#11151f] border border-slate-800 px-3 py-2 rounded">
            <div className="flex items-center gap-2">
              <span className="text-amber-300">RALLY: {rally}</span>
              {combo && (
                <span
                  className={`px-2 py-0.5 rounded border text-[10px] tracking-wide ${combo.className}`}
                >
                  {combo.label}
                </span>
              )}
              {!is2P && lastFlash === 'best' && !combo && (
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/60 text-emerald-200 text-[10px]">
                  NEW BEST!
                </span>
              )}
              {!is2P && lastFlash === 'point' && (
                <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/60 text-amber-200 text-[10px]">
                  NICE!
                </span>
              )}
              {!is2P && lastFlash === 'miss' && (
                <span className="px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-400/60 text-rose-200 text-[10px]">
                  RESET
                </span>
              )}
            </div>
            {is2P ? (
              <span
                className="px-2 py-0.5 rounded border border-amber-400/50 bg-amber-500/15 text-amber-200 text-[10px]"
                title="Local pass-and-play mode — solo high scores are unchanged"
              >
                LOCAL 2P
              </span>
            ) : (
              <span
                className="text-emerald-300"
                title={`Best rally streak on ${TIERS[mode].label} difficulty`}
              >
                BEST: {bestByTier[mode]}
              </span>
            )}
          </div>

          <div className="relative rounded overflow-hidden border border-slate-700">
            <canvas
              ref={canvasRef}
              width={520}
              height={300}
              className="w-full block cursor-none touch-none select-none"
            />
            {paused && (
              <div className="absolute inset-0 bg-slate-950/60 flex flex-col items-center justify-center gap-2.5">
                <div className="font-pixel text-base font-bold text-emerald-300 tracking-wider">
                  PAUSED
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleTogglePause}
                    className="px-4 py-1.5 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-pixel font-bold text-xs cursor-pointer"
                  >
                    RESUME
                  </button>
                  <button
                    type="button"
                    onClick={handleRestart}
                    className="px-3.5 py-1.5 rounded bg-slate-700 hover:bg-slate-600 text-white font-pixel font-bold text-xs cursor-pointer"
                  >
                    RESTART
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400 px-0.5">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleTogglePause}
                className="px-2.5 py-1 rounded bg-[#11151f] border border-slate-700 hover:border-emerald-400/60 text-slate-200 font-pixel text-[10px] cursor-pointer"
              >
                {paused ? 'RESUME' : 'PAUSE'}
              </button>
              <button
                type="button"
                onClick={handleRestart}
                className="px-2.5 py-1 rounded bg-[#11151f] border border-slate-700 hover:border-slate-500 text-slate-300 font-pixel text-[10px] cursor-pointer"
              >
                RESTART
              </button>
              <span className="hidden sm:inline ml-1">Hit near edges or swing for spin.</span>
            </div>
            <span className="shrink-0">ESC to close</span>
          </div>
        </div>
      </div>
    </div>
  );
};
