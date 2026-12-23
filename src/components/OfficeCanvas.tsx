import React, { useEffect, useRef, useState } from 'react';
import { soundEngine } from '../audio/soundEngine';
import { FURNITURE_SPECS, getRotatedFootprint } from '../data/defaultOffice';
import {
  computeFitScale,
  fitCameraToOffice,
  rotateCamera,
  screenDeltaToWorld,
  stepCamera,
  toggleViewMode,
  unprojectScreen,
  ZOOM_STEPS,
  type CameraState,
  type ViewMode,
} from '../engine/camera';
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
import {
  findAdjacentWalkableTile,
  findPath,
  getChairAtTile,
  isBaseTileBlocking,
} from '../engine/pathfinding';
import {
  renderOfficeScene,
  type EditorPreview,
} from '../engine/renderer';
import {
  createSimPlayerFromPresence,
  findNearestInteractiveFurniture,
  getChairSeatAnchor,
  pxToTile,
  saveLocalSpot,
  stepLocalPlayer,
  stepRemotePlayer,
  type Particle,
  type SimPlayer,
} from '../engine/simulation';
import type { Direction, EmoteId } from '../types/avatar';
import {
  TILE_SIZE,
  type DeskAssignment,
  type DeskCustomization,
  type FurnitureItem,
  type LightingMode,
  type OfficeLayout,
} from '../types/office';
import type {
  AttackPayload,
  DamagePayload,
  EmotePayload,
  PresenceState,
  RespawnPayload,
  VelocityPayload,
  WalkTargetPayload,
} from '../types/realtime';
import type { AdminToolMode, CatalogDragPayload } from './AdminLayoutPanel';
import { MapControls } from './MapControls';

export interface OfficeCanvasHandle {
  recenter: () => void;
  focusAt: (wx: number, wy: number) => void;
  fitOffice: () => void;
  rotateView: (steps: number) => void;
  toggleView: () => void;
  triggerLocalEmote: (emote: EmoteId) => void;
  showLocalSpeech: (text: string) => void;
  showRemoteSpeech: (userId: string, text: string) => void;
  applyRemoteWalk: (payload: WalkTargetPayload) => void;
  applyRemoteVel: (payload: VelocityPayload) => void;
  applyRemoteEmote: (payload: EmotePayload) => void;
  applyRemoteAttack: (payload: AttackPayload) => void;
  applyRemoteDamage: (payload: DamagePayload) => void;
  applyRemoteRespawn: (payload: RespawnPayload) => void;
  respawnLocal: () => void;
  standUpLocal: () => void;
}

interface OfficeCanvasProps {
  layout: OfficeLayout;
  localUserId: string;
  localPresence: PresenceState;
  peers: Record<string, PresenceState>;
  deskAssignments: DeskAssignment[];
  deskCustomizations: Record<string, DeskCustomization>;
  floorLampStates: Record<string, boolean>;
  lighting: LightingMode;
  jukeboxPlaying: boolean;
  cameraRef: React.MutableRefObject<CameraState>;
  zoomIndex: number;
  viewMode: ViewMode;
  onZoomChange: (nextIdx: number) => void;
  onViewModeChange: (nextMode: ViewMode) => void;
  onBroadcastWalk: (payload: WalkTargetPayload) => void;
  onBroadcastVel: (payload: VelocityPayload) => void;
  onBroadcastAttack?: (payload: AttackPayload) => void;
  onBroadcastDamage?: (payload: DamagePayload) => void;
  onBroadcastRespawn?: (payload: RespawnPayload) => void;
  onLocalDeath?: (killerName: string, weaponLabel: string) => void;
  onSyncLocalState: (patch: Partial<PresenceState>) => void;
  onInteractFurniture: (item: FurnitureItem) => void;
  onStandFromChair: () => void;
  onLocalEmoteTriggered: (emote: EmoteId) => void;
  adminEditMode: boolean;
  adminTool: AdminToolMode;
  selectedFurnitureId: string | null;
  snapPx: number;
  catalogDragItem: CatalogDragPayload | null;
  onAdminCanvasClick: (tx: number, ty: number) => void;
  onRotateAdminTool?: (tx: number, ty: number) => void;
  onSelectFurniture?: (id: string | null) => void;
  onMoveFurnitureLive?: (id: string, x: number, y: number) => void;
  onDropCatalogItem?: (item: CatalogDragPayload, x: number, y: number) => void;
  onNudgeSelectedFurniture?: (dxPx: number, dyPx: number) => void;
  onDeleteSelectedFurniture?: () => void;
  handleRef: React.MutableRefObject<OfficeCanvasHandle | null>;
}

const INACTIVITY_MS = 7 * 60 * 1000;

