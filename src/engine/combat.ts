import type { SfxName } from '../audio/soundEngine';
import type { AvatarConfig, AvatarSkin, Direction } from '../types/avatar';
import type { WeaponId } from '../types/realtime';
import type { SimPlayer } from './simulation';

export const MAX_HP = 100;
export const REGEN_DELAY_MS = 5000;
export const REGEN_RATE_PER_SEC = 12;
export const RESPAWN_COUNTDOWN_MS = 3000;
export const SPAWN_PROTECTION_MS = 2500;
export const CRIT_CHANCE = 0.15;

export type WeaponKind = 'melee' | 'melee_aoe' | 'projectile' | 'boomerang';

export interface WeaponSpec {
  id: WeaponId;
  label: string;
  kind: WeaponKind;
  damage: number;
  range: number;
  arcRad?: number;
  speed?: number;
  cooldownMs: number;
  windupMs: number;
  activeMs: number;
  recoverMs: number;
  knockback: number;
  shake: number;
  color: string;
  glow: string;
  sfx: SfxName;
  slowsTarget?: boolean;
}

export const WEAPON_SPECS: Record<WeaponId, WeaponSpec> = {
  fists: {
    id: 'fists',
    label: 'Fists',
    kind: 'melee',
    damage: 15,
    range: 46,
    arcRad: Math.PI * 0.65,
    cooldownMs: 380,
    windupMs: 45,
    activeMs: 90,
    recoverMs: 85,
    knockback: 55,
    shake: 2.5,
    color: '#f8fafc',
    glow: '#fbbf24',
    sfx: 'punch',
  },
  saber_red: {
    id: 'saber_red',
    label: 'Red Lightsaber',
    kind: 'melee',
    damage: 26,
    range: 68,
    arcRad: Math.PI * 0.85,
    cooldownMs: 520,
    windupMs: 75,
    activeMs: 115,
    recoverMs: 100,
    knockback: 75,
    shake: 4,
    color: '#ef4444',
    glow: '#fca5a5',
    sfx: 'lightsaber',
  },
  saber_blue: {
    id: 'saber_blue',
    label: 'Blue Lightsaber',
    kind: 'melee',
    damage: 22,
    range: 66,
    arcRad: Math.PI * 0.8,
    cooldownMs: 440,
    windupMs: 60,
    activeMs: 105,
    recoverMs: 90,
    knockback: 65,
    shake: 3.5,
    color: '#38bdf8',
    glow: '#bae6fd',
    sfx: 'lightsaber',
  },
  saber_green: {
    id: 'saber_green',
    label: 'Green Lightsaber',
    kind: 'melee',
    damage: 20,
    range: 60,
    arcRad: Math.PI * 0.78,
    cooldownMs: 340,
    windupMs: 45,
    activeMs: 90,
    recoverMs: 80,
    knockback: 55,
    shake: 3,
    color: '#4ade80',
    glow: '#bbf7d0',
    sfx: 'lightsaber',
  },
  hulk_smash: {
    id: 'hulk_smash',
    label: 'Hulk Smash',
    kind: 'melee_aoe',
    damage: 30,
    range: 74,
    arcRad: Math.PI * 2,
    cooldownMs: 760,
    windupMs: 110,
    activeMs: 140,
    recoverMs: 120,
    knockback: 145,
    shake: 6.5,
    color: '#22c55e',
    glow: '#86efac',
    sfx: 'hulkSmash',
  },
  blaster: {
    id: 'blaster',
    label: 'E-11 Blaster',
    kind: 'projectile',
    damage: 18,
    range: 340,
    speed: 420,
    cooldownMs: 420,
    windupMs: 40,
    activeMs: 90,
    recoverMs: 85,
    knockback: 45,
    shake: 2.5,
    color: '#ef4444',
    glow: '#fecaca',
    sfx: 'blaster',
  },
  cap_shield: {
    id: 'cap_shield',
    label: 'Vibranium Shield',
    kind: 'boomerang',
    damage: 22,
    range: 230,
    speed: 310,
    cooldownMs: 650,
    windupMs: 80,
    activeMs: 110,
    recoverMs: 100,
    knockback: 85,
    shake: 3.5,
    color: '#2563eb',
    glow: '#ef4444',
    sfx: 'shieldThrow',
  },
  batarang: {
    id: 'batarang',
    label: 'Golden Batarang',
    kind: 'boomerang',
    damage: 19,
    range: 250,
    speed: 360,
    cooldownMs: 500,
    windupMs: 55,
    activeMs: 95,
    recoverMs: 85,
    knockback: 55,
    shake: 2.5,
    color: '#facc15',
    glow: '#fef08a',
    sfx: 'batarang',
  },
  web_shooter: {
    id: 'web_shooter',
    label: 'Web-Shooters',
    kind: 'projectile',
    damage: 16,
    range: 270,
    speed: 380,
    cooldownMs: 400,
    windupMs: 40,
    activeMs: 90,
    recoverMs: 80,
    knockback: 35,
    shake: 2,
    color: '#f8fafc',
    glow: '#cbd5e1',
    sfx: 'webShot',
    slowsTarget: true,
  },
  bubble_wand: {
    id: 'bubble_wand',
    label: 'Bubble Wand',
    kind: 'projectile',
    damage: 17,
    range: 265,
    speed: 290,
    cooldownMs: 390,
    windupMs: 50,
    activeMs: 95,
    recoverMs: 85,
    knockback: 45,
    shake: 2,
    color: '#67e8f9',
    glow: '#f472b6',
    sfx: 'bubblePop',
    slowsTarget: true,
  },
  star_smash: {
    id: 'star_smash',
    label: 'Star Smash',
    kind: 'melee_aoe',
    damage: 28,
    range: 70,
    arcRad: Math.PI * 2,
    cooldownMs: 700,
    windupMs: 100,
    activeMs: 130,
    recoverMs: 115,
    knockback: 135,
    shake: 6,
    color: '#f472b6',
    glow: '#fde047',
    sfx: 'starSmash',
  },
  pixel_sword: {
    id: 'pixel_sword',
    label: 'Pixel Sword',
    kind: 'melee',
    damage: 23,
    range: 66,
    arcRad: Math.PI * 0.88,
    cooldownMs: 460,
    windupMs: 65,
    activeMs: 105,
    recoverMs: 95,
    knockback: 75,
    shake: 3.5,
    color: '#e2e8f0',
    glow: '#38bdf8',
    sfx: 'swordSlash',
  },
  shuriken: {
    id: 'shuriken',
    label: 'Shuriken',
    kind: 'projectile',
    damage: 15,
    range: 295,
    speed: 450,
    cooldownMs: 310,
    windupMs: 40,
    activeMs: 90,
    recoverMs: 80,
    knockback: 32,
    shake: 1.8,
    color: '#22d3ee',
    glow: '#a5f3fc',
    sfx: 'shurikenThrow',
  },
  arcane_staff: {
    id: 'arcane_staff',
    label: 'Arcane Staff',
    kind: 'projectile',
    damage: 21,
    range: 280,
    speed: 320,
    cooldownMs: 500,
    windupMs: 85,
    activeMs: 100,
    recoverMs: 100,
    knockback: 60,
    shake: 3,
    color: '#a855f7',
    glow: '#e9d5ff',
    sfx: 'arcaneCast',
    slowsTarget: true,
  },
  pixel_bow: {
    id: 'pixel_bow',
    label: 'Pixel Bow',
    kind: 'projectile',
    damage: 20,
    range: 360,
    speed: 500,
    cooldownMs: 460,
    windupMs: 90,
    activeMs: 95,
    recoverMs: 90,
    knockback: 48,
    shake: 2.4,
    color: '#4ade80',
    glow: '#bbf7d0',
    sfx: 'bowShot',
  },
  plasma_hammer: {
    id: 'plasma_hammer',
    label: 'Plasma Hammer',
    kind: 'melee_aoe',
    damage: 29,
    range: 72,
    arcRad: Math.PI * 2,
    cooldownMs: 720,
    windupMs: 110,
    activeMs: 135,
    recoverMs: 120,
    knockback: 140,
    shake: 6,
    color: '#38bdf8',
    glow: '#fde047',
    sfx: 'plasmaHammer',
  },
};

