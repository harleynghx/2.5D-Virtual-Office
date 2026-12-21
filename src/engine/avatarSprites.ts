import type { AvatarConfig, Direction } from '../types/avatar';
import { createSurface, get2DContext, shadeHex, type SpriteSurface } from './spriteCompiler';

export type AvatarPose = 'idle' | 'walk1' | 'walk2' | 'sit1' | 'sit2' | 'dance1' | 'dance2' | 'wave';

export interface AvatarSpriteSet {
  frames: Record<`${Direction}_${AvatarPose}`, SpriteSurface>;
}

const avatarCache = new Map<string, AvatarSpriteSet>();

function fillRoundedRect(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string
): void {
  ctx.fillStyle = color;
  if (w <= 2 || h <= 2) {
    ctx.fillRect(x, y, w, h);
    return;
  }
  ctx.fillRect(x + 1, y, w - 2, h);
  ctx.fillRect(x, y + 1, w, h - 2);
}

function fillCircleHead(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string
): void {
  ctx.fillStyle = color;
  ctx.fillRect(x + 4, y, Math.max(0, w - 8), h);
  ctx.fillRect(x + 2, y + 1, Math.max(0, w - 4), Math.max(0, h - 2));
  ctx.fillRect(x + 1, y + 2, Math.max(0, w - 2), Math.max(0, h - 4));
  ctx.fillRect(x, y + 3, w, Math.max(0, h - 6));
}

function hashAvatar(cfg: AvatarConfig): string {
  return JSON.stringify([
    cfg.skinColor,
    cfg.hairStyle,
    cfg.hairColor,
    cfg.outfitStyle,
    cfg.outfitColor,
    cfg.pantsColor,
    cfg.accessory,
    cfg.skin ?? 'none',
  ]);
}