export const OfficeCanvas: React.FC<OfficeCanvasProps> = ({
  layout,
  localUserId,
  localPresence,
  peers,
  deskAssignments,
  deskCustomizations,
  floorLampStates,
  lighting,
  jukeboxPlaying,
  cameraRef,
  zoomIndex,
  viewMode,
  onZoomChange,
  onViewModeChange,
  onBroadcastWalk,
  onBroadcastVel,
  onBroadcastAttack,
  onBroadcastDamage,
  onBroadcastRespawn,
  onLocalDeath,
  onSyncLocalState,
  onInteractFurniture,
  onStandFromChair,
  onLocalEmoteTriggered,
  adminEditMode,
  adminTool,
  selectedFurnitureId,
  snapPx,
  catalogDragItem,
  onAdminCanvasClick,
  onRotateAdminTool,
  onSelectFurniture,
  onMoveFurnitureLive,
  onDropCatalogItem,
  onNudgeSelectedFurniture,
  onDeleteSelectedFurniture,
  handleRef,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const propsRef = useRef({
    layout,
    localUserId,
    localPresence,
    peers,
    deskAssignments,
    deskCustomizations,
    floorLampStates,
    lighting,
    jukeboxPlaying,
    adminEditMode,
    adminTool,
    selectedFurnitureId,
    snapPx,
    catalogDragItem,
  });
  propsRef.current = {
    layout,
    localUserId,
    localPresence,
    peers,
    deskAssignments,
    deskCustomizations,
    floorLampStates,
    lighting,
    jukeboxPlaying,
    adminEditMode,
    adminTool,
    selectedFurnitureId,
    snapPx,
    catalogDragItem,
  };

  const callbacksRef = useRef({
    onZoomChange,
    onViewModeChange,
    onBroadcastWalk,
    onBroadcastVel,
    onBroadcastAttack,
    onBroadcastDamage,
    onBroadcastRespawn,
    onLocalDeath,
    onSyncLocalState,
    onInteractFurniture,
    onStandFromChair,
    onLocalEmoteTriggered,
    onAdminCanvasClick,
    onRotateAdminTool,
    onSelectFurniture,
    onMoveFurnitureLive,
    onDropCatalogItem,
    onNudgeSelectedFurniture,
    onDeleteSelectedFurniture,
  });
  callbacksRef.current = {
    onZoomChange,
    onViewModeChange,
    onBroadcastWalk,
    onBroadcastVel,
    onBroadcastAttack,
    onBroadcastDamage,
    onBroadcastRespawn,
    onLocalDeath,
    onSyncLocalState,
    onInteractFurniture,
    onStandFromChair,
    onLocalEmoteTriggered,
    onAdminCanvasClick,
    onRotateAdminTool,
    onSelectFurniture,
    onMoveFurnitureLive,
    onDropCatalogItem,
    onNudgeSelectedFurniture,
    onDeleteSelectedFurniture,
  };

  const localSimRef = useRef<SimPlayer>(createSimPlayerFromPresence(localPresence));
  const remoteSimsRef = useRef<Map<string, SimPlayer>>(new Map());
  const lastKnownRemoteRef = useRef<Map<string, SimPlayer>>(new Map());
  const particlesRef = useRef<Particle[]>([]);
  const slashesRef = useRef<ActiveSlashEffect[]>([]);
  const projectilesRef = useRef<ActiveProjectile[]>([]);
  const floatingTextsRef = useRef<FloatingCombatText[]>([]);
  const lastAttackAtRef = useRef<number>(0);
  const shakeRef = useRef<number>(0);
  const lastRegenSyncRef = useRef<number>(0);
  const lastRegenParticleRef = useRef<number>(0);
  const lastHudSyncRef = useRef<number>(0);

  const [hudState, setHudState] = useState(() => ({
    hp: localPresence.hp ?? MAX_HP,
    maxHp: localPresence.maxHp ?? MAX_HP,
    weaponLabel: getWeaponForSkin(localPresence.avatar.skin).label,
    cooldownPct: 1,
    isRegenerating: false,
    isDead: Boolean(localPresence.isDead),
  }));
  const [killFeed, setKillFeed] = useState<Array<{ id: string; text: string; until: number }>>([]);
  const walkMarkerRef = useRef<{ x: number; y: number; until: number } | null>(null);
  const pendingInteractRef = useRef<FurnitureItem | null>(null);
  const hoveredItemRef = useRef<FurnitureItem | null>(null);
  const hoverTileRef = useRef<{ tx: number; ty: number }>({ tx: 0, ty: 0 });
  const hoverWorldRef = useRef<{ fx: number; fy: number }>({ fx: 0, fy: 0 });
  const draggedFurnitureRef = useRef<{
    id: string;
    grabOffsetX: number;
    grabOffsetY: number;
  } | null>(null);
  const keysDownRef = useRef<Set<string>>(new Set());
  const lastVelVectorRef = useRef<{ vx: number; vy: number }>({ vx: 0, vy: 0 });
  const velSeqRef = useRef(Date.now() * 10);
  const lastHeartbeatRef = useRef(0);
  const lastFootstepRef = useRef(0);
  const lastInputTimeRef = useRef(Date.now());
  const autoIdleSentRef = useRef(false);
  const cameraFollowRef = useRef(false);

  const spawnConfetti = (wx: number, wy: number) => {
    const colors = ['#facc15', '#f472b6', '#38bdf8', '#4ade80', '#fb923c'];
    for (let i = 0; i < 18; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 30 + Math.random() * 75;
      particlesRef.current.push({
        x: wx,
        y: wy - 20,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 40,
        color: colors[i % colors.length],
        life: 1.1,
        maxLife: 1.1,
        kind: 'confetti',
      });
    }
  };

  const spawnHitSparks = (wx: number, wy: number, color: string, count = 8) => {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 90;
      particlesRef.current.push({
        x: wx,
        y: wy - 12,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 20,
        color,
        life: 0.35 + Math.random() * 0.2,
        maxLife: 0.55,
        kind: 'spark',
      });
    }
  };

  const pushFloatingText = (
    x: number,
    y: number,
    text: string,
    color: string,
    isCrit = false
  ) => {
    floatingTextsRef.current.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      x: x + (Math.random() - 0.5) * 12,
      y: y - 10,
      vy: isCrit ? -38 : -28,
      text,
      color,
      isCrit,
      life: 0.85,
      maxLife: 0.85,
    });
  };

  const pushKillFeed = (text: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const until = Date.now() + 5500;
    setKillFeed((prev) => [...prev.slice(-3), { id, text, until }]);
  };

  const spawnWeaponVisual = (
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
      const spd = weapon.speed ?? 360;
      projectilesRef.current.push({
        id: `${attackId}-p`,
        attackId,
        ownerId,
        ownerName,
        weaponId: weapon.id,
        x: ox + Math.cos(angle) * 12,
        y: oy + Math.sin(angle) * 12,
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

  const applyLocalHitOnTarget = (
    target: SimPlayer,
    weapon: ReturnType<typeof getWeaponForSkin>,
    angle: number,
    attackId: string
  ) => {
    const me = localSimRef.current;
    const now = performance.now();
    if (target.isDead || now < target.spawnProtectedUntil) return;
    const { amount, isCrit } = rollDamage(weapon.damage);
    const nextHp = Math.max(0, target.hp - amount);
    const killed = nextHp <= 0;
    const knockbackX = Math.cos(angle) * weapon.knockback;
    const knockbackY = Math.sin(angle) * weapon.knockback;

    target.hp = nextHp;
    target.lastDamagedAt = now;
    target.isRegenerating = false;
    target.hitFlashUntil = now + 180;
    target.knockbackVx += knockbackX;
    target.knockbackVy += knockbackY;
    if (weapon.slowsTarget) {
      target.slowedUntil = now + 2200;
    }
    if (killed) {
      target.isDead = true;
      target.sittingChairId = null;
      soundEngine.playSfx('ko');
      spawnHitSparks(target.x, target.y, '#ef4444', 16);
      pushKillFeed(`${me.displayName} KO'd ${target.displayName} (${weapon.label})`);
    } else {
      soundEngine.playSfx('hitImpact');
      spawnHitSparks(target.x, target.y, weapon.color, 7);
    }

    pushFloatingText(
      target.x,
      target.y,
      isCrit ? `CRIT -${amount}!` : `-${amount}`,
      isCrit ? '#fde047' : '#f87171',
      isCrit
    );

    callbacksRef.current.onBroadcastDamage?.({
      attackId,
      attackerId: me.userId,
      attackerName: me.displayName,
      targetId: target.userId,
      weaponId: weapon.id,
      amount,
      isCrit,
      newHp: nextHp,
      knockbackX,
      knockbackY,
      killed,
      sentAt: Date.now(),
    });
  };

  const performLocalAttack = (targetWx: number, targetWy: number) => {
    if (propsRef.current.adminEditMode) return;
    const me = localSimRef.current;
    if (me.isDead) return;

    const now = performance.now();
    const weapon = getWeaponForSkin(me.avatar.skin);
    if (now - lastAttackAtRef.current < weapon.cooldownMs) return;

    lastAttackAtRef.current = now;
    const angle = Math.atan2(targetWy - me.y, targetWx - me.x);
    me.dir = angleToDirection(angle);
    me.attackAnimUntil = now + 180;
    me.attackAngle = angle;

    if (me.sittingChairId) {
      me.sittingChairId = null;
      callbacksRef.current.onStandFromChair();
    }

    soundEngine.playSfx(weapon.sfx);
    shakeRef.current = Math.max(shakeRef.current, weapon.shake);

    const attackId = `atk-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    callbacksRef.current.onBroadcastAttack?.({
      attackId,
      attackerId: me.userId,
      attackerName: me.displayName,
      weaponId: weapon.id,
      originX: me.x,
      originY: me.y,
      targetX: targetWx,
      targetY: targetWy,
      angle,
      sentAt: Date.now(),
    });

    spawnWeaponVisual(
      attackId,
      me.userId,
      me.displayName,
      weapon,
      me.x,
      me.y,
      angle,
      true
    );

    if (weapon.kind === 'melee' || weapon.kind === 'melee_aoe') {
      const hits = computeMeleeHits(
        me,
        Array.from(remoteSimsRef.current.values()),
        angle,
        weapon,
        now
      );
      for (const target of hits) {
        applyLocalHitOnTarget(target, weapon, angle, attackId);
      }
    }
  };

  useEffect(() => {
    const me = localSimRef.current;
    me.displayName = localPresence.displayName;
    me.roleTitle = localPresence.roleTitle;
    me.role = localPresence.role;
    me.avatar = localPresence.avatar;
    me.status = localPresence.status;
    me.customStatus = localPresence.customStatus;
    me.heldItem = localPresence.heldItem;
  }, [localPresence]);

  useEffect(() => {
    const map = remoteSimsRef.current;
    const activeIds = new Set<string>();
    const now = performance.now();
    for (const [uid, p] of Object.entries(peers)) {
      if (uid === localUserId) continue;
      activeIds.add(uid);
      const existing = map.get(uid);
      if (!existing) {
        const created = createSimPlayerFromPresence(p);
        map.set(uid, created);
        lastKnownRemoteRef.current.set(uid, created);
      } else {
        existing.displayName = p.displayName;
        existing.roleTitle = p.roleTitle;
        existing.role = p.role;
        existing.avatar = p.avatar;
        existing.status = p.status;
        existing.customStatus = p.customStatus;
        existing.heldItem = p.heldItem;
        if (typeof p.isDead === 'boolean') {
          if (p.isDead && !existing.isDead) {
            existing.isDead = true;
            existing.hp = 0;
          } else if (!p.isDead && existing.isDead) {
            existing.isDead = false;
            existing.hp = p.hp ?? MAX_HP;
          }
        }
        if (typeof p.hp === 'number' && !existing.isDead && now - existing.lastDamagedAt > 1200) {
          existing.hp = p.hp;
        }
        if (p.sittingChairId !== existing.sittingChairId && !existing.isMoving) {
          existing.sittingChairId = p.sittingChairId;
        }
        if (
          !existing.isMoving &&
          existing.path.length === 0 &&
          Math.hypot(p.x - existing.x, p.y - existing.y) > 4
        ) {
          existing.targetX = p.x;
          existing.targetY = p.y;
          existing.dir = p.dir;
        }
        lastKnownRemoteRef.current.set(uid, existing);
      }
    }
    for (const uid of map.keys()) {
      if (!activeIds.has(uid)) {
        map.delete(uid);
      }
    }
  }, [peers, localUserId]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    cameraRef.current.baseScale = computeFitScale(
      cameraRef.current,
      layout.width * TILE_SIZE,
      layout.height * TILE_SIZE,
      container.clientWidth,
      container.clientHeight
    );
    if (cameraRef.current.zoomIndex === 0 && !cameraFollowRef.current) {
      cameraRef.current.x = (layout.width * TILE_SIZE) / 2;
      cameraRef.current.y = (layout.height * TILE_SIZE) / 2;
    }
  }, [layout.width, layout.height, cameraRef]);

  const runFitOffice = () => {
    const container = containerRef.current;
    if (!container) return;
    cameraFollowRef.current = false;
    const nextIdx = fitCameraToOffice(
      cameraRef.current,
      propsRef.current.layout.width * TILE_SIZE,
      propsRef.current.layout.height * TILE_SIZE,
      container.clientWidth,
      container.clientHeight
    );
    callbacksRef.current.onZoomChange(nextIdx);
  };

  const runRotate = (steps: number) => {
    if (propsRef.current.adminEditMode) return;
    rotateCamera(cameraRef.current, steps);
    callbacksRef.current.onViewModeChange(cameraRef.current.viewMode);
    soundEngine.playSfx('uiClick');
  };

  const runToggleView = () => {
    if (propsRef.current.adminEditMode) return;
    const mode = toggleViewMode(cameraRef.current);
    callbacksRef.current.onViewModeChange(mode);
    soundEngine.playSfx('uiClick');
  };

  useEffect(() => {
    handleRef.current = {
      recenter: () => {
        cameraFollowRef.current = true;
        cameraRef.current.x = localSimRef.current.x;
        cameraRef.current.y = localSimRef.current.y;
      },
      focusAt: (wx: number, wy: number) => {
        cameraFollowRef.current = false;
        cameraRef.current.x = wx;
        cameraRef.current.y = wy;
      },
      fitOffice: runFitOffice,
      rotateView: runRotate,
      toggleView: runToggleView,
      triggerLocalEmote: (emote: EmoteId) => {
        const me = localSimRef.current;
        me.activeEmote = emote;
        me.emoteExpiresAt = emote === 'dance' ? null : performance.now() + 2400;
        if (emote === 'party') {
          spawnConfetti(me.x, me.y);
        }
        soundEngine.playSfx('emoteChime');
      },
      showLocalSpeech: (text: string) => {
        localSimRef.current.speechText = text;
        localSimRef.current.speechExpiresAt = performance.now() + 6000;
      },
      showRemoteSpeech: (userId: string, text: string) => {
        const r = remoteSimsRef.current.get(userId);
        if (r) {
          r.speechText = text;
          r.speechExpiresAt = performance.now() + 6000;
        }
      },
      applyRemoteWalk: (payload: WalkTargetPayload) => {
        let r = remoteSimsRef.current.get(payload.userId);
        if (!r) {
          const cached = lastKnownRemoteRef.current.get(payload.userId);
          if (!cached) return;
          remoteSimsRef.current.set(payload.userId, cached);
          r = cached;
        }
        const start = pxToTile(payload.fromX, payload.fromY);
        r.x = payload.fromX;
        r.y = payload.fromY;
        r.vx = 0;
        r.vy = 0;
        r.targetX = null;
        r.targetY = null;
        r.sittingChairId = null;
        r.path = findPath(
          propsRef.current.layout,
          start.tx,
          start.ty,
          payload.toTileX,
          payload.toTileY
        );
      },
      applyRemoteVel: (payload: VelocityPayload) => {
        let r = remoteSimsRef.current.get(payload.userId);
        if (!r) {
          const cached = lastKnownRemoteRef.current.get(payload.userId);
          if (!cached) return;
          cached.lastSeq = 0;
          remoteSimsRef.current.set(payload.userId, cached);
          r = cached;
        }
        if (payload.seq < r.lastSeq && r.lastSeq - payload.seq <= 50) return;
        r.lastSeq = payload.seq;
        r.lastVelAt = performance.now();
        r.path = [];
        r.vx = payload.vx;
        r.vy = payload.vy;
        r.dir = payload.dir;
        r.sittingChairId = payload.sittingChairId;
        r.targetX = payload.x;
        r.targetY = payload.y;
        if ((payload.vx !== 0 || payload.vy !== 0) && r.activeEmote === 'dance') {
          r.activeEmote = null;
        }
      },
      applyRemoteEmote: (payload: EmotePayload) => {
        let r = remoteSimsRef.current.get(payload.userId);
        if (!r) {
          const cached = lastKnownRemoteRef.current.get(payload.userId);
          if (!cached) return;
          remoteSimsRef.current.set(payload.userId, cached);
          r = cached;
        }
        r.activeEmote = payload.emote;
        r.emoteExpiresAt =
          payload.emote && payload.emote !== 'dance' ? performance.now() + 2400 : null;
        if (payload.emote === 'party') {
          spawnConfetti(r.x, r.y);
        }
      },
      applyRemoteAttack: (payload: AttackPayload) => {
        const r = remoteSimsRef.current.get(payload.attackerId);
        const now = performance.now();
        const weapon = WEAPON_SPECS[payload.weaponId] ?? WEAPON_SPECS.fists;
        if (r) {
          r.x = payload.originX;
          r.y = payload.originY;
          r.dir = angleToDirection(payload.angle);
          r.attackAnimUntil = now + 180;
          r.attackAngle = payload.angle;
          r.sittingChairId = null;
        }
        soundEngine.playSfx(weapon.sfx);
        spawnWeaponVisual(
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
      applyRemoteDamage: (payload: DamagePayload) => {
        const now = performance.now();
        const weapon = WEAPON_SPECS[payload.weaponId] ?? WEAPON_SPECS.fists;
        const me = localSimRef.current;

        if (payload.targetId === propsRef.current.localUserId) {
          if (me.isDead || now < me.spawnProtectedUntil) return;
          me.hp = Math.max(0, me.hp - payload.amount);
          me.lastDamagedAt = now;
          me.isRegenerating = false;
          me.hitFlashUntil = now + 180;
          me.knockbackVx += payload.knockbackX;
          me.knockbackVy += payload.knockbackY;
          if (weapon.slowsTarget) {
            me.slowedUntil = now + 2200;
          }
          shakeRef.current = Math.max(shakeRef.current, 5.5);

          pushFloatingText(
            me.x,
            me.y,
            payload.isCrit ? `CRIT -${payload.amount}!` : `-${payload.amount}`,
            payload.isCrit ? '#fde047' : '#ef4444',
            payload.isCrit
          );

          if (me.hp <= 0) {
            me.hp = 0;
            me.isDead = true;
            me.sittingChairId = null;
            me.path = [];
            soundEngine.playSfx('ko');
            spawnHitSparks(me.x, me.y, '#ef4444', 18);
            pushKillFeed(`${payload.attackerName} KO'd ${me.displayName} (${weapon.label})`);
            callbacksRef.current.onSyncLocalState({
              hp: 0,
              isDead: true,
              sittingChairId: null,
            });
            callbacksRef.current.onLocalDeath?.(payload.attackerName, weapon.label);
          } else {
            soundEngine.playSfx('hitImpact');
            spawnHitSparks(me.x, me.y, weapon.color, 7);
            callbacksRef.current.onSyncLocalState({ hp: Math.round(me.hp) });
          }
          return;
        }

        if (payload.attackerId !== propsRef.current.localUserId) {
          const target = remoteSimsRef.current.get(payload.targetId);
          if (target) {
            target.hp = Math.max(0, payload.newHp);
            target.lastDamagedAt = now;
            target.isRegenerating = false;
            target.hitFlashUntil = now + 180;
            target.knockbackVx += payload.knockbackX;
            target.knockbackVy += payload.knockbackY;
            if (weapon.slowsTarget) {
              target.slowedUntil = now + 2200;
            }
            pushFloatingText(
              target.x,
              target.y,
              payload.isCrit ? `CRIT -${payload.amount}!` : `-${payload.amount}`,
              payload.isCrit ? '#fde047' : '#f87171',
              payload.isCrit
            );
            if (payload.killed) {
              target.isDead = true;
              target.sittingChairId = null;
              soundEngine.playSfx('ko');
              spawnHitSparks(target.x, target.y, '#ef4444', 16);
              pushKillFeed(`${payload.attackerName} KO'd ${target.displayName} (${weapon.label})`);
            } else {
              soundEngine.playSfx('hitImpact');
              spawnHitSparks(target.x, target.y, weapon.color, 7);
            }
          }
        }
      },
      applyRemoteRespawn: (payload: RespawnPayload) => {
        const r = remoteSimsRef.current.get(payload.userId);
        if (r) {
          r.x = payload.x;
          r.y = payload.y;
          r.hp = payload.hp;
          r.displayHp = payload.hp;
          r.maxHp = payload.maxHp;
          r.isDead = false;
          r.knockbackVx = 0;
          r.knockbackVy = 0;
          r.spawnProtectedUntil = performance.now() + SPAWN_PROTECTION_MS;
          spawnConfetti(r.x, r.y);
        }
      },
      respawnLocal: () => {
        const me = localSimRef.current;
        const curLayout = propsRef.current.layout;
        const spawnX = curLayout.spawn.x * TILE_SIZE + TILE_SIZE / 2;
        const spawnY = curLayout.spawn.y * TILE_SIZE + TILE_SIZE * 0.72;
        me.x = spawnX;
        me.y = spawnY;
        me.vx = 0;
        me.vy = 0;
        me.path = [];
        me.sittingChairId = null;
        me.knockbackVx = 0;
        me.knockbackVy = 0;
        me.hp = MAX_HP;
        me.displayHp = MAX_HP;
        me.maxHp = MAX_HP;
        me.isDead = false;
        me.isRegenerating = false;
        me.slowedUntil = 0;
        me.spawnProtectedUntil = performance.now() + SPAWN_PROTECTION_MS;

        cameraRef.current.x = spawnX;
        cameraRef.current.y = spawnY;
        soundEngine.playSfx('respawn');
        spawnConfetti(spawnX, spawnY);
        pushFloatingText(spawnX, spawnY, 'RESPAWNED', '#34d399', false);

        callbacksRef.current.onBroadcastRespawn?.({
          userId: me.userId,
          x: spawnX,
          y: spawnY,
          hp: MAX_HP,
          maxHp: MAX_HP,
          sentAt: Date.now(),
        });
        callbacksRef.current.onSyncLocalState({
          x: spawnX,
          y: spawnY,
          hp: MAX_HP,
          maxHp: MAX_HP,
          isDead: false,
          sittingChairId: null,
        });
      },
      standUpLocal: () => {
        localSimRef.current.sittingChairId = null;
      },
    };
  });

  // Compute world-space movement vector rotated by current camera yaw
  const getWorldInputVector = () => {
    const k = keysDownRef.current;
    let sx = 0;
    let sy = 0;
    if (k.has('KeyA') || k.has('ArrowLeft')) sx -= 1;
    if (k.has('KeyD') || k.has('ArrowRight')) sx += 1;
    if (k.has('KeyW') || k.has('ArrowUp')) sy -= 1;
    if (k.has('KeyS') || k.has('ArrowDown')) sy += 1;
    if (sx === 0 && sy === 0) return { vx: 0, vy: 0 };

    const yaw = cameraRef.current.yaw;
    const cs = Math.cos(yaw);
    const sn = Math.sin(yaw);
    // Rotate screen vector by -yaw so W always walks up-screen
    return {
      vx: sx * cs + sy * sn,
      vy: -sx * sn + sy * cs,
    };
  };

  useEffect(() => {
    const isInputFocused = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };

    const markActive = () => {
      lastInputTimeRef.current = Date.now();
      autoIdleSentRef.current = false;
    };

    const emitVelocityIfChanged = () => {
      const { vx, vy } = getWorldInputVector();
      const prev = lastVelVectorRef.current;
      if (Math.abs(vx - prev.vx) < 1e-4 && Math.abs(vy - prev.vy) < 1e-4) return;
      lastVelVectorRef.current = { vx, vy };

      const me = localSimRef.current;
      let dir: Direction = me.dir;
      if (vx !== 0 || vy !== 0) {
        if (Math.abs(vx) > Math.abs(vy)) dir = vx < 0 ? 'left' : 'right';
        else dir = vy < 0 ? 'up' : 'down';
        me.sittingChairId = null;
        pendingInteractRef.current = null;
        if (cameraRef.current.zoomIndex > 0) cameraFollowRef.current = true;
      }

      const speed = vx !== 0 || vy !== 0 ? 128 / Math.hypot(vx, vy) : 0;
      velSeqRef.current += 1;
      callbacksRef.current.onBroadcastVel({
        userId: propsRef.current.localUserId,
        x: me.x,
        y: me.y,
        vx: vx * speed,
        vy: vy * speed,
        dir,
        sittingChairId: me.sittingChairId,
        seq: velSeqRef.current,
      });
      if (vx === 0 && vy === 0) {
        callbacksRef.current.onSyncLocalState({
          x: me.x,
          y: me.y,
          dir: me.dir,
          sittingChairId: me.sittingChairId,
        });
      }
    };

    const emoteKeys: Record<string, EmoteId> = {
      Digit1: 'wave',
      Digit2: 'dance',
      Digit3: 'coffee',
      Digit4: 'heart',
      Digit5: 'sweat',
      Digit6: 'party',
      Digit7: 'focus',
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isInputFocused(e.target)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      markActive();

      if (propsRef.current.adminEditMode) {
        if (e.code === 'KeyR' || e.code === 'KeyF') {
          e.preventDefault();
          callbacksRef.current.onRotateAdminTool?.(
            hoverWorldRef.current.fx,
            hoverWorldRef.current.fy
          );
          return;
        }
        if (propsRef.current.selectedFurnitureId) {
          const step = e.shiftKey ? Math.max(8, propsRef.current.snapPx) : propsRef.current.snapPx;
          if (e.code === 'ArrowUp') {
            e.preventDefault();
            callbacksRef.current.onNudgeSelectedFurniture?.(0, -step);
            return;
          }
          if (e.code === 'ArrowDown') {
            e.preventDefault();
            callbacksRef.current.onNudgeSelectedFurniture?.(0, step);
            return;
          }
          if (e.code === 'ArrowLeft') {
            e.preventDefault();
            callbacksRef.current.onNudgeSelectedFurniture?.(-step, 0);
            return;
          }
          if (e.code === 'ArrowRight') {
            e.preventDefault();
            callbacksRef.current.onNudgeSelectedFurniture?.(step, 0);
            return;
          }
          if (e.code === 'Delete' || e.code === 'Backspace') {
            e.preventDefault();
            callbacksRef.current.onDeleteSelectedFurniture?.();
            return;
          }
          if (e.code === 'Escape') {
            e.preventDefault();
            callbacksRef.current.onSelectFurniture?.(null);
            return;
          }
        }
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
        if (!keysDownRef.current.has(e.code)) {
          keysDownRef.current.add(e.code);
          emitVelocityIfChanged();
        }
        return;
      }

      if (e.code === 'KeyE') {
        const me = localSimRef.current;
        const nearest = findNearestInteractiveFurniture(propsRef.current.layout, me.x, me.y);
        if (nearest) interactWithFurniture(nearest);
        return;
      }

      if (e.code === 'KeyQ') {
        runRotate(-1);
        return;
      }
      if (e.code === 'KeyR') {
        runRotate(1);
        return;
      }
      if (e.code === 'KeyV') {
        runToggleView();
        return;
      }
      if (e.code === 'Digit0') {
        runFitOffice();
        return;
      }

      const emote = emoteKeys[e.code];
      if (emote) {
        handleRef.current?.triggerLocalEmote(emote);
        callbacksRef.current.onLocalEmoteTriggered(emote);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (keysDownRef.current.delete(e.code)) {
        emitVelocityIfChanged();
      }
    };

    const onBlur = () => {
      if (keysDownRef.current.size > 0) {
        keysDownRef.current.clear();
        emitVelocityIfChanged();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    const persistSpot = () => {
      const me = localSimRef.current;
      saveLocalSpot(propsRef.current.localUserId, {
        x: me.x,
        y: me.y,
        dir: me.dir,
        sittingChairId: me.sittingChairId,
        status: me.status,
        customStatus: me.customStatus,
      });
    };
    window.addEventListener('pagehide', persistSpot);
    window.addEventListener('beforeunload', persistSpot);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('pagehide', persistSpot);
      window.removeEventListener('beforeunload', persistSpot);
    };
  }, [cameraRef, handleRef]);

  const interactWithFurniture = (item: FurnitureItem) => {
    const me = localSimRef.current;
    if (item.type === 'chair') {
      const anchor = getChairSeatAnchor(item, propsRef.current.layout);
      me.x = anchor.x;
      me.y = anchor.y;
      me.dir = item.dir ?? 'up';
      me.sittingChairId = item.id;
      me.path = [];
      soundEngine.playSfx('sit');
      velSeqRef.current += 1;
      callbacksRef.current.onBroadcastVel({
        userId: propsRef.current.localUserId,
        x: me.x,
        y: me.y,
        vx: 0,
        vy: 0,
        dir: me.dir,
        sittingChairId: item.id,
        seq: velSeqRef.current,
      });
      callbacksRef.current.onSyncLocalState({
        x: me.x,
        y: me.y,
        dir: me.dir,
        sittingChairId: item.id,
      });
    }
    callbacksRef.current.onInteractFurniture(item);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let dragging = false;
    let movedDist = 0;
    let startX = 0;
    let startY = 0;
    let camStartX = 0;
    let camStartY = 0;

    const snapCoord = (tileVal: number, snap: number) =>
      Math.round((tileVal * TILE_SIZE) / snap) * (snap / TILE_SIZE);

    const findTopFurnitureAt = (layoutNow: OfficeLayout, ftx: number, fty: number) => {
      for (let i = layoutNow.furniture.length - 1; i >= 0; i--) {
        const f = layoutNow.furniture[i];
        if (f.type === 'rug_lounge' || f.type === 'rug_entry') continue;
        if (ftx >= f.x && ftx < f.x + f.w && fty >= f.y && fty < f.y + f.h) return f;
      }
      for (let i = layoutNow.furniture.length - 1; i >= 0; i--) {
        const f = layoutNow.furniture[i];
        if (ftx >= f.x && ftx < f.x + f.w && fty >= f.y && fty < f.y + f.h) return f;
      }
      return null;
    };

    const screenToWorldTile = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      const { wx, wy } = unprojectScreen(sx, sy, cameraRef.current, rect.width, rect.height, 0);
      return {
        wx,
        wy,
        fx: wx / TILE_SIZE,
        fy: wy / TILE_SIZE,
        tx: Math.floor(wx / TILE_SIZE),
        ty: Math.floor(wy / TILE_SIZE),
      };
    };

    const onPointerDown = (e: PointerEvent) => {
      lastInputTimeRef.current = Date.now();
      autoIdleSentRef.current = false;

      if (propsRef.current.adminEditMode && propsRef.current.adminTool.kind === 'move' && e.button === 0) {
        const { fx, fy } = screenToWorldTile(e.clientX, e.clientY);
        const hit = findTopFurnitureAt(propsRef.current.layout, fx, fy);
        if (hit) {
          callbacksRef.current.onSelectFurniture?.(hit.id);
          draggedFurnitureRef.current = {
            id: hit.id,
            grabOffsetX: fx - hit.x,
            grabOffsetY: fy - hit.y,
          };
          canvas.setPointerCapture(e.pointerId);
          return;
        }
      }

      dragging = true;
      movedDist = 0;
      startX = e.clientX;
      startY = e.clientY;
      camStartX = cameraRef.current.x;
      camStartY = cameraRef.current.y;
      canvas.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      const { fx, fy, tx, ty } = screenToWorldTile(e.clientX, e.clientY);
      hoverTileRef.current = { tx, ty };
      hoverWorldRef.current = { fx, fy };

      const layoutNow = propsRef.current.layout;
      hoveredItemRef.current = findTopFurnitureAt(layoutNow, fx, fy);

      if (draggedFurnitureRef.current) {
        const df = draggedFurnitureRef.current;
        const item = layoutNow.furniture.find((f) => f.id === df.id);
        if (item) {
          const snap = propsRef.current.snapPx;
          const nx = Math.max(0, Math.min(layoutNow.width - item.w, snapCoord(fx - df.grabOffsetX, snap)));
          const ny = Math.max(0, Math.min(layoutNow.height - item.h, snapCoord(fy - df.grabOffsetY, snap)));
          callbacksRef.current.onMoveFurnitureLive?.(df.id, nx, ny);
        }
        return;
      }

      if (!dragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      movedDist = Math.hypot(dx, dy);
      if (movedDist > 6) {
        cameraFollowRef.current = false;
        const { dwx, dwy } = screenDeltaToWorld(dx, dy, cameraRef.current);
        cameraRef.current.x = camStartX - dwx;
        cameraRef.current.y = camStartY - dwy;
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (draggedFurnitureRef.current) {
        draggedFurnitureRef.current = null;
        return;
      }
      if (!dragging) return;
      dragging = false;
      if (movedDist > 6) return;
      if (e.button !== 0 && e.button !== 2) return;

      const { wx, wy, fx, fy, tx, ty } = screenToWorldTile(e.clientX, e.clientY);
      const layoutNow = propsRef.current.layout;
      if (tx < 0 || ty < 0 || tx >= layoutNow.width || ty >= layoutNow.height) return;

      if (propsRef.current.adminEditMode) {
        if (e.button !== 0) return;
        const toolNow = propsRef.current.adminTool;
        if (toolNow.kind === 'move') {
          callbacksRef.current.onSelectFurniture?.(null);
          return;
        }
        if (toolNow.kind === 'place_furniture') {
          const fp = getRotatedFootprint(toolNow.furniture, toolNow.dir);
          const snap = propsRef.current.snapPx;
          const sx = Math.max(0, Math.min(layoutNow.width - fp.w, snapCoord(fx - fp.w / 2, snap)));
          const sy = Math.max(0, Math.min(layoutNow.height - fp.h, snapCoord(fy - fp.h / 2, snap)));
          callbacksRef.current.onAdminCanvasClick(sx, sy);
          return;
        }
        if (toolNow.kind === 'rotate' || toolNow.kind === 'delete') {
          callbacksRef.current.onAdminCanvasClick(fx, fy);
          return;
        }
        callbacksRef.current.onAdminCanvasClick(tx, ty);
        return;
      }

      const me = localSimRef.current;
      if (me.isDead) return;

      // Right-click walks to tile
      if (e.button === 2) {
        const myTile = pxToTile(me.x, me.y);
        const path = findPath(layoutNow, myTile.tx, myTile.ty, tx, ty);
        if (path.length > 0) {
          pendingInteractRef.current = null;
          me.path = path;
          walkMarkerRef.current = { x: tx, y: ty, until: performance.now() + 1200 };
          if (cameraRef.current.zoomIndex > 0) cameraFollowRef.current = true;
          callbacksRef.current.onBroadcastWalk({
            userId: propsRef.current.localUserId,
            fromX: me.x,
            fromY: me.y,
            toTileX: tx,
            toTileY: ty,
            sentAt: Date.now(),
          });
        }
        return;
      }

      // Left-click: prioritize attacking a clicked player, else interact with props, else attack toward cursor
      let clickedPlayer: SimPlayer | null = null;
      let bestPlayerDist = Infinity;
      for (const r of remoteSimsRef.current.values()) {
        if (r.isDead) continue;
        if (Math.abs(r.x - wx) <= 22 && wy >= r.y - 36 && wy <= r.y + 12) {
          const d = Math.hypot(r.x - wx, r.y - 12 - wy);
          if (d < bestPlayerDist) {
            bestPlayerDist = d;
            clickedPlayer = r;
          }
        }
      }

      if (clickedPlayer) {
        performLocalAttack(clickedPlayer.x, clickedPlayer.y);
        return;
      }

      const clickedItem = findTopFurnitureAt(layoutNow, fx, fy);

      if (clickedItem && clickedItem.type === 'chair') {
        const myTile = pxToTile(me.x, me.y);
        const goalTx = Math.floor(clickedItem.x);
        const goalTy = Math.floor(clickedItem.y);
        if (myTile.tx === goalTx && myTile.ty === goalTy) {
          interactWithFurniture(clickedItem);
          return;
        }
        const path = findPath(layoutNow, myTile.tx, myTile.ty, goalTx, goalTy);
        if (path.length > 0) {
          pendingInteractRef.current = clickedItem;
          me.path = path;
          walkMarkerRef.current = { x: goalTx, y: goalTy, until: performance.now() + 1200 };
          if (cameraRef.current.zoomIndex > 0) cameraFollowRef.current = true;
          callbacksRef.current.onBroadcastWalk({
            userId: propsRef.current.localUserId,
            fromX: me.x,
            fromY: me.y,
            toTileX: goalTx,
            toTileY: goalTy,
            sentAt: Date.now(),
          });
        }
        return;
      }

      if (clickedItem && FURNITURE_SPECS[clickedItem.type]?.interactive) {
        const myTile = pxToTile(me.x, me.y);
        const cx = Math.max(clickedItem.x, Math.min(myTile.tx, clickedItem.x + clickedItem.w - 1));
        const cy = Math.max(clickedItem.y, Math.min(myTile.ty, clickedItem.y + clickedItem.h - 1));
        if (Math.hypot(myTile.tx - cx, myTile.ty - cy) <= 1.65) {
          interactWithFurniture(clickedItem);
          return;
        }
        const adj = findAdjacentWalkableTile(layoutNow, clickedItem, myTile.tx, myTile.ty);
        if (adj) {
          const path = findPath(layoutNow, myTile.tx, myTile.ty, adj.x, adj.y);
          if (path.length > 0) {
            pendingInteractRef.current = clickedItem;
            me.path = path;
            walkMarkerRef.current = { x: adj.x, y: adj.y, until: performance.now() + 1200 };
            if (cameraRef.current.zoomIndex > 0) cameraFollowRef.current = true;
            callbacksRef.current.onBroadcastWalk({
              userId: propsRef.current.localUserId,
              fromX: me.x,
              fromY: me.y,
              toTileX: adj.x,
              toTileY: adj.y,
              sentAt: Date.now(),
            });
          }
        }
        return;
      }

      performLocalAttack(wx, wy);
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 1 : -1;
      const next = Math.max(0, Math.min(ZOOM_STEPS.length - 1, cameraRef.current.zoomIndex + delta));
      if (next !== cameraRef.current.zoomIndex) {
        cameraRef.current.zoomIndex = next;
        callbacksRef.current.onZoomChange(next);
      }
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
    };
  }, [cameraRef]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let viewW = container.clientWidth;
    let viewH = container.clientHeight;
    let dpr = Math.max(1, window.devicePixelRatio || 1);

    const resize = () => {
      viewW = container.clientWidth;
      viewH = container.clientHeight;
      dpr = Math.max(1, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.floor(viewW * dpr));
      canvas.height = Math.max(1, Math.floor(viewH * dpr));
      const curL = propsRef.current.layout;
      cameraRef.current.baseScale = computeFitScale(
        cameraRef.current,
        curL.width * TILE_SIZE,
        curL.height * TILE_SIZE,
        viewW,
        viewH
      );
      if (cameraRef.current.zoomIndex === 0 && !cameraFollowRef.current) {
        cameraRef.current.x = (curL.width * TILE_SIZE) / 2;
        cameraRef.current.y = (curL.height * TILE_SIZE) / 2;
      }
    };
    resize();
    // Ensure initial load fits the entire office cleanly
    fitCameraToOffice(
      cameraRef.current,
      propsRef.current.layout.width * TILE_SIZE,
      propsRef.current.layout.height * TILE_SIZE,
      viewW,
      viewH
    );
    callbacksRef.current.onZoomChange(0);

    const ro = new ResizeObserver(resize);
    ro.observe(container);

    let rafId = 0;
    let lastTime = performance.now();
    let ambientTimer = 0;

    const frame = (now: number) => {
      const dt = Math.min(0.1, Math.max(0, (now - lastTime) / 1000));
      lastTime = now;

      const {
        layout: curLayout,
        localUserId: uid,
        deskAssignments: assigns,
        deskCustomizations: customs,
        floorLampStates: lampStates,
        lighting: curLighting,
        jukeboxPlaying: jbPlaying,
        adminEditMode: editMode,
      } = propsRef.current;

      // Smoothly ease camera yaw & pitch (2D <-> 2.5D, Q/R turns, Edit Mode flat)
      const camMoving = stepCamera(cameraRef.current, editMode, dt * 1000);
      if (camMoving) {
        cameraRef.current.baseScale = computeFitScale(
          cameraRef.current,
          curLayout.width * TILE_SIZE,
          curLayout.height * TILE_SIZE,
          viewW,
          viewH
        );
        if (cameraRef.current.zoomIndex === 0 && !cameraFollowRef.current) {
          cameraRef.current.x = (curLayout.width * TILE_SIZE) / 2;
          cameraRef.current.y = (curLayout.height * TILE_SIZE) / 2;
        }
      }

      // 1. Step local player (WASD rotated into world space relative to camera yaw)
      const { vx: ivx, vy: ivy } = getWorldInputVector();
      const me = localSimRef.current;
      const stepRes = stepLocalPlayer(me, curLayout, ivx, ivy, dt, now);

      if (stepRes.stoodUp) {
        soundEngine.playSfx('stand');
        callbacksRef.current.onStandFromChair();
      }

      if (stepRes.moved && now - lastFootstepRef.current > 240) {
        lastFootstepRef.current = now;
        soundEngine.playSfx('footstep');
      }

      if ((ivx !== 0 || ivy !== 0) && now - lastHeartbeatRef.current >= 500) {
        lastHeartbeatRef.current = now;
        velSeqRef.current += 1;
        callbacksRef.current.onBroadcastVel({
          userId: uid,
          x: me.x,
          y: me.y,
          vx: me.vx,
          vy: me.vy,
          dir: me.dir,
          sittingChairId: me.sittingChairId,
          seq: velSeqRef.current,
        });
      }

      if (stepRes.arrivedTile) {
        const arrivedChair = getChairAtTile(
          curLayout,
          stepRes.arrivedTile.x,
          stepRes.arrivedTile.y
        );
        if (arrivedChair) {
          interactWithFurniture(arrivedChair);
          pendingInteractRef.current = null;
        } else if (pendingInteractRef.current) {
          const item = pendingInteractRef.current;
          pendingInteractRef.current = null;
          interactWithFurniture(item);
        } else {
          callbacksRef.current.onSyncLocalState({
            x: me.x,
            y: me.y,
            dir: me.dir,
            sittingChairId: me.sittingChairId,
          });
        }
      }

      for (const r of remoteSimsRef.current.values()) {
        stepRemotePlayer(r, curLayout, dt, now);
      }

      // Step active weapon slashes & shockwaves
      const slashes = slashesRef.current;
      for (let i = slashes.length - 1; i >= 0; i--) {
        if (now - slashes[i].createdAt >= slashes[i].durationMs) {
          slashes.splice(i, 1);
        }
      }

      // Step active projectiles & boomerangs
      const projs = projectilesRef.current;
      for (let i = projs.length - 1; i >= 0; i--) {
        const proj = projs[i];
        const weapon = WEAPON_SPECS[proj.weaponId] ?? WEAPON_SPECS.fists;
        proj.spin += dt * 18;

        if (weapon.kind === 'boomerang' && proj.returning) {
          const owner =
            proj.ownerId === uid ? me : remoteSimsRef.current.get(proj.ownerId);
          const tx = owner ? owner.x : proj.startX;
          const ty = owner ? owner.y : proj.startY;
          const dx = tx - proj.x;
          const dy = ty - proj.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 16) {
            projs.splice(i, 1);
            continue;
          }
          proj.vx = (dx / dist) * proj.speed;
          proj.vy = (dy / dist) * proj.speed;
        }

        const stepX = proj.vx * dt;
        const stepY = proj.vy * dt;
        proj.x += stepX;
        proj.y += stepY;
        proj.travelled += Math.hypot(stepX, stepY);

        const ptx = Math.floor(proj.x / TILE_SIZE);
        const pty = Math.floor(proj.y / TILE_SIZE);
        const hitWall = isBaseTileBlocking(curLayout, ptx, pty);

        if (weapon.kind === 'boomerang') {
          if (!proj.returning && (proj.travelled >= proj.maxRange || hitWall)) {
            proj.returning = true;
            proj.hitIds.clear();
            if (hitWall) spawnHitSparks(proj.x, proj.y, proj.color, 4);
          } else if (proj.returning && proj.travelled >= proj.maxRange * 2.5) {
            projs.splice(i, 1);
            continue;
          }
        } else if (hitWall || proj.travelled >= proj.maxRange) {
          if (hitWall) spawnHitSparks(proj.x, proj.y, proj.color, 5);
          projs.splice(i, 1);
          continue;
        }

        if (proj.isLocalOwned) {
          let hitRemoved = false;
          for (const target of remoteSimsRef.current.values()) {
            if (target.isDead || proj.hitIds.has(target.userId)) continue;
            if (now < target.spawnProtectedUntil) continue;
            if (Math.hypot(target.x - proj.x, target.y - 10 - proj.y) <= 22) {
              proj.hitIds.add(target.userId);
              const hitAng = Math.atan2(proj.vy, proj.vx);
              applyLocalHitOnTarget(target, weapon, hitAng, proj.attackId);
              if (weapon.kind === 'projectile') {
                projs.splice(i, 1);
                hitRemoved = true;
                break;
              }
            }
          }
          if (hitRemoved) continue;
        }
      }

      // Step floating damage / heal numbers
      const fts = floatingTextsRef.current;
      for (let i = fts.length - 1; i >= 0; i--) {
        const ft = fts[i];
        ft.life -= dt;
        if (ft.life <= 0) {
          fts.splice(i, 1);
          continue;
        }
        ft.y += ft.vy * dt;
      }

      // Out-of-combat health regeneration for local player
      if (!me.isDead && me.hp < me.maxHp && now - me.lastDamagedAt >= REGEN_DELAY_MS) {
        me.isRegenerating = true;
        const prevWhole = Math.floor(me.hp);
        me.hp = Math.min(me.maxHp, me.hp + REGEN_RATE_PER_SEC * dt);
        const nowWhole = Math.floor(me.hp);

        if (now - lastRegenParticleRef.current > 450) {
          lastRegenParticleRef.current = now;
          particlesRef.current.push({
            x: me.x + (Math.random() - 0.5) * 14,
            y: me.y - 20,
            vx: 0,
            vy: -16,
            color: '#4ade80',
            life: 0.7,
            maxLife: 0.7,
            kind: 'heal',
            label: '+',
          });
        }

        if (nowWhole > prevWhole && nowWhole % 5 === 0 && nowWhole < me.maxHp) {
          pushFloatingText(me.x, me.y, '+5', '#4ade80', false);
        }

        if (me.hp >= me.maxHp || now - lastRegenSyncRef.current > 800) {
          lastRegenSyncRef.current = now;
          callbacksRef.current.onSyncLocalState({ hp: Math.round(me.hp) });
        }
      } else {
        me.isRegenerating = false;
      }

      // Decay screen shake
      if (shakeRef.current > 0.1) {
        shakeRef.current *= Math.exp(-18 * dt);
      } else {
        shakeRef.current = 0;
      }

      // Sync Combat HUD smoothly (~12Hz or on key state changes)
      if (now - lastHudSyncRef.current > 80) {
        lastHudSyncRef.current = now;
        const weapon = getWeaponForSkin(me.avatar.skin);
        const cdPct = Math.min(1, (now - lastAttackAtRef.current) / weapon.cooldownMs);
        const nextHp = Math.round(me.hp);
        setHudState((prev) => {
          if (
            prev.hp === nextHp &&
            prev.maxHp === me.maxHp &&
            prev.weaponLabel === weapon.label &&
            Math.abs(prev.cooldownPct - cdPct) < 0.04 &&
            prev.isRegenerating === me.isRegenerating &&
            prev.isDead === me.isDead
          ) {
            return prev;
          }
          return {
            hp: nextHp,
            maxHp: me.maxHp,
            weaponLabel: weapon.label,
            cooldownPct: cdPct,
            isRegenerating: me.isRegenerating,
            isDead: me.isDead,
          };
        });
        setKillFeed((prev) => {
          const ts = Date.now();
          return prev.some((k) => ts >= k.until) ? prev.filter((k) => ts < k.until) : prev;
        });
      }

      ambientTimer += dt;
      if (ambientTimer >= 0.45) {
        ambientTimer = 0;
        for (const item of curLayout.furniture) {
          if (item.type === 'coffee_machine') {
            particlesRef.current.push({
              x: item.x * TILE_SIZE + 14 + (Math.random() - 0.5) * 6,
              y: item.y * TILE_SIZE - 4,
              vx: (Math.random() - 0.5) * 6,
              vy: -14 - Math.random() * 8,
              color: 'rgba(248, 250, 252, 0.65)',
              life: 1.0,
              maxLife: 1.0,
              kind: 'steam',
            });
          } else if (item.type === 'jukebox' && jbPlaying) {
            particlesRef.current.push({
              x: item.x * TILE_SIZE + 12 + (Math.random() - 0.5) * 14,
              y: item.y * TILE_SIZE - 4,
              vx: (Math.random() - 0.5) * 12,
              vy: -18 - Math.random() * 10,
              color: Math.random() > 0.5 ? '#f472b6' : '#38bdf8',
              life: 1.3,
              maxLife: 1.3,
              kind: 'note',
              label: Math.random() > 0.5 ? '♪' : '♫',
            });
          }
        }
      }

      const pts = particlesRef.current;
      for (let i = pts.length - 1; i >= 0; i--) {
        const pt = pts[i];
        pt.life -= dt;
        if (pt.life <= 0) {
          pts.splice(i, 1);
          continue;
        }
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        if (pt.kind === 'confetti') pt.vy += 120 * dt;
      }

      if (cameraFollowRef.current) {
        const alpha = 1 - Math.exp(-8 * dt);
        cameraRef.current.x += (me.x - cameraRef.current.x) * alpha;
        cameraRef.current.y += (me.y - cameraRef.current.y) * alpha;
      }

      if (
        !autoIdleSentRef.current &&
        me.status === 'working' &&
        Date.now() - lastInputTimeRef.current >= INACTIVITY_MS
      ) {
        autoIdleSentRef.current = true;
        callbacksRef.current.onSyncLocalState({ status: 'idle' });
      }

      const nearest = findNearestInteractiveFurniture(curLayout, me.x, me.y);
      const nearestPrompt = nearest
        ? {
            item: nearest,
            label:
              nearest.type === 'chair'
                ? me.sittingChairId === nearest.id
                  ? 'Sitting'
                  : 'Sit'
                : nearest.type === 'floor_lamp'
                ? lampStates[nearest.id] === false
                  ? 'Lamp On'
                  : 'Lamp Off'
                : FURNITURE_SPECS[nearest.type]?.label ?? 'Interact',
          }
        : null;

      const toolNow = propsRef.current.adminTool;
      const dragNow = propsRef.current.catalogDragItem;
      const snapNow = propsRef.current.snapPx;
      const snapTile = (val: number) => Math.round((val * TILE_SIZE) / snapNow) * (snapNow / TILE_SIZE);

      let previewPlaceType: FurnitureItem['type'] | undefined;
      let previewDir: Direction | undefined;
      let previewFootprint = { w: 1, h: 1 };
      let previewPx = hoverTileRef.current.tx;
      let previewPy = hoverTileRef.current.ty;

      if (dragNow?.kind === 'furniture') {
        previewPlaceType = dragNow.furniture;
        previewDir = dragNow.dir;
        previewFootprint = getRotatedFootprint(dragNow.furniture, dragNow.dir);
        previewPx = Math.max(
          0,
          Math.min(curLayout.width - previewFootprint.w, snapTile(hoverWorldRef.current.fx - previewFootprint.w / 2))
        );
        previewPy = Math.max(
          0,
          Math.min(curLayout.height - previewFootprint.h, snapTile(hoverWorldRef.current.fy - previewFootprint.h / 2))
        );
      } else if (toolNow.kind === 'place_furniture') {
        previewPlaceType = toolNow.furniture;
        previewDir = toolNow.dir;
        previewFootprint = getRotatedFootprint(toolNow.furniture, toolNow.dir);
        previewPx = Math.max(
          0,
          Math.min(curLayout.width - previewFootprint.w, snapTile(hoverWorldRef.current.fx - previewFootprint.w / 2))
        );
        previewPy = Math.max(
          0,
          Math.min(curLayout.height - previewFootprint.h, snapTile(hoverWorldRef.current.fy - previewFootprint.h / 2))
        );
      }

      const editorPreview: EditorPreview | undefined = editMode
        ? {
            active: true,
            hoverTileX: previewPx,
            hoverTileY: previewPy,
            placeType: previewPlaceType,
            w: previewFootprint.w,
            h: previewFootprint.h,
            dir: previewDir,
            selectedId: propsRef.current.selectedFurnitureId,
            valid:
              hoverTileRef.current.tx >= 0 &&
              hoverTileRef.current.ty >= 0 &&
              hoverTileRef.current.tx < curLayout.width &&
              hoverTileRef.current.ty < curLayout.height,
          }
        : undefined;

      const shakeOffset =
        shakeRef.current > 0.1
          ? {
              x: (Math.random() - 0.5) * 2 * shakeRef.current,
              y: (Math.random() - 0.5) * 2 * shakeRef.current,
            }
          : undefined;

      renderOfficeScene({
        ctx,
        width: viewW,
        height: viewH,
        dpr,
        now,
        layout: curLayout,
        camera: cameraRef.current,
        lighting: curLighting,
        players: [me, ...Array.from(remoteSimsRef.current.values())],
        localUserId: uid,
        deskAssignments: assigns,
        deskCustomizations: customs,
        floorLampStates: lampStates,
        walkMarker: walkMarkerRef.current,
        hoveredItem: hoveredItemRef.current,
        nearestPrompt,
        jukeboxPlaying: jbPlaying,
        particles: pts,
        slashes: slashesRef.current,
        projectiles: projectilesRef.current,
        floatingTexts: floatingTextsRef.current,
        shakeOffset,
        editorPreview,
      });

      rafId = requestAnimationFrame(frame);
    };

    const startLoop = () => {
      if (rafId) return;
      lastTime = performance.now();
      rafId = requestAnimationFrame(frame);
    };

    const stopLoop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const onVisibilityChange = () => {
      if (document.hidden) stopLoop();
      else startLoop();
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', startLoop);
    window.addEventListener('pageshow', startLoop);
    if (!document.hidden) startLoop();

    return () => {
      stopLoop();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('focus', startLoop);
      window.removeEventListener('pageshow', startLoop);
      ro.disconnect();
    };
  }, [cameraRef]);

  const handleCanvasDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (!adminEditMode) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const { wx, wy } = unprojectScreen(
      e.clientX - rect.left,
      e.clientY - rect.top,
      cameraRef.current,
      rect.width,
      rect.height,
      0
    );
    hoverWorldRef.current = { fx: wx / TILE_SIZE, fy: wy / TILE_SIZE };
    hoverTileRef.current = { tx: Math.floor(wx / TILE_SIZE), ty: Math.floor(wy / TILE_SIZE) };
  };

  const handleCanvasDrop = (e: React.DragEvent<HTMLDivElement>) => {
    if (!adminEditMode) return;
    e.preventDefault();
    const raw = e.dataTransfer.getData('application/x-vo-item');
    let payload: CatalogDragPayload | null = catalogDragItem;
    if (raw) {
      try {
        payload = JSON.parse(raw) as CatalogDragPayload;
      } catch {
        // fallback to catalogDragItem
      }
    }
    if (!payload) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const { wx, wy } = unprojectScreen(
      e.clientX - rect.left,
      e.clientY - rect.top,
      cameraRef.current,
      rect.width,
      rect.height,
      0
    );
    const fx = wx / TILE_SIZE;
    const fy = wy / TILE_SIZE;

    if (payload.kind === 'furniture') {
      const fp = getRotatedFootprint(payload.furniture, payload.dir);
      const snap = propsRef.current.snapPx;
      const sx = Math.max(
        0,
        Math.min(layout.width - fp.w, Math.round(((fx - fp.w / 2) * TILE_SIZE) / snap) * (snap / TILE_SIZE))
      );
      const sy = Math.max(
        0,
        Math.min(layout.height - fp.h, Math.round(((fy - fp.h / 2) * TILE_SIZE) / snap) * (snap / TILE_SIZE))
      );
      callbacksRef.current.onDropCatalogItem?.(payload, sx, sy);
    } else {
      const tx = Math.max(0, Math.min(layout.width - 1, Math.floor(fx)));
      const ty = Math.max(0, Math.min(layout.height - 1, Math.floor(fy)));
      callbacksRef.current.onDropCatalogItem?.(payload, tx, ty);
    }
  };

  return (
    <div
      ref={containerRef}
      onDragOver={handleCanvasDragOver}
      onDrop={handleCanvasDrop}
      className="relative flex-1 h-full overflow-hidden bg-[#070b13]"
    >
      <canvas
        ref={canvasRef}
        onContextMenu={(e) => e.preventDefault()}
        className={`block w-full h-full ${
          adminEditMode && adminTool.kind === 'move' ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
        }`}
      />
      <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 bg-[#0d1422]/88 border border-[#243247] rounded-full px-3.5 py-1 text-[11px] text-slate-300 hidden md:flex items-center gap-3">
        <span>WASD / Right-Click Walk</span>
        <span className="text-slate-600">•</span>
        <span>Left-Click Attack</span>
        <span className="text-slate-600">•</span>
        <span>Q/R Turn • V 2D/2.5D</span>
        <span className="text-slate-600">•</span>
        <span>E / Click Props</span>
      </div>

      {/* Kill Feed (Top-Left) */}
      {killFeed.length > 0 && !adminEditMode && (
        <div className="pointer-events-none absolute top-12 left-3 z-20 flex flex-col gap-1.5">
          {killFeed.map((entry) => (
            <div
              key={entry.id}
              className="rounded-md border border-red-500/40 bg-[#0d1422]/90 px-2.5 py-1 text-[11px] font-medium text-red-200 shadow-lg"
            >
              💀 {entry.text}
            </div>
          ))}
        </div>
      )}

      {/* Local Combat HUD (Bottom-Left) */}
      {!adminEditMode && (
        <div className="pointer-events-none absolute bottom-3 left-3 z-20 w-56 rounded-xl border border-[#243247] bg-[#0d1422]/92 p-3 shadow-xl backdrop-blur-sm">
          <div className="flex items-center justify-between text-[11px] font-bold">
            <span className="text-slate-200 tracking-wide">HP</span>
            <div className="flex items-center gap-1.5">
              {hudState.isRegenerating && (
                <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-mono text-emerald-300 border border-emerald-500/40">
                  +REGEN
                </span>
              )}
              <span
                className={`font-mono ${
                  hudState.hp > 60
                    ? 'text-emerald-400'
                    : hudState.hp > 30
                    ? 'text-amber-300'
                    : 'text-red-400'
                }`}
              >
                {hudState.hp} / {hudState.maxHp}
              </span>
            </div>
          </div>
          <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-800 border border-slate-700/80">
            <div
              className={`h-full transition-all duration-100 ${
                hudState.hp > 60
                  ? 'bg-emerald-500'
                  : hudState.hp > 30
                  ? 'bg-amber-400'
                  : 'bg-red-500'
              }`}
              style={{ width: `${Math.max(0, Math.min(100, (hudState.hp / Math.max(1, hudState.maxHp)) * 100))}%` }}
            />
          </div>
          <div className="mt-2.5 flex items-center justify-between text-[10px]">
            <span className="text-slate-400">Weapon</span>
            <span className="font-semibold text-amber-300">{hudState.weaponLabel}</span>
          </div>
          <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full ${hudState.cooldownPct >= 1 ? 'bg-sky-400' : 'bg-amber-400/80'}`}
              style={{ width: `${Math.round(hudState.cooldownPct * 100)}%` }}
            />
          </div>
        </div>
      )}
      <MapControls
        zoomIndex={zoomIndex}
        viewMode={viewMode}
        adminEditMode={adminEditMode}
        onZoomIn={() => {
          const next = Math.min(ZOOM_STEPS.length - 1, cameraRef.current.zoomIndex + 1);
          cameraRef.current.zoomIndex = next;
          onZoomChange(next);
        }}
        onZoomOut={() => {
          const next = Math.max(0, cameraRef.current.zoomIndex - 1);
          cameraRef.current.zoomIndex = next;
          onZoomChange(next);
        }}
        onFitOffice={runFitOffice}
        onRecenter={() => {
          cameraFollowRef.current = true;
          cameraRef.current.x = localSimRef.current.x;
          cameraRef.current.y = localSimRef.current.y;
          if (cameraRef.current.zoomIndex === 0) {
            cameraRef.current.zoomIndex = 1;
            onZoomChange(1);
          }
        }}
        onRotateLeft={() => runRotate(-1)}
        onRotateRight={() => runRotate(1)}
        onToggleViewMode={runToggleView}
      />
    </div>
  );
};
