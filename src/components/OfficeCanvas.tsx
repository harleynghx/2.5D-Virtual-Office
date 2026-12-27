import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { soundEngine } from '../audio/soundEngine';
import { FURNITURE_SPECS, getRotatedFootprint } from '../data/defaultOffice';
import {
  computeFitScale,
  fitCameraToOffice,
  getZoomScale,
  isCameraFlat,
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
import { ensureDeskChairs } from '../engine/mapEditorUtils';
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
  getFurnitureByIdMap,
  pxToTile,
  saveLocalSpot,
  stepLocalPlayer,
  stepRemotePlayer,
  type Particle,
  type SimPlayer,
} from '../engine/simulation';
import { EMOTE_META, type Direction, type EmoteId } from '../types/avatar';
import {
  TILE_SIZE,
  type DeskAssignment,
  type DeskCustomization,
  type FurnitureItem,
  type LightingMode,
  type OfficeLayout,
} from '../types/office';
import type {
  EmotePayload,
  PresenceState,
  VelocityPayload,
  WalkTargetPayload,
} from '../types/realtime';
import { type GymActivityKey } from '../data/dailyRituals';
import type { AdminToolMode, CatalogDragPayload } from '../data/editorCatalog';
import { MapControls } from './MapControls';

export interface OfficeCanvasHandle {
  recenter: () => void;
  focusAt: (wx: number, wy: number) => void;
  fitOffice: () => void;
  rotateView: (steps: number) => void;
  toggleView: () => void;
  triggerLocalEmote: (emote: EmoteId, opts?: { silent?: boolean }) => void;
  showLocalSpeech: (text: string) => void;
  showRemoteSpeech: (userId: string, text: string) => void;
  applyRemoteWalk: (payload: WalkTargetPayload) => void;
  applyRemoteVel: (payload: VelocityPayload) => void;
  applyRemoteEmote: (payload: EmotePayload) => void;
  standUpLocal: () => void;
  respawnLocal: () => void;
  walkToWorld: (wx: number, wy: number) => void;
  celebratePomodoro: () => void;
  showWorkoutProgress: (kind: GymActivityKey, totalReps: number) => void;
}

export interface OfficeCanvasProps {
  layout: OfficeLayout;
  activeFloorId?: string;
  stairsUpLabel?: string;
  stairsDownLabel?: string;
  localUserId: string;
  localPresence: PresenceState;
  peers: Record<string, PresenceState>;
  deskAssignments: DeskAssignment[];
  deskCustomizations: Record<string, DeskCustomization>;
  floorLampStates: Record<string, boolean>;
  lighting: LightingMode;
  rainIntensity?: number;
  jukeboxPlaying: boolean;
  cameraRef: React.MutableRefObject<CameraState>;
  zoomIndex: number;
  viewMode: ViewMode;
  onZoomChange: (nextIdx: number) => void;
  onViewModeChange: (nextMode: ViewMode) => void;
  onBroadcastWalk: (payload: WalkTargetPayload) => void;
  onBroadcastVel: (payload: VelocityPayload) => void;
  onSyncLocalState: (patch: Partial<PresenceState>) => void;
  onInteractFurniture: (item: FurnitureItem) => void;
  onChallengePlayer?: (player: PresenceState) => void;
  onStandFromChair: () => void;
  onLocalEmoteTriggered: (emote: EmoteId) => void;
  followTargetUserId?: string | null;
  onCancelFollow?: () => void;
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
  paused?: boolean;
  inputDisabled?: boolean;
}

