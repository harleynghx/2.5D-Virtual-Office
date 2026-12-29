import type { AvatarConfig, AvatarSkin } from '../types/avatar';
import type { WeaponId } from '../types/realtime';
import { shadeHex } from './spriteCompiler';

export interface FirstPersonHandPalette {
  sleeve: string;
  sleeveDark: string;
  hand: string;
  handLight: string;
  cuff: string;
  chunky?: boolean;
  porous?: boolean;
  webShooter?: boolean;
}

export function getFirstPersonHandPalette(avatar: AvatarConfig): FirstPersonHandPalette {
  const skin: AvatarSkin = avatar.skin ?? 'none';
  switch (skin) {
    case 'captain_america':
      return {
        sleeve: '#2563eb',
        sleeveDark: '#1d4ed8',
        hand: '#dc2626',
        handLight: '#ef4444',
        cuff: '#f8fafc',
      };
    case 'spider_man':
      return {
        sleeve: '#2563eb',
        sleeveDark: '#1d4ed8',
        hand: '#ef4444',
        handLight: '#fca5a5',
        cuff: '#94a3b8',
        webShooter: true,
      };
    case 'hulk':
      return {
        sleeve: '#16a34a',
        sleeveDark: '#15803d',
        hand: '#22c55e',
        handLight: '#4ade80',
        cuff: '#15803d',
        chunky: true,
      };
    case 'batman':
      return {
        sleeve: '#334155',
        sleeveDark: '#1e293b',
        hand: '#0f172a',
        handLight: '#334155',
        cuff: '#facc15',
      };
    case 'darth_vader':
      return {
        sleeve: '#1e293b',
        sleeveDark: '#0f172a',
        hand: '#0f172a',
        handLight: '#334155',
        cuff: '#475569',
      };
    case 'luke_skywalker':
      return {
        sleeve: '#d6c7a9',
        sleeveDark: '#b8a686',
        hand: '#fed7aa',
        handLight: '#ffedd5',
        cuff: '#e7dec8',
      };
    case 'yoda':
      return {
        sleeve: '#78350f',
        sleeveDark: '#5c280b',
        hand: '#4ade80',
        handLight: '#86efac',
        cuff: '#92400e',
      };
    case 'stormtrooper':
      return {
        sleeve: '#e2e8f0',
        sleeveDark: '#cbd5e1',
        hand: '#0f172a',
        handLight: '#334155',
        cuff: '#f8fafc',
      };
    case 'spongebob':
      return {
        sleeve: '#fff8e7',
        sleeveDark: '#e5ddc5',
        hand: '#f5d85c',
        handLight: '#ffeaa0',
        cuff: '#fff8e7',
        porous: true,
      };
    case 'patrick_star':
      return {
        sleeve: '#f5a0ab',
        sleeveDark: '#bb637e',
        hand: '#f5a0ab',
        handLight: '#ffc1c6',
        cuff: '#bb637e',
      };
    case 'pikachu':
      return {
        sleeve: '#e99422',
        sleeveDark: '#916048',
        hand: '#fbe24e',
        handLight: '#fef08a',
        cuff: '#ef5b68',
      };
    case 'dr_doom':
      return {
        sleeve: '#15803d',
        sleeveDark: '#14532d',
        hand: '#94a3b8',
        handLight: '#cbd5e1',
        cuff: '#eab308',
      };
    case 'none':
    default: {
      const outfit = avatar.outfitColor || '#3b82f6';
      const skinCol = avatar.skinColor || '#f2c19b';
      return {
        sleeve: shadeHex(outfit, -0.14),
        sleeveDark: shadeHex(outfit, -0.28),
        hand: skinCol,
        handLight: shadeHex(skinCol, 0.12),
        cuff: outfit,
      };
    }
  }
}