export function getWeaponForSkin(skin?: AvatarSkin): WeaponSpec {
  switch (skin) {
    case 'captain_america':
      return WEAPON_SPECS.cap_shield;
    case 'spider_man':
      return WEAPON_SPECS.web_shooter;
    case 'hulk':
      return WEAPON_SPECS.hulk_smash;
    case 'batman':
      return WEAPON_SPECS.batarang;
    case 'darth_vader':
      return WEAPON_SPECS.saber_red;
    case 'luke_skywalker':
      return WEAPON_SPECS.saber_blue;
    case 'yoda':
      return WEAPON_SPECS.saber_green;
    case 'stormtrooper':
      return WEAPON_SPECS.blaster;
    case 'spongebob':
      return WEAPON_SPECS.bubble_wand;
    case 'patrick_star':
      return WEAPON_SPECS.star_smash;
    case 'none':
    default:
      return WEAPON_SPECS.fists;
  }
}

export function getWeaponForAvatar(avatar?: AvatarConfig): WeaponSpec {
  if (avatar?.skin && avatar.skin !== 'none') {
    return getWeaponForSkin(avatar.skin);
  }
  switch (avatar?.characterClass) {
    case 'knight':
      return WEAPON_SPECS.pixel_sword;
    case 'cyber_ninja':
      return WEAPON_SPECS.shuriken;
    case 'mage':
      return WEAPON_SPECS.arcane_staff;
    case 'ranger':
      return WEAPON_SPECS.pixel_bow;
    case 'mecha':
      return WEAPON_SPECS.plasma_hammer;
    case 'office':
    default:
      return WEAPON_SPECS.fists;
  }
}

