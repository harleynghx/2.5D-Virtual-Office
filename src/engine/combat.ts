import type { SfxName } from '../audio/soundEngine';
import type { AvatarSkin, Direction } from '../types/avatar';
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
    knockback: 135,
    shake: 6,
    color: '#f472b6',
    glow: '#fde047',
    sfx: 'starSmash',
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
