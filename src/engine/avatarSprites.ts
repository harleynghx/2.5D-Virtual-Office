import type { AvatarConfig, Direction } from '../types/avatar';
import { createSurface, get2DContext, shadeHex, type SpriteSurface } from './spriteCompiler';

export type AvatarPose = 'idle' | 'walk1' | 'walk2' | 'sit1' | 'sit2' | 'dance1' | 'dance2' | 'wave';

export interface AvatarSpriteSet {
  frames: Record<`${Direction}_${AvatarPose}`, SpriteSurface>;
}

const avatarCache = new Map<string, AvatarSpriteSet>();

function hashAvatar(cfg: AvatarConfig): string {
  return JSON.stringify([
    cfg.skinColor,
    cfg.hairStyle,
    cfg.hairColor,
    cfg.outfitStyle,
    cfg.outfitColor,
    cfg.pantsColor,
    cfg.accessory,
  ]);
}

function drawAvatarFrame(
  cfg: AvatarConfig,
  dir: Direction,
  pose: AvatarPose
): SpriteSurface {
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

  // Ground shadow
  if (!isSit) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.fillRect(7, 28, 10, 3);
  }

  // Smaller stubby legs & shoes
  if (isSit) {
    ctx.fillStyle = pants;
    ctx.fillRect(8, 23, 8, 2);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(8, 25, 3, 2);
    ctx.fillRect(13, 25, 3, 2);
  } else {
    const leftLegY = pose === 'walk1' ? 23 : 24;
    const rightLegY = pose === 'walk2' ? 23 : 24;
    const leftH = pose === 'walk1' ? 3 : 4;
    const rightH = pose === 'walk2' ? 3 : 4;

    ctx.fillStyle = pants;
    ctx.fillRect(8, leftLegY + Math.min(0, bobY), 3, leftH);
    ctx.fillStyle = pantsDark;
    ctx.fillRect(13, rightLegY + Math.min(0, bobY), 3, rightH);
    // Shoes
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(8, leftLegY + leftH + Math.min(0, bobY), 3, 2);
    ctx.fillRect(13, rightLegY + rightH + Math.min(0, bobY), 3, 2);
  }

  // Smaller compact torso (8x6)
  const ty = (isSit ? 17 : 18) + bobY;
  ctx.fillStyle = outfitDark;
  ctx.fillRect(8, ty, 8, 6);
  ctx.fillStyle = outfit;
  ctx.fillRect(9, ty, 6, 5);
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

  // Compact stubby arms (animated typing when sitting)
  if (isSit) {
    const lTap = pose === 'sit1' ? -1 : 0;
    const rTap = pose === 'sit2' ? -1 : 0;
    if (dir === 'up') {
      ctx.fillStyle = outfitDark;
      ctx.fillRect(6, ty - 1 + lTap, 2, 4);
      ctx.fillRect(16, ty - 1 + rTap, 2, 4);
      ctx.fillStyle = skin;
      ctx.fillRect(6, ty - 2 + lTap, 2, 2);
      ctx.fillRect(16, ty - 2 + rTap, 2, 2);
    } else if (dir === 'down') {
      ctx.fillStyle = outfitDark;
      ctx.fillRect(6, ty + 1, 2, 4);
      ctx.fillRect(16, ty + 1, 2, 4);
      ctx.fillStyle = skin;
      ctx.fillRect(8, ty + 4 + lTap, 2, 2);
      ctx.fillRect(14, ty + 4 + rTap, 2, 2);
    } else if (dir === 'left') {
      ctx.fillStyle = outfitDark;
      ctx.fillRect(4, ty + 2 + lTap, 4, 2);
      ctx.fillStyle = skin;
      ctx.fillRect(3, ty + 2 + lTap, 2, 2);
    } else {
      ctx.fillStyle = outfitDark;
      ctx.fillRect(16, ty + 2 + rTap, 4, 2);
      ctx.fillStyle = skin;
      ctx.fillRect(19, ty + 2 + rTap, 2, 2);
    }
  } else {
    const leftArmY =
      pose === 'dance1' ? ty - 2 : pose === 'wave' ? ty - 3 : pose === 'walk1' ? ty + 1 : ty;
    const rightArmY =
      pose === 'dance2' ? ty - 2 : pose === 'walk2' ? ty + 1 : ty;

    ctx.fillStyle = outfitDark;
    ctx.fillRect(6, leftArmY, 2, 4);
    ctx.fillRect(16, rightArmY, 2, 4);
    ctx.fillStyle = skin;
    ctx.fillRect(6, leftArmY + 3, 2, 2);
    ctx.fillRect(16, rightArmY + 3, 2, 2);
  }

  // Big Chibi Head (16x13 outer / 14x12 inner)
  const hy = (isSit ? 3 : 4) + bobY;
  ctx.fillStyle = skinShadow;
  ctx.fillRect(4, hy + 1, 16, 13);
  ctx.fillStyle = skin;
  ctx.fillRect(5, hy + 1, 14, 12);

  // Expressive eyes + cheeks (except when facing up)
  if (dir === 'down') {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(7, hy + 7, 2, 3);
    ctx.fillRect(15, hy + 7, 2, 3);
    ctx.fillStyle = 'rgba(244, 114, 182, 0.5)';
    ctx.fillRect(6, hy + 10, 2, 1);
    ctx.fillRect(16, hy + 10, 2, 1);
  } else if (dir === 'left') {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(6, hy + 7, 2, 3);
    ctx.fillStyle = 'rgba(244, 114, 182, 0.45)';
    ctx.fillRect(7, hy + 10, 2, 1);
  } else if (dir === 'right') {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(16, hy + 7, 2, 3);
    ctx.fillStyle = 'rgba(244, 114, 182, 0.45)';
    ctx.fillRect(15, hy + 10, 2, 1);
  }

  // Beard accessory (before hair edges)
  if (cfg.accessory === 'beard' && dir !== 'up') {
    ctx.fillStyle = hairDark;
    if (dir === 'down') {
      ctx.fillRect(5, hy + 11, 14, 3);
    } else if (dir === 'left') {
      ctx.fillRect(5, hy + 11, 8, 3);
    } else {
      ctx.fillRect(11, hy + 11, 8, 3);
    }
  }

  // Hair styles fitted to 16px wide head
  ctx.fillStyle = hair;
  if (cfg.hairStyle === 'short') {
    ctx.fillRect(4, hy, 16, 4);
    if (dir === 'up') {
      ctx.fillRect(4, hy + 3, 16, 9);
    } else {
      ctx.fillRect(4, hy + 2, 2, 5);
      ctx.fillRect(18, hy + 2, 2, 5);
    }
  } else if (cfg.hairStyle === 'spiky') {
    ctx.fillRect(4, hy + 1, 16, 3);
    ctx.fillRect(5, hy - 1, 3, 2);
    ctx.fillRect(10, hy - 2, 4, 3);
    ctx.fillRect(16, hy - 1, 3, 2);
    if (dir === 'up') ctx.fillRect(4, hy + 3, 16, 9);
  } else if (cfg.hairStyle === 'bob') {
    ctx.fillRect(3, hy, 18, 4);
    ctx.fillRect(3, hy + 3, 2, 10);
    ctx.fillRect(19, hy + 3, 2, 10);
    if (dir === 'up') ctx.fillRect(4, hy + 3, 16, 10);
  } else if (cfg.hairStyle === 'long') {
    ctx.fillRect(3, hy, 18, 4);
    ctx.fillRect(3, hy + 3, 2, 13);
    ctx.fillRect(19, hy + 3, 2, 13);
    if (dir === 'up') ctx.fillRect(4, hy + 3, 16, 13);
  } else if (cfg.hairStyle === 'curly') {
    ctx.fillRect(3, hy - 1, 18, 5);
    ctx.fillRect(2, hy + 2, 3, 6);
    ctx.fillRect(19, hy + 2, 3, 6);
    if (dir === 'up') ctx.fillRect(3, hy + 3, 18, 9);
  } else if (cfg.hairStyle === 'bun') {
    ctx.fillRect(4, hy + 1, 16, 3);
    ctx.fillStyle = hairDark;
    ctx.fillRect(9, hy - 2, 6, 3);
    ctx.fillStyle = hair;
    if (dir === 'up') ctx.fillRect(4, hy + 3, 16, 9);
  }

  // Top accessories fitted to 16px wide head
  if (cfg.accessory === 'glasses' && dir !== 'up') {
    ctx.fillStyle = '#0f172a';
    if (dir === 'down') {
      ctx.fillRect(6, hy + 6, 5, 4);
      ctx.fillRect(11, hy + 7, 2, 1);
      ctx.fillRect(13, hy + 6, 5, 4);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(7, hy + 7, 3, 2);
      ctx.fillRect(14, hy + 7, 3, 2);
    } else if (dir === 'left') {
      ctx.fillRect(5, hy + 6, 6, 4);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(6, hy + 7, 3, 2);
    } else {
      ctx.fillRect(13, hy + 6, 6, 4);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(15, hy + 7, 3, 2);
    }
  } else if (cfg.accessory === 'headphones') {
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(3, hy - 1, 18, 2);
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(2, hy + 5, 2, 6);
    ctx.fillRect(20, hy + 5, 2, 6);
  } else if (cfg.accessory === 'beanie') {
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(4, hy - 1, 16, 4);
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(4, hy + 2, 16, 2);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(10, hy - 3, 4, 2);
  } else if (cfg.accessory === 'cap') {
    ctx.fillStyle = '#2563eb';
    ctx.fillRect(4, hy, 16, 3);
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
