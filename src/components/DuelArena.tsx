import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import * as THREE from 'three';
import { soundEngine } from '../audio/soundEngine';
import { useHudStore } from '../store/hudStore';
import { getAvatarSpriteSet, type AvatarPose } from '../engine/avatarSprites';
import {
  angleToDirection,
  computeMeleeHits,
  getWeaponForSkin,
  MAX_HP,
  REGEN_DELAY_MS,
  REGEN_RATE_PER_SEC,
  rollDamage,
  WEAPON_SPECS,
  type FloatingCombatText,
} from '../engine/combat';
import { drawFirstPersonHands } from '../engine/duel1pHands';
import { formatMultiplier } from '../types/krustyKash';
import { KrustyKashIcon } from './KrustyKashIcon';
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
const PX_PER_M = 32;
const PLAYER_RADIUS = 13;
const MOVE_SPEED = 200;
const SPRINT_MULT = 1.22;
const CROUCH_MULT = 0.58;
const JUMP_VELOCITY = 6.8;
const GRAVITY = 20;
const STAND_EYE_HEIGHT = 1.42;
const CROUCH_EYE_HEIGHT = 0.86;
const ROOM_HEIGHT = 4.2;
const PILLAR_HEIGHT = 3.0;
const WARMUP_MS = 1200;
const FIGHT_FLASH_MS = 550;
const HP_PACK_INTERVAL_MS = 9000;
const HP_PACK_MAX = 3;
const HP_PACK_HEAL = 30;
const VEL_MOVE_INTERVAL_MS = 50;
const VEL_IDLE_INTERVAL_MS = 250;
const KO_FALLBACK_MS = 700;
const MAX_PROCESSED_ATTACKS = 200;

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

const toWorldX = (ax: number) => (ax - ARENA_W / 2) / PX_PER_M;
const toWorldZ = (ay: number) => (ay - ARENA_H / 2) / PX_PER_M;
const toArenaX = (wx: number) => wx * PX_PER_M + ARENA_W / 2;
const toArenaY = (wz: number) => wz * PX_PER_M + ARENA_H / 2;

const WORLD_MIN_X = toWorldX(ARENA_PAD);
const WORLD_MAX_X = toWorldX(ARENA_W - ARENA_PAD);
const WORLD_MIN_Z = toWorldZ(ARENA_PAD);
const WORLD_MAX_Z = toWorldZ(ARENA_H - ARENA_PAD);

interface HealthPack3D {
  id: string;
  x: number;
  y: number;
  healAmount: number;
  spawnedAt: number;
  mesh: THREE.Group;
}

interface SlashEffect3D {
  mesh: THREE.Mesh;
  kind: 'arc' | 'shockwave';
  rangeM: number;
  createdAt: number;
  durationMs: number;
}

interface Projectile3D {
  id: string;
  attackId: string;
  ownerId: string;
  ownerName: string;
  weaponId: keyof typeof WEAPON_SPECS;
  x: number;
  y: number;
  zHeight: number;
  vx: number;
  vy: number;
  vzHeight: number;
  speed: number;
  maxRange: number;
  travelled: number;
  returning: boolean;
  spin: number;
  color: string;
  hitIds: Set<string>;
  isLocalOwned: boolean;
  mesh: THREE.Object3D;
}

interface Spark3D {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

interface Floating3DText extends FloatingCombatText {
  wx: number;
  wy: number;
  wz: number;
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
  duelRewardAmount?: number;
  duelMultiplier?: number;
  onDuelWon?: (duelId: string, reason: 'ko' | 'forfeit' | 'disconnect') => void;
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
    z: 0,
    floor: 1,
    vx: 0,
    vy: 0,
    dir,
    sittingChairId: null,
    activeEmote: null,
    emoteExpiresAt: null,
    walkAnimTime: 0,
    isMoving: false,
    path: [],
    targetX: x,
    targetY: y,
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
    spawnProtectedUntil: 0,
    attackAnimUntil: 0,
    attackAngle: 0,
    slowedUntil: 0,
    knockbackVx: 0,
    knockbackVy: 0,
  };
}

function clampToArena(x: number, y: number, r: number): { x: number; y: number } {
  return {
    x: Math.max(ARENA_PAD + r, Math.min(ARENA_W - ARENA_PAD - r, x)),
    y: Math.max(ARENA_PAD + r, Math.min(ARENA_H - ARENA_PAD - r, y)),
  };
}

function resolveArenaPosition(x: number, y: number, r: number): { x: number; y: number } {
  const out = clampToArena(x, y, r);
  for (const p of ARENA_PILLARS) {
    const cx = Math.max(p.x, Math.min(out.x, p.x + p.w));
    const cy = Math.max(p.y, Math.min(out.y, p.y + p.h));
    const dx = out.x - cx;
    const dy = out.y - cy;
    const dist = Math.hypot(dx, dy);

    if (dist === 0) {
      const penLeft = out.x - p.x;
      const penRight = p.x + p.w - out.x;
      const penTop = out.y - p.y;
      const penBottom = p.y + p.h - out.y;
      const minPen = Math.min(penLeft, penRight, penTop, penBottom);
      if (minPen === penLeft) out.x = p.x - r;
      else if (minPen === penRight) out.x = p.x + p.w + r;
      else if (minPen === penTop) out.y = p.y - r;
      else out.y = p.y + p.h + r;
    } else if (dist < r) {
      const push = r - dist;
      out.x += (dx / dist) * push;
      out.y += (dy / dist) * push;
    }
  }
  return clampToArena(out.x, out.y, r);
}

function pointHitsPillar(x: number, y: number, r: number): boolean {
  for (const p of ARENA_PILLARS) {
    const cx = Math.max(p.x, Math.min(x, p.x + p.w));
    const cy = Math.max(p.y, Math.min(y, p.y + p.h));
    if (Math.hypot(x - cx, y - cy) < r) return true;
  }
  return false;
}

function pickSafePackSpot(): { x: number; y: number } {
  for (let i = 0; i < 24; i++) {
    const x = ARENA_PAD + 70 + Math.random() * (ARENA_W - (ARENA_PAD + 70) * 2);
    const y = ARENA_PAD + 50 + Math.random() * (ARENA_H - (ARENA_PAD + 50) * 2);
    if (!pointHitsPillar(x, y, 28)) return { x, y };
  }
  return { x: ARENA_W / 2, y: ARENA_H / 2 };
}

function createOfficeFloorTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 640;
  const ctx = c.getContext('2d')!;

  const cols = 22;
  const rows = 14;
  const tw = c.width / cols;
  const th = c.height / rows;
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      ctx.fillStyle = (r + col) % 2 === 0 ? '#2b3648' : '#242e3e';
      ctx.fillRect(col * tw, r * th, tw, th);
    }
  }

  // Subtle tile grout lines
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.lineWidth = 2;
  for (let col = 0; col <= cols; col++) {
    ctx.beginPath();
    ctx.moveTo(col * tw, 0);
    ctx.lineTo(col * tw, c.height);
    ctx.stroke();
  }
  for (let r = 0; r <= rows; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * th);
    ctx.lineTo(c.width, r * th);
    ctx.stroke();
  }

  // Subtle center line & circle
  ctx.strokeStyle = 'rgba(203, 213, 225, 0.25)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(c.width / 2, 0);
  ctx.lineTo(c.width / 2, c.height);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(c.width / 2, c.height / 2, 86, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function buildAvatarTextureMap(
  avatar: AvatarConfig
): Record<string, THREE.CanvasTexture> {
  const spriteSet = getAvatarSpriteSet(avatar, { hideLightsaber: true });
  const dirs: Direction[] = ['down', 'up', 'left', 'right'];
  const poses: AvatarPose[] = ['idle', 'walk1', 'walk2'];
  const out: Record<string, THREE.CanvasTexture> = {};

  for (const d of dirs) {
    for (const p of poses) {
      const key = `${d}_${p}` as const;
      const src = spriteSet.frames[key];
      // Copy to HTMLCanvasElement for universal WebGL CanvasTexture support (Safari/Chrome/FF)
      const c = document.createElement('canvas');
      c.width = 24;
      c.height = 32;
      const ctx = c.getContext('2d')!;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(src as CanvasImageSource, 0, 0);
      const tex = new THREE.CanvasTexture(c);
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.generateMipmaps = false;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      out[key] = tex;
    }
  }
  return out;
}

function createHealthPackMesh(): THREE.Group {
  const g = new THREE.Group();

  const body = new THREE.Mesh(
    new THREE.BoxGeometry(0.56, 0.42, 0.4),
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.5,
      metalness: 0.05,
    })
  );
  body.position.y = 0.5;
  body.castShadow = true;
  g.add(body);

  const crossMat = new THREE.MeshStandardMaterial({
    color: 0x22c55e,
    roughness: 0.4,
  });
  const vBar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.25, 0.43), crossMat);
  vBar.position.y = 0.5;
  const hBar = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.11, 0.43), crossMat);
  hBar.position.y = 0.5;
  g.add(vBar, hBar);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.46, 0.58, 24),
    new THREE.MeshBasicMaterial({
      color: 0x4ade80,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.03;
  g.add(ring);

  return g;
}

function createProjectileMesh(weaponId: keyof typeof WEAPON_SPECS): THREE.Object3D {
  const g = new THREE.Group();
  if (weaponId === 'blaster') {
    const bolt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 0.9, 8),
      new THREE.MeshBasicMaterial({ color: 0xef4444 })
    );
    bolt.rotation.x = Math.PI / 2;
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.024, 0.72, 8),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    core.rotation.x = Math.PI / 2;
    g.add(bolt, core);
    return g;
  }
  if (weaponId === 'cap_shield') {
    const layers: Array<[number, number, number]> = [
      [0.34, 0.05, 0xdc2626],
      [0.25, 0.058, 0xf8fafc],
      [0.17, 0.065, 0xdc2626],
      [0.09, 0.072, 0x2563eb],
    ];
    for (const [r, h, col] of layers) {
      g.add(
        new THREE.Mesh(
          new THREE.CylinderGeometry(r, r, h, 20),
          new THREE.MeshStandardMaterial({ color: col, metalness: 0.45, roughness: 0.3 })
        )
      );
    }
    return g;
  }
  if (weaponId === 'batarang') {
    const mat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      metalness: 0.7,
      roughness: 0.25,
    });
    const wing = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.05, 0.14), mat);
    const tipL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 0.2), mat);
    tipL.position.set(-0.18, 0, -0.09);
    const tipR = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 0.2), mat);
    tipR.position.set(0.18, 0, -0.09);
    g.add(wing, tipL, tipR);
    return g;
  }
  if (weaponId === 'doom_bolt') {
    const outer = new THREE.Mesh(
      new THREE.SphereGeometry(0.15, 12, 10),
      new THREE.MeshBasicMaterial({ color: 0x22c55e })
    );
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.08, 10, 8),
      new THREE.MeshBasicMaterial({ color: 0xecfdf5 })
    );
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(0.24, 0.026, 8, 18),
      new THREE.MeshBasicMaterial({ color: 0x4ade80 })
    );
    ring.rotation.x = Math.PI * 0.35;
    ring.rotation.y = Math.PI * 0.2;
    g.add(outer, core, ring);
    return g;
  }
  // Web orb
  g.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0xf8fafc })
    )
  );
  return g;
}

