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
} from '../engine/combat';
import type { SimPlayer } from '../engine/simulation';
import type { AvatarConfig, Direction } from '../types/avatar';
import type {
  AttackPayload,
  DamagePayload,
  DuelEndPayload,
  HealthPackPickupPayload,
  HealthPackSpawnPayload,
  VelocityPayload,
} from '../types/realtime';

const ARENA_W = 880;
const ARENA_H = 540;
const ARENA_PAD = 28;
const PLAYER_RADIUS = 13;
const MOVE_SPEED = 195;
const HP_PACK_INTERVAL_MS = 9000;
const HP_PACK_MAX = 3;
const HP_PACK_HEAL = 30;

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
  label?: string;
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
  const startNow = performance.now();

  const meRef = useRef<SimPlayer>(
    makeArenaFighter(
      localPlayer,
      isHost ? 120 : ARENA_W - 120,
      ARENA_H / 2,
      isHost ? 'right' : 'left',
      startNow
    )
  );
  const oppRef = useRef<SimPlayer>(
    makeArenaFighter(
      opponent,
      isHost ? ARENA_W - 120 : 120,
      ARENA_H / 2,
      isHost ? 'left' : 'right',
      startNow
    )
  );

  const keysRef = useRef<Set<string>>(new Set());
  const slashesRef = useRef<ActiveSlashEffect[]>([]);
  const projectilesRef = useRef<ActiveProjectile[]>([]);
  const floatingTextsRef = useRef<FloatingCombatText[]>([]);
  const particlesRef = useRef<ArenaParticle[]>([]);
  const healthPacksRef = useRef<HealthPack[]>([]);
  const lastAttackAtRef = useRef<number>(0);
  const shakeRef = useRef<number>(0);
  const velSeqRef = useRef<number>(Date.now() * 10);
  const lastVelSendRef = useRef<number>(0);
  const lastVelVecRef = useRef<{ vx: number; vy: number }>({ vx: 0, vy: 0 });
  const lastPackSpawnRef = useRef<number>(startNow - 3000);
  const endedRef = useRef<boolean>(false);

  const [duelResult, setDuelResult] = useState<{
    won: boolean;
    reason: 'ko' | 'forfeit' | 'disconnect';
  } | null>(null);

  const [hud, setHud] = useState(() => ({
    myHp: MAX_HP,
    oppHp: MAX_HP,
    myRegen: false,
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

  const finishDuel = (winnerId: string | null, reason: 'ko' | 'forfeit' | 'disconnect', broadcast: boolean) => {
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
    weapon: ReturnType<typeof getWeaponForSkin>,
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
    weapon: ReturnType<typeof getWeaponForSkin>,
    angle: number,
    attackId: string
  ) => {
    const me = meRef.current;
    const opp = oppRef.current;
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
    opp.hitFlashUntil = now + 180;
    opp.knockbackVx += knockbackX;
    opp.knockbackVy += knockbackY;
    if (weapon.slowsTarget) opp.slowedUntil = now + 2200;

    pushText(
      opp.x,
      opp.y,
      isCrit ? `CRIT -${amount}!` : `-${amount}`,
      isCrit ? '#fde047' : '#f87171',
      isCrit
    );
    spawnSparks(opp.x, opp.y, weapon.color, killed ? 18 : 8);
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
    if (me.isDead) return;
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
      const hits = computeMeleeHits(me, [oppRef.current], angle, weapon, now);
      if (hits.length > 0) {
        applyLocalHitOnOpponent(weapon, angle, attackId);
      }
    }
  };

  useImperativeHandle(handleRef, () => ({
    applyRemoteVelocity: (payload) => {
      const opp = oppRef.current;
      if (payload.userId !== opp.userId) return;
      if (payload.seq < opp.lastSeq && opp.lastSeq - payload.seq <= 50) return;
      opp.lastSeq = payload.seq;
      opp.lastVelAt = performance.now();
      opp.vx = payload.vx;
      opp.vy = payload.vy;
      opp.dir = payload.dir;
      opp.targetX = payload.x;
      opp.targetY = payload.y;
    },
    applyRemoteAttack: (payload) => {
      if (payload.duelId !== duelId) return;
      const opp = oppRef.current;
      if (payload.attackerId !== opp.userId) return;
      const weapon = WEAPON_SPECS[payload.weaponId] ?? WEAPON_SPECS.fists;
      opp.x = payload.originX;
      opp.y = payload.originY;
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
      const now = performance.now();
      const weapon = WEAPON_SPECS[payload.weaponId] ?? WEAPON_SPECS.fists;

      if (payload.targetId === me.userId) {
        if (me.isDead || now < me.spawnProtectedUntil) return;
        me.hp = Math.max(0, me.hp - payload.amount);
        me.lastDamagedAt = now;
        me.isRegenerating = false;
        me.hitFlashUntil = now + 180;
        me.knockbackVx += payload.knockbackX;
        me.knockbackVy += payload.knockbackY;
        if (weapon.slowsTarget) me.slowedUntil = now + 2200;
        shakeRef.current = Math.max(shakeRef.current, 6);

        pushText(
          me.x,
          me.y,
          payload.isCrit ? `CRIT -${payload.amount}!` : `-${payload.amount}`,
          payload.isCrit ? '#fde047' : '#ef4444',
          payload.isCrit
        );
        spawnSparks(me.x, me.y, '#ef4444', payload.killed ? 18 : 8);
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
      const idx = healthPacksRef.current.findIndex((p) => p.id === payload.id);
      if (idx === -1) return;
      const pack = healthPacksRef.current[idx];
      healthPacksRef.current.splice(idx, 1);
      if (payload.playerId === oppRef.current.userId) {
        const opp = oppRef.current;
        opp.hp = Math.min(opp.maxHp, opp.hp + pack.healAmount);
        pushText(opp.x, opp.y, `+${pack.healAmount}`, '#4ade80', false);
        spawnSparks(pack.x, pack.y, '#4ade80', 10);
      }
    },
  }));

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
  }, [opponent.userId]);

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
        if (Math.abs(vx) > Math.abs(vy)) f.dir = vx < 0 ? 'left' : 'right';
        else f.dir = vy < 0 ? 'up' : 'down';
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

    const drawFighter = (f: SimPlayer, isMe: boolean, now: number) => {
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

      // Spawn protection ring
      if (now < f.spawnProtectedUntil) {
        const pulse = 0.5 + 0.35 * Math.sin(now * 0.015);
        ctx.strokeStyle = `rgba(56, 189, 248, ${pulse})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(f.x, f.y + 3, 22, 11, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(sprite as CanvasImageSource, dx, dy, dw, dh);

      if (now < f.hitFlashUntil) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = 'rgba(255, 110, 110, 0.55)';
        ctx.fillRect(dx + 6, dy + 6, dw - 12, dh - 10);
        ctx.restore();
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

      // Local input (WASD / Arrow keys)
      let ix = 0;
      let iy = 0;
      if (!endedRef.current) {
        if (keysRef.current.has('KeyA') || keysRef.current.has('ArrowLeft')) ix -= 1;
        if (keysRef.current.has('KeyD') || keysRef.current.has('ArrowRight')) ix += 1;
        if (keysRef.current.has('KeyW') || keysRef.current.has('ArrowUp')) iy -= 1;
        if (keysRef.current.has('KeyS') || keysRef.current.has('ArrowDown')) iy += 1;
      }

      stepFighter(me, ix, iy, dt, now);

      // Broadcast velocity on change or heartbeat
      const prevV = lastVelVecRef.current;
      if (
        Math.abs(ix - prevV.vx) > 1e-4 ||
        Math.abs(iy - prevV.vy) > 1e-4 ||
        ((ix !== 0 || iy !== 0) && now - lastVelSendRef.current > 120)
      ) {
        lastVelVecRef.current = { vx: ix, vy: iy };
        lastVelSendRef.current = now;
        velSeqRef.current += 1;
        callbacksRef.current.onBroadcastVel({
          userId: me.userId,
          x: me.x,
          y: me.y,
          vx: me.vx,
          vy: me.vy,
          dir: me.dir,
          sittingChairId: null,
          seq: velSeqRef.current,
        });
      }

      // Step remote opponent smoothly
      if (opp.lastVelAt > 0 && now - opp.lastVelAt > 800) {
        opp.vx = 0;
        opp.vy = 0;
      }
      stepFighter(opp, opp.vx, opp.vy, dt, now);
      if (opp.targetX !== null && opp.targetY !== null) {
        const dx = opp.targetX - opp.x;
        const dy = opp.targetY - opp.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 90) {
          opp.x = opp.targetX;
          opp.y = opp.targetY;
          opp.targetX = null;
          opp.targetY = null;
        } else if (dist > 1) {
          const alpha = 1 - Math.exp(-12 * dt);
          opp.x += dx * alpha;
          opp.y += dy * alpha;
        }
      }

      // Out-of-combat regen
      if (!endedRef.current && !me.isDead && me.hp < me.maxHp && now - me.lastDamagedAt >= REGEN_DELAY_MS) {
        me.isRegenerating = true;
        me.hp = Math.min(me.maxHp, me.hp + REGEN_RATE_PER_SEC * dt);
      } else {
        me.isRegenerating = false;
      }

      // Host spawns health packs periodically
      if (
        isHost &&
        !endedRef.current &&
        healthPacksRef.current.length < HP_PACK_MAX &&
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
              sentAt: Date.now(),
            });
            break;
          }
        }
      }

      // Step slashes
      for (let i = slashesRef.current.length - 1; i >= 0; i--) {
        if (now - slashesRef.current[i].createdAt >= slashesRef.current[i].durationMs) {
          slashesRef.current.splice(i, 1);
        }
      }

      // Step projectiles
      for (let i = projectilesRef.current.length - 1; i >= 0; i--) {
        const proj = projectilesRef.current[i];
        const weapon = WEAPON_SPECS[proj.weaponId] ?? WEAPON_SPECS.fists;
        proj.spin += dt * 18;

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

        const sx = proj.vx * dt;
        const sy = proj.vy * dt;
        proj.x += sx;
        proj.y += sy;
        proj.travelled += Math.hypot(sx, sy);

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
          if (hitWall) spawnSparks(proj.x, proj.y, proj.color, 5);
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
        }
      }

      // Step particles & floating texts
      for (let i = particlesRef.current.length - 1; i >= 0; i--) {
        const pt = particlesRef.current[i];
        pt.life -= dt;
        if (pt.life <= 0) {
          particlesRef.current.splice(i, 1);
          continue;
        }
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
      }
      for (let i = floatingTextsRef.current.length - 1; i >= 0; i--) {
        const ft = floatingTextsRef.current[i];
        ft.life -= dt;
        if (ft.life <= 0) {
          floatingTextsRef.current.splice(i, 1);
          continue;
        }
        ft.y += ft.vy * dt;
      }

      if (shakeRef.current > 0.1) shakeRef.current *= Math.exp(-18 * dt);
      else shakeRef.current = 0;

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

      // Cover pillars
      for (const p of ARENA_PILLARS) {
        ctx.fillStyle = '#0b1220';
        ctx.fillRect(p.x + 4, p.y + 6, p.w, p.h);
        ctx.fillStyle = '#243247';
        ctx.fillRect(p.x, p.y, p.w, p.h);
        ctx.fillStyle = '#334155';
        ctx.fillRect(p.x, p.y, p.w, p.h - 10);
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

      // Depth-sorted fighters
      const fighters = [
        { f: me, isMe: true },
        { f: opp, isMe: false },
      ].sort((a, b) => a.f.y - b.f.y);
      for (const entry of fighters) {
        drawFighter(entry.f, entry.isMe, now);
      }

      // Slashes & shockwaves
      for (const slash of slashesRef.current) {
        const progress = Math.max(0, Math.min(1, (now - slash.createdAt) / slash.durationMs));
        ctx.save();
        ctx.translate(slash.x, slash.y - 6);
        ctx.globalAlpha = 1 - progress * progress;
        if (slash.kind === 'shockwave') {
          const r = slash.range * (0.25 + progress * 0.85);
          ctx.strokeStyle = slash.color;
          ctx.lineWidth = Math.max(2, 6 - progress * 4);
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.stroke();
        } else {
          const halfArc = slash.arcRad / 2;
          ctx.shadowColor = slash.color;
          ctx.shadowBlur = 12;
          ctx.strokeStyle = slash.color;
          ctx.lineWidth = slash.weaponId === 'fists' ? 5 : 8;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(0, 0, slash.range * (0.85 + progress * 0.15), slash.angle - halfArc, slash.angle + halfArc);
          ctx.stroke();
          ctx.shadowBlur = 0;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2.5;
          ctx.beginPath();
          ctx.arc(0, 0, slash.range * (0.85 + progress * 0.15), slash.angle - halfArc + 0.1, slash.angle + halfArc - 0.1);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Projectiles
      for (const proj of projectilesRef.current) {
        ctx.save();
        ctx.translate(proj.x, proj.y - 6);
        if (proj.weaponId === 'blaster') {
          ctx.rotate(Math.atan2(proj.vy, proj.vx));
          ctx.shadowColor = '#ef4444';
          ctx.shadowBlur = 10;
          ctx.fillStyle = '#ef4444';
          ctx.fillRect(-10, -2.5, 20, 5);
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(-6, -1, 12, 2);
        } else if (proj.weaponId === 'cap_shield') {
          ctx.rotate(proj.spin);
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
        } else if (proj.weaponId === 'batarang') {
          ctx.rotate(proj.spin);
          ctx.fillStyle = '#facc15';
          ctx.beginPath();
          ctx.moveTo(-8, -4);
          ctx.lineTo(0, 1);
          ctx.lineTo(8, -4);
          ctx.lineTo(5, 4);
          ctx.lineTo(0, 2);
          ctx.lineTo(-5, 4);
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.fillStyle = '#f8fafc';
          ctx.beginPath();
          ctx.arc(0, 0, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#94a3b8';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
        ctx.restore();
      }

      // Particles
      for (const pt of particlesRef.current) {
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        ctx.fillRect(pt.x - 1.5, pt.y - 1.5, 3, 3);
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
        const w = getWeaponForSkin(me.avatar.skin);
        const cdPct = Math.min(1, (now - lastAttackAtRef.current) / w.cooldownMs);
        setHud({
          myHp: Math.round(me.hp),
          oppHp: Math.round(opp.hp),
          myRegen: me.isRegenerating,
          myWeapon: w.label,
          oppWeapon: getWeaponForSkin(opp.avatar.skin).label,
          cdPct,
        });
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [duelId, isHost]);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 || endedRef.current) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const tx = ((e.clientX - rect.left) / rect.width) * ARENA_W;
    const ty = ((e.clientY - rect.top) / rect.height) * ARENA_H;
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
            <span className="text-rose-300 truncate">{opponent.displayName}</span>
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
                {duelResult.reason === 'forfeit'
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
