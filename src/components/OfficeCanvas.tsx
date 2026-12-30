import React, { useEffect, useRef } from 'react';
import { soundEngine } from '../audio/soundEngine';
import type { GymActivityKey } from '../data/dailyRituals';
import { FURNITURE_SPECS, getRotatedFootprint } from '../data/defaultOffice';
import {
  computeFitScale,
  fitCameraToOffice,
  getCenteredCameraTarget,
  projectWorld,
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
  stepCompanionPets,
  triggerPetReaction,
  type CompanionPetRenderItem,
  type CompanionPetSim,
} from '../engine/companionPet';
import {
  angleToDirection,
  getWeaponForSkin,
  WEAPON_SPECS,
  type ActiveProjectile,
  type ActiveSlashEffect,
} from '../engine/combat';
import {
  getFloorElevation,
  getFloorFurniture,
  getStairEntryTile,
} from '../engine/lowerFloor';
import {
  findAdjacentWalkableTile,
  findPath,
  getChairAtTile,
  isTileSolid,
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
  type FloorLevel,
  type FurnitureItem,
  type LightingMode,
  type OfficeLayout,
} from '../types/office';
import type {
  AttackPayload,
  EmotePayload,
  PresenceState,
  SoundboardPayload,
  VelocityPayload,
  WalkTargetPayload,
} from '../types/realtime';
import { MEME_SOUNDS, type MemeSoundId } from '../types/soundboard';
import type { AdminToolMode, CatalogDragPayload } from '../data/editorCatalog';
import { MapControls } from './MapControls';

export interface OfficeCanvasHandle {
  recenter: () => void;
  focusAt: (wx: number, wy: number) => void;
  fitOffice: () => void;
  rotateView: (steps: number) => void;
  toggleView: () => void;
  triggerLocalEmote: (emote: EmoteId) => void;
  triggerLocalSoundboard: (soundId: MemeSoundId) => void;
  applyRemoteSoundboard: (payload: SoundboardPayload) => void;
  showLocalSpeech: (text: string) => void;
  showRemoteSpeech: (userId: string, text: string) => void;
  applyRemoteWalk: (payload: WalkTargetPayload) => void;
  applyRemoteVel: (payload: VelocityPayload) => void;
  applyRemoteEmote: (payload: EmotePayload) => void;
  applyRemoteAttack: (payload: AttackPayload) => void;
  standUpLocal: () => void;
  respawnLocal: () => void;
  goToFloor: (floor: FloorLevel) => void;
  showWorkoutProgress: (kind: GymActivityKey, totalReps: number) => void;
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
  onSyncLocalState: (patch: Partial<PresenceState>) => void;
  onInteractFurniture: (item: FurnitureItem) => void;
  onChallengePlayer?: (player: PresenceState) => void;
  onStandFromChair: () => void;
  onLocalEmoteTriggered: (emote: EmoteId) => void;
  inputSuspended?: boolean;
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

const WORKOUT_BAR_PRESETS: Record<
  GymActivityKey,
  { durationMs: number; color: string; label: string }
> = {
  treadmill: { durationMs: 1800, color: '#22d3ee', label: 'CARDIO' },
  bench_press: { durationMs: 1600, color: '#f87171', label: 'BENCH' },
  dumbbell_rack: { durationMs: 1500, color: '#fb923c', label: 'CURLS' },
  pullup_rig: { durationMs: 1700, color: '#eab308', label: 'PULL-UPS' },
  punching_bag: { durationMs: 1300, color: '#fb7185', label: 'COMBO' },
  yoga_mat: { durationMs: 1600, color: '#2dd4bf', label: 'BREATH' },
};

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
  onSyncLocalState,
  onInteractFurniture,
  onChallengePlayer,
  onStandFromChair,
  onLocalEmoteTriggered,
  inputSuspended = false,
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
    inputSuspended,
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
    inputSuspended,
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
    onSyncLocalState,
    onInteractFurniture,
    onChallengePlayer,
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
    onSyncLocalState,
    onInteractFurniture,
    onChallengePlayer,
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
  const lastAttackAtRef = useRef<number>(0);
  const hasHoverWorldRef = useRef<boolean>(false);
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
  const cameraFollowRef = useRef(true);
  const upperAlphaRef = useRef(1);
  const lastReportedFloorRef = useRef<FloorLevel>(localPresence.floor ?? 1);
  const lastFloorIdRef = useRef<string | undefined>(localPresence.floorId);
  const companionPetsRef = useRef<Map<string, CompanionPetSim>>(new Map());
  const companionPetRenderRef = useRef<CompanionPetRenderItem[]>([]);
  const workoutBarRef = useRef<{
    startedAt: number;
    durationMs: number;
    label: string;
    color: string;
    totalReps: number;
  } | null>(null);

  const getPlayerCenterTarget = (cam: CameraState, p: SimPlayer) =>
    getCenteredCameraTarget(
      cam,
      p.x,
      p.y,
      (p.z ?? getFloorElevation(propsRef.current.layout, p.floor ?? 1)) + 12
    );

  const spawnConfetti = (wx: number, wy: number) => {
    const colors = ['#facc15', '#f472b6', '#38bdf8', '#4ade80', '#fb923c'];
    for (let i = 0; i < 24; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 34 + Math.random() * 82;
      particlesRef.current.push({
        x: wx,
        y: wy - 20,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 45,
        color: colors[i % colors.length],
        life: 1.25,
        maxLife: 1.25,
        kind: 'confetti',
      });
    }
  };

