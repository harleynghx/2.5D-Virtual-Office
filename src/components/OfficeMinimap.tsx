import React, { useEffect, useMemo, useRef, useState } from 'react';
import { STATUS_META } from '../types/avatar';
import {
  TILE_SIZE,
  type FurnitureType,
  type OfficeLayout,
  type TileType,
} from '../types/office';
import type { PresenceState } from '../types/realtime';

export interface OfficeMinimapProps {
  layout: OfficeLayout;
  localPresence: PresenceState;
  peers: PresenceState[];
  activeFloorId: string;
  defaultFloorId?: string;
  floorLabel?: string;
  followTargetUserId?: string | null;
  onWalkToWorld: (wx: number, wy: number) => void;
  onClose?: () => void;
}

const MAX_CANVAS_W = 168;
const MAX_CANVAS_H = 114;
const PROXIMITY_RADIUS_PX = 4.5 * TILE_SIZE; // 144px

const DESK_TYPES = new Set<FurnitureType>([
  'desk_slot',
  'conf_table',
  'reception_desk',
  'cafe_table',
  'kitchen_counter',
]);

const PLANT_TYPES = new Set<FurnitureType>([
  'plant',
  'atrium_tree',
  'planter_box',
]);

function getTileColor(tile: TileType): string | null {
  switch (tile) {
    case 'floor_void':
      return null;
    case 'floor_arcade':
      return '#1e2447';
    case 'wall_arcade':
      return '#3b2d6b';
    case 'floor_check':
      return '#8a93a3';
    case 'floor_wood':
      return '#8a6847';
    case 'floor_carpet_blue':
      return '#3b516e';
    case 'floor_carpet_amber':
      return '#7c5943';
    case 'floor_kitchen':
      return '#b8b3a6';
    case 'floor_lounge':
      return '#566676';
    case 'floor_rooftop_deck':
      return '#976139';
    case 'floor_rooftop_turf':
      return '#4a8844';
    case 'floor_rooftop_concrete':
      return '#7c8694';
    case 'floor_gym':
      return '#1f2937';
    case 'wall_top':
      return '#1e293b';
    case 'wall_front':
      return '#475569';
    case 'wall_side':
      return '#5b6c82';
    case 'window':
    case 'window_side':
      return '#38bdf8';
    case 'divider_blue':
    case 'divider_blue_v':
      return '#3b82f6';
    case 'divider_amber':
    case 'divider_amber_v':
      return '#d97706';
    case 'glass_wall':
    case 'glass_wall_v':
      return 'rgba(125, 211, 252, 0.55)';
    case 'railing':
    case 'railing_v':
      return '#94a3b8';
    default:
      return '#475569';
  }
}

