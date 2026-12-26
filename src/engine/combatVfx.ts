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

export type ArenaDecalKind =
  | 'cracked_earth'
  | 'starfish_splash'
  | 'emp_scorch'
  | 'arcane_rune'
  | 'laser_burn'
  | 'bubble_puddle'
  | 'web_splat';

export interface ArenaDecal {
  x: number;
  y: number;
  kind: ArenaDecalKind;
  color: string;
  glow?: string;
  radius: number;
  rotation: number;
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

function drawTaperedCrescent(
  ctx: CanvasRenderingContext2D,
  radius: number,
  tailAngle: number,
  headAngle: number,
  maxThickness: number,
  fillStyle: string,
  segments = 14
): void {
  ctx.beginPath();
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const a = tailAngle + (headAngle - tailAngle) * t;
    // Bulge toward the leading blade edge, taper cleanly to a razor point at tail
    const w = maxThickness * Math.sin(Math.pow(t, 0.72) * Math.PI * 0.85);
    const r = radius + w * 0.45;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  for (let i = segments; i >= 0; i--) {
    const t = i / segments;
    const a = tailAngle + (headAngle - tailAngle) * t;
    const w = maxThickness * Math.sin(Math.pow(t, 0.72) * Math.PI * 0.85);
    const r = Math.max(4, radius - w * 0.55);
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fillStyle = fillStyle;
  ctx.fill();
}

function drawFourPointGlint(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  outerR: number,
  color: string
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  traceStarPolygon(ctx, 4, outerR, outerR * 0.24, Math.PI / 4);
  ctx.fill();
  ctx.restore();
}

function drawElectricArc(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  jitter: number,
  seed: number,
  segments = 4
): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.max(1, Math.hypot(dx, dy));
  const nx = -dy / len;
  const ny = dx / len;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  for (let i = 1; i < segments; i++) {
    const t = i / segments;
    const off = Math.sin(seed * 12.7 + i * 5.3) * jitter;
    ctx.lineTo(x1 + dx * t + nx * off, y1 + dy * t + ny * off);
  }
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

export function drawSlashEffect(
  ctx: CanvasRenderingContext2D,
  slash: ActiveSlashEffect,
  now: number
): void {
  const progress = Math.max(0, Math.min(1, (now - slash.createdAt) / slash.durationMs));
  if (progress >= 1) return;

  // 4-frame stepped progression gives crisp pixel-action punch
  const frameIdx = Math.min(3, Math.floor(progress * 4));
  const stepped = (frameIdx + 0.5) / 4;
  const alpha = 1 - progress * progress;
  const flip = slash.combo === 1 ? -1 : 1;

  ctx.save();
  ctx.translate(slash.x, slash.y - 6);
  ctx.globalAlpha = alpha;

  if (slash.weaponId === 'star_smash') {
    // Rotating 5-pointed starfish shockwave + inner starburst + 5 coral/seafoam tip puffs
    const outerR = slash.range * (0.3 + progress * 0.78);
    const innerR = outerR * 0.46;
    const rot = slash.angle * 0.25 + flip * progress * 0.9;

    ctx.fillStyle = 'rgba(244, 114, 182, 0.2)';
    ctx.strokeStyle = slash.color;
    ctx.lineWidth = Math.max(2, 6 - progress * 3.5);
    ctx.lineJoin = 'round';
    traceStarPolygon(ctx, 5, outerR, innerR, rot);
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = slash.glow;
    ctx.lineWidth = Math.max(1.4, 3 - progress * 1.6);
    traceStarPolygon(ctx, 5, outerR * 0.62, innerR * 0.52, rot + Math.PI / 5);
    ctx.stroke();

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
  } else if (slash.weaponId === 'plasma_hammer') {
    // Crackling cyan/yellow EMP lightning rings + radial discharge bolts
    const r = slash.range * (0.28 + progress * 0.8);
    const pulseSeed = frameIdx * 3.7 + slash.angle;

    ctx.globalAlpha = alpha * 0.25;
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
    ctx.fill();

    // Outer cyan EMP wave
    ctx.globalAlpha = alpha * 0.85;
    ctx.strokeStyle = slash.color;
    ctx.lineWidth = Math.max(2, 6 - progress * 4);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    // Inner crackling yellow ring
    ctx.strokeStyle = slash.glow;
    ctx.lineWidth = Math.max(1.4, 3.2 - progress * 2);
    ctx.beginPath();
    for (let i = 0; i <= 16; i++) {
      const a = (i / 16) * Math.PI * 2 + pulseSeed * 0.2;
      const jitter = Math.sin(i * 4.3 + pulseSeed * 5) * (4 * (1 - progress * 0.5));
      const rr = r * 0.68 + jitter;
      if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
      else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    ctx.closePath();
    ctx.stroke();

    // 6 jagged lightning arcs jumping outward from core
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + frameIdx * 0.35;
      const sx = Math.cos(a) * (r * 0.24);
      const sy = Math.sin(a) * (r * 0.24);
      const ex = Math.cos(a) * (r * 1.06);
      const ey = Math.sin(a) * (r * 1.06);
      ctx.strokeStyle = i % 2 === 0 ? '#fde047' : '#e0f2fe';
      ctx.lineWidth = i % 2 === 0 ? 2 : 1.5;
      drawElectricArc(ctx, sx, sy, ex, ey, 6, pulseSeed + i * 2.1, 4);
    }

    drawFourPointGlint(ctx, 0, 0, (1 - progress * 0.5) * 14, '#fef9c3');
  } else if (slash.kind === 'shockwave') {
    // Hulk Smash expanding earth shockwave + fractured radial spikes + debris chunks
    const r = slash.range * (0.25 + progress * 0.85);

    ctx.strokeStyle = slash.glow;
    ctx.globalAlpha = alpha * 0.35;
    ctx.lineWidth = Math.max(3, 12 - progress * 6.5);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.globalAlpha = alpha;
    ctx.strokeStyle = slash.color;
    ctx.lineWidth = Math.max(2, 6 - progress * 3.5);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = slash.glow;
    ctx.lineWidth = Math.max(1.2, 2.8 - progress * 1.2);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.68, 0, Math.PI * 2);
    ctx.stroke();

    // Jagged earth fracture rays + dark rubble chips
    ctx.globalAlpha = alpha * 0.72;
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + 0.25;
      ctx.strokeStyle = i % 2 === 0 ? slash.glow : '#14532d';
      ctx.lineWidth = 2.2;
      drawElectricArc(
        ctx,
        Math.cos(a) * (r * 0.45),
        Math.sin(a) * (r * 0.45),
        Math.cos(a) * (r * 1.08),
        Math.sin(a) * (r * 1.08),
        3.5,
        i * 1.7 + 0.4,
        3
      );
      const rx = Math.cos(a + 0.12) * (r * 0.9);
      const ry = Math.sin(a + 0.12) * (r * 0.9);
      ctx.fillStyle = '#334155';
      ctx.fillRect(Math.round(rx - 2), Math.round(ry - 2), 4, 4);
    }
  } else {
    // 4-frame tapered crescent melee arc with CW/CCW combo flip
    const halfArc = slash.arcRad / 2;
    const radius = slash.range * (0.82 + stepped * 0.18);
    const fullTail = slash.angle - flip * halfArc;
    const fullHead = slash.angle + flip * halfArc;
    const headFrac = Math.min(1, 0.36 + stepped * 0.72);
    const tailFrac = Math.max(0, (progress - 0.18) * 0.68);
    const tailA = fullTail + (fullHead - fullTail) * tailFrac;
    const headA = fullTail + (fullHead - fullTail) * headFrac;
    const taper = 1 - progress * 0.32;
    const isFists = slash.weaponId === 'fists';
    const isSword = slash.weaponId === 'pixel_sword';
    const isSaber =
      slash.weaponId === 'saber_red' ||
      slash.weaponId === 'saber_blue' ||
      slash.weaponId === 'saber_green';

    if (isSaber) {
      // Two glowing afterimage trails behind primary blade sweep
      for (let e = 2; e >= 1; e--) {
        const echoTail = fullTail + (fullHead - fullTail) * Math.max(0, tailFrac - e * 0.08);
        const echoHead = fullTail + (fullHead - fullTail) * Math.max(0.15, headFrac - e * 0.12);
        ctx.globalAlpha = alpha * (e === 1 ? 0.28 : 0.14);
        drawTaperedCrescent(ctx, radius * (1 - e * 0.08), echoTail, echoHead, 10 * taper, slash.glow);
      }

      // Outer lightsaber aura crescent
      ctx.globalAlpha = alpha * 0.45;
      drawTaperedCrescent(ctx, radius, tailA, headA, 18 * taper, slash.glow);
      // Saturated blade core
      ctx.globalAlpha = alpha;
      drawTaperedCrescent(ctx, radius, tailA, headA, 11 * taper, slash.color);
      // White hot plasma core
      drawTaperedCrescent(ctx, radius, tailA + (headA - tailA) * 0.1, headA, 4.5 * taper, '#ffffff');
    } else if (isSword) {
      // Stepped metallic glint ribbon
      ctx.globalAlpha = alpha * 0.28;
      drawTaperedCrescent(ctx, radius * 0.84, fullTail, headA, 9 * taper, slash.glow);
      ctx.globalAlpha = alpha * 0.92;
      drawTaperedCrescent(ctx, radius, tailA, headA, 14 * taper, slash.color);
      ctx.globalAlpha = alpha;
      drawTaperedCrescent(ctx, radius + 2, tailA + (headA - tailA) * 0.2, headA, 4.8 * taper, '#ffffff');

      // Sharp metallic sky-blue glint star at the leading edge
      const tipX = Math.cos(headA) * (radius + 2);
      const tipY = Math.sin(headA) * (radius + 2);
      drawFourPointGlint(ctx, tipX, tipY, (1 - progress * 0.45) * 9.5, '#e0f2fe');
      drawFourPointGlint(ctx, tipX, tipY, (1 - progress * 0.45) * 4.5, '#ffffff');
    } else if (isFists) {
      // Snappy tapered punch arc + kinetic impact streaks
      ctx.globalAlpha = alpha * 0.35;
      drawTaperedCrescent(ctx, radius * 0.86, tailA, headA, 10 * taper, slash.glow);
      ctx.globalAlpha = alpha * 0.95;
      drawTaperedCrescent(ctx, radius, tailA, headA, 6.5 * taper, slash.color);

      const impactX = Math.cos(slash.angle) * (radius + 4);
      const impactY = Math.sin(slash.angle) * (radius + 4);
      drawFourPointGlint(ctx, impactX, impactY, (1 - progress * 0.4) * 7, '#fde047');
    } else {
      ctx.globalAlpha = alpha * 0.36;
      drawTaperedCrescent(ctx, radius * 0.82, tailA, headA, 10 * taper, slash.glow);
      ctx.globalAlpha = alpha;
      drawTaperedCrescent(ctx, radius, tailA, headA, 12 * taper, slash.color);
      drawTaperedCrescent(ctx, radius, tailA + (headA - tailA) * 0.14, headA, 4 * taper, '#ffffff');
    }
  }