export interface ActiveSlashEffect {
  id: string;
  weaponId: WeaponId;
  x: number;
  y: number;
  angle: number;
  range: number;
  arcRad: number;
  color: string;
  glow: string;
  kind: 'arc' | 'shockwave';
  combo?: 0 | 1;
  createdAt: number;
  durationMs: number;
}

export interface ActiveProjectile {
  id: string;
  attackId: string;
  ownerId: string;
  ownerName: string;
  weaponId: WeaponId;
  x: number;
  y: number;
  startX: number;
  startY: number;
  vx: number;
  vy: number;
  speed: number;
  maxRange: number;
  travelled: number;
  returning: boolean;
  spin: number;
  color: string;
  glow: string;
  trail?: Array<{ x: number; y: number }>;
  hitIds: Set<string>;
  isLocalOwned: boolean;
}

export interface FloatingCombatText {
  id: string;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  isCrit: boolean;
  life: number;
  maxLife: number;
}

export function angleToDirection(angle: number): Direction {
  const deg = (angle * 180) / Math.PI;
  if (deg >= -45 && deg < 45) return 'right';
  if (deg >= 45 && deg < 135) return 'down';
  if (deg >= -135 && deg < -45) return 'up';
  return 'left';
}

function normalizeAngleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

export function computeMeleeHits(
  attacker: SimPlayer,
  targets: SimPlayer[],
  angle: number,
  weapon: WeaponSpec,
  now: number
): SimPlayer[] {
  const hits: SimPlayer[] = [];
  const halfArc = (weapon.arcRad ?? Math.PI * 0.7) / 2;

  for (const target of targets) {
    if (target.userId === attacker.userId) continue;
    if (target.isDead) continue;
    if (now < target.spawnProtectedUntil) continue;

    const dx = target.x - attacker.x;
    const dy = target.y - attacker.y;
    const dist = Math.hypot(dx, dy);
    if (dist > weapon.range + 12) continue;

    if (weapon.kind === 'melee_aoe' || dist < 14) {
      hits.push(target);
      continue;
    }

    const toTargetAngle = Math.atan2(dy, dx);
    if (normalizeAngleDiff(toTargetAngle, angle) <= halfArc) {
      hits.push(target);
    }
  }
  return hits;
}

export function rollDamage(baseDamage: number): { amount: number; isCrit: boolean } {
  const isCrit = Math.random() < CRIT_CHANCE;
  const variance = 0.9 + Math.random() * 0.2;
  const amount = Math.max(1, Math.round(baseDamage * variance * (isCrit ? 1.5 : 1)));
  return { amount, isCrit };
}