export const OfficeMinimap: React.FC<OfficeMinimapProps> = ({
  layout,
  localPresence,
  peers,
  activeFloorId,
  defaultFloorId: defaultFloorIdProp,
  floorLabel,
  followTargetUserId = null,
  onWalkToWorld,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [hoverTip, setHoverTip] = useState<{
    x: number;
    y: number;
    label: string;
    sub?: string;
    dotColor?: string;
  } | null>(null);

  useEffect(() => {
    setHoverTip(null);
  }, [activeFloorId, layout]);

  const dims = useMemo(() => {
    const w = Math.max(1, layout.width);
    const h = Math.max(1, layout.height);
    const tilePx = Math.min(MAX_CANVAS_W / w, MAX_CANVAS_H / h);
    return {
      tilePx,
      cssW: Math.max(1, Math.round(w * tilePx)),
      cssH: Math.max(1, Math.round(h * tilePx)),
    };
  }, [layout.width, layout.height]);

  // Keep latest dynamic values in a ref so the pulse animation loop doesn't restart on every tick
  const liveRef = useRef({
    localPresence,
    peers,
    activeFloorId,
    defaultFloorId: defaultFloorIdProp,
    followTargetUserId,
    layout,
  });
  liveRef.current = {
    localPresence,
    peers,
    activeFloorId,
    defaultFloorId: defaultFloorIdProp,
    followTargetUserId,
    layout,
  };

  // Pre-render static floor/wall/furniture/zone base layer onto an offscreen canvas
  const baseCanvas = useMemo(() => {
    const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(dims.cssW * dpr));
    c.height = Math.max(1, Math.round(dims.cssH * dpr));
    const ctx = c.getContext('2d');
    if (!ctx) return c;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, dims.cssW, dims.cssH);

    const tp = dims.tilePx;
    // Slight bleed prevents hairline gaps without smearing dense maps (e.g. 96×64)
    const bleed = Math.min(0.25, 0.35 / Math.max(1, tp * 0.4));

    for (let y = 0; y < layout.height; y++) {
      const row = layout.tiles[y];
      if (!row) continue;
      for (let x = 0; x < layout.width; x++) {
        const tile = row[x];
        if (!tile) continue;
        const col = getTileColor(tile);
        if (!col) continue;
        ctx.fillStyle = col;
        ctx.fillRect(x * tp, y * tp, tp + bleed, tp + bleed);
        // Subtle checkerboard cue for classic office tiles
        if (tile === 'floor_check' && (x + y) % 2 === 1) {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.08)';
          ctx.fillRect(x * tp, y * tp, tp + bleed, tp + bleed);
        } else if (tile === 'floor_arcade' && (x + y) % 2 === 1) {
          ctx.fillStyle = 'rgba(129, 140, 248, 0.14)';
          ctx.fillRect(x * tp, y * tp, tp + bleed, tp + bleed);
        }
      }
    }

    // Furniture pass: rugs -> desks/tables -> plants/sofas -> portals
    for (const item of layout.furniture) {
      const fx = item.x * tp;
      const fy = item.y * tp;
      const fw = Math.max(1.5, item.w * tp);
      const fh = Math.max(1.5, item.h * tp);

      if (item.type === 'rug_lounge' || item.type === 'rug_entry') {
        ctx.fillStyle =
          item.type === 'rug_lounge'
            ? 'rgba(56, 189, 248, 0.18)'
            : 'rgba(245, 200, 76, 0.18)';
        ctx.fillRect(fx, fy, fw, fh);
      } else if (item.type === 'yoga_mat') {
        ctx.fillStyle = item.meta?.variant === 'lavender' ? '#a78bfa' : '#14b8a6';
        ctx.globalAlpha = 0.85;
        ctx.fillRect(fx + 0.4, fy + 0.4, Math.max(1.2, fw - 0.8), Math.max(1.2, fh - 0.8));
        ctx.globalAlpha = 1;
      } else if (DESK_TYPES.has(item.type)) {
        ctx.fillStyle = item.type === 'conf_table' ? '#cbd5e1' : '#c29b70';
        ctx.fillRect(fx, fy, fw, fh);
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
        ctx.lineWidth = 0.7;
        ctx.strokeRect(fx, fy, fw, fh);
      } else if (item.type === 'sofa') {
        ctx.fillStyle = '#38bdf8';
        ctx.globalAlpha = 0.55;
        ctx.fillRect(fx, fy, fw, fh);
        ctx.globalAlpha = 1;
      } else if (PLANT_TYPES.has(item.type)) {
        ctx.fillStyle = '#22c55e';
        ctx.globalAlpha = 0.75;
        ctx.fillRect(fx, fy, fw, fh);
        ctx.globalAlpha = 1;
      } else if (item.type === 'ping_pong') {
        ctx.fillStyle = '#0284c7';
        ctx.fillRect(fx, fy, fw, fh);
      } else if (item.type === 'arcade_cabinet') {
        ctx.fillStyle = '#a855f7';
        ctx.fillRect(fx, fy, fw, fh);
      } else if (item.type === 'jukebox') {
        ctx.fillStyle = '#f472b6';
        ctx.fillRect(fx, fy, fw, fh);
      } else if (item.type === 'treadmill') {
        ctx.fillStyle = '#334155';
        ctx.fillRect(fx, fy, fw, fh);
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
        ctx.lineWidth = 0.5;
        ctx.strokeRect(fx, fy, fw, fh);
        const dir = item.dir ?? 'down';
        ctx.fillStyle = '#22d3ee';
        if (dir === 'up') {
          ctx.fillRect(fx + 0.3, fy + Math.max(0, fh - 1.6), Math.max(1.2, fw - 0.6), Math.min(1.6, fh));
        } else if (dir === 'left') {
          ctx.fillRect(fx + Math.max(0, fw - 1.6), fy + 0.3, Math.min(1.6, fw), Math.max(1.2, fh - 0.6));
        } else if (dir === 'right') {
          ctx.fillRect(fx, fy + 0.3, Math.min(1.6, fw), Math.max(1.2, fh - 0.6));
        } else {
          ctx.fillRect(fx + 0.3, fy, Math.max(1.2, fw - 0.6), Math.min(1.6, fh));
        }
      } else if (item.type === 'bench_press') {
        ctx.fillStyle = '#64748b';
        ctx.fillRect(fx, fy, fw, fh);
        ctx.fillStyle = '#dc2626';
        ctx.fillRect(fx + fw * 0.18, fy + fh * 0.25, Math.max(1.2, fw * 0.64), Math.max(1.1, fh * 0.5));
      } else if (item.type === 'dumbbell_rack') {
        ctx.fillStyle = '#475569';
        ctx.fillRect(fx, fy, fw, fh);
        ctx.fillStyle = '#ef4444';
        ctx.fillRect(fx + fw * 0.12, fy + fh * 0.28, Math.max(1.2, fw * 0.76), Math.max(0.9, fh * 0.44));
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(fx + fw * 0.2, fy + fh * 0.38, Math.max(0.8, fw * 0.18), Math.max(0.7, fh * 0.24));
        ctx.fillRect(fx + fw * 0.62, fy + fh * 0.38, Math.max(0.8, fw * 0.18), Math.max(0.7, fh * 0.24));
      } else if (item.type === 'pullup_rig') {
        ctx.fillStyle = '#64748b';
        ctx.fillRect(fx, fy, fw, fh);
        ctx.fillStyle = '#dc2626';
        if (fw >= fh) {
          ctx.fillRect(fx + 0.5, fy + fh * 0.32, Math.max(1.2, fw - 1), Math.max(1, fh * 0.36));
        } else {
          ctx.fillRect(fx + fw * 0.32, fy + 0.5, Math.max(1, fw * 0.36), Math.max(1.2, fh - 1));
        }
      } else if (item.type === 'punching_bag') {
        const bx = (item.x + item.w * 0.5) * tp;
        const by = (item.y + item.h * 0.5) * tp;
        const br = Math.max(1.7, Math.min(2.8, Math.min(item.w, item.h) * tp * 0.42));
        ctx.fillStyle = '#ef4444';
        ctx.strokeStyle = '#0b1120';
        ctx.lineWidth = 0.7;
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }

    // Portals on top so Elevator & Stairs always read clearly
    for (const item of layout.furniture) {
      if (
        item.type !== 'elevator' &&
        item.type !== 'stairs_up' &&
        item.type !== 'stairs_down'
      ) {
        continue;
      }
      const cx = (item.x + item.w * 0.5) * tp;
      const cy = (item.y + item.h * 0.5) * tp;
      const r = Math.max(2.6, Math.min(4.6, Math.min(item.w, item.h) * tp * 0.6));
      ctx.fillStyle =
        item.type === 'elevator'
          ? '#38bdf8'
          : item.type === 'stairs_up'
          ? '#f59e0b'
          : '#38bdf8';
      ctx.strokeStyle = '#0b1120';
      ctx.lineWidth = 1;
      ctx.beginPath();
      if (item.type === 'elevator') {
        ctx.rect(cx - r, cy - r, r * 2, r * 2);
      } else if (item.type === 'stairs_up') {
        ctx.moveTo(cx, cy - r - 0.8);
        ctx.lineTo(cx + r + 0.8, cy + r * 0.75);
        ctx.lineTo(cx - r - 0.8, cy + r * 0.75);
        ctx.closePath();
      } else {
        ctx.moveTo(cx, cy + r + 0.8);
        ctx.lineTo(cx + r + 0.8, cy - r * 0.75);
        ctx.lineTo(cx - r - 0.8, cy - r * 0.75);
        ctx.closePath();
      }
      ctx.fill();
      ctx.stroke();
    }

    // Zone color dots
    for (const zone of layout.zones) {
      const zx = (zone.x + 0.5) * tp;
      const zy = (zone.y + 0.5) * tp;
      ctx.fillStyle = zone.color || '#94a3b8';
      ctx.strokeStyle = 'rgba(7, 11, 19, 0.85)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(zx, zy, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    return c;
  }, [layout, dims.cssW, dims.cssH, dims.tilePx]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    canvas.width = Math.max(1, Math.round(dims.cssW * dpr));
    canvas.height = Math.max(1, Math.round(dims.cssH * dpr));

    let rafId = 0;

    const draw = (now: number) => {
      if (document.hidden) {
        rafId = 0;
        return;
      }

      const {
        localPresence: me,
        peers: allPeers,
        activeFloorId: floorId,
        defaultFloorId: defaultFloorIdProp,
        followTargetUserId: followId,
        layout: curLayout,
      } = liveRef.current;

      const worldW = Math.max(1, curLayout.width * TILE_SIZE);
      const worldH = Math.max(1, curLayout.height * TILE_SIZE);
      const sx = dims.cssW / worldW;
      const sy = dims.cssH / worldH;
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.006);

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, dims.cssW, dims.cssH);
      ctx.drawImage(baseCanvas, 0, 0, dims.cssW, dims.cssH);

      const defaultFloorId =
        defaultFloorIdProp ?? curLayout.defaultFloorId ?? curLayout.floors?.[0]?.id ?? 'floor-1';

      const myX = me.x * sx;
      const myY = me.y * sy;

      // Subtle dashed tether to follow target on same floor
      if (followId) {
        const target = allPeers.find(
          (p) =>
            p.userId === followId &&
            (p.floorId ?? defaultFloorId) === floorId &&
            p.userId !== me.userId
        );
        if (target) {
          ctx.save();
          ctx.strokeStyle = 'rgba(245, 200, 76, 0.72)';
          ctx.lineWidth = 1.1;
          ctx.setLineDash([2.5, 2.5]);
          ctx.beginPath();
          ctx.moveTo(myX, myY);
          ctx.lineTo(target.x * sx, target.y * sy);
          ctx.stroke();
          ctx.restore();
        }
      }

      // Draw remote peers on the active floor
      for (const p of allPeers) {
        if (p.userId === me.userId) continue;
        const peerFloorId = p.floorId ?? defaultFloorId;
        if (peerFloorId !== floorId) continue;

        const px = p.x * sx;
        const py = p.y * sy;
        const dist = Math.hypot(p.x - me.x, p.y - me.y);
        const isNear = dist <= PROXIMITY_RADIUS_PX;
        const isFollowTarget = Boolean(followId && p.userId === followId);

        if (isFollowTarget) {
          ctx.strokeStyle = `rgba(245, 200, 76, ${0.55 + pulse * 0.4})`;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(px, py, 5.2 + pulse * 2.1, 0, Math.PI * 2);
          ctx.stroke();
        } else if (isNear) {
          ctx.strokeStyle = `rgba(45, 212, 191, ${0.42 + pulse * 0.35})`;
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.arc(px, py, 4.4 + pulse * 1.4, 0, Math.PI * 2);
          ctx.stroke();
        }

        const dotColor = STATUS_META[p.status]?.dotColor ?? '#38bdf8';
        ctx.fillStyle = dotColor;
        ctx.strokeStyle = '#070b13';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(px, py, isFollowTarget ? 3.1 : 2.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      // Local player pulse ring + bright white/amber core
      ctx.fillStyle = `rgba(245, 200, 76, ${0.18 + pulse * 0.16})`;
      ctx.beginPath();
      ctx.arc(myX, myY, 6.2 + pulse * 2.4, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(251, 191, 36, ${0.65 + pulse * 0.3})`;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(myX, myY, 4.6 + pulse * 1.6, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(myX, myY, 3.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      rafId = requestAnimationFrame(draw);
    };

    const start = () => {
      if (!rafId && !document.hidden) {
        rafId = requestAnimationFrame(draw);
      }
    };
    const onVisibility = () => {
      if (document.hidden) {
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else {
        start();
      }
    };

    start();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [baseCanvas, dims.cssW, dims.cssH]);

  const resolvedLabel = useMemo(() => {
    if (floorLabel) return floorLabel;
    const matched = layout.floors?.find((f) => f.id === activeFloorId);
    if (matched?.shortLabel) return matched.shortLabel;
    const m = /^floor-(\d+)$/i.exec(activeFloorId);
    if (m) return `${m[1]}F`;
    return activeFloorId.slice(0, 6).toUpperCase();
  }, [floorLabel, layout.floors, activeFloorId]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const maxW = Math.max(0, layout.width * TILE_SIZE - 1);
    const maxH = Math.max(0, layout.height * TILE_SIZE - 1);
    onWalkToWorld(nx * maxW, ny * maxH);
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    const {
      localPresence: me,
      peers: allPeers,
      activeFloorId: floorId,
      defaultFloorId: defaultFloorIdProp,
      layout: curLayout,
    } = liveRef.current;

    const worldW = Math.max(1, curLayout.width * TILE_SIZE);
    const worldH = Math.max(1, curLayout.height * TILE_SIZE);
    const sx = dims.cssW / worldW;
    const sy = dims.cssH / worldH;
    const defaultFloorId =
      defaultFloorIdProp ?? curLayout.defaultFloorId ?? curLayout.floors?.[0]?.id ?? 'floor-1';

    let bestPeer: { p: PresenceState; d: number } | null = null;
    for (const p of allPeers) {
      if (p.userId === me.userId) continue;
      if ((p.floorId ?? defaultFloorId) !== floorId) continue;
      const d = Math.hypot(p.x * sx - mx, p.y * sy - my);
      if (d <= 9 && (!bestPeer || d < bestPeer.d)) {
        bestPeer = { p, d };
      }
    }

    if (bestPeer) {
      const meta = STATUS_META[bestPeer.p.status];
      setHoverTip({
        x: mx,
        y: my,
        label: bestPeer.p.displayName,
        sub: bestPeer.p.customStatus?.trim() || meta?.label || bestPeer.p.status,
        dotColor: meta?.dotColor ?? '#38bdf8',
      });
      return;
    }

    let bestZone: { label: string; color?: string; d: number } | null = null;
    const tp = dims.tilePx;
    for (const z of curLayout.zones) {
      const zx = (z.x + 0.5) * tp;
      const zy = (z.y + 0.5) * tp;
      const d = Math.hypot(zx - mx, zy - my);
      if (d <= 14 && (!bestZone || d < bestZone.d)) {
        bestZone = { label: z.label, color: z.color, d };
      }
    }

    if (bestZone) {
      setHoverTip({
        x: mx,
        y: my,
        label: bestZone.label,
        dotColor: bestZone.color || '#94a3b8',
      });
      return;
    }

    setHoverTip(null);
  };

  return (
    <div
      className="hidden sm:block absolute bottom-4 right-[66px] z-20 w-[184px] bg-[#0b1220]/85 border border-white/10 rounded-lg shadow-xl backdrop-blur-md overflow-hidden select-none"
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      aria-label="Office minimap"
    >
      {/* Header strip */}
      <div className="px-2 py-1 border-b border-white/10 bg-white/[0.04] flex items-center justify-between gap-1">
        <span className="font-pixel text-[9px] text-[#f5c84c] tracking-wide truncate">
          MAP · {resolvedLabel}
        </span>
        <div className="flex items-center gap-1 shrink-0">
          <span className="font-pixel text-[8px] text-slate-400">[M]</span>
          {onClose && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onClose();
              }}
              className="w-4 h-4 rounded hover:bg-white/[0.08] text-slate-400 hover:text-white flex items-center justify-center text-xs leading-none cursor-pointer transition"
              title="Hide minimap (M)"
              aria-label="Hide minimap"
            >
              ×
            </button>
          )}
        </div>
      </div>

      {/* Radar Canvas */}
      <div className="relative p-1.5 flex items-center justify-center bg-[#070b13]/70">
        <canvas
          ref={canvasRef}
          onClick={handleCanvasClick}
          onPointerMove={handleCanvasPointerMove}
          onPointerLeave={() => setHoverTip(null)}
          style={{ width: `${dims.cssW}px`, height: `${dims.cssH}px` }}
          className="block rounded-sm cursor-crosshair"
          aria-label="Click anywhere on the minimap to walk there"
        />
        {hoverTip && (
          <div
            className={`pointer-events-none absolute left-1.5 right-1.5 z-10 px-1.5 py-0.5 rounded bg-[#0b1220]/95 border border-white/15 shadow-lg flex items-center gap-1.5 text-[9px] font-pixel ${
              hoverTip.y > dims.cssH * 0.5 ? 'top-1.5' : 'bottom-1.5'
            }`}
          >
            <span
              className="w-1.5 h-1.5 rounded-full shrink-0"
              style={{ backgroundColor: hoverTip.dotColor ?? '#94a3b8' }}
            />
            <span className="text-slate-100 truncate">{hoverTip.label}</span>
            {hoverTip.sub && (
              <span className="text-slate-400 truncate ml-auto shrink-0 max-w-[64px]">
                {hoverTip.sub}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Micro Legend */}
      <div className="px-2 py-1 border-t border-white/10 bg-transparent flex items-center justify-between text-[8px] font-pixel text-slate-400">
        <span className="flex items-center gap-1">
          <span className="w-1.5 h-1.5 rounded-full bg-white ring-1 ring-amber-400 inline-block" />
          YOU
        </span>
        <span className="flex items-center gap-1">
          <span className="w-1.5 h-1.5 bg-sky-400 inline-block" />
          LIFT
        </span>
        <span className="flex items-center gap-1.5">
          <span className="flex items-center gap-0.5 text-amber-400">
            <span className="leading-none">▲</span>
            <span className="text-slate-400">UP</span>
          </span>
          <span className="flex items-center gap-0.5 text-sky-400">
            <span className="leading-none">▼</span>
            <span className="text-slate-400">DN</span>
          </span>
        </span>
      </div>
    </div>
  );
};
