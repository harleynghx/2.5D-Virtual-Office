import React, { useEffect, useRef, useState } from 'react';
import { soundEngine } from '../audio/soundEngine';

interface PingPongModalProps {
  onClose: () => void;
}

const BEST_KEY = 'vo:pingpong-best:v1';

export const PingPongModal: React.FC<PingPongModalProps> = ({ onClose }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [rally, setRally] = useState(0);
  const [best, setBest] = useState<number>(() => {
    try {
      const raw = localStorage.getItem(BEST_KEY);
      return raw ? parseInt(raw, 10) || 0 : 0;
    } catch {
      return 0;
    }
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
          try {
            localStorage.setItem(BEST_KEY, String(currentRally));
          } catch {
            // ignore storage errors
          }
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
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-xl bg-[#161b26] border-2 border-emerald-500/50 rounded-lg shadow-2xl overflow-hidden">
        <div className="px-5 py-3 bg-[#1d2434] border-b border-slate-700 flex items-center justify-between">
          <div>
            <h2 className="font-pixel text-sm font-bold text-emerald-300">
              GAME CORNER — PING-PONG RALLY
            </h2>
            <p className="text-[11px] text-slate-400">
              Move your mouse/finger up & down to keep the rally alive!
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

        <div className="p-4 space-y-3">
          <div className="flex items-center justify-between text-xs font-pixel bg-[#11151f] border border-slate-800 px-3 py-2 rounded">
            <span className="text-amber-300">CURRENT RALLY: {rally}</span>
            <span className="text-emerald-300">PERSONAL BEST: {best}</span>
          </div>
          <canvas
            ref={canvasRef}
            width={520}
            height={300}
            className="w-full rounded border border-slate-700 cursor-none touch-none"
          />
        </div>
      </div>
    </div>
  );
};
