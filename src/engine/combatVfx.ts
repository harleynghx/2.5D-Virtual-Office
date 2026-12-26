import type { ActiveProjectile, ActiveSlashEffect, WeaponSpec } from './combat';
import type { SpriteSurface } from './spriteCompiler';

export interface GroundImpactRing {
  x: number;
  y: number;
  startRadius: number;
  endRadius: number;
  color: string;
  glow?: string;
  createdAt: number;
  durationMs: number;
}

let hitFlashCanvas: HTMLCanvasElement | null = null;
let hitFlashCtx: CanvasRenderingContext2D | null = null;

function ensureHitFlashScratch(w: number, h: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} | null {
  if (typeof document === 'undefined') return null;
  if (!hitFlashCanvas) {
    hitFlashCanvas = document.createElement('canvas');
    hitFlashCanvas.width = w;
    hitFlashCanvas.height = h;
    hitFlashCtx = hitFlashCanvas.getContext('2d');
  }
  if (!hitFlashCtx) return null;
  if (hitFlashCanvas.width !== w || hitFlashCanvas.height !== h) {
    hitFlashCanvas.width = w;
    hitFlashCanvas.height = h;
  }
  return { canvas: hitFlashCanvas, ctx: hitFlashCtx };
}

function traceStarPolygon(
  ctx: CanvasRenderingContext2D,
  points: number,
  outerR: number,
  innerR: number,
  rotation: number
): void {
  const total = points * 2;
  ctx.beginPath();
  for (let i = 0; i < total; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = rotation + (i * Math.PI) / points;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

export function drawSlashEffect(
  ctx: CanvasRenderingContext2D,
  slash: ActiveSlashEffect,
  now: number
): void {
  const progress = Math.max(0, Math.min(1, (now - slash.createdAt) / slash.durationMs));
  if (progress >= 1) return;

  const alpha = 1 - progress * progress;

  ctx.save();
  ctx.translate(slash.x, slash.y - 6);
  ctx.globalAlpha = alpha;

  if (slash.weaponId === 'star_smash') {
    // Rotating 5-pointed starfish shockwave + inner starburst + 5 coral/seafoam tip puffs
    const outerR = slash.range * (0.3 + progress * 0.78);
    const innerR = outerR * 0.46;
    const rot = slash.angle * 0.25 + progress * 0.85;

    ctx.fillStyle = 'rgba(244, 114, 182, 0.18)';
    ctx.strokeStyle = slash.color;
    ctx.lineWidth = Math.max(2, 6 - progress * 3.5);
    ctx.lineJoin = 'round';
    traceStarPolygon(ctx, 5, outerR, innerR, rot);
    ctx.fill();
    ctx.stroke();

    // Inner bright yellow starburst
    ctx.strokeStyle = slash.glow;
    ctx.lineWidth = Math.max(1.4, 3 - progress * 1.6);
    traceStarPolygon(ctx, 5, outerR * 0.62, innerR * 0.52, rot + Math.PI / 5);
    ctx.stroke();

    // 5 coral/seafoam dust puffs blooming out from the star tips
    const puffR = Math.max(1.2, 4.5 - progress * 3);
    const tipDist = outerR * (0.94 + progress * 0.18);
    for (let i = 0; i < 5; i++) {
      const a = rot + (i * Math.PI * 2) / 5;
      const px = Math.cos(a) * tipDist;
      const py = Math.sin(a) * tipDist;
      ctx.fillStyle = i % 2 === 0 ? '#f9a8d4' : '#67e8f9';
      ctx.beginPath();
      ctx.arc(px, py, puffR, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (slash.kind === 'shockwave') {
    // Hulk Smash expanding shockwave + fractured radial spikes
    const r = slash.range * (0.25 + progress * 0.85);

    ctx.strokeStyle = slash.glow;
    ctx.globalAlpha = alpha * 0.35;
    ctx.lineWidth = Math.max(3, 11 - progress * 6);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.globalAlpha = alpha;
    ctx.strokeStyle = slash.color;
    ctx.lineWidth = Math.max(2, 5.5 - progress * 3.5);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = slash.glow;
    ctx.lineWidth = Math.max(1.2, 2.5 - progress * 1.2);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.68, 0, Math.PI * 2);
    ctx.stroke();

    // Radial ground fracture lines
    ctx.strokeStyle = slash.glow;
    ctx.globalAlpha = alpha * 0.65;
    ctx.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + 0.25;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * (r * 0.55), Math.sin(a) * (r * 0.55));
      ctx.lineTo(Math.cos(a) * (r * 1.06), Math.sin(a) * (r * 1.06));
      ctx.stroke();
    }
  } else {
    // Regular melee arc (fists & lightsabers) with layered glow instead of expensive shadowBlur
    const halfArc = slash.arcRad / 2;
    const radius = slash.range * (0.85 + progress * 0.15);
    const startA = slash.angle - halfArc;
    const endA = slash.angle + halfArc;
    const isFists = slash.weaponId === 'fists';
    const taper = 1 - progress * 0.35;

    ctx.lineCap = 'round';

    // Trailing inner echo arc
    ctx.globalAlpha = alpha * 0.3;
    ctx.strokeStyle = slash.glow;
    ctx.lineWidth = Math.max(2, (isFists ? 4 : 6) * taper);
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.78, startA + 0.12, endA - 0.12);
    ctx.stroke();

    // Wide translucent outer glow
    ctx.globalAlpha = alpha * 0.38;
    ctx.strokeStyle = slash.glow;
    ctx.lineWidth = Math.max(4, (isFists ? 9 : 14) * taper);
    ctx.beginPath();
    ctx.arc(0, 0, radius, startA, endA);
    ctx.stroke();

    // Primary color arc
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = slash.color;
    ctx.lineWidth = Math.max(2.5, (isFists ? 5 : 8) * taper);
    ctx.beginPath();
    ctx.arc(0, 0, radius, startA, endA);
    ctx.stroke();

    // Bright white hot core
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(1.2, 2.5 * taper);
    ctx.beginPath();
    ctx.arc(0, 0, radius, startA + 0.08, endA - 0.08);
    ctx.stroke();
  }

  ctx.restore();
}

export function drawProjectileEffect(
  ctx: CanvasRenderingContext2D,
  proj: ActiveProjectile,
  now: number
): void {
  ctx.save();

  if (proj.weaponId === 'bubble_wand') {
    const moveAng = Math.atan2(proj.vy, proj.vx);
    const wobble = Math.sin(proj.travelled * 0.06 + now * 0.008) * 2.6;
    const perpX = -Math.sin(moveAng) * wobble;
    const perpY = Math.cos(moveAng) * wobble;
    const bx = proj.x + perpX;
    const by = proj.y - 6 + perpY;

    // Two tiny trailing mini-bubbles
    const dirX = Math.cos(moveAng);
    const dirY = Math.sin(moveAng);
    for (let i = 1; i <= 2; i++) {
      const tx = bx - dirX * (i * 8.5) + Math.sin(now * 0.015 + i * 2) * 1.6;
      const ty = by - dirY * (i * 8.5) + Math.cos(now * 0.015 + i * 2) * 1.6;
      const tr = i === 1 ? 2.4 : 1.5;
      ctx.fillStyle = i === 1 ? 'rgba(103, 232, 249, 0.35)' : 'rgba(249, 168, 212, 0.35)';
      ctx.beginPath();
      ctx.arc(tx, ty, tr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = i === 1 ? 'rgba(103, 232, 249, 0.75)' : 'rgba(249, 168, 212, 0.75)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }

    // Main translucent iridescent soap bubble
    ctx.translate(bx, by);
    const r = 6.5 + Math.sin(now * 0.018 + proj.travelled * 0.05) * 0.55;

    ctx.fillStyle = 'rgba(103, 232, 249, 0.24)';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    // Iridescent cyan top-left rim
    ctx.strokeStyle = '#67e8f9';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, r, Math.PI * 0.82, Math.PI * 1.92);
    ctx.stroke();

    // Iridescent pink bottom-right rim
    ctx.strokeStyle = '#f9a8d4';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, r, -Math.PI * 0.08, Math.PI * 0.82);
    ctx.stroke();

    // Faint golden inner sheen
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, r - 1.8, Math.PI * 0.15, Math.PI * 0.65);
    ctx.stroke();

    // Crisp 2x2 white glint + secondary sparkle
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-3.4, -3.6, 2.2, 2.2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.fillRect(2, 2, 1.4, 1.4);

    ctx.restore();
    return;
  }

  ctx.translate(proj.x, proj.y - 6);

  if (proj.weaponId === 'blaster') {
    ctx.rotate(Math.atan2(proj.vy, proj.vx));
    ctx.fillStyle = 'rgba(239, 68, 68, 0.34)';
    ctx.fillRect(-13, -4.5, 26, 9);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(-10, -2.5, 20, 5);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-6, -1, 12, 2);
  } else if (proj.weaponId === 'cap_shield') {
    ctx.rotate(proj.spin);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.32)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 10.5, 0, Math.PI * 1.3);
    ctx.stroke();

    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2563eb';
    ctx.beginPath();
    ctx.arc(0, 0, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-1, -1, 2, 2);
  } else if (proj.weaponId === 'batarang') {
    ctx.rotate(proj.spin);
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.28)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 9.5, 0, Math.PI * 1.4);
    ctx.stroke();

    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(-8.5, -4);
    ctx.lineTo(0, 1);
    ctx.lineTo(8.5, -4);
    ctx.lineTo(5.5, 4);
    ctx.lineTo(0, 2);
    ctx.lineTo(-5.5, 4);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  } else {
    // Web-shooter silk strand + glob
    const moveAng = Math.atan2(proj.vy, proj.vx);
    const strandLen = Math.min(28, proj.travelled);
    if (strandLen > 2) {
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-Math.cos(moveAng) * strandLen, -Math.sin(moveAng) * strandLen);
      ctx.stroke();
    }

    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Subtle silk cross detail
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.7)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(-3, -2);
    ctx.lineTo(3, 2);
    ctx.moveTo(3, -2);
    ctx.lineTo(-3, 2);
    ctx.stroke();
  }

  ctx.restore();
}