function disposeObject3D(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.geometry.dispose();
      if (Array.isArray(child.material)) {
        for (const m of child.material) m.dispose();
      } else {
        child.material.dispose();
      }
    }
  });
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
  duelRewardAmount = 1,
  duelMultiplier = 1,
  onDuelWon,
  onExit,
  handleRef,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const handsCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const radarCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const crosshairRef = useRef<HTMLDivElement | null>(null);
  const crosshairDotRef = useRef<HTMLSpanElement | null>(null);
  const hitmarkerRef = useRef<HTMLDivElement | null>(null);
  const headshotBadgeRef = useRef<HTMLDivElement | null>(null);
  const oppPlateRef = useRef<HTMLDivElement | null>(null);
  const oppHpBarRef = useRef<HTMLDivElement | null>(null);
  const offscreenArrowRef = useRef<HTMLDivElement | null>(null);
  const floatLayerRef = useRef<HTMLDivElement | null>(null);
  const bannerRef = useRef<HTMLDivElement | null>(null);

  const startNowRef = useRef<number>(performance.now());
  const fightStartsAtRef = useRef<number>(startNowRef.current + WARMUP_MS);
  const lastRegenTickRef = useRef<number>(startNowRef.current);

  const meRef = useRef<SimPlayer>(
    makeArenaFighter(
      localPlayer,
      isHost ? 120 : ARENA_W - 120,
      ARENA_H / 2,
      isHost ? 'right' : 'left',
      startNowRef.current
    )
  );
  const oppRef = useRef<SimPlayer>(
    makeArenaFighter(
      opponent,
      isHost ? ARENA_W - 120 : 120,
      ARENA_H / 2,
      isHost ? 'left' : 'right',
      startNowRef.current
    )
  );

  // 1st-Person Camera, Jump & Crouch state
  const yawRef = useRef<number>(isHost ? 0 : Math.PI);
  const oppYawRef = useRef<number>(isHost ? Math.PI : 0);
  const oppTargetYawRef = useRef<number>(isHost ? Math.PI : 0);
  const pitchRef = useRef<number>(0);
  const recoilPitchRef = useRef<number>(0);
  const myJumpYRef = useRef<number>(0);
  const myJumpVyRef = useRef<number>(0);
  const oppJumpYRef = useRef<number>(0);
  const oppTargetJumpYRef = useRef<number>(0);
  const crouchToggleRef = useRef<boolean>(false);
  const oppCrouchingRef = useRef<boolean>(false);
  const oppCurHeightMulRef = useRef<number>(1.0);
  const attackComboRef = useRef<number>(0);
  const oppAttackComboRef = useRef<number>(0);
  const meAttackDurationRef = useRef<number>(300);
  const oppAttackDurationRef = useRef<number>(340);
  const lookLagXRef = useRef<number>(0);
  const lookLagYRef = useRef<number>(0);

  const getAttackAnimDurationMs = (kind: ReturnType<typeof getWeaponForSkin>['kind']) => {
    if (kind === 'melee' || kind === 'melee_aoe') return 360;
    if (kind === 'projectile' || kind === 'boomerang') return 260;
    return 300;
  };

  const oppSpriteScale =
    opponent.avatar.skin === 'yoda' ? 0.78 : opponent.avatar.skin === 'hulk' ? 1.15 : 1.0;
  const oppBaseW = 1.38 * oppSpriteScale;
  const oppBaseH = 1.84 * oppSpriteScale;

  const getOpponentHitboxes = () => {
    const opp = oppRef.current;
    const totalH = oppBaseH * oppCurHeightMulRef.current;
    const ox = toWorldX(opp.x);
    const oz = toWorldZ(opp.y);
    return {
      totalH,
      headCenter: new THREE.Vector3(ox, oppJumpYRef.current + totalH * 0.72, oz),
      headRadius: 0.4 * oppSpriteScale,
      bodyCenter: new THREE.Vector3(ox, oppJumpYRef.current + totalH * 0.34, oz),
      bodyRadius: 0.5 * oppSpriteScale,
    };
  };

  const keysRef = useRef<Set<string>>(new Set());
  const pointerHeldRef = useRef<boolean>(false);
  const adsHeldRef = useRef<boolean>(false);
  const quickChatOpen = useHudStore((s) => s.quickChatOpen);
  useEffect(() => {
    if (quickChatOpen) {
      keysRef.current.clear();
      pointerHeldRef.current = false;
      adsHeldRef.current = false;
      dragLookRef.current.active = false;
    }
  }, [quickChatOpen]);
  const dragLookRef = useRef<{ active: boolean; lastX: number; lastY: number }>({
    active: false,
    lastX: 0,
    lastY: 0,
  });
  const pointerLockedRef = useRef<boolean>(false);
  const [pointerLocked, setPointerLocked] = useState(false);

  const hitmarkerUntilRef = useRef<number>(0);
  const hitmarkerCritRef = useRef<boolean>(false);
  const hitmarkerHeadshotRef = useRef<boolean>(false);

  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const slashesRef = useRef<SlashEffect3D[]>([]);
  const projectilesRef = useRef<Projectile3D[]>([]);
  const sparksRef = useRef<Spark3D[]>([]);
  const healthPacksRef = useRef<HealthPack3D[]>([]);
  const floatingTextsRef = useRef<Floating3DText[]>([]);
  const processedAttackIdsRef = useRef<Set<string>>(new Set());
  const processedAttackQueueRef = useRef<string[]>([]);

  const lastAttackAtRef = useRef<number>(0);
  const shakeRef = useRef<number>(0);
  const velSeqRef = useRef<number>(0);
  const lastVelSendRef = useRef<number>(0);
  const lastVelSigRef = useRef<string>('');
  const lastPackSpawnRef = useRef<number>(startNowRef.current - 3000);
  const endedRef = useRef<boolean>(false);
  const koFallbackTimerRef = useRef<number | null>(null);

  const [duelResult, setDuelResult] = useState<{
    won: boolean;
    reason: 'ko' | 'forfeit' | 'disconnect';
  } | null>(null);

  const [hud, setHud] = useState(() => ({
    myHp: MAX_HP,
    oppHp: MAX_HP,
    myRegen: false,
    myWeapon: getWeaponForSkin(localPlayer.avatar.skin).label,
    cdPct: 1,
    isAds: false,
    isSprinting: false,
    isCrouching: false,
    isAirborne: false,
  }));

  const callbacksRef = useRef({
    onBroadcastVel,
    onBroadcastAttack,
    onBroadcastDamage,
    onBroadcastDuelEnd,
    onBroadcastHealthPackSpawn,
    onBroadcastHealthPackPickup,
    onDuelWon,
    onExit,
  });
  callbacksRef.current = {
    onBroadcastVel,
    onBroadcastAttack,
    onBroadcastDamage,
    onBroadcastDuelEnd,
    onBroadcastHealthPackSpawn,
    onBroadcastHealthPackPickup,
    onDuelWon,
    onExit,
  };

  const getLocalCrouching = () =>
    crouchToggleRef.current ||
    keysRef.current.has('ControlLeft') ||
    keysRef.current.has('ControlRight');

  const cancelKoFallback = () => {
    if (koFallbackTimerRef.current !== null) {
      window.clearTimeout(koFallbackTimerRef.current);
      koFallbackTimerRef.current = null;
    }
  };

  const emitLocalVel = (now: number) => {
    const me = meRef.current;
    velSeqRef.current += 1;
    lastVelSendRef.current = now;
    callbacksRef.current.onBroadcastVel({
      userId: me.userId,
      x: me.x,
      y: me.y,
      vx: me.vx,
      vy: me.vy,
      dir: me.dir,
      sittingChairId: null,
      seq: velSeqRef.current,
      duelId,
      hp: Math.round(me.hp * 10) / 10,
      yaw: Math.round(yawRef.current * 1000) / 1000,
      jumpY: Math.round(myJumpYRef.current * 100) / 100,
      crouching: getLocalCrouching(),
    });
  };

  const catchUpLocalRegen = (now: number) => {
    const me = meRef.current;
    const prevTick = lastRegenTickRef.current;
    lastRegenTickRef.current = now;
    if (endedRef.current || me.isDead || me.hp >= me.maxHp) {
      me.isRegenerating = false;
      return;
    }
    const regenStart = me.lastDamagedAt + REGEN_DELAY_MS;
    if (now <= regenStart) {
      me.isRegenerating = false;
      return;
    }
    const effectiveDt = Math.max(0, (now - Math.max(prevTick, regenStart)) / 1000);
    if (effectiveDt > 0) {
      me.isRegenerating = true;
      me.hp = Math.min(me.maxHp, me.hp + REGEN_RATE_PER_SEC * effectiveDt);
    }
  };

  const spawnSparks3D = (ax: number, ay: number, jumpY: number, colorHex: string, count = 8) => {
    const scene = sceneRef.current;
    if (!scene) return;
    const wx = toWorldX(ax);
    const wz = toWorldZ(ay);
    const wy = 1.0 + jumpY;
    for (let i = 0; i < count; i++) {
      const geo = new THREE.BoxGeometry(0.1, 0.1, 0.1);
      const mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 1 });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(wx, wy, wz);
      scene.add(mesh);
      const ang = Math.random() * Math.PI * 2;
      const spd = 2.0 + Math.random() * 4.0;
      sparksRef.current.push({
        mesh,
        vx: Math.cos(ang) * spd,
        vy: 1.4 + Math.random() * 3.4,
        vz: Math.sin(ang) * spd,
        life: 0.3 + Math.random() * 0.25,
        maxLife: 0.55,
      });
    }
  };

  const pushText3D = (
    ax: number,
    ay: number,
    jumpY: number,
    text: string,
    color: string,
    isCrit = false
  ) => {
    floatingTextsRef.current.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      x: ax,
      y: ay,
      wx: toWorldX(ax) + (Math.random() - 0.5) * 0.4,
      wy: 1.85 + jumpY,
      wz: toWorldZ(ay) + (Math.random() - 0.5) * 0.4,
      vy: isCrit ? 1.8 : 1.35,
      text,
      color,
      isCrit,
      life: 0.9,
      maxLife: 0.9,
    });
  };

  const finishDuel = (
    winnerId: string | null,
    reason: 'ko' | 'forfeit' | 'disconnect',
    broadcast: boolean
  ) => {
    if (endedRef.current) return;
    endedRef.current = true;
    cancelKoFallback();
    pointerHeldRef.current = false;
    adsHeldRef.current = false;
    if (document.pointerLockElement) {
      document.exitPointerLock();
    }
    const won = winnerId === localPlayer.userId;
    setDuelResult({ won, reason });
    if (won) {
      callbacksRef.current.onDuelWon?.(duelId, reason);
    }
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

  const markAttackProcessed = (key: string): boolean => {
    const set = processedAttackIdsRef.current;
    if (set.has(key)) return false;
    set.add(key);
    const q = processedAttackQueueRef.current;
    q.push(key);
    if (q.length > MAX_PROCESSED_ATTACKS) {
      const oldest = q.shift();
      if (oldest) set.delete(oldest);
    }
    return true;
  };

  const spawnWeaponEffect3D = (
    attackId: string,
    ownerId: string,
    ownerName: string,
    weapon: ReturnType<typeof getWeaponForSkin>,
    ox: number,
    oy: number,
    ownerJumpY: number,
    ownerCrouching: boolean,
    angle: number,
    pitchRad: number,
    isLocalOwned: boolean
  ) => {
    const scene = sceneRef.current;
    if (!scene) return;
    const now = performance.now();
    const wx = toWorldX(ox);
    const wz = toWorldZ(oy);
    const zHeight = (ownerCrouching ? 0.72 : 1.05) + ownerJumpY;

    if (weapon.kind === 'melee' || weapon.kind === 'melee_aoe') {
      const rangeM = weapon.range / PX_PER_M;
      if (weapon.kind === 'melee_aoe') {
        const geo = new THREE.RingGeometry(0.42, 0.85, 28);
        const mat = new THREE.MeshBasicMaterial({
          color: weapon.color,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.rotation.x = -Math.PI / 2;
        mesh.position.set(wx, 0.12, wz);
        scene.add(mesh);
        slashesRef.current.push({ mesh, kind: 'shockwave', rangeM, createdAt: now, durationMs: 300 });
      } else if (!isLocalOwned) {
        const arc = weapon.arcRad ?? Math.PI * 0.72;
        const geo = new THREE.RingGeometry(rangeM * 0.35, rangeM * 1.05, 24, 1, -arc / 2, arc);
        const mat = new THREE.MeshBasicMaterial({
          color: weapon.color,
          transparent: true,
          opacity: 0.92,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.rotation.order = 'YXZ';
        mesh.rotation.y = Math.PI / 2 - angle;
        mesh.rotation.x = -Math.PI / 2 + (oppAttackComboRef.current % 2 === 0 ? 0.58 : -0.58);
        mesh.rotation.z = oppAttackComboRef.current % 2 === 0 ? 0.32 : -0.32;
        mesh.position.set(wx, zHeight, wz);
        scene.add(mesh);
        slashesRef.current.push({ mesh, kind: 'arc', rangeM, createdAt: now, durationMs: 290 });
      }
    } else {
      const spd = weapon.speed ?? 380;
      const spdM = spd / PX_PER_M;
      const vzHeight = Math.max(-spdM * 0.75, Math.min(spdM * 0.75, Math.tan(pitchRad) * spdM));
      const mesh = createProjectileMesh(weapon.id);
      const startAx = ox + Math.cos(angle) * 18;
      const startAy = oy + Math.sin(angle) * 18;
      mesh.position.set(toWorldX(startAx), zHeight, toWorldZ(startAy));
      mesh.rotation.y = Math.PI / 2 - angle;
      scene.add(mesh);

      projectilesRef.current.push({
        id: `${attackId}-p`,
        attackId,
        ownerId,
        ownerName,
        weaponId: weapon.id,
        x: startAx,
        y: startAy,
        zHeight,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        vzHeight,
        speed: spd,
        maxRange: weapon.range,
        travelled: 0,
        returning: false,
        spin: 0,
        color: weapon.color,
        hitIds: new Set<string>(),
        isLocalOwned,
        mesh,
      });
    }
  };

  const applyLocalHitOnOpponent = (
    weapon: ReturnType<typeof getWeaponForSkin>,
    angle: number,
    attackId: string,
    isHeadshot = false
  ) => {
    const me = meRef.current;
    const opp = oppRef.current;
    const now = performance.now();
    if (endedRef.current || opp.isDead || now < fightStartsAtRef.current) return;

    const { amount, isCrit } = isHeadshot
      ? {
          amount: Math.max(1, Math.round(weapon.damage * 1.75 * (0.95 + Math.random() * 0.1))),
          isCrit: true,
        }
      : rollDamage(weapon.damage);
    const predictedHp = opp.hp - amount;
    const killed = predictedHp <= 0;
    const knockbackX = Math.cos(angle) * weapon.knockback * (isHeadshot ? 1.2 : 1);
    const knockbackY = Math.sin(angle) * weapon.knockback * (isHeadshot ? 1.2 : 1);

    if (killed) {
      opp.hp = 1;
      cancelKoFallback();
      koFallbackTimerRef.current = window.setTimeout(() => {
        if (!endedRef.current) {
          opp.hp = 0;
          opp.isDead = true;
          finishDuel(me.userId, 'ko', true);
        }
      }, KO_FALLBACK_MS);
    } else {
      opp.hp = predictedHp;
    }

    opp.lastDamagedAt = now;
    opp.isRegenerating = false;
    opp.hitFlashUntil = now + (isHeadshot ? 230 : 180);
    opp.knockbackVx += knockbackX;
    opp.knockbackVy += knockbackY;
    if (weapon.slowsTarget) opp.slowedUntil = now + 2200;

    hitmarkerUntilRef.current = now + (isHeadshot ? 280 : 190);
    hitmarkerCritRef.current = isCrit;
    hitmarkerHeadshotRef.current = isHeadshot;

    const sparkLift = isHeadshot ? oppBaseH * oppCurHeightMulRef.current * 0.72 - 1.0 : 0;
    pushText3D(
      opp.x,
      opp.y,
      oppJumpYRef.current + (isHeadshot ? 0.35 : 0),
      isHeadshot ? `HEADSHOT -${amount}!` : isCrit ? `CRIT -${amount}!` : `-${amount}`,
      isHeadshot || isCrit ? '#fde047' : '#fb7185',
      isCrit || isHeadshot
    );
    spawnSparks3D(
      opp.x,
      opp.y,
      oppJumpYRef.current + sparkLift,
      isHeadshot ? '#fde047' : weapon.color,
      killed ? 20 : isHeadshot ? 14 : 8
    );
    if (isHeadshot) soundEngine.playSfx('headshot');
    soundEngine.playSfx('hitImpact');

    callbacksRef.current.onBroadcastDamage({
      attackId,
      attackerId: me.userId,
      attackerName: me.displayName,
      targetId: opp.userId,
      weaponId: weapon.id,
      amount,
      isCrit,
      isHeadshot,
      newHp: Math.max(0, predictedHp),
      knockbackX,
      knockbackY,
      killed,
      duelId,
      sentAt: Date.now(),
    });
  };

  // True 3D crosshair raycast testing HEAD hitbox first, then BODY hitbox
  const computeCrosshairAimTarget = (): {
    tx: number;
    ty: number;
    aimY: number;
    hitZone: 'head' | 'body' | 'none';
  } => {
    const me = meRef.current;
    const opp = oppRef.current;
    const cam = cameraRef.current;
    const fallbackX = me.x + Math.cos(yawRef.current) * 320;
    const fallbackY = me.y + Math.sin(yawRef.current) * 320;
    const fallbackY3 = 1.05 + myJumpYRef.current;
    if (!cam) return { tx: fallbackX, ty: fallbackY, aimY: fallbackY3, hitZone: 'none' };

    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(0, 0), cam);

    if (!opp.isDead) {
      const { headCenter, headRadius, bodyCenter, bodyRadius } = getOpponentHitboxes();
      const headPt = new THREE.Vector3();
      if (raycaster.ray.intersectSphere(new THREE.Sphere(headCenter, headRadius), headPt)) {
        return { tx: toArenaX(headPt.x), ty: toArenaY(headPt.z), aimY: headPt.y, hitZone: 'head' };
      }
      const bodyPt = new THREE.Vector3();
      if (raycaster.ray.intersectSphere(new THREE.Sphere(bodyCenter, bodyRadius), bodyPt)) {
        return { tx: toArenaX(bodyPt.x), ty: toArenaY(bodyPt.z), aimY: bodyPt.y, hitZone: 'body' };
      }
    }

    const farPt = new THREE.Vector3();
    raycaster.ray.at(14, farPt);
    const clampedAimY = Math.max(0.25, Math.min(ROOM_HEIGHT - 0.25, farPt.y));
    return {
      tx: toArenaX(farPt.x),
      ty: toArenaY(farPt.z),
      aimY: clampedAimY,
      hitZone: 'none',
    };
  };

  const performAttack = () => {
    if (endedRef.current) return;
    const me = meRef.current;
    const now = performance.now();
    if (me.isDead || now < fightStartsAtRef.current) return;
    const weapon = getWeaponForSkin(me.avatar.skin);
    if (now - lastAttackAtRef.current < weapon.cooldownMs) return;

    lastAttackAtRef.current = now;
    attackComboRef.current += 1;
    const animMs = getAttackAnimDurationMs(weapon.kind);
    meAttackDurationRef.current = animMs;
    const localCrouching = getLocalCrouching();
    const { tx, ty, aimY, hitZone } = computeCrosshairAimTarget();
    const angle = Math.atan2(ty - me.y, tx - me.x);
    const startZHeight = (localCrouching ? 0.72 : 1.05) + myJumpYRef.current;
    const horizDistM = Math.max(0.4, Math.hypot(tx - me.x, ty - me.y) / PX_PER_M);
    const launchPitch = Math.max(
      -0.65,
      Math.min(0.65, Math.atan2(aimY - startZHeight, horizDistM))
    );

    me.dir = angleToDirection(angle);
    me.attackAnimUntil = now + animMs;
    me.attackAngle = angle;

    soundEngine.playSfx(weapon.sfx);
    shakeRef.current = Math.max(shakeRef.current, weapon.shake * 0.035);
    recoilPitchRef.current = Math.max(
      recoilPitchRef.current,
      weapon.kind === 'projectile' || weapon.kind === 'boomerang' ? 0.045 : 0.025
    );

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
      pitch: launchPitch,
      duelId,
      sentAt: Date.now(),
    });

    spawnWeaponEffect3D(
      attackId,
      me.userId,
      me.displayName,
      weapon,
      me.x,
      me.y,
      myJumpYRef.current,
      localCrouching,
      angle,
      launchPitch,
      true
    );

    if (weapon.kind === 'melee' || weapon.kind === 'melee_aoe') {
      const hits = computeMeleeHits(me, [oppRef.current], angle, weapon, now);
      if (hits.length > 0 && Math.abs(myJumpYRef.current - oppJumpYRef.current) < 1.35) {
        let isHeadshot = false;
        if (weapon.kind !== 'melee_aoe' && cameraRef.current) {
          if (hitZone === 'head') {
            isHeadshot = true;
          } else {
            const { headCenter, headRadius } = getOpponentHitboxes();
            const rc = new THREE.Raycaster();
            rc.setFromCamera(new THREE.Vector2(0, 0), cameraRef.current);
            isHeadshot = rc.ray.intersectsSphere(new THREE.Sphere(headCenter, headRadius * 1.25));
          }
        }
        applyLocalHitOnOpponent(weapon, angle, attackId, isHeadshot);
      }
    }
  };

  useImperativeHandle(handleRef, () => ({
    applyRemoteVelocity: (payload) => {
      if (payload.duelId !== duelId) return;
      const opp = oppRef.current;
      if (payload.userId !== opp.userId) return;
      if (payload.seq <= opp.lastSeq) return;
      opp.lastSeq = payload.seq;
      opp.lastVelAt = performance.now();
      opp.vx = payload.vx;
      opp.vy = payload.vy;
      opp.dir = payload.dir;
      opp.targetX = payload.x;
      opp.targetY = payload.y;
      if (typeof payload.yaw === 'number') {
        oppTargetYawRef.current = payload.yaw;
      } else if (Math.hypot(payload.vx, payload.vy) > 4) {
        oppTargetYawRef.current = Math.atan2(payload.vy, payload.vx);
      }
      if (typeof payload.jumpY === 'number') {
        oppTargetJumpYRef.current = Math.max(0, Math.min(3, payload.jumpY));
      }
      if (typeof payload.crouching === 'boolean') {
        oppCrouchingRef.current = payload.crouching;
      }
      if (typeof payload.hp === 'number' && !endedRef.current) {
        const syncedHp = Math.max(0, Math.min(opp.maxHp, payload.hp));
        if (syncedHp > 1) cancelKoFallback();
        opp.hp = syncedHp;
      }
    },
    applyRemoteAttack: (payload) => {
      if (payload.duelId !== duelId) return;
      const opp = oppRef.current;
      if (payload.attackerId !== opp.userId) return;
      const weapon = WEAPON_SPECS[payload.weaponId] ?? WEAPON_SPECS.fists;
      opp.targetX = payload.originX;
      opp.targetY = payload.originY;
      if (Math.hypot(payload.originX - opp.x, payload.originY - opp.y) > 80) {
        opp.x = payload.originX;
        opp.y = payload.originY;
      }
      opp.dir = angleToDirection(payload.angle);
      oppTargetYawRef.current = payload.angle;
      const animMs = getAttackAnimDurationMs(weapon.kind);
      oppAttackDurationRef.current = animMs;
      oppAttackComboRef.current += 1;
      opp.attackAnimUntil = performance.now() + animMs;
      opp.attackAngle = payload.angle;
      soundEngine.playSfx(weapon.sfx);

      const isMelee = weapon.kind === 'melee' || weapon.kind === 'melee_aoe';
      if (!isMelee) {
        // Brief bright muzzle/throw flash at opponent's hand
        spawnSparks3D(
          (isMelee ? opp.x : payload.originX) + Math.cos(payload.angle) * 16,
          (isMelee ? opp.y : payload.originY) + Math.sin(payload.angle) * 16,
          oppJumpYRef.current + (oppCrouchingRef.current ? -0.25 : 0.05),
          weapon.color,
          6
        );
      }
      spawnWeaponEffect3D(
        payload.attackId,
        payload.attackerId,
        payload.attackerName,
        weapon,
        isMelee ? opp.x : payload.originX,
        isMelee ? opp.y : payload.originY,
        oppJumpYRef.current,
        oppCrouchingRef.current,
        payload.angle,
        payload.pitch ?? 0,
        false
      );
    },
    applyRemoteDamage: (payload) => {
      if (payload.duelId !== duelId || endedRef.current) return;
      const me = meRef.current;
      if (payload.targetId !== me.userId || me.isDead) return;
      const dedupeKey = `${payload.attackId}:${payload.targetId}`;
      if (!markAttackProcessed(dedupeKey)) return;

      const now = performance.now();
      catchUpLocalRegen(now);

      const weapon = WEAPON_SPECS[payload.weaponId] ?? WEAPON_SPECS.fists;
      me.hp = Math.max(0, me.hp - payload.amount);
      me.lastDamagedAt = now;
      me.isRegenerating = false;
      me.hitFlashUntil = now + (payload.isHeadshot ? 240 : 180);
      me.knockbackVx += payload.knockbackX;
      me.knockbackVy += payload.knockbackY;
      if (weapon.slowsTarget) me.slowedUntil = now + 2200;
      shakeRef.current = Math.max(shakeRef.current, payload.isHeadshot ? 0.24 : 0.16);

      pushText3D(
        me.x,
        me.y,
        myJumpYRef.current,
        payload.isHeadshot
          ? `HEADSHOT -${payload.amount}!`
          : payload.isCrit
          ? `CRIT -${payload.amount}!`
          : `-${payload.amount}`,
        payload.isHeadshot || payload.isCrit ? '#fde047' : '#ef4444',
        payload.isCrit || Boolean(payload.isHeadshot)
      );
      if (payload.isHeadshot) soundEngine.playSfx('headshot');
      soundEngine.playSfx('hitImpact');
      emitLocalVel(now);

      if (me.hp <= 0) {
        me.hp = 0;
        me.isDead = true;
        finishDuel(payload.attackerId, 'ko', true);
      }
    },
    applyDuelEnd: (payload) => {
      if (payload.duelId !== duelId) return;
      finishDuel(payload.winnerId, payload.reason, false);
    },
    applyHealthPackSpawn: (payload) => {
      if (payload.duelId !== duelId) return;
      if (healthPacksRef.current.some((p) => p.id === payload.id)) return;
      const scene = sceneRef.current;
      if (!scene) return;
      const mesh = createHealthPackMesh();
      mesh.position.set(toWorldX(payload.x), 0, toWorldZ(payload.y));
      scene.add(mesh);
      healthPacksRef.current.push({
        id: payload.id,
        x: payload.x,
        y: payload.y,
        healAmount: payload.healAmount,
        spawnedAt: performance.now(),
        mesh,
      });
    },
    applyHealthPackPickup: (payload) => {
      if (payload.duelId !== duelId) return;
      const idx = healthPacksRef.current.findIndex((p) => p.id === payload.id);
      if (idx === -1) return;
      const pack = healthPacksRef.current[idx];
      healthPacksRef.current.splice(idx, 1);
      sceneRef.current?.remove(pack.mesh);
      disposeObject3D(pack.mesh);
      if (payload.playerId === oppRef.current.userId) {
        const opp = oppRef.current;
        const healed = Math.min(opp.maxHp, opp.hp + pack.healAmount);
        opp.hp = healed;
        if (healed > 1) cancelKoFallback();
        pushText3D(opp.x, opp.y, oppJumpYRef.current, `+${pack.healAmount}`, '#4ade80', false);
        spawnSparks3D(pack.x, pack.y, 0.2, '#4ade80', 10);
      }
    },
  }));

  // Keyboard & pointer-lock controls (with C toggle / Ctrl hold crouch)
  useEffect(() => {
    const onPointerLockChange = () => {
      const locked = Boolean(document.pointerLockElement);
      pointerLockedRef.current = locked;
      setPointerLocked(locked);
      if (!locked) pointerHeldRef.current = false;
    };

    const onMouseMove = (e: MouseEvent) => {
      if (endedRef.current) return;
      if (pointerLockedRef.current) {
        yawRef.current += e.movementX * 0.0024;
        pitchRef.current = Math.max(-0.65, Math.min(0.65, pitchRef.current + e.movementY * 0.002));
        lookLagXRef.current = Math.max(-26, Math.min(26, lookLagXRef.current - e.movementX * 0.48));
        lookLagYRef.current = Math.max(-20, Math.min(20, lookLagYRef.current - e.movementY * 0.36));
      } else if (dragLookRef.current.active) {
        const dx = e.clientX - dragLookRef.current.lastX;
        const dy = e.clientY - dragLookRef.current.lastY;
        dragLookRef.current.lastX = e.clientX;
        dragLookRef.current.lastY = e.clientY;
        yawRef.current += dx * 0.0048;
        pitchRef.current = Math.max(-0.65, Math.min(0.65, pitchRef.current + dy * 0.004));
        lookLagXRef.current = Math.max(-26, Math.min(26, lookLagXRef.current - dx * 0.52));
        lookLagYRef.current = Math.max(-20, Math.min(20, lookLagYRef.current - dy * 0.4));
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (
        useHudStore.getState().quickChatOpen ||
        (e.target instanceof HTMLElement &&
          (e.target.tagName === 'INPUT' ||
            e.target.tagName === 'TEXTAREA' ||
            e.target.isContentEditable))
      ) {
        return;
      }
      if (endedRef.current) {
        if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') {
          e.preventDefault();
          callbacksRef.current.onExit();
        }
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        crouchToggleRef.current = false;
        if (myJumpYRef.current <= 0.02) {
          myJumpVyRef.current = JUMP_VELOCITY;
        }
        return;
      }
      if (e.code === 'KeyC' && !e.repeat) {
        crouchToggleRef.current = !crouchToggleRef.current;
        return;
      }
      if (
        e.code === 'KeyW' ||
        e.code === 'KeyA' ||
        e.code === 'KeyS' ||
        e.code === 'KeyD' ||
        e.code === 'KeyQ' ||
        e.code === 'KeyE' ||
        e.code === 'KeyF' ||
        e.code === 'ShiftLeft' ||
        e.code === 'ShiftRight' ||
        e.code === 'ControlLeft' ||
        e.code === 'ControlRight' ||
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

    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0) {
        pointerHeldRef.current = false;
        dragLookRef.current.active = false;
      } else if (e.button === 2) {
        adsHeldRef.current = false;
      }
    };

    const onBlur = () => {
      keysRef.current.clear();
      pointerHeldRef.current = false;
      adsHeldRef.current = false;
      dragLookRef.current.active = false;
    };

    document.addEventListener('pointerlockchange', onPointerLockChange);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('blur', onBlur);
    return () => {
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('blur', onBlur);
      cancelKoFallback();
      if (document.pointerLockElement) {
        document.exitPointerLock();
      }
    };
  }, []);

  // Main Three.js Clean Office Room + 1st-Person Pixel Hands Loop
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#182030');
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      72,
      Math.max(1, mount.clientWidth) / Math.max(1, mount.clientHeight),
      0.08,
      90
    );
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    mount.appendChild(renderer.domElement);

    const requestLock = () => {
      if (!endedRef.current && document.pointerLockElement !== renderer.domElement) {
        renderer.domElement.requestPointerLock?.();
      }
    };

    const onCanvasMouseDown = (e: MouseEvent) => {
      if (endedRef.current) return;
      if (e.button === 2) {
        e.preventDefault();
        adsHeldRef.current = true;
        return;
      }
      if (e.button === 0) {
        pointerHeldRef.current = true;
        if (!pointerLockedRef.current) {
          dragLookRef.current = { active: true, lastX: e.clientX, lastY: e.clientY };
          requestLock();
        }
        performAttack();
      }
    };
    const onContextMenu = (e: MouseEvent) => e.preventDefault();
    renderer.domElement.addEventListener('mousedown', onCanvasMouseDown);
    renderer.domElement.addEventListener('contextmenu', onContextMenu);

    // Clean, normal indoor office lighting
    scene.add(new THREE.HemisphereLight('#f1f5f9', '#334155', 0.9));
    const keyLight = new THREE.DirectionalLight('#fff7ed', 1.05);
    keyLight.position.set(8, 12, 6);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 40;
    keyLight.shadow.camera.left = -18;
    keyLight.shadow.camera.right = 18;
    keyLight.shadow.camera.top = 14;
    keyLight.shadow.camera.bottom = -14;
    scene.add(keyLight);

    const arenaW = WORLD_MAX_X - WORLD_MIN_X;
    const arenaD = WORLD_MAX_Z - WORLD_MIN_Z;

    // Matte office floor
    const floorTex = createOfficeFloorTexture();
    const floorMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(arenaW, arenaD),
      new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.85, metalness: 0.05 })
    );
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    // Normal matte indoor office walls + dark baseboard trim
    const wallMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.92, metalness: 0.02 });
    const baseboardMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 });
    const addWall = (w: number, x: number, z: number, rotY: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, ROOM_HEIGHT), wallMat);
      m.position.set(x, ROOM_HEIGHT / 2, z);
      m.rotation.y = rotY;
      m.receiveShadow = true;
      scene.add(m);
      const base = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.28), baseboardMat);
      base.position.set(x, 0.14, z);
      base.rotation.y = rotY;
      scene.add(base);
    };
    addWall(arenaW, 0, WORLD_MIN_Z, 0);
    addWall(arenaW, 0, WORLD_MAX_Z, Math.PI);
    addWall(arenaD, WORLD_MIN_X, 0, Math.PI / 2);
    addWall(arenaD, WORLD_MAX_X, 0, -Math.PI / 2);

    // Clean matte ceiling + 6 soft recessed warm-white panel lights
    const ceiling = new THREE.Mesh(
      new THREE.PlaneGeometry(arenaW, arenaD),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.95 })
    );
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.y = ROOM_HEIGHT;
    scene.add(ceiling);

    const panelMat = new THREE.MeshBasicMaterial({ color: 0xe2e8f0 });
    for (const lx of [-8.5, 0, 8.5]) {
      for (const lz of [-3.6, 3.6]) {
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.9), panelMat);
        panel.rotation.x = Math.PI / 2;
        panel.position.set(lx, ROOM_HEIGHT - 0.02, lz);
        scene.add(panel);
      }
    }

    // 4 clean matte office columns matching ARENA_PILLARS
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x3b475c, roughness: 0.85, metalness: 0.04 });
    const pillarTrimMat = new THREE.MeshStandardMaterial({ color: 0x273244, roughness: 0.82 });
    for (const p of ARENA_PILLARS) {
      const pw = p.w / PX_PER_M;
      const pd = p.h / PX_PER_M;
      const px = toWorldX(p.x + p.w / 2);
      const pz = toWorldZ(p.y + p.h / 2);

      const body = new THREE.Mesh(new THREE.BoxGeometry(pw, PILLAR_HEIGHT, pd), pillarMat);
      body.position.set(px, PILLAR_HEIGHT / 2, pz);
      body.castShadow = true;
      body.receiveShadow = true;
      scene.add(body);

      const base = new THREE.Mesh(new THREE.BoxGeometry(pw + 0.1, 0.24, pd + 0.1), pillarTrimMat);
      base.position.set(px, 0.12, pz);
      scene.add(base);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(pw + 0.12, 0.2, pd + 0.12), pillarTrimMat);
      cap.position.set(px, PILLAR_HEIGHT + 0.1, pz);
      cap.castShadow = true;
      scene.add(cap);
    }

    // Exact virtual office pixel-art opponent billboard sprite
    const oppTextures = buildAvatarTextureMap(opponent.avatar);

    const oppSpriteMat = new THREE.SpriteMaterial({
      map: oppTextures.down_idle,
      transparent: true,
      alphaTest: 0.1,
    });
    const oppSprite = new THREE.Sprite(oppSpriteMat);
    oppSprite.scale.set(oppBaseW, oppBaseH, 1);
    scene.add(oppSprite);

    const oppShadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.46 * oppSpriteScale, 20),
      new THREE.MeshBasicMaterial({
        color: 0x090d16,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
      })
    );
    oppShadow.rotation.x = -Math.PI / 2;
    oppShadow.position.y = 0.02;
    scene.add(oppShadow);

    // Visible 3D swinging lightsaber mounted on opponent when they wield a saber
    const oppWeaponSpec = getWeaponForSkin(opponent.avatar.skin);
    let oppSaberPivot: THREE.Group | null = null;
    if (
      oppWeaponSpec.id === 'saber_red' ||
      oppWeaponSpec.id === 'saber_blue' ||
      oppWeaponSpec.id === 'saber_green'
    ) {
      oppSaberPivot = new THREE.Group();
      oppSaberPivot.rotation.order = 'YXZ';
      const hilt = new THREE.Mesh(
        new THREE.CylinderGeometry(0.032, 0.036, 0.28, 10),
        new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.75, roughness: 0.3 })
      );
      hilt.position.y = 0.06;
      const blade = new THREE.Mesh(
        new THREE.CylinderGeometry(0.024, 0.028, 1.32, 10),
        new THREE.MeshBasicMaterial({ color: 0xffffff })
      );
      blade.position.y = 0.84;
      const halo = new THREE.Mesh(
        new THREE.CylinderGeometry(0.062, 0.068, 1.38, 10),
        new THREE.MeshBasicMaterial({
          color: oppWeaponSpec.color,
          transparent: true,
          opacity: 0.65,
          depthWrite: false,
        })
      );
      halo.position.y = 0.84;
      oppSaberPivot.add(hilt, blade, halo);
      scene.add(oppSaberPivot);
    }

    // Sync hands canvas size with viewport DPR
    const syncSizes = () => {
      if (!mount) return;
      const w = Math.max(1, mount.clientWidth);
      const h = Math.max(1, mount.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      const hc = handsCanvasRef.current;
      if (hc) {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        hc.width = Math.round(w * dpr);
        hc.height = Math.round(h * dpr);
      }
    };
    syncSizes();
    const ro = new ResizeObserver(syncSizes);
    ro.observe(mount);

    emitLocalVel(performance.now());
    const initSyncTimer = window.setTimeout(() => {
      if (!endedRef.current) emitLocalVel(performance.now());
    }, 180);

    let curEyeHeight = STAND_EYE_HEIGHT;
    let curFov = 72;
    let oppCurHeightMul = 1.0;
    let handCrouchBlend = 0;
    let handAdsBlend = 0;
    let handMoveBlend = 0;
    let lastHudUpdate = 0;
    let rafId = 0;
    let lastTime = performance.now();

    const drawRadar = (now: number) => {
      const rCanvas = radarCanvasRef.current;
      if (!rCanvas) return;
      const ctx = rCanvas.getContext('2d');
      if (!ctx) return;
      const size = 112;
      const cx = size / 2;
      const cy = size / 2;
      const radius = size / 2 - 4;
      const scale = 3.2;

      ctx.clearRect(0, 0, size, size);
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.clip();

      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(0, 0, size, size);

      ctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55);
      ctx.closePath();
      ctx.fill();

      const meWx = toWorldX(meRef.current.x);
      const meWz = toWorldZ(meRef.current.y);
      const yaw = yawRef.current;
      const fx = Math.cos(yaw);
      const fz = Math.sin(yaw);
      const rx = -Math.sin(yaw);
      const rz = Math.cos(yaw);

      const toRadar = (wx: number, wz: number) => {
        const dx = wx - meWx;
        const dz = wz - meWz;
        return { x: cx + (dx * rx + dz * rz) * scale, y: cy - (dx * fx + dz * fz) * scale };
      };

      ctx.fillStyle = 'rgba(148, 163, 184, 0.45)';
      for (const p of ARENA_PILLARS) {
        const pt = toRadar(toWorldX(p.x + p.w / 2), toWorldZ(p.y + p.h / 2));
        ctx.fillRect(pt.x - 3, pt.y - 4, 6, 8);
      }

      ctx.fillStyle = '#4ade80';
      for (const pack of healthPacksRef.current) {
        const pt = toRadar(toWorldX(pack.x), toWorldZ(pack.y));
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }

      if (!oppRef.current.isDead) {
        let pt = toRadar(toWorldX(oppRef.current.x), toWorldZ(oppRef.current.y));
        const d = Math.hypot(pt.x - cx, pt.y - cy);
        if (d > radius - 6) {
          pt = {
            x: cx + ((pt.x - cx) / d) * (radius - 6),
            y: cy + ((pt.y - cy) / d) * (radius - 6),
          };
        }
        const pulse = 3.5 + Math.sin(now * 0.012) * 1.4;
        ctx.fillStyle = 'rgba(244, 63, 94, 0.32)';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pulse + 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fb7185';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 3.8, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.moveTo(cx, cy - 5);
      ctx.lineTo(cx - 4, cy + 4);
      ctx.lineTo(cx + 4, cy + 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = 'rgba(203, 213, 225, 0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();
    };

    const projectToScreen = (wx: number, wy: number, wz: number) => {
      const v = new THREE.Vector3(wx, wy, wz);
      v.project(camera);
      const w = mount.clientWidth || 1;
      const h = mount.clientHeight || 1;
      return {
        x: (v.x * 0.5 + 0.5) * w,
        y: (-v.y * 0.5 + 0.5) * h,
        behind: v.z > 1,
        inBounds: v.z <= 1 && Math.abs(v.x) <= 0.96 && Math.abs(v.y) <= 0.96,
      };
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      const me = meRef.current;
      const opp = oppRef.current;
      const keys = keysRef.current;

      if (!endedRef.current) {
        if (keys.has('KeyQ')) yawRef.current -= 2.2 * dt;
        if (keys.has('KeyE')) yawRef.current += 2.2 * dt;
        if (keys.has('KeyF')) performAttack();
      }

      let moveFwd = 0;
      let moveRight = 0;
      if (!endedRef.current) {
        if (keys.has('KeyW') || keys.has('ArrowUp')) moveFwd += 1;
        if (keys.has('KeyS') || keys.has('ArrowDown')) moveFwd -= 1;
        if (keys.has('KeyD') || keys.has('ArrowRight')) moveRight += 1;
        if (keys.has('KeyA') || keys.has('ArrowLeft')) moveRight -= 1;
      }

      const yaw = yawRef.current;
      const fwdX = Math.cos(yaw);
      const fwdZ = Math.sin(yaw);
      const rightX = -Math.sin(yaw);
      const rightZ = Math.cos(yaw);
      const isCrouching = !endedRef.current && getLocalCrouching() && myJumpYRef.current <= 0.05;
      const isSprinting =
        !endedRef.current &&
        !isCrouching &&
        !adsHeldRef.current &&
        (keys.has('ShiftLeft') || keys.has('ShiftRight')) &&
        moveFwd > 0;

      if (me.displayHp > me.hp) me.displayHp = Math.max(me.hp, me.displayHp - 48 * dt);
      else me.displayHp = me.hp;

      let ix = fwdX * moveFwd + rightX * moveRight;
      let iy = fwdZ * moveFwd + rightZ * moveRight;
      const iLen = Math.hypot(ix, iy);
      if (!me.isDead && iLen > 0) {
        ix /= iLen;
        iy /= iLen;
        const baseSpd = now < me.slowedUntil ? MOVE_SPEED * 0.55 : MOVE_SPEED;
        const spd = baseSpd * (isCrouching ? CROUCH_MULT : isSprinting ? SPRINT_MULT : 1);
        me.vx = ix * spd;
        me.vy = iy * spd;
        me.isMoving = true;
        me.walkAnimTime += dt * (isSprinting ? 1.25 : isCrouching ? 0.72 : 1);
        me.dir = angleToDirection(yaw);
      } else {
        me.vx = 0;
        me.vy = 0;
        me.isMoving = false;
      }

      if (!me.isDead) {
        const resolved = resolveArenaPosition(
          me.x + (me.vx + me.knockbackVx) * dt,
          me.y + (me.vy + me.knockbackVy) * dt,
          PLAYER_RADIUS
        );
        me.x = resolved.x;
        me.y = resolved.y;

        if (myJumpYRef.current > 0 || myJumpVyRef.current > 0) {
          myJumpVyRef.current -= GRAVITY * dt;
          myJumpYRef.current += myJumpVyRef.current * dt;
          if (myJumpYRef.current <= 0) {
            myJumpYRef.current = 0;
            myJumpVyRef.current = 0;
          }
        }
      }

      const damp = Math.exp(-12 * dt);
      me.knockbackVx *= damp;
      me.knockbackVy *= damp;
      if (Math.abs(me.knockbackVx) < 0.5) me.knockbackVx = 0;
      if (Math.abs(me.knockbackVy) < 0.5) me.knockbackVy = 0;

      if (!endedRef.current && pointerHeldRef.current) {
        performAttack();
      }

      // 20 Hz movement + 250ms idle heartbeat
      const sig = `${Math.round(me.vx / 10)},${Math.round(me.vy / 10)},${Math.round(yaw * 10)},${Math.round(myJumpYRef.current * 10)},${isCrouching ? 1 : 0}`;
      const changed = sig !== lastVelSigRef.current;
      const active = me.isMoving || myJumpYRef.current > 0.02 || Math.hypot(me.knockbackVx, me.knockbackVy) > 1;
      const interval = active ? VEL_MOVE_INTERVAL_MS : VEL_IDLE_INTERVAL_MS;
      if (!endedRef.current && (changed || now - lastVelSendRef.current >= interval)) {
        lastVelSigRef.current = sig;
        emitLocalVel(now);
      }

      // Opponent dead-reckoning
      if (opp.displayHp > opp.hp) opp.displayHp = Math.max(opp.hp, opp.displayHp - 48 * dt);
      else opp.displayHp = opp.hp;
      if (!opp.isDead) {
        if (opp.lastVelAt > 0 && now - opp.lastVelAt > 450) {
          opp.vx = 0;
          opp.vy = 0;
        }
        const tx = opp.targetX ?? opp.x;
        const ty = opp.targetY ?? opp.y;
        const nextTarget = resolveArenaPosition(
          tx + (opp.vx + opp.knockbackVx) * dt,
          ty + (opp.vy + opp.knockbackVy) * dt,
          PLAYER_RADIUS
        );
        opp.targetX = nextTarget.x;
        opp.targetY = nextTarget.y;

        opp.knockbackVx *= damp;
        opp.knockbackVy *= damp;
        if (Math.abs(opp.knockbackVx) < 0.5) opp.knockbackVx = 0;
        if (Math.abs(opp.knockbackVy) < 0.5) opp.knockbackVy = 0;

        const dx = opp.targetX - opp.x;
        const dy = opp.targetY - opp.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 120) {
          opp.x = opp.targetX;
          opp.y = opp.targetY;
        } else if (dist > 0.25) {
          const a = 1 - Math.exp(-20 * dt);
          const bl = resolveArenaPosition(opp.x + dx * a, opp.y + dy * a, PLAYER_RADIUS);
          opp.x = bl.x;
          opp.y = bl.y;
        }

        let yawDiff = oppTargetYawRef.current - oppYawRef.current;
        while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
        while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
        oppYawRef.current += yawDiff * (1 - Math.exp(-16 * dt));
        oppJumpYRef.current += (oppTargetJumpYRef.current - oppJumpYRef.current) * (1 - Math.exp(-18 * dt));

        const oppMoving = Math.hypot(opp.vx, opp.vy) > 4;
        opp.isMoving = oppMoving;
        if (oppMoving) opp.walkAnimTime += dt;

        if (!endedRef.current && opp.hp < opp.maxHp && now - opp.lastDamagedAt >= REGEN_DELAY_MS) {
          opp.isRegenerating = true;
          opp.hp = Math.min(opp.maxHp, opp.hp + REGEN_RATE_PER_SEC * dt);
        } else {
          opp.isRegenerating = false;
        }
      }

      catchUpLocalRegen(now);

      // Host spawns health packs
      if (
        isHost &&
        !endedRef.current &&
        now >= fightStartsAtRef.current &&
        healthPacksRef.current.length < HP_PACK_MAX &&
        now - lastPackSpawnRef.current >= HP_PACK_INTERVAL_MS
      ) {
        lastPackSpawnRef.current = now;
        const spot = pickSafePackSpot();
        const id = `hp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const mesh = createHealthPackMesh();
        mesh.position.set(toWorldX(spot.x), 0, toWorldZ(spot.y));
        scene.add(mesh);
        healthPacksRef.current.push({ id, x: spot.x, y: spot.y, healAmount: HP_PACK_HEAL, spawnedAt: now, mesh });
        callbacksRef.current.onBroadcastHealthPackSpawn({
          duelId,
          id,
          x: spot.x,
          y: spot.y,
          healAmount: HP_PACK_HEAL,
          sentAt: Date.now(),
        });
      }

      for (let i = healthPacksRef.current.length - 1; i >= 0; i--) {
        const pack = healthPacksRef.current[i];
        const bob = 0.5 + Math.sin((now - pack.spawnedAt) * 0.004) * 0.09;
        pack.mesh.children[0].position.y = bob;
        pack.mesh.children[1].position.y = bob;
        pack.mesh.children[2].position.y = bob;
        pack.mesh.rotation.y += dt * 1.2;

        if (!endedRef.current && !me.isDead && me.hp < me.maxHp && Math.hypot(me.x - pack.x, me.y - pack.y) <= 28) {
          healthPacksRef.current.splice(i, 1);
          scene.remove(pack.mesh);
          disposeObject3D(pack.mesh);
          me.hp = Math.min(me.maxHp, me.hp + pack.healAmount);
          soundEngine.playSfx('emoteChime');
          spawnSparks3D(pack.x, pack.y, 0.2, '#4ade80', 10);
          pushText3D(me.x, me.y, myJumpYRef.current, `+${pack.healAmount}`, '#4ade80', false);
          emitLocalVel(now);
          callbacksRef.current.onBroadcastHealthPackPickup({
            duelId,
            id: pack.id,
            playerId: me.userId,
            sentAt: Date.now(),
          });
          break;
        }
      }

      // Slashes
      for (let i = slashesRef.current.length - 1; i >= 0; i--) {
        const s = slashesRef.current[i];
        const p = (now - s.createdAt) / s.durationMs;
        if (p >= 1) {
          scene.remove(s.mesh);
          disposeObject3D(s.mesh);
          slashesRef.current.splice(i, 1);
          continue;
        }
        (s.mesh.material as THREE.MeshBasicMaterial).opacity = 1 - p * p;
        s.mesh.scale.setScalar(s.kind === 'shockwave' ? 0.35 + p * s.rangeM * 1.1 : 0.85 + p * 0.2);
      }

      // Projectiles
      let meBoomerangOut = false;
      for (let i = projectilesRef.current.length - 1; i >= 0; i--) {
        const proj = projectilesRef.current[i];
        const weapon = WEAPON_SPECS[proj.weaponId] ?? WEAPON_SPECS.fists;
        proj.spin += dt * 18;
        if (weapon.kind === 'boomerang' && proj.ownerId === me.userId) {
          meBoomerangOut = true;
        }

        if (weapon.kind === 'boomerang' && proj.returning) {
          const owner = proj.ownerId === me.userId ? me : opp;
          const dx = owner.x - proj.x;
          const dy = owner.y - proj.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 20) {
            scene.remove(proj.mesh);
            disposeObject3D(proj.mesh);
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
        proj.zHeight += proj.vzHeight * dt;
        proj.travelled += Math.hypot(sx, sy);

        proj.mesh.position.set(toWorldX(proj.x), proj.zHeight, toWorldZ(proj.y));
        if (weapon.kind === 'boomerang') proj.mesh.rotation.y = proj.spin;
        else proj.mesh.rotation.y = Math.PI / 2 - Math.atan2(proj.vy, proj.vx);

        const hitFloorOrCeil =
          proj.zHeight <= 0.05 || proj.zHeight >= ROOM_HEIGHT - 0.1;
        const hitWall =
          hitFloorOrCeil ||
          proj.x < ARENA_PAD ||
          proj.x > ARENA_W - ARENA_PAD ||
          proj.y < ARENA_PAD ||
          proj.y > ARENA_H - ARENA_PAD ||
          pointHitsPillar(proj.x, proj.y, 4);

        if (weapon.kind === 'boomerang') {
          if (!proj.returning && (proj.travelled >= proj.maxRange || hitWall)) {
            proj.returning = true;
            proj.hitIds.clear();
            if (hitWall) spawnSparks3D(proj.x, proj.y, Math.max(0, proj.zHeight - 1.0), proj.color, 5);
          } else if (proj.returning && proj.travelled >= proj.maxRange * 2.5) {
            scene.remove(proj.mesh);
            disposeObject3D(proj.mesh);
            projectilesRef.current.splice(i, 1);
            continue;
          }
        } else if (hitWall || proj.travelled >= proj.maxRange) {
          if (hitWall) spawnSparks3D(proj.x, proj.y, Math.max(0, proj.zHeight - 1.0), proj.color, 5);
          scene.remove(proj.mesh);
          disposeObject3D(proj.mesh);
          projectilesRef.current.splice(i, 1);
          continue;
        }

        if (proj.isLocalOwned && !opp.isDead && !proj.hitIds.has(opp.userId)) {
          const { headCenter, headRadius, bodyCenter, bodyRadius } = getOpponentHitboxes();
          const p3 = new THREE.Vector3(toWorldX(proj.x), proj.zHeight, toWorldZ(proj.y));
          const isHeadshot = p3.distanceTo(headCenter) <= headRadius + 0.24;
          const isBodyHit = !isHeadshot && p3.distanceTo(bodyCenter) <= bodyRadius + 0.24;
          if (isHeadshot || isBodyHit) {
            proj.hitIds.add(opp.userId);
            applyLocalHitOnOpponent(weapon, Math.atan2(proj.vy, proj.vx), proj.attackId, isHeadshot);
            if (weapon.kind === 'projectile') {
              scene.remove(proj.mesh);
              disposeObject3D(proj.mesh);
              projectilesRef.current.splice(i, 1);
            }
          }
        }
      }

      // Sparks
      for (let i = sparksRef.current.length - 1; i >= 0; i--) {
        const sp = sparksRef.current[i];
        sp.life -= dt;
        if (sp.life <= 0) {
          scene.remove(sp.mesh);
          disposeObject3D(sp.mesh);
          sparksRef.current.splice(i, 1);
          continue;
        }
        sp.vy -= 12 * dt;
        sp.mesh.position.x += sp.vx * dt;
        sp.mesh.position.y = Math.max(0.05, sp.mesh.position.y + sp.vy * dt);
        sp.mesh.position.z += sp.vz * dt;
        (sp.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, sp.life / sp.maxLife);
      }

      // 1st-person eye camera with smooth crouch & subtle walk head-bob
      const targetEye = isCrouching ? CROUCH_EYE_HEIGHT : STAND_EYE_HEIGHT;
      curEyeHeight += (targetEye - curEyeHeight) * (1 - Math.exp(-14 * dt));
      const targetFov = adsHeldRef.current ? 54 : isSprinting ? 76 : 72;
      curFov += (targetFov - curFov) * (1 - Math.exp(-12 * dt));
      if (Math.abs(camera.fov - curFov) > 0.05) {
        camera.fov = curFov;
        camera.updateProjectionMatrix();
      }

      if (shakeRef.current > 0.003) shakeRef.current *= Math.exp(-16 * dt);
      else shakeRef.current = 0;

      if (recoilPitchRef.current > 0.0005) recoilPitchRef.current *= Math.exp(-16 * dt);
      else recoilPitchRef.current = 0;

      const camBob = me.isMoving && myJumpYRef.current <= 0.04 ? Math.sin(me.walkAnimTime * 15) * 0.032 : 0;
      const shx = shakeRef.current > 0 ? (Math.random() - 0.5) * shakeRef.current : 0;
      const shy = shakeRef.current > 0 ? (Math.random() - 0.5) * shakeRef.current : 0;
      const meWx = toWorldX(me.x);
      const meWz = toWorldZ(me.y);
      const eyeY = curEyeHeight + myJumpYRef.current + camBob;
      const pitch = pitchRef.current - recoilPitchRef.current;

      camera.position.set(meWx + shx, eyeY + shy, meWz);
      camera.lookAt(
        meWx + fwdX * Math.cos(pitch) * 20,
        eyeY - Math.sin(pitch) * 20,
        meWz + fwdZ * Math.cos(pitch) * 20
      );

      // Update exact pixel-art opponent billboard sprite frame, crouch squash & attack lunge
      oppSprite.visible = !opp.isDead;
      oppShadow.visible = !opp.isDead;
      if (oppSaberPivot) oppSaberPivot.visible = !opp.isDead;
      if (!opp.isDead) {
        const oppWx = toWorldX(opp.x);
        const oppWz = toWorldZ(opp.y);
        const targetH = oppCrouchingRef.current ? 0.72 : 1.0;
        oppCurHeightMul += (targetH - oppCurHeightMul) * (1 - Math.exp(-14 * dt));
        oppCurHeightMulRef.current = oppCurHeightMul;
        const curH = oppBaseH * oppCurHeightMul;

        let lungeX = 0;
        let lungeZ = 0;
        let atkStretchX = 1;
        let atkStretchY = 1;
        let atkTilt = 0;
        let saberSwing = 0;
        if (now < opp.attackAnimUntil) {
          const dur = Math.max(120, oppAttackDurationRef.current);
          const ap = 1 - Math.max(0, (opp.attackAnimUntil - now) / dur);
          const wave = Math.sin(ap * Math.PI);
          lungeX = Math.cos(opp.attackAngle) * wave * 0.34;
          lungeZ = Math.sin(opp.attackAngle) * wave * 0.34;
          atkStretchX = 1 + wave * 0.14;
          atkStretchY = 1 + wave * 0.06;
          atkTilt = wave * 0.14;
          if (ap < 0.16) {
            const t = ap / 0.16;
            saberSwing = -0.28 * t * t * (3 - 2 * t);
          } else if (ap < 0.44) {
            const t = (ap - 0.16) / 0.28;
            saberSwing = -0.28 + 1.28 * t * t * (3 - 2 * t);
          } else {
            const t = (ap - 0.44) / 0.56;
            saberSwing = 1 - t * t * (3 - 2 * t);
          }
        }

        oppSprite.scale.set(oppBaseW * atkStretchX, curH * atkStretchY, 1);
        oppSprite.position.set(oppWx + lungeX, oppJumpYRef.current + (curH * atkStretchY) / 2 - 0.06, oppWz + lungeZ);
        oppSpriteMat.rotation = atkTilt;
        oppShadow.position.set(oppWx + lungeX * 0.5, 0.02, oppWz + lungeZ * 0.5);
        oppShadow.scale.setScalar(Math.max(0.65, 1 - oppJumpYRef.current * 0.14));

        // Pick front/back/left/right sprite frame relative to camera viewing angle
        const toCamX = meWx - oppWx;
        const toCamZ = meWz - oppWz;
        const oFwdX = Math.cos(oppYawRef.current);
        const oFwdZ = Math.sin(oppYawRef.current);
        const oRightX = -Math.sin(oppYawRef.current);
        const oRightZ = Math.cos(oppYawRef.current);

        // Animate visible 3D lightsaber mounted at opponent's right hand
        if (oppSaberPivot) {
          const rev = oppAttackComboRef.current % 2 === 1;
          oppSaberPivot.position.set(
            oppWx + oRightX * 0.44 + oFwdX * 0.2 + lungeX,
            oppJumpYRef.current + curH * 0.46,
            oppWz + oRightZ * 0.44 + oFwdZ * 0.2 + lungeZ
          );
          const baseYaw = Math.PI / 2 - oppYawRef.current;
          oppSaberPivot.rotation.set(
            0.42 + saberSwing * 1.15,
            baseYaw + (rev ? -saberSwing * 0.9 : saberSwing * 0.9),
            0.16 + (rev ? -saberSwing * 1.55 : saberSwing * 1.45)
          );
        }
        const fwdDot = toCamX * oFwdX + toCamZ * oFwdZ;
        const rightDot = toCamX * oRightX + toCamZ * oRightZ;

        let faceDir: Direction;
        if (Math.abs(fwdDot) >= Math.abs(rightDot)) {
          faceDir = fwdDot >= 0 ? 'down' : 'up';
        } else {
          faceDir = rightDot >= 0 ? 'right' : 'left';
        }
        const pose: AvatarPose = opp.isMoving
          ? Math.floor(opp.walkAnimTime * 7) % 2 === 0
            ? 'walk1'
            : 'walk2'
          : 'idle';
        const nextTex = oppTextures[`${faceDir}_${pose}`];
        if (nextTex && oppSpriteMat.map !== nextTex) {
          oppSpriteMat.map = nextTex;
        }
        oppSpriteMat.color.setHex(now < opp.hitFlashUntil ? 0xff8080 : 0xffffff);
      }

      renderer.render(scene, camera);

      // Smoothly damp 1st-person hand states & mouse-look inertia
      handCrouchBlend += ((isCrouching ? 1 : 0) - handCrouchBlend) * (1 - Math.exp(-14 * dt));
      handAdsBlend += ((adsHeldRef.current ? 1 : 0) - handAdsBlend) * (1 - Math.exp(-15 * dt));
      handMoveBlend +=
        (Math.min(1, Math.hypot(me.vx, me.vy) / MOVE_SPEED) - handMoveBlend) *
        (1 - Math.exp(-11 * dt));
      const lagDecay = Math.exp(-12 * dt);
      lookLagXRef.current *= lagDecay;
      lookLagYRef.current *= lagDecay;

      // Draw crisp 1st-person pixel-art hands matching the user's exact office character!
      const hc = handsCanvasRef.current;
      if (hc) {
        const hctx = hc.getContext('2d');
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const w = mount.clientWidth || 1;
        const h = mount.clientHeight || 1;
        if (hctx) {
          hctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          const weapon = getWeaponForSkin(me.avatar.skin);
          const dur = Math.max(120, meAttackDurationRef.current);
          drawFirstPersonHands(hctx, w, h, {
            avatar: me.avatar,
            weaponId: weapon.id,
            now,
            walkTime: me.walkAnimTime,
            moveBlend: handMoveBlend,
            crouchBlend: handCrouchBlend,
            adsBlend: handAdsBlend,
            lookLagX: lookLagXRef.current,
            lookLagY: lookLagYRef.current,
            jumpY: myJumpYRef.current,
            isAttacking: now < me.attackAnimUntil,
            attackProgress: 1 - Math.max(0, (me.attackAnimUntil - now) / dur),
            attackCombo: attackComboRef.current,
            weaponVisible: !meBoomerangOut,
            hitFlashing: now < me.hitFlashUntil,
          });
        }
      }

      // Projected opponent nameplate + offscreen arrow
      if (oppPlateRef.current && oppHpBarRef.current && offscreenArrowRef.current) {
        if (!opp.isDead) {
          const oppTopY = oppJumpYRef.current + oppBaseH * oppCurHeightMul + 0.2;
          const proj = projectToScreen(toWorldX(opp.x), oppTopY, toWorldZ(opp.y));
          if (!proj.behind && proj.inBounds) {
            oppPlateRef.current.style.opacity = '1';
            oppPlateRef.current.style.transform = `translate3d(${Math.round(proj.x)}px, ${Math.round(proj.y)}px, 0) translate(-50%, -100%)`;
            const pct = Math.max(0, Math.min(100, (opp.hp / opp.maxHp) * 100));
            oppHpBarRef.current.style.width = `${pct}%`;
            oppHpBarRef.current.style.backgroundColor =
              pct > 60 ? '#22c55e' : pct > 30 ? '#f59e0b' : '#ef4444';
            offscreenArrowRef.current.style.opacity = '0';
          } else {
            oppPlateRef.current.style.opacity = '0';
            const dx = toWorldX(opp.x) - meWx;
            const dz = toWorldZ(opp.y) - meWz;
            const ang = Math.atan2(dx * rightX + dz * rightZ, dx * fwdX + dz * fwdZ);
            const w = mount.clientWidth || 1;
            const h = mount.clientHeight || 1;
            const edgeX = w / 2 + Math.sin(ang) * Math.min(w * 0.42, 340);
            const edgeY = h / 2 - Math.cos(ang) * Math.min(h * 0.36, 220);
            offscreenArrowRef.current.style.opacity = '0.9';
            offscreenArrowRef.current.style.transform = `translate3d(${Math.round(edgeX)}px, ${Math.round(edgeY)}px, 0) translate(-50%, -50%) rotate(${Math.round((ang * 180) / Math.PI)}deg)`;
          }
        } else {
          oppPlateRef.current.style.opacity = '0';
          offscreenArrowRef.current.style.opacity = '0';
        }
      }

      if (crosshairRef.current) {
        const spread = adsHeldRef.current || isCrouching ? 5 : me.isMoving ? 13 : 8;
        crosshairRef.current.style.setProperty('--xh-gap', `${spread}px`);
      }
      if (crosshairDotRef.current) {
        let dotCol = '#ffffff';
        if (!endedRef.current && !opp.isDead) {
          const { headCenter, headRadius, bodyCenter, bodyRadius } = getOpponentHitboxes();
          const rc = new THREE.Raycaster();
          rc.setFromCamera(new THREE.Vector2(0, 0), camera);
          if (rc.ray.intersectsSphere(new THREE.Sphere(headCenter, headRadius))) {
            dotCol = '#fde047';
          } else if (rc.ray.intersectsSphere(new THREE.Sphere(bodyCenter, bodyRadius))) {
            dotCol = '#fb7185';
          }
        }
        crosshairDotRef.current.style.backgroundColor = dotCol;
      }
      if (hitmarkerRef.current) {
        if (now < hitmarkerUntilRef.current) {
          hitmarkerRef.current.style.opacity = '1';
          hitmarkerRef.current.style.color =
            hitmarkerHeadshotRef.current || hitmarkerCritRef.current ? '#fde047' : '#f43f5e';
          hitmarkerRef.current.style.transform = hitmarkerHeadshotRef.current
            ? 'translate(-50%, -50%) scale(1.3)'
            : 'translate(-50%, -50%) scale(1)';
        } else {
          hitmarkerRef.current.style.opacity = '0';
        }
      }
      if (headshotBadgeRef.current) {
        headshotBadgeRef.current.style.opacity =
          now < hitmarkerUntilRef.current && hitmarkerHeadshotRef.current ? '1' : '0';
      }

      if (floatLayerRef.current) {
        let html = '';
        for (let i = floatingTextsRef.current.length - 1; i >= 0; i--) {
          const ft = floatingTextsRef.current[i];
          ft.life -= dt;
          if (ft.life <= 0) {
            floatingTextsRef.current.splice(i, 1);
            continue;
          }
          ft.wy += ft.vy * dt;
          const pr = projectToScreen(ft.wx, ft.wy, ft.wz);
          if (pr.behind) continue;
          const alpha = Math.max(0, Math.min(1, ft.life / ft.maxLife));
          const size = ft.isCrit ? 22 : 16;
          html += `<div style="position:absolute;left:${Math.round(pr.x)}px;top:${Math.round(pr.y)}px;transform:translate(-50%,-50%);opacity:${alpha.toFixed(2)};color:${ft.color};font-weight:900;font-size:${size}px;text-shadow:0 2px 6px rgba(0,0,0,0.95);white-space:nowrap;">${ft.text}</div>`;
        }
        floatLayerRef.current.innerHTML = html;
      }

      if (bannerRef.current) {
        const until = fightStartsAtRef.current - now;
        if (!endedRef.current && until > 0) {
          bannerRef.current.style.opacity = `${(0.85 + 0.15 * Math.sin(now * 0.015)).toFixed(2)}`;
          bannerRef.current.style.color = '#fde047';
          bannerRef.current.textContent = 'READY…';
        } else if (!endedRef.current && until > -FIGHT_FLASH_MS) {
          const prog = Math.min(1, -until / FIGHT_FLASH_MS);
          bannerRef.current.style.opacity = `${(1 - prog * prog).toFixed(2)}`;
          bannerRef.current.style.color = '#38bdf8';
          bannerRef.current.textContent = 'FIGHT!';
        } else {
          bannerRef.current.style.opacity = '0';
        }
      }

      drawRadar(now);

      if (now - lastHudUpdate > 75) {
        lastHudUpdate = now;
        const w = getWeaponForSkin(me.avatar.skin);
        setHud({
          myHp: Math.round(me.hp),
          oppHp: Math.round(opp.hp),
          myRegen: me.isRegenerating,
          myWeapon: w.label,
          cdPct: Math.min(1, (now - lastAttackAtRef.current) / w.cooldownMs),
          isAds: adsHeldRef.current,
          isSprinting,
          isCrouching,
          isAirborne: myJumpYRef.current > 0.08,
        });
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(initSyncTimer);
      ro.disconnect();
      renderer.domElement.removeEventListener('mousedown', onCanvasMouseDown);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      floorTex.dispose();
      for (const t of Object.values(oppTextures)) t.dispose();
      oppSpriteMat.dispose();
      if (oppSaberPivot) {
        disposeObject3D(oppSaberPivot);
        scene.remove(oppSaberPivot);
      }
      for (const s of slashesRef.current) disposeObject3D(s.mesh);
      for (const p of projectilesRef.current) disposeObject3D(p.mesh);
      for (const sp of sparksRef.current) disposeObject3D(sp.mesh);
      for (const hp of healthPacksRef.current) disposeObject3D(hp.mesh);
      slashesRef.current = [];
      projectilesRef.current = [];
      sparksRef.current = [];
      healthPacksRef.current = [];
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
      sceneRef.current = null;
      cameraRef.current = null;
    };
  }, [duelId, isHost, localPlayer.avatar, opponent.avatar]);

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-[#182030] select-none font-sans">
      {/* Full-Viewport Clean Indoor 3D Office Room */}
      <div ref={mountRef} className="absolute inset-0 cursor-crosshair" />

      {/* 1st-Person Pixel-Art Hands & Weapon Viewmodel (Exact Office Character Match) */}
      <canvas
        ref={handsCanvasRef}
        className="pointer-events-none absolute inset-0 w-full h-full z-[15]"
      />

      {/* Floating 3D-Projected Damage Numbers */}
      <div ref={floatLayerRef} className="pointer-events-none absolute inset-0 overflow-hidden z-10" />

      {/* 3D-Projected Opponent Nameplate + HP Bar */}
      <div
        ref={oppPlateRef}
        style={{ opacity: 0 }}
        className="pointer-events-none absolute top-0 left-0 z-10 transition-opacity duration-75"
      >
        <div className="flex flex-col items-center gap-0.5">
          <span className="px-2 py-0.5 rounded-md bg-slate-950/85 border border-rose-400/60 text-[11px] font-bold text-white shadow">
            {opponent.displayName}
          </span>
          <div className="w-16 h-1.5 rounded-md bg-slate-950/90 border border-white/20 overflow-hidden">
            <div ref={oppHpBarRef} className="h-full bg-emerald-500" style={{ width: '100%' }} />
          </div>
        </div>
      </div>

      {/* Off-Screen Opponent Edge Arrow */}
      <div
        ref={offscreenArrowRef}
        style={{ opacity: 0 }}
        className="pointer-events-none absolute top-0 left-0 z-10 text-rose-400 drop-shadow-[0_0_8px_rgba(244,63,94,0.85)]"
      >
        <svg className="w-7 h-7" viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 2l8 18-8-4-8 4z" />
        </svg>
      </div>

      {/* Center Dynamic Crosshair + Hitmarker */}
      {!duelResult && (
        <div
          ref={crosshairRef}
          style={{ ['--xh-gap' as string]: '8px' }}
          className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20"
        >
          <span className="absolute w-2.5 h-0.5 bg-white/95 rounded-full shadow-[0_0_3px_#000] top-1/2 -translate-y-1/2" style={{ right: 'var(--xh-gap)' }} />
          <span className="absolute w-2.5 h-0.5 bg-white/95 rounded-full shadow-[0_0_3px_#000] top-1/2 -translate-y-1/2" style={{ left: 'var(--xh-gap)' }} />
          <span className="absolute h-2.5 w-0.5 bg-white/95 rounded-full shadow-[0_0_3px_#000] left-1/2 -translate-x-1/2" style={{ bottom: 'var(--xh-gap)' }} />
          <span className="absolute h-2.5 w-0.5 bg-white/95 rounded-full shadow-[0_0_3px_#000] left-1/2 -translate-x-1/2" style={{ top: 'var(--xh-gap)' }} />
          <span ref={crosshairDotRef} className="absolute w-1.5 h-1.5 rounded-full bg-white top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 shadow-[0_0_3px_#000]" />
          <div
            ref={hitmarkerRef}
            style={{ opacity: 0 }}
            className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 font-black text-xl leading-none drop-shadow-[0_0_6px_rgba(0,0,0,0.95)]"
          >
            ✕
          </div>
          <div
            ref={headshotBadgeRef}
            style={{ opacity: 0 }}
            className="absolute top-7 left-1/2 -translate-x-1/2 font-pixel text-[10px] font-bold tracking-wider text-yellow-300 drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)] whitespace-nowrap"
          >
            HEADSHOT
          </div>
        </div>
      )}

      {/* READY -> FIGHT! Center Banner */}
      <div
        ref={bannerRef}
        style={{ opacity: 0 }}
        className="pointer-events-none absolute inset-x-0 top-[36%] z-20 text-center font-pixel text-5xl font-black tracking-widest drop-shadow-[0_6px_18px_rgba(0,0,0,0.85)]"
      />

      {/* Top-Center Versus Health Bar */}
      <div className="fixed top-4 left-1/2 -translate-x-1/2 z-30 flex w-[min(740px,calc(100vw-2rem))] items-center justify-between gap-4 rounded-xl hud-glass-strong border border-white/15 px-5 py-2.5 shadow-2xl">
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="text-sky-300 truncate">
              {localPlayer.displayName} (You)
              {hud.myRegen && <span className="ml-2 text-[10px] text-emerald-400">+REGEN</span>}
            </span>
            <span className="font-mono text-slate-200">{hud.myHp} / 100</span>
          </div>
          <div className="mt-1 h-2.5 w-full overflow-hidden rounded-md bg-slate-950/80 border border-white/10">
            <div
              className={`h-full transition-all duration-100 ${
                hud.myHp > 60 ? 'bg-emerald-500' : hud.myHp > 30 ? 'bg-amber-400' : 'bg-red-500'
              }`}
              style={{ width: `${Math.max(0, Math.min(100, hud.myHp))}%` }}
            />
          </div>
        </div>

        <div className="flex flex-col items-center px-2 shrink-0">
          <span className="font-pixel text-xs text-amber-300 tracking-widest">VS</span>
          <button
            type="button"
            onClick={() => {
              if (duelResult) onExit();
              else finishDuel(opponent.userId, 'forfeit', true);
            }}
            className="mt-1 rounded-lg border border-red-500/40 bg-red-500/15 hover:bg-red-500/30 px-2.5 py-0.5 text-[10px] font-pixel text-red-300 transition cursor-pointer"
          >
            {duelResult ? 'EXIT' : 'FORFEIT'}
          </button>
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="font-mono text-slate-200">{hud.oppHp} / 100</span>
            <span className="text-rose-300 truncate">{opponent.displayName}</span>
          </div>
          <div className="mt-1 h-2.5 w-full overflow-hidden rounded-md bg-slate-950/80 border border-white/10">
            <div
              className={`h-full ml-auto transition-all duration-100 ${
                hud.oppHp > 60 ? 'bg-emerald-500' : hud.oppHp > 30 ? 'bg-amber-400' : 'bg-red-500'
              }`}
              style={{ width: `${Math.max(0, Math.min(100, hud.oppHp))}%` }}
            />
          </div>
        </div>
      </div>

      {/* Top-Right Compact Rotating Mini-Radar */}
      <div className="fixed top-4 right-4 z-30 pointer-events-none hidden sm:block">
        <canvas
          ref={radarCanvasRef}
          width={112}
          height={112}
          className="rounded-full shadow-2xl"
        />
      </div>

      {/* Bottom-Left Weapon & Action Pill */}
      <div className="fixed bottom-4 left-4 z-30 pointer-events-none flex flex-col gap-2">
        {!pointerLocked && !duelResult && (
          <div className="hud-glass-strong rounded-lg px-3.5 py-1 text-[11px] font-semibold text-amber-200 border border-amber-400/30 shadow-lg w-fit">
            Click arena to lock mouse · or drag / Q &amp; E to turn
          </div>
        )}
        <div className="hud-glass-strong rounded-xl border border-white/15 px-4 py-2.5 shadow-2xl flex items-center gap-3 text-xs">
          <span className="font-semibold text-amber-300">{hud.myWeapon}</span>
          <div className="h-2 w-24 overflow-hidden rounded-md bg-slate-950/80 border border-white/10">
            <div
              className={`h-full transition-all duration-75 ${
                hud.cdPct >= 1 ? 'bg-sky-400' : 'bg-amber-400'
              }`}
              style={{ width: `${Math.round(hud.cdPct * 100)}%` }}
            />
          </div>
          {hud.isCrouching && (
            <span className="px-1.5 py-0.5 rounded bg-emerald-500/25 text-emerald-200 text-[10px] font-bold">
              CROUCH
            </span>
          )}
          {hud.isAds && (
            <span className="px-1.5 py-0.5 rounded bg-sky-500/25 text-sky-200 text-[10px] font-bold">
              ADS
            </span>
          )}
          {hud.isSprinting && (
            <span className="px-1.5 py-0.5 rounded bg-amber-500/25 text-amber-200 text-[10px] font-bold">
              SPRINT
            </span>
          )}
          {hud.isAirborne && (
            <span className="px-1.5 py-0.5 rounded bg-violet-500/25 text-violet-200 text-[10px] font-bold">
              AIR
            </span>
          )}
        </div>
      </div>

      {/* Bottom-Right Compact Controls Legend */}
      <div className="fixed bottom-4 right-4 z-30 pointer-events-none hidden md:flex items-center gap-2 hud-glass rounded-xl px-3.5 py-2 text-[11px] font-mono text-slate-300 border border-white/10">
        <span>WASD Move</span>
        <span className="text-slate-600">·</span>
        <span>C/Ctrl Crouch</span>
        <span className="text-slate-600">·</span>
        <span>Shift Sprint</span>
        <span className="text-slate-600">·</span>
        <span>Space Jump</span>
        <span className="text-slate-600">·</span>
        <span>LMB/F Fire</span>
        <span className="text-slate-600">·</span>
        <span>RMB Aim</span>
      </div>

      {/* Victory / Defeat / Disconnect Result Modal */}
      {duelResult && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#060911]/72 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-xl border border-white/15 hud-glass-strong p-6 text-center shadow-2xl">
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
                ? `${opponent.displayName} disconnected from the duel.`
                : duelResult.reason === 'forfeit'
                ? duelResult.won
                  ? `${opponent.displayName} forfeited the duel.`
                  : 'You forfeited the duel.'
                : duelResult.won
                ? `You defeated ${opponent.displayName} in the arena!`
                : `${opponent.displayName} defeated you in the arena.`}
            </p>
            {duelResult.won && duelRewardAmount > 0 && (
              <div className="mt-4 rounded-xl border border-emerald-400/45 bg-emerald-500/15 px-4 py-3 flex items-center justify-center gap-3 shadow-[0_0_24px_rgba(74,222,128,0.18)]">
                <KrustyKashIcon className="w-11 h-8 shrink-0 drop-shadow-[0_4px_10px_rgba(74,222,128,0.5)]" />
                <div className="text-left leading-tight">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-pixel text-xs font-black text-emerald-300 tracking-wide">
                      +{duelRewardAmount} KRUSTY KASH
                    </span>
                    {duelMultiplier > 1 && (
                      <span className="font-pixel text-[8px] px-1.5 py-0.5 rounded-md bg-amber-500/25 border border-amber-400/45 text-amber-200 tabular-nums">
                        {formatMultiplier(duelMultiplier)} BOOST
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-emerald-100/80 mt-0.5">
                    Rare duel victory reward
                  </div>
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={onExit}
              className="mt-5 w-full rounded-xl bg-emerald-400 hover:bg-emerald-300 px-4 py-2.5 font-pixel text-xs text-emerald-950 font-bold transition cursor-pointer"
            >
              RETURN TO OFFICE [SPACE]
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