export interface DrawFirstPersonHandsOpts {
  avatar: AvatarConfig;
  weaponId: WeaponId;
  now: number;
  walkTime: number;
  moveBlend: number;
  crouchBlend: number;
  adsBlend: number;
  lookLagX: number;
  lookLagY: number;
  jumpY: number;
  attackProgress: number;
  isAttacking: boolean;
  attackCombo: number;
  weaponVisible: boolean;
  hitFlashing: boolean;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

/** C¹-continuous Hermite smoothstep — zero velocity jump at both endpoints. */
function smoothstep(a: number, b: number, x: number): number {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

/** C¹-continuous wind-up (-0.22) → strike (+1.0) → recovery (0). Always 0 at p=0 and p=1. */
function attackEnvelope(p: number, windup = 0.16, peak = 0.42): number {
  if (p <= 0 || p >= 1) return 0;
  if (p < windup) {
    return -0.22 * smoothstep(0, windup, p);
  }
  if (p < peak) {
    return -0.22 + 1.22 * smoothstep(windup, peak, p);
  }
  return 1 - smoothstep(peak, 1, p);
}

/** Smooth bell curve peaking at 1 in the middle and fading cleanly to 0 at edges. */
function smoothBell(p: number, start: number, peak: number, end: number): number {
  if (p <= start || p >= end) return 0;
  if (p < peak) return smoothstep(start, peak, p);
  return 1 - smoothstep(peak, end, p);
}

function drawRoundedPixelBlock(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  px: number,
  color: string
): void {
  ctx.fillStyle = color;
  ctx.fillRect(x + px, y, w - px * 2, h);
  ctx.fillRect(x, y + px, w, h - px * 2);
}

function drawPixelArmAndFist(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  px: number,
  pal: FirstPersonHandPalette,
  side: 'left' | 'right',
  outline = '#0f172a'
): void {
  const fw = pal.chunky ? 18 : 14;
  const fh = pal.chunky ? 14 : 11;
  const sw = pal.chunky ? 15 : 12;
  const sh = 28;

  const fx = x - (fw * px) / 2;
  const fy = y - (fh * px) / 2;
  const sx = x - (sw * px) / 2 + (side === 'left' ? -px * 2 : px * 2);
  const sy = fy + fh * px - px * 2;

  ctx.fillStyle = outline;
  ctx.fillRect(sx - px, sy, sw * px + px * 2, sh * px);

  ctx.fillStyle = pal.sleeveDark;
  ctx.fillRect(sx, sy, sw * px, sh * px);
  ctx.fillStyle = pal.sleeve;
  ctx.fillRect(sx + (side === 'left' ? px * 2 : px), sy, (sw - 3) * px, sh * px);

  ctx.fillStyle = pal.cuff;
  ctx.fillRect(sx, sy, sw * px, px * 3);

  if (pal.webShooter) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(sx + px * 2, sy + px, (sw - 4) * px, px);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(sx + px * 4, sy + px, px * 2, px);
  }

  drawRoundedPixelBlock(ctx, fx - px, fy - px, fw * px + px * 2, fh * px + px * 2, px, outline);
  drawRoundedPixelBlock(ctx, fx, fy, fw * px, fh * px, px, pal.hand);

  ctx.fillStyle = pal.handLight;
  ctx.fillRect(fx + px * 2, fy + px, (fw - 4) * px, px * 3);

  ctx.fillStyle = pal.sleeveDark;
  ctx.globalAlpha = 0.25;
  ctx.fillRect(fx + px * 4, fy + px * 6, px, px * 3);
  ctx.fillRect(fx + px * 7, fy + px * 6, px, px * 3);
  ctx.fillRect(fx + px * 10, fy + px * 6, px, px * 3);
  ctx.globalAlpha = 1;

  if (pal.porous) {
    ctx.fillStyle = '#d9b342';
    ctx.fillRect(fx + px * 2, fy + px * 7, px * 2, px * 2);
    ctx.fillRect(fx + px * 10, fy + px * 3, px * 2, px * 2);
  }

  const thumbX = side === 'left' ? fx + fw * px - px * 3 : fx - px;
  drawRoundedPixelBlock(ctx, thumbX - px, fy + px * 4 - px, px * 5, px * 6, px, outline);
  drawRoundedPixelBlock(ctx, thumbX, fy + px * 4, px * 3, px * 4, px, pal.handLight);
}

function drawPixelCapShield(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  px: number
): void {
  const grid = 14;
  const x = cx - (grid * px) / 2;
  const y = cy - (grid * px) / 2;
  drawRoundedPixelBlock(ctx, x - px, y - px, (grid + 2) * px, (grid + 2) * px, px * 2, '#0f172a');
  drawRoundedPixelBlock(ctx, x, y, grid * px, grid * px, px * 2, '#dc2626');
  drawRoundedPixelBlock(ctx, x + px * 2, y + px * 2, (grid - 4) * px, (grid - 4) * px, px * 2, '#f8fafc');
  drawRoundedPixelBlock(ctx, x + px * 4, y + px * 4, (grid - 8) * px, (grid - 8) * px, px, '#dc2626');
  ctx.fillStyle = '#2563eb';
  ctx.fillRect(x + px * 5.5, y + px * 5.5, px * 3, px * 3);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(x + px * 6.5, y + px * 6.5, px, px);
}

function drawPixelLightsaber(
  ctx: CanvasRenderingContext2D,
  hx: number,
  hy: number,
  px: number,
  glowColor: string,
  auraColor: string
): void {
  const hiltH = 12 * px;
  const bladeH = 44 * px;
  ctx.fillStyle = auraColor;
  ctx.fillRect(hx - px * 4, hy - bladeH - px * 2, px * 8, bladeH + px * 2);
  ctx.fillStyle = glowColor;
  ctx.fillRect(hx - px * 2, hy - bladeH, px * 4, bladeH);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(hx - px, hy - bladeH + px * 2, px * 2, bladeH - px * 2);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(hx - px * 3, hy - px, px * 6, hiltH + px * 2);
  ctx.fillStyle = '#334155';
  ctx.fillRect(hx - px * 2, hy, px * 4, px * 3);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(hx - px * 2, hy + px * 3, px * 4, hiltH - px * 3);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(hx - px * 2, hy + px * 6, px * 4, px * 2);
  ctx.fillRect(hx - px * 2, hy + px * 9, px * 4, px);
}

function drawSmoothSaberSlashArc(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  color: string,
  attackProgress: number,
  reverse: boolean,
  px: number
): void {
  const alpha = smoothBell(attackProgress, 0.16, 0.36, 0.68);
  if (alpha <= 0.01) return;

  const sweep = smoothstep(0.16, 0.56, attackProgress);
  const startX = reverse ? width * 0.32 : width * 0.68;
  const startY = reverse ? height * 0.64 : height * 0.36;
  const ctrlX = width * 0.5;
  const ctrlY = reverse ? height * 0.52 : height * 0.44;
  const endX = reverse ? width * 0.7 : width * 0.3;
  const endY = reverse ? height * 0.34 : height * 0.66;

  // Sample partial quadratic curve smoothly from start -> sweep
  const sample = (t: number) => {
    const it = 1 - t;
    return {
      x: it * it * startX + 2 * it * t * ctrlX + t * t * endX,
      y: it * it * startY + 2 * it * t * ctrlY + t * t * endY,
    };
  };

  const t0 = Math.max(0, sweep - 0.55);
  const t1 = sweep;
  if (t1 <= t0 + 0.01) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const drawLayer = (lw: number, stroke: string, aMul: number) => {
    ctx.beginPath();
    const steps = 16;
    for (let i = 0; i <= steps; i++) {
      const pt = sample(t0 + (t1 - t0) * (i / steps));
      if (i === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    }
    ctx.globalAlpha = alpha * aMul;
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  };

  drawLayer(px * 9, color, 0.3);
  drawLayer(px * 4.5, color, 0.78);
  drawLayer(px * 1.8, '#ffffff', 0.92);
  ctx.restore();
}

function drawPixelBlaster(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  px: number,
  flashAlpha: number
): void {
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(bx - px * 4, by - px * 28, px * 8, px * 30);
  ctx.fillStyle = '#334155';
  ctx.fillRect(bx - px * 3, by - px * 26, px * 6, px * 24);
  ctx.fillStyle = '#475569';
  ctx.fillRect(bx - px * 2, by - px * 25, px * 2, px * 20);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(bx - px * 2, by - px * 18, px * 4, px * 10);
  ctx.fillStyle = '#64748b';
  ctx.fillRect(bx - px, by - px * 17, px * 2, px * 8);
  ctx.fillStyle = '#ef4444';
  ctx.fillRect(bx - px * 2, by - px * 29, px * 4, px * 2);

  if (flashAlpha > 0.02) {
    ctx.save();
    ctx.globalAlpha = flashAlpha;
    ctx.fillStyle = 'rgba(239, 68, 68, 0.42)';
    ctx.fillRect(bx - px * 9, by - px * 38, px * 18, px * 14);
    ctx.fillStyle = '#f97316';
    ctx.fillRect(bx - px * 6, by - px * 36, px * 12, px * 8);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(bx - px * 10, by - px * 33, px * 20, px * 3);
    ctx.fillRect(bx - px * 2, by - px * 41, px * 4, px * 14);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(bx - px * 3, by - px * 34, px * 6, px * 4);
    ctx.restore();
  }
}

function drawPixelBatarang(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  px: number
): void {
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(bx - px * 11, by - px * 2, px * 22, px * 8);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(bx - px * 10, by - px * 3, px * 4, px * 6);
  ctx.fillRect(bx + px * 6, by - px * 3, px * 4, px * 6);
  ctx.fillRect(bx - px * 6, by, px * 12, px * 5);
  ctx.fillStyle = '#fde047';
  ctx.fillRect(bx - px * 8, by - px, px * 16, px * 2);
}

export function drawFirstPersonHands(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  opts: DrawFirstPersonHandsOpts
): void {
  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = false;

  const {
    avatar,
    weaponId,
    now,
    walkTime,
    moveBlend,
    crouchBlend,
    adsBlend,
    lookLagX,
    lookLagY,
    jumpY,
    attackProgress,
    isAttacking,
    attackCombo,
    weaponVisible,
    hitFlashing,
  } = opts;

  const pal = getFirstPersonHandPalette(avatar);
  const px = Math.max(4, Math.min(8, Math.round(Math.min(width, height) / 118)));

  // Smooth continuous FPS sway, crouch, ADS, jump inertia & mouse-look lag
  const swayX = Math.sin(walkTime * 7.2) * 11 * moveBlend + Math.sin(now * 0.0017) * 2.5 + lookLagX;
  const swayY =
    Math.abs(Math.cos(walkTime * 7.2)) * 9 * moveBlend + Math.sin(now * 0.0026) * 3 + lookLagY;
  const crouchDip = crouchBlend * 22;
  const jumpShift = Math.max(-18, Math.min(22, jumpY * 14));
  const adsPull = 1 - adsBlend * 0.45;

  const baseY = height - px * 8 + swayY + crouchDip + jumpShift;
  const leftBaseX = width * 0.5 - Math.min(width * 0.24, 210) * adsPull + swayX;
  const rightBaseX = width * 0.5 + Math.min(width * 0.24, 210) * adsPull + swayX;

  const outline = hitFlashing ? '#fca5a5' : '#0f172a';
  const p = isAttacking ? clamp01(attackProgress) : 0;
  const swing = isAttacking ? attackEnvelope(p) : 0;

  if (weaponId === 'saber_red' || weaponId === 'saber_blue' || weaponId === 'saber_green') {
    const color =
      weaponId === 'saber_red' ? '#ef4444' : weaponId === 'saber_blue' ? '#38bdf8' : '#4ade80';
    const aura =
      weaponId === 'saber_red'
        ? 'rgba(239, 68, 68, 0.34)'
        : weaponId === 'saber_blue'
        ? 'rgba(56, 189, 248, 0.34)'
        : 'rgba(74, 222, 128, 0.34)';

    const reverse = attackCombo % 2 === 1;

    // Smooth glowing plasma slash arc synced to blade sweep
    if (isAttacking) {
      drawSmoothSaberSlashArc(ctx, width, height, color, p, reverse, px);
    }

    // Off-hand on left (subtle counter-balance motion)
    drawPixelArmAndFist(
      ctx,
      leftBaseX - 28 - swing * 16,
      baseY + 34 + swing * 10,
      px,
      pal,
      'left',
      outline
    );

    // Continuous slash starting and ending at the EXACT resting stance (zero frame-1 snap!)
    const restX = rightBaseX;
    const restY = baseY + 8;
    const restRot = -0.32;

    const rx = restX + (reverse ? -swing * 95 : -swing * 185);
    const ry = restY + (reverse ? -swing * 88 : -swing * 36);
    const rot = restRot + (reverse ? swing * 0.95 : -swing * 1.45);

    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(rot);
    drawPixelLightsaber(ctx, 0, -px * 4, px, color, aura);
    drawPixelArmAndFist(ctx, 0, 0, px, pal, 'right', outline);
    ctx.restore();
    return;
  }

  if (weaponId === 'blaster') {
    const kick = isAttacking ? Math.max(0, attackEnvelope(p, 0.08, 0.25)) : 0;
    const recoil = kick * 28;
    const bx = width * 0.5 + (1 - adsBlend) * 120 + swayX * 0.65;
    const by = baseY + 12 + recoil;
    const flashAlpha = isAttacking ? smoothBell(p, 0, 0.1, 0.38) : 0;

    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate((1 - adsBlend) * -0.14 - kick * 0.15);
    drawPixelBlaster(ctx, 0, -px * 2, px, flashAlpha);
    drawPixelArmAndFist(ctx, 0, px * 4, px, pal, 'right', outline);
    ctx.restore();

    if (adsBlend < 0.95) {
      ctx.save();
      ctx.globalAlpha = 1 - adsBlend;
      drawPixelArmAndFist(ctx, leftBaseX - 24, baseY + 38, px, pal, 'left', outline);
      ctx.restore();
    }
    return;
  }

  if (weaponId === 'cap_shield') {
    const streakAlpha = isAttacking ? smoothBell(p, 0.14, 0.34, 0.58) : 0;
    if (streakAlpha > 0.02) {
      ctx.save();
      ctx.globalAlpha = streakAlpha * 0.7;
      for (const [col, offY] of [
        ['#dc2626', -px * 3],
        ['#f8fafc', 0],
        ['#2563eb', px * 3],
      ] as const) {
        ctx.fillStyle = col;
        ctx.fillRect(
          leftBaseX + swing * 150,
          baseY - 40 - swing * 72 + offY,
          px * 12,
          px * 2
        );
      }
      ctx.restore();
    }
    if (weaponVisible) {
      const sx = leftBaseX + adsBlend * 35;
      const sy = baseY - 18 - adsBlend * 16;
      drawPixelCapShield(ctx, sx, sy, px);
      drawPixelArmAndFist(ctx, sx - px * 3, sy + px * 9, px, pal, 'left', outline);
    } else {
      drawPixelArmAndFist(
        ctx,
        leftBaseX - 18 + swing * 24,
        baseY + 26 - swing * 28,
        px,
        pal,
        'left',
        outline
      );
    }
    drawPixelArmAndFist(ctx, rightBaseX - swing * 105, baseY - swing * 82, px, pal, 'right', outline);
    return;
  }

  if (weaponId === 'batarang') {
    const glintAlpha = isAttacking ? smoothBell(p, 0.15, 0.32, 0.55) : 0;
    if (glintAlpha > 0.02) {
      ctx.save();
      ctx.globalAlpha = glintAlpha * 0.8;
      ctx.fillStyle = '#fde047';
      for (let i = 0; i < 4; i++) {
        ctx.fillRect(
          rightBaseX - swing * 120 - i * px * 5,
          baseY - 40 - swing * 70 + i * px * 2,
          px * 4,
          px * 2
        );
      }
      ctx.restore();
    }
    drawPixelArmAndFist(ctx, leftBaseX - 20, baseY + 28, px, pal, 'left', outline);
    ctx.save();
    ctx.translate(rightBaseX - swing * 125, baseY - swing * 72);
    ctx.rotate(-0.18 + swing * 0.95);
    if (weaponVisible) {
      drawPixelBatarang(ctx, -px * 2, -px * 8, px);
    }
    drawPixelArmAndFist(ctx, 0, 0, px, pal, 'right', outline);
    ctx.restore();
    return;
  }

  if (weaponId === 'doom_bolt') {
    // Left steel gauntlet steadying cloak edge, right gauntlet unleashing emerald arcane energy
    drawPixelArmAndFist(ctx, leftBaseX - 18, baseY + 26, px, pal, 'left', outline);
    const rx = rightBaseX - swing * 68;
    const ry = baseY - swing * 52;
    const orbPulse = 0.85 + Math.sin(now * 9) * 0.15;
    const blastAlpha = isAttacking ? smoothBell(p, 0.1, 0.28, 0.56) : 0;

    // Ambient mystic orb hovering above right gauntlet
    const ox = rx - px * 3;
    const oy = ry - px * 17;
    ctx.save();
    ctx.globalAlpha = 0.48 * orbPulse + blastAlpha * 0.45;
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.arc(ox, oy, px * (4.6 + blastAlpha * 3.8), 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = '#86efac';
    ctx.beginPath();
    ctx.arc(ox, oy, px * (2.5 + blastAlpha * 1.4), 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ecfdf5';
    ctx.beginPath();
    ctx.arc(ox, oy, px * 1.15, 0, Math.PI * 2);
    ctx.fill();

    // Concentric emerald flare streaks on blast release
    if (blastAlpha > 0.04) {
      ctx.globalAlpha = blastAlpha;
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = Math.max(2, px * 1.1);
      ctx.beginPath();
      ctx.arc(ox, oy, px * (7 + blastAlpha * 5), 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#bbf7d0';
      ctx.fillRect(ox - px * 1.2, oy - px * 18, px * 2.4, px * 14);
      ctx.fillRect(ox - px * 9, oy - px * 1.2, px * 18, px * 2.4);
    }
    ctx.restore();

    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(-0.2 - swing * 0.4);
    drawPixelArmAndFist(ctx, 0, 0, px, pal, 'right', outline);
    ctx.restore();
    return;
  }

  if (weaponId === 'web_shooter') {
    drawPixelArmAndFist(ctx, leftBaseX - 20, baseY + 30, px, pal, 'left', outline);
    const rx = rightBaseX - swing * 62;
    const ry = baseY - swing * 48;
    const sprayAlpha = isAttacking ? smoothBell(p, 0.12, 0.28, 0.5) : 0;
    if (sprayAlpha > 0.02) {
      ctx.save();
      ctx.globalAlpha = sprayAlpha;
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(rx - px * 3, ry - px * 32, px * 2, px * 24);
      ctx.fillRect(rx - px * 8, ry - px * 30, px * 2, px * 10);
      ctx.fillRect(rx + px * 3, ry - px * 28, px * 2, px * 10);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(rx - px * 5, ry - px * 35, px * 6, px * 2);
      ctx.fillRect(rx - px * 2, ry - px * 38, px * 2, px * 3);
      ctx.restore();
    }
    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(-0.22 - swing * 0.38);
    drawPixelArmAndFist(ctx, 0, 0, px, pal, 'right', outline);
    ctx.restore();
    return;
  }

  if (weaponId === 'hulk_smash') {
    const raise = smoothBell(p, 0, 0.28, 0.52);
    const slam = smoothBell(p, 0.28, 0.54, 1.0);
    const slamOffset = isAttacking ? -raise * 84 + slam * 72 : 0;
    const pullIn = isAttacking ? slam * 54 : 0;
    const shockAlpha = isAttacking ? smoothBell(p, 0.4, 0.56, 0.85) : 0;
    if (shockAlpha > 0.02) {
      ctx.save();
      ctx.globalAlpha = shockAlpha;
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(width * 0.5 - px * 34, height - px * 12, px * 68, px * 3);
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(width * 0.5 - px * 42, height - px * 7, px * 84, px * 2);
      ctx.restore();
    }
    drawPixelArmAndFist(ctx, leftBaseX + pullIn, baseY + slamOffset, px, pal, 'left', outline);
    drawPixelArmAndFist(ctx, rightBaseX - pullIn, baseY + slamOffset, px, pal, 'right', outline);
    return;
  }

  // Default fists: smooth alternating jab / cross
  const leftPunch = isAttacking && attackCombo % 2 === 0 ? swing : 0;
  const rightPunch = isAttacking && attackCombo % 2 === 1 ? swing : 0;
  const popAlpha = isAttacking ? smoothBell(p, 0.28, 0.42, 0.6) : 0;
  if (popAlpha > 0.02) {
    const isLeft = attackCombo % 2 === 0;
    const ix = isLeft ? width * 0.5 - px * 8 : width * 0.5 + px * 8;
    const iy = height * 0.54;
    ctx.save();
    ctx.globalAlpha = popAlpha * 0.85;
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(ix - px * 6, iy, px * 4, px * 2);
    ctx.fillRect(ix + px * 2, iy - px * 3, px * 4, px * 2);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(ix - px * 2, iy - px * 5, px * 3, px * 3);
    ctx.restore();
  }
  drawPixelArmAndFist(
    ctx,
    leftBaseX + leftPunch * 135,
    baseY + 4 - leftPunch * 105,
    px,
    pal,
    'left',
    outline
  );
  drawPixelArmAndFist(
    ctx,
    rightBaseX - rightPunch * 135,
    baseY + 4 - rightPunch * 105,
    px,
    pal,
    'right',
    outline
  );
}