  const spawnEmoteBurst = (wx: number, wy: number, emote: EmoteId) => {
    switch (emote) {
      case 'wave': {
        for (let i = 0; i < 7; i++) {
          particlesRef.current.push({
            x: wx + (Math.random() - 0.5) * 24,
            y: wy - 26,
            vx: (Math.random() - 0.5) * 32,
            vy: -26 - Math.random() * 20,
            color: i % 2 === 0 ? '#fde047' : '#fef08a',
            life: 1.0,
            maxLife: 1.0,
            kind: 'spark',
            label: '✦',
          });
        }
        break;
      }
      case 'dance': {
        for (let i = 0; i < 6; i++) {
          particlesRef.current.push({
            x: wx + (Math.random() - 0.5) * 26,
            y: wy - 24,
            vx: (Math.random() - 0.5) * 34,
            vy: -24 - Math.random() * 22,
            color: i % 2 === 0 ? '#f472b6' : '#38bdf8',
            life: 1.25,
            maxLife: 1.25,
            kind: 'note',
            label: i % 2 === 0 ? '♪' : '♫',
          });
        }
        break;
      }
      case 'coffee': {
        for (let i = 0; i < 7; i++) {
          particlesRef.current.push({
            x: wx + (Math.random() - 0.5) * 14,
            y: wy - 22,
            vx: (Math.random() - 0.5) * 10,
            vy: -18 - Math.random() * 14,
            color: 'rgba(254, 243, 199, 0.85)',
            life: 1.1,
            maxLife: 1.1,
            kind: 'steam',
          });
        }
        break;
      }
      case 'heart': {
        for (let i = 0; i < 8; i++) {
          particlesRef.current.push({
            x: wx + (Math.random() - 0.5) * 26,
            y: wy - 22,
            vx: (Math.random() - 0.5) * 26,
            vy: -28 - Math.random() * 24,
            color: i % 2 === 0 ? '#fb7185' : '#f43f5e',
            life: 1.2,
            maxLife: 1.2,
            kind: 'note',
            label: '♥',
          });
        }
        break;
      }
      case 'sweat': {
        for (let i = 0; i < 6; i++) {
          particlesRef.current.push({
            x: wx + (Math.random() - 0.5) * 20,
            y: wy - 26,
            vx: (Math.random() - 0.5) * 28,
            vy: -8 + Math.random() * 12,
            color: '#60a5fa',
            life: 0.95,
            maxLife: 0.95,
            kind: 'spark',
            label: '💧',
          });
        }
        break;
      }
      case 'party': {
        spawnConfetti(wx, wy);
        break;
      }
      case 'focus': {
        for (let i = 0; i < 9; i++) {
          const ang = (i / 9) * Math.PI * 2;
          particlesRef.current.push({
            x: wx + Math.cos(ang) * 8,
            y: wy - 20 + Math.sin(ang) * 6,
            vx: Math.cos(ang) * 44,
            vy: Math.sin(ang) * 32 - 20,
            color: i % 2 === 0 ? '#facc15' : '#38bdf8',
            life: 0.9,
            maxLife: 0.9,
            kind: 'spark',
            label: i % 3 === 0 ? '⚡' : undefined,
          });
        }
        break;
      }
    }
  };

