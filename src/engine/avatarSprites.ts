import type { AvatarConfig, Direction } from '../types/avatar';
import { getOfficePetSpriteSet, type OfficePetPose } from './officePetSprite';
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
  pose: AvatarPose,
  hideLightsaber = false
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

  // Helper: Iconic glowing lightsaber rising from hero's hand
  const drawLightsaber = (
    hx: number,
    hyBase: number,
    glowColor: string,
    auraColor: string,
    bladeLen = 13
  ) => {
    const topY = Math.max(0, hyBase - bladeLen);
    const len = Math.max(3, hyBase - topY);
    // Soft outer plasma aura
    ctx.fillStyle = auraColor;
    ctx.fillRect(hx - 1, Math.max(0, topY - 1), 3, len + 2);
    // Vibrant plasma blade
    ctx.fillStyle = glowColor;
    ctx.fillRect(hx - 1, topY, 3, len);
    // Crisp bright white core
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(hx, topY + 1, 1, Math.max(1, len - 1));
    // Metallic silver/dark hilt
    ctx.fillStyle = '#334155';
    ctx.fillRect(hx - 1, hyBase, 3, 1);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(hx, hyBase + 1, 1, 3);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(hx, hyBase + 2, 1, 1);
  };

  // Helper: E-11 Stormtrooper Blaster
  const drawBlaster = (bx: number, by: number, facingLeft: boolean) => {
    if (facingLeft) {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(bx - 4, by, 6, 2);
      ctx.fillStyle = '#475569';
      ctx.fillRect(bx - 3, by - 1, 3, 1);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(bx, by + 1, 2, 2);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(bx - 5, by, 1, 1);
    } else {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(bx, by, 6, 2);
      ctx.fillStyle = '#475569';
      ctx.fillRect(bx + 1, by - 1, 3, 1);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(bx, by + 1, 2, 2);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(bx + 6, by, 1, 1);
    }
  };

  // Helper: Spider-Man wrist web-shooter strand + tiny web burst
  const drawWebBurst = (wx: number, wy: number, facingLeft: boolean) => {
    const dirX = facingLeft ? -1 : 1;
    // Wrist shooter cuff
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(wx, wy, 2, 1);
    // Crisp white web strand
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(wx + dirX * 2, wy - 1, 1, 1);
    ctx.fillRect(wx + dirX * 3, wy - 2, 1, 1);
    ctx.fillRect(wx + dirX * 4, wy - 3, 1, 1);
    // Tiny 3-pixel web burst at tip
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(wx + dirX * 5, wy - 4, 1, 1);
    ctx.fillRect(wx + dirX * 5, wy - 2, 1, 1);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(wx + dirX * 4, wy - 5, 1, 1);
  };

  // Helper: Batman sleek golden Batarang
  const drawBatarang = (bx: number, by: number) => {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(bx, by + 1, 5, 2);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(bx, by, 1, 2);
    ctx.fillRect(bx + 2, by + 1, 1, 2);
    ctx.fillRect(bx + 4, by, 1, 2);
    ctx.fillStyle = '#fde047';
    ctx.fillRect(bx + 1, by + 1, 3, 1);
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
    if (isSit) drawCapShield(dir === 'left' ? 12 : 15, ty + 1);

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

    // Iconic wrist web-shooter & white web-strand burst
    if (dir === 'left') {
      drawWebBurst(isSit ? 4 : 5, isSit ? ty + 2 + lTap : leftArmY + 3, true);
    } else if (dir !== 'up') {
      drawWebBurst(isSit ? 17 : 17, isSit ? ty + 2 + rTap : rightArmY + 3, false);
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
      // Iconic oversized Hulk Smash Fists (3x3 with highlight & knuckle shadow)
      ctx.fillStyle = '#15803d';
      ctx.fillRect(3, leftArmY + 3, 3, 3);
      ctx.fillRect(18, rightArmY + 3, 3, 3);
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(3, leftArmY + 3, 3, 2);
      ctx.fillRect(18, rightArmY + 3, 3, 2);
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(3, leftArmY + 3, 2, 1);
      ctx.fillRect(18, rightArmY + 3, 2, 1);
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

  if (skinId === 'batman') {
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

    // Iconic golden Batarang in hand
    if (!isSit) {
      if (dir === 'left') drawBatarang(1, leftArmY + 2);
      else if (dir !== 'up') drawBatarang(18, rightArmY + 2);
    }
    return s;
  }

  if (skinId === 'darth_vader') {
    // Flowing dark Sith cape behind body
    if (dir === 'down' && !isSit) {
      fillRoundedRect(ctx, 4, ty + 1, 16, 10, '#0f172a');
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(6, ty + 2, 12, 7);
    }

    // Black armored legs & boots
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

    // Armored black torso + chest life-support panel (red/blue/green LEDs)
    fillRoundedRect(ctx, 7, ty, 10, 6, '#0f172a');
    fillRoundedRect(ctx, 8, ty, 8, 5, '#1e293b');
    ctx.fillStyle = '#334155';
    ctx.fillRect(8, ty + 4, 8, 1);
    if (dir === 'down') {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(10, ty + 1, 4, 3);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(10, ty + 1, 1, 1);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(12, ty + 1, 1, 1);
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(11, ty + 2, 1, 1);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(13, ty + 2, 1, 1);
    }

    // Arms & gloves
    if (isSit) {
      fillRoundedRect(ctx, 5, ty + 1, 2, 4, '#1e293b');
      fillRoundedRect(ctx, 17, ty + 1, 2, 4, '#1e293b');
      fillRoundedRect(ctx, 5, ty + 3, 2, 2, '#0f172a');
      fillRoundedRect(ctx, 17, ty + 3, 2, 2, '#0f172a');
    } else {
      fillRoundedRect(ctx, 5, leftArmY, 2, 4, '#1e293b');
      fillRoundedRect(ctx, 17, rightArmY, 2, 4, '#1e293b');
      fillRoundedRect(ctx, 5, leftArmY + 3, 2, 2, '#0f172a');
      fillRoundedRect(ctx, 17, rightArmY + 3, 2, 2, '#0f172a');
    }

    // Full draped back cape when facing up
    if (dir === 'up' && !isSit) {
      fillRoundedRect(ctx, 4, ty, 16, 10, '#0f172a');
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(6, ty + 1, 12, 8);
    }

    // Glossy round Vader helmet + flared lower rim + visor eyes + respirator grill
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(3, hy + 9, 18, 4);
    ctx.fillRect(4, hy + 12, 16, 2);
    fillCircleHead(ctx, 4, hy, 16, 14, '#0f172a');
    fillCircleHead(ctx, 5, hy, 14, 13, '#1e293b');
    ctx.fillStyle = '#475569';
    ctx.fillRect(8, hy + 1, 8, 1);
    ctx.fillRect(7, hy + 2, 3, 1);

    if (dir === 'down') {
      // Glossy dark visor lenses with cute white glint
      fillRoundedRect(ctx, 6, hy + 5, 5, 4, '#020617');
      fillRoundedRect(ctx, 13, hy + 5, 5, 4, '#020617');
      ctx.fillStyle = '#64748b';
      ctx.fillRect(7, hy + 6, 1, 1);
      ctx.fillRect(14, hy + 6, 1, 1);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(8, hy + 6, 1, 1);
      ctx.fillRect(15, hy + 6, 1, 1);
      // Silver triangular respirator grill
      ctx.fillStyle = '#64748b';
      ctx.fillRect(10, hy + 9, 4, 3);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(10, hy + 10, 1, 2);
      ctx.fillRect(13, hy + 10, 1, 2);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(11, hy + 10, 2, 1);
      ctx.fillRect(11, hy + 12, 2, 1);
    } else if (dir === 'left') {
      fillRoundedRect(ctx, 5, hy + 5, 5, 4, '#020617');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(6, hy + 6, 1, 1);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(5, hy + 9, 4, 3);
    } else if (dir === 'right') {
      fillRoundedRect(ctx, 14, hy + 5, 5, 4, '#020617');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(17, hy + 6, 1, 1);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(15, hy + 9, 4, 3);
    }

    // Iconic glowing Red Lightsaber
    if (!hideLightsaber) {
      const saberX = dir === 'left' ? 3 : 20;
      const saberY = isSit ? ty + 1 : rightArmY + 1;
      drawLightsaber(saberX, saberY, '#ef4444', 'rgba(239, 68, 68, 0.45)', 14);
    }
    return s;
  }

  if (skinId === 'luke_skywalker') {
    // Cream Jedi pants + brown boots
    if (isSit) {
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(8, 23, 8, 2);
      fillRoundedRect(ctx, 8, 25, 3, 2, '#78350f');
      fillRoundedRect(ctx, 13, 25, 3, 2, '#78350f');
    } else {
      ctx.fillStyle = '#d6d3d1';
      ctx.fillRect(8, leftLegY + Math.min(0, bobY), 3, leftH);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(13, rightLegY + Math.min(0, bobY), 3, rightH);
      fillRoundedRect(ctx, 8, leftLegY + leftH + Math.min(0, bobY), 3, 2, '#78350f');
      fillRoundedRect(ctx, 13, rightLegY + rightH + Math.min(0, bobY), 3, 2, '#78350f');
    }

    // Warm cream/tan Jedi tunic + brown Jedi belt
    fillRoundedRect(ctx, 7, ty, 10, 6, '#d6c7a9');
    fillRoundedRect(ctx, 8, ty, 8, 5, '#e7dec8');
    ctx.fillStyle = '#78350f';
    ctx.fillRect(7, ty + 4, 10, 1);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(11, ty + 4, 2, 1);
    if (dir === 'down') {
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(10, ty, 1, 4);
      ctx.fillRect(13, ty, 1, 4);
    }

    // Rounded sleeves & hands
    if (isSit) {
      fillRoundedRect(ctx, 5, ty + 1, 2, 4, '#e7dec8');
      fillRoundedRect(ctx, 17, ty + 1, 2, 4, '#e7dec8');
      fillRoundedRect(ctx, 5, ty + 3, 2, 2, '#fed7aa');
      fillRoundedRect(ctx, 17, ty + 3, 2, 2, '#fed7aa');
    } else {
      fillRoundedRect(ctx, 5, leftArmY, 2, 4, '#d6c7a9');
      fillRoundedRect(ctx, 17, rightArmY, 2, 4, '#d6c7a9');
      ctx.fillStyle = '#fed7aa';
      ctx.fillRect(5, leftArmY + 3, 2, 2);
      ctx.fillRect(17, rightArmY + 3, 2, 2);
    }

    // Cute round peach face + sparkly eyes + rosy cheeks + tousled sandy-blonde hair
    fillCircleHead(ctx, 4, hy, 16, 14, '#e0a375');
    fillCircleHead(ctx, 5, hy, 14, 13, '#fed7aa');
    if (dir === 'down') {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(7, hy + 6, 2, 3);
      ctx.fillRect(15, hy + 6, 2, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(7, hy + 6, 1, 1);
      ctx.fillRect(15, hy + 6, 1, 1);
      ctx.fillStyle = 'rgba(244, 114, 182, 0.6)';
      ctx.fillRect(5, hy + 9, 2, 2);
      ctx.fillRect(17, hy + 9, 2, 2);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
      ctx.fillRect(11, hy + 10, 2, 1);
    } else if (dir === 'left') {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(6, hy + 6, 2, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(6, hy + 6, 1, 1);
      ctx.fillStyle = 'rgba(244, 114, 182, 0.6)';
      ctx.fillRect(7, hy + 9, 2, 2);
    } else if (dir === 'right') {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(16, hy + 6, 2, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(17, hy + 6, 1, 1);
      ctx.fillStyle = 'rgba(244, 114, 182, 0.6)';
      ctx.fillRect(15, hy + 9, 2, 2);
    }

    // Tousled sandy-blonde hair dome + highlight
    ctx.fillStyle = '#eab308';
    ctx.fillRect(7, hy - 1, 10, 1);
    ctx.fillRect(5, hy, 14, 2);
    ctx.fillRect(4, hy + 2, 16, 2);
    if (dir === 'up') {
      fillCircleHead(ctx, 4, hy, 16, 12, '#eab308');
    } else {
      ctx.fillRect(4, hy + 3, 2, 4);
      ctx.fillRect(18, hy + 3, 2, 4);
      ctx.fillRect(9, hy + 3, 2, 2);
      ctx.fillRect(13, hy + 3, 2, 1);
    }
    ctx.fillStyle = '#fde047';
    ctx.fillRect(8, hy + 1, 8, 1);

    // Iconic glowing Blue Lightsaber
    if (!hideLightsaber) {
      const saberX = dir === 'left' ? 3 : 20;
      const saberY = isSit ? ty + 1 : rightArmY + 1;
      drawLightsaber(saberX, saberY, '#38bdf8', 'rgba(56, 189, 248, 0.45)', 14);
    }
    return s;
  }

  if (skinId === 'yoda') {
    // Cozy short Jedi robe + tiny green feet
    if (isSit) {
      ctx.fillStyle = '#78350f';
      ctx.fillRect(8, 23, 8, 2);
      fillRoundedRect(ctx, 8, 25, 3, 2, '#22c55e');
      fillRoundedRect(ctx, 13, 25, 3, 2, '#22c55e');
    } else {
      ctx.fillStyle = '#78350f';
      ctx.fillRect(8, leftLegY + Math.min(0, bobY), 3, leftH - 1);
      ctx.fillRect(13, rightLegY + Math.min(0, bobY), 3, rightH - 1);
      fillRoundedRect(ctx, 8, leftLegY + leftH + Math.min(0, bobY) - 1, 3, 2, '#22c55e');
      fillRoundedRect(ctx, 13, rightLegY + rightH + Math.min(0, bobY) - 1, 3, 2, '#22c55e');
    }

    // Cozy tan & brown Jedi outer mantle
    fillRoundedRect(ctx, 7, ty + 1, 10, 6, '#78350f');
    fillRoundedRect(ctx, 8, ty + 1, 8, 5, '#d6c7a9');
    ctx.fillStyle = '#78350f';
    ctx.fillRect(7, ty + 1, 3, 4);
    ctx.fillRect(14, ty + 1, 3, 4);
    ctx.fillStyle = '#451a03';
    ctx.fillRect(8, ty + 5, 8, 1);

    // Stubby sleeves & tiny green hands
    if (isSit) {
      fillRoundedRect(ctx, 5, ty + 2, 2, 3, '#78350f');
      fillRoundedRect(ctx, 17, ty + 2, 2, 3, '#78350f');
      fillRoundedRect(ctx, 5, ty + 4, 2, 2, '#4ade80');
      fillRoundedRect(ctx, 17, ty + 4, 2, 2, '#4ade80');
    } else {
      fillRoundedRect(ctx, 5, leftArmY + 1, 2, 3, '#78350f');
      fillRoundedRect(ctx, 17, rightArmY + 1, 2, 3, '#78350f');
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(5, leftArmY + 3, 2, 2);
      ctx.fillRect(17, rightArmY + 3, 2, 2);
    }

    // Iconic long pointed green ears extending left & right with soft pink inner ear
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(0, hy + 5, 5, 2);
    ctx.fillRect(1, hy + 7, 4, 1);
    ctx.fillRect(19, hy + 5, 5, 2);
    ctx.fillRect(19, hy + 7, 4, 1);
    ctx.fillStyle = '#fda4af';
    ctx.fillRect(1, hy + 6, 3, 1);
    ctx.fillRect(20, hy + 6, 3, 1);

    // Ultra-cute round bright sage-green Yoda head
    fillCircleHead(ctx, 4, hy + 1, 16, 13, '#22c55e');
    fillCircleHead(ctx, 5, hy + 1, 14, 12, '#4ade80');
    // Tiny white hair wisps
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(4, hy + 4, 2, 1);
    ctx.fillRect(18, hy + 4, 2, 1);
    ctx.fillRect(8, hy + 1, 8, 1);

    if (dir === 'down') {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(7, hy + 6, 2, 3);
      ctx.fillRect(15, hy + 6, 2, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(7, hy + 6, 1, 1);
      ctx.fillRect(15, hy + 6, 1, 1);
      ctx.fillStyle = 'rgba(244, 114, 182, 0.6)';
      ctx.fillRect(5, hy + 9, 2, 2);
      ctx.fillRect(17, hy + 9, 2, 2);
      ctx.fillStyle = '#14532d';
      ctx.fillRect(10, hy + 10, 4, 1);
    } else if (dir === 'left') {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(6, hy + 6, 2, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(6, hy + 6, 1, 1);
      ctx.fillStyle = 'rgba(244, 114, 182, 0.6)';
      ctx.fillRect(7, hy + 9, 2, 2);
    } else if (dir === 'right') {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(16, hy + 6, 2, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(17, hy + 6, 1, 1);
      ctx.fillStyle = 'rgba(244, 114, 182, 0.6)';
      ctx.fillRect(15, hy + 9, 2, 2);
    }

    // Iconic glowing Green Mini-Lightsaber
    if (!hideLightsaber) {
      const saberX = dir === 'left' ? 3 : 20;
      const saberY = isSit ? ty + 2 : rightArmY + 2;
      drawLightsaber(saberX, saberY, '#22c55e', 'rgba(34, 197, 94, 0.45)', 10);
    }
    return s;
  }

  if (skinId === 'dr_doom') {
    const drawDoomEnergy = (ex: number, ey: number) => {
      ctx.fillStyle = 'rgba(34, 197, 94, 0.4)';
      ctx.fillRect(ex - 2, ey - 2, 5, 5);
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(ex - 1, ey - 1, 3, 3);
      ctx.fillStyle = '#bbf7d0';
      ctx.fillRect(ex, ey, 1, 1);
    };

    // Flowing emerald Latverian cloak behind body
    if (dir === 'down' && !isSit) {
      fillRoundedRect(ctx, 4, ty + 1, 16, 10, '#14532d');
      ctx.fillStyle = '#166534';
      ctx.fillRect(6, ty + 2, 12, 7);
    }

    // Armored steel legs & boots
    if (isSit) {
      ctx.fillStyle = '#475569';
      ctx.fillRect(8, 23, 8, 2);
      fillRoundedRect(ctx, 8, 25, 3, 2, '#64748b');
      fillRoundedRect(ctx, 13, 25, 3, 2, '#64748b');
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(8, 25, 1, 1);
      ctx.fillRect(13, 25, 1, 1);
    } else {
      ctx.fillStyle = '#64748b';
      ctx.fillRect(8, leftLegY + Math.min(0, bobY), 3, leftH);
      ctx.fillRect(13, rightLegY + Math.min(0, bobY), 3, rightH);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(8, leftLegY + Math.min(0, bobY), 1, leftH);
      ctx.fillRect(13, rightLegY + Math.min(0, bobY), 1, rightH);
      fillRoundedRect(ctx, 8, leftLegY + leftH + Math.min(0, bobY), 3, 2, '#475569');
      fillRoundedRect(ctx, 13, rightLegY + rightH + Math.min(0, bobY), 3, 2, '#475569');
    }

    // Steel breastplate draped in emerald tunic + leather belt + gold clasps
    fillRoundedRect(ctx, 7, ty, 10, 6, '#64748b');
    fillRoundedRect(ctx, 8, ty, 8, 5, '#94a3b8');
    fillRoundedRect(ctx, 7, ty, 3, 6, '#15803d');
    fillRoundedRect(ctx, 14, ty, 3, 6, '#15803d');
    ctx.fillStyle = '#166534';
    ctx.fillRect(8, ty + 1, 1, 4);
    ctx.fillRect(15, ty + 1, 1, 4);
    ctx.fillStyle = '#78350f';
    ctx.fillRect(7, ty + 4, 10, 1);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(11, ty + 4, 2, 1);
    if (dir === 'down') {
      // Twin gold cloak clasps + chest chain
      ctx.fillStyle = '#eab308';
      ctx.fillRect(7, ty, 2, 2);
      ctx.fillRect(15, ty, 2, 2);
      ctx.fillStyle = '#fde047';
      ctx.fillRect(8, ty, 1, 1);
      ctx.fillRect(15, ty, 1, 1);
      ctx.fillStyle = '#eab308';
      ctx.fillRect(9, ty + 1, 6, 1);
    }

    // Emerald cloak sleeves + silver steel gauntlets
    if (isSit) {
      if (dir === 'up') {
        fillRoundedRect(ctx, 5, ty - 1 + lTap, 2, 4, '#15803d');
        fillRoundedRect(ctx, 17, ty - 1 + rTap, 2, 4, '#15803d');
        fillRoundedRect(ctx, 5, ty - 2 + lTap, 2, 2, '#94a3b8');
        fillRoundedRect(ctx, 17, ty - 2 + rTap, 2, 2, '#94a3b8');
      } else if (dir === 'down') {
        fillRoundedRect(ctx, 5, ty + 1, 2, 4, '#15803d');
        fillRoundedRect(ctx, 17, ty + 1, 2, 4, '#15803d');
        fillRoundedRect(ctx, 8, ty + 4 + lTap, 2, 2, '#94a3b8');
        fillRoundedRect(ctx, 14, ty + 4 + rTap, 2, 2, '#94a3b8');
      } else if (dir === 'left') {
        fillRoundedRect(ctx, 4, ty + 2 + lTap, 4, 2, '#15803d');
        fillRoundedRect(ctx, 3, ty + 2 + lTap, 2, 2, '#94a3b8');
      } else {
        fillRoundedRect(ctx, 16, ty + 2 + rTap, 4, 2, '#15803d');
        fillRoundedRect(ctx, 19, ty + 2 + rTap, 2, 2, '#94a3b8');
      }
    } else {
      fillRoundedRect(ctx, 5, leftArmY, 2, 4, '#15803d');
      fillRoundedRect(ctx, 17, rightArmY, 2, 4, '#15803d');
      fillRoundedRect(ctx, 5, leftArmY + 3, 2, 2, '#94a3b8');
      fillRoundedRect(ctx, 17, rightArmY + 3, 2, 2, '#94a3b8');
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(5, leftArmY + 3, 1, 1);
      ctx.fillRect(17, rightArmY + 3, 1, 1);
    }

    // Full draped emerald back cape when facing up
    if (dir === 'up' && !isSit) {
      fillRoundedRect(ctx, 4, ty, 16, 10, '#14532d');
      ctx.fillStyle = '#166534';
      ctx.fillRect(6, ty + 1, 12, 8);
      ctx.fillStyle = '#15803d';
      ctx.fillRect(10, ty + 2, 4, 6);
    }

    // Iconic deep emerald hood
    fillCircleHead(ctx, 4, hy, 16, 14, '#14532d');
    fillCircleHead(ctx, 5, hy, 14, 13, '#166534');
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(8, hy + 1, 8, 1);

    if (dir === 'down') {
      // Sculpted steel iron mask inside hood
      fillRoundedRect(ctx, 6, hy + 3, 12, 10, '#94a3b8');
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(7, hy + 3, 10, 2);
      ctx.fillStyle = '#475569';
      ctx.fillRect(6, hy + 5, 1, 7);
      ctx.fillRect(17, hy + 5, 1, 7);
      // Dark eye sockets + glowing emerald eyes
      ctx.fillStyle = '#020617';
      ctx.fillRect(7, hy + 5, 4, 3);
      ctx.fillRect(13, hy + 5, 4, 3);
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(8, hy + 6, 2, 1);
      ctx.fillRect(14, hy + 6, 2, 1);
      ctx.fillStyle = '#ecfdf5';
      ctx.fillRect(9, hy + 6, 1, 1);
      ctx.fillRect(14, hy + 6, 1, 1);
      // Cheek rivets
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(7, hy + 9, 1, 1);
      ctx.fillRect(16, hy + 9, 1, 1);
      // Iconic vertical mouth grille slits
      ctx.fillStyle = '#334155';
      ctx.fillRect(9, hy + 9, 6, 3);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(10, hy + 9, 1, 3);
      ctx.fillRect(12, hy + 9, 1, 3);
      ctx.fillRect(14, hy + 9, 1, 3);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(9, hy + 9, 1, 3);
      ctx.fillRect(11, hy + 9, 1, 3);
      ctx.fillRect(13, hy + 9, 1, 3);
    } else if (dir === 'left') {
      fillRoundedRect(ctx, 5, hy + 4, 6, 9, '#94a3b8');
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(5, hy + 4, 5, 1);
      ctx.fillStyle = '#020617';
      ctx.fillRect(5, hy + 6, 4, 2);
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(6, hy + 6, 2, 1);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(6, hy + 9, 1, 3);
      ctx.fillRect(8, hy + 9, 1, 3);
    } else if (dir === 'right') {
      fillRoundedRect(ctx, 13, hy + 4, 6, 9, '#94a3b8');
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(14, hy + 4, 5, 1);
      ctx.fillStyle = '#020617';
      ctx.fillRect(15, hy + 6, 4, 2);
      ctx.fillStyle = '#4ade80';
      ctx.fillRect(16, hy + 6, 2, 1);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(15, hy + 9, 1, 3);
      ctx.fillRect(17, hy + 9, 1, 3);
    } else {
      // Hood back folds
      ctx.fillStyle = '#14532d';
      ctx.fillRect(10, hy + 3, 4, 8);
      ctx.fillStyle = '#15803d';
      ctx.fillRect(11, hy + 4, 2, 6);
    }

    // Mystic emerald energy orb in gauntlet
    if (!isSit) {
      if (dir === 'left') drawDoomEnergy(4, leftArmY + 3);
      else if (dir !== 'up') drawDoomEnergy(19, rightArmY + 3);
    }
    return s;
  }

  // Stormtrooper — crisp white plastoid armor with black under-suit joints
  if (isSit) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(8, 23, 8, 2);
    fillRoundedRect(ctx, 8, 25, 3, 2, '#f8fafc');
    fillRoundedRect(ctx, 13, 25, 3, 2, '#f8fafc');
  } else {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(8, leftLegY + Math.min(0, bobY), 3, leftH);
    ctx.fillRect(13, rightLegY + Math.min(0, bobY), 3, rightH);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(8, leftLegY + Math.min(0, bobY), 3, 2);
    ctx.fillRect(13, rightLegY + Math.min(0, bobY), 3, 2);
    fillRoundedRect(ctx, 8, leftLegY + leftH + Math.min(0, bobY), 3, 2, '#e2e8f0');
    fillRoundedRect(ctx, 13, rightLegY + rightH + Math.min(0, bobY), 3, 2, '#e2e8f0');
  }

  // White chest plate + black belt seam
  fillRoundedRect(ctx, 7, ty, 10, 6, '#cbd5e1');
  fillRoundedRect(ctx, 8, ty, 8, 5, '#f8fafc');
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(7, ty + 4, 10, 1);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(10, ty + 4, 1, 1);
  ctx.fillRect(13, ty + 4, 1, 1);

  // Arms & white/black gloves
  if (isSit) {
    fillRoundedRect(ctx, 5, ty + 1, 2, 4, '#f8fafc');
    fillRoundedRect(ctx, 17, ty + 1, 2, 4, '#f8fafc');
    fillRoundedRect(ctx, 5, ty + 3, 2, 2, '#0f172a');
    fillRoundedRect(ctx, 17, ty + 3, 2, 2, '#0f172a');
  } else {
    fillRoundedRect(ctx, 5, leftArmY, 2, 4, '#e2e8f0');
    fillRoundedRect(ctx, 17, rightArmY, 2, 4, '#e2e8f0');
    fillRoundedRect(ctx, 5, leftArmY + 3, 2, 2, '#0f172a');
    fillRoundedRect(ctx, 17, rightArmY + 3, 2, 2, '#0f172a');
  }

  // Glossy crisp white round Imperial helmet
  fillCircleHead(ctx, 4, hy, 16, 14, '#cbd5e1');
  fillCircleHead(ctx, 5, hy, 14, 13, '#f8fafc');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(8, hy + 1, 8, 1);

  if (dir === 'down') {
    // Black brow band
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(5, hy + 4, 14, 1);
    // Cute rounded black visor eyes + white glint
    fillRoundedRect(ctx, 6, hy + 5, 5, 4, '#0f172a');
    fillRoundedRect(ctx, 13, hy + 5, 5, 4, '#0f172a');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(7, hy + 6, 1, 1);
    ctx.fillRect(14, hy + 6, 1, 1);
    // Black frown vocoder + blue cheek vents
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(9, hy + 10, 6, 1);
    ctx.fillRect(8, hy + 11, 2, 1);
    ctx.fillRect(14, hy + 11, 2, 1);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(5, hy + 10, 2, 1);
    ctx.fillRect(17, hy + 10, 2, 1);
  } else if (dir === 'left') {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(5, hy + 4, 7, 1);
    fillRoundedRect(ctx, 5, hy + 5, 5, 4, '#0f172a');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(6, hy + 6, 1, 1);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(11, hy + 10, 3, 1);
  } else if (dir === 'right') {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(12, hy + 4, 7, 1);
    fillRoundedRect(ctx, 14, hy + 5, 5, 4, '#0f172a');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(17, hy + 6, 1, 1);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(10, hy + 10, 3, 1);
  }

  // Iconic E-11 Blaster in hand
  if (dir === 'left') {
    drawBlaster(isSit ? 4 : 5, isSit ? ty + 2 : leftArmY + 2, true);
  } else if (dir !== 'up') {
    drawBlaster(isSit ? 17 : 17, isSit ? ty + 2 : rightArmY + 2, false);
  }
  return s;
}

function drawCartoonSkinFrame(
  skin: 'spongebob' | 'patrick_star',
  dir: Direction,
  pose: AvatarPose
): SpriteSurface {
  const s = createSurface(24, 32);
  const ctx = get2DContext(s);
  const sitting = pose === 'sit1' || pose === 'sit2';
  const bob = pose === 'walk1' || pose === 'walk2' ? -1 : pose === 'dance1' ? -2 : pose === 'dance2' ? 1 : 0;
  const top = (sitting ? 3 : 4) + bob;
  const waist = top + 16;
  const feet = sitting ? 25 : Math.min(26 + bob, 27);
  const profile = dir === 'left' || dir === 'right';
  const back = dir === 'up';
  const mirror = dir === 'right';
  const rect = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(mirror ? 24 - x - w : x, y, w, h);
  };
  const round = (x: number, y: number, w: number, h: number, color: string) =>
    fillRoundedRect(ctx, mirror ? 24 - x - w : x, y, w, h, color);

  const leftFoot = feet - (pose === 'walk1' || pose === 'dance1' ? 2 : 0);
  const rightFoot = feet - (pose === 'walk2' || pose === 'dance2' ? 2 : 0);
  const leftArm = sitting ? waist + (pose === 'sit1' ? 1 : 2) : waist - 4 + (pose === 'walk1' ? -1 : 0);
  const rightArm = sitting ? waist + (pose === 'sit2' ? 1 : 2) : waist - 4 + (pose === 'walk2' ? -1 : 0);

  if (!sitting) round(6, 29, 12, 2, 'rgba(15,23,42,0.24)');

  if (skin === 'spongebob') {
    const yellow = '#f5d85c';
    const shade = '#c39b35';
    const shirt = '#fff8e7';
    const brown = '#80522f';
    const ink = '#253044';
    const headX = profile ? 6 : 4;
    const headW = profile ? 13 : 16;

    // Socks, shiny shoes, and animated arms.
    for (const [x, y] of [[8, leftFoot], [13, rightFoot]]) {
      rect(x + 1, y - 3, 2, 2, yellow);
      rect(x, y - 1, 3, 2, shirt);
      rect(x, y, 3, 1, '#60a5fa');
      round(x - (profile ? 1 : 0), y + 1, 4, 3, ink);
      rect(x, y + 1, 2, 1, '#64748b');
    }
    if (pose === 'wave' || pose === 'dance1') {
      rect(3, top + 8, 2, 6, shade);
      round(2, top + 6, 3, 3, yellow);
    } else {
      round(3, leftArm, 3, 5, yellow);
      rect(3, leftArm, 3, 2, shirt);
    }
    if (!profile) {
      round(18, rightArm, 3, 5, yellow);
      rect(18, rightArm, 3, 2, shirt);
    }

    // The sponge's rounded square silhouette, porous texture, and square pants.
    round(headX, top, headW, 16, shade);
    round(headX + 1, top + 1, headW - 2, 14, yellow);
    rect(headX + 2, top + 1, headW - 4, 2, '#ffeaa0');
    rect(headX + headW - 3, top + 4, 1, 10, '#e1bb42');
    for (const [x, y] of [[headX + 1, top + 3], [headX + headW - 3, top + 5], [headX + 2, top + 11], [headX + headW - 4, top + 13]]) {
      rect(x, y, 2, 2, '#d9b342');
    }
    round(headX + 1, waist - 1, headW - 2, 4, shirt);
    round(headX + 1, waist + 2, headW - 2, 4, brown);
    rect(headX + 2, waist + 2, headW - 4, 1, '#4e3527');
    if (!back) {
      const tieX = profile ? 8 : 11;
      rect(tieX, waist, 2, 3, '#d64545');
      rect(tieX - 1, waist + 2, 4, 1, '#b92f35');
    }

    if (!back) {
      const eyes = profile ? [7] : [6, 12];
      for (const x of eyes) {
        round(x, top + 4, 6, 6, '#d4ae49');
        round(x, top + 4, 5, 6, '#fffdf5');
        const irisX = x + (profile ? 0 : 1);
        round(irisX, top + 5, 4, 4, '#549de0');
        rect(irisX + 1, top + 6, 2, 2, '#293852');
        rect(irisX, top + 6, 1, 1, '#a7ddfa');
        rect(x + 1, top + 3, 1, 1, '#a77e31');
        rect(x + 3, top + 3, 1, 1, '#a77e31');
      }
      if (profile) {
        round(5, top + 9, 3, 2, '#fce38a');
        rect(7, top + 12, 1, 1, '#a66a31');
        rect(8, top + 13, 3, 1, '#a66a31');
        rect(8, top + 12, 1, 1, '#fffaf0');
        rect(10, top + 11, 2, 1, '#eda47c');
      } else {
        round(11, top + 9, 2, 2, '#fce38a');
        rect(8, top + 12, 1, 1, '#a66a31');
        rect(15, top + 12, 1, 1, '#a66a31');
        rect(9, top + 13, 6, 1, '#a66a31');
        rect(10, top + 12, 2, 1, '#fffaf0');
        rect(13, top + 12, 2, 1, '#fffaf0');
        rect(6, top + 11, 2, 1, '#eda47c');
        rect(16, top + 11, 2, 1, '#eda47c');
      }
    }
  } else {
    const pink = '#f5a0ab';
    const shade = '#bb637e';
    const light = '#ffc1c6';
    const green = '#91d653';
    const purple = '#a76bc5';
    const ink = '#352c47';

    // Starfish toes and broad arms, with the same step and wave timings as the avatars.
    round(7, leftFoot - 2, 5, 5, shade);
    round(8, leftFoot - 2, 4, 4, pink);
    round(12, rightFoot - 2, 5, 5, shade);
    round(12, rightFoot - 2, 4, 4, pink);
    if (pose === 'wave' || pose === 'dance1') {
      round(3, top + 7, 4, 7, shade);
      rect(4, top + 7, 2, 6, pink);
    } else {
      round(2, leftArm, 7, 4, shade);
      rect(3, leftArm, 5, 3, pink);
      rect(2, leftArm + 1, 1, 2, light);
    }
    if (!profile) {
      round(15, rightArm, 7, 4, shade);
      rect(16, rightArm, 5, 3, pink);
    }

    // A pointed head with a broad, rounded starfish body.
    const widths = [2, 4, 4, 6, 6, 8, 8, 10, 10, 12, 12, 14, 14, 16, 16, 16, 16, 14];
    for (let row = 0; row < widths.length; row++) {
      const width = profile ? Math.max(2, widths[row] - 2) : widths[row];
      const x = 12 - width / 2;
      rect(x, top + row, width, 1, shade);
      if (width > 2) rect(x + 1, top + row, width - 2, 1, row < 5 ? light : pink);
    }
    const shortsX = profile ? 7 : 5;
    const shortsWidth = profile ? 10 : 14;
    const shortsTop = waist + 1;
    // A curved waistband and two shorter cuffs leave the round belly and feet visible.
    round(shortsX, shortsTop, shortsWidth, 5, '#579b42');
    round(shortsX + 1, shortsTop, shortsWidth - 2, 4, green);
    rect(shortsX + 2, shortsTop, shortsWidth - 4, 1, '#b9e879');
    round(shortsX + 1, shortsTop + 3, shortsWidth / 2 - 1, 3, green);
    round(shortsX + shortsWidth / 2, shortsTop + 3, shortsWidth / 2 - 1, 3, green);
    rect(shortsX + shortsWidth / 2 - 1, shortsTop + 4, 1, 2, '#579b42');
    // Small lavender flowers on the swim trunks.
    const flowerX = shortsX + 2;
    rect(flowerX + 1, shortsTop + 1, 1, 3, purple);
    rect(flowerX, shortsTop + 2, 3, 1, purple);
    rect(shortsX + shortsWidth - 4, shortsTop + 2, 2, 2, purple);

    if (!back) {
      const eyes = profile ? [8] : [8, 12];
      for (const x of eyes) {
        round(x, top + 9, 4, 5, '#fffaf3');
        rect(x + 1, top + 11, 1, 2, ink);
        rect(x + 1, top + 8, 2, 1, shade);
      }
      if (profile) {
        rect(8, top + 13, 3, 1, ink);
        rect(9, top + 14, 2, 1, '#dc627e');
      } else {
        rect(10, top + 13, 4, 1, ink);
        rect(11, top + 14, 2, 1, '#dc627e');
        rect(7, top + 13, 2, 1, '#eb8497');
        rect(15, top + 13, 2, 1, '#eb8497');
      }
    }
  }
  return s;
}

function drawPikachuSkinFrame(
  dir: Direction,
  pose: AvatarPose
): SpriteSurface {
  const s = createSurface(24, 32);
  const ctx = get2DContext(s);
  const sitting = pose === 'sit1' || pose === 'sit2';
  const bob =
    pose === 'dance1'
      ? -2
      : pose === 'dance2'
      ? 1
      : pose === 'walk1' || pose === 'walk2'
      ? -1
      : 0;
  const petPose: OfficePetPose =
    pose === 'walk1'
      ? 'walk1'
      : pose === 'walk2'
      ? 'walk3'
      : pose === 'dance1'
      ? 'walk2'
      : pose === 'dance2'
      ? 'walk4'
      : pose === 'wave'
      ? 'walk1'
      : 'idle';

  if (!sitting) {
    fillRoundedRect(ctx, 6, 29, 12, 2, 'rgba(15,23,42,0.24)');
  }

  const sprite = getOfficePetSpriteSet().frames[`${dir}_${petPose}`];
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(sprite as CanvasImageSource, 1, (sitting ? 7 : 9) + bob);

  if (pose === 'wave' || pose === 'dance1') {
    ctx.fillStyle = '#facc15';
    ctx.fillRect(19, 6 + bob, 2, 2);
    ctx.fillRect(21, 4 + bob, 2, 2);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(20, 5 + bob, 1, 1);
  }
  return s;
}

function drawAvatarFrame(
  cfg: AvatarConfig,
  dir: Direction,
  pose: AvatarPose,
  hideLightsaber = false
): SpriteSurface {
  if (cfg.skin === 'pikachu') {
    return drawPikachuSkinFrame(dir, pose);
  }
  if (cfg.skin === 'spongebob' || cfg.skin === 'patrick_star') {
    return drawCartoonSkinFrame(cfg.skin, dir, pose);
  }
  if (cfg.skin && cfg.skin !== 'none') {
    return drawSuperheroSkinFrame(cfg.skin, dir, pose, hideLightsaber);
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

export function getAvatarSpriteSet(
  cfg: AvatarConfig,
  opts?: { hideLightsaber?: boolean }
): AvatarSpriteSet {
  const hideLightsaber = Boolean(opts?.hideLightsaber);
  const key = hashAvatar(cfg) + (hideLightsaber ? ':nosaber' : '');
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
      frames[`${dir}_${pose}`] = drawAvatarFrame(cfg, dir, pose, hideLightsaber);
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