  ctx.restore();
}

function drawProjectileTrail(
  ctx: CanvasRenderingContext2D,
  proj: ActiveProjectile
): void {
  const trail = proj.trail;
  if (!trail || trail.length < 2) return;

  const isBubble = proj.weaponId === 'bubble_wand';
  const isShuriken = proj.weaponId === 'shuriken';
  const isArcane = proj.weaponId === 'arcane_staff';
  const isBow = proj.weaponId === 'pixel_bow';

  ctx.save();
  if (isBubble) {
    for (let i = 0; i < trail.length - 1; i++) {
      const pt = trail[i];
      const t = (i + 1) / trail.length;
      ctx.globalAlpha = t * 0.38;
      ctx.fillStyle = i % 2 === 0 ? '#67e8f9' : '#f9a8d4';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y - 6, 1.4 + t * 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    return;
  }

  for (let i = 1; i < trail.length; i++) {
    const a = trail[i - 1];
    const b = trail[i];
    const t = i / (trail.length - 1);
    ctx.globalAlpha = t * (isShuriken || isBow ? 0.58 : 0.42);
    ctx.strokeStyle = isArcane
      ? i % 2 === 0
        ? '#a855f7'
        : '#e9d5ff'
      : proj.weaponId === 'cap_shield'
      ? '#60a5fa'
      : proj.color;
    ctx.lineWidth = (isBow ? 2.4 : isArcane ? 5.2 : isShuriken ? 3.2 : 3.8) * t;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y - 6);
    ctx.lineTo(b.x, b.y - 6);
    ctx.stroke();

    if (isArcane && i % 2 === 0) {
      ctx.fillStyle = '#f3e8ff';
      ctx.fillRect(Math.round(b.x - 1.5), Math.round(b.y - 7.5), 3, 3);
    }
  }
  ctx.restore();
}

