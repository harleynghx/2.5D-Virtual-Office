import React, { useEffect, useRef } from 'react';
import { soundEngine } from '../audio/soundEngine';
import { FURNITURE_SPECS } from '../data/defaultOffice';
import {
  findAdjacentWalkableTile,
  findPath,
  getChairAtTile,
} from '../engine/pathfinding';
import {
  getZoomScale,
  renderOfficeScene,
  ZOOM_STEPS,
  type CameraState,
  type EditorPreview,
} from '../engine/renderer';
import {
  createSimPlayerFromPresence,
  findNearestInteractiveFurniture,
  pxToTile,
  stepLocalPlayer,
  stepRemotePlayer,
  tileCenterPx,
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
  EmotePayload,
  PresenceState,
  VelocityPayload,
  WalkTargetPayload,
} from '../types/realtime';
import type { AdminToolMode } from './AdminLayoutPanel';

export interface OfficeCanvasHandle {
  recenter: () => void;
  focusAt: (wx: number, wy: number) => void;
  triggerLocalEmote: (emote: EmoteId) => void;
  showLocalSpeech: (text: string) => void;
  showRemoteSpeech: (userId: string, text: string) => void;
  applyRemoteWalk: (payload: WalkTargetPayload) => void;
  applyRemoteVel: (payload: VelocityPayload) => void;
  applyRemoteEmote: (payload: EmotePayload) => void;
  standUpLocal: () => void;
}

interface OfficeCanvasProps {
  layout: OfficeLayout;
  localUserId: string;
  localPresence: PresenceState;
  peers: Record<string, PresenceState>;
  deskAssignments: DeskAssignment[];
  deskCustomizations: Record<string, DeskCustomization>;
  lighting: LightingMode;
  jukeboxPlaying: boolean;
  cameraRef: React.MutableRefObject<CameraState>;
  onZoomChange: (nextIdx: number) => void;
  onBroadcastWalk: (payload: WalkTargetPayload) => void;
  onBroadcastVel: (payload: VelocityPayload) => void;
  onSyncLocalState: (patch: Partial<PresenceState>) => void;
  onInteractFurniture: (item: FurnitureItem) => void;
  onStandFromChair: () => void;
  onLocalEmoteTriggered: (emote: EmoteId) => void;
  adminEditMode: boolean;
  adminTool: AdminToolMode;
  onAdminCanvasClick: (tx: number, ty: number) => void;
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
  lighting,
  jukeboxPlaying,
  cameraRef,
  onZoomChange,
  onBroadcastWalk,
  onBroadcastVel,
  onSyncLocalState,
  onInteractFurniture,
  onStandFromChair,
  onLocalEmoteTriggered,
  adminEditMode,
  adminTool,
  onAdminCanvasClick,
  handleRef,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Latest props ref for rAF loop
  const propsRef = useRef({
    layout,
    localUserId,
    localPresence,
    peers,
    deskAssignments,
    deskCustomizations,
    lighting,
    jukeboxPlaying,
    adminEditMode,
    adminTool,
  });
  propsRef.current = {
    layout,
    localUserId,
    localPresence,
    peers,
    deskAssignments,
    deskCustomizations,
    lighting,
    jukeboxPlaying,
    adminEditMode,
    adminTool,
  };

  const callbacksRef = useRef({
    onZoomChange,
    onBroadcastWalk,
    onBroadcastVel,
    onSyncLocalState,
    onInteractFurniture,
    onStandFromChair,
    onLocalEmoteTriggered,
    onAdminCanvasClick,
  });
  callbacksRef.current = {
    onZoomChange,
    onBroadcastWalk,
    onBroadcastVel,
    onSyncLocalState,
    onInteractFurniture,
    onStandFromChair,
    onLocalEmoteTriggered,
    onAdminCanvasClick,
  };

  // Simulation refs
  const localSimRef = useRef<SimPlayer>(createSimPlayerFromPresence(localPresence));
  const remoteSimsRef = useRef<Map<string, SimPlayer>>(new Map());
  const particlesRef = useRef<Particle[]>([]);
  const walkMarkerRef = useRef<{ x: number; y: number; until: number } | null>(null);
  const pendingInteractRef = useRef<FurnitureItem | null>(null);
  const hoveredItemRef = useRef<FurnitureItem | null>(null);
  const hoverTileRef = useRef<{ tx: number; ty: number }>({ tx: 0, ty: 0 });
  const keysDownRef = useRef<Set<string>>(new Set());
  const lastVelVectorRef = useRef<{ vx: number; vy: number }>({ vx: 0, vy: 0 });
  const velSeqRef = useRef(0);
  const lastHeartbeatRef = useRef(0);
  const lastFootstepRef = useRef(0);
  const lastInputTimeRef = useRef(Date.now());
  const autoIdleSentRef = useRef(false);
  const cameraFollowRef = useRef(true);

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

  // Sync local profile/status changes into SimPlayer without resetting position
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

