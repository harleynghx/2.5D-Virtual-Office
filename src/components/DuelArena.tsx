import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { soundEngine } from '../audio/soundEngine';
import {
  getCombatAvatarSpriteSet,
  type CombatAvatarPose,
} from '../engine/avatarSprites';
import {
  angleToDirection,
  computeMeleeHits,
  getWeaponForAvatar,
  MAX_HP,
  REGEN_DELAY_MS,
  REGEN_RATE_PER_SEC,
  rollDamage,
  SPAWN_PROTECTION_MS,
  WEAPON_SPECS,
  type ActiveProjectile,
  type ActiveSlashEffect,
  type FloatingCombatText,
  type WeaponSpec,
} from '../engine/combat';
import {
  drawAimTelegraph,
  drawArenaDecal,
  drawDashAfterimage,
  drawImpactRing,
  drawProjectileEffect,
  drawSilhouetteHitFlash,
  drawSlashEffect,
  drawSlowEffect,
  drawUnderfootCooldownRing,
  type ArenaDecal,
  type ArenaDecalKind,
  type GroundImpactRing,
} from '../engine/combatVfx';
import { getCompanionPetSpriteSet } from '../engine/companionPetSprites';
import type { SimPlayer } from '../engine/simulation';
import type { SpriteSurface } from '../engine/spriteCompiler';
import { drawHeldWeapon } from '../engine/weaponSprites';
import {
  AVATAR_SKIN_META,
  CHARACTER_CLASS_META,
  COMPANION_PET_META,
  type AvatarConfig,
  type AvatarSkin,
  type CharacterClass,
  type CompanionPetSpecies,
  type Direction,
} from '../types/avatar';
import type {
  AttackPayload,
  DamagePayload,
  DuelEndPayload,
  HealthPackPickupPayload,
  HealthPackSpawnPayload,
  VelocityPayload,
  WeaponId,
} from '../types/realtime';

const ARENA_W = 880;
const ARENA_H = 540;
const ARENA_PAD = 28;
const PLAYER_RADIUS = 13;
const MOVE_SPEED = 195;
const DASH_DURATION_MS = 160;
const DASH_SPEED_MULT = 2.3;
const DASH_COOLDOWN_MS = 2200;
const AFTERIMAGE_INTERVAL_MS = 32;
const AFTERIMAGE_DURATION_MS = 200;
const DECAL_DURATION_MS = 1800;
const MAX_DECALS = 24;
const HP_PACK_INTERVAL_MS = 9000;
const HP_PACK_MAX = 3;
const HP_PACK_HEAL = 30;
const VEL_HEARTBEAT_MS = 180;
const HIT_FLASH_DURATION_MS = 180;

const PRACTICE_CLASSES: CharacterClass[] = [
  'office',
  'knight',
  'cyber_ninja',
  'mage',
  'ranger',
  'mecha',
];

const PRACTICE_SKINS: Exclude<AvatarSkin, 'none'>[] = [
  'captain_america',
  'spider_man',
  'hulk',
  'batman',
  'darth_vader',
  'luke_skywalker',
  'yoda',
  'stormtrooper',
  'spongebob',
  'patrick_star',
];

const PRACTICE_PETS: CompanionPetSpecies[] = [
  'none',
  'volt_mouse',
  'ember_lizard',
  'aqua_turtle',
  'sprout_frog',
  'fluff_fox',
  'ghost_imp',
];

interface Pillar {
  x: number;
  y: number;
  w: number;
  h: number;
}

const ARENA_PILLARS: Pillar[] = [
  { x: 220, y: 120, w: 48, h: 90 },
  { x: 612, y: 120, w: 48, h: 90 },
  { x: 220, y: 330, w: 48, h: 90 },
  { x: 612, y: 330, w: 48, h: 90 },
];

interface HealthPack {
  id: string;
  x: number;
  y: number;
  healAmount: number;
  spawnedAt: number;
}

interface ArenaParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  maxLife: number;
  size?: number;
  label?: string;
}

interface DashAfterimage {
  sprite: SpriteSurface;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
  color: string;
  createdAt: number;
  durationMs: number;
}

interface FighterCombatState {
  attackStartedAt: number;
  attackWeaponId: WeaponId;
  attackCombo: 0 | 1;
  dashUntil: number;
  dashCooldownUntil: number;
  dashVx: number;
  dashVy: number;
  lastAfterimageAt: number;
}

interface PracticeBotState {
  strafeSign: 1 | -1;
  strafeSwitchAt: number;
  nextAttackAt: number;
  dodgeUntil: number;
  dodgeVx: number;
  dodgeVy: number;
}

interface RemoteNetState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  receivedAt: number;
}

export interface DuelParticipant {
  userId: string;
  displayName: string;
  avatar: AvatarConfig;
}

export interface DuelArenaHandle {
  applyRemoteVelocity: (payload: VelocityPayload) => void;
  applyRemoteAttack: (payload: AttackPayload) => void;
  applyRemoteDamage: (payload: DamagePayload) => void;
  applyDuelEnd: (payload: DuelEndPayload) => void;
  applyHealthPackSpawn: (payload: HealthPackSpawnPayload) => void;
  applyHealthPackPickup: (payload: HealthPackPickupPayload) => void;
}

interface DuelArenaProps {
  duelId: string;
  isHost: boolean;
  localPlayer: DuelParticipant;
  opponent: DuelParticipant;
  practiceMode?: boolean;
  onBroadcastVel: (payload: VelocityPayload) => void;
  onBroadcastAttack: (payload: AttackPayload) => void;
  onBroadcastDamage: (payload: DamagePayload) => void;
  onBroadcastDuelEnd: (payload: DuelEndPayload) => void;
  onBroadcastHealthPackSpawn: (payload: HealthPackSpawnPayload) => void;
  onBroadcastHealthPackPickup: (payload: HealthPackPickupPayload) => void;
  onExit: () => void;
  handleRef?: React.MutableRefObject<DuelArenaHandle | null>;
}

function makeFighterCombatState(avatar: AvatarConfig): FighterCombatState {
  return {
    attackStartedAt: -99999,
    attackWeaponId: getWeaponForAvatar(avatar).id,
    attackCombo: 0,
    dashUntil: 0,
    dashCooldownUntil: 0,
    dashVx: 0,
    dashVy: 0,
    lastAfterimageAt: 0,
  };
}

function makeArenaFighter(
  p: DuelParticipant,
  x: number,
  y: number,
  dir: Direction,
  now: number
): SimPlayer {
  return {
    userId: p.userId,
    displayName: p.displayName,
    roleTitle: '',
    role: 'member',
    avatar: p.avatar,
    status: 'working',
    customStatus: '',
    heldItem: 'none',
    x,
    y,
    vx: 0,
    vy: 0,
    dir,
    sittingChairId: null,
    activeEmote: null,
    emoteExpiresAt: null,
    walkAnimTime: 0,
    isMoving: false,
    path: [],
    targetX: null,
    targetY: null,
    lastSeq: 0,
    lastVelAt: 0,
    speechText: null,
    speechExpiresAt: 0,
    hp: MAX_HP,
    maxHp: MAX_HP,
    displayHp: MAX_HP,
    isDead: false,
    lastDamagedAt: now,
    isRegenerating: false,
    hitFlashUntil: 0,
    spawnProtectedUntil: now + SPAWN_PROTECTION_MS,
    attackAnimUntil: 0,
    attackAngle: 0,
    slowedUntil: 0,
    knockbackVx: 0,
    knockbackVy: 0,
  };
}

function weaponToDecalKind(weaponId: WeaponId): ArenaDecalKind | null {
  switch (weaponId) {
    case 'hulk_smash':
      return 'cracked_earth';
    case 'star_smash':
      return 'starfish_splash';
    case 'plasma_hammer':
      return 'emp_scorch';
    case 'arcane_staff':
      return 'arcane_rune';
    case 'blaster':
    case 'saber_red':
    case 'saber_blue':
    case 'saber_green':
      return 'laser_burn';
    case 'bubble_wand':
      return 'bubble_puddle';
    case 'web_shooter':
      return 'web_splat';
    default:
      return null;
  }
}

function collidesWithPillar(x: number, y: number, r: number): boolean {
  for (const p of ARENA_PILLARS) {
    const cx = Math.max(p.x, Math.min(x, p.x + p.w));
    const cy = Math.max(p.y, Math.min(y, p.y + p.h));
    if (Math.hypot(x - cx, y - cy) < r) return true;
  }
  return false;
}

function clampToArena(x: number, y: number, r: number): { x: number; y: number } {
  return {
    x: Math.max(ARENA_PAD + r, Math.min(ARENA_W - ARENA_PAD - r, x)),
    y: Math.max(ARENA_PAD + r, Math.min(ARENA_H - ARENA_PAD - r, y)),
  };
}

function projectWithCollisions(
  startX: number,
  startY: number,
  dx: number,
  dy: number
): { x: number; y: number } {
  const clampedStart = clampToArena(startX, startY, PLAYER_RADIUS);
  let x = clampedStart.x;
  let y = clampedStart.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-3) return { x, y };

  const steps = Math.max(1, Math.ceil(dist / 8));
  const stepX = dx / steps;
  const stepY = dy / steps;
  for (let s = 0; s < steps; s++) {
    const nx = clampToArena(x + stepX, y, PLAYER_RADIUS).x;
    if (!collidesWithPillar(nx, y, PLAYER_RADIUS)) x = nx;
    const ny = clampToArena(x, y + stepY, PLAYER_RADIUS).y;
    if (!collidesWithPillar(x, ny, PLAYER_RADIUS)) y = ny;
  }
  return { x, y };
}

function segmentIntersectsRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  r: Pillar
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let tMin = 0;
  let tMax = 1;

  if (Math.abs(dx) < 1e-8) {
    if (x1 < r.x || x1 > r.x + r.w) return false;
  } else {
    let t1 = (r.x - x1) / dx;
    let t2 = (r.x + r.w - x1) / dx;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  if (Math.abs(dy) < 1e-8) {
    if (y1 < r.y || y1 > r.y + r.h) return false;
  } else {
    let t1 = (r.y - y1) / dy;
    let t2 = (r.y + r.h - y1) / dy;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  return tMax >= tMin && tMax >= 0 && tMin <= 1;
}

function hasLineOfSight(x1: number, y1: number, x2: number, y2: number): boolean {
  for (const p of ARENA_PILLARS) {
    if (segmentIntersectsRect(x1, y1, x2, y2, p)) return false;
  }
  return true;
}

function isOpponentInRange(
  me: SimPlayer,
  opp: SimPlayer,
  mouseX: number,
  mouseY: number,
  weapon: WeaponSpec
): boolean {
  if (me.isDead || opp.isDead) return false;
  const dx = opp.x - me.x;
  const dy = opp.y - me.y;
  const dist = Math.hypot(dx, dy);
  if (!hasLineOfSight(me.x, me.y, opp.x, opp.y)) return false;

  if (weapon.kind === 'melee_aoe') {
    return dist <= weapon.range + 12;
  }

  const aimAngle = Math.atan2(mouseY - (me.y - 4), mouseX - me.x);
  if (weapon.kind === 'melee') {
    if (dist > weapon.range + 12) return false;
    if (dist < 14) return true;
    const toOpp = Math.atan2(dy, dx);
    let diff = toOpp - aimAngle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return Math.abs(diff) <= (weapon.arcRad ?? Math.PI * 0.7) / 2;
  }

  if (dist > weapon.range + 20) return false;
  const dirX = Math.cos(aimAngle);
  const dirY = Math.sin(aimAngle);
  const along = dx * dirX + dy * dirY;
  if (along < 0 || along > weapon.range + 20) return false;
  const perp = Math.abs(dx * -dirY + dy * dirX);
  return perp <= 26;
}

function pickSafePackSpot(): { x: number; y: number } {
  for (let i = 0; i < 20; i++) {
    const x = ARENA_PAD + 70 + Math.random() * (ARENA_W - (ARENA_PAD + 70) * 2);
    const y = ARENA_PAD + 50 + Math.random() * (ARENA_H - (ARENA_PAD + 50) * 2);
    if (!collidesWithPillar(x, y, 28)) return { x, y };
  }
  return { x: ARENA_W / 2, y: ARENA_H / 2 };
}

function resolveCombatPose(
  p: SimPlayer,
  combat: FighterCombatState,
  now: number
): { pose: CombatAvatarPose; lungePx: number } {
  const weapon = WEAPON_SPECS[combat.attackWeaponId] ?? WEAPON_SPECS.fists;
  const totalMs = weapon.windupMs + weapon.activeMs + weapon.recoverMs;
  const elapsed = now - combat.attackStartedAt;
  const isRanged = weapon.kind === 'projectile' || weapon.kind === 'boomerang';

  if (combat.attackStartedAt > 0 && elapsed >= 0 && elapsed < totalMs) {
    if (elapsed < weapon.windupMs) {
      const t = weapon.windupMs > 0 ? elapsed / weapon.windupMs : 1;
      return { pose: 'atk_windup', lungePx: -3 * t };
    }
    if (elapsed < weapon.windupMs + weapon.activeMs) {
      const t = weapon.activeMs > 0 ? (elapsed - weapon.windupMs) / weapon.activeMs : 1;
      return {
        pose: 'atk_active',
        lungePx: isRanged ? -3.5 * (1 - t) : 6 * (1 - t * 0.25),
      };
    }
    const recT =
      weapon.recoverMs > 0
        ? (elapsed - weapon.windupMs - weapon.activeMs) / weapon.recoverMs
        : 1;
    return {
      pose: 'atk_recover',
      lungePx: isRanged ? 0 : 4.5 * (1 - recT),
    };
  }

  if (p.isMoving) {
    return {
      pose: Math.floor(p.walkAnimTime * 7) % 2 === 0 ? 'walk1' : 'walk2',
      lungePx: 0,
    };
  }
  return { pose: 'idle', lungePx: 0 };
}

export const DuelArena: React.FC<DuelArenaProps> = ({
  duelId,
  isHost,
  localPlayer,
  opponent,
  practiceMode = false,
  onBroadcastVel,
  onBroadcastAttack,
  onBroadcastDamage,
  onBroadcastDuelEnd,
  onBroadcastHealthPackSpawn,
  onBroadcastHealthPackPickup,
  onExit,
  handleRef,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const meRef = useRef<SimPlayer | null>(null);
  const oppRef = useRef<SimPlayer | null>(null);
  const oppNetRef = useRef<RemoteNetState | null>(null);
  const myCombatRef = useRef<FighterCombatState | null>(null);
  const oppCombatRef = useRef<FighterCombatState | null>(null);
  const lastPackSpawnRef = useRef<number | null>(null);

  if (
    meRef.current === null ||
    oppRef.current === null ||
    oppNetRef.current === null ||
    myCombatRef.current === null ||
    oppCombatRef.current === null ||
    lastPackSpawnRef.current === null
  ) {
    const initNow = performance.now();
    const mySpawnX = isHost ? 120 : ARENA_W - 120;
    const oppSpawnX = isHost ? ARENA_W - 120 : 120;
    if (meRef.current === null) {
      meRef.current = makeArenaFighter(
        localPlayer,
        mySpawnX,
        ARENA_H / 2,
        isHost ? 'right' : 'left',
        initNow
      );
    }
    if (oppRef.current === null) {
      oppRef.current = makeArenaFighter(
        opponent,
        oppSpawnX,
        ARENA_H / 2,
        isHost ? 'left' : 'right',
        initNow
      );
    }
    if (oppNetRef.current === null) {
      oppNetRef.current = {
        x: oppSpawnX,
        y: ARENA_H / 2,
        vx: 0,
        vy: 0,
        receivedAt: initNow,
      };
    }
    if (myCombatRef.current === null) {
      myCombatRef.current = makeFighterCombatState(localPlayer.avatar);
    }
    if (oppCombatRef.current === null) {
      oppCombatRef.current = makeFighterCombatState(opponent.avatar);
    }
    if (lastPackSpawnRef.current === null) {
      lastPackSpawnRef.current = initNow - 3000;
    }
  }

  const keysRef = useRef<Set<string>>(new Set());
  const mousePosRef = useRef<{ x: number; y: number }>({
    x: isHost ? ARENA_W - 120 : 120,
    y: ARENA_H / 2,
  });
  const slashesRef = useRef<ActiveSlashEffect[]>([]);
  const projectilesRef = useRef<ActiveProjectile[]>([]);
  const floatingTextsRef = useRef<FloatingCombatText[]>([]);
  const particlesRef = useRef<ArenaParticle[]>([]);
  const impactRingsRef = useRef<GroundImpactRing[]>([]);
  const decalsRef = useRef<ArenaDecal[]>([]);
  const afterimagesRef = useRef<DashAfterimage[]>([]);
  const healthPacksRef = useRef<HealthPack[]>([]);
  const processedPickupsRef = useRef<Set<string>>(new Set());
  const lastAttackAtRef = useRef<number>(0);
  const hitstopUntilRef = useRef<number>(0);
  const shakeRef = useRef<number>(0);
  const velSeqRef = useRef<number>(1);
  const lastVelSendRef = useRef<number>(0);
  const lastVelVecRef = useRef<{ vx: number; vy: number }>({ vx: 0, vy: 0 });
  const wasKbActiveRef = useRef<boolean>(false);
  const wasDashActiveRef = useRef<boolean>(false);
  const endedRef = useRef<boolean>(false);
  const botStateRef = useRef<PracticeBotState>({
    strafeSign: 1,
    strafeSwitchAt: 0,
    nextAttackAt: 0,
    dodgeUntil: 0,
    dodgeVx: 0,
    dodgeVy: 0,
  });

  const [duelResult, setDuelResult] = useState<{
    won: boolean;
    reason: 'ko' | 'forfeit' | 'disconnect';
  } | null>(null);

  const [practiceSkin, setPracticeSkin] = useState<AvatarSkin>(
    localPlayer.avatar.skin ?? 'none'
  );
  const [practiceClass, setPracticeClass] = useState<CharacterClass>(
    localPlayer.avatar.characterClass ?? 'office'
  );
  const [practicePet, setPracticePet] = useState<CompanionPetSpecies>(
    localPlayer.avatar.pet?.species ?? 'none'
  );
  const petReactRef = useRef<{
    me: { until: number; intensity: 'normal' | 'big' | 'victory' | 'defeat' };
    opp: { until: number; intensity: 'normal' | 'big' | 'victory' | 'defeat' };
  }>({
    me: { until: 0, intensity: 'normal' },
    opp: { until: 0, intensity: 'normal' },
  });

  const [hud, setHud] = useState(() => ({
    myHp: MAX_HP,
    oppHp: MAX_HP,
    myRegen: false,
    oppRegen: false,
    myWeapon: getWeaponForAvatar(localPlayer.avatar).label,
    oppWeapon: getWeaponForAvatar(opponent.avatar).label,
    cdPct: 1,
    dashPct: 1,
  }));

  const callbacksRef = useRef({
    isHost,
    localPlayer,
    opponent,
    practiceMode,
    onBroadcastVel,
    onBroadcastAttack,
    onBroadcastDamage,
    onBroadcastDuelEnd,
    onBroadcastHealthPackSpawn,
    onBroadcastHealthPackPickup,
    onExit,
  });
  callbacksRef.current = {
    isHost,
    localPlayer,
    opponent,
    practiceMode,
    onBroadcastVel,
    onBroadcastAttack,
    onBroadcastDamage,
    onBroadcastDuelEnd,
    onBroadcastHealthPackSpawn,
    onBroadcastHealthPackPickup,
    onExit,
  };

  const pushDecal = (
    x: number,
    y: number,
    weapon: WeaponSpec,
    radius: number,
    rotation = 0,
    forceKind?: ArenaDecalKind
  ) => {
    const kind = forceKind ?? weaponToDecalKind(weapon.id);
    if (!kind) return;
    decalsRef.current.push({
      x,
      y,
      kind,
      color: weapon.color,
      glow: weapon.glow,
      radius,
      rotation,
      createdAt: performance.now(),
      durationMs: DECAL_DURATION_MS,
    });
    if (decalsRef.current.length > MAX_DECALS) {
      decalsRef.current.splice(0, decalsRef.current.length - MAX_DECALS);
    }
  };

  const spawnSparks = (x: number, y: number, color: string, count = 8) => {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 105;
      particlesRef.current.push({
        x,
        y: y - 10,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 20,
        color,
        life: 0.35 + Math.random() * 0.2,
        maxLife: 0.55,
      });
    }
  };

  const spawnImpactBurst = (
    x: number,
    y: number,
    color: string,
    glow: string,
    hitAngle: number,
    count: number,
    weaponId?: WeaponId
  ) => {
    const now = performance.now();
    if (weaponId === 'bubble_wand') {
      impactRingsRef.current.push({
        x,
        y,
        startRadius: 8,
        endRadius: 18,
        color: '#67e8f9',
        glow: '#f9a8d4',
        createdAt: now,
        durationMs: 220,
      });
      const palette = ['#67e8f9', '#f9a8d4', '#fde047', '#cffafe'];
      const droplets = Math.max(8, count);
      for (let i = 0; i < droplets; i++) {
        const ang = (i / droplets) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
        const spd = 48 + Math.random() * 75;
        particlesRef.current.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 14,
          color: palette[i % palette.length],
          life: 0.28 + Math.random() * 0.18,
          maxLife: 0.46,
          size: 3,
        });
      }
      return;
    }

    impactRingsRef.current.push({
      x,
      y,
      startRadius: 6,
      endRadius: weaponId === 'plasma_hammer' ? 28 : 20,
      color,
      glow,
      createdAt: now,
      durationMs: 220,
    });

    for (let i = 0; i < count; i++) {
      const ang =
        i < count * 0.7
          ? hitAngle + (Math.random() - 0.5) * 1.25
          : Math.random() * Math.PI * 2;
      const spd = 60 + Math.random() * 120;
      particlesRef.current.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 14,
        color: i % 3 === 0 ? glow : color,
        life: 0.26 + Math.random() * 0.2,
        maxLife: 0.46,
      });
    }
  };

  const pushText = (x: number, y: number, text: string, color: string, isCrit = false) => {
    floatingTextsRef.current.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      x: x + (Math.random() - 0.5) * 14,
      y: y - 28,
      vy: isCrit ? -44 : -32,
      text,
      color,
      isCrit,
      life: 0.85,
      maxLife: 0.85,
    });
  };

  const triggerPetCheer = (
    side: 'me' | 'opp',
    intensity: 'normal' | 'big' | 'victory' | 'defeat',
    durationMs = 700,
    tintOverride?: string
  ) => {
    const fighter = side === 'me' ? meRef.current : oppRef.current;
    const species = fighter?.avatar.pet?.species;
    if (!species || species === 'none') return;
    const now = performance.now();
    petReactRef.current[side] = {
      until: now + durationMs,
      intensity,
    };

    const meta = COMPANION_PET_META[species];
    const originX = side === 'me' ? 18 : ARENA_W - 18;
    const originY = ARENA_H / 2 - 4;
    const inward = side === 'me' ? 1 : -1;
    const count =
      intensity === 'victory'
        ? 18
        : intensity === 'big'
        ? 11
        : intensity === 'defeat'
        ? 5
        : 7;

    for (let i = 0; i < count; i++) {
      const ang = (Math.random() - 0.5) * 1.65;
      const spd =
        intensity === 'victory'
          ? 52 + Math.random() * 88
          : intensity === 'big'
          ? 36 + Math.random() * 62
          : intensity === 'defeat'
          ? 18 + Math.random() * 24
          : 26 + Math.random() * 44;
      const color =
        intensity === 'defeat'
          ? '#94a3b8'
          : i % 3 === 0
          ? tintOverride ?? '#fef08a'
          : i % 2 === 0
          ? meta.accentColor
          : tintOverride ?? meta.textColor;
      particlesRef.current.push({
        x: originX + (Math.random() - 0.5) * 8,
        y: originY + (Math.random() - 0.5) * 10,
        vx: Math.cos(ang) * spd * inward,
        vy: Math.sin(ang) * spd - (intensity === 'defeat' ? 10 : 28),
        color,
        life: intensity === 'victory' ? 0.95 + Math.random() * 0.4 : 0.48 + Math.random() * 0.25,
        maxLife: intensity === 'victory' ? 1.35 : 0.73,
        size: intensity === 'victory' || intensity === 'big' ? 4 : 3,
      });
    }
  };

  const finishDuel = (
    winnerId: string | null,
    reason: 'ko' | 'forfeit' | 'disconnect',
    broadcast: boolean
  ) => {
    if (endedRef.current) return;
    endedRef.current = true;
    const won = winnerId === callbacksRef.current.localPlayer.userId;
    setDuelResult({ won, reason });
    triggerPetCheer(won ? 'me' : 'opp', 'victory', Number.POSITIVE_INFINITY, '#fde047');
    triggerPetCheer(won ? 'opp' : 'me', 'defeat', Number.POSITIVE_INFINITY);
    soundEngine.playSfx(won ? 'respawn' : 'ko');
    if (broadcast && !callbacksRef.current.practiceMode) {
      callbacksRef.current.onBroadcastDuelEnd({
        duelId,
        winnerId,
        reason,
        sentAt: Date.now(),
      });
    }
  };

  const resetPracticeMatch = () => {
    const now = performance.now();
    const { isHost: curIsHost, localPlayer: curLocal, opponent: curOpp } = callbacksRef.current;
    const mySpawnX = curIsHost ? 120 : ARENA_W - 120;
    const oppSpawnX = curIsHost ? ARENA_W - 120 : 120;
    const me = meRef.current;
    const opp = oppRef.current;
    if (me) {
      const keptAvatar = me.avatar;
      meRef.current = makeArenaFighter(
        { ...curLocal, avatar: keptAvatar },
        mySpawnX,
        ARENA_H / 2,
        curIsHost ? 'right' : 'left',
        now
      );
      myCombatRef.current = makeFighterCombatState(keptAvatar);
    }
    if (opp) {
      oppRef.current = makeArenaFighter(
        curOpp,
        oppSpawnX,
        ARENA_H / 2,
        curIsHost ? 'left' : 'right',
        now
      );
      oppCombatRef.current = makeFighterCombatState(curOpp.avatar);
    }
    slashesRef.current = [];
    projectilesRef.current = [];
    floatingTextsRef.current = [];
    particlesRef.current = [];
    impactRingsRef.current = [];
    decalsRef.current = [];
    afterimagesRef.current = [];
    healthPacksRef.current = [];
    processedPickupsRef.current.clear();
    lastAttackAtRef.current = 0;
    lastPackSpawnRef.current = now - 3000;
    hitstopUntilRef.current = 0;
    shakeRef.current = 0;
    endedRef.current = false;
    petReactRef.current = {
      me: { until: 0, intensity: 'normal' },
      opp: { until: 0, intensity: 'normal' },
    };
    botStateRef.current = {
      strafeSign: Math.random() < 0.5 ? 1 : -1,
      strafeSwitchAt: now + 1500,
      nextAttackAt: now + 900,
      dodgeUntil: 0,
      dodgeVx: 0,
      dodgeVy: 0,
    };
    setDuelResult(null);
    soundEngine.playSfx('respawn');
  };

  const selectPracticeClass = (cls: CharacterClass) => {
    const me = meRef.current;
    if (!me) return;
    const nextAvatar: AvatarConfig = { ...me.avatar, skin: 'none', characterClass: cls };
    me.avatar = nextAvatar;
    setPracticeSkin('none');
    setPracticeClass(cls);
    lastAttackAtRef.current = 0;
    const weapon = getWeaponForAvatar(nextAvatar);
    if (myCombatRef.current) {
      myCombatRef.current.attackWeaponId = weapon.id;
    }
    soundEngine.playSfx('uiClick');
    pushText(me.x, me.y, weapon.label.toUpperCase(), weapon.glow || '#38bdf8', false);
    setHud((prev) => ({ ...prev, myWeapon: weapon.label, cdPct: 1 }));
  };

  const selectPracticeSkin = (skin: Exclude<AvatarSkin, 'none'>) => {
    const me = meRef.current;
    if (!me) return;
    const nextAvatar: AvatarConfig = { ...me.avatar, skin };
    me.avatar = nextAvatar;
    setPracticeSkin(skin);
    lastAttackAtRef.current = 0;
    const weapon = getWeaponForAvatar(nextAvatar);
    if (myCombatRef.current) {
      myCombatRef.current.attackWeaponId = weapon.id;
    }
    soundEngine.playSfx('uiClick');
    pushText(me.x, me.y, weapon.label.toUpperCase(), weapon.glow || '#fde047', false);
    setHud((prev) => ({ ...prev, myWeapon: weapon.label, cdPct: 1 }));
  };

  const cyclePracticePet = () => {
    const me = meRef.current;
    if (!me) return;
    const curIdx = PRACTICE_PETS.indexOf(practicePet);
    const nextSpecies = PRACTICE_PETS[(curIdx + 1) % PRACTICE_PETS.length];
    me.avatar = {
      ...me.avatar,
      pet: nextSpecies === 'none' ? { species: 'none' } : { species: nextSpecies },
    };
    setPracticePet(nextSpecies);
    if (nextSpecies === 'none') {
      soundEngine.playSfx('uiClick');
      pushText(me.x, me.y, 'PET: NONE', '#94a3b8', false);
    } else {
      const meta = COMPANION_PET_META[nextSpecies];
      soundEngine.playSfx('petChirp', nextSpecies);
      triggerPetCheer('me', 'big', 950);
      pushText(me.x, me.y, `PET: ${meta.label.toUpperCase()}`, meta.accentColor, false);
    }
  };

  const triggerDash = (f: SimPlayer, combat: FighterCombatState, dx: number, dy: number, now: number): boolean => {
    if (f.isDead || now < combat.dashCooldownUntil) return false;
    const len = Math.hypot(dx, dy);
    if (len < 1e-3) return false;
    const spd = MOVE_SPEED * DASH_SPEED_MULT;
    combat.dashVx = (dx / len) * spd;
    combat.dashVy = (dy / len) * spd;
    combat.dashUntil = now + DASH_DURATION_MS;
    combat.dashCooldownUntil = now + DASH_COOLDOWN_MS;
    combat.lastAfterimageAt = 0;
    f.dir = angleToDirection(Math.atan2(combat.dashVy, combat.dashVx));
    soundEngine.playSfx('dashWhoosh');
    spawnSparks(f.x, f.y + 4, '#bae6fd', 6);
    return true;
  };

  const spawnWeaponEffect = (
    attackId: string,
    ownerId: string,
    ownerName: string,
    weapon: WeaponSpec,
    ox: number,
    oy: number,
    angle: number,
    isLocalOwned: boolean,
    combo: 0 | 1 = 0
  ) => {
    const now = performance.now();
    if (weapon.kind === 'melee' || weapon.kind === 'melee_aoe') {
      slashesRef.current.push({
        id: attackId,
        weaponId: weapon.id,
        x: ox,
        y: oy,
        angle,
        range: weapon.range,
        arcRad: weapon.arcRad ?? Math.PI * 0.7,
        color: weapon.color,
        glow: weapon.glow,
        kind: weapon.kind === 'melee_aoe' ? 'shockwave' : 'arc',
        combo,
        createdAt: now,
        durationMs: weapon.kind === 'melee_aoe' ? 310 : 200,
      });

      if (weapon.kind === 'melee_aoe') {
        const radius =
          weapon.id === 'plasma_hammer' ? 40 : weapon.id === 'hulk_smash' ? 42 : 38;
        pushDecal(ox, oy + 2, weapon, radius, angle * 0.35);
      }

      if (weapon.id === 'star_smash') {
        const rot = angle * 0.25;
        for (let i = 0; i < 5; i++) {
          const tipAng = rot + (i * Math.PI * 2) / 5;
          const spd = 95 + Math.random() * 45;
          particlesRef.current.push({
            x: ox + Math.cos(tipAng) * 18,
            y: oy - 6 + Math.sin(tipAng) * 18,
            vx: Math.cos(tipAng) * spd,
            vy: Math.sin(tipAng) * spd,
            color: i % 2 === 0 ? '#f472b6' : '#5eead4',
            life: 0.34,
            maxLife: 0.34,
            size: 4,
          });
        }
      } else if (weapon.id === 'plasma_hammer') {
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4 + Math.random() * 0.3;
          const spd = 90 + Math.random() * 65;
          particlesRef.current.push({
            x: ox + Math.cos(a) * 16,
            y: oy - 4 + Math.sin(a) * 16,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            color: i % 2 === 0 ? '#fde047' : '#38bdf8',
            life: 0.28,
            maxLife: 0.28,
            size: 3,
          });
        }
      }
    } else {
      const spd = weapon.speed ?? 380;
      const sx = ox + Math.cos(angle) * 14;
      const sy = oy + Math.sin(angle) * 14;
      projectilesRef.current.push({
        id: `${attackId}-p`,
        attackId,
        ownerId,
        ownerName,
        weaponId: weapon.id,
        x: sx,
        y: sy,
        startX: ox,
        startY: oy,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        speed: spd,
        maxRange: weapon.range,
        travelled: 0,
        returning: false,
        spin: 0,
        color: weapon.color,
        glow: weapon.glow,
        trail: [{ x: sx, y: sy }],
        hitIds: new Set<string>(),
        isLocalOwned,
      });
    }
  };

  const applyLocalHitOnOpponent = (
    weapon: WeaponSpec,
    angle: number,
    attackId: string
  ) => {
    const me = meRef.current;
    const opp = oppRef.current;
    if (!me || !opp) return;
    const now = performance.now();
    if (endedRef.current || opp.isDead || now < opp.spawnProtectedUntil) return;

    const { amount, isCrit } = rollDamage(weapon.damage);
    const nextHp = Math.max(0, opp.hp - amount);
    const killed = nextHp <= 0;
    const knockbackX = Math.cos(angle) * weapon.knockback;
    const knockbackY = Math.sin(angle) * weapon.knockback;

    opp.hp = callbacksRef.current.practiceMode ? nextHp : Math.max(1, nextHp);
    opp.lastDamagedAt = now;
    opp.isRegenerating = false;
    opp.hitFlashUntil = now + HIT_FLASH_DURATION_MS;
    opp.knockbackVx += knockbackX;
    opp.knockbackVy += knockbackY;
    if (weapon.slowsTarget) opp.slowedUntil = now + 2200;

    hitstopUntilRef.current = Math.max(
      hitstopUntilRef.current,
      now + (isCrit || killed ? 58 : 35)
    );

    pushText(
      opp.x,
      opp.y,
      isCrit ? `CRIT -${amount}!` : `-${amount}`,
      isCrit ? '#fde047' : '#f87171',
      isCrit
    );
    spawnImpactBurst(
      opp.x,
      opp.y - 6,
      weapon.color,
      weapon.glow,
      angle,
      killed ? 18 : 10,
      weapon.id
    );
    if (weapon.kind !== 'melee_aoe') {
      pushDecal(opp.x, opp.y + 3, weapon, weapon.id === 'arcane_staff' ? 22 : 16, angle);
    }
    triggerPetCheer('me', isCrit ? 'big' : 'normal', isCrit ? 900 : 650, isCrit ? '#fde047' : undefined);
    soundEngine.playSfx('hitImpact');

    if (!callbacksRef.current.practiceMode) {
      callbacksRef.current.onBroadcastDamage({
        attackId,
        attackerId: me.userId,
        attackerName: me.displayName,
        targetId: opp.userId,
        weaponId: weapon.id,
        amount,
        isCrit,
        newHp: nextHp,
        knockbackX,
        knockbackY,
        killed,
        duelId,
        sentAt: Date.now(),
      });
    }

    if (killed && callbacksRef.current.practiceMode) {
      opp.isDead = true;
      finishDuel(me.userId, 'ko', false);
    }
  };

  const applyBotHitOnLocal = (weapon: WeaponSpec, angle: number) => {
    const me = meRef.current;
    const opp = oppRef.current;
    if (!me || !opp) return;
    const now = performance.now();
    if (endedRef.current || me.isDead || now < me.spawnProtectedUntil) return;

    const { amount, isCrit } = rollDamage(Math.max(8, Math.round(weapon.damage * 0.72)));
    const nextHp = Math.max(0, me.hp - amount);
    const killed = nextHp <= 0;
    const knockbackX = Math.cos(angle) * weapon.knockback;
    const knockbackY = Math.sin(angle) * weapon.knockback;

    me.hp = nextHp;
    me.lastDamagedAt = now;
    me.isRegenerating = false;
    me.hitFlashUntil = now + HIT_FLASH_DURATION_MS;
    me.knockbackVx += knockbackX;
    me.knockbackVy += knockbackY;
    if (weapon.slowsTarget) me.slowedUntil = now + 1800;
    shakeRef.current = Math.max(shakeRef.current, Math.min(5.5, weapon.shake + 1));
    hitstopUntilRef.current = Math.max(
      hitstopUntilRef.current,
      now + (isCrit || killed ? 55 : 32)
    );

    pushText(
      me.x,
      me.y,
      isCrit ? `CRIT -${amount}!` : `-${amount}`,
      isCrit ? '#fde047' : '#ef4444',
      isCrit
    );
    spawnImpactBurst(
      me.x,
      me.y - 6,
      weapon.id === 'bubble_wand' ? '#67e8f9' : '#ef4444',
      weapon.glow,
      angle,
      killed ? 18 : 9,
      weapon.id
    );
    if (weapon.kind !== 'melee_aoe') {
      pushDecal(me.x, me.y + 3, weapon, 16, angle);
    }
    triggerPetCheer('opp', isCrit ? 'big' : 'normal', isCrit ? 900 : 650, isCrit ? '#fde047' : undefined);
    soundEngine.playSfx('hitImpact');

    if (killed) {
      me.isDead = true;
      finishDuel(opp.userId, 'ko', false);
    }
  };

  const performAttack = (tx: number, ty: number) => {
    if (endedRef.current) return;
    const me = meRef.current;
    const opp = oppRef.current;
    const myCombat = myCombatRef.current;
    if (!me || !opp || !myCombat || me.isDead) return;
    const now = performance.now();
    const weapon = getWeaponForAvatar(me.avatar);
    if (now - lastAttackAtRef.current < weapon.cooldownMs) return;

    lastAttackAtRef.current = now;
    const angle = Math.atan2(ty - me.y, tx - me.x);
    const combo: 0 | 1 = myCombat.attackCombo === 0 ? 1 : 0;
    myCombat.attackCombo = combo;
    myCombat.attackStartedAt = now;
    myCombat.attackWeaponId = weapon.id;

    me.dir = angleToDirection(angle);
    me.attackAnimUntil = now + weapon.windupMs + weapon.activeMs;
    me.attackAngle = angle;

    soundEngine.playSfx(weapon.sfx);
    shakeRef.current = Math.max(shakeRef.current, weapon.shake);

    const attackId = `duel-atk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    if (!callbacksRef.current.practiceMode) {
      callbacksRef.current.onBroadcastAttack({
        attackId,
        attackerId: me.userId,
        attackerName: me.displayName,
        weaponId: weapon.id,
        originX: me.x,
        originY: me.y,
        targetX: tx,
        targetY: ty,
        angle,
        combo,
        duelId,
        sentAt: Date.now(),
      });
    }

    spawnWeaponEffect(
      attackId,
      me.userId,
      me.displayName,
      weapon,
      me.x,
      me.y,
      angle,
      true,
      combo
    );

    if (weapon.kind === 'melee' || weapon.kind === 'melee_aoe') {
      const hits = computeMeleeHits(me, [opp], angle, weapon, now).filter((target) =>
        hasLineOfSight(me.x, me.y, target.x, target.y)
      );
      if (hits.length > 0) {
        applyLocalHitOnOpponent(weapon, angle, attackId);
      }
    }
  };

  useImperativeHandle(
    handleRef,
    () => ({
      applyRemoteVelocity: (payload) => {
        if (callbacksRef.current.practiceMode || payload.duelId !== duelId) return;
        const opp = oppRef.current;
        if (!opp || payload.userId !== opp.userId) return;
        if (payload.seq <= opp.lastSeq) return;

        const now = performance.now();
        opp.lastSeq = payload.seq;
        opp.lastVelAt = now;
        opp.vx = payload.vx;
        opp.vy = payload.vy;

        oppNetRef.current = {
          x: payload.x,
          y: payload.y,
          vx: payload.vx,
          vy: payload.vy,
          receivedAt: now,
        };

        if (now >= opp.attackAnimUntil) {
          opp.dir = payload.dir;
        }

        if (
          typeof payload.hp === 'number' &&
          Number.isFinite(payload.hp) &&
          !opp.isDead &&
          !endedRef.current
        ) {
          const remoteHp = Math.max(0, Math.min(opp.maxHp, payload.hp));
          if (remoteHp < opp.hp) {
            opp.hp = remoteHp;
          } else if (remoteHp > opp.hp && now - opp.lastDamagedAt > 320) {
            const diff = remoteHp - opp.hp;
            opp.hp = diff <= 2 ? remoteHp : opp.hp + diff * 0.5;
          }
        }
      },
      applyRemoteAttack: (payload) => {
        if (callbacksRef.current.practiceMode || payload.duelId !== duelId || endedRef.current)
          return;
        const opp = oppRef.current;
        const oppCombat = oppCombatRef.current;
        if (!opp || payload.attackerId !== opp.userId) return;
        const now = performance.now();
        const weapon = WEAPON_SPECS[payload.weaponId] ?? WEAPON_SPECS.fists;
        const combo: 0 | 1 = payload.combo === 1 ? 1 : 0;
        if (oppCombat) {
          oppCombat.attackStartedAt = now;
          oppCombat.attackWeaponId = weapon.id;
          oppCombat.attackCombo = combo;
        }
        opp.dir = angleToDirection(payload.angle);
        opp.attackAnimUntil = now + weapon.windupMs + weapon.activeMs;
        opp.attackAngle = payload.angle;
        soundEngine.playSfx(weapon.sfx);
        spawnWeaponEffect(
          payload.attackId,
          payload.attackerId,
          payload.attackerName,
          weapon,
          payload.originX,
          payload.originY,
          payload.angle,
          false,
          combo
        );
      },
      applyRemoteDamage: (payload) => {
        if (callbacksRef.current.practiceMode || payload.duelId !== duelId || endedRef.current)
          return;
        const me = meRef.current;
        if (!me) return;
        const now = performance.now();
        const weapon = WEAPON_SPECS[payload.weaponId] ?? WEAPON_SPECS.fists;

        if (payload.targetId === me.userId) {
          if (me.isDead || now < me.spawnProtectedUntil) return;
          me.hp = Math.max(0, me.hp - payload.amount);
          me.lastDamagedAt = now;
          me.isRegenerating = false;
          me.hitFlashUntil = now + HIT_FLASH_DURATION_MS;
          me.knockbackVx += payload.knockbackX;
          me.knockbackVy += payload.knockbackY;
          if (weapon.slowsTarget) me.slowedUntil = now + 2200;
          shakeRef.current = Math.max(shakeRef.current, 6);
          hitstopUntilRef.current = Math.max(
            hitstopUntilRef.current,
            now + (payload.isCrit || payload.killed ? 58 : 35)
          );

          pushText(
            me.x,
            me.y,
            payload.isCrit ? `CRIT -${payload.amount}!` : `-${payload.amount}`,
            payload.isCrit ? '#fde047' : '#ef4444',
            payload.isCrit
          );
          const hitAngle =
            Math.hypot(payload.knockbackX, payload.knockbackY) > 0.1
              ? Math.atan2(payload.knockbackY, payload.knockbackX)
              : 0;
          spawnImpactBurst(
            me.x,
            me.y - 6,
            weapon.id === 'bubble_wand' ? '#67e8f9' : '#ef4444',
            weapon.glow,
            hitAngle,
            payload.killed ? 18 : 10,
            weapon.id
          );
          if (weapon.kind !== 'melee_aoe') {
            pushDecal(me.x, me.y + 3, weapon, weapon.id === 'arcane_staff' ? 22 : 16, hitAngle);
          }
          triggerPetCheer(
            'opp',
            payload.isCrit ? 'big' : 'normal',
            payload.isCrit ? 900 : 650,
            payload.isCrit ? '#fde047' : undefined
          );
          soundEngine.playSfx('hitImpact');

          if (me.hp <= 0) {
            me.hp = 0;
            me.isDead = true;
            finishDuel(payload.attackerId, 'ko', true);
          }
        }
      },
      applyDuelEnd: (payload) => {
        if (callbacksRef.current.practiceMode || payload.duelId !== duelId) return;
        if (payload.reason === 'ko') {
          const opp = oppRef.current;
          const me = meRef.current;
          if (opp && payload.winnerId !== opp.userId) {
            opp.hp = 0;
            opp.isDead = true;
          } else if (me && payload.winnerId !== me.userId) {
            me.hp = 0;
            me.isDead = true;
          }
        }
        finishDuel(payload.winnerId, payload.reason, false);
      },
      applyHealthPackSpawn: (payload) => {
        if (callbacksRef.current.practiceMode || payload.duelId !== duelId) return;
        if (healthPacksRef.current.some((p) => p.id === payload.id)) return;
        healthPacksRef.current.push({
          id: payload.id,
          x: payload.x,
          y: payload.y,
          healAmount: payload.healAmount,
          spawnedAt: performance.now(),
        });
      },
      applyHealthPackPickup: (payload) => {
        if (callbacksRef.current.practiceMode || payload.duelId !== duelId || endedRef.current)
          return;
        const dedupeKey = `${payload.id}:${payload.playerId}`;
        if (processedPickupsRef.current.has(dedupeKey)) return;
        processedPickupsRef.current.add(dedupeKey);

        const idx = healthPacksRef.current.findIndex((p) => p.id === payload.id);
        const pack = idx !== -1 ? healthPacksRef.current[idx] : null;
        if (idx !== -1) {
          healthPacksRef.current.splice(idx, 1);
        }

        const opp = oppRef.current;
        if (opp && payload.playerId === opp.userId && !opp.isDead) {
          const heal = payload.healAmount ?? pack?.healAmount ?? HP_PACK_HEAL;
          opp.hp = Math.min(opp.maxHp, opp.hp + heal);
          pushText(opp.x, opp.y, `+${heal}`, '#4ade80', false);
          spawnSparks(pack?.x ?? opp.x, pack?.y ?? opp.y, '#4ade80', 10);
          triggerPetCheer('opp', 'big', 850, '#4ade80');
        }
      },
    }),
    [duelId, localPlayer.userId, opponent.userId]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        if (e.defaultPrevented) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.repeat) return;
        if (endedRef.current || callbacksRef.current.practiceMode) {
          callbacksRef.current.onExit();
        } else {
          finishDuel(callbacksRef.current.opponent.userId, 'forfeit', true);
        }
        return;
      }
      if (endedRef.current && (e.code === 'Space' || e.code === 'Enter')) {
        e.preventDefault();
        if (e.repeat) return;
        if (callbacksRef.current.practiceMode) {
          resetPracticeMatch();
        } else {
          callbacksRef.current.onExit();
        }
        return;
      }
      if (
        !endedRef.current &&
        (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight')
      ) {
        e.preventDefault();
        const me = meRef.current;
        const myCombat = myCombatRef.current;
        if (me && myCombat && !me.isDead) {
          let dx = 0;
          let dy = 0;
          if (keysRef.current.has('KeyA') || keysRef.current.has('ArrowLeft')) dx -= 1;
          if (keysRef.current.has('KeyD') || keysRef.current.has('ArrowRight')) dx += 1;
          if (keysRef.current.has('KeyW') || keysRef.current.has('ArrowUp')) dy -= 1;
          if (keysRef.current.has('KeyS') || keysRef.current.has('ArrowDown')) dy += 1;
          if (dx === 0 && dy === 0) {
            dx = mousePosRef.current.x - me.x;
            dy = mousePosRef.current.y - me.y;
          }
          triggerDash(me, myCombat, dx, dy, performance.now());
        }
        return;
      }
      if (
        e.code === 'KeyW' ||
        e.code === 'KeyA' ||
        e.code === 'KeyS' ||
        e.code === 'KeyD' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight'
      ) {
        keysRef.current.add(e.code);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysRef.current.delete(e.code);
    };
    const onBlur = () => {
      keysRef.current.clear();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [duelId, localPlayer.userId, opponent.userId]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTime = performance.now();
    let lastHudUpdate = 0;

    const stepFighter = (
      f: SimPlayer,
      combat: FighterCombatState,
      inputVx: number,
      inputVy: number,
      dt: number,
      now: number
    ) => {
      if (f.displayHp > f.hp) {
        f.displayHp = Math.max(f.hp, f.displayHp - 45 * dt);
      } else {
        f.displayHp = f.hp;
      }
      if (f.isDead) {
        f.vx = 0;
        f.vy = 0;
        f.knockbackVx = 0;
        f.knockbackVy = 0;
        f.isMoving = false;
        return;
      }

      const dashing = now < combat.dashUntil;
      let vx = 0;
      let vy = 0;

      if (dashing) {
        vx = combat.dashVx;
        vy = combat.dashVy;
        f.isMoving = true;
        f.walkAnimTime += dt * 1.8;
      } else {
        const spd = now < f.slowedUntil ? MOVE_SPEED * 0.55 : MOVE_SPEED;
        const len = Math.hypot(inputVx, inputVy);
        if (len > 0) {
          vx = (inputVx / len) * spd;
          vy = (inputVy / len) * spd;
          f.isMoving = true;
          f.walkAnimTime += dt;
          if (now >= f.attackAnimUntil) {
            if (Math.abs(vx) > Math.abs(vy)) f.dir = vx < 0 ? 'left' : 'right';
            else f.dir = vy < 0 ? 'up' : 'down';
          }
        } else {
          f.isMoving = false;
        }
      }

      f.vx = vx;
      f.vy = vy;

      const totalVx = vx + f.knockbackVx;
      const totalVy = vy + f.knockbackVy;

      const nextX = clampToArena(f.x + totalVx * dt, f.y, PLAYER_RADIUS);
      if (!collidesWithPillar(nextX.x, f.y, PLAYER_RADIUS)) f.x = nextX.x;
      const nextY = clampToArena(f.x, f.y + totalVy * dt, PLAYER_RADIUS);
      if (!collidesWithPillar(f.x, nextY.y, PLAYER_RADIUS)) f.y = nextY.y;

      const damp = Math.exp(-12 * dt);
      f.knockbackVx *= damp;
      f.knockbackVy *= damp;
      if (Math.abs(f.knockbackVx) < 0.5) f.knockbackVx = 0;
      if (Math.abs(f.knockbackVy) < 0.5) f.knockbackVy = 0;
    };

    const stepPracticeBot = (
      bot: SimPlayer,
      botCombat: FighterCombatState,
      target: SimPlayer,
      dt: number,
      now: number
    ) => {
      const botState = botStateRef.current;
      if (endedRef.current || bot.isDead || target.isDead || dt <= 0) {
        stepFighter(bot, botCombat, 0, 0, dt, now);
        return;
      }

      const weapon = getWeaponForAvatar(bot.avatar);
      const dx = target.x - bot.x;
      const dy = target.y - bot.y;
      const dist = Math.max(1, Math.hypot(dx, dy));
      const dirX = dx / dist;
      const dirY = dy / dist;

      if (now >= botState.strafeSwitchAt) {
        botState.strafeSign = botState.strafeSign === 1 ? -1 : 1;
        botState.strafeSwitchAt = now + 1100 + Math.random() * 1400;
      }

      let moveX = 0;
      let moveY = 0;

      // Occasional dodge/dash against incoming local projectiles
      if (now >= botState.dodgeUntil) {
        for (const p of projectilesRef.current) {
          if (!p.isLocalOwned) continue;
          const pdx = bot.x - p.x;
          const pdy = bot.y - p.y;
          const pDist = Math.hypot(pdx, pdy);
          if (pDist < 120) {
            const pSpd = Math.max(1, Math.hypot(p.vx, p.vy));
            const dot = (pdx * p.vx + pdy * p.vy) / pSpd;
            if (dot > 0 && Math.random() < 0.08) {
              const perpX = -p.vy / pSpd;
              const perpY = p.vx / pSpd;
              const side = Math.random() < 0.5 ? 1 : -1;
              if (now >= botCombat.dashCooldownUntil && Math.random() < 0.35) {
                triggerDash(bot, botCombat, perpX * side, perpY * side, now);
              } else {
                botState.dodgeUntil = now + 280;
                botState.dodgeVx = perpX * side;
                botState.dodgeVy = perpY * side;
              }
              break;
            }
          }
        }
      }

      if (now < botState.dodgeUntil) {
        moveX = botState.dodgeVx;
        moveY = botState.dodgeVy;
      } else {
        // Grab a health pack if hurt
        let soughtPack: HealthPack | null = null;
        if (bot.hp < 58 && healthPacksRef.current.length > 0) {
          let bestDist = Infinity;
          for (const pack of healthPacksRef.current) {
            const pd = Math.hypot(pack.x - bot.x, pack.y - bot.y);
            if (pd < bestDist) {
              bestDist = pd;
              soughtPack = pack;
            }
          }
        }

        if (soughtPack) {
          moveX = soughtPack.x - bot.x;
          moveY = soughtPack.y - bot.y;
        } else {
          const isMelee = weapon.kind === 'melee' || weapon.kind === 'melee_aoe';
          const desiredMin = isMelee ? Math.max(30, weapon.range * 0.5) : 135;
          const desiredMax = isMelee ? Math.max(54, weapon.range * 0.92) : Math.min(240, weapon.range * 0.78);
          if (dist > desiredMax) {
            moveX += dirX * 0.9;
            moveY += dirY * 0.9;
          } else if (dist < desiredMin) {
            moveX -= dirX * 0.8;
            moveY -= dirY * 0.8;
          }
          // Strafe around target/pillars
          moveX += -dirY * botState.strafeSign * 0.72;
          moveY += dirX * botState.strafeSign * 0.72;
        }
      }

      // Simple pillar steering so bot doesn't walk face-first into cover
      const mLen = Math.hypot(moveX, moveY);
      if (mLen > 1e-3) {
        const tx = bot.x + (moveX / mLen) * 26;
        const ty = bot.y + (moveY / mLen) * 26;
        if (collidesWithPillar(tx, ty, PLAYER_RADIUS)) {
          const altX = -moveY / mLen;
          const altY = moveX / mLen;
          moveX = altX * botState.strafeSign;
          moveY = altY * botState.strafeSign;
        }
      }

      stepFighter(bot, botCombat, moveX * 0.88, moveY * 0.88, dt, now);

      // Attack on cooldown when line of sight is clear and target is in range
      const los = hasLineOfSight(bot.x, bot.y, target.x, target.y);
      if (los && now >= botState.nextAttackAt && dist <= weapon.range + 10) {
        const aimAngle = Math.atan2(target.y - bot.y, target.x - bot.x) + (Math.random() - 0.5) * 0.14;
        const combo: 0 | 1 = botCombat.attackCombo === 0 ? 1 : 0;
        botCombat.attackCombo = combo;
        botCombat.attackStartedAt = now;
        botCombat.attackWeaponId = weapon.id;
        bot.dir = angleToDirection(aimAngle);
        bot.attackAnimUntil = now + weapon.windupMs + weapon.activeMs;
        bot.attackAngle = aimAngle;
        botState.nextAttackAt = now + weapon.cooldownMs + 220 + Math.random() * 280;

        const attackId = `bot-atk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        soundEngine.playSfx(weapon.sfx);
        spawnWeaponEffect(attackId, bot.userId, bot.displayName, weapon, bot.x, bot.y, aimAngle, false, combo);

        if (weapon.kind === 'melee' || weapon.kind === 'melee_aoe') {
          const hits = computeMeleeHits(bot, [target], aimAngle, weapon, now);
          if (hits.length > 0) {
            applyBotHitOnLocal(weapon, aimAngle);
          }
        }
      }
    };

    const stepRemoteOpponent = (opp: SimPlayer, net: RemoteNetState, dt: number, now: number) => {
      if (opp.displayHp > opp.hp) {
        opp.displayHp = Math.max(opp.hp, opp.displayHp - 45 * dt);
      } else {
        opp.displayHp = opp.hp;
      }
      if (opp.isDead) {
        opp.vx = 0;
        opp.vy = 0;
        opp.knockbackVx = 0;
        opp.knockbackVy = 0;
        opp.isMoving = false;
        return;
      }

      const prevX = opp.x;
      const prevY = opp.y;

      if (Math.abs(opp.knockbackVx) > 0.5 || Math.abs(opp.knockbackVy) > 0.5) {
        const kbDx = opp.knockbackVx * dt;
        const kbDy = opp.knockbackVy * dt;
        const shiftedOpp = projectWithCollisions(opp.x, opp.y, kbDx, kbDy);
        opp.x = shiftedOpp.x;
        opp.y = shiftedOpp.y;
        const shiftedNet = projectWithCollisions(net.x, net.y, kbDx, kbDy);
        net.x = shiftedNet.x;
        net.y = shiftedNet.y;

        const damp = Math.exp(-12 * dt);
        opp.knockbackVx *= damp;
        opp.knockbackVy *= damp;
        if (Math.abs(opp.knockbackVx) < 0.5) opp.knockbackVx = 0;
        if (Math.abs(opp.knockbackVy) < 0.5) opp.knockbackVy = 0;
      } else {
        opp.knockbackVx = 0;
        opp.knockbackVy = 0;
      }

      const sincePacketMs = Math.max(0, now - net.receivedAt);
      const elapsed = Math.min(0.35, sincePacketMs / 1000);
      const pred = projectWithCollisions(net.x, net.y, net.vx * elapsed, net.vy * elapsed);

      const dx = pred.x - opp.x;
      const dy = pred.y - opp.y;
      const dist = Math.hypot(dx, dy);

      if (dist > 220) {
        opp.x = pred.x;
        opp.y = pred.y;
      } else if (dist > 0.25) {
        const alpha = 1 - Math.exp(-16 * dt);
        const blended = projectWithCollisions(opp.x, opp.y, dx * alpha, dy * alpha);
        opp.x = blended.x;
        opp.y = blended.y;
      }

      const movedSpeed = dt > 1e-4 ? Math.hypot(opp.x - prevX, opp.y - prevY) / dt : 0;
      const netSpeed = sincePacketMs <= 800 ? Math.hypot(net.vx, net.vy) : 0;
      opp.isMoving = netSpeed > 8 || movedSpeed > 18;
      if (opp.isMoving) {
        opp.walkAnimTime += dt;
      }
    };

    const drawFighter = (
      f: SimPlayer,
      combat: FighterCombatState,
      isMe: boolean,
      now: number,
      myCdPct: number
    ) => {
      if (f.isDead) return;
      const weapon = getWeaponForAvatar(f.avatar);
      const spriteSet = getCombatAvatarSpriteSet(f.avatar, true);
      const { pose, lungePx } = resolveCombatPose(f, combat, now);
      const sprite = spriteSet.frames[`${f.dir}_${pose}`];
      const scale = 1.65;
      const dw = Math.round(24 * scale);
      const dh = Math.round(32 * scale);

      const lx = lungePx ? Math.cos(f.attackAngle) * lungePx : 0;
      const ly = lungePx ? Math.sin(f.attackAngle) * lungePx : 0;
      const dx = Math.round(f.x - dw / 2 + lx);
      const dy = Math.round(f.y - dh + 10 + ly);

      // Stamp dash afterimages while dashing
      if (now < combat.dashUntil && now - combat.lastAfterimageAt >= AFTERIMAGE_INTERVAL_MS) {
        combat.lastAfterimageAt = now;
        afterimagesRef.current.push({
          sprite,
          dx,
          dy,
          dw,
          dh,
          color: isMe ? weapon.glow || '#38bdf8' : '#fb7185',
          createdAt: now,
          durationMs: AFTERIMAGE_DURATION_MS,
        });
      }

      // Floor shadow
      ctx.fillStyle = 'rgba(0,0,0,0.38)';
      ctx.beginPath();
      ctx.ellipse(f.x, f.y + 4, 15, 7, 0, 0, Math.PI * 2);
      ctx.fill();

      // Under-foot cooldown ring for local fighter
      if (isMe && !endedRef.current) {
        drawUnderfootCooldownRing(ctx, f.x, f.y, myCdPct, now);
      }

      // Spawn protection ring
      if (now < f.spawnProtectedUntil) {
        const pulse = 0.5 + 0.35 * Math.sin(now * 0.015);
        ctx.strokeStyle = `rgba(56, 189, 248, ${pulse})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(f.x, f.y + 3, 22, 11, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Slow status snare cue around feet
      if (now < f.slowedUntil) {
        drawSlowEffect(ctx, f.x, f.y, now);
      }

      const aimAngle = isMe
        ? Math.atan2(mousePosRef.current.y - (f.y - 12), mousePosRef.current.x - f.x)
        : now < f.attackAnimUntil
        ? f.attackAngle
        : f.dir === 'left'
        ? Math.PI
        : f.dir === 'up'
        ? -Math.PI / 2
        : f.dir === 'down'
        ? Math.PI / 2
        : 0;

      const capShieldAirborne =
        weapon.id === 'cap_shield' &&
        projectilesRef.current.some(
          (p) => p.weaponId === 'cap_shield' && p.ownerId === f.userId
        );

      const drawWeaponNow = () => {
        drawHeldWeapon(ctx, {
          weaponId: weapon.id,
          x: f.x,
          y: f.y,
          aimAngle,
          dir: f.dir,
          now,
          attackStartedAt: combat.attackStartedAt,
          attackAngle: f.attackAngle,
          attackCombo: combat.attackCombo,
          capShieldAirborne,
        });
      };

      const weaponBehind = Math.sin(aimAngle) < -0.35;
      if (weaponBehind) drawWeaponNow();

      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(sprite as CanvasImageSource, dx, dy, dw, dh);

      // Silhouette-accurate white -> red hit flash
      if (now < f.hitFlashUntil) {
        const remaining = f.hitFlashUntil - now;
        const progress = 1 - Math.max(0, Math.min(1, remaining / HIT_FLASH_DURATION_MS));
        drawSilhouetteHitFlash(ctx, sprite, dx, dy, dw, dh, progress);
      }

      if (!weaponBehind) drawWeaponNow();

      // Nameplate + HP bar above head
      ctx.font = 'bold 11px ui-sans-serif, system-ui, sans-serif';
      const label = f.displayName + (isMe ? ' (You)' : '');
      const tw = ctx.measureText(label).width + 12;
      const px = Math.round(f.x - tw / 2);
      const py = dy - 22;
      ctx.fillStyle = 'rgba(9, 14, 24, 0.88)';
      ctx.fillRect(px, py, tw, 16);
      ctx.strokeStyle = isMe ? '#38bdf8' : '#fb7185';
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 0.5, py + 0.5, tw - 1, 15);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(label, f.x, py + 8.5);

      const barW = 54;
      const barH = 6;
      const bx = Math.round(f.x - barW / 2);
      const by = py + 17;
      const ratio = Math.max(0, Math.min(1, f.hp / f.maxHp));
      const ghost = Math.max(ratio, Math.min(1, f.displayHp / f.maxHp));
      ctx.fillStyle = 'rgba(9, 14, 24, 0.92)';
      ctx.fillRect(bx, by, barW, barH);
      if (ghost > ratio) {
        ctx.fillStyle = 'rgba(254, 240, 138, 0.85)';
        ctx.fillRect(bx + 1, by + 1, Math.round((barW - 2) * ghost), barH - 2);
      }
      ctx.fillStyle = ratio > 0.6 ? '#22c55e' : ratio > 0.3 ? '#f59e0b' : '#ef4444';
      ctx.fillRect(bx + 1, by + 1, Math.round((barW - 2) * ratio), barH - 2);
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      const me = meRef.current;
      const opp = oppRef.current;
      const oppNet = oppNetRef.current;
      const myCombat = myCombatRef.current;
      const oppCombat = oppCombatRef.current;
      if (!me || !opp || !oppNet || !myCombat || !oppCombat) {
        rafId = requestAnimationFrame(frame);
        return;
      }

      const inHitstop = now < hitstopUntilRef.current;
      const simDt = inHitstop ? 0 : dt;
      const isPractice = callbacksRef.current.practiceMode;

      // Local input (WASD / Arrow keys)
      let ix = 0;
      let iy = 0;
      if (!endedRef.current) {
        if (keysRef.current.has('KeyA') || keysRef.current.has('ArrowLeft')) ix -= 1;
        if (keysRef.current.has('KeyD') || keysRef.current.has('ArrowRight')) ix += 1;
        if (keysRef.current.has('KeyW') || keysRef.current.has('ArrowUp')) iy -= 1;
        if (keysRef.current.has('KeyS') || keysRef.current.has('ArrowDown')) iy += 1;
      }

      stepFighter(me, myCombat, ix, iy, simDt, now);

      // Broadcast velocity only when NOT in practiceMode
      if (!isPractice) {
        const prevV = lastVelVecRef.current;
        const vectorChanged =
          Math.abs(ix - prevV.vx) > 1e-4 || Math.abs(iy - prevV.vy) > 1e-4;
        const kbActive = Math.hypot(me.knockbackVx, me.knockbackVy) > 1;
        const kbStarted = kbActive && !wasKbActiveRef.current;
        const kbSettled = !kbActive && wasKbActiveRef.current;
        const dashActive = now < myCombat.dashUntil;
        const dashChanged = dashActive !== wasDashActiveRef.current;
        const heartbeatDue = now - lastVelSendRef.current >= VEL_HEARTBEAT_MS;
        const movingHeartbeat = (ix !== 0 || iy !== 0 || dashActive) && heartbeatDue;
        const kbHeartbeat = kbActive && heartbeatDue;

        if (
          !inHitstop &&
          (vectorChanged || kbStarted || kbSettled || dashChanged || movingHeartbeat || kbHeartbeat)
        ) {
          lastVelVecRef.current = { vx: ix, vy: iy };
          wasKbActiveRef.current = kbActive;
          wasDashActiveRef.current = dashActive;
          lastVelSendRef.current = now;
          const seq = velSeqRef.current;
          velSeqRef.current += 1;
          callbacksRef.current.onBroadcastVel({
            userId: me.userId,
            x: me.x,
            y: me.y,
            vx: me.vx,
            vy: me.vy,
            dir: me.dir,
            sittingChairId: null,
            seq,
            duelId,
            hp: Math.round(me.hp),
          });
        } else if (!inHitstop) {
          wasKbActiveRef.current = kbActive;
          wasDashActiveRef.current = dashActive;
        }
      }

      // Opponent step: Sparring Bot in practice mode, timestamped dead-reckoning in live duel
      if (isPractice) {
        stepPracticeBot(opp, oppCombat, me, simDt, now);
      } else {
        stepRemoteOpponent(opp, oppNet, simDt, now);
      }

      // Deterministic out-of-combat regen for BOTH local and opponent
      if (
        !endedRef.current &&
        !me.isDead &&
        me.hp < me.maxHp &&
        now - me.lastDamagedAt >= REGEN_DELAY_MS
      ) {
        me.isRegenerating = true;
        me.hp = Math.min(me.maxHp, me.hp + REGEN_RATE_PER_SEC * simDt);
      } else {
        me.isRegenerating = false;
      }

      if (
        !endedRef.current &&
        !opp.isDead &&
        opp.hp < opp.maxHp &&
        now - opp.lastDamagedAt >= REGEN_DELAY_MS
      ) {
        opp.isRegenerating = true;
        opp.hp = Math.min(opp.maxHp, opp.hp + REGEN_RATE_PER_SEC * simDt);
      } else {
        opp.isRegenerating = false;
      }

      // Host (or practice mode) spawns health packs periodically
      if (
        (isHost || isPractice) &&
        !endedRef.current &&
        healthPacksRef.current.length < HP_PACK_MAX &&
        lastPackSpawnRef.current !== null &&
        now - lastPackSpawnRef.current >= HP_PACK_INTERVAL_MS
      ) {
        lastPackSpawnRef.current = now;
        const spot = pickSafePackSpot();
        const id = `hp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        healthPacksRef.current.push({
          id,
          x: spot.x,
          y: spot.y,
          healAmount: HP_PACK_HEAL,
          spawnedAt: now,
        });
        if (!isPractice) {
          callbacksRef.current.onBroadcastHealthPackSpawn({
            duelId,
            id,
            x: spot.x,
            y: spot.y,
            healAmount: HP_PACK_HEAL,
            sentAt: Date.now(),
          });
        }
      }

      // Health pack pickup check for local player
      if (!endedRef.current && !me.isDead && me.hp < me.maxHp) {
        for (let i = healthPacksRef.current.length - 1; i >= 0; i--) {
          const pack = healthPacksRef.current[i];
          if (Math.hypot(me.x - pack.x, me.y - pack.y) <= 28) {
            healthPacksRef.current.splice(i, 1);
            me.hp = Math.min(me.maxHp, me.hp + pack.healAmount);
            soundEngine.playSfx('emoteChime');
            spawnSparks(pack.x, pack.y, '#4ade80', 12);
            pushText(me.x, me.y, `+${pack.healAmount}`, '#4ade80', false);
            triggerPetCheer('me', 'big', 850, '#4ade80');
            if (!isPractice) {
              callbacksRef.current.onBroadcastHealthPackPickup({
                duelId,
                id: pack.id,
                playerId: me.userId,
                healAmount: pack.healAmount,
                sentAt: Date.now(),
              });
            }
            break;
          }
        }
      }

      // Health pack pickup check for sparring bot in practice mode
      if (isPractice && !endedRef.current && !opp.isDead && opp.hp < opp.maxHp) {
        for (let i = healthPacksRef.current.length - 1; i >= 0; i--) {
          const pack = healthPacksRef.current[i];
          if (Math.hypot(opp.x - pack.x, opp.y - pack.y) <= 28) {
            healthPacksRef.current.splice(i, 1);
            opp.hp = Math.min(opp.maxHp, opp.hp + pack.healAmount);
            soundEngine.playSfx('emoteChime');
            spawnSparks(pack.x, pack.y, '#4ade80', 10);
            pushText(opp.x, opp.y, `+${pack.healAmount}`, '#4ade80', false);
            triggerPetCheer('opp', 'big', 850, '#4ade80');
            break;
          }
        }
      }

      // Expire slashes, impact rings, decals & afterimages
      for (let i = slashesRef.current.length - 1; i >= 0; i--) {
        if (now - slashesRef.current[i].createdAt >= slashesRef.current[i].durationMs) {
          slashesRef.current.splice(i, 1);
        }
      }
      for (let i = impactRingsRef.current.length - 1; i >= 0; i--) {
        if (now - impactRingsRef.current[i].createdAt >= impactRingsRef.current[i].durationMs) {
          impactRingsRef.current.splice(i, 1);
        }
      }
      for (let i = decalsRef.current.length - 1; i >= 0; i--) {
        if (now - decalsRef.current[i].createdAt >= decalsRef.current[i].durationMs) {
          decalsRef.current.splice(i, 1);
        }
      }
      for (let i = afterimagesRef.current.length - 1; i >= 0; i--) {
        if (now - afterimagesRef.current[i].createdAt >= afterimagesRef.current[i].durationMs) {
          afterimagesRef.current.splice(i, 1);
        }
      }

      // Step projectiles & record 6-point motion trails
      for (let i = projectilesRef.current.length - 1; i >= 0; i--) {
        const proj = projectilesRef.current[i];
        const weapon = WEAPON_SPECS[proj.weaponId] ?? WEAPON_SPECS.fists;
        proj.spin += simDt * 18;

        if (weapon.kind === 'boomerang' && proj.returning) {
          const owner = proj.ownerId === me.userId ? me : opp;
          const dx = owner.x - proj.x;
          const dy = owner.y - proj.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 18) {
            projectilesRef.current.splice(i, 1);
            continue;
          }
          proj.vx = (dx / dist) * proj.speed;
          proj.vy = (dy / dist) * proj.speed;
        }

        const sx = proj.vx * simDt;
        const sy = proj.vy * simDt;
        proj.x += sx;
        proj.y += sy;
        proj.travelled += Math.hypot(sx, sy);

        if (simDt > 0) {
          if (!proj.trail) proj.trail = [];
          const lastPt = proj.trail[proj.trail.length - 1];
          if (!lastPt || Math.hypot(proj.x - lastPt.x, proj.y - lastPt.y) >= 4) {
            proj.trail.push({ x: proj.x, y: proj.y });
            if (proj.trail.length > 6) proj.trail.shift();
          }
        }

        if (proj.weaponId === 'bubble_wand' && simDt > 0 && Math.random() < simDt * 18) {
          particlesRef.current.push({
            x: proj.x + (Math.random() - 0.5) * 6,
            y: proj.y - 6 + (Math.random() - 0.5) * 6,
            vx: -proj.vx * 0.08 + (Math.random() - 0.5) * 18,
            vy: -14 - Math.random() * 14,
            color: Math.random() < 0.5 ? '#67e8f9' : '#f9a8d4',
            life: 0.28,
            maxLife: 0.28,
            size: 2,
          });
        } else if (proj.weaponId === 'arcane_staff' && simDt > 0 && Math.random() < simDt * 16) {
          particlesRef.current.push({
            x: proj.x + (Math.random() - 0.5) * 8,
            y: proj.y - 6 + (Math.random() - 0.5) * 8,
            vx: -proj.vx * 0.06,
            vy: -proj.vy * 0.06,
            color: Math.random() < 0.5 ? '#c084fc' : '#fde047',
            life: 0.24,
            maxLife: 0.24,
            size: 2,
          });
        }

        const hitWall =
          proj.x < ARENA_PAD ||
          proj.x > ARENA_W - ARENA_PAD ||
          proj.y < ARENA_PAD ||
          proj.y > ARENA_H - ARENA_PAD ||
          collidesWithPillar(proj.x, proj.y, 4);

        if (weapon.kind === 'boomerang') {
          if (!proj.returning && (proj.travelled >= proj.maxRange || hitWall)) {
            proj.returning = true;
            proj.hitIds.clear();
            if (hitWall) spawnSparks(proj.x, proj.y, proj.color, 5);
          } else if (proj.returning && proj.travelled >= proj.maxRange * 2.5) {
            projectilesRef.current.splice(i, 1);
            continue;
          }
        } else if (hitWall || proj.travelled >= proj.maxRange) {
          if (proj.weaponId === 'bubble_wand') {
            spawnImpactBurst(
              proj.x,
              proj.y - 6,
              proj.color,
              proj.glow,
              Math.atan2(proj.vy, proj.vx),
              6,
              'bubble_wand'
            );
            pushDecal(proj.x, proj.y, weapon, 14, 0);
          } else if (hitWall) {
            spawnSparks(proj.x, proj.y, proj.color, 5);
            pushDecal(proj.x, proj.y, weapon, 12, Math.atan2(proj.vy, proj.vx));
          }
          projectilesRef.current.splice(i, 1);
          continue;
        }

        if (proj.isLocalOwned && !opp.isDead && !proj.hitIds.has(opp.userId)) {
          if (Math.hypot(opp.x - proj.x, opp.y - 6 - proj.y) <= 24) {
            proj.hitIds.add(opp.userId);
            const hitAng = Math.atan2(proj.vy, proj.vx);
            applyLocalHitOnOpponent(weapon, hitAng, proj.attackId);
            if (weapon.kind === 'projectile') {
              projectilesRef.current.splice(i, 1);
            }
          }
        } else if (!proj.isLocalOwned && !me.isDead && !proj.hitIds.has(me.userId)) {
          if (Math.hypot(me.x - proj.x, me.y - 6 - proj.y) <= 24) {
            proj.hitIds.add(me.userId);
            const hitAng = Math.atan2(proj.vy, proj.vx);
            if (isPractice) {
              applyBotHitOnLocal(weapon, hitAng);
            } else {
              spawnImpactBurst(
                proj.x,
                proj.y - 6,
                proj.color,
                proj.glow,
                hitAng,
                8,
                proj.weaponId
              );
            }
            if (weapon.kind === 'projectile') {
              projectilesRef.current.splice(i, 1);
            }
          }
        }
      }

      // Step particles & floating texts
      for (let i = particlesRef.current.length - 1; i >= 0; i--) {
        const pt = particlesRef.current[i];
        pt.life -= simDt;
        if (pt.life <= 0) {
          particlesRef.current.splice(i, 1);
          continue;
        }
        pt.x += pt.vx * simDt;
        pt.y += pt.vy * simDt;
      }
      for (let i = floatingTextsRef.current.length - 1; i >= 0; i--) {
        const ft = floatingTextsRef.current[i];
        ft.life -= simDt;
        if (ft.life <= 0) {
          floatingTextsRef.current.splice(i, 1);
          continue;
        }
        ft.y += ft.vy * simDt;
      }

      if (shakeRef.current > 0.1) shakeRef.current *= Math.exp(-18 * dt);
      else shakeRef.current = 0;

      const myWeapon = getWeaponForAvatar(me.avatar);
      const myCdPct = Math.min(1, (now - lastAttackAtRef.current) / myWeapon.cooldownMs);
      const dashRem = Math.max(0, myCombat.dashCooldownUntil - now);
      const myDashPct = Math.min(1, 1 - dashRem / DASH_COOLDOWN_MS);

      // Render arena
      ctx.save();
      const ox = shakeRef.current > 0.1 ? (Math.random() - 0.5) * 2 * shakeRef.current : 0;
      const oy = shakeRef.current > 0.1 ? (Math.random() - 0.5) * 2 * shakeRef.current : 0;
      ctx.translate(ox, oy);

      // Outer backdrop
      ctx.fillStyle = '#090f1d';
      ctx.fillRect(-16, -16, ARENA_W + 32, ARENA_H + 32);

      // Arena floor
      ctx.fillStyle = '#131d2f';
      ctx.fillRect(ARENA_PAD, ARENA_PAD, ARENA_W - ARENA_PAD * 2, ARENA_H - ARENA_PAD * 2);

      // Subtle tactical grid
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.lineWidth = 1;
      for (let gx = ARENA_PAD; gx <= ARENA_W - ARENA_PAD; gx += 40) {
        ctx.beginPath();
        ctx.moveTo(gx, ARENA_PAD);
        ctx.lineTo(gx, ARENA_H - ARENA_PAD);
        ctx.stroke();
      }
      for (let gy = ARENA_PAD; gy <= ARENA_H - ARENA_PAD; gy += 40) {
        ctx.beginPath();
        ctx.moveTo(ARENA_PAD, gy);
        ctx.lineTo(ARENA_W - ARENA_PAD, gy);
        ctx.stroke();
      }

      // Center circle & line
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.2)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ARENA_W / 2, ARENA_PAD);
      ctx.lineTo(ARENA_W / 2, ARENA_H - ARENA_PAD);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(ARENA_W / 2, ARENA_H / 2, 72, 0, Math.PI * 2);
      ctx.stroke();

      // Arena border
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3;
      ctx.strokeRect(ARENA_PAD, ARENA_PAD, ARENA_W - ARENA_PAD * 2, ARENA_H - ARENA_PAD * 2);

      // Sideline companion pet spectator pads (left = local player, right = opponent)
      const drawSidelinePet = (side: 'me' | 'opp', fighter: SimPlayer) => {
        const species = fighter.avatar.pet?.species;
        if (!species || species === 'none') return;
        const meta = COMPANION_PET_META[species];
        const react = petReactRef.current[side];
        const activeReact = now < react.until;
        const isDefeated = activeReact && react.intensity === 'defeat';
        const isVictory = activeReact && react.intensity === 'victory';
        const isBigCheer = activeReact && (react.intensity === 'big' || isVictory);

        const padX = side === 'me' ? 14 : ARENA_W - 14;
        const padY = ARENA_H / 2 + 8;
        const faceDir: Direction = side === 'me' ? 'right' : 'left';
        const pose = isDefeated
          ? 'sleep'
          : isBigCheer && Math.floor(now / 160) % 2 === 0
          ? 'hop'
          : 'cheer';

        const bobFreq = isVictory ? 0.015 : isBigCheer ? 0.013 : isDefeated ? 0.0024 : 0.0085;
        const bobAmp = isVictory ? 8.5 : isBigCheer ? 6.5 : isDefeated ? 0.8 : 3.2;
        const ghostFloat = species === 'ghost_imp' ? Math.sin(now * 0.005) * 2.2 - 3 : 0;
        const bob = isDefeated
          ? Math.sin(now * bobFreq) * bobAmp
          : -Math.abs(Math.sin(now * bobFreq + (side === 'opp' ? 1.2 : 0))) * bobAmp + ghostFloat;

        const padBorder = side === 'me' ? '#38bdf8' : '#fb7185';
        ctx.save();

        // Warm ember glow behind ember_lizard on sideline
        if (species === 'ember_lizard') {
          const glowR = 18;
          const grad = ctx.createRadialGradient(padX, padY - 10 + bob * 0.5, 2, padX, padY - 10 + bob * 0.5, glowR);
          grad.addColorStop(0, 'rgba(251, 146, 60, 0.42)');
          grad.addColorStop(1, 'rgba(251, 146, 60, 0)');
          ctx.fillStyle = grad;
          ctx.fillRect(padX - glowR, padY - 10 - glowR, glowR * 2, glowR * 2);
        }

        // Spectator mat glow ring
        ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
        ctx.beginPath();
        ctx.ellipse(padX, padY, 11, 5.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = isVictory ? '#fde047' : padBorder;
        ctx.lineWidth = isBigCheer ? 2 : 1.25;
        ctx.stroke();

        // Crisp companion pet sprite (24×24 fits neatly inside the 28px sideline rail)
        const sprite = getCompanionPetSpriteSet(species).frames[`${faceDir}_${pose}`];
        if (sprite) {
          ctx.imageSmoothingEnabled = false;
          const sz = 24;
          ctx.drawImage(
            sprite as CanvasImageSource,
            Math.round(padX - sz / 2),
            Math.round(padY - sz + 3 + bob),
            sz,
            sz
          );
        }

        // Orbiting pixel sparkles on big cheer / victory
        if (isBigCheer) {
          for (let i = 0; i < 3; i++) {
            const ang = now * 0.012 + i * 2.1;
            const sx = Math.round(padX + Math.cos(ang) * 11);
            const sy = Math.round(padY - 14 + bob + Math.sin(ang * 1.4) * 6);
            ctx.fillStyle = i % 2 === 0 ? '#fef08a' : meta.accentColor;
            ctx.fillRect(sx - 1, sy - 1, 3, 3);
          }
        }

        // Compact Zzz indicator if defeated
        if (isDefeated) {
          ctx.font = 'bold 8px monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#cbd5e1';
          const drift = ((now * 0.001) % 1) * 6;
          ctx.fillText('z', padX + (side === 'me' ? 5 : -5), padY - 18 - drift);
        }

        // Tiny sideline name badge below mat, anchored inward so it never clips off canvas edges
        const petLabel = (fighter.avatar.pet?.name?.trim() || meta.shortLabel).slice(0, 8);
        ctx.font = 'bold 8px ui-monospace, monospace';
        ctx.textAlign = side === 'me' ? 'left' : 'right';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = isVictory ? '#fde047' : meta.textColor;
        ctx.fillText(petLabel, side === 'me' ? 4 : ARENA_W - 4, padY + 13);
        ctx.restore();
      };
      drawSidelinePet('me', me);
      drawSidelinePet('opp', opp);

      // Fading ground weapon decals (scorches, cracks, starfish splash, arcane runes)
      for (const decal of decalsRef.current) {
        drawArenaDecal(ctx, decal, now);
      }

      // Subtle aim & hit-range telegraph on arena floor
      if (!endedRef.current && !me.isDead) {
        const oppInRange = isOpponentInRange(
          me,
          opp,
          mousePosRef.current.x,
          mousePosRef.current.y,
          myWeapon
        );
        drawAimTelegraph(
          ctx,
          me,
          mousePosRef.current.x,
          mousePosRef.current.y,
          myWeapon,
          oppInRange
        );
      }

      // Cover pillars with crisp top bevel highlight
      for (const p of ARENA_PILLARS) {
        ctx.fillStyle = '#0b1220';
        ctx.fillRect(p.x + 4, p.y + 6, p.w, p.h);
        ctx.fillStyle = '#243247';
        ctx.fillRect(p.x, p.y, p.w, p.h);
        ctx.fillStyle = '#334155';
        ctx.fillRect(p.x, p.y, p.w, p.h - 10);
        ctx.fillStyle = 'rgba(148, 163, 184, 0.25)';
        ctx.fillRect(p.x + 2, p.y + 2, p.w - 4, 3);
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(p.x + 0.5, p.y + 0.5, p.w - 1, p.h - 1);
      }

      // Health packs
      for (const pack of healthPacksRef.current) {
        const bob = Math.sin((now - pack.spawnedAt) * 0.005) * 3;
        const py = pack.y + bob;
        ctx.fillStyle = 'rgba(34, 197, 94, 0.2)';
        ctx.beginPath();
        ctx.arc(pack.x, pack.y + 2, 18, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(pack.x - 10, py - 8, 20, 16);
        ctx.strokeStyle = '#16a34a';
        ctx.lineWidth = 2;
        ctx.strokeRect(pack.x - 10, py - 8, 20, 16);

        ctx.fillStyle = '#22c55e';
        ctx.fillRect(pack.x - 2.5, py - 5, 5, 10);
        ctx.fillRect(pack.x - 5, py - 2.5, 10, 5);
      }

      // Ground impact & bubble-pop rings
      for (const ring of impactRingsRef.current) {
        drawImpactRing(ctx, ring, now);
      }

      // Dash afterimage silhouettes
      for (const ghost of afterimagesRef.current) {
        const p = Math.max(0, Math.min(1, (now - ghost.createdAt) / ghost.durationMs));
        drawDashAfterimage(
          ctx,
          ghost.sprite,
          ghost.dx,
          ghost.dy,
          ghost.dw,
          ghost.dh,
          ghost.color,
          (1 - p) * 0.52
        );
      }

      // Depth-sorted fighters + held weapons
      const fighters = [
        { f: me, combat: myCombat, isMe: true },
        { f: opp, combat: oppCombat, isMe: false },
      ].sort((a, b) => a.f.y - b.f.y);
      for (const entry of fighters) {
        drawFighter(entry.f, entry.combat, entry.isMe, now, myCdPct);
      }

      // Slashes & shockwaves
      for (const slash of slashesRef.current) {
        drawSlashEffect(ctx, slash, now);
      }

      // Projectiles with 6-point motion trails
      for (const proj of projectilesRef.current) {
        drawProjectileEffect(ctx, proj, now);
      }

      // Particles
      for (const pt of particlesRef.current) {
        const sz = pt.size ?? 3;
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.fillRect(pt.x - sz / 2, pt.y - sz / 2, sz, sz);
      }
      ctx.globalAlpha = 1;

      // Floating numbers
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const ft of floatingTextsRef.current) {
        ctx.globalAlpha = Math.max(0, ft.life / ft.maxLife);
        ctx.font = ft.isCrit
          ? '900 17px ui-sans-serif, system-ui, sans-serif'
          : '800 13px ui-sans-serif, system-ui, sans-serif';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(9, 13, 22, 0.9)';
        ctx.strokeText(ft.text, ft.x, ft.y);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
      }
      ctx.globalAlpha = 1;

      ctx.restore();

      if (now - lastHudUpdate > 75) {
        lastHudUpdate = now;
        const nextMyHp = Math.round(me.hp);
        const nextOppHp = Math.round(opp.hp);
        const nextCd = Math.round(myCdPct * 100) / 100;
        const nextDash = Math.round(myDashPct * 100) / 100;
        const nextMyWeapon = myWeapon.label;
        const nextOppWeapon = getWeaponForAvatar(opp.avatar).label;
        setHud((prev) => {
          if (
            prev.myHp === nextMyHp &&
            prev.oppHp === nextOppHp &&
            prev.myRegen === me.isRegenerating &&
            prev.oppRegen === opp.isRegenerating &&
            prev.myWeapon === nextMyWeapon &&
            prev.oppWeapon === nextOppWeapon &&
            prev.cdPct === nextCd &&
            prev.dashPct === nextDash
          ) {
            return prev;
          }
          return {
            myHp: nextMyHp,
            oppHp: nextOppHp,
            myRegen: me.isRegenerating,
            oppRegen: opp.isRegenerating,
            myWeapon: nextMyWeapon,
            oppWeapon: nextOppWeapon,
            cdPct: nextCd,
            dashPct: nextDash,
          };
        });
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [duelId, isHost]);

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    mousePosRef.current = {
      x: ((e.clientX - rect.left) / rect.width) * ARENA_W,
      y: ((e.clientY - rect.top) / rect.height) * ARENA_H,
    };
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 || endedRef.current) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const tx = ((e.clientX - rect.left) / rect.width) * ARENA_W;
    const ty = ((e.clientY - rect.top) / rect.height) * ARENA_H;
    mousePosRef.current = { x: tx, y: ty };
    performAttack(tx, ty);
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-2 bg-[#060911]/98 p-2 select-none overflow-hidden">
      {/* Top Versus Bar */}
      <div className="flex w-full max-w-[880px] shrink-0 items-center justify-between gap-2 sm:gap-4 rounded-xl border border-white/15 bg-[#0b1220]/95 backdrop-blur-md px-2.5 sm:px-4 py-1.5 shadow-xl">
        {/* Local Player */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="text-sky-300 truncate">
              {localPlayer.displayName} (You)
              {practiceMode && (
                <span className="ml-2 rounded bg-sky-500/20 px-1.5 py-0.5 text-[9px] font-pixel text-sky-200">
                  SOLO
                </span>
              )}
              {hud.myRegen && <span className="ml-2 text-[10px] text-emerald-400">+REGEN</span>}
            </span>
            <span className="font-mono text-slate-200">{hud.myHp} / 100</span>
          </div>
          <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-800 border border-slate-700">
            <div
              className={`h-full transition-all duration-100 ${
                hud.myHp > 60 ? 'bg-emerald-500' : hud.myHp > 30 ? 'bg-amber-400' : 'bg-red-500'
              }`}
              style={{ width: `${Math.max(0, Math.min(100, hud.myHp))}%` }}
            />
          </div>
        </div>

        <div className="flex flex-col items-center px-1.5 sm:px-2 shrink-0">
          <span className="font-pixel text-[11px] text-amber-300 tracking-widest">
            {practiceMode ? 'SPARRING' : 'VS'}
          </span>
          <button
            type="button"
            aria-label={duelResult || practiceMode ? 'Exit arena' : 'Forfeit duel'}
            onClick={() => {
              if (duelResult || practiceMode) onExit();
              else finishDuel(opponent.userId, 'forfeit', true);
            }}
            className="mt-0.5 rounded border border-red-500/40 bg-red-500/15 hover:bg-red-500/30 px-2 py-0.5 text-[10px] font-pixel text-red-300 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
          >
            {duelResult || practiceMode ? 'EXIT' : 'FORFEIT'}
          </button>
        </div>

        {/* Opponent */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="font-mono text-slate-200">{hud.oppHp} / 100</span>
            <span className="text-rose-300 truncate">
              {hud.oppRegen && <span className="mr-2 text-[10px] text-emerald-400">+REGEN</span>}
              {opponent.displayName}
            </span>
          </div>
          <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-800 border border-slate-700">
            <div
              className={`h-full ml-auto transition-all duration-100 ${
                hud.oppHp > 60 ? 'bg-emerald-500' : hud.oppHp > 30 ? 'bg-amber-400' : 'bg-red-500'
              }`}
              style={{ width: `${Math.max(0, Math.min(100, hud.oppHp))}%` }}
            />
          </div>
        </div>
      </div>

      {/* Arena Canvas */}
      <div className="relative flex w-full max-w-[880px] min-h-0 flex-1 items-center justify-center overflow-hidden">
        <div className="relative overflow-hidden rounded-xl border-2 border-sky-500/40 shadow-[0_0_50px_rgba(14,165,233,0.18)]">
          <canvas
            ref={canvasRef}
            width={ARENA_W}
            height={ARENA_H}
            onPointerMove={handleCanvasPointerMove}
            onPointerDown={handleCanvasPointerDown}
            onContextMenu={(e) => e.preventDefault()}
            className={`block w-auto max-w-full h-auto cursor-crosshair ${
              practiceMode ? 'max-h-[calc(100vh-192px)]' : 'max-h-[calc(100vh-124px)]'
            }`}
          />

          {duelResult && (
            <div className="absolute inset-0 flex items-center justify-center bg-[#060911]/82 backdrop-blur-sm">
              <div className="w-full max-w-sm rounded-xl border border-white/15 bg-[#0b1220]/95 backdrop-blur-md p-6 text-center shadow-2xl">
                <div className="text-4xl mb-2">{duelResult.won ? '🏆' : '💀'}</div>
                <h2
                  className={`font-pixel text-2xl tracking-widest ${
                    duelResult.won ? 'text-emerald-400' : 'text-red-400'
                  }`}
                >
                  {duelResult.won ? 'VICTORY!' : 'DEFEATED'}
                </h2>
                <p className="mt-2 text-xs text-slate-300">
                  {duelResult.reason === 'disconnect'
                    ? duelResult.won
                      ? `${opponent.displayName} disconnected — Victory!`
                      : 'Disconnected from the duel.'
                    : duelResult.reason === 'forfeit'
                    ? duelResult.won
                      ? `${opponent.displayName} forfeited the duel.`
                      : 'You forfeited the duel.'
                    : duelResult.won
                    ? `You defeated ${opponent.displayName} in the arena!`
                    : `${opponent.displayName} defeated you in the arena.`}
                </p>
                {practiceMode ? (
                  <div className="mt-5 flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={resetPracticeMatch}
                      className="w-full rounded-lg bg-sky-500 hover:bg-sky-400 px-4 py-2.5 font-pixel text-xs text-slate-950 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
                    >
                      REMATCH [SPACE]
                    </button>
                    <button
                      type="button"
                      onClick={onExit}
                      className="w-full rounded-lg border border-white/15 bg-slate-800/80 hover:bg-slate-700 px-4 py-2 font-pixel text-[11px] text-slate-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
                    >
                      RETURN TO OFFICE [ESC]
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={onExit}
                    className="mt-5 w-full rounded-lg bg-emerald-500 hover:bg-emerald-400 px-4 py-2.5 font-pixel text-xs text-slate-950 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
                  >
                    RETURN TO OFFICE [SPACE]
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Controls, Weapon & Dash Bar */}
      <div className="flex w-full max-w-[880px] shrink-0 flex-wrap items-center justify-between gap-2 sm:gap-4 rounded-xl border border-white/15 bg-[#0b1220]/95 backdrop-blur-md px-2.5 sm:px-4 py-1.5 text-xs">
        <div className="flex items-center gap-2 sm:gap-4">
          <div className="flex items-center gap-2">
            <span className="text-slate-400">Weapon:</span>
            <span className="font-semibold text-amber-300">{hud.myWeapon}</span>
            <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full ${hud.cdPct >= 1 ? 'bg-sky-400' : 'bg-amber-400'}`}
                style={{ width: `${Math.round(hud.cdPct * 100)}%` }}
              />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-slate-400">Dash:</span>
            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full ${hud.dashPct >= 1 ? 'bg-cyan-400' : 'bg-slate-500'}`}
                style={{ width: `${Math.round(hud.dashPct * 100)}%` }}
              />
            </div>
            <span className={`font-mono text-[10px] ${hud.dashPct >= 1 ? 'text-cyan-300' : 'text-slate-500'}`}>
              {hud.dashPct >= 1 ? 'READY' : `${Math.round((1 - hud.dashPct) * (DASH_COOLDOWN_MS / 100)) / 10}s`}
            </span>
          </div>
        </div>
        <div className="text-[10px] text-slate-400 font-mono">
          WASD Move • Click Fire • Space/Shift Dash • +30 HP Packs • ESC {practiceMode ? 'Exit' : 'Forfeit'}
        </div>
      </div>

      {/* Inline Solo Practice Loadout Switcher (0 network usage) */}
      {practiceMode && (
        <div className="flex w-full max-w-[880px] shrink-0 flex-col gap-1 rounded-xl border border-white/15 bg-[#0b1220]/95 backdrop-blur-md px-2.5 sm:px-4 py-1.5">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            <span className="shrink-0 font-pixel text-[9px] text-sky-300 w-12">CLASS</span>
            {PRACTICE_CLASSES.map((cls) => {
              const meta = CHARACTER_CLASS_META[cls];
              const active = practiceClass === cls;
              const visuallySelected = practiceSkin === 'none' && active;
              return (
                <button
                  key={cls}
                  type="button"
                  aria-pressed={active}
                  onClick={(e) => {
                    selectPracticeClass(cls);
                    e.currentTarget.blur();
                  }}
                  title={`${meta.label} — ${meta.weaponLabel}`}
                  className={`shrink-0 rounded border px-2 py-0.5 text-[10px] font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60 ${
                    visuallySelected
                      ? 'border-sky-400 bg-sky-500/25 text-sky-100'
                      : active
                        ? 'border-sky-400/40 bg-sky-500/10 text-sky-200/80 hover:border-sky-400/60 hover:text-white'
                        : 'border-slate-700/80 bg-slate-800/70 text-slate-300 hover:border-slate-500 hover:text-white'
                  }`}
                >
                  {meta.shortLabel}
                </button>
              );
            })}
            <div className="ml-auto flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={(e) => {
                  cyclePracticePet();
                  e.currentTarget.blur();
                }}
                title="Cycle sideline cheering companion pet (0 net msgs)"
                className="shrink-0 rounded border px-2 py-0.5 text-[10px] font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
                style={{
                  borderColor:
                    practicePet === 'none'
                      ? 'rgba(71, 85, 105, 0.85)'
                      : COMPANION_PET_META[practicePet].accentColor,
                  backgroundColor:
                    practicePet === 'none'
                      ? 'rgba(30, 41, 59, 0.7)'
                      : COMPANION_PET_META[practicePet].badgeBg,
                  color:
                    practicePet === 'none'
                      ? '#cbd5e1'
                      : COMPANION_PET_META[practicePet].textColor,
                }}
              >
                PET: {COMPANION_PET_META[practicePet].shortLabel} ↻
              </button>
              <span className="shrink-0 font-mono text-[9px] text-emerald-400">
                0 net msgs
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto">
            <span className="shrink-0 font-pixel text-[9px] text-amber-300 w-12">SKINS</span>
            {PRACTICE_SKINS.map((skin) => {
              const meta = AVATAR_SKIN_META[skin];
              const active = practiceSkin === skin;
              return (
                <button
                  key={skin}
                  type="button"
                  aria-pressed={active}
                  onClick={(e) => {
                    selectPracticeSkin(skin);
                    e.currentTarget.blur();
                  }}
                  title={meta.label}
                  className={`shrink-0 rounded border px-2 py-0.5 text-[10px] font-semibold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60 ${
                    active
                      ? 'border-amber-400 bg-amber-500/25 text-amber-100'
                      : 'border-slate-700/80 bg-slate-800/70 text-slate-300 hover:border-slate-500 hover:text-white'
                  }`}
                >
                  {meta.shortLabel}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
