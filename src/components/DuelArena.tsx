import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { soundEngine } from '../audio/soundEngine';
import { getAvatarSpriteSet, type AvatarPose } from '../engine/avatarSprites';
import {
  angleToDirection,
  computeMeleeHits,
  getWeaponForSkin,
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
  drawImpactRing,
  drawProjectileEffect,
  drawSilhouetteHitFlash,
  drawSlashEffect,
  drawSlowEffect,
  drawUnderfootCooldownRing,
  type GroundImpactRing,
} from '../engine/combatVfx';
import type { SimPlayer } from '../engine/simulation';
import type { AvatarConfig, Direction } from '../types/avatar';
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
const HP_PACK_INTERVAL_MS = 9000;
const HP_PACK_MAX = 3;
const HP_PACK_HEAL = 30;
const VEL_HEARTBEAT_MS = 180;
const HIT_FLASH_DURATION_MS = 180;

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
  onBroadcastVel: (payload: VelocityPayload) => void;
  onBroadcastAttack: (payload: AttackPayload) => void;
  onBroadcastDamage: (payload: DamagePayload) => void;
  onBroadcastDuelEnd: (payload: DuelEndPayload) => void;
  onBroadcastHealthPackSpawn: (payload: HealthPackSpawnPayload) => void;
  onBroadcastHealthPackPickup: (payload: HealthPackPickupPayload) => void;
  onExit: () => void;
  handleRef: React.MutableRefObject<DuelArenaHandle | null>;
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

function resolvePose(p: SimPlayer): AvatarPose {
  if (p.isMoving) {
    return Math.floor(p.walkAnimTime * 7) % 2 === 0 ? 'walk1' : 'walk2';
  }
  return 'idle';
}