  // Sync peer list into remoteSim map
  useEffect(() => {
    const map = remoteSimsRef.current;
    const activeIds = new Set<string>();
    for (const [uid, p] of Object.entries(peers)) {
      if (uid === localUserId) continue;
      activeIds.add(uid);
      const existing = map.get(uid);
      if (!existing) {
        map.set(uid, createSimPlayerFromPresence(p));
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
      }
    }
    for (const uid of map.keys()) {
      if (!activeIds.has(uid)) {
        map.delete(uid);
      }
    }
  }, [peers, localUserId]);

  // Expose imperative actions to App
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
      triggerLocalEmote: (emote: EmoteId) => {
        const me = localSimRef.current;
        me.activeEmote = emote;
        me.emoteExpiresAt =
          emote === 'dance' ? null : performance.now() + 2400;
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
        const r = remoteSimsRef.current.get(payload.userId);
        if (!r) return;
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
        const r = remoteSimsRef.current.get(payload.userId);
        if (!r || payload.seq < r.lastSeq) return;
        r.lastSeq = payload.seq;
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
        const r = remoteSimsRef.current.get(payload.userId);
        if (!r) return;
        r.activeEmote = payload.emote;
        r.emoteExpiresAt =
          payload.emote && payload.emote !== 'dance' ? performance.now() + 2400 : null;
        if (payload.emote === 'party') {
          spawnConfetti(r.x, r.y);
        }
      },
      standUpLocal: () => {
        localSimRef.current.sittingChairId = null;
      },
    };
  }, [cameraRef, handleRef]);

  // Keyboard movement + emote shortcuts + E interact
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

    const getInputVector = () => {
      const k = keysDownRef.current;
      let vx = 0;
      let vy = 0;
      if (k.has('KeyA') || k.has('ArrowLeft')) vx -= 1;
      if (k.has('KeyD') || k.has('ArrowRight')) vx += 1;
      if (k.has('KeyW') || k.has('ArrowUp')) vy -= 1;
      if (k.has('KeyS') || k.has('ArrowDown')) vy += 1;
      return { vx, vy };
    };

    const emitVelocityIfChanged = () => {
      const { vx, vy } = getInputVector();
      const prev = lastVelVectorRef.current;
      if (vx === prev.vx && vy === prev.vy) return;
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
        sittingChairId: me.sittingChairId,
        seq: velSeqRef.current,
      });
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
      markActive();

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
        const nearest = findNearestInteractiveFurniture(
          propsRef.current.layout,
          me.x,
          me.y
        );
        if (nearest) {
          interactWithFurniture(nearest);
        }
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
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [handleRef]);

  const interactWithFurniture = (item: FurnitureItem) => {
    const me = localSimRef.current;
    if (item.type === 'chair') {
      const center = tileCenterPx(item.x, item.y);
      me.x = center.x;
      me.y = center.y;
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
    }
    callbacksRef.current.onInteractFurniture(item);
  };

  // Pointer interactions (Pan, Zoom, Click-to-Walk, Admin Edit)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let dragging = false;
    let movedDist = 0;
    let startX = 0;
    let startY = 0;
    let camStartX = 0;
    let camStartY = 0;

    const screenToWorld = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect();
      const zoom = getZoomScale(cameraRef.current);
      const camLeft = Math.round(cameraRef.current.x - rect.width / (2 * zoom));
      const camTop = Math.round(cameraRef.current.y - rect.height / (2 * zoom));
      const wx = camLeft + (clientX - rect.left) / zoom;
      const wy = camTop + (clientY - rect.top) / zoom;
      return {
        wx,
        wy,
        tx: Math.floor(wx / TILE_SIZE),
        ty: Math.floor(wy / TILE_SIZE),
      };
    };

    const onPointerDown = (e: PointerEvent) => {
      lastInputTimeRef.current = Date.now();
      autoIdleSentRef.current = false;
      dragging = true;
      movedDist = 0;
      startX = e.clientX;
      startY = e.clientY;
      camStartX = cameraRef.current.x;
      camStartY = cameraRef.current.y;
      canvas.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      const { tx, ty } = screenToWorld(e.clientX, e.clientY);
      hoverTileRef.current = { tx, ty };

      const layoutNow = propsRef.current.layout;
      hoveredItemRef.current =
        layoutNow.furniture.find(
          (f) => tx >= f.x && tx < f.x + f.w && ty >= f.y && ty < f.y + f.h
        ) ?? null;

      if (!dragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      movedDist = Math.hypot(dx, dy);
      if (movedDist > 6) {
        cameraFollowRef.current = false;
        const zoom = getZoomScale(cameraRef.current);
        cameraRef.current.x = camStartX - dx / zoom;
        cameraRef.current.y = camStartY - dy / zoom;
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      if (movedDist > 6 || e.button !== 0) return;

      const { tx, ty } = screenToWorld(e.clientX, e.clientY);
      const layoutNow = propsRef.current.layout;
      if (tx < 0 || ty < 0 || tx >= layoutNow.width || ty >= layoutNow.height) return;

      if (propsRef.current.adminEditMode) {
        callbacksRef.current.onAdminCanvasClick(tx, ty);
        return;
      }

      const me = localSimRef.current;
      const clickedItem = layoutNow.furniture.find(
        (f) => tx >= f.x && tx < f.x + f.w && ty >= f.y && ty < f.y + f.h
      );

      // Chair click -> walk onto chair and sit
      if (clickedItem && clickedItem.type === 'chair') {
        const myTile = pxToTile(me.x, me.y);
        if (myTile.tx === clickedItem.x && myTile.ty === clickedItem.y) {
          interactWithFurniture(clickedItem);
          return;
        }
        const path = findPath(layoutNow, myTile.tx, myTile.ty, clickedItem.x, clickedItem.y);
        if (path.length > 0) {
          pendingInteractRef.current = clickedItem;
          me.path = path;
          walkMarkerRef.current = { x: clickedItem.x, y: clickedItem.y, until: performance.now() + 1200 };
          cameraFollowRef.current = true;
          callbacksRef.current.onBroadcastWalk({
            userId: propsRef.current.localUserId,
            fromX: me.x,
            fromY: me.y,
            toTileX: clickedItem.x,
            toTileY: clickedItem.y,
            sentAt: Date.now(),
          });
        }
        return;
      }

      // Interactive non-walkable furniture click -> walk adjacent then interact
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
            cameraFollowRef.current = true;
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

      // Normal floor click-to-walk
      const myTile = pxToTile(me.x, me.y);
      const path = findPath(layoutNow, myTile.tx, myTile.ty, tx, ty);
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

  // Main 60fps Canvas Loop + ResizeObserver + visibilitychange pause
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
    };
    resize();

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
        lighting: curLighting,
        jukeboxPlaying: jbPlaying,
        adminEditMode: editMode,
      } = propsRef.current;

      // 1. Step local player
      const k = keysDownRef.current;
      let ivx = 0;
      let ivy = 0;
      if (k.has('KeyA') || k.has('ArrowLeft')) ivx -= 1;
      if (k.has('KeyD') || k.has('ArrowRight')) ivx += 1;
      if (k.has('KeyW') || k.has('ArrowUp')) ivy -= 1;
      if (k.has('KeyS') || k.has('ArrowDown')) ivy += 1;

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

      // 2Hz velocity/position correction heartbeat while moving via keys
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

      // 2. Step remote players
      for (const r of remoteSimsRef.current.values()) {
        stepRemotePlayer(r, curLayout, dt, now);
      }

      // 3. Ambient particles (coffee steam, jukebox notes)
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

      // Update particles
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
        if (pt.kind === 'confetti') {
          pt.vy += 120 * dt;
        }
      }

      // 4. Camera follow
      if (cameraFollowRef.current) {
        const alpha = 1 - Math.exp(-8 * dt);
        cameraRef.current.x += (me.x - cameraRef.current.x) * alpha;
        cameraRef.current.y += (me.y - cameraRef.current.y) * alpha;
      }

      // 5. Inactivity check (Working -> Idle after 7 min)
      if (
        !autoIdleSentRef.current &&
        me.status === 'working' &&
        Date.now() - lastInputTimeRef.current >= INACTIVITY_MS
      ) {
        autoIdleSentRef.current = true;
        callbacksRef.current.onSyncLocalState({ status: 'idle' });
      }

      // 6. Nearest prompt
      const nearest = findNearestInteractiveFurniture(curLayout, me.x, me.y);
      const nearestPrompt = nearest
        ? {
            item: nearest,
            label:
              nearest.type === 'chair'
                ? me.sittingChairId === nearest.id
                  ? 'Sitting'
                  : 'Sit'
                : FURNITURE_SPECS[nearest.type]?.label ?? 'Interact',
          }
        : null;

      const editorPreview: EditorPreview | undefined = editMode
        ? {
            active: true,
            hoverTileX: hoverTileRef.current.tx,
            hoverTileY: hoverTileRef.current.ty,
            valid:
              hoverTileRef.current.tx >= 0 &&
              hoverTileRef.current.ty >= 0 &&
              hoverTileRef.current.tx < curLayout.width &&
              hoverTileRef.current.ty < curLayout.height,
          }
        : undefined;

      // 7. Render 5-pass scene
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
        walkMarker: walkMarkerRef.current,
        hoveredItem: hoveredItemRef.current,
        nearestPrompt,
        jukeboxPlaying: jbPlaying,
        particles: pts,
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
      if (document.hidden) {
        stopLoop();
      } else {
        startLoop();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    if (!document.hidden) startLoop();

    return () => {
      stopLoop();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      ro.disconnect();
    };
  }, [cameraRef]);

  return (
    <div ref={containerRef} className="relative flex-1 h-full overflow-hidden bg-[#0f121a]">
      <canvas ref={canvasRef} className="block w-full h-full cursor-pointer" />
      <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 bg-[#141822]/85 border border-slate-700/80 rounded-full px-3.5 py-1 text-[11px] text-slate-300 hidden md:flex items-center gap-3">
        <span>WASD / Click to Walk</span>
        <span className="text-slate-600">•</span>
        <span>E / Click Props</span>
        <span className="text-slate-600">•</span>
        <span>Drag to Pan • Scroll to Zoom</span>
      </div>
    </div>
  );
};