  const spawnSoundboardBurst = (wx: number, wy: number, soundId: MemeSoundId) => {
    const meta = MEME_SOUNDS[soundId];
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2;
      const spd = 28 + Math.random() * 52;
      particlesRef.current.push({
        x: wx,
        y: wy - 22,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 24,
        color: meta.accent,
        life: 0.95 + Math.random() * 0.25,
        maxLife: 1.2,
        kind: 'spark',
        label: i % 4 === 0 ? meta.icon : undefined,
      });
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
    if (localPresence.floorId === lastFloorIdRef.current) return;
    lastFloorIdRef.current = localPresence.floorId;
    const me = localSimRef.current;
    const nextFloor: FloorLevel = localPresence.floor ?? 1;
    me.x = localPresence.x;
    me.y = localPresence.y;
    me.floor = nextFloor;
    me.z = getFloorElevation(layout, nextFloor);
    me.dir = 'down';
    me.vx = 0;
    me.vy = 0;
    me.path = [];
    me.isMoving = false;
    me.sittingChairId = null;
    me.targetX = null;
    me.targetY = null;
    walkMarkerRef.current = null;
    pendingInteractRef.current = null;
    lastVelVectorRef.current = { vx: 0, vy: 0 };
    lastReportedFloorRef.current = nextFloor;
    const container = containerRef.current;
    if (container) {
      cameraRef.current.baseScale = computeFitScale(
        cameraRef.current,
        layout.width * TILE_SIZE,
        layout.height * TILE_SIZE,
        container.clientWidth,
        container.clientHeight
      );
    }
    cameraFollowRef.current = true;
    const tgt = getCenteredCameraTarget(cameraRef.current, me.x, me.y, (me.z ?? 0) + 12);
    cameraRef.current.x = tgt.x;
    cameraRef.current.y = tgt.y;
    velSeqRef.current += 1;
    callbacksRef.current.onBroadcastVel({
      userId: propsRef.current.localUserId,
      x: me.x,
      y: me.y,
      vx: 0,
      vy: 0,
      dir: 'down',
      floor: nextFloor,
      floorId: localPresence.floorId,
      sittingChairId: null,
      seq: velSeqRef.current,
    });
  }, [localPresence.floorId, localPresence.x, localPresence.y, localPresence.floor, layout, cameraRef]);

  useEffect(() => {
    const map = remoteSimsRef.current;
    const activeIds = new Set<string>();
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
        const tgt = getPlayerCenterTarget(cameraRef.current, localSimRef.current);
        cameraRef.current.x = tgt.x;
        cameraRef.current.y = tgt.y;
      },
      focusAt: (wx: number, wy: number) => {
        cameraFollowRef.current = false;
        const tgt = getCenteredCameraTarget(
          cameraRef.current,
          wx,
          wy,
          getFloorElevation(propsRef.current.layout, 1) + 12
        );
        cameraRef.current.x = tgt.x;
        cameraRef.current.y = tgt.y;
      },
      fitOffice: runFitOffice,
      rotateView: runRotate,
      toggleView: runToggleView,
      triggerLocalEmote: (emote: EmoteId) => {
        const me = localSimRef.current;
        me.activeEmote = emote;
        me.emoteExpiresAt = emote === 'dance' ? null : performance.now() + 2600;
        spawnEmoteBurst(me.x, me.y, emote);
        triggerPetReaction(companionPetsRef.current, me.userId, 'cheer', performance.now(), 1800);
        soundEngine.playEmoteSfx(emote);
      },
      triggerLocalSoundboard: (soundId: MemeSoundId) => {
        const me = localSimRef.current;
        const meta = MEME_SOUNDS[soundId];
        me.sfxText = `${meta.icon} ${meta.caption}`;
        me.sfxColor = meta.accent;
        me.sfxExpiresAt = performance.now() + 2400;
        spawnSoundboardBurst(me.x, me.y, soundId);
        soundEngine.playMemeSound(soundId);
      },
      applyRemoteSoundboard: (payload: SoundboardPayload) => {
        const meta = MEME_SOUNDS[payload.soundId];
        if (!meta) return;
        const r = remoteSimsRef.current.get(payload.userId) ?? lastKnownRemoteRef.current.get(payload.userId);
        if (r) {
          r.sfxText = `${meta.icon} ${meta.caption}`;
          r.sfxColor = meta.accent;
          r.sfxExpiresAt = performance.now() + 2400;
          spawnSoundboardBurst(r.x, r.y, payload.soundId);
        }
        soundEngine.playMemeSound(payload.soundId);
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
          if (!propsRef.current.peers[payload.userId]) return;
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
          payload.toTileY,
          payload.floor ?? r.floor,
          payload.toFloor ?? payload.floor ?? r.floor
        );
        if (payload.floor === 0 || payload.floor === 1) {
          r.floor = payload.floor;
        }
      },
      applyRemoteVel: (payload: VelocityPayload) => {
        let r = remoteSimsRef.current.get(payload.userId);
        if (!r) {
          if (!propsRef.current.peers[payload.userId]) return;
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
        if (payload.floor === 0 || payload.floor === 1) {
          r.floor = payload.floor;
        }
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
          if (!propsRef.current.peers[payload.userId]) return;
          const cached = lastKnownRemoteRef.current.get(payload.userId);
          if (!cached) return;
          remoteSimsRef.current.set(payload.userId, cached);
          r = cached;
        }
        r.activeEmote = payload.emote;
        r.emoteExpiresAt =
          payload.emote && payload.emote !== 'dance' ? performance.now() + 2600 : null;
        if (payload.emote) {
          spawnEmoteBurst(r.x, r.y, payload.emote);
          soundEngine.playEmoteSfx(payload.emote);
        }
      },
      applyRemoteAttack: (payload: AttackPayload) => {
        if (payload.duelId || payload.attackerId === propsRef.current.localUserId) return;
        let r = remoteSimsRef.current.get(payload.attackerId);
        if (!r) {
          if (!propsRef.current.peers[payload.attackerId]) return;
          const cached = lastKnownRemoteRef.current.get(payload.attackerId);
          if (!cached) return;
          remoteSimsRef.current.set(payload.attackerId, cached);
          r = cached;
        }
        const weapon = WEAPON_SPECS[payload.weaponId] ?? WEAPON_SPECS.fists;
        const floor = payload.floor ?? r.floor ?? 1;
        spawnOfficeAttackVisual(
          r,
          weapon,
          payload.originX,
          payload.originY,
          floor,
          payload.angle,
          payload.attackId,
          false
        );
      },
      standUpLocal: () => {
        localSimRef.current.sittingChairId = null;
      },
      showWorkoutProgress: (kind: GymActivityKey, totalReps: number) => {
        const preset = WORKOUT_BAR_PRESETS[kind];
        if (!preset) return;
        const me = localSimRef.current;
        const now = performance.now();
        workoutBarRef.current = {
          startedAt: now,
          durationMs: preset.durationMs,
          label: preset.label,
          color: preset.color,
          totalReps,
        };
        triggerPetReaction(companionPetsRef.current, me.userId, 'cheer', now, 1600);
        for (let i = 0; i < 10; i++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 34 + Math.random() * 56;
          particlesRef.current.push({
            x: me.x,
            y: me.y - 18,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 30,
            color: preset.color,
            life: 0.65,
            maxLife: 0.65,
            kind: 'spark',
            label: kind === 'yoga_mat' ? '✦' : '•',
          });
        }
      },
      goToFloor: (targetFloor: FloorLevel) => {
        const curLayout = propsRef.current.layout;
        const me = localSimRef.current;
        if (!curLayout.lowerFloor) return;
        if (me.floor === targetFloor) {
          cameraFollowRef.current = true;
          const tgt = getPlayerCenterTarget(cameraRef.current, me);
          cameraRef.current.x = tgt.x;
          cameraRef.current.y = tgt.y;
          return;
        }
        const stair = curLayout.lowerFloor.stairs[0];
        if (!stair) return;
        const dest = getStairEntryTile(stair, targetFloor);
        const myTile = pxToTile(me.x, me.y);
        const path = findPath(curLayout, myTile.tx, myTile.ty, dest.x, dest.y, me.floor, targetFloor);
        if (path.length > 0) {
          pendingInteractRef.current = null;
          me.path = path;
          walkMarkerRef.current = { x: dest.x, y: dest.y, until: performance.now() + 1400 };
          cameraFollowRef.current = true;
          callbacksRef.current.onBroadcastWalk({
            userId: propsRef.current.localUserId,
            fromX: me.x,
            fromY: me.y,
            toTileX: dest.x,
            toTileY: dest.y,
            floor: me.floor,
            toFloor: targetFloor,
            sentAt: Date.now(),
          });
        }
      },
      respawnLocal: () => {
        const curLayout = propsRef.current.layout;
        localSimRef.current.floor = 1;
        localSimRef.current.z = getFloorElevation(curLayout, 1);
        const sx = Math.max(1, Math.min(curLayout.width - 2, Math.round(curLayout.spawn.x)));
        const sy = Math.max(1, Math.min(curLayout.height - 2, Math.round(curLayout.spawn.y)));
        let bestX = sx;
        let bestY = sy;
        if (isTileSolid(curLayout, sx, sy)) {
          outer: for (let radius = 1; radius <= 8; radius++) {
            for (let dy = -radius; dy <= radius; dy++) {
              for (let dx = -radius; dx <= radius; dx++) {
                if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
                const tx = sx + dx;
                const ty = sy + dy;
                if (tx < 1 || ty < 1 || tx >= curLayout.width - 1 || ty >= curLayout.height - 1) continue;
                if (!isTileSolid(curLayout, tx, ty)) {
                  bestX = tx;
                  bestY = ty;
                  break outer;
                }
              }
            }
          }
        }
        const wx = (bestX + 0.5) * TILE_SIZE;
        const wy = (bestY + 0.5) * TILE_SIZE;
        const me = localSimRef.current;
        me.x = wx;
        me.y = wy;
        me.dir = 'down';
        me.vx = 0;
        me.vy = 0;
        me.path = [];
        me.isMoving = false;
        me.sittingChairId = null;
        me.targetX = null;
        me.targetY = null;
        walkMarkerRef.current = null;
        pendingInteractRef.current = null;
        lastVelVectorRef.current = { vx: 0, vy: 0 };
        cameraFollowRef.current = true;
        const tgt = getPlayerCenterTarget(cameraRef.current, me);
        cameraRef.current.x = tgt.x;
        cameraRef.current.y = tgt.y;
        if (cameraRef.current.zoomIndex === 0) {
          cameraRef.current.zoomIndex = 1;
          callbacksRef.current.onZoomChange(1);
        }
        saveLocalSpot(propsRef.current.localUserId, {
          x: wx,
          y: wy,
          dir: 'down',
          sittingChairId: null,
          status: me.status,
          customStatus: me.customStatus,
        });
        callbacksRef.current.onBroadcastVel({
          userId: propsRef.current.localUserId,
          x: wx,
          y: wy,
          vx: 0,
          vy: 0,
          dir: 'down',
          sittingChairId: null,
          seq: ++velSeqRef.current,
        });
        callbacksRef.current.onSyncLocalState({
          x: wx,
          y: wy,
          dir: 'down',
          sittingChairId: null,
        });
        soundEngine.playSfx('respawn');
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
      if (document.querySelector('[data-hud-modal="true"]')) return true;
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
        cameraFollowRef.current = true;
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
        floor: me.floor,
        sittingChairId: me.sittingChairId,
        seq: velSeqRef.current,
      });
      if (vx === 0 && vy === 0) {
        callbacksRef.current.onSyncLocalState({
          x: me.x,
          y: me.y,
          dir: me.dir,
          floor: me.floor,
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
      if (propsRef.current.inputSuspended) return;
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

      if (e.code === 'Space' || e.code === 'KeyF') {
        if (!propsRef.current.adminEditMode) {
          e.preventDefault();
          triggerLocalAttack();
        }
        return;
      }

      if (e.code === 'KeyE') {
        const me = localSimRef.current;
        const nearest = findNearestInteractiveFurniture(propsRef.current.layout, me.x, me.y, 1.65, me.floor);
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

  useEffect(() => {
    if (!inputSuspended) return;
    if (keysDownRef.current.size === 0) return;
    keysDownRef.current.clear();
    lastVelVectorRef.current = { vx: 0, vy: 0 };
    const me = localSimRef.current;
    me.vx = 0;
    me.vy = 0;
    me.isMoving = false;
    velSeqRef.current += 1;
    callbacksRef.current.onBroadcastVel({
      userId: propsRef.current.localUserId,
      x: me.x,
      y: me.y,
      vx: 0,
      vy: 0,
      dir: me.dir,
      floor: me.floor,
      sittingChairId: me.sittingChairId,
      seq: velSeqRef.current,
    });
    callbacksRef.current.onSyncLocalState({
      x: me.x,
      y: me.y,
      dir: me.dir,
      floor: me.floor,
      sittingChairId: me.sittingChairId,
    });
  }, [inputSuspended]);

  const spawnOfficeAttackVisual = (
    attacker: SimPlayer,
    weapon: ReturnType<typeof getWeaponForSkin>,
    ox: number,
    oy: number,
    floor: FloorLevel,
    angle: number,
    attackId: string,
    isLocalOwned: boolean
  ) => {
    const now = performance.now();
    const z = getFloorElevation(propsRef.current.layout, floor);
    attacker.dir = angleToDirection(angle);
    attacker.attackAnimUntil = now + 260;
    attacker.attackAngle = angle;
    soundEngine.playSfx(weapon.sfx);

    if (weapon.kind === 'melee' || weapon.kind === 'melee_aoe') {
      slashesRef.current.push({
        id: attackId,
        weaponId: weapon.id,
        x: ox,
        y: oy,
        z,
        floor,
        angle,
        range: weapon.range,
        arcRad: weapon.arcRad ?? Math.PI * 0.72,
        color: weapon.color,
        glow: weapon.glow,
        kind: weapon.kind === 'melee_aoe' ? 'shockwave' : 'arc',
        createdAt: now,
        durationMs: weapon.kind === 'melee_aoe' ? 300 : 210,
      });
    } else {
      const spd = weapon.speed ?? 380;
      projectilesRef.current.push({
        id: `${attackId}-p`,
        attackId,
        ownerId: attacker.userId,
        ownerName: attacker.displayName,
        weaponId: weapon.id,
        x: ox + Math.cos(angle) * 14,
        y: oy + Math.sin(angle) * 14,
        z,
        floor,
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

    // Small visual spark burst (no damage)
    const count = weapon.kind === 'melee_aoe' ? 10 : 6;
    for (let i = 0; i < count; i++) {
      const spread = weapon.kind === 'melee_aoe' ? Math.PI * 2 : 1.0;
      const a = angle + (Math.random() - 0.5) * spread;
      const spd = 45 + Math.random() * 75;
      particlesRef.current.push({
        x: ox + Math.cos(angle) * 12,
        y: oy + Math.sin(angle) * 12,
        z,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        color: i % 2 === 0 ? weapon.color : weapon.glow,
        life: 0.25 + Math.random() * 0.18,
        maxLife: 0.43,
        kind: 'spark',
      });
    }
  };

  const triggerLocalAttack = (overrideTargetWorld?: { wx: number; wy: number }) => {
    if (propsRef.current.inputSuspended || propsRef.current.adminEditMode) return;
    const me = localSimRef.current;
    const now = performance.now();
    const weapon = getWeaponForSkin(me.avatar.skin);
    if (now - lastAttackAtRef.current < weapon.cooldownMs) return;
    lastAttackAtRef.current = now;

    let tx: number;
    let ty: number;
    if (overrideTargetWorld) {
      tx = overrideTargetWorld.wx;
      ty = overrideTargetWorld.wy;
    } else if (hasHoverWorldRef.current) {
      tx = hoverWorldRef.current.fx * TILE_SIZE;
      ty = hoverWorldRef.current.fy * TILE_SIZE;
    } else {
      const dirAngle =
        me.dir === 'right' ? 0 : me.dir === 'down' ? Math.PI / 2 : me.dir === 'left' ? Math.PI : -Math.PI / 2;
      tx = me.x + Math.cos(dirAngle) * 120;
      ty = me.y + Math.sin(dirAngle) * 120;
    }

    const angle = Math.atan2(ty - me.y, tx - me.x);
    const attackId = `off-atk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    spawnOfficeAttackVisual(me, weapon, me.x, me.y, me.floor, angle, attackId, true);
    callbacksRef.current.onBroadcastAttack?.({
      attackId,
      attackerId: me.userId,
      attackerName: me.displayName,
      weaponId: weapon.id,
      originX: me.x,
      originY: me.y,
      targetX: tx,
      targetY: ty,
      angle,
      floor: me.floor,
      sentAt: Date.now(),
    });
  };

  const interactWithFurniture = (item: FurnitureItem) => {
    const me = localSimRef.current;
    if (item.type === 'chair') {
      const anchor = getChairSeatAnchor(item, propsRef.current.layout, me.floor);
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
        floor: me.floor,
        sittingChairId: item.id,
        seq: velSeqRef.current,
      });
      callbacksRef.current.onSyncLocalState({
        x: me.x,
        y: me.y,
        dir: me.dir,
        floor: me.floor,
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

    const findTopFurnitureAt = (layoutNow: OfficeLayout, ftx: number, fty: number, floor: FloorLevel = 1) => {
      const list = getFloorFurniture(layoutNow, floor);
      for (let i = list.length - 1; i >= 0; i--) {
        const f = list[i];
        if (f.type === 'rug_lounge' || f.type === 'rug_entry') continue;
        if (ftx >= f.x && ftx < f.x + f.w && fty >= f.y && fty < f.y + f.h) return f;
      }
      for (let i = list.length - 1; i >= 0; i--) {
        const f = list[i];
        if (ftx >= f.x && ftx < f.x + f.w && fty >= f.y && fty < f.y + f.h) return f;
      }
      return null;
    };

    const screenToWorldTile = (clientX: number, clientY: number): {
      wx: number;
      wy: number;
      fx: number;
      fy: number;
      tx: number;
      ty: number;
      floor: FloorLevel;
    } => {
      const rect = canvas.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      const layoutNow = propsRef.current.layout;
      const cam = cameraRef.current;

      if (layoutNow.lowerFloor && !propsRef.current.adminEditMode) {
        if (cam.viewMode === '2.5d') {
          if (upperAlphaRef.current > 0.35) {
            const elev = layoutNow.lowerFloor.elevationPx;
            const u = unprojectScreen(sx, sy, cam, rect.width, rect.height, elev);
            const utx = Math.floor(u.wx / TILE_SIZE);
            const uty = Math.floor(u.wy / TILE_SIZE);
            if (
              utx >= 0 &&
              uty >= 0 &&
              utx < layoutNow.width &&
              uty < layoutNow.height &&
              layoutNow.tiles[uty]?.[utx] !== 'void' &&
              layoutNow.tiles[uty]?.[utx] !== 'empty'
            ) {
              return { wx: u.wx, wy: u.wy, fx: u.wx / TILE_SIZE, fy: u.wy / TILE_SIZE, tx: utx, ty: uty, floor: 1 };
            }
          }
          const l = unprojectScreen(sx, sy, cam, rect.width, rect.height, 0);
          return {
            wx: l.wx,
            wy: l.wy,
            fx: l.wx / TILE_SIZE,
            fy: l.wy / TILE_SIZE,
            tx: Math.floor(l.wx / TILE_SIZE),
            ty: Math.floor(l.wy / TILE_SIZE),
            floor: 0,
          };
        } else {
          // Flat 2D: clicking inside 'void' while on 2F targets 1F downstairs
          const d = unprojectScreen(sx, sy, cam, rect.width, rect.height, 0);
          const dtx = Math.floor(d.wx / TILE_SIZE);
          const dty = Math.floor(d.wy / TILE_SIZE);
          const myFloor = localSimRef.current.floor;
          const upperT = layoutNow.tiles[dty]?.[dtx];
          const pickFloor: FloorLevel =
            myFloor === 1 && (upperT === 'void' || upperT === 'empty') ? 0 : myFloor;
          return {
            wx: d.wx,
            wy: d.wy,
            fx: d.wx / TILE_SIZE,
            fy: d.wy / TILE_SIZE,
            tx: dtx,
            ty: dty,
            floor: pickFloor,
          };
        }
      }

      const { wx, wy } = unprojectScreen(sx, sy, cam, rect.width, rect.height, 0);
      return {
        wx,
        wy,
        fx: wx / TILE_SIZE,
        fy: wy / TILE_SIZE,
        tx: Math.floor(wx / TILE_SIZE),
        ty: Math.floor(wy / TILE_SIZE),
        floor: 1,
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
      hasHoverWorldRef.current = true;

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

      const { wx, wy, fx, fy, tx, ty, floor: clickedFloor } = screenToWorldTile(e.clientX, e.clientY);
      if (e.button === 2) {
        if (!propsRef.current.adminEditMode && !propsRef.current.inputSuspended) {
          triggerLocalAttack({ wx, wy });
        }
        return;
      }
      if (e.button !== 0) return;
      const layoutNow = propsRef.current.layout;
      if (tx < 0 || ty < 0 || tx >= layoutNow.width || ty >= layoutNow.height) return;

      if (propsRef.current.adminEditMode) {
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

      // Left-click another player in the office to challenge them to a duel
      if (callbacksRef.current.onChallengePlayer) {
        let clickedPlayer: SimPlayer | null = null;
        let bestDist = Infinity;
        for (const r of remoteSimsRef.current.values()) {
          if (Math.abs(r.x - wx) <= 20 && wy >= r.y - 34 && wy <= r.y + 10) {
            const d = Math.hypot(r.x - wx, r.y - 12 - wy);
            if (d < bestDist) {
              bestDist = d;
              clickedPlayer = r;
            }
          }
        }
        if (clickedPlayer) {
          const peer =
            propsRef.current.peers[clickedPlayer.userId] ?? {
              userId: clickedPlayer.userId,
              displayName: clickedPlayer.displayName,
              roleTitle: clickedPlayer.roleTitle,
              role: clickedPlayer.role,
              avatar: clickedPlayer.avatar,
              status: clickedPlayer.status,
              customStatus: clickedPlayer.customStatus,
              heldItem: clickedPlayer.heldItem,
              x: clickedPlayer.x,
              y: clickedPlayer.y,
              dir: clickedPlayer.dir,
              sittingChairId: clickedPlayer.sittingChairId,
              activeEmote: clickedPlayer.activeEmote,
              lastSeen: Date.now(),
            };
          callbacksRef.current.onChallengePlayer(peer);
          return;
        }
      }

      const clickedItem = findTopFurnitureAt(layoutNow, fx, fy, clickedFloor);

      if (clickedItem && clickedItem.type === 'chair') {
        const myTile = pxToTile(me.x, me.y);
        const goalTx = Math.floor(clickedItem.x);
        const goalTy = Math.floor(clickedItem.y);
        if (myTile.tx === goalTx && myTile.ty === goalTy && me.floor === clickedFloor) {
          interactWithFurniture(clickedItem);
          return;
        }
        const path = findPath(layoutNow, myTile.tx, myTile.ty, goalTx, goalTy, me.floor, clickedFloor);
        if (path.length > 0) {
          pendingInteractRef.current = clickedItem;
          me.path = path;
          walkMarkerRef.current = { x: goalTx, y: goalTy, until: performance.now() + 1200 };
          cameraFollowRef.current = true;
          callbacksRef.current.onBroadcastWalk({
            userId: propsRef.current.localUserId,
            fromX: me.x,
            fromY: me.y,
            toTileX: goalTx,
            toTileY: goalTy,
            floor: me.floor,
            toFloor: clickedFloor,
            sentAt: Date.now(),
          });
        }
        return;
      }

      if (clickedItem && FURNITURE_SPECS[clickedItem.type]?.interactive) {
        const myTile = pxToTile(me.x, me.y);
        const cx = Math.max(clickedItem.x, Math.min(myTile.tx, clickedItem.x + clickedItem.w - 1));
        const cy = Math.max(clickedItem.y, Math.min(myTile.ty, clickedItem.y + clickedItem.h - 1));
        if (me.floor === clickedFloor && Math.hypot(myTile.tx - cx, myTile.ty - cy) <= 1.65) {
          interactWithFurniture(clickedItem);
          return;
        }
        const adj = findAdjacentWalkableTile(layoutNow, clickedItem, myTile.tx, myTile.ty, clickedFloor);
        if (adj) {
          const path = findPath(layoutNow, myTile.tx, myTile.ty, adj.x, adj.y, me.floor, clickedFloor);
          if (path.length > 0) {
            pendingInteractRef.current = clickedItem;
            me.path = path;
            walkMarkerRef.current = { x: adj.x, y: adj.y, until: performance.now() + 1200 };
            cameraFollowRef.current = true;
            callbacksRef.current.onBroadcastWalk({
              userId: propsRef.current.localUserId,
              fromX: me.x,
              fromY: me.y,
              toTileX: adj.x,
              toTileY: adj.y,
              floor: me.floor,
              toFloor: clickedFloor,
              sentAt: Date.now(),
            });
          }
        }
        return;
      }

      const myTile = pxToTile(me.x, me.y);
      const path = findPath(layoutNow, myTile.tx, myTile.ty, tx, ty, me.floor, clickedFloor);
      if (path.length > 0) {
        pendingInteractRef.current = null;
        me.path = path;
        walkMarkerRef.current = { x: tx, y: ty, until: performance.now() + 1200 };
        cameraFollowRef.current = true;
        callbacksRef.current.onBroadcastWalk({
          userId: propsRef.current.localUserId,
          fromX: me.x,
          fromY: me.y,
          toTileX: tx,
          toTileY: ty,
          floor: me.floor,
          toFloor: clickedFloor,
          sentAt: Date.now(),
        });
      }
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

    const onContextMenu = (e: MouseEvent) => {
      if (!propsRef.current.adminEditMode && !propsRef.current.inputSuspended) {
        e.preventDefault();
      }
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('contextmenu', onContextMenu);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('contextmenu', onContextMenu);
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
    let dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));

    const resize = () => {
      viewW = container.clientWidth;
      viewH = container.clientHeight;
      dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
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
    const initTgt = getPlayerCenterTarget(cameraRef.current, localSimRef.current);
    cameraRef.current.x = initTgt.x;
    cameraRef.current.y = initTgt.y;
    cameraFollowRef.current = true;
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
          floor: me.floor,
          sittingChairId: me.sittingChairId,
          seq: velSeqRef.current,
        });
      }

      if (me.floor !== lastReportedFloorRef.current) {
        lastReportedFloorRef.current = me.floor;
        callbacksRef.current.onSyncLocalState({
          x: me.x,
          y: me.y,
          dir: me.dir,
          floor: me.floor,
          sittingChairId: me.sittingChairId,
        });
      }

      if (stepRes.arrivedTile) {
        const arrivedChair = getChairAtTile(
          curLayout,
          stepRes.arrivedTile.x,
          stepRes.arrivedTile.y,
          me.floor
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
            floor: me.floor,
            sittingChairId: me.sittingChairId,
          });
        }
      }

      if (me.sfxText && me.sfxExpiresAt && now >= me.sfxExpiresAt) {
        me.sfxText = null;
      }

      for (const r of remoteSimsRef.current.values()) {
        stepRemotePlayer(r, curLayout, dt, now);
        if (r.sfxText && r.sfxExpiresAt && now >= r.sfxExpiresAt) {
          r.sfxText = null;
        }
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

      // Step visual-only office slashes & projectiles (no damage)
      const slashes = slashesRef.current;
      for (let i = slashes.length - 1; i >= 0; i--) {
        if (now - slashes[i].createdAt >= slashes[i].durationMs) {
          slashes.splice(i, 1);
        }
      }

      const projs = projectilesRef.current;
      for (let i = projs.length - 1; i >= 0; i--) {
        const proj = projs[i];
        const weapon = WEAPON_SPECS[proj.weaponId] ?? WEAPON_SPECS.fists;
        proj.spin += dt * 18;
        if (weapon.kind === 'boomerang' && proj.returning) {
          const owner =
            proj.ownerId === me.userId ? me : remoteSimsRef.current.get(proj.ownerId);
          if (!owner) {
            projs.splice(i, 1);
            continue;
          }
          const dx = owner.x - proj.x;
          const dy = owner.y - proj.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 18) {
            projs.splice(i, 1);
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

        const ptx = Math.floor(proj.x / TILE_SIZE);
        const pty = Math.floor(proj.y / TILE_SIZE);
        const hitWall =
          ptx < 0 ||
          pty < 0 ||
          ptx >= curLayout.width ||
          pty >= curLayout.height ||
          isTileSolid(curLayout, ptx, pty, { floor: proj.floor ?? 1 });

        if (weapon.kind === 'boomerang') {
          if (!proj.returning && (proj.travelled >= proj.maxRange || hitWall)) {
            proj.returning = true;
          } else if (proj.returning && proj.travelled >= proj.maxRange * 2.5) {
            projs.splice(i, 1);
            continue;
          }
        } else if (hitWall || proj.travelled >= proj.maxRange) {
          if (hitWall) {
            for (let k = 0; k < 4; k++) {
              const a = Math.random() * Math.PI * 2;
              particlesRef.current.push({
                x: proj.x,
                y: proj.y,
                z: proj.z ?? 0,
                vx: Math.cos(a) * 55,
                vy: Math.sin(a) * 55,
                color: proj.color,
                life: 0.22,
                maxLife: 0.22,
                kind: 'spark',
              });
            }
          }
          projs.splice(i, 1);
          continue;
        }
      }

      if (cameraFollowRef.current) {
        const tgt = getPlayerCenterTarget(cameraRef.current, me);
        const alpha = 1 - Math.exp(-14 * dt);
        cameraRef.current.x += (tgt.x - cameraRef.current.x) * alpha;
        cameraRef.current.y += (tgt.y - cameraRef.current.y) * alpha;
      }

      if (
        !autoIdleSentRef.current &&
        me.status === 'working' &&
        Date.now() - lastInputTimeRef.current >= INACTIVITY_MS
      ) {
        autoIdleSentRef.current = true;
        callbacksRef.current.onSyncLocalState({ status: 'idle' });
      }

      // Smooth Sims-style auto-cutaway when player walks underneath the 2F overhang
      let targetUpperAlpha = 1;
      if (curLayout.lowerFloor && !editMode) {
        if (me.floor === 1) {
          targetUpperAlpha = 1;
        } else {
          const mtx = Math.floor(me.x / TILE_SIZE);
          const mty = Math.floor(me.y / TILE_SIZE);
          const aboveTile = curLayout.tiles[mty]?.[mtx];
          targetUpperAlpha = aboveTile === 'void' || aboveTile === 'empty' ? 0.86 : 0.18;
        }
      }
      upperAlphaRef.current += (targetUpperAlpha - upperAlphaRef.current) * Math.min(1, dt * 8);

      const nearest = findNearestInteractiveFurniture(curLayout, me.x, me.y, 1.65, me.floor);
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
                : nearest.type === 'arcade_cabinet'
                ? 'Play Arcade'
                : nearest.type === 'roulette_table'
                ? 'Play Roulette'
                : nearest.type === 'treadmill'
                ? 'Treadmill'
                : nearest.type === 'bench_press'
                ? 'Bench Press'
                : nearest.type === 'dumbbell_rack'
                ? 'Dumbbell Rack'
                : nearest.type === 'yoga_mat'
                ? 'Yoga & Breath'
                : nearest.type === 'punching_bag'
                ? 'Punching Bag'
                : nearest.type === 'pullup_rig'
                ? 'Pull-up Rig'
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

      const allPlayers = [me, ...Array.from(remoteSimsRef.current.values())];
      if (
        companionPetsRef.current.size === 0 &&
        !allPlayers.some((pl) => pl.avatar.pet && pl.avatar.pet.species !== 'none')
      ) {
        companionPetRenderRef.current = [];
      } else {
        companionPetRenderRef.current = stepCompanionPets(
          companionPetsRef.current,
          allPlayers.map((pl) => ({
            userId: pl.userId,
            x: pl.x,
            y: pl.y,
            dir: pl.dir,
            status: pl.status,
            isMoving: pl.isMoving,
            sittingChairId: pl.sittingChairId,
            activeEmote: pl.activeEmote,
            pet: pl.avatar.pet,
          })),
          dt,
          now,
          curLayout
        );
      }

      renderOfficeScene({
        ctx,
        width: viewW,
        height: viewH,
        dpr,
        now,
        layout: curLayout,
        camera: cameraRef.current,
        lighting: curLighting,
        players: allPlayers,
        companionPets: companionPetRenderRef.current,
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
        upperFloorAlpha: upperAlphaRef.current,
        editorPreview,
      });

      // Client-only floating workout rep progress bar (0 network messages)
      const wb = workoutBarRef.current;
      if (!editMode && !me.isDead && wb) {
        const elapsed = Math.max(0, now - wb.startedAt);
        if (elapsed >= wb.durationMs) {
          workoutBarRef.current = null;
        } else {
          const pct = Math.min(1, elapsed / wb.durationMs);
          const pos = projectWorld(me.x, me.y, 46, cameraRef.current, viewW, viewH);
          const bw = 92;
          const bh = 18;
          const bx = Math.round(Math.max(8, Math.min(viewW - bw - 8, pos.sx - bw / 2)));
          const by = Math.round(Math.max(8, pos.sy - 30));
          ctx.save();
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.fillStyle = 'rgba(10, 15, 28, 0.92)';
          ctx.fillRect(bx, by, bw, bh);
          ctx.strokeStyle = wb.color;
          ctx.lineWidth = 1;
          ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
          ctx.fillStyle = 'rgba(255,255,255,0.08)';
          ctx.fillRect(bx + 4, by + 11, bw - 8, 4);
          ctx.fillStyle = wb.color;
          ctx.fillRect(bx + 4, by + 11, Math.round((bw - 8) * pct), 4);
          ctx.font = 'bold 9px ui-monospace, SFMono-Regular, Menlo, monospace';
          ctx.fillStyle = '#f8fafc';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`${wb.label} #${wb.totalReps}`, bx + bw / 2, by + 6);
          ctx.restore();
        }
      }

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
        className={`block w-full h-full ${
          adminEditMode && adminTool.kind === 'move' ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
        }`}
      />
      <MapControls
        zoomIndex={zoomIndex}
        viewMode={viewMode}
        adminEditMode={adminEditMode}
        hasLowerFloor={Boolean(layout.lowerFloor)}
        localFloor={localPresence.floor ?? 1}
        floorCounts={Object.values(peers).reduce(
          (acc, p) => {
            if ((p.floor ?? 1) === 0) acc.f1 += 1;
            else acc.f2 += 1;
            return acc;
          },
          { f1: 0, f2: 0 }
        )}
        onGoToFloor={(fl) => handleRef.current?.goToFloor(fl)}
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
          const tgt = getPlayerCenterTarget(cameraRef.current, localSimRef.current);
          cameraRef.current.x = tgt.x;
          cameraRef.current.y = tgt.y;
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