export const DuelArena: React.FC<DuelArenaProps> = ({
  duelId,
  isHost,
  localPlayer,
  opponent,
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
  const lastPackSpawnRef = useRef<number | null>(null);

  if (
    meRef.current === null ||
    oppRef.current === null ||
    oppNetRef.current === null ||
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
  const healthPacksRef = useRef<HealthPack[]>([]);
  const processedPickupsRef = useRef<Set<string>>(new Set());
  const lastAttackAtRef = useRef<number>(0);
  const hitstopUntilRef = useRef<number>(0);
  const shakeRef = useRef<number>(0);
  const velSeqRef = useRef<number>(1);
  const lastVelSendRef = useRef<number>(0);
  const lastVelVecRef = useRef<{ vx: number; vy: number }>({ vx: 0, vy: 0 });
  const wasKbActiveRef = useRef<boolean>(false);
  const endedRef = useRef<boolean>(false);

  const [duelResult, setDuelResult] = useState<{
    won: boolean;
    reason: 'ko' | 'forfeit' | 'disconnect';
  } | null>(null);

  const [hud, setHud] = useState(() => ({
    myHp: MAX_HP,
    oppHp: MAX_HP,
    myRegen: false,
    oppRegen: false,
    myWeapon: getWeaponForSkin(localPlayer.avatar.skin).label,
    oppWeapon: getWeaponForSkin(opponent.avatar.skin).label,
    cdPct: 1,
  }));

  const callbacksRef = useRef({
    onBroadcastVel,
    onBroadcastAttack,
    onBroadcastDamage,
    onBroadcastDuelEnd,
    onBroadcastHealthPackSpawn,
    onBroadcastHealthPackPickup,
    onExit,
  });
  callbacksRef.current = {
    onBroadcastVel,
    onBroadcastAttack,
    onBroadcastDamage,
    onBroadcastDuelEnd,
    onBroadcastHealthPackSpawn,
    onBroadcastHealthPackPickup,
    onExit,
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
      endRadius: 20,
      color,
      glow,
      createdAt: now,
      durationMs: 220,
    });

    for (let i = 0; i < count; i++) {
      // Bias ~70% of sparks into a directional cone along hitAngle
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

  const finishDuel = (
    winnerId: string | null,
    reason: 'ko' | 'forfeit' | 'disconnect',
    broadcast: boolean
  ) => {
    if (endedRef.current) return;
    endedRef.current = true;
    const won = winnerId === localPlayer.userId;
    setDuelResult({ won, reason });
    soundEngine.playSfx(won ? 'respawn' : 'ko');
    if (broadcast) {
      callbacksRef.current.onBroadcastDuelEnd({
        duelId,
        winnerId,
        reason,
        sentAt: Date.now(),
      });
    }
  };

  const spawnWeaponEffect = (
    attackId: string,
    ownerId: string,
    ownerName: string,
    weapon: WeaponSpec,
    ox: number,
    oy: number,
    angle: number,
    isLocalOwned: boolean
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
        createdAt: now,
        durationMs: weapon.kind === 'melee_aoe' ? 300 : 190,
      });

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
      }
    } else {
      const spd = weapon.speed ?? 380;
      projectilesRef.current.push({
        id: `${attackId}-p`,
        attackId,
        ownerId,
        ownerName,
        weaponId: weapon.id,
        x: ox + Math.cos(angle) * 14,
        y: oy + Math.sin(angle) * 14,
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

    opp.hp = nextHp;
    opp.lastDamagedAt = now;
    opp.isRegenerating = false;
    opp.hitFlashUntil = now + HIT_FLASH_DURATION_MS;
    opp.knockbackVx += knockbackX;
    opp.knockbackVy += knockbackY;
    if (weapon.slowsTarget) opp.slowedUntil = now + 2200;

    hitstopUntilRef.current = Math.max(hitstopUntilRef.current, now + (isCrit || killed ? 55 : 35));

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
    soundEngine.playSfx('hitImpact');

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

    if (killed) {
      opp.isDead = true;
      finishDuel(me.userId, 'ko', true);
    }
  };

  const performAttack = (tx: number, ty: number) => {
    if (endedRef.current) return;
    const me = meRef.current;
    const opp = oppRef.current;
    if (!me || !opp || me.isDead) return;
    const now = performance.now();
    const weapon = getWeaponForSkin(me.avatar.skin);
    if (now - lastAttackAtRef.current < weapon.cooldownMs) return;

    lastAttackAtRef.current = now;
    const angle = Math.atan2(ty - me.y, tx - me.x);
    me.dir = angleToDirection(angle);
    me.attackAnimUntil = now + 180;
    me.attackAngle = angle;

    soundEngine.playSfx(weapon.sfx);
    shakeRef.current = Math.max(shakeRef.current, weapon.shake);

    const attackId = `duel-atk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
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
      duelId,
      sentAt: Date.now(),
    });

    spawnWeaponEffect(attackId, me.userId, me.displayName, weapon, me.x, me.y, angle, true);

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
        if (payload.duelId !== duelId) return;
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
        if (payload.duelId !== duelId) return;
        const opp = oppRef.current;
        if (!opp || payload.attackerId !== opp.userId) return;
        const weapon = WEAPON_SPECS[payload.weaponId] ?? WEAPON_SPECS.fists;
        opp.dir = angleToDirection(payload.angle);
        opp.attackAnimUntil = performance.now() + 180;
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
          false
        );
      },
      applyRemoteDamage: (payload) => {
        if (payload.duelId !== duelId || endedRef.current) return;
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
            now + (payload.isCrit || payload.killed ? 55 : 35)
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
          soundEngine.playSfx('hitImpact');

          if (me.hp <= 0) {
            me.hp = 0;
            me.isDead = true;
            finishDuel(payload.attackerId, 'ko', true);
          }
        }
      },
      applyDuelEnd: (payload) => {
        if (payload.duelId !== duelId) return;
        finishDuel(payload.winnerId, payload.reason, false);
      },
      applyHealthPackSpawn: (payload) => {
        if (payload.duelId !== duelId) return;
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
        if (payload.duelId !== duelId) return;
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
        }
      },
    }),
    [duelId, localPlayer.userId, opponent.userId]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        if (endedRef.current) {
          callbacksRef.current.onExit();
        } else {
          finishDuel(opponent.userId, 'forfeit', true);
        }
        return;
      }
      if (endedRef.current && (e.code === 'Space' || e.code === 'Enter')) {
        e.preventDefault();
        callbacksRef.current.onExit();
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

    const stepFighter = (f: SimPlayer, inputVx: number, inputVy: number, dt: number, now: number) => {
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

      const spd = now < f.slowedUntil ? MOVE_SPEED * 0.55 : MOVE_SPEED;
      let vx = inputVx;
      let vy = inputVy;
      const len = Math.hypot(vx, vy);
      if (len > 0) {
        vx = (vx / len) * spd;
        vy = (vy / len) * spd;
        f.isMoving = true;
        f.walkAnimTime += dt;
        if (now >= f.attackAnimUntil) {
          if (Math.abs(vx) > Math.abs(vy)) f.dir = vx < 0 ? 'left' : 'right';
          else f.dir = vy < 0 ? 'up' : 'down';
        }
      } else {
        f.isMoving = false;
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

      // Apply local knockback feedback cleanly (shifting anchor so dead-reckoning doesn't yank backward before remote ack)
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

    const drawFighter = (f: SimPlayer, isMe: boolean, now: number, myCdPct: number) => {
      if (f.isDead) return;
      const spriteSet = getAvatarSpriteSet(f.avatar);
      const pose = resolvePose(f);
      const sprite = spriteSet.frames[`${f.dir}_${pose}`];
      const scale = 1.65;
      const dw = Math.round(24 * scale);
      const dh = Math.round(32 * scale);
      const lunge = now < f.attackAnimUntil ? 6 : 0;
      const lx = lunge ? Math.cos(f.attackAngle) * lunge : 0;
      const ly = lunge ? Math.sin(f.attackAngle) * lunge : 0;
      const dx = Math.round(f.x - dw / 2 + lx);
      const dy = Math.round(f.y - dh + 10 + ly);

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

      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(sprite as CanvasImageSource, dx, dy, dw, dh);

      // Silhouette-accurate white -> red hit flash
      if (now < f.hitFlashUntil) {
        const remaining = f.hitFlashUntil - now;
        const progress = 1 - Math.max(0, Math.min(1, remaining / HIT_FLASH_DURATION_MS));
        drawSilhouetteHitFlash(ctx, sprite, dx, dy, dw, dh, progress);
      }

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
      if (!me || !opp || !oppNet) {
        rafId = requestAnimationFrame(frame);
        return;
      }

      const inHitstop = now < hitstopUntilRef.current;
      const simDt = inHitstop ? 0 : dt;

      // Local input (WASD / Arrow keys)
      let ix = 0;
      let iy = 0;
      if (!endedRef.current) {
        if (keysRef.current.has('KeyA') || keysRef.current.has('ArrowLeft')) ix -= 1;
        if (keysRef.current.has('KeyD') || keysRef.current.has('ArrowRight')) ix += 1;
        if (keysRef.current.has('KeyW') || keysRef.current.has('ArrowUp')) iy -= 1;
        if (keysRef.current.has('KeyS') || keysRef.current.has('ArrowDown')) iy += 1;
      }

      stepFighter(me, ix, iy, simDt, now);

      // Broadcast velocity on input change, 180ms moving/knockback heartbeat, or knockback settle
      const prevV = lastVelVecRef.current;
      const vectorChanged =
        Math.abs(ix - prevV.vx) > 1e-4 || Math.abs(iy - prevV.vy) > 1e-4;
      const kbActive = Math.hypot(me.knockbackVx, me.knockbackVy) > 1;
      const kbStarted = kbActive && !wasKbActiveRef.current;
      const kbSettled = !kbActive && wasKbActiveRef.current;
      const heartbeatDue = now - lastVelSendRef.current >= VEL_HEARTBEAT_MS;
      const movingHeartbeat = (ix !== 0 || iy !== 0) && heartbeatDue;
      const kbHeartbeat = kbActive && heartbeatDue;

      if (!inHitstop && (vectorChanged || kbStarted || kbSettled || movingHeartbeat || kbHeartbeat)) {
        lastVelVecRef.current = { vx: ix, vy: iy };
        wasKbActiveRef.current = kbActive;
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
      }

      // Timestamped dead-reckoning for remote opponent
      stepRemoteOpponent(opp, oppNet, simDt, now);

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

      // Host spawns health packs periodically
      if (
        isHost &&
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
        callbacksRef.current.onBroadcastHealthPackSpawn({
          duelId,
          id,
          x: spot.x,
          y: spot.y,
          healAmount: HP_PACK_HEAL,
          sentAt: Date.now(),
        });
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
            callbacksRef.current.onBroadcastHealthPackPickup({
              duelId,
              id: pack.id,
              playerId: me.userId,
              healAmount: pack.healAmount,
              sentAt: Date.now(),
            });
            break;
          }
        }
      }

      // Expire slashes & impact rings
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

      // Step projectiles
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

        // Trailing pastel mini-bubbles for Bubble Wand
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
          } else if (hitWall) {
            spawnSparks(proj.x, proj.y, proj.color, 5);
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
            spawnImpactBurst(
              proj.x,
              proj.y - 6,
              proj.color,
              proj.glow,
              hitAng,
              8,
              proj.weaponId
            );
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

      const myWeapon = getWeaponForSkin(me.avatar.skin);
      const myCdPct = Math.min(1, (now - lastAttackAtRef.current) / myWeapon.cooldownMs);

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

      // Depth-sorted fighters
      const fighters = [
        { f: me, isMe: true },
        { f: opp, isMe: false },
      ].sort((a, b) => a.f.y - b.f.y);
      for (const entry of fighters) {
        drawFighter(entry.f, entry.isMe, now, myCdPct);
      }

      // Slashes & shockwaves (including Hulk Smash & Patrick Star Smash)
      for (const slash of slashesRef.current) {
        drawSlashEffect(ctx, slash, now);
      }

      // Projectiles (including SpongeBob Bubble Wand)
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
        const nextMyWeapon = myWeapon.label;
        const nextOppWeapon = getWeaponForSkin(opp.avatar.skin).label;
        setHud((prev) => {
          if (
            prev.myHp === nextMyHp &&
            prev.oppHp === nextOppHp &&
            prev.myRegen === me.isRegenerating &&
            prev.oppRegen === opp.isRegenerating &&
            prev.myWeapon === nextMyWeapon &&
            prev.oppWeapon === nextOppWeapon &&
            prev.cdPct === nextCd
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
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#060911]/98 p-4 select-none">
      {/* Top Versus Bar */}
      <div className="mb-3 flex w-full max-w-[880px] items-center justify-between gap-4 rounded-xl border border-slate-700/80 bg-[#0d1422]/95 px-4 py-2.5 shadow-xl">
        {/* Local Player */}
        <div className="flex-1">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="text-sky-300 truncate">
              {localPlayer.displayName} (You)
              {hud.myRegen && <span className="ml-2 text-[10px] text-emerald-400">+REGEN</span>}
            </span>
            <span className="font-mono text-slate-200">{hud.myHp} / 100</span>
          </div>
          <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full bg-slate-800 border border-slate-700">
            <div
              className={`h-full transition-all duration-100 ${
                hud.myHp > 60 ? 'bg-emerald-500' : hud.myHp > 30 ? 'bg-amber-400' : 'bg-red-500'
              }`}
              style={{ width: `${Math.max(0, Math.min(100, hud.myHp))}%` }}
            />
          </div>
        </div>

        <div className="flex flex-col items-center px-2">
          <span className="font-pixel text-xs text-amber-300 tracking-widest">VS</span>
          <button
            type="button"
            onClick={() => {
              if (duelResult) onExit();
              else finishDuel(opponent.userId, 'forfeit', true);
            }}
            className="mt-1 rounded border border-red-500/40 bg-red-500/15 hover:bg-red-500/30 px-2 py-0.5 text-[10px] font-pixel text-red-300 cursor-pointer"
          >
            {duelResult ? 'EXIT' : 'FORFEIT'}
          </button>
        </div>

        {/* Opponent */}
        <div className="flex-1">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="font-mono text-slate-200">{hud.oppHp} / 100</span>
            <span className="text-rose-300 truncate">
              {hud.oppRegen && <span className="mr-2 text-[10px] text-emerald-400">+REGEN</span>}
              {opponent.displayName}
            </span>
          </div>
          <div className="mt-1 h-2.5 w-full overflow-hidden rounded-full bg-slate-800 border border-slate-700">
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
      <div className="relative w-full max-w-[880px] overflow-hidden rounded-xl border-2 border-sky-500/40 shadow-[0_0_50px_rgba(14,165,233,0.18)]">
        <canvas
          ref={canvasRef}
          width={ARENA_W}
          height={ARENA_H}
          onPointerMove={handleCanvasPointerMove}
          onPointerDown={handleCanvasPointerDown}
          onContextMenu={(e) => e.preventDefault()}
          className="block w-full h-auto cursor-crosshair"
        />

        {duelResult && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#060911]/82 backdrop-blur-sm">
            <div className="w-full max-w-sm rounded-xl border border-slate-600/80 bg-[#0f1625]/95 p-6 text-center shadow-2xl">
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
              <button
                type="button"
                onClick={onExit}
                className="mt-5 w-full rounded-lg bg-emerald-500 hover:bg-emerald-400 px-4 py-2.5 font-pixel text-xs text-slate-950 cursor-pointer"
              >
                RETURN TO OFFICE [SPACE]
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Controls & Weapon Bar */}
      <div className="mt-3 flex w-full max-w-[880px] items-center justify-between rounded-xl border border-slate-700/70 bg-[#0d1422]/90 px-4 py-2 text-xs">
        <div className="flex items-center gap-3">
          <span className="text-slate-400">Weapon:</span>
          <span className="font-semibold text-amber-300">{hud.myWeapon}</span>
          <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full ${hud.cdPct >= 1 ? 'bg-sky-400' : 'bg-amber-400'}`}
              style={{ width: `${Math.round(hud.cdPct * 100)}%` }}
            />
          </div>
        </div>
        <div className="text-[11px] text-slate-400 font-mono">
          WASD Move • Left-Click Fire • Grab +30 HP Packs • ESC Forfeit
        </div>
      </div>
    </div>
  );
};