export function drawAimTelegraph(
  ctx: CanvasRenderingContext2D,
  me: { x: number; y: number },
  mouseX: number,
  mouseY: number,
  weapon: WeaponSpec,
  oppInRange: boolean
): void {
  const ox = me.x;
  const oy = me.y - 4;
  const dx = mouseX - ox;
  const dy = mouseY - oy;
  const rawDist = Math.hypot(dx, dy);
  const angle = rawDist > 1e-3 ? Math.atan2(dy, dx) : 0;

  const fillColor = oppInRange ? 'rgba(74, 222, 128, 0.16)' : 'rgba(56, 189, 248, 0.08)';
  const strokeColor = oppInRange ? 'rgba(74, 222, 128, 0.45)' : 'rgba(56, 189, 248, 0.24)';
  const lineColor = oppInRange ? 'rgba(74, 222, 128, 0.52)' : 'rgba(148, 163, 184, 0.28)';

  ctx.save();

  if (weapon.kind === 'melee_aoe') {
    // Full AOE range telegraph ring
    ctx.fillStyle = fillColor;
    ctx.beginPath();
    ctx.arc(ox, oy, weapon.range, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = oppInRange ? 2 : 1.4;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    ctx.arc(ox, oy, weapon.range, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  } else if (weapon.kind === 'melee') {
    const halfArc = (weapon.arcRad ?? Math.PI * 0.7) / 2;
    ctx.fillStyle = fillColor;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.arc(ox, oy, weapon.range, angle - halfArc, angle + halfArc);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = oppInRange ? 2 : 1.4;
    ctx.beginPath();
    ctx.arc(ox, oy, weapon.range, angle - halfArc, angle + halfArc);
    ctx.stroke();
  }

  // Subtle dotted aim line clamped to weapon range
  const lineLen = Math.min(weapon.range, Math.max(22, rawDist));
  const tipX = ox + Math.cos(angle) * lineLen;
  const tipY = oy + Math.sin(angle) * lineLen;

  ctx.strokeStyle = lineColor;
  ctx.lineWidth = oppInRange ? 1.6 : 1.2;
  ctx.setLineDash([4, 5]);
  ctx.beginPath();
  ctx.moveTo(ox + Math.cos(angle) * 14, oy + Math.sin(angle) * 14);
  ctx.lineTo(tipX, tipY);
  ctx.stroke();
  ctx.setLineDash([]);

  // Small reticle pip at clamped aim point
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(tipX, tipY, oppInRange ? 5.5 : 4, 0, Math.PI * 2);
  ctx.stroke();

  if (weapon.kind === 'projectile' || weapon.kind === 'boomerang') {
    // Faint max-range tick mark along aim ray
    const maxX = ox + Math.cos(angle) * weapon.range;
    const maxY = oy + Math.sin(angle) * weapon.range;
    const px = -Math.sin(angle) * 4;
    const py = Math.cos(angle) * 4;
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(maxX - px, maxY - py);
    ctx.lineTo(maxX + px, maxY + py);
    ctx.stroke();
  }

  ctx.restore();
}

export function drawSilhouetteHitFlash(
  ctx: CanvasRenderingContext2D,
  sprite: SpriteSurface | CanvasImageSource,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  progress: number
): void {
  const p = Math.max(0, Math.min(1, progress));
  if (p >= 1) return;

  const sw =
    'width' in sprite && typeof sprite.width === 'number' && sprite.width > 0 ? sprite.width : 24;
  const sh =
    'height' in sprite && typeof sprite.height === 'number' && sprite.height > 0
      ? sprite.height
      : 32;

  const scratch = ensureHitFlashScratch(sw, sh);
  if (!scratch) return;

  const { canvas: sc, ctx: sctx } = scratch;
  sctx.save();
  sctx.globalCompositeOperation = 'source-over';
  sctx.clearRect(0, 0, sw, sh);
  sctx.imageSmoothingEnabled = false;
  sctx.drawImage(sprite as CanvasImageSource, 0, 0, sw, sh);

  sctx.globalCompositeOperation = 'source-in';
  // Crisp white hit-confirm flash for first 35%, transitioning to red silhouette fade
  const isWhitePhase = p < 0.35;
  sctx.fillStyle = isWhitePhase ? '#ffffff' : '#ff4d4d';
  sctx.fillRect(0, 0, sw, sh);
  sctx.restore();

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = isWhitePhase ? 0.88 : 0.72 * (1 - (p - 0.35) / 0.65);
  ctx.drawImage(sc, dx, dy, dw, dh);
  ctx.restore();
}

export function drawUnderfootCooldownRing(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  cdPct: number,
  now: number
): void {
  const pct = Math.max(0, Math.min(1, cdPct));
  const rx = 22;
  const ry = 11;
  const cy = y + 3;

  ctx.save();

  // Faint ground track ring
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(x, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.stroke();

  if (pct >= 1) {
    const pulse = 0.38 + 0.24 * Math.sin(now * 0.008);
    ctx.strokeStyle = `rgba(56, 189, 248, ${pulse.toFixed(3)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(x, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (pct > 0.01) {
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.ellipse(x, cy, rx, ry, 0, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct);
    ctx.stroke();
  }

  ctx.restore();
}

export function drawSlowEffect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  now: number
): void {
  ctx.save();

  const pulse = 0.55 + 0.25 * Math.sin(now * 0.012);
  const cy = y + 3;

  // Dashed icy-cyan / web snare ring around feet
  ctx.strokeStyle = `rgba(103, 232, 249, ${pulse.toFixed(3)})`;
  ctx.lineWidth = 1.8;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.ellipse(x, cy, 18, 9, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Orbiting pixel snare beads (web/bubble wrap cue)
  for (let i = 0; i < 4; i++) {
    const a = now * 0.004 + (i * Math.PI) / 2;
    const bx = x + Math.cos(a) * 16;
    const by = cy + Math.sin(a) * 7.5;
    ctx.fillStyle = i % 2 === 0 ? '#f8fafc' : '#67e8f9';
    ctx.fillRect(Math.round(bx - 1.5), Math.round(by - 1.5), 3, 3);
  }

  // Crisp SLOW badge below feet
  const badgeW = 34;
  const badgeH = 12;
  const bx = Math.round(x - badgeW / 2);
  const by = Math.round(y + 13);
  ctx.fillStyle = 'rgba(9, 14, 24, 0.85)';
  ctx.fillRect(bx, by, badgeW, badgeH);
  ctx.strokeStyle = 'rgba(103, 232, 249, 0.7)';
  ctx.lineWidth = 1;
  ctx.strokeRect(bx + 0.5, by + 0.5, badgeW - 1, badgeH - 1);
  ctx.font = 'bold 8px ui-monospace, SFMono-Regular, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#67e8f9';
  ctx.fillText('SLOW', x, by + 6.5);

  ctx.restore();
}

export function drawImpactRing(
  ctx: CanvasRenderingContext2D,
  ring: GroundImpactRing,
  now: number
): void {
  const progress = Math.max(0, Math.min(1, (now - ring.createdAt) / ring.durationMs));
  if (progress >= 1) return;

  const r = ring.startRadius + (ring.endRadius - ring.startRadius) * progress;
  const alpha = 1 - progress * progress;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = ring.color;
  ctx.lineWidth = Math.max(1.2, 3 - progress * 2);
  ctx.beginPath();
  ctx.arc(ring.x, ring.y, r, 0, Math.PI * 2);
  ctx.stroke();

  if (ring.glow) {
    ctx.globalAlpha = alpha * 0.6;
    ctx.strokeStyle = ring.glow;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, r * 0.72, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}