const INACTIVITY_MS = 7 * 60 * 1000;
const FOLLOW_START_DIST_PX = 2.5 * TILE_SIZE; // 80px
const FOLLOW_STOP_DIST_PX = 2.0 * TILE_SIZE; // 64px
const FOLLOW_REPATH_MS = 500;
const FOLLOW_UNREACHABLE_BACKOFF_MS = 1500;
const PROXIMITY_HALO_PX = 4.5 * TILE_SIZE; // 144px
const ONBOARD_DISMISSED_KEY = 'vo:onboard_dismissed_v1';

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
  activeFloorId = 'floor-1',
  stairsUpLabel,
  stairsDownLabel,
  localUserId,
  localPresence,
  peers,
  deskAssignments,
  deskCustomizations,
  floorLampStates,
  lighting,
  rainIntensity = 0,
  jukeboxPlaying,
  cameraRef,
  zoomIndex,
  viewMode,
  onZoomChange,
  onViewModeChange,
  onBroadcastWalk,
  onBroadcastVel,
  onSyncLocalState,
  onInteractFurniture,
  onChallengePlayer,
  onStandFromChair,
  onLocalEmoteTriggered,
  followTargetUserId = null,
  onCancelFollow,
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
  paused = false,
  inputDisabled = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const effectiveLayout = useMemo(() => ensureDeskChairs(layout), [layout]);

  const propsRef = useRef({
    layout: effectiveLayout,
    activeFloorId,
    stairsUpLabel,
    stairsDownLabel,
    localUserId,
    localPresence,
    peers,
    deskAssignments,
    deskCustomizations,
    floorLampStates,
    lighting,
    rainIntensity,
    jukeboxPlaying,
    followTargetUserId,
    adminEditMode,
    adminTool,
    selectedFurnitureId,
    snapPx,
    catalogDragItem,
    paused,
    inputDisabled,
  });
  propsRef.current = {
    layout: effectiveLayout,
    activeFloorId,
    stairsUpLabel,
    stairsDownLabel,
    localUserId,
    localPresence,
    peers,
    deskAssignments,
    deskCustomizations,
    floorLampStates,
    lighting,
    rainIntensity,
    jukeboxPlaying,
    followTargetUserId,
    adminEditMode,
    adminTool,
    selectedFurnitureId,
    snapPx,
    catalogDragItem,
    paused,
    inputDisabled,
  };

  const callbacksRef = useRef({
    onZoomChange,
    onViewModeChange,
    onBroadcastWalk,
    onBroadcastVel,
    onSyncLocalState,
    onInteractFurniture,
    onChallengePlayer,
    onStandFromChair,
    onLocalEmoteTriggered,
    onCancelFollow,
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
    onSyncLocalState,
    onInteractFurniture,
    onChallengePlayer,
    onStandFromChair,
    onLocalEmoteTriggered,
    onCancelFollow,
    onAdminCanvasClick,
    onRotateAdminTool,
    onSelectFurniture,
    onMoveFurnitureLive,
    onDropCatalogItem,
    onNudgeSelectedFurniture,
    onDeleteSelectedFurniture,
  };

  const localSimRef = useRef<SimPlayer>(createSimPlayerFromPresence(localPresence));
  const lastSyncedPresenceRef = useRef<{
    userId: string;
    x: number;
    y: number;
    sittingChairId: string | null;
  }>({
    userId: localPresence.userId,
    x: localPresence.x,
    y: localPresence.y,
    sittingChairId: localPresence.sittingChairId,
  });
  const loopControlRef = useRef<{ start: () => void; stop: () => void } | null>(null);
  const remoteSimsRef = useRef<Map<string, SimPlayer>>(new Map());
  const lastKnownRemoteRef = useRef<Map<string, SimPlayer>>(new Map());
  const companionPetsRef = useRef<Map<string, CompanionPetSim>>(new Map());
  const companionPetRenderRef = useRef<CompanionPetRenderItem[]>([]);
  const hoveredPetUserIdRef = useRef<string | null>(null);
  const petStreakRef = useRef<Map<string, { count: number; lastAt: number }>>(new Map());
  const propImpulsesRef = useRef<Record<string, { startedAt: number; power: number }>>({});
  const workoutBarRef = useRef<{
    startedAt: number;
    durationMs: number;
    label: string;
    color: string;
    repCount: number;
  } | null>(null);
  const lastSitPetGreetAtRef = useRef(0);
  const particlesRef = useRef<Particle[]>([]);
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
  const prevFloorIdRef = useRef<string>(activeFloorId);
  const lastFollowPathAtRef = useRef(0);
  const lastFollowGoalRef = useRef<{ tx: number; ty: number } | null>(null);
  const followBackoffUntilRef = useRef(0);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const shortcutsRef = useRef<HTMLDivElement | null>(null);
  const [onboardDismissed, setOnboardDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(ONBOARD_DISMISSED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const onboardDismissedRef = useRef(onboardDismissed);
  onboardDismissedRef.current = onboardDismissed;

  const dismissOnboardTip = useCallback(() => {
    if (onboardDismissedRef.current) return;
    onboardDismissedRef.current = true;
    setOnboardDismissed(true);
    try {
      localStorage.setItem(ONBOARD_DISMISSED_KEY, '1');
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (adminEditMode || paused) setShortcutsOpen(false);
  }, [adminEditMode, paused]);

  useEffect(() => {
    if (!shortcutsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (e.defaultPrevented) return;
        e.preventDefault();
        e.stopPropagation();
        setShortcutsOpen(false);
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      if (shortcutsRef.current && !shortcutsRef.current.contains(e.target as Node)) {
        setShortcutsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onMouseDown);
    };
  }, [shortcutsOpen]);

  useEffect(() => {
    lastFollowPathAtRef.current = 0;
    lastFollowGoalRef.current = null;
    followBackoffUntilRef.current = 0;
  }, [followTargetUserId]);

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

  const spawnPetHearts = (
    wx: number,
    wy: number,
    label: '♥' | '♪' = '♥',
    count = 4
  ) => {
    const colors =
      label === '♪'
        ? ['#fde047', '#38bdf8', '#f472b6']
        : ['#f472b6', '#fb7185', '#fda4af'];
    for (let i = 0; i < count; i++) {
      particlesRef.current.push({
        x: wx + (Math.random() - 0.5) * 14,
        y: wy - 14 - Math.random() * 6,
        vx: (Math.random() - 0.5) * 18,
        vy: -24 - Math.random() * 14,
        color: colors[i % colors.length],
        life: 0.95 + Math.random() * 0.25,
        maxLife: 1.2,
        kind: 'note',
        label,
      });
    }
  };

  useEffect(() => {
    if (prevFloorIdRef.current === activeFloorId) return;
    prevFloorIdRef.current = activeFloorId;

    remoteSimsRef.current.clear();
    lastKnownRemoteRef.current.clear();
    companionPetsRef.current.clear();
    companionPetRenderRef.current = [];
    hoveredPetUserIdRef.current = null;
    petStreakRef.current.clear();
    propImpulsesRef.current = {};
    workoutBarRef.current = null;
    pendingInteractRef.current = null;
    walkMarkerRef.current = null;
    hoveredItemRef.current = null;
    draggedFurnitureRef.current = null;
    particlesRef.current = [];
    keysDownRef.current.clear();
    lastVelVectorRef.current = { vx: 0, vy: 0 };
    lastFollowPathAtRef.current = 0;
    lastFollowGoalRef.current = null;
    followBackoffUntilRef.current = 0;

    const me = localSimRef.current;
    const maxX = Math.max(48, (effectiveLayout.width - 1.5) * TILE_SIZE);
    const maxY = Math.max(80, (effectiveLayout.height - 1.5) * TILE_SIZE);
    me.path = [];
    me.vx = 0;
    me.vy = 0;
    me.isMoving = false;
    me.sittingChairId = null;
    me.targetX = null;
    me.targetY = null;
    me.x = Math.max(48, Math.min(maxX, localPresence.x));
    me.y = Math.max(80, Math.min(maxY, localPresence.y));
    me.dir = localPresence.dir;

    lastSyncedPresenceRef.current = {
      userId: localPresence.userId,
      x: me.x,
      y: me.y,
      sittingChairId: null,
    };

    const container = containerRef.current;
    if (container) {
      cameraRef.current.baseScale = computeFitScale(
        cameraRef.current,
        effectiveLayout.width * TILE_SIZE,
        effectiveLayout.height * TILE_SIZE,
        container.clientWidth,
        container.clientHeight
      );
    }
    if (cameraRef.current.zoomIndex === 0) {
      cameraFollowRef.current = false;
      cameraRef.current.x = (effectiveLayout.width * TILE_SIZE) / 2;
      cameraRef.current.y = (effectiveLayout.height * TILE_SIZE) / 2;
    } else {
      cameraFollowRef.current = true;
      cameraRef.current.x = me.x;
      cameraRef.current.y = me.y;
    }
  }, [activeFloorId, effectiveLayout, localPresence, cameraRef]);

  useEffect(() => {
    const me = localSimRef.current;
    const prevSynced = lastSyncedPresenceRef.current;
    const userChanged = prevSynced.userId !== localPresence.userId;

    me.userId = localPresence.userId;
    me.displayName = localPresence.displayName;
    me.roleTitle = localPresence.roleTitle;
    me.role = localPresence.role;
    me.avatar = localPresence.avatar;
    me.status = localPresence.status;
    me.customStatus = localPresence.customStatus;
    me.heldItem = localPresence.heldItem;

    const posChangedExternally =
      userChanged ||
      Math.abs(localPresence.x - prevSynced.x) > 0.5 ||
      Math.abs(localPresence.y - prevSynced.y) > 0.5;
    const curLayout = propsRef.current.layout;
    const maxX = Math.max(48, (curLayout.width - 1.5) * TILE_SIZE);
    const maxY = Math.max(80, (curLayout.height - 1.5) * TILE_SIZE);
    const meOutOfBounds = me.x < 48 || me.x > maxX || me.y < 80 || me.y > maxY;

    if (
      userChanged ||
      meOutOfBounds ||
      (posChangedExternally &&
        !me.isMoving &&
        me.path.length === 0 &&
        keysDownRef.current.size === 0 &&
        Math.hypot(localPresence.x - me.x, localPresence.y - me.y) > 2)
    ) {
      me.x = Math.max(48, Math.min(maxX, localPresence.x));
      me.y = Math.max(80, Math.min(maxY, localPresence.y));
      me.dir = localPresence.dir;
      if (userChanged || meOutOfBounds) {
        me.path = [];
        me.vx = 0;
        me.vy = 0;
        me.isMoving = false;
      }
    }

    if (
      userChanged ||
      (localPresence.sittingChairId === null &&
        prevSynced.sittingChairId !== null &&
        me.sittingChairId !== null)
    ) {
      me.sittingChairId = localPresence.sittingChairId;
    }

    lastSyncedPresenceRef.current = {
      userId: localPresence.userId,
      x: localPresence.x,
      y: localPresence.y,
      sittingChairId: localPresence.sittingChairId,
    };
  }, [localPresence]);

  useEffect(() => {
    const me = localSimRef.current;
    const maxX = Math.max(48, (effectiveLayout.width - 1.5) * TILE_SIZE);
    const maxY = Math.max(80, (effectiveLayout.height - 1.5) * TILE_SIZE);
    const clampedX = Math.max(48, Math.min(maxX, me.x));
    const clampedY = Math.max(80, Math.min(maxY, me.y));
    if (clampedX !== me.x || clampedY !== me.y) {
      me.x = clampedX;
      me.y = clampedY;
      me.path = [];
    }
    if (me.sittingChairId) {
      const chair = getFurnitureByIdMap(effectiveLayout).get(me.sittingChairId);
      if (!chair || chair.type !== 'chair') {
        me.sittingChairId = null;
      }
    }
  }, [effectiveLayout]);

  useEffect(() => {
    const map = remoteSimsRef.current;
    const activeIds = new Set<string>();
    const nowPerf = performance.now();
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
          nowPerf - existing.lastVelAt > 3000 &&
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
    for (const uid of lastKnownRemoteRef.current.keys()) {
      if (!activeIds.has(uid)) {
        lastKnownRemoteRef.current.delete(uid);
      }
    }
  }, [peers, localUserId, activeFloorId]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    cameraRef.current.baseScale = computeFitScale(
      cameraRef.current,
      effectiveLayout.width * TILE_SIZE,
      effectiveLayout.height * TILE_SIZE,
      container.clientWidth,
      container.clientHeight
    );
    if (cameraRef.current.zoomIndex === 0 && !cameraFollowRef.current) {
      cameraRef.current.x = (effectiveLayout.width * TILE_SIZE) / 2;
      cameraRef.current.y = (effectiveLayout.height * TILE_SIZE) / 2;
    }
  }, [effectiveLayout.width, effectiveLayout.height, cameraRef]);

  const findNearestWalkableTile = (
    curLayout: OfficeLayout,
    startTx: number,
    startTy: number,
    maxRadius = 6
  ): { tx: number; ty: number } | null => {
    const cx = Math.max(0, Math.min(curLayout.width - 1, startTx));
    const cy = Math.max(0, Math.min(curLayout.height - 1, startTy));
    if (
      !isTileSolid(curLayout, cx, cy, {
        allowChairTiles: Boolean(getChairAtTile(curLayout, cx, cy)),
      })
    ) {
      return { tx: cx, ty: cy };
    }
    for (let radius = 1; radius <= maxRadius; radius++) {
      let best: { tx: number; ty: number; d: number } | null = null;
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
          const tx = cx + dx;
          const ty = cy + dy;
          if (tx < 0 || ty < 0 || tx >= curLayout.width || ty >= curLayout.height) continue;
          if (
            !isTileSolid(curLayout, tx, ty, {
              allowChairTiles: Boolean(getChairAtTile(curLayout, tx, ty)),
            })
          ) {
            const d = dx * dx + dy * dy;
            if (!best || d < best.d) {
              best = { tx, ty, d };
            }
          }
        }
      }
      if (best) return { tx: best.tx, ty: best.ty };
    }
    return null;
  };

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
      triggerLocalEmote: (emote: EmoteId, opts?: { silent?: boolean }) => {
        const me = localSimRef.current;
        const now = performance.now();
        me.activeEmote = emote;
        const durationMs = EMOTE_META[emote].durationMs;
        me.emoteExpiresAt = durationMs === null ? null : now + durationMs;
        if (emote === 'party') {
          spawnConfetti(me.x, me.y);
        }
        const petKind: 'hop' | 'cheer' =
          emote === 'party' || emote === 'dance' ? 'cheer' : 'hop';
        triggerPetReaction(
          companionPetsRef.current,
          me.userId,
          petKind,
          now,
          emote === 'dance' ? 1200 : 650
        );
        if (!opts?.silent) {
          soundEngine.playSfx('emoteChime');
        }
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
        if ((payload.floorId ?? 'floor-1') !== propsRef.current.activeFloorId) return;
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
        if (r.activeEmote === 'dance') {
          r.activeEmote = null;
          r.emoteExpiresAt = null;
        }
        r.path = findPath(
          propsRef.current.layout,
          start.tx,
          start.ty,
          payload.toTileX,
          payload.toTileY
        );
      },
      applyRemoteVel: (payload: VelocityPayload) => {
        if ((payload.floorId ?? 'floor-1') !== propsRef.current.activeFloorId) return;
        let r = remoteSimsRef.current.get(payload.userId);
        if (!r) {
          if (!propsRef.current.peers[payload.userId]) return;
          const cached = lastKnownRemoteRef.current.get(payload.userId);
          if (!cached) return;
          cached.lastSeq = 0;
          remoteSimsRef.current.set(payload.userId, cached);
          r = cached;
        }
        if (payload.seq <= r.lastSeq && r.lastSeq - payload.seq <= 50) return;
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
          if (!propsRef.current.peers[payload.userId]) return;
          const cached = lastKnownRemoteRef.current.get(payload.userId);
          if (!cached) return;
          remoteSimsRef.current.set(payload.userId, cached);
          r = cached;
        }
        const now = performance.now();
        r.activeEmote = payload.emote;
        const durationMs = payload.emote ? EMOTE_META[payload.emote].durationMs : null;
        r.emoteExpiresAt = durationMs === null ? null : now + durationMs;
        if (payload.emote) {
          const petKind: 'hop' | 'cheer' =
            payload.emote === 'party' || payload.emote === 'dance' ? 'cheer' : 'hop';
          triggerPetReaction(
            companionPetsRef.current,
            payload.userId,
            petKind,
            now,
            payload.emote === 'dance' ? 1200 : 650
          );
        }
        if (payload.emote === 'party') {
          spawnConfetti(r.x, r.y);
        }
      },
      standUpLocal: () => {
        localSimRef.current.sittingChairId = null;
      },
      respawnLocal: () => {
        if (propsRef.current.followTargetUserId) {
          callbacksRef.current.onCancelFollow?.();
        }
        lastFollowGoalRef.current = null;
        lastFollowPathAtRef.current = 0;
        followBackoffUntilRef.current = 0;
        const curLayout = propsRef.current.layout;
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
        cameraRef.current.x = wx;
        cameraRef.current.y = wy;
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
          floorId: propsRef.current.activeFloorId,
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
          floorId: propsRef.current.activeFloorId,
        });
        callbacksRef.current.onSyncLocalState({
          x: wx,
          y: wy,
          dir: 'down',
          sittingChairId: null,
        });
        soundEngine.playSfx('respawn');
      },
      walkToWorld: (wx: number, wy: number) => {
        if (propsRef.current.paused || propsRef.current.inputDisabled || propsRef.current.adminEditMode) {
          return;
        }
        const curLayout = propsRef.current.layout;
        if (propsRef.current.followTargetUserId) {
          callbacksRef.current.onCancelFollow?.();
        }
        lastFollowGoalRef.current = null;
        lastFollowPathAtRef.current = 0;

        const maxW = Math.max(0, curLayout.width * TILE_SIZE - 1);
        const maxH = Math.max(0, curLayout.height * TILE_SIZE - 1);
        const clampedX = Math.max(0, Math.min(maxW, wx));
        const clampedY = Math.max(0, Math.min(maxH, wy));
        const clickedTile = pxToTile(clampedX, clampedY);
        const goal = findNearestWalkableTile(curLayout, clickedTile.tx, clickedTile.ty, 6);
        if (!goal) return;

        const me = localSimRef.current;
        const myTile = pxToTile(me.x, me.y);
        if (myTile.tx === goal.tx && myTile.ty === goal.ty) return;

        const path = findPath(curLayout, myTile.tx, myTile.ty, goal.tx, goal.ty);
        if (path.length === 0) return;

        const stoodUp = Boolean(me.sittingChairId);
        if (stoodUp) {
          me.sittingChairId = null;
          soundEngine.playSfx('stand');
          callbacksRef.current.onStandFromChair();
        }
        pendingInteractRef.current = null;
        me.path = path;
        walkMarkerRef.current = { x: goal.tx, y: goal.ty, until: performance.now() + 1200 };
        if (cameraRef.current.zoomIndex > 0) cameraFollowRef.current = true;
        callbacksRef.current.onBroadcastWalk({
          userId: propsRef.current.localUserId,
          fromX: me.x,
          fromY: me.y,
          toTileX: goal.tx,
          toTileY: goal.ty,
          floorId: propsRef.current.activeFloorId,
          sentAt: Date.now(),
        });
        if (stoodUp) {
          callbacksRef.current.onSyncLocalState({
            x: me.x,
            y: me.y,
            dir: me.dir,
            sittingChairId: null,
          });
        }
      },
      celebratePomodoro: () => {
        const me = localSimRef.current;
        const now = performance.now();
        spawnConfetti(me.x, me.y);
        triggerPetReaction(companionPetsRef.current, me.userId, 'cheer', now, 1800);
        const pet = companionPetsRef.current.get(me.userId);
        if (pet) {
          spawnPetHearts(pet.x, pet.y, '♥', 4);
        } else {
          spawnPetHearts(me.x, me.y, '♥', 4);
        }
      },
      showWorkoutProgress: (kind: GymActivityKey, totalReps: number) => {
        const preset = WORKOUT_BAR_PRESETS[kind];
        if (!preset) return;
        workoutBarRef.current = {
          startedAt: performance.now(),
          durationMs: preset.durationMs,
          label: preset.label,
          color: preset.color,
          repCount: totalReps,
        };
      },
    };
  });

  // Pause/resume rAF loop & halt local movement when covered by full-screen overlays (DuelArena / MapEditorStudio)
  useEffect(() => {
    if (paused) {
      loopControlRef.current?.stop();
      keysDownRef.current.clear();
      lastVelVectorRef.current = { vx: 0, vy: 0 };
      pendingInteractRef.current = null;
      const me = localSimRef.current;
      me.vx = 0;
      me.vy = 0;
      me.isMoving = false;
      me.path = [];
    } else if (!document.hidden) {
      loopControlRef.current?.start();
    }
  }, [paused]);

  // Clear held keys and click-to-walk path when modals/overlays suppress office keyboard input
  useEffect(() => {
    if (!inputDisabled) return;
    const hadKeys = keysDownRef.current.size > 0;
    const me = localSimRef.current;
    const hadPath = me.path.length > 0 || me.isMoving;
    keysDownRef.current.clear();
    pendingInteractRef.current = null;
    walkMarkerRef.current = null;
    const wasMovingByKeys =
      hadKeys ||
      hadPath ||
      Math.abs(lastVelVectorRef.current.vx) > 1e-4 ||
      Math.abs(lastVelVectorRef.current.vy) > 1e-4;
    lastVelVectorRef.current = { vx: 0, vy: 0 };
    me.path = [];
    me.isMoving = false;
    me.vx = 0;
    me.vy = 0;
    if (wasMovingByKeys && !propsRef.current.paused) {
      velSeqRef.current += 1;
      callbacksRef.current.onBroadcastVel({
        userId: propsRef.current.localUserId,
        x: me.x,
        y: me.y,
        vx: 0,
        vy: 0,
        dir: me.dir,
        sittingChairId: me.sittingChairId,
        seq: velSeqRef.current,
        floorId: propsRef.current.activeFloorId,
      });
      callbacksRef.current.onSyncLocalState({
        x: me.x,
        y: me.y,
        dir: me.dir,
        sittingChairId: me.sittingChairId,
      });
    }
  }, [inputDisabled]);

  // Compute world-space movement vector rotated by current camera yaw
  const getWorldInputVector = () => {
    if (propsRef.current.paused || propsRef.current.inputDisabled) {
      return { vx: 0, vy: 0 };
    }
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
      if (propsRef.current.paused) return;
      const { vx, vy } = getWorldInputVector();
      const prev = lastVelVectorRef.current;
      if (Math.abs(vx - prev.vx) < 1e-4 && Math.abs(vy - prev.vy) < 1e-4) return;
      lastVelVectorRef.current = { vx, vy };

      const me = localSimRef.current;
      let dir: Direction = me.dir;
      let stoodUp = false;
      if (vx !== 0 || vy !== 0) {
        if (Math.abs(vx) > Math.abs(vy)) dir = vx < 0 ? 'left' : 'right';
        else dir = vy < 0 ? 'up' : 'down';
        if (me.sittingChairId) {
          me.sittingChairId = null;
          stoodUp = true;
        }
        pendingInteractRef.current = null;
        if (cameraRef.current.zoomIndex > 0) cameraFollowRef.current = true;
      }

      if (stoodUp) {
        soundEngine.playSfx('stand');
        callbacksRef.current.onStandFromChair();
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
        floorId: propsRef.current.activeFloorId,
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
      Numpad1: 'wave',
      Numpad2: 'dance',
      Numpad3: 'coffee',
      Numpad4: 'heart',
      Numpad5: 'sweat',
      Numpad6: 'party',
      Numpad7: 'focus',
    };
    const emoteKeyFallback: Record<string, EmoteId> = {
      '1': 'wave',
      '2': 'dance',
      '3': 'coffee',
      '4': 'heart',
      '5': 'sweat',
      '6': 'party',
      '7': 'focus',
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (propsRef.current.paused || propsRef.current.inputDisabled) return;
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
        if (!propsRef.current.adminEditMode) {
          dismissOnboardTip();
        }
        if (propsRef.current.followTargetUserId) {
          lastFollowGoalRef.current = null;
          lastFollowPathAtRef.current = 0;
          callbacksRef.current.onCancelFollow?.();
        }
        if (!keysDownRef.current.has(e.code)) {
          keysDownRef.current.add(e.code);
          emitVelocityIfChanged();
        }
        return;
      }

      if (e.code === 'KeyE') {
        if (!propsRef.current.adminEditMode) {
          dismissOnboardTip();
        }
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

      const emote = emoteKeys[e.code] ?? emoteKeyFallback[e.key];
      if (emote) {
        if (e.repeat) return;
        if (!propsRef.current.adminEditMode) {
          dismissOnboardTip();
        }
        handleRef.current?.triggerLocalEmote(emote);
        callbacksRef.current.onLocalEmoteTriggered(emote);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (propsRef.current.paused || propsRef.current.inputDisabled) {
        keysDownRef.current.delete(e.code);
        return;
      }
      if (keysDownRef.current.delete(e.code)) {
        emitVelocityIfChanged();
      }
    };

    const onBlur = () => {
      if (keysDownRef.current.size > 0) {
        keysDownRef.current.clear();
        if (!propsRef.current.paused && !propsRef.current.inputDisabled) {
          emitVelocityIfChanged();
        }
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
        floorId: propsRef.current.activeFloorId,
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
  }, [cameraRef, handleRef, dismissOnboardTip]);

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
        floorId: propsRef.current.activeFloorId,
      });
      callbacksRef.current.onSyncLocalState({
        x: me.x,
        y: me.y,
        dir: me.dir,
        sittingChairId: item.id,
      });
      const now = performance.now();
      if (now - lastSitPetGreetAtRef.current >= 6000) {
        const pet = companionPetsRef.current.get(me.userId);
        if (pet) {
          lastSitPetGreetAtRef.current = now;
          triggerPetReaction(companionPetsRef.current, me.userId, 'hop', now, 750);
          spawnPetHearts(pet.x, pet.y, '♥', 2);
        }
      }
    } else if (item.type === 'punching_bag') {
      const now = performance.now();
      const prev = propImpulsesRef.current[item.id];
      const power =
        prev && now - prev.startedAt < 1500
          ? Math.min(1.4, Number((prev.power + 0.2).toFixed(2)))
          : 1.0;
      propImpulsesRef.current[item.id] = { startedAt: now, power };

      const bagX = (item.x + item.w / 2) * TILE_SIZE;
      const bagY = (item.y + item.h / 2) * TILE_SIZE - 8;
      const baseAngle = Math.atan2(bagY - me.y, bagX - me.x);
      const sparkColors = ['#ffffff', '#fef08a', '#fbbf24', '#f8fafc', '#f59e0b'];
      for (let i = 0; i < 5; i++) {
        const ang = baseAngle + (i - 2) * 0.42 + (Math.random() - 0.5) * 0.35;
        const spd = 48 + Math.random() * 52;
        particlesRef.current.push({
          x: bagX + (Math.random() - 0.5) * 6,
          y: bagY + (Math.random() - 0.5) * 8,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 16,
          color: sparkColors[i % sparkColors.length],
          life: 0.24 + Math.random() * 0.14,
          maxLife: 0.38,
          kind: 'spark',
        });
      }
    } else if (item.type === 'coffee_machine') {
      const sx = (item.x + item.w / 2) * TILE_SIZE;
      const sy = (item.y + item.h / 2) * TILE_SIZE - 8;
      const steamColors = ['#fff7ed', '#fef3c7', '#fde68a', '#fbbf24', '#f59e0b'];
      for (let i = 0; i < 6; i++) {
        particlesRef.current.push({
          x: sx + (Math.random() - 0.5) * 8,
          y: sy + (Math.random() - 0.5) * 4,
          vx: (Math.random() - 0.5) * 26,
          vy: -24 - Math.random() * 22,
          color: steamColors[i % steamColors.length],
          life: 0.45 + Math.random() * 0.2,
          maxLife: 0.65,
          kind: 'steam',
        });
      }
    } else if (item.type === 'water_cooler') {
      const wx = (item.x + item.w / 2) * TILE_SIZE;
      const wy = (item.y + item.h / 2) * TILE_SIZE - 6;
      const splashColors = ['#ecfeff', '#a5f3fc', '#67e8f9', '#38bdf8', '#0ea5e9'];
      for (let i = 0; i < 6; i++) {
        const ang = -Math.PI / 2 + (i - 2.5) * 0.36 + (Math.random() - 0.5) * 0.22;
        const spd = 34 + Math.random() * 28;
        particlesRef.current.push({
          x: wx + (Math.random() - 0.5) * 6,
          y: wy + (Math.random() - 0.5) * 4,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 8,
          color: splashColors[i % splashColors.length],
          life: 0.38 + Math.random() * 0.16,
          maxLife: 0.54,
          kind: 'confetti',
        });
      }
    } else if (item.type === 'vending_machine') {
      const vx = (item.x + item.w / 2) * TILE_SIZE;
      const vy = (item.y + item.h / 2) * TILE_SIZE - 6;
      const fizzColors = ['#fff1f2', '#fda4af', '#fb7185', '#fde047', '#fbbf24'];
      for (let i = 0; i < 6; i++) {
        const ang = -Math.PI / 2 + (i - 2.5) * 0.38 + (Math.random() - 0.5) * 0.28;
        const spd = 38 + Math.random() * 42;
        particlesRef.current.push({
          x: vx + (Math.random() - 0.5) * 10,
          y: vy + (Math.random() - 0.5) * 6,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 10,
          color: fizzColors[i % fizzColors.length],
          life: 0.3 + Math.random() * 0.18,
          maxLife: 0.48,
          kind: 'spark',
        });
      }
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
        if (f.type === 'chair') {
          const anchor = getChairSeatAnchor(f, layoutNow);
          const ax = anchor.x / TILE_SIZE;
          const ay = anchor.y / TILE_SIZE;
          if (Math.abs(ftx - ax) <= 0.5 && Math.abs(fty - ay) <= 0.5) return f;
          continue;
        }
        if (ftx >= f.x && ftx < f.x + f.w && fty >= f.y && fty < f.y + f.h) return f;
      }
      for (let i = layoutNow.furniture.length - 1; i >= 0; i--) {
        const f = layoutNow.furniture[i];
        if (f.type !== 'rug_lounge' && f.type !== 'rug_entry') continue;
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
        rect,
        sx,
        sy,
        wx,
        wy,
        fx: wx / TILE_SIZE,
        fy: wy / TILE_SIZE,
        tx: Math.floor(wx / TILE_SIZE),
        ty: Math.floor(wy / TILE_SIZE),
      };
    };

    const findCompanionPetAtScreen = (
      sx: number,
      sy: number,
      rectW: number,
      rectH: number
    ): CompanionPetRenderItem | null => {
      const pets = companionPetRenderRef.current;
      if (pets.length === 0) return null;
      const cam = cameraRef.current;
      const flat = isCameraFlat(cam);
      const zoom = getZoomScale(cam);
      const scale = flat ? zoom : zoom * 1.05;
      const size = Math.round(24 * scale);

      let hit: CompanionPetRenderItem | null = null;
      let bestDist = Infinity;
      for (const pet of pets) {
        const pos = projectWorld(pet.x, pet.y, 0, cam, rectW, rectH);
        // companionPet.ts encodes upward lift (hop, cheer, ghost hover) as negative bob.
        const drawBottom = pos.sy + pet.bob * scale;
        const left = pos.sx - size * 0.5;
        const top = drawBottom - size;
        const pad = Math.max(2, 2 * scale);
        if (
          sx >= left - pad &&
          sx <= left + size + pad &&
          sy >= top - pad &&
          sy <= drawBottom + pad
        ) {
          const d = Math.hypot(sx - pos.sx, sy - (top + size * 0.5));
          if (d < bestDist) {
            bestDist = d;
            hit = pet;
          }
        }
      }
      return hit;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (propsRef.current.paused) return;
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
      if (propsRef.current.paused) return;
      const { rect, sx, sy, fx, fy, tx, ty } = screenToWorldTile(e.clientX, e.clientY);
      hoverTileRef.current = { tx, ty };
      hoverWorldRef.current = { fx, fy };

      const layoutNow = propsRef.current.layout;
      hoveredItemRef.current = findTopFurnitureAt(layoutNow, fx, fy);
      if (propsRef.current.adminEditMode) {
        hoveredPetUserIdRef.current = null;
      } else {
        const hoveredPet = findCompanionPetAtScreen(sx, sy, rect.width, rect.height);
        hoveredPetUserIdRef.current = hoveredPet ? hoveredPet.userId : null;
      }

      if (draggedFurnitureRef.current) {
        const df = draggedFurnitureRef.current;
        const item = getFurnitureByIdMap(layoutNow).get(df.id);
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

    const onPointerCancel = () => {
      dragging = false;
      draggedFurnitureRef.current = null;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (draggedFurnitureRef.current) {
        draggedFurnitureRef.current = null;
        return;
      }
      if (!dragging) return;
      dragging = false;
      if (propsRef.current.paused || movedDist > 6 || e.button !== 0) return;

      const { rect, sx: clickSx, sy: clickSy, fx, fy, tx, ty } = screenToWorldTile(e.clientX, e.clientY);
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

      // Left-click another player in the office to challenge them to a duel (works in both 2D & rotated 2.5D)
      if (callbacksRef.current.onChallengePlayer) {
        const cam = cameraRef.current;
        const flat = isCameraFlat(cam);
        const zoom = getZoomScale(cam);
        const spriteScale = flat ? zoom : zoom * 1.1;
        const furnById = getFurnitureByIdMap(layoutNow);

        let clickedPlayer: SimPlayer | null = null;
        let bestDist = Infinity;
        for (const r of remoteSimsRef.current.values()) {
          if (r.isDead) continue;
          const isSit = Boolean(r.sittingChairId);
          let anchorX = r.x;
          let anchorY = r.y;
          if (r.sittingChairId) {
            const chair = furnById.get(r.sittingChairId);
            if (chair) {
              const anchor = getChairSeatAnchor(chair, layoutNow);
              anchorX = anchor.x;
              anchorY = anchor.y;
            }
          }
          const pos = projectWorld(
            anchorX,
            anchorY,
            flat ? 0 : isSit ? 5 : 0,
            cam,
            rect.width,
            rect.height
          );
          const drawW = 24 * spriteScale;
          const drawH = 32 * spriteScale;
          const left = pos.sx - drawW / 2;
          const top = flat
            ? pos.sy - (isSit ? 26 : 28) * zoom
            : pos.sy - drawH + (isSit ? 5 : 3) * spriteScale;
          const pad = Math.max(6, 5 * spriteScale);
          if (
            clickSx >= left - pad &&
            clickSx <= left + drawW + pad &&
            clickSy >= top - pad &&
            clickSy <= top + drawH + pad
          ) {
            const d = Math.hypot(clickSx - pos.sx, clickSy - (top + drawH * 0.5));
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
              floorId: propsRef.current.activeFloorId,
              lastSeen: Date.now(),
            };
          callbacksRef.current.onChallengePlayer(peer);
          return;
        }
      }

      const cancelFollowIfActive = () => {
        if (propsRef.current.followTargetUserId) {
          lastFollowGoalRef.current = null;
          lastFollowPathAtRef.current = 0;
          callbacksRef.current.onCancelFollow?.();
        }
      };

      const clickedItem = findTopFurnitureAt(layoutNow, fx, fy);

      if (clickedItem && clickedItem.type === 'chair') {
        cancelFollowIfActive();
        const myTile = pxToTile(me.x, me.y);
        let goalTx = Math.max(0, Math.min(layoutNow.width - 1, Math.round(clickedItem.x)));
        let goalTy = Math.max(0, Math.min(layoutNow.height - 1, Math.round(clickedItem.y)));
        if (isTileSolid(layoutNow, goalTx, goalTy, { allowChairTiles: true })) {
          goalTx = Math.max(0, Math.min(layoutNow.width - 1, Math.floor(clickedItem.x)));
          goalTy = Math.max(0, Math.min(layoutNow.height - 1, Math.floor(clickedItem.y)));
        }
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
            floorId: propsRef.current.activeFloorId,
            sentAt: Date.now(),
          });
        }
        return;
      }

      // Left-click any companion pet to pet it locally (0 Supabase network traffic)
      // Checked AFTER players & chairs so pets never steal duel or seating clicks.
      const clickedPet = findCompanionPetAtScreen(clickSx, clickSy, rect.width, rect.height);
      if (clickedPet) {
        const nowPet = performance.now();
        const prevStreak = petStreakRef.current.get(clickedPet.userId);
        const streakCount =
          prevStreak && nowPet - prevStreak.lastAt < 2500 ? prevStreak.count + 1 : 1;
        soundEngine.playSfx('petChirp', clickedPet.species);
        if (streakCount >= 3) {
          petStreakRef.current.set(clickedPet.userId, { count: 0, lastAt: nowPet });
          spawnPetHearts(clickedPet.x, clickedPet.y, '♪', 4);
          spawnPetHearts(clickedPet.x, clickedPet.y, '♥', 4);
          triggerPetReaction(companionPetsRef.current, clickedPet.userId, 'cheer', nowPet, 1100);
        } else if (streakCount === 2) {
          petStreakRef.current.set(clickedPet.userId, { count: streakCount, lastAt: nowPet });
          spawnPetHearts(clickedPet.x, clickedPet.y, '♪', 5);
          triggerPetReaction(companionPetsRef.current, clickedPet.userId, 'hop', nowPet, 800);
        } else {
          petStreakRef.current.set(clickedPet.userId, { count: streakCount, lastAt: nowPet });
          spawnPetHearts(clickedPet.x, clickedPet.y, '♥', 4);
          triggerPetReaction(companionPetsRef.current, clickedPet.userId, 'hop', nowPet, 700);
        }
        return;
      }

      if (clickedItem && FURNITURE_SPECS[clickedItem.type]?.interactive) {
        cancelFollowIfActive();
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
              floorId: propsRef.current.activeFloorId,
              sentAt: Date.now(),
            });
          }
        }
        return;
      }

      cancelFollowIfActive();
      const myTile = pxToTile(me.x, me.y);
      const path = findPath(layoutNow, myTile.tx, myTile.ty, tx, ty);
      if (path.length > 0) {
        dismissOnboardTip();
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
          floorId: propsRef.current.activeFloorId,
          sentAt: Date.now(),
        });
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (propsRef.current.paused) return;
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
    canvas.addEventListener('pointercancel', onPointerCancel);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerCancel);
      canvas.removeEventListener('wheel', onWheel);
    };
  }, [cameraRef, dismissOnboardTip]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let viewW = container.clientWidth;
    let viewH = container.clientHeight;
    let dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));

    const resize = () => {
      viewW = container.clientWidth;
      viewH = container.clientHeight;
      dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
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
      if (propsRef.current.paused || document.hidden) {
        rafId = 0;
        return;
      }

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
        inputDisabled: curInputDisabled,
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

      if (
        !curInputDisabled &&
        (ivx !== 0 || ivy !== 0) &&
        now - lastHeartbeatRef.current >= 500
      ) {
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
          floorId: propsRef.current.activeFloorId,
        });
      }

      if (stepRes.arrivedTile) {
        const pending = pendingInteractRef.current;
        pendingInteractRef.current = null;
        const arrivedChair = getChairAtTile(
          curLayout,
          stepRes.arrivedTile.x,
          stepRes.arrivedTile.y
        );
        const isFollowing = Boolean(propsRef.current.followTargetUserId);
        if (pending && pending.type !== 'chair') {
          if (
            !isFollowing &&
            arrivedChair &&
            pending.type === 'desk_slot' &&
            arrivedChair.meta?.pairedDeskId === pending.id
          ) {
            interactWithFurniture(arrivedChair);
          } else {
            callbacksRef.current.onSyncLocalState({
              x: me.x,
              y: me.y,
              dir: me.dir,
              sittingChairId: me.sittingChairId,
            });
          }
          interactWithFurniture(pending);
        } else if (pending && pending.type === 'chair') {
          interactWithFurniture(pending);
        } else if (arrivedChair && !isFollowing) {
          interactWithFurniture(arrivedChair);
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

      // Gently auto-follow selected teammate (at most every 500ms, 1500ms backoff if unreachable)
      const curFollowId = propsRef.current.followTargetUserId;
      if (
        curFollowId &&
        !editMode &&
        !curInputDisabled &&
        keysDownRef.current.size === 0
      ) {
        const target = remoteSimsRef.current.get(curFollowId);
        if (target && !target.isDead) {
          const dist = Math.hypot(target.x - me.x, target.y - me.y);
          if (dist > FOLLOW_START_DIST_PX) {
            if (
              now >= followBackoffUntilRef.current &&
              now - lastFollowPathAtRef.current >= FOLLOW_REPATH_MS
            ) {
              lastFollowPathAtRef.current = now;
              const targetTile = pxToTile(target.x, target.y);
              const goal = findNearestWalkableTile(curLayout, targetTile.tx, targetTile.ty, 4);
              const prevGoal = lastFollowGoalRef.current;
              const sameGoal =
                Boolean(goal && prevGoal && prevGoal.tx === goal.tx && prevGoal.ty === goal.ty);
              if (!goal) {
                followBackoffUntilRef.current = now + FOLLOW_UNREACHABLE_BACKOFF_MS;
              } else if (!sameGoal || me.path.length === 0) {
                const myTile = pxToTile(me.x, me.y);
                const path = findPath(curLayout, myTile.tx, myTile.ty, goal.tx, goal.ty);
                if (path.length > 0) {
                  followBackoffUntilRef.current = 0;
                  if (me.sittingChairId) {
                    me.sittingChairId = null;
                    soundEngine.playSfx('stand');
                    callbacksRef.current.onStandFromChair();
                  }
                  pendingInteractRef.current = null;
                  me.path = path;
                  lastFollowGoalRef.current = goal;
                  if (cameraRef.current.zoomIndex > 0) cameraFollowRef.current = true;
                  callbacksRef.current.onBroadcastWalk({
                    userId: uid,
                    fromX: me.x,
                    fromY: me.y,
                    toTileX: goal.tx,
                    toTileY: goal.ty,
                    floorId: propsRef.current.activeFloorId,
                    sentAt: Date.now(),
                  });
                } else {
                  followBackoffUntilRef.current = now + FOLLOW_UNREACHABLE_BACKOFF_MS;
                }
              }
            }
          } else if (
            lastFollowGoalRef.current &&
            me.path.length > 0 &&
            dist <= FOLLOW_STOP_DIST_PX
          ) {
            me.path = [];
            me.vx = 0;
            me.vy = 0;
            lastFollowGoalRef.current = null;
            followBackoffUntilRef.current = 0;
            callbacksRef.current.onSyncLocalState({
              x: me.x,
              y: me.y,
              dir: me.dir,
              sittingChairId: me.sittingChairId,
            });
          }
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
                : nearest.type === 'elevator'
                ? 'Elevator'
                : nearest.type === 'stairs_up'
                ? propsRef.current.stairsUpLabel ?? 'Go Upstairs'
                : nearest.type === 'stairs_down'
                ? propsRef.current.stairsDownLabel ?? 'Go Downstairs'
                : nearest.type === 'arcade_cabinet'
                ? 'Arcade'
                : nearest.type === 'treadmill'
                ? 'Treadmill'
                : nearest.type === 'bench_press'
                ? 'Bench Press'
                : nearest.type === 'dumbbell_rack'
                ? 'Dumbbell Rack'
                : nearest.type === 'yoga_mat'
                ? 'Yoga Mat'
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
      const petOwners = [];
      for (let i = 0; i < allPlayers.length; i++) {
        const pl = allPlayers[i];
        if (pl.isDead) continue;
        petOwners.push({
          userId: pl.userId,
          x: pl.x,
          y: pl.y,
          dir: pl.dir,
          sittingChairId: pl.sittingChairId,
          status: pl.status,
          activeEmote: pl.activeEmote,
          pet: pl.avatar.pet,
        });
      }
      const companionPets = stepCompanionPets(
        companionPetsRef.current,
        petOwners,
        dt,
        now,
        curLayout
      );
      companionPetRenderRef.current = companionPets;
      if (petStreakRef.current.size > 0) {
        for (const id of petStreakRef.current.keys()) {
          if (!companionPetsRef.current.has(id)) {
            petStreakRef.current.delete(id);
          }
        }
      }
      if (
        hoveredPetUserIdRef.current &&
        !companionPets.some((pt) => pt.userId === hoveredPetUserIdRef.current)
      ) {
        hoveredPetUserIdRef.current = null;
      }

      const impulses = propImpulsesRef.current;
      for (const impId in impulses) {
        if (now - impulses[impId].startedAt >= 1800) {
          delete impulses[impId];
        }
      }

      const activeWorkout = workoutBarRef.current;
      if (activeWorkout && now - activeWorkout.startedAt >= activeWorkout.durationMs) {
        workoutBarRef.current = null;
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
        localUserId: uid,
        deskAssignments: assigns,
        deskCustomizations: customs,
        floorLampStates: lampStates,
        walkMarker: walkMarkerRef.current,
        hoveredItem: hoveredItemRef.current,
        nearestPrompt,
        jukeboxPlaying: jbPlaying,
        particles: pts,
        editorPreview,
        companionPets,
        hoveredPetUserId: hoveredPetUserIdRef.current,
        rainIntensity: propsRef.current.rainIntensity,
        propImpulses: impulses,
      });

      // Proximity halo (4.5 tiles) & active follow indicator rendered cleanly at teammate feet
      if (!editMode && remoteSimsRef.current.size > 0) {
        const cam = cameraRef.current;
        const scale = getZoomScale(cam);
        const flat = isCameraFlat(cam);
        const pulse = 0.5 + 0.5 * Math.sin(now * 0.0045);
        const furnById = getFurnitureByIdMap(curLayout);

        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        for (const r of remoteSimsRef.current.values()) {
          if (r.isDead) continue;
          const dist = Math.hypot(r.x - me.x, r.y - me.y);
          const isNear = dist <= PROXIMITY_HALO_PX;
          const isFollow = Boolean(curFollowId && r.userId === curFollowId);
          if (!isNear && !isFollow) continue;

          let anchorX = r.x;
          let anchorY = r.y;
          if (r.sittingChairId) {
            const chair = furnById.get(r.sittingChairId);
            if (chair) {
              const anchor = getChairSeatAnchor(chair, curLayout);
              anchorX = anchor.x;
              anchorY = anchor.y;
            }
          }
          const pos = projectWorld(anchorX, anchorY, 0, cam, viewW, viewH);
          const rx = (isFollow ? 21 : 19 + pulse * 2.2) * scale;
          const ry = rx * (flat ? 0.58 : cam.squash * 0.85);
          const cy = pos.sy + (flat ? 2 : 0) * scale;

          // Soft ground aura gradient
          ctx.save();
          ctx.translate(pos.sx, cy);
          ctx.scale(1, ry / Math.max(0.01, rx));
          const grad = ctx.createRadialGradient(0, 0, rx * 0.25, 0, 0, rx * 1.15);
          if (isFollow) {
            grad.addColorStop(0, 'rgba(245, 200, 76, 0.0)');
            grad.addColorStop(0.68, `rgba(245, 200, 76, ${0.14 + pulse * 0.1})`);
            grad.addColorStop(1, 'rgba(245, 200, 76, 0.0)');
          } else {
            grad.addColorStop(0, 'rgba(56, 189, 248, 0.0)');
            grad.addColorStop(0.7, `rgba(45, 212, 191, ${0.12 + pulse * 0.08})`);
            grad.addColorStop(1, 'rgba(56, 189, 248, 0.0)');
          }
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(0, 0, rx * 1.15, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          // Crisp thin translucent ring outline
          ctx.beginPath();
          ctx.ellipse(pos.sx, cy, rx, ry, 0, 0, Math.PI * 2);
          if (isFollow) {
            ctx.strokeStyle = `rgba(245, 200, 76, ${0.5 + pulse * 0.3})`;
            ctx.lineWidth = Math.max(1.25, 1.5 * scale);
            ctx.setLineDash([4 * scale, 3 * scale]);
          } else {
            ctx.strokeStyle = `rgba(56, 189, 248, ${0.28 + pulse * 0.18})`;
            ctx.lineWidth = Math.max(1, 1.2 * scale);
            ctx.setLineDash([]);
          }
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.restore();
      }

      // Client-only floating workout rep progress bar (0 network messages)
      const wb = workoutBarRef.current;
      if (!editMode && !me.isDead && wb) {
        const elapsed = Math.max(0, now - wb.startedAt);
        if (elapsed < wb.durationMs) {
          const cam = cameraRef.current;
          const flat = isCameraFlat(cam);
          const headPos = projectWorld(
            me.x,
            me.y - (flat ? 32 : 0),
            flat ? 0 : me.sittingChairId ? 36 : 33,
            cam,
            viewW,
            viewH
          );
          const hasSpeech = Boolean(
            me.speechText && (!me.speechExpiresAt || me.speechExpiresAt > now)
          );
          const speechLift = hasSpeech
            ? (me.speechText && (me.speechText.length > 28 || me.speechText.includes('\n')) ? 48 : 34)
            : 0;
          const hasEmote = Boolean(
            me.activeEmote && (!me.emoteExpiresAt || me.emoteExpiresAt > now)
          );
          const emoteLift = hasEmote ? 20 : 0;
          const barW = 68;
          const barH = 7;
          const barX = Math.max(8, Math.min(viewW - barW - 8, Math.round(headPos.sx - barW / 2)));
          const barY = Math.max(
            20,
            Math.min(
              viewH - barH - 8,
              Math.round(headPos.sy - (me.customStatus ? 50 : 34) - speechLift - emoteLift)
            )
          );

          const fillSpan = Math.max(1, wb.durationMs - 250);
          const rawProgress = Math.max(0, Math.min(1, elapsed / fillSpan));
          const eased = 1 - Math.pow(1 - rawProgress, 3);
          const remaining = wb.durationMs - elapsed;
          const alpha = remaining < 250 ? Math.max(0, remaining / 250) : 1;

          const drawPillPath = (x: number, y: number, w: number, h: number) => {
            const r = Math.min(h / 2, w / 2);
            ctx.beginPath();
            ctx.moveTo(x + r, y);
            ctx.lineTo(x + w - r, y);
            ctx.arcTo(x + w, y, x + w, y + r, r);
            ctx.lineTo(x + w, y + h - r);
            ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
            ctx.lineTo(x + r, y + h);
            ctx.arcTo(x, y + h, x, y + h - r, r);
            ctx.lineTo(x, y + r);
            ctx.arcTo(x, y, x + r, y, r);
            ctx.closePath();
          };

          ctx.save();
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.globalAlpha = alpha;

          // Caption above pill
          ctx.font = 'bold 9px ui-monospace, SFMono-Regular, Menlo, monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          const caption = `${wb.label} #${wb.repCount}`;
          const cx = barX + barW / 2;
          const cy = barY - 3;
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = 'rgba(7, 11, 19, 0.9)';
          ctx.strokeText(caption, cx, cy);
          ctx.fillStyle = '#f8fafc';
          ctx.fillText(caption, cx, cy);

          // Dark-glass pill background
          drawPillPath(barX, barY, barW, barH);
          ctx.fillStyle = 'rgba(11, 18, 32, 0.86)';
          ctx.fill();

          // Clipped ease-out accent fill
          const innerW = Math.max(0, Math.round((barW - 2) * eased));
          if (innerW > 0) {
            ctx.save();
            drawPillPath(barX + 1, barY + 1, barW - 2, barH - 2);
            ctx.clip();
            ctx.fillStyle = wb.color;
            ctx.fillRect(barX + 1, barY + 1, innerW, barH - 2);
            ctx.restore();
          }

          // Subtle glass border
          drawPillPath(barX + 0.5, barY + 0.5, barW - 1, barH - 1);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.restore();
        }
      }

      if (!propsRef.current.paused && !document.hidden) {
        rafId = requestAnimationFrame(frame);
      } else {
        rafId = 0;
      }
    };

    const startLoop = () => {
      if (rafId || propsRef.current.paused || document.hidden) return;
      lastTime = performance.now();
      rafId = requestAnimationFrame(frame);
    };

    const stopLoop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    loopControlRef.current = { start: startLoop, stop: stopLoop };

    const onVisibilityChange = () => {
      if (document.hidden) stopLoop();
      else startLoop();
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('focus', startLoop);
    window.addEventListener('pageshow', startLoop);
    if (!document.hidden && !propsRef.current.paused) startLoop();

    return () => {
      stopLoop();
      loopControlRef.current = null;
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
        Math.min(effectiveLayout.width - fp.w, Math.round(((fx - fp.w / 2) * TILE_SIZE) / snap) * (snap / TILE_SIZE))
      );
      const sy = Math.max(
        0,
        Math.min(effectiveLayout.height - fp.h, Math.round(((fy - fp.h / 2) * TILE_SIZE) / snap) * (snap / TILE_SIZE))
      );
      callbacksRef.current.onDropCatalogItem?.(payload, sx, sy);
    } else {
      const tx = Math.max(0, Math.min(effectiveLayout.width - 1, Math.floor(fx)));
      const ty = Math.max(0, Math.min(effectiveLayout.height - 1, Math.floor(fy)));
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
      {!adminEditMode && !paused && (
        <div ref={shortcutsRef} className="absolute top-3 left-3 z-20">
          <button
            type="button"
            onClick={() => {
              if (!shortcutsOpen) dismissOnboardTip();
              setShortcutsOpen((open) => !open);
            }}
            aria-expanded={shortcutsOpen}
            title="Controls & shortcuts"
            className={`w-8 h-8 rounded-full backdrop-blur-md border text-xs font-pixel flex items-center justify-center cursor-pointer transition-colors ${
              shortcutsOpen
                ? 'bg-[#0b1220]/95 border-amber-400/50 text-amber-200'
                : 'bg-[#0b1220]/85 border-white/10 hover:border-white/25 text-slate-300'
            }`}
          >
            ?
          </button>
          {shortcutsOpen && (
            <div className="mt-2 w-60 bg-[#0b1220]/95 backdrop-blur-md border border-white/15 rounded-xl p-3 shadow-2xl text-[11px]">
              <div className="font-pixel text-[10px] text-amber-300 tracking-wide mb-2">
                CONTROLS &amp; SHORTCUTS
              </div>
              <div className="grid grid-cols-[auto_1fr] gap-x-2.5 gap-y-1.5 items-center text-slate-300">
                <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 font-mono text-[10px] text-slate-100 whitespace-nowrap">
                  WASD / ↑↓←→
                </kbd>
                <span>Walk / click floor</span>
                <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 font-mono text-[10px] text-slate-100 whitespace-nowrap">
                  Q / R
                </kbd>
                <span>Rotate view</span>
                <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 font-mono text-[10px] text-slate-100 whitespace-nowrap">
                  V
                </kbd>
                <span>2D / 2.5D</span>
                <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 font-mono text-[10px] text-slate-100 whitespace-nowrap">
                  E / Click
                </kbd>
                <span>Interact prop</span>
                <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 font-mono text-[10px] text-slate-100 whitespace-nowrap">
                  Click Player
                </kbd>
                <span>Duel challenge</span>
                <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 font-mono text-[10px] text-slate-100 whitespace-nowrap">
                  [ / ]
                </kbd>
                <span>Switch floor</span>
                <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 font-mono text-[10px] text-slate-100 whitespace-nowrap">
                  M
                </kbd>
                <span>Minimap</span>
                <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 font-mono text-[10px] text-slate-100 whitespace-nowrap">
                  0
                </kbd>
                <span>Fit office</span>
                <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 font-mono text-[10px] text-slate-100 whitespace-nowrap">
                  1–7
                </kbd>
                <span>Emotes</span>
                <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 font-mono text-[10px] text-slate-100 whitespace-nowrap">
                  /
                </kbd>
                <span>Find teammate</span>
              </div>
            </div>
          )}
        </div>
      )}
      {!adminEditMode && !paused && !shortcutsOpen && !followTargetUserId && !onboardDismissed && (
        <div
          role="status"
          className="absolute top-14 left-3 z-20 flex items-center gap-2 h-8 px-2.5 rounded-full bg-[#0b1220]/85 backdrop-blur-md border border-white/10 shadow-xl text-[11px] text-slate-200 max-w-[calc(100%-1.5rem)]"
        >
          <span className="truncate whitespace-nowrap">
            WASD / Click walk · E interact · 1–7 emote · ? keys
          </span>
          <button
            type="button"
            onClick={dismissOnboardTip}
            aria-label="Dismiss controls tip"
            title="Dismiss tip"
            className="w-5 h-5 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-100 hover:bg-white/[0.08] cursor-pointer transition shrink-0 focus-visible:ring-2 focus-visible:ring-sky-400/60 focus-visible:outline-none"
          >
            ×
          </button>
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