function drawSuperheroSkinFrame(
  skinId: Exclude<NonNullable<AvatarConfig['skin']>, 'none'>,
  dir: Direction,
  pose: AvatarPose
): SpriteSurface {
  const s = createSurface(24, 32);
  const ctx = get2DContext(s);

  const isSit = pose === 'sit1' || pose === 'sit2';
  const bobY =
    pose === 'walk1' || pose === 'walk2'
      ? -1
      : pose === 'dance1'
      ? -2
      : pose === 'dance2'
      ? 1
      : 0;
  const ty = (isSit ? 17 : 18) + bobY;
  const hy = (isSit ? 3 : 4) + bobY;
  const lTap = pose === 'sit1' ? -1 : 0;
  const rTap = pose === 'sit2' ? -1 : 0;
  const leftLegY = pose === 'walk1' ? 23 : 24;
  const rightLegY = pose === 'walk2' ? 23 : 24;
  const leftH = pose === 'walk1' ? 3 : 4;
  const rightH = pose === 'walk2' ? 3 : 4;
  const leftArmY =
    pose === 'dance1' ? ty - 2 : pose === 'wave' ? ty - 3 : pose === 'walk1' ? ty + 1 : ty;
  const rightArmY =
    pose === 'dance2' ? ty - 2 : pose === 'walk2' ? ty + 1 : ty;

  // Soft oval ground shadow
  if (!isSit) {
    fillRoundedRect(
      ctx,
      skinId === 'hulk' ? 6 : 7,
      28,
      skinId === 'hulk' ? 12 : 10,
      3,
      'rgba(15, 23, 42, 0.24)'
    );
  }

  // Helper: Captain America's round Vibranium shield with tiny center star pixel
  const drawCapShield = (sx: number, sy: number) => {
    fillRoundedRect(ctx, sx + 1, sy, 6, 8, '#dc2626');
    fillRoundedRect(ctx, sx, sy + 1, 8, 6, '#dc2626');
    fillRoundedRect(ctx, sx + 1, sy + 1, 6, 6, '#f8fafc');
    fillRoundedRect(ctx, sx + 2, sy + 2, 4, 4, '#dc2626');
    ctx.fillStyle = '#2563eb';
    ctx.fillRect(sx + 3, sy + 3, 2, 2);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(sx + 3, sy + 3, 1, 1);
  };

  if (skinId === 'captain_america') {
    if (dir === 'down' && !isSit) drawCapShield(14, ty - 1);

    // Legs & cute stubby rounded red boots
    if (isSit) {
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(8, 23, 8, 2);
      fillRoundedRect(ctx, 8, 25, 3, 2, '#dc2626');
      fillRoundedRect(ctx, 13, 25, 3, 2, '#dc2626');
    } else {
      ctx.fillStyle = '#2563eb';
      ctx.fillRect(8, leftLegY + Math.min(0, bobY), 3, leftH);
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(13, rightLegY + Math.min(0, bobY), 3, rightH);
      fillRoundedRect(ctx, 8, leftLegY + leftH + Math.min(0, bobY), 3, 2, '#dc2626');
      fillRoundedRect(ctx, 13, rightLegY + rightH + Math.min(0, bobY), 3, 2, '#dc2626');
    }

    // Plump rounded blue suit torso + crisp white star + red/white belly stripes
    fillRoundedRect(ctx, 7, ty, 10, 6, '#1d4ed8');
    fillRoundedRect(ctx, 8, ty, 8, 5, '#2563eb');
    ctx.fillStyle = '#60a5fa';
    ctx.fillRect(9, ty + 1, 6, 1);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(9, ty + 4, 2, 2);
    ctx.fillRect(13, ty + 4, 2, 2);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(11, ty + 4, 2, 2);
    if (dir === 'down') {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(11, ty + 1, 2, 2);
    }

    // Rounded arms & cute red gloves
    if (isSit) {
      if (dir === 'up') {
        fillRoundedRect(ctx, 5, ty - 1 + lTap, 2, 4, '#2563eb');
        fillRoundedRect(ctx, 17, ty - 1 + rTap, 2, 4, '#2563eb');
        fillRoundedRect(ctx, 5, ty - 2 + lTap, 2, 2, '#dc2626');
        fillRoundedRect(ctx, 17, ty - 2 + rTap, 2, 2, '#dc2626');
      } else if (dir === 'down') {
        fillRoundedRect(ctx, 5, ty + 1, 2, 4, '#2563eb');
        fillRoundedRect(ctx, 17, ty + 1, 2, 4, '#2563eb');
        fillRoundedRect(ctx, 8, ty + 4 + lTap, 2, 2, '#dc2626');
        fillRoundedRect(ctx, 14, ty + 4 + rTap, 2, 2, '#dc2626');
      } else if (dir === 'left') {
        fillRoundedRect(ctx, 4, ty + 2 + lTap, 4, 2, '#2563eb');
        fillRoundedRect(ctx, 3, ty + 2 + lTap, 2, 2, '#dc2626');
      } else {
        fillRoundedRect(ctx, 16, ty + 2 + rTap, 4, 2, '#2563eb');
        fillRoundedRect(ctx, 19, ty + 2 + rTap, 2, 2, '#dc2626');
      }
    } else {
      fillRoundedRect(ctx, 5, leftArmY, 2, 4, '#2563eb');
      fillRoundedRect(ctx, 17, rightArmY, 2, 4, '#2563eb');
      fillRoundedRect(ctx, 5, leftArmY + 3, 2, 2, '#dc2626');
      fillRoundedRect(ctx, 17, rightArmY + 3, 2, 2, '#dc2626');
    }

    if (dir === 'up' && !isSit) drawCapShield(8, ty - 1);
    if (dir === 'left' && !isSit) drawCapShield(11, ty - 1);
    if (dir === 'right' && !isSit) drawCapShield(5, ty - 1);

    // Glossy kawaii round blue helmet cowl + peach face + sparkly eyes + rosy cheeks + wings
    fillCircleHead(ctx, 4, hy, 16, 14, '#1d4ed8');
    fillCircleHead(ctx, 5, hy, 14, 13, '#2563eb');
    ctx.fillStyle = '#60a5fa';
    ctx.fillRect(8, hy + 1, 8, 1);

    if (dir === 'down') {
      fillRoundedRect(ctx, 6, hy + 8, 12, 5, '#fed7aa');
      // Sparkly kawaii eyes
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(7, hy + 6, 2, 3);
      ctx.fillRect(15, hy + 6, 2, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(7, hy + 6, 1, 1);
      ctx.fillRect(15, hy + 6, 1, 1);
      // Rosy pink cheeks + tiny cute smile
      ctx.fillStyle = 'rgba(244, 114, 182, 0.6)';
      ctx.fillRect(5, hy + 9, 2, 2);
      ctx.fillRect(17, hy + 9, 2, 2);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
      ctx.fillRect(11, hy + 10, 2, 1);
      // Forehead 'A'
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(11, hy + 2, 2, 1);
      ctx.fillRect(10, hy + 3, 1, 2);
      ctx.fillRect(13, hy + 3, 1, 2);
      ctx.fillRect(11, hy + 4, 2, 1);
      // Curved white side helmet wings
      ctx.fillRect(3, hy + 4, 2, 2);
      ctx.fillRect(2, hy + 3, 1, 2);
      ctx.fillRect(19, hy + 4, 2, 2);
      ctx.fillRect(21, hy + 3, 1, 2);
    } else if (dir === 'left') {
      fillRoundedRect(ctx, 5, hy + 8, 6, 5, '#fed7aa');
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(6, hy + 6, 2, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(6, hy + 6, 1, 1);
      ctx.fillStyle = 'rgba(244, 114, 182, 0.6)';
      ctx.fillRect(7, hy + 9, 2, 2);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(12, hy + 4, 3, 2);
      ctx.fillRect(14, hy + 3, 2, 1);
    } else if (dir === 'right') {
      fillRoundedRect(ctx, 13, hy + 8, 6, 5, '#fed7aa');
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(16, hy + 6, 2, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(17, hy + 6, 1, 1);
      ctx.fillStyle = 'rgba(244, 114, 182, 0.6)';
      ctx.fillRect(15, hy + 9, 2, 2);
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(9, hy + 4, 3, 2);
      ctx.fillRect(8, hy + 3, 2, 1);
    } else {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(3, hy + 4, 2, 2);
      ctx.fillRect(2, hy + 3, 1, 2);
      ctx.fillRect(19, hy + 4, 2, 2);
      ctx.fillRect(21, hy + 3, 1, 2);
    }
    return s;
  }

  if (skinId === 'spider_man') {
    // Blue legs + cute stubby rounded crimson boots
    if (isSit) {
      ctx.fillStyle = '#2563eb';
      ctx.fillRect(8, 23, 8, 2);
      fillRoundedRect(ctx, 8, 25, 3, 2, '#ef4444');
      fillRoundedRect(ctx, 13, 25, 3, 2, '#ef4444');
    } else {
      ctx.fillStyle = '#2563eb';
      ctx.fillRect(8, leftLegY + Math.min(0, bobY), 3, leftH);
      ctx.fillStyle = '#1d4ed8';
      ctx.fillRect(13, rightLegY + Math.min(0, bobY), 3, rightH);
      fillRoundedRect(ctx, 8, leftLegY + leftH + Math.min(0, bobY), 3, 2, '#ef4444');
      fillRoundedRect(ctx, 13, rightLegY + rightH + Math.min(0, bobY), 3, 2, '#ef4444');
    }

    // Plump rounded red-and-blue onesie torso + tiny cute spider emblem
    fillRoundedRect(ctx, 7, ty, 10, 6, '#2563eb');
    fillRoundedRect(ctx, 8, ty, 8, 5, '#ef4444');
    ctx.fillStyle = '#fca5a5';
    ctx.fillRect(9, ty + 1, 6, 1);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(11, ty + 4, 2, 2);
    if (dir === 'down' || dir === 'up') {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(11, ty + 1, 2, 2);
      ctx.fillRect(10, ty + 1, 1, 1);
      ctx.fillRect(13, ty + 1, 1, 1);
    }

    // Rounded arms & cute red gloves
    if (isSit) {
      if (dir === 'up') {
        fillRoundedRect(ctx, 5, ty - 1 + lTap, 2, 4, '#2563eb');
        fillRoundedRect(ctx, 17, ty - 1 + rTap, 2, 4, '#2563eb');
        fillRoundedRect(ctx, 5, ty - 2 + lTap, 2, 2, '#ef4444');
        fillRoundedRect(ctx, 17, ty - 2 + rTap, 2, 2, '#ef4444');
      } else if (dir === 'down') {
        fillRoundedRect(ctx, 5, ty + 1, 2, 4, '#2563eb');
        fillRoundedRect(ctx, 17, ty + 1, 2, 4, '#2563eb');
        fillRoundedRect(ctx, 8, ty + 4 + lTap, 2, 2, '#ef4444');
        fillRoundedRect(ctx, 14, ty + 4 + rTap, 2, 2, '#ef4444');
      } else if (dir === 'left') {
        fillRoundedRect(ctx, 4, ty + 2 + lTap, 4, 2, '#2563eb');
        fillRoundedRect(ctx, 3, ty + 2 + lTap, 2, 2, '#ef4444');
      } else {
        fillRoundedRect(ctx, 16, ty + 2 + rTap, 4, 2, '#2563eb');
        fillRoundedRect(ctx, 19, ty + 2 + rTap, 2, 2, '#ef4444');
      }
    } else {
      fillRoundedRect(ctx, 5, leftArmY, 2, 3, '#2563eb');
      fillRoundedRect(ctx, 17, rightArmY, 2, 3, '#2563eb');
      fillRoundedRect(ctx, 5, leftArmY + 2, 2, 3, '#ef4444');
      fillRoundedRect(ctx, 17, rightArmY + 2, 2, 3, '#ef4444');
    }

    // Vibrant glossy round crimson head + subtle web lines + big adorable Spidey eyes
    fillCircleHead(ctx, 4, hy, 16, 14, '#b91c1c');
    fillCircleHead(ctx, 5, hy, 14, 13, '#ef4444');
    ctx.fillStyle = '#fca5a5';
    ctx.fillRect(8, hy + 1, 8, 1);
    // Subtle dark web lines
    ctx.fillStyle = 'rgba(127, 29, 29, 0.22)';
    ctx.fillRect(11, hy, 1, 13);
    ctx.fillRect(5, hy + 5, 14, 1);
    ctx.fillRect(6, hy + 10, 12, 1);

    if (dir === 'down') {
      // Big adorable rounded kawaii Spidey eyes
      fillRoundedRect(ctx, 5, hy + 5, 6, 5, '#0f172a');
      fillRoundedRect(ctx, 13, hy + 5, 6, 5, '#0f172a');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(6, hy + 6, 4, 3);
      ctx.fillRect(14, hy + 6, 4, 3);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(6, hy + 8, 2, 1);
      ctx.fillRect(16, hy + 8, 2, 1);
      // Subtle cute blush dots under outer eyes
      ctx.fillStyle = 'rgba(251, 113, 133, 0.5)';
      ctx.fillRect(5, hy + 10, 2, 1);
      ctx.fillRect(17, hy + 10, 2, 1);
    } else if (dir === 'left') {
      fillRoundedRect(ctx, 5, hy + 5, 6, 5, '#0f172a');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(6, hy + 6, 4, 3);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(6, hy + 8, 2, 1);
    } else if (dir === 'right') {
      fillRoundedRect(ctx, 13, hy + 5, 6, 5, '#0f172a');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(14, hy + 6, 4, 3);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(16, hy + 8, 2, 1);
    }
    return s;
  }

  if (skinId === 'hulk') {
    // Bright violet-purple shorts + cute stubby rounded bare green feet
    if (isSit) {
      ctx.fillStyle = '#9333ea';
      ctx.fillRect(7, 23, 10, 2);
      fillRoundedRect(ctx, 7, 25, 4, 2, '#16a34a');
      fillRoundedRect(ctx, 13, 25, 4, 2, '#16a34a');
    } else {
      ctx.fillStyle = '#9333ea';
      ctx.fillRect(7, leftLegY + Math.min(0, bobY), 4, leftH);
      ctx.fillStyle = '#7e22ce';
      ctx.fillRect(13, rightLegY + Math.min(0, bobY), 4, rightH);
      fillRoundedRect(ctx, 7, leftLegY + leftH + Math.min(0, bobY), 4, 2, '#16a34a');
      fillRoundedRect(ctx, 13, rightLegY + rightH + Math.min(0, bobY), 4, 2, '#16a34a');
    }

    // Chubby cute bright-green torso + purple shorts waistband
    fillRoundedRect(ctx, 6, ty, 12, 6, '#16a34a');
    fillRoundedRect(ctx, 7, ty, 10, 5, '#22c55e');
    ctx.fillStyle = '#4ade80';
    ctx.fillRect(8, ty + 1, 8, 1);
    ctx.fillStyle = '#9333ea';
    ctx.fillRect(7, ty + 5, 10, 2);

    // Chubby cute rounded green arms
    if (isSit) {
      if (dir === 'up') {
        fillRoundedRect(ctx, 4, ty - 1 + lTap, 3, 5, '#22c55e');
        fillRoundedRect(ctx, 17, ty - 1 + rTap, 3, 5, '#22c55e');
      } else if (dir === 'down') {
        fillRoundedRect(ctx, 4, ty + 1, 3, 5, '#22c55e');
        fillRoundedRect(ctx, 17, ty + 1, 3, 5, '#22c55e');
      } else if (dir === 'left') {
        fillRoundedRect(ctx, 3, ty + 2 + lTap, 5, 3, '#22c55e');
      } else {
        fillRoundedRect(ctx, 16, ty + 2 + rTap, 5, 3, '#22c55e');
      }
    } else {
      fillRoundedRect(ctx, 4, leftArmY, 3, 5, '#16a34a');
      fillRoundedRect(ctx, 17, rightArmY, 3, 5, '#16a34a');
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(5, leftArmY + 1, 2, 3);
      ctx.fillRect(17, rightArmY + 1, 2, 3);
    }

    // Cute plump gamma-green round head + fluffy dark hair + sparkly eyes + rosy cheeks
    fillCircleHead(ctx, 4, hy, 16, 14, '#16a34a');
    fillCircleHead(ctx, 5, hy, 14, 13, '#22c55e');
    ctx.fillStyle = '#4ade80';
    ctx.fillRect(8, hy + 4, 8, 1);
    // Fluffy rounded dark hair cap + uneven bangs tufts
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(8, hy - 1, 8, 1);
    ctx.fillRect(6, hy, 12, 2);
    ctx.fillRect(4, hy + 2, 16, 2);
    ctx.fillRect(5, hy + 3, 3, 1);
    ctx.fillRect(11, hy + 3, 2, 1);
    ctx.fillRect(16, hy + 3, 3, 1);
    ctx.fillStyle = '#334155';
    ctx.fillRect(8, hy, 8, 1);

    if (dir === 'up') {
      fillCircleHead(ctx, 4, hy, 16, 12, '#0f172a');
      ctx.fillStyle = '#334155';
      ctx.fillRect(8, hy + 1, 8, 1);
    } else if (dir === 'down') {
      // Cute tiny determined brows + sparkly kawaii eyes + rosy cheeks + smile
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(6, hy + 5, 3, 1);
      ctx.fillRect(15, hy + 5, 3, 1);
      ctx.fillRect(7, hy + 6, 2, 3);
      ctx.fillRect(15, hy + 6, 2, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(7, hy + 6, 1, 1);
      ctx.fillRect(15, hy + 6, 1, 1);
      ctx.fillStyle = 'rgba(244, 114, 182, 0.55)';
      ctx.fillRect(5, hy + 9, 2, 2);
      ctx.fillRect(17, hy + 9, 2, 2);
      ctx.fillStyle = '#14532d';
      ctx.fillRect(10, hy + 10, 4, 1);
    } else if (dir === 'left') {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(5, hy + 5, 3, 1);
      ctx.fillRect(6, hy + 6, 2, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(6, hy + 6, 1, 1);
      ctx.fillStyle = 'rgba(244, 114, 182, 0.55)';
      ctx.fillRect(7, hy + 9, 2, 2);
    } else {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(16, hy + 5, 3, 1);
      ctx.fillRect(16, hy + 6, 2, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(17, hy + 6, 1, 1);
      ctx.fillStyle = 'rgba(244, 114, 182, 0.55)';
      ctx.fillRect(15, hy + 9, 2, 2);
    }
    return s;
  }

  // Batman — cute scalloped dark mini-cape behind body
  if (dir === 'down' && !isSit) {
    fillRoundedRect(ctx, 5, ty + 1, 14, 9, '#0f172a');
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(6, ty + 2, 12, 6);
  }

  // Dark pants + cute stubby rounded black boots
  if (isSit) {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(8, 23, 8, 2);
    fillRoundedRect(ctx, 8, 25, 3, 2, '#0f172a');
    fillRoundedRect(ctx, 13, 25, 3, 2, '#0f172a');
  } else {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(8, leftLegY + Math.min(0, bobY), 3, leftH);
    ctx.fillRect(13, rightLegY + Math.min(0, bobY), 3, rightH);
    fillRoundedRect(ctx, 8, leftLegY + leftH + Math.min(0, bobY), 3, 2, '#0f172a');
    fillRoundedRect(ctx, 13, rightLegY + rightH + Math.min(0, bobY), 3, 2, '#0f172a');
  }

  // Plump rounded slate-gray suit + golden oval bat emblem + gold utility belt
  fillRoundedRect(ctx, 7, ty, 10, 6, '#334155');
  fillRoundedRect(ctx, 8, ty, 8, 5, '#475569');
  ctx.fillStyle = '#eab308';
  ctx.fillRect(8, ty + 4, 8, 1);
  ctx.fillStyle = '#fde047';
  ctx.fillRect(11, ty + 4, 2, 1);
  if (dir === 'down') {
    ctx.fillStyle = '#facc15';
    ctx.fillRect(10, ty + 1, 4, 2);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(11, ty + 1, 2, 1);
  }

  // Rounded arms & cute black gloves
  if (isSit) {
    if (dir === 'up') {
      fillRoundedRect(ctx, 5, ty - 1 + lTap, 2, 4, '#334155');
      fillRoundedRect(ctx, 17, ty - 1 + rTap, 2, 4, '#334155');
      fillRoundedRect(ctx, 5, ty - 2 + lTap, 2, 2, '#0f172a');
      fillRoundedRect(ctx, 17, ty - 2 + rTap, 2, 2, '#0f172a');
    } else if (dir === 'down') {
      fillRoundedRect(ctx, 5, ty + 1, 2, 4, '#334155');
      fillRoundedRect(ctx, 17, ty + 1, 2, 4, '#334155');
      fillRoundedRect(ctx, 8, ty + 4 + lTap, 2, 2, '#0f172a');
      fillRoundedRect(ctx, 14, ty + 4 + rTap, 2, 2, '#0f172a');
    } else if (dir === 'left') {
      fillRoundedRect(ctx, 4, ty + 2 + lTap, 4, 2, '#334155');
      fillRoundedRect(ctx, 3, ty + 2 + lTap, 2, 2, '#0f172a');
    } else {
      fillRoundedRect(ctx, 16, ty + 2 + rTap, 4, 2, '#334155');
      fillRoundedRect(ctx, 19, ty + 2 + rTap, 2, 2, '#0f172a');
    }
  } else {
    fillRoundedRect(ctx, 5, leftArmY, 2, 4, '#334155');
    fillRoundedRect(ctx, 17, rightArmY, 2, 4, '#334155');
    fillRoundedRect(ctx, 5, leftArmY + 3, 2, 2, '#0f172a');
    fillRoundedRect(ctx, 17, rightArmY + 3, 2, 2, '#0f172a');
  }

  // Cute scalloped draped back cape when facing up
  if (dir === 'up' && !isSit) {
    fillRoundedRect(ctx, 5, ty, 14, 9, '#0f172a');
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(7, ty + 1, 10, 7);
  }

  // Tapered pointed chibi bat ears
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(5, hy - 1, 2, 3);
  ctx.fillRect(17, hy - 1, 2, 3);
  ctx.fillRect(5, hy - 3, 1, 2);
  ctx.fillRect(18, hy - 3, 1, 2);

  // Cute round glossy midnight cowl head + peach chin + white eyes + blush + smile
  fillCircleHead(ctx, 4, hy, 16, 14, '#0f172a');
  fillCircleHead(ctx, 5, hy, 14, 13, '#1e293b');
  ctx.fillStyle = '#334155';
  ctx.fillRect(8, hy + 1, 8, 1);

  if (dir === 'down') {
    fillRoundedRect(ctx, 7, hy + 9, 10, 4, '#fed7aa');
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(7, hy + 6, 3, 2);
    ctx.fillRect(14, hy + 6, 3, 2);
    ctx.fillStyle = '#bae6fd';
    ctx.fillRect(7, hy + 7, 1, 1);
    ctx.fillRect(16, hy + 7, 1, 1);
    ctx.fillStyle = 'rgba(244, 114, 182, 0.5)';
    ctx.fillRect(6, hy + 9, 2, 1);
    ctx.fillRect(16, hy + 9, 2, 1);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
    ctx.fillRect(11, hy + 11, 2, 1);
  } else if (dir === 'left') {
    fillRoundedRect(ctx, 5, hy + 9, 5, 4, '#fed7aa');
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(6, hy + 6, 3, 2);
    ctx.fillStyle = '#bae6fd';
    ctx.fillRect(6, hy + 7, 1, 1);
    ctx.fillStyle = 'rgba(244, 114, 182, 0.5)';
    ctx.fillRect(7, hy + 9, 2, 1);
  } else if (dir === 'right') {
    fillRoundedRect(ctx, 14, hy + 9, 5, 4, '#fed7aa');
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(15, hy + 6, 3, 2);
    ctx.fillStyle = '#bae6fd';
    ctx.fillRect(17, hy + 7, 1, 1);
    ctx.fillStyle = 'rgba(244, 114, 182, 0.5)';
    ctx.fillRect(15, hy + 9, 2, 1);
  }
  return s;
}

function drawAvatarFrame(
  cfg: AvatarConfig,
  dir: Direction,
  pose: AvatarPose
): SpriteSurface {
  if (cfg.skin && cfg.skin !== 'none') {
    return drawSuperheroSkinFrame(cfg.skin, dir, pose);
  }
  // 24x32 logical sprite size (drawn crisp onto 32px tiles)
  const s = createSurface(24, 32);
  const ctx = get2DContext(s);

  const skin = cfg.skinColor;
  const skinShadow = shadeHex(skin, 0.85);
  const hair = cfg.hairColor;
  const hairDark = shadeHex(hair, 0.78);
  const outfit = cfg.outfitColor;
  const outfitDark = shadeHex(outfit, 0.76);
  const outfitLight = shadeHex(outfit, 1.15);
  const pants = cfg.pantsColor;
  const pantsDark = shadeHex(pants, 0.75);

  const isSit = pose === 'sit1' || pose === 'sit2';
  const bobY =
    pose === 'walk1' || pose === 'walk2'
      ? -1
      : pose === 'dance1'
      ? -2
      : pose === 'dance2'
      ? 1
      : isSit
      ? 0
      : 0;

  // Soft oval ground shadow
  if (!isSit) {
    fillRoundedRect(ctx, 7, 28, 10, 3, 'rgba(15, 23, 42, 0.24)');
  }

  // Smaller stubby rounded legs & shoes
  if (isSit) {
    ctx.fillStyle = pants;
    ctx.fillRect(8, 23, 8, 2);
    fillRoundedRect(ctx, 8, 25, 3, 2, '#0f172a');
    fillRoundedRect(ctx, 13, 25, 3, 2, '#0f172a');
  } else {
    const leftLegY = pose === 'walk1' ? 23 : 24;
    const rightLegY = pose === 'walk2' ? 23 : 24;
    const leftH = pose === 'walk1' ? 3 : 4;
    const rightH = pose === 'walk2' ? 3 : 4;

    ctx.fillStyle = pants;
    ctx.fillRect(8, leftLegY + Math.min(0, bobY), 3, leftH);
    ctx.fillStyle = pantsDark;
    ctx.fillRect(13, rightLegY + Math.min(0, bobY), 3, rightH);
    // Cute rounded shoes
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(8, leftLegY + leftH + Math.min(0, bobY), 3, 1);
    ctx.fillRect(9, leftLegY + leftH + 1 + Math.min(0, bobY), 2, 1);
    ctx.fillRect(13, rightLegY + rightH + Math.min(0, bobY), 3, 1);
    ctx.fillRect(13, rightLegY + rightH + 1 + Math.min(0, bobY), 2, 1);
  }

  // Plump rounded bean torso (10x6 outer / 8x5 inner)
  const ty = (isSit ? 17 : 18) + bobY;
  fillRoundedRect(ctx, 7, ty, 10, 6, outfitDark);
  fillRoundedRect(ctx, 8, ty, 8, 5, outfit);
  ctx.fillStyle = outfitLight;
  ctx.fillRect(9, ty + 1, 6, 1);

  if (cfg.outfitStyle === 'hoodie') {
    ctx.fillStyle = outfitDark;
    ctx.fillRect(10, ty + 4, 4, 2);
    if (dir === 'down') {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(10, ty + 1, 1, 2);
      ctx.fillRect(13, ty + 1, 1, 2);
    }
  } else if (cfg.outfitStyle === 'blazer') {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(10, ty, 4, 4);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(11, ty + 1, 2, 3);
  } else if (cfg.outfitStyle === 'overalls') {
    ctx.fillStyle = pants;
    ctx.fillRect(9, ty + 2, 6, 4);
    ctx.fillRect(9, ty, 2, 2);
    ctx.fillRect(13, ty, 2, 2);
  }

  // Cute stubby rounded paw arms (animated typing when sitting)
  if (isSit) {
    const lTap = pose === 'sit1' ? -1 : 0;
    const rTap = pose === 'sit2' ? -1 : 0;
    if (dir === 'up') {
      fillRoundedRect(ctx, 5, ty - 1 + lTap, 2, 4, outfitDark);
      fillRoundedRect(ctx, 17, ty - 1 + rTap, 2, 4, outfitDark);
      ctx.fillStyle = skin;
      ctx.fillRect(5, ty - 2 + lTap, 2, 2);
      ctx.fillRect(17, ty - 2 + rTap, 2, 2);
    } else if (dir === 'down') {
      fillRoundedRect(ctx, 5, ty + 1, 2, 4, outfitDark);
      fillRoundedRect(ctx, 17, ty + 1, 2, 4, outfitDark);
      ctx.fillStyle = skin;
      ctx.fillRect(8, ty + 4 + lTap, 2, 2);
      ctx.fillRect(14, ty + 4 + rTap, 2, 2);
    } else if (dir === 'left') {
      fillRoundedRect(ctx, 4, ty + 2 + lTap, 4, 2, outfitDark);
      ctx.fillStyle = skin;
      ctx.fillRect(3, ty + 2 + lTap, 2, 2);
    } else {
      fillRoundedRect(ctx, 16, ty + 2 + rTap, 4, 2, outfitDark);
      ctx.fillStyle = skin;
      ctx.fillRect(19, ty + 2 + rTap, 2, 2);
    }
  } else {
    const leftArmY =
      pose === 'dance1' ? ty - 2 : pose === 'wave' ? ty - 3 : pose === 'walk1' ? ty + 1 : ty;
    const rightArmY =
      pose === 'dance2' ? ty - 2 : pose === 'walk2' ? ty + 1 : ty;

    fillRoundedRect(ctx, 5, leftArmY, 2, 4, outfitDark);
    fillRoundedRect(ctx, 17, rightArmY, 2, 4, outfitDark);
    ctx.fillStyle = skin;
    ctx.fillRect(5, leftArmY + 3, 2, 2);
    ctx.fillRect(17, rightArmY + 3, 2, 2);
  }

  // Big Circular Chibi Head (16x14 outer / 14x13 inner)
  const hy = (isSit ? 3 : 4) + bobY;
  fillCircleHead(ctx, 4, hy, 16, 14, skinShadow);
  fillCircleHead(ctx, 5, hy, 14, 13, skin);

  // Kawaii sparkly eyes + rosy cheeks + tiny cute smile (except when facing up)
  if (dir === 'down') {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(7, hy + 6, 2, 3);
    ctx.fillRect(15, hy + 6, 2, 3);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(7, hy + 6, 1, 1);
    ctx.fillRect(15, hy + 6, 1, 1);
    ctx.fillStyle = 'rgba(244, 114, 182, 0.62)';
    ctx.fillRect(5, hy + 9, 2, 2);
    ctx.fillRect(17, hy + 9, 2, 2);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
    ctx.fillRect(11, hy + 10, 2, 1);
  } else if (dir === 'left') {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(6, hy + 6, 2, 3);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(6, hy + 6, 1, 1);
    ctx.fillStyle = 'rgba(244, 114, 182, 0.62)';
    ctx.fillRect(7, hy + 9, 2, 2);
  } else if (dir === 'right') {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(16, hy + 6, 2, 3);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(17, hy + 6, 1, 1);
    ctx.fillStyle = 'rgba(244, 114, 182, 0.62)';
    ctx.fillRect(15, hy + 9, 2, 2);
  }

  // Beard accessory (curved softly to circular chin)
  if (cfg.accessory === 'beard' && dir !== 'up') {
    ctx.fillStyle = hairDark;
    if (dir === 'down') {
      fillRoundedRect(ctx, 6, hy + 11, 12, 3, hairDark);
    } else if (dir === 'left') {
      fillRoundedRect(ctx, 5, hy + 11, 8, 3, hairDark);
    } else {
      fillRoundedRect(ctx, 11, hy + 11, 8, 3, hairDark);
    }
  }

  // Rounded hair styles hugging circular dome + subtle glossy sheen
  const hairLight = shadeHex(hair, 1.18);
  ctx.fillStyle = hair;
  if (cfg.hairStyle === 'short') {
    ctx.fillRect(8, hy - 1, 8, 1);
    ctx.fillRect(6, hy, 12, 2);
    ctx.fillRect(4, hy + 2, 16, 2);
    if (dir === 'up') {
      fillCircleHead(ctx, 4, hy, 16, 12, hair);
    } else {
      ctx.fillRect(4, hy + 3, 2, 4);
      ctx.fillRect(18, hy + 3, 2, 4);
    }
    ctx.fillStyle = hairLight;
    ctx.fillRect(8, hy + 1, 8, 1);
  } else if (cfg.hairStyle === 'spiky') {
    ctx.fillRect(6, hy, 12, 2);
    ctx.fillRect(4, hy + 2, 16, 2);
    ctx.fillRect(6, hy - 1, 3, 2);
    ctx.fillRect(10, hy - 2, 4, 3);
    ctx.fillRect(15, hy - 1, 3, 2);
    if (dir === 'up') fillCircleHead(ctx, 4, hy, 16, 12, hair);
    ctx.fillStyle = hairLight;
    ctx.fillRect(8, hy + 1, 8, 1);
  } else if (cfg.hairStyle === 'bob') {
    ctx.fillRect(7, hy - 1, 10, 1);
    ctx.fillRect(5, hy, 14, 2);
    ctx.fillRect(3, hy + 2, 18, 2);
    fillRoundedRect(ctx, 3, hy + 3, 2, 9, hair);
    fillRoundedRect(ctx, 19, hy + 3, 2, 9, hair);
    if (dir === 'up') fillCircleHead(ctx, 4, hy, 16, 13, hair);
    ctx.fillStyle = hairLight;
    ctx.fillRect(8, hy + 1, 8, 1);
  } else if (cfg.hairStyle === 'long') {
    ctx.fillRect(7, hy - 1, 10, 1);
    ctx.fillRect(5, hy, 14, 2);
    ctx.fillRect(3, hy + 2, 18, 2);
    fillRoundedRect(ctx, 3, hy + 3, 2, 13, hair);
    fillRoundedRect(ctx, 19, hy + 3, 2, 13, hair);
    if (dir === 'up') fillCircleHead(ctx, 4, hy, 16, 14, hair);
    ctx.fillStyle = hairLight;
    ctx.fillRect(8, hy + 1, 8, 1);
  } else if (cfg.hairStyle === 'curly') {
    fillRoundedRect(ctx, 6, hy - 2, 12, 3, hair);
    fillRoundedRect(ctx, 3, hy, 18, 4, hair);
    fillRoundedRect(ctx, 2, hy + 3, 3, 5, hair);
    fillRoundedRect(ctx, 19, hy + 3, 3, 5, hair);
    if (dir === 'up') fillCircleHead(ctx, 3, hy, 18, 12, hair);
    ctx.fillStyle = hairLight;
    ctx.fillRect(8, hy + 1, 8, 1);
  } else if (cfg.hairStyle === 'bun') {
    ctx.fillRect(6, hy, 12, 2);
    ctx.fillRect(4, hy + 2, 16, 2);
    fillRoundedRect(ctx, 9, hy - 3, 6, 4, hairDark);
    ctx.fillStyle = hair;
    if (dir === 'up') fillCircleHead(ctx, 4, hy, 16, 12, hair);
    ctx.fillStyle = hairLight;
    ctx.fillRect(8, hy + 1, 8, 1);
  }

  // Rounded top accessories fitted to circular head
  if (cfg.accessory === 'glasses' && dir !== 'up') {
    ctx.fillStyle = '#0f172a';
    if (dir === 'down') {
      ctx.fillRect(6, hy + 5, 5, 4);
      ctx.fillRect(11, hy + 6, 2, 1);
      ctx.fillRect(13, hy + 5, 5, 4);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(7, hy + 6, 3, 2);
      ctx.fillRect(14, hy + 6, 3, 2);
    } else if (dir === 'left') {
      ctx.fillRect(5, hy + 5, 6, 4);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(6, hy + 6, 3, 2);
    } else {
      ctx.fillRect(13, hy + 5, 6, 4);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(15, hy + 6, 3, 2);
    }
  } else if (cfg.accessory === 'headphones') {
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(7, hy - 2, 10, 1);
    ctx.fillRect(5, hy - 1, 14, 1);
    ctx.fillRect(3, hy, 2, 6);
    ctx.fillRect(19, hy, 2, 6);
    fillRoundedRect(ctx, 2, hy + 5, 2, 6, '#0284c7');
    fillRoundedRect(ctx, 20, hy + 5, 2, 6, '#0284c7');
  } else if (cfg.accessory === 'beanie') {
    fillRoundedRect(ctx, 6, hy - 1, 12, 3, '#ef4444');
    fillRoundedRect(ctx, 4, hy + 1, 16, 3, '#ef4444');
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(4, hy + 2, 16, 2);
    fillRoundedRect(ctx, 10, hy - 3, 4, 3, '#f8fafc');
  } else if (cfg.accessory === 'cap') {
    ctx.fillStyle = '#2563eb';
    ctx.fillRect(7, hy - 1, 10, 1);
    ctx.fillRect(5, hy, 14, 2);
    ctx.fillRect(4, hy + 1, 16, 2);
    ctx.fillStyle = '#1d4ed8';
    if (dir === 'down') ctx.fillRect(4, hy + 2, 16, 2);
    if (dir === 'left') ctx.fillRect(2, hy + 2, 7, 2);
    if (dir === 'right') ctx.fillRect(15, hy + 2, 7, 2);
  }

  return s;
}

export function getAvatarSpriteSet(cfg: AvatarConfig): AvatarSpriteSet {
  const key = hashAvatar(cfg);
  const existing = avatarCache.get(key);
  if (existing) return existing;

  const dirs: Direction[] = ['down', 'up', 'left', 'right'];
  const poses: AvatarPose[] = [
    'idle',
    'walk1',
    'walk2',
    'sit1',
    'sit2',
    'dance1',
    'dance2',
    'wave',
  ];

  const frames = {} as Record<`${Direction}_${AvatarPose}`, SpriteSurface>;
  for (const dir of dirs) {
    for (const pose of poses) {
      frames[`${dir}_${pose}`] = drawAvatarFrame(cfg, dir, pose);
    }
  }

  const set = { frames };
  if (avatarCache.size > 80) {
    const firstKey = avatarCache.keys().next().value;
    if (firstKey) avatarCache.delete(firstKey);
  }
  avatarCache.set(key, set);
  return set;
}

const previewUrlCache = new Map<string, string>();

export function getAvatarPreviewUrl(cfg: AvatarConfig, dir: Direction = 'down'): string {
  const key = `${hashAvatar(cfg)}:${dir}`;
  const hit = previewUrlCache.get(key);
  if (hit) return hit;

  const set = getAvatarSpriteSet(cfg);
  const frame = set.frames[`${dir}_idle`];
  const c = document.createElement('canvas');
  c.width = 48;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(frame as CanvasImageSource, 0, 0, 48, 64);
  }
  const url = c.toDataURL();
  if (previewUrlCache.size > 120) {
    const first = previewUrlCache.keys().next().value;
    if (first) previewUrlCache.delete(first);
  }
  previewUrlCache.set(key, url);
  return url;
}
