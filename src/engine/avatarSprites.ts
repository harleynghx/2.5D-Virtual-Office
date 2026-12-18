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
    ctx.fillRect(6, 28, 12, 3);
  }

  // Legs / Shoes
  if (isSit) {
    // Compact seated thighs & tucked shoes
    ctx.fillStyle = pants;
    ctx.fillRect(7, 22, 10, 3);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(7, 25, 4, 2);
    ctx.fillRect(13, 25, 4, 2);
  } else {
    const leftLegY = pose === 'walk1' ? 23 : pose === 'walk2' ? 24 : 24;
    const rightLegY = pose === 'walk2' ? 23 : pose === 'walk1' ? 24 : 24;
    const leftH = pose === 'walk1' ? 4 : 5;
    const rightH = pose === 'walk2' ? 4 : 5;

    ctx.fillStyle = pants;
    ctx.fillRect(7, leftLegY + Math.min(0, bobY), 4, leftH);
    ctx.fillStyle = pantsDark;
    ctx.fillRect(13, rightLegY + Math.min(0, bobY), 4, rightH);
    // Shoes
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(7, leftLegY + leftH + Math.min(0, bobY), 4, 2);
    ctx.fillRect(13, rightLegY + rightH + Math.min(0, bobY), 4, 2);
  }

  // Torso / Outfit
  const ty = (isSit ? 13 : 15) + bobY;
  ctx.fillStyle = outfitDark;
  ctx.fillRect(6, ty, 12, 9);
  ctx.fillStyle = outfit;
  ctx.fillRect(7, ty, 10, 8);
  ctx.fillStyle = outfitLight;
  ctx.fillRect(8, ty + 1, 8, 2);

  if (cfg.outfitStyle === 'hoodie') {
    ctx.fillStyle = outfitDark;
    ctx.fillRect(10, ty + 5, 4, 3);
    if (dir === 'down') {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(9, ty + 2, 1, 3);
      ctx.fillRect(14, ty + 2, 1, 3);
    }
  } else if (cfg.outfitStyle === 'blazer') {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(10, ty, 4, 6);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(11, ty + 1, 2, 4);
  } else if (cfg.outfitStyle === 'overalls') {
    ctx.fillStyle = pants;
    ctx.fillRect(7, ty + 3, 10, 6);
    ctx.fillRect(8, ty, 2, 3);
    ctx.fillRect(14, ty, 2, 3);
  }

  // Arms (animated typing when sitting)
  if (isSit) {
    const lTap = pose === 'sit1' ? -1 : 0;
    const rTap = pose === 'sit2' ? -1 : 0;
    if (dir === 'up') {
      // Reaching forward toward desk keyboard
      ctx.fillStyle = outfitDark;
      ctx.fillRect(5, ty - 1 + lTap, 2, 5);
      ctx.fillRect(17, ty - 1 + rTap, 2, 5);
      ctx.fillStyle = skin;
      ctx.fillRect(5, ty - 2 + lTap, 2, 2);
      ctx.fillRect(17, ty - 2 + rTap, 2, 2);
    } else if (dir === 'down') {
      ctx.fillStyle = outfitDark;
      ctx.fillRect(5, ty + 1, 2, 5);
      ctx.fillRect(17, ty + 1, 2, 5);
      ctx.fillStyle = skin;
      ctx.fillRect(7, ty + 5 + lTap, 3, 2);
      ctx.fillRect(14, ty + 5 + rTap, 3, 2);
    } else if (dir === 'left') {
      ctx.fillStyle = outfitDark;
      ctx.fillRect(3, ty + 2 + lTap, 4, 2);
      ctx.fillStyle = skin;
      ctx.fillRect(2, ty + 2 + lTap, 2, 2);
    } else {
      ctx.fillStyle = outfitDark;
      ctx.fillRect(17, ty + 2 + rTap, 4, 2);
      ctx.fillStyle = skin;
      ctx.fillRect(20, ty + 2 + rTap, 2, 2);
    }
  } else {
    const leftArmY =
      pose === 'dance1' ? ty - 3 : pose === 'wave' ? ty - 4 : pose === 'walk1' ? ty + 1 : ty;
    const rightArmY =
      pose === 'dance2' ? ty - 3 : pose === 'walk2' ? ty + 1 : ty;

    ctx.fillStyle = outfitDark;
    ctx.fillRect(4, leftArmY, 2, 6);
    ctx.fillRect(18, rightArmY, 2, 6);
    ctx.fillStyle = skin;
    ctx.fillRect(4, leftArmY + 5, 2, 2);
    ctx.fillRect(18, rightArmY + 5, 2, 2);
  }

  // Head
  const hy = (isSit ? 2 : 4) + bobY;
  ctx.fillStyle = skinShadow;
  ctx.fillRect(6, hy + 1, 12, 11);
  ctx.fillStyle = skin;
  ctx.fillRect(7, hy + 1, 10, 10);

  // Face features (except when facing up)
  if (dir === 'down') {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(9, hy + 6, 2, 2);
    ctx.fillRect(13, hy + 6, 2, 2);
    // Rosy cheeks
    ctx.fillStyle = 'rgba(244, 114, 182, 0.45)';
    ctx.fillRect(8, hy + 8, 2, 1);
    ctx.fillRect(14, hy + 8, 2, 1);
  } else if (dir === 'left') {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(8, hy + 6, 2, 2);
  } else if (dir === 'right') {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(14, hy + 6, 2, 2);
  }

  // Beard accessory (before hair edges)
  if (cfg.accessory === 'beard' && dir !== 'up') {
    ctx.fillStyle = hairDark;
    if (dir === 'down') {
      ctx.fillRect(7, hy + 9, 10, 3);
    } else if (dir === 'left') {
      ctx.fillRect(7, hy + 9, 6, 3);
    } else {
      ctx.fillRect(11, hy + 9, 6, 3);
    }
  }

  // Hair styles
  ctx.fillStyle = hair;
  if (cfg.hairStyle === 'short') {
    ctx.fillRect(6, hy, 12, 4);
    if (dir === 'up') {
      ctx.fillRect(6, hy + 3, 12, 7);
    } else {
      ctx.fillRect(6, hy + 2, 2, 4);
      ctx.fillRect(16, hy + 2, 2, 4);
    }
  } else if (cfg.hairStyle === 'spiky') {
    ctx.fillRect(6, hy + 1, 12, 3);
    ctx.fillRect(7, hy - 1, 2, 2);
    ctx.fillRect(11, hy - 2, 2, 3);
    ctx.fillRect(15, hy - 1, 2, 2);
    if (dir === 'up') ctx.fillRect(6, hy + 3, 12, 7);
  } else if (cfg.hairStyle === 'bob') {
    ctx.fillRect(5, hy, 14, 4);
    ctx.fillRect(5, hy + 3, 2, 8);
    ctx.fillRect(17, hy + 3, 2, 8);
    if (dir === 'up') ctx.fillRect(6, hy + 3, 12, 8);
  } else if (cfg.hairStyle === 'long') {
    ctx.fillRect(5, hy, 14, 4);
    ctx.fillRect(5, hy + 3, 2, 11);
    ctx.fillRect(17, hy + 3, 2, 11);
    if (dir === 'up') ctx.fillRect(6, hy + 3, 12, 11);
  } else if (cfg.hairStyle === 'curly') {
    ctx.fillRect(5, hy - 1, 14, 5);
    ctx.fillRect(4, hy + 2, 3, 5);
    ctx.fillRect(17, hy + 2, 3, 5);
    if (dir === 'up') ctx.fillRect(5, hy + 3, 14, 7);
  } else if (cfg.hairStyle === 'bun') {
    ctx.fillRect(6, hy + 1, 12, 3);
    ctx.fillStyle = hairDark;
    ctx.fillRect(9, hy - 2, 6, 3);
    ctx.fillStyle = hair;
    if (dir === 'up') ctx.fillRect(6, hy + 3, 12, 7);
  }

  // Top accessories
  if (cfg.accessory === 'glasses' && dir !== 'up') {
    ctx.fillStyle = '#0f172a';
    if (dir === 'down') {
      ctx.fillRect(8, hy + 5, 4, 3);
      ctx.fillRect(12, hy + 6, 1, 1);
      ctx.fillRect(13, hy + 5, 4, 3);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(9, hy + 6, 2, 1);
      ctx.fillRect(14, hy + 6, 2, 1);
    } else if (dir === 'left') {
      ctx.fillRect(7, hy + 5, 5, 3);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(8, hy + 6, 2, 1);
    } else {
      ctx.fillRect(12, hy + 5, 5, 3);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(14, hy + 6, 2, 1);
    }
  } else if (cfg.accessory === 'headphones') {
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(5, hy - 1, 14, 2);
    ctx.fillStyle = '#0284c7';
    ctx.fillRect(4, hy + 4, 2, 5);
    ctx.fillRect(18, hy + 4, 2, 5);
  } else if (cfg.accessory === 'beanie') {
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(6, hy - 1, 12, 4);
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(6, hy + 2, 12, 2);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(10, hy - 3, 4, 2);
  } else if (cfg.accessory === 'cap') {
    ctx.fillStyle = '#2563eb';
    ctx.fillRect(6, hy, 12, 3);
    ctx.fillStyle = '#1d4ed8';
    if (dir === 'down') ctx.fillRect(6, hy + 2, 12, 2);
    if (dir === 'left') ctx.fillRect(3, hy + 2, 6, 2);
    if (dir === 'right') ctx.fillRect(15, hy + 2, 6, 2);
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