export function drawProjectileEffect(
  ctx: CanvasRenderingContext2D,
  proj: ActiveProjectile,
  now: number
): void {
  drawProjectileTrail(ctx, proj);

  ctx.save();

  if (proj.weaponId === 'bubble_wand') {
    const moveAng = Math.atan2(proj.vy, proj.vx);
    const wobble = Math.sin(proj.travelled * 0.06 + now * 0.008) * 2.6;
    const perpX = -Math.sin(moveAng) * wobble;
    const perpY = Math.cos(moveAng) * wobble;
    const bx = proj.x + perpX;
    const by = proj.y - 6 + perpY;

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

    ctx.translate(bx, by);
    const r = 6.5 + Math.sin(now * 0.018 + proj.travelled * 0.05) * 0.55;

    ctx.fillStyle = 'rgba(103, 232, 249, 0.24)';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#67e8f9';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, r, Math.PI * 0.82, Math.PI * 1.92);
    ctx.stroke();

    ctx.strokeStyle = '#f9a8d4';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, r, -Math.PI * 0.08, Math.PI * 0.82);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(253, 224, 71, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, r - 1.8, Math.PI * 0.15, Math.PI * 0.65);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-3.4, -3.6, 2.2, 2.2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
    ctx.fillRect(2, 2, 1.4, 1.4);

    ctx.restore();
    return;
  }

  ctx.translate(proj.x, proj.y - 6);

  if (proj.weaponId === 'shuriken') {
    // Spinning 4-blade neon cyan pixel throwing star
    ctx.rotate(proj.spin * 1.65);
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.4)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 9.5, 0, Math.PI * 1.5);
    ctx.stroke();

    traceStarPolygon(ctx, 4, 9.5, 3, 0);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    traceStarPolygon(ctx, 4, 6.2, 2, 0);
    ctx.fillStyle = '#a5f3fc';
    ctx.fill();

    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(0, 0, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-0.8, -0.8, 1.6, 1.6);
  } else if (proj.weaponId === 'arcane_staff') {
    // Pulsing violet rune orb + rotating arcane halo + 3 orbiting sparks
    const pulse = 1 + Math.sin(now * 0.02 + proj.travelled * 0.08) * 0.14;
    const r = 6.5 * pulse;

    ctx.fillStyle = 'rgba(168, 85, 247, 0.28)';
    ctx.beginPath();
    ctx.arc(0, 0, r + 4.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.rotate(proj.spin * 0.45);
    ctx.strokeStyle = 'rgba(233, 213, 255, 0.8)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.arc(0, 0, r + 2.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    ctx.fillStyle = '#7e22ce';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c084fc';
    ctx.beginPath();
    ctx.arc(-1, -1, r * 0.68, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-1.6, -1.6, r * 0.34, 0, Math.PI * 2);
    ctx.fill();

    for (let i = 0; i < 3; i++) {
      const a = now * 0.012 + (i * Math.PI * 2) / 3;
      const sx = Math.cos(a) * (r + 5);
      const sy = Math.sin(a) * (r + 5);
      ctx.fillStyle = i === 0 ? '#fde047' : '#e9d5ff';
      ctx.fillRect(Math.round(sx - 1.5), Math.round(sy - 1.5), 3, 3);
    }
  } else if (proj.weaponId === 'pixel_bow') {
    // Crisp glowing emerald arrow with shaft, broadhead tip, and feathered fletching
    ctx.rotate(Math.atan2(proj.vy, proj.vx));
    // Soft green motion halo
    ctx.fillStyle = 'rgba(74, 222, 128, 0.25)';
    ctx.fillRect(-13, -3.5, 25, 7);
    // Wooden/emerald shaft
    ctx.fillStyle = '#78350f';
    ctx.fillRect(-11, -1, 18, 2);
    ctx.fillStyle = '#bbf7d0';
    ctx.fillRect(-8, -0.5, 13, 1);
    // Fletching feathers
    ctx.fillStyle = '#4ade80';
    ctx.fillRect(-12, -3.5, 4, 2.5);
    ctx.fillRect(-12, 1, 4, 2.5);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(-11, -2.5, 2, 1);
    ctx.fillRect(-11, 1.5, 2, 1);
    // Glowing arrowhead
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(5, -4);
    ctx.lineTo(6.5, 0);
    ctx.lineTo(5, 4);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(7, -1, 3, 2);
  } else if (proj.weaponId === 'blaster') {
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

export function drawArenaDecal(
  ctx: CanvasRenderingContext2D,
  decal: ArenaDecal,
  now: number
): void {
  const duration = decal.durationMs > 0 ? decal.durationMs : 1800;
  const progress = Math.max(0, Math.min(1, (now - decal.createdAt) / duration));
  if (progress >= 1) return;

  // Hold full clarity briefly, then fade cleanly out
  const alpha = progress < 0.25 ? 1 : 1 - Math.pow((progress - 0.25) / 0.75, 1.4);

  ctx.save();
  ctx.translate(decal.x, decal.y);
  ctx.rotate(decal.rotation);
  ctx.globalAlpha = alpha;

  const r = decal.radius;

  switch (decal.kind) {
    case 'cracked_earth': {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.42)';
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.72, r * 0.48, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#090f1d';
      ctx.lineWidth = 2.2;
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3 + 0.15;
        drawElectricArc(
          ctx,
          Math.cos(a) * (r * 0.14),
          Math.sin(a) * (r * 0.1),
          Math.cos(a) * r,
          Math.sin(a) * (r * 0.68),
          3.2,
          i * 2.3,
          3
        );
      }

      ctx.strokeStyle = 'rgba(74, 222, 128, 0.35)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.56, r * 0.38, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
    case 'starfish_splash': {
      ctx.fillStyle = 'rgba(244, 114, 182, 0.22)';
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.45)';
      ctx.lineWidth = 1.6;
      traceStarPolygon(ctx, 5, r, r * 0.45, 0);
      ctx.fill();
      ctx.stroke();

      for (let i = 0; i < 5; i++) {
        const a = (i * Math.PI * 2) / 5;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(249, 168, 212, 0.55)' : 'rgba(103, 232, 249, 0.55)';
        ctx.fillRect(
          Math.round(Math.cos(a) * (r * 0.92) - 2),
          Math.round(Math.sin(a) * (r * 0.92) - 2),
          4,
          4
        );
      }
      break;
    }
    case 'emp_scorch': {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.5)';
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.85, r * 0.56, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.72, r * 0.48, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(253, 224, 71, 0.65)';
      ctx.lineWidth = 1.3;
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 + 0.35;
        drawElectricArc(
          ctx,
          Math.cos(a) * (r * 0.18),
          Math.sin(a) * (r * 0.12),
          Math.cos(a) * (r * 0.95),
          Math.sin(a) * (r * 0.62),
          3.4,
          i * 3.1 + 1,
          3
        );
      }
      break;
    }
    case 'arcane_rune': {
      ctx.strokeStyle = 'rgba(168, 85, 247, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(0, 0, r, r * 0.65, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(233, 213, 255, 0.55)';
      ctx.lineWidth = 1.1;
      traceStarPolygon(ctx, 4, r * 0.68, r * 0.34, Math.PI / 4);
      ctx.stroke();

      ctx.fillStyle = 'rgba(233, 213, 255, 0.35)';
      ctx.beginPath();
      ctx.arc(0, 0, 3, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'laser_burn': {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.52)';
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.72, r * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = decal.color;
      ctx.globalAlpha = alpha * 0.35;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.42, r * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'bubble_puddle': {
      ctx.fillStyle = 'rgba(103, 232, 249, 0.24)';
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.85, r * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(249, 168, 212, 0.5)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.85, r * 0.5, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.48)';
      ctx.fillRect(-Math.round(r * 0.35), -Math.round(r * 0.14), 4, 2);
      ctx.fillRect(Math.round(r * 0.22), Math.round(r * 0.12), 2.5, 2.5);
      break;
    }
    case 'web_splat': {
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.55)';
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a) * r, Math.sin(a) * (r * 0.65));
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.5, r * 0.32, 0, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
  }

  ctx.restore();
}

export function drawDashAfterimage(
  ctx: CanvasRenderingContext2D,
  sprite: SpriteSurface | CanvasImageSource,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
  color: string,
  alpha: number
): void {
  if (alpha <= 0.01) return;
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
  sctx.fillStyle = color;
  sctx.fillRect(0, 0, sw, sh);
  sctx.restore();

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
  ctx.drawImage(sc, dx, dy, dw, dh);
  ctx.restore();
}

