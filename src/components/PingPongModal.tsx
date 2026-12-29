import React, { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { soundEngine } from '../audio/soundEngine';
import { IconClose } from './PixelIcons';

interface PingPongModalProps {
  onClose: () => void;
}

const BEST_KEY = 'vo:pingpong-best:v1';

export const PingPongModal: React.FC<PingPongModalProps> = ({ onClose }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rally, setRally] = useState(0);
  const [best, setBest] = useState<number>(() => {
    const raw = localStorage.getItem(BEST_KEY);
    return raw ? parseInt(raw, 10) || 0 : 0;
  });

  const bestRef = useRef(best);
  bestRef.current = best;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    let playerY = H / 2 - 28;
    let aiY = H / 2 - 28;
    const paddleH = 56;
    const paddleW = 10;

    let ballX = W / 2;
    let ballY = H / 2;
    let vx = 210;
    let vy = 120;
    let currentRally = 0;

    const resetBall = (dir: number) => {
      ballX = W / 2;
      ballY = H / 2;
      vx = dir * 210;
      vy = (Math.random() > 0.5 ? 1 : -1) * (100 + Math.random() * 80);
      currentRally = 0;
      setRally(0);
    };

    const onMove = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      const my = ((e.clientY - rect.top) / rect.height) * H;
      playerY = Math.max(8, Math.min(H - paddleH - 8, my - paddleH / 2));
    };

    canvas.addEventListener('pointermove', onMove);

    let last = performance.now();
    let raf = 0;

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      ballX += vx * dt;
      ballY += vy * dt;

      if (ballY <= 8) {
        ballY = 8;
        vy = Math.abs(vy);
      } else if (ballY >= H - 8) {
        ballY = H - 8;
        vy = -Math.abs(vy);
      }

      // AI opponent tracks ball smoothly
      const aiCenter = aiY + paddleH / 2;
      const aiSpeed = 200 * dt;
      if (aiCenter < ballY - 6) aiY += aiSpeed;
      else if (aiCenter > ballY + 6) aiY -= aiSpeed;
      aiY = Math.max(8, Math.min(H - paddleH - 8, aiY));

      // Player paddle collision (left)
      if (
        vx < 0 &&
        ballX - 6 <= 24 + paddleW &&
        ballX >= 18 &&
        ballY >= playerY - 4 &&
        ballY <= playerY + paddleH + 4
      ) {
        ballX = 24 + paddleW + 6;
        const offset = (ballY - (playerY + paddleH / 2)) / (paddleH / 2);
        vx = Math.min(430, Math.abs(vx) * 1.05);
        vy = offset * 240;
        currentRally++;
        setRally(currentRally);
        if (currentRally > bestRef.current) {
          bestRef.current = currentRally;
          setBest(currentRally);
          localStorage.setItem(BEST_KEY, String(currentRally));
        }
        soundEngine.playSfx('pingPongHit');
      }

      // AI paddle collision (right)
      if (
        vx > 0 &&
        ballX + 6 >= W - 24 - paddleW &&
        ballX <= W - 18 &&
        ballY >= aiY - 4 &&
        ballY <= aiY + paddleH + 4
      ) {
        ballX = W - 24 - paddleW - 6;
        const offset = (ballY - (aiY + paddleH / 2)) / (paddleH / 2);
        vx = -Math.min(430, Math.abs(vx) * 1.03);
        vy = offset * 220;
        soundEngine.playSfx('pingPongHit');
      }

      if (ballX < 0) {
        resetBall(1);
      } else if (ballX > W) {
        resetBall(-1);
      }

      // Render table
      ctx.fillStyle = '#065f46';
      ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 3;
      ctx.strokeRect(4, 4, W - 8, H - 8);
      ctx.fillStyle = 'rgba(248,250,252,0.5)';
      ctx.fillRect(W / 2 - 1, 6, 2, H - 12);

      // Paddles
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(24, playerY, paddleW, paddleH);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(W - 24 - paddleW, aiY, paddleW, paddleH);

      // Ball
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(ballX, ballY, 6, 0, Math.PI * 2);
      ctx.fill();

      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      canvas.removeEventListener('pointermove', onMove);
    };
  }, []);

  return (
    <Dialog.Root open onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[3px]" />
        <Dialog.Content
          data-hud-modal="true"
          className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-[min(36rem,calc(100vw-2rem))] max-h-[90vh] hud-glass-strong rounded-3xl overflow-hidden flex flex-col focus:outline-none text-slate-100 border-emerald-400/30"
        >
          {/* Header */}
          <div className="px-6 py-4 bg-white/[0.03] border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <Dialog.Title className="font-pixel text-sm font-bold text-emerald-300 truncate">
                PING-PONG RALLY
              </Dialog.Title>
              <Dialog.Description className="text-xs text-slate-400 mt-0.5 truncate">
                Move your mouse or finger up &amp; down to keep the rally alive
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close ping-pong"
                className="hud-focus-ring w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer transition shrink-0"
              >
                <IconClose className="w-4 h-4" />
              </button>
            </Dialog.Close>
          </div>

          <div className="p-5 space-y-3.5">
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl bg-white/[0.04] border border-white/10 px-4 py-2.5 flex items-center justify-between">
                <span className="text-[10px] font-pixel text-slate-400">RALLY</span>
                <span className="text-sm font-pixel font-bold text-[var(--hud-accent)]">{rally}</span>
              </div>
              <div className="rounded-2xl bg-white/[0.04] border border-emerald-400/25 px-4 py-2.5 flex items-center justify-between">
                <span className="text-[10px] font-pixel text-slate-400">BEST</span>
                <span className="text-sm font-pixel font-bold text-emerald-300">{best}</span>
              </div>
            </div>
            <canvas
              ref={canvasRef}
              width={520}
              height={300}
              className="w-full rounded-2xl border border-white/15 shadow-inner cursor-none touch-none"
            />
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
