import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { soundEngine } from '../audio/soundEngine';
import {
  cloneLayout,
  createDefaultOfficeLayout,
  FURNITURE_SPECS,
  getRotatedFootprint,
  rotateDirectionCW,
} from '../data/defaultOffice';
import {
  computeFitScale,
  fitCameraToOffice,
  projectWorld,
  rotateCamera,
  screenDeltaToWorld,
  stepCamera,
  unprojectScreen,
  ZOOM_STEPS,
  type CameraState,
} from '../engine/camera';
import {
  applyTileList,
  applyTileRectFill,
  applyWallBox,
  clampMapDimensions,
  createBlankOfficeShell,
  createPlacedFurniture,
  findFurnitureInBox,
  findPairedChairForDesk,
  findTopFurnitureAt,
  getDeskPairedChairPlacement,
  hasOldOfficeOnLeft,
  MAX_MAP_HEIGHT,
  MAX_MAP_WIDTH,
  mergeSideBySideLayout,
  MIN_MAP_HEIGHT,
  MIN_MAP_WIDTH,
  resizeOfficeLayout,
  rotateTileOrientation,
  snapTileCoord,
} from '../engine/mapEditorUtils';
import { isTileSolid } from '../engine/pathfinding';
import { renderOfficeScene, type EditorPreview } from '../engine/renderer';
import type { Direction } from '../types/avatar';
import {
  TILE_SIZE,
  type DeskAssignment,
  type DeskCustomization,
  type FurnitureType,
  type LightingMode,
  type OfficeLayout,
  type TileType,
} from '../types/office';
import {
  FURNITURE_CHOICES,
  getFurnitureThumbUrl,
  getTileThumbUrl,
  TILE_CHOICES,
  type CatalogDragPayload,
} from './AdminLayoutPanel';
import {
  IconCube,
  IconFit,
  IconTurnLeft,
  IconTurnRight,
} from './PixelIcons';
import { RgbColorWheel } from './RgbColorWheel';

type StudioMode =
  | 'select'
  | 'brush'
  | 'rect_fill'
  | 'wall_box'
  | 'place_furniture'
  | 'rotate'
  | 'delete'
  | 'spawn'
  | 'zone';

interface MapEditorStudioProps {
  initialLayout: OfficeLayout;
  floorLabel?: string;
  deskAssignments: DeskAssignment[];
  deskCustomizations: Record<string, DeskCustomization>;
  floorLampStates: Record<string, boolean>;
  lighting: LightingMode;
  onSave: (nextLayout: OfficeLayout) => Promise<void>;
  onResetDefault: (defaultLayout: OfficeLayout) => Promise<void>;
  canResetDefault: boolean;
  onCancel: () => void;
}

const MAX_UNDO = 50;
const SNAP_OPTIONS: ReadonlyArray<{ px: number; label: string; title: string }> = [
  { px: 1, label: 'FREE', title: 'Free Move (1px) — hold Alt to temporarily snap to tile' },
  { px: 4, label: '4px', title: 'Snap to 4px sub-grid' },
  { px: 8, label: '8px', title: 'Snap to 8px quarter-tile grid' },
  { px: 32, label: 'TILE', title: 'Snap to Tile (32px) — hold Alt for temporary free move' },
];

const MODE_BUTTONS: { id: StudioMode; label: string; keyHint: string }[] = [
  { id: 'select', label: 'SELECT', keyHint: 'V' },
  { id: 'brush', label: 'BRUSH', keyHint: 'B' },
  { id: 'rect_fill', label: 'RECT FILL', keyHint: 'G' },
  { id: 'wall_box', label: 'WALL BOX', keyHint: 'W' },
  { id: 'rotate', label: 'ROTATE', keyHint: 'R' },
  { id: 'delete', label: 'DELETE', keyHint: 'X' },
  { id: 'spawn', label: 'SPAWN', keyHint: '' },
  { id: 'zone', label: 'ZONE', keyHint: '' },
];

const DIR_BUTTONS: { dir: Direction; label: string }[] = [
  { dir: 'down', label: '↓ S' },
  { dir: 'left', label: '← W' },
  { dir: 'up', label: '↑ N' },
  { dir: 'right', label: '→ E' },
];

function isTextInputTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
}

export const MapEditorStudio: React.FC<MapEditorStudioProps> = ({
  initialLayout,
  floorLabel,
  deskAssignments,
  deskCustomizations,
  floorLampStates,
  lighting,
  onSave,
  onResetDefault,
  canResetDefault,
  onCancel,
}) => {
  const [draft, setDraft] = useState<OfficeLayout>(() => cloneLayout(initialLayout));
  const [undoStack, setUndoStack] = useState<OfficeLayout[]>([]);
  const [redoStack, setRedoStack] = useState<OfficeLayout[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [mode, setMode] = useState<StudioMode>('select');
  const [activeTile, setActiveTile] = useState<TileType>('floor_wood');
  const [activeFurniture, setActiveFurniture] = useState<FurnitureType>('desk_slot');
  const [placeDir, setPlaceDir] = useState<Direction>('down');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [snapPx, setSnapPx] = useState<number>(1);
  const [catalogTab, setCatalogTab] = useState<'tiles' | 'furniture'>('furniture');
  const [showGrid, setShowGrid] = useState(true);
  const [preview25D, setPreview25D] = useState(false);
  const [zoomIndex, setZoomIndex] = useState(0);

  const [widthInput, setWidthInput] = useState(String(initialLayout.width));
  const [heightInput, setHeightInput] = useState(String(initialLayout.height));
  const [zoneName, setZoneName] = useState('QUIET ZONE');
  const [zoneColor, setZoneColor] = useState('#38bdf8');
  const [catalogDrag, setCatalogDrag] = useState<CatalogDragPayload | null>(null);
  const [cursorReadout, setCursorReadout] = useState<{
    tx: number;
    ty: number;
    px: number;
    py: number;
  }>({ tx: 0, ty: 0, px: 0, py: 0 });

  // Live refs for 60fps canvas loop & event handlers
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const floatingBarRef = useRef<HTMLDivElement | null>(null);
  const draftRef = useRef<OfficeLayout>(draft);
  draftRef.current = draft;
  const undoRef = useRef<OfficeLayout[]>(undoStack);
  undoRef.current = undoStack;
  const redoRef = useRef<OfficeLayout[]>(redoStack);
  redoRef.current = redoStack;
  const modeRef = useRef<StudioMode>(mode);
  modeRef.current = mode;
  const activeTileRef = useRef<TileType>(activeTile);
  activeTileRef.current = activeTile;
  const activeFurnitureRef = useRef<FurnitureType>(activeFurniture);
  activeFurnitureRef.current = activeFurniture;
  const placeDirRef = useRef<Direction>(placeDir);
  placeDirRef.current = placeDir;
  const selectedIdsRef = useRef<string[]>(selectedIds);
  selectedIdsRef.current = selectedIds;
  const setSelection = useCallback((ids: string[]) => {
    selectedIdsRef.current = ids;
    setSelectedIds(ids);
  }, []);
  const marqueeRectRef = useRef<EditorPreview['marqueeRect']>(null);
  const snapPxRef = useRef<number>(snapPx);
  snapPxRef.current = snapPx;
  const showGridRef = useRef<boolean>(showGrid);
  showGridRef.current = showGrid;
  const preview25DRef = useRef<boolean>(preview25D);
  preview25DRef.current = preview25D;
  const zoneNameRef = useRef<string>(zoneName);
  zoneNameRef.current = zoneName;
  const zoneColorRef = useRef<string>(zoneColor);
  zoneColorRef.current = zoneColor;
  const catalogDragRef = useRef<CatalogDragPayload | null>(catalogDrag);
  catalogDragRef.current = catalogDrag;
  const lightingRef = useRef<LightingMode>(lighting);
  lightingRef.current = lighting;
  const deskAssignmentsRef = useRef<DeskAssignment[]>(deskAssignments);
  deskAssignmentsRef.current = deskAssignments;
  const deskCustomizationsRef = useRef<Record<string, DeskCustomization>>(deskCustomizations);
  deskCustomizationsRef.current = deskCustomizations;
  const floorLampStatesRef = useRef<Record<string, boolean>>(floorLampStates);
  floorLampStatesRef.current = floorLampStates;

  const cameraRef = useRef<CameraState>({
    x: (initialLayout.width * TILE_SIZE) / 2,
    y: (initialLayout.height * TILE_SIZE) / 2,
    baseScale: 1,
    zoomIndex: 0,
    viewMode: '2d',
    yaw: 0,
    yawTarget: (-30 * Math.PI) / 180,
    squash: 1,
    spacing: 1,
  });

  const hoverRef = useRef<{ fx: number; fy: number; tx: number; ty: number }>({
    fx: 0,
    fy: 0,
    tx: 0,
    ty: 0,
  });
  const rectPreviewRef = useRef<EditorPreview['rectPreview']>(null);
  const spaceHeldRef = useRef(false);
  const altHeldRef = useRef(false);
  const getEffectiveSnapPx = useCallback((altOverride?: boolean): number => {
    const alt = altOverride ?? altHeldRef.current;
    if (!alt) return snapPxRef.current;
    return snapPxRef.current === 32 ? 1 : 32;
  }, []);
  const dragStateRef = useRef<
    | null
    | { kind: 'pan'; lastX: number; lastY: number }
    | {
        kind: 'right_pan_or_delete';
        startX: number;
        startY: number;
        lastX: number;
        lastY: number;
        panned: boolean;
      }
    | {
        kind: 'move_furniture';
        ids: string[];
        clickedId: string;
        wasMulti: boolean;
        startFx: number;
        startFy: number;
        origins: Array<{ id: string; x: number; y: number; w: number; h: number }>;
        before: OfficeLayout;
        moved: boolean;
      }
    | {
        kind: 'marquee';
        startFx: number;
        startFy: number;
        additive: boolean;
        baseIds: string[];
      }
    | { kind: 'brush'; before: OfficeLayout; changed: boolean }
    | { kind: 'erase'; before: OfficeLayout; erasedCount: number; lastLabel: string }
    | { kind: 'rect'; x0: number; y0: number; rectKind: 'fill' | 'box' }
  >(null);

  const eraseTopAt = useCallback(
    (
      layout: OfficeLayout,
      fx: number,
      fy: number,
      tx: number,
      ty: number
    ): {
      next: OfficeLayout;
      removedLabel: string;
      removedId?: string;
      removedIds?: string[];
    } | null => {
      const hit = findTopFurnitureAt(layout, fx, fy);
      if (hit) {
        const next = cloneLayout(layout);
        const removeIds = new Set<string>([hit.id]);
        if (hit.type === 'desk_slot') {
          const pairedChair = findPairedChairForDesk(next, hit.id);
          if (pairedChair) removeIds.add(pairedChair.id);
        }
        next.furniture = next.furniture.filter((f) => !removeIds.has(f.id));
        return {
          next,
          removedLabel: FURNITURE_SPECS[hit.type].label,
          removedId: hit.id,
          removedIds: Array.from(removeIds),
        };
      }
      const zIdx = layout.zones.findIndex(
        (z) => Math.abs(z.x - tx) <= 1 && Math.abs(z.y - ty) <= 1
      );
      if (zIdx >= 0) {
        const next = cloneLayout(layout);
        const [removed] = next.zones.splice(zIdx, 1);
        return { next, removedLabel: `zone "${removed.label}"` };
      }
      return null;
    },
    []
  );

  const flashStatus = useCallback((msg: string) => {
    setStatusMsg(msg);
  }, []);

  useEffect(() => {
    if (!statusMsg) return;
    const t = window.setTimeout(() => setStatusMsg(null), 2600);
    return () => window.clearTimeout(t);
  }, [statusMsg]);

  const tileThumbs = useMemo(
    () =>
      Object.fromEntries(TILE_CHOICES.map((t) => [t.id, getTileThumbUrl(t.id)])) as Record<
        TileType,
        string
      >,
    []
  );

  const furnitureThumbs = useMemo(
    () =>
      Object.fromEntries(
        FURNITURE_CHOICES.map((ft) => [
          ft,
          getFurnitureThumbUrl(ft, ft === 'chair' ? 'up' : 'down'),
        ])
      ) as Record<FurnitureType, string>,
    []
  );

  const placePreviewThumb = useMemo(
    () => getFurnitureThumbUrl(activeFurniture, placeDir),
    [activeFurniture, placeDir]
  );

  const pushUndoSnapshot = useCallback((snapshot: OfficeLayout) => {
    setUndoStack((prev) => {
      const next = [...prev, snapshot];
      return next.length > MAX_UNDO ? next.slice(next.length - MAX_UNDO) : next;
    });
    setRedoStack([]);
    setDirty(true);
  }, []);

  const commitLayout = useCallback((nextLayout: OfficeLayout, markDirty = true) => {
    const prev = draftRef.current;
    setUndoStack((u) => {
      const out = [...u, cloneLayout(prev)];
      return out.length > MAX_UNDO ? out.slice(out.length - MAX_UNDO) : out;
    });
    setRedoStack([]);
    draftRef.current = nextLayout;
    setDraft(nextLayout);
    if (markDirty) setDirty(true);
  }, []);

  const fitView = useCallback((targetLayout?: OfficeLayout) => {
    const el = containerRef.current;
    if (!el) return;
    const l = targetLayout ?? draftRef.current;
    const rect = el.getBoundingClientRect();
    const idx = fitCameraToOffice(
      cameraRef.current,
      l.width * TILE_SIZE,
      l.height * TILE_SIZE,
      rect.width,
      rect.height
    );
    setZoomIndex(idx);
  }, []);

  // Sync camera mode when 2D / 2.5D preview toggled
  useEffect(() => {
    cameraRef.current.viewMode = preview25D ? '2.5d' : '2d';
    const el = containerRef.current;
    if (el) {
      const rect = el.getBoundingClientRect();
      cameraRef.current.baseScale = computeFitScale(
        cameraRef.current,
        draftRef.current.width * TILE_SIZE,
        draftRef.current.height * TILE_SIZE,
        rect.width,
        rect.height
      );
    }
  }, [preview25D]);

  const handleUndo = useCallback(() => {
    const stack = undoRef.current;
    if (stack.length === 0) return;
    const previous = stack[stack.length - 1];
    const current = draftRef.current;
    setUndoStack(stack.slice(0, -1));
    setRedoStack((r) => [...r, cloneLayout(current)]);
    draftRef.current = previous;
    setDraft(previous);
    setWidthInput(String(previous.width));
    setHeightInput(String(previous.height));
    const prevIds = selectedIdsRef.current;
    if (prevIds.length > 0) {
      const pruned = prevIds.filter((id) => previous.furniture.some((f) => f.id === id));
      if (pruned.length !== prevIds.length) setSelection(pruned);
    }
    setDirty(true);
    soundEngine.playSfx('uiClick');
    flashStatus('Undo');
  }, [flashStatus, setSelection]);

  const handleRedo = useCallback(() => {
    const stack = redoRef.current;
    if (stack.length === 0) return;
    const next = stack[stack.length - 1];
    const current = draftRef.current;
    setRedoStack(stack.slice(0, -1));
    setUndoStack((u) => {
      const out = [...u, cloneLayout(current)];
      return out.length > MAX_UNDO ? out.slice(out.length - MAX_UNDO) : out;
    });
    draftRef.current = next;
    setDraft(next);
    setWidthInput(String(next.width));
    setHeightInput(String(next.height));
    setDirty(true);
    soundEngine.playSfx('uiClick');
    flashStatus('Redo');
  }, [flashStatus]);

  const handleRotateAction = useCallback(
    (fallbackFx?: number, fallbackFy?: number) => {
      if (modeRef.current === 'place_furniture') {
        const nextDir = rotateDirectionCW(placeDirRef.current);
        setPlaceDir(nextDir);
        soundEngine.playSfx('uiClick');
        return;
      }
      if (
        modeRef.current === 'brush' ||
        modeRef.current === 'rect_fill' ||
        modeRef.current === 'wall_box'
      ) {
        const rotated = rotateTileOrientation(activeTileRef.current);
        if (rotated) {
          activeTileRef.current = rotated;
          setActiveTile(rotated);
          soundEngine.playSfx('uiClick');
          const label = TILE_CHOICES.find((t) => t.id === rotated)?.label ?? rotated;
          flashStatus(`Rotated tile: ${label}`);
        }
        return;
      }
      const cur = draftRef.current;
      const targetIds =
        selectedIdsRef.current.length > 0
          ? selectedIdsRef.current
          : fallbackFx !== undefined && fallbackFy !== undefined
          ? (() => {
              const hit = findTopFurnitureAt(cur, fallbackFx, fallbackFy);
              return hit ? [hit.id] : [];
            })()
          : [];
      if (targetIds.length === 0) {
        if (fallbackFx !== undefined && fallbackFy !== undefined) {
          const tx = Math.floor(fallbackFx);
          const ty = Math.floor(fallbackFy);
          const tile = cur.tiles[ty]?.[tx];
          const rotated = tile ? rotateTileOrientation(tile) : null;
          if (rotated) {
            commitLayout(applyTileList(cur, [{ x: tx, y: ty }], rotated));
            soundEngine.playSfx('uiClick');
            const label = TILE_CHOICES.find((t) => t.id === rotated)?.label ?? rotated;
            flashStatus(`Rotated tile: ${label}`);
          }
        }
        return;
      }

      const idSet = new Set(targetIds);
      const next = cloneLayout(cur);
      const rotatedIds: string[] = [];
      let lastLabel = '';
      let lastDir = '';
      for (const item of next.furniture) {
        if (!idSet.has(item.id)) continue;
        // If both a desk and its paired chair are selected, the desk rotation repositions & turns the chair
        if (item.type === 'chair' && item.meta?.pairedDeskId && idSet.has(item.meta.pairedDeskId)) {
          rotatedIds.push(item.id);
          continue;
        }
        const nextDir = rotateDirectionCW(item.dir ?? (item.type === 'chair' ? 'up' : 'down'));
        const { w, h } = getRotatedFootprint(item.type, nextDir);
        item.dir = nextDir;
        item.w = w;
        item.h = h;
        item.x = Math.max(0, Math.min(next.width - w, item.x));
        item.y = Math.max(0, Math.min(next.height - h, item.y));
        rotatedIds.push(item.id);
        lastLabel = FURNITURE_SPECS[item.type].label;
        lastDir = nextDir.toUpperCase();

        if (item.type === 'desk_slot') {
          const pairedChair = findPairedChairForDesk(next, item.id);
          if (pairedChair) {
            const placement = getDeskPairedChairPlacement(item, next);
            pairedChair.x = placement.x;
            pairedChair.y = placement.y;
            pairedChair.dir = placement.dir;
          }
        }
      }
      if (rotatedIds.length === 0) return;
      commitLayout(next);
      setSelection(rotatedIds);
      soundEngine.playSfx('uiClick');
      flashStatus(
        rotatedIds.length === 1
          ? `Rotated ${lastLabel} (${lastDir})`
          : `Rotated ${rotatedIds.length} objects`
      );
    },
    [commitLayout, flashStatus, setSelection]
  );

  const handleDuplicateSelected = useCallback(() => {
    const ids = selectedIdsRef.current;
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const cur = draftRef.current;
    const sources = cur.furniture.filter((f) => idSet.has(f.id));
    if (sources.length === 0) return;
    const clonedDeskIds = new Set(
      sources.filter((f) => f.type === 'desk_slot').map((f) => f.id)
    );
    const offset = snapPxRef.current >= 32 ? 1 : 0.5;
    let next = cur;
    const newIds: string[] = [];
    for (const src of sources) {
      if (src.type === 'chair' && src.meta?.pairedDeskId && clonedDeskIds.has(src.meta.pairedDeskId)) {
        continue;
      }
      const res = createPlacedFurniture(
        next,
        src.type,
        src.x + offset,
        src.y + offset,
        src.dir ?? (src.type === 'chair' ? 'up' : 'down')
      );
      next = res.layout;
      newIds.push(res.item.id);
      if (src.type === 'desk_slot') {
        const hadPairedChair = Boolean(findPairedChairForDesk(cur, src.id));
        const hasNewPairedChair = Boolean(findPairedChairForDesk(next, res.item.id));
        if (hadPairedChair && !hasNewPairedChair) {
          const placement = getDeskPairedChairPlacement(res.item, next);
          let chairId = `chair-${res.item.id}`;
          let suffix = 2;
          while (next.furniture.some((f) => f.id === chairId)) {
            chairId = `chair-${res.item.id}-${suffix}`;
            suffix += 1;
          }
          const clonedNext = cloneLayout(next);
          clonedNext.furniture.push({
            id: chairId,
            type: 'chair',
            x: placement.x,
            y: placement.y,
            w: 1,
            h: 1,
            dir: placement.dir,
            meta: { seatKind: 'desk', pairedDeskId: res.item.id },
          });
          next = clonedNext;
        }
      }
    }
    commitLayout(next);
    setSelection(newIds);
    soundEngine.playSfx('uiClick');
    flashStatus(
      newIds.length === 1
        ? `Duplicated ${FURNITURE_SPECS[sources[0].type].label}`
        : `Duplicated ${newIds.length} objects`
    );
  }, [commitLayout, flashStatus, setSelection]);

  const handleDeleteSelected = useCallback(() => {
    const ids = selectedIdsRef.current;
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const cur = draftRef.current;
    const removed = cur.furniture.filter((f) => idSet.has(f.id));
    if (removed.length === 0) return;
    const deleteIds = new Set(idSet);
    for (const item of removed) {
      if (item.type === 'desk_slot') {
        const pairedChair = findPairedChairForDesk(cur, item.id);
        if (pairedChair) deleteIds.add(pairedChair.id);
      }
    }
    const next = cloneLayout(cur);
    next.furniture = next.furniture.filter((f) => !deleteIds.has(f.id));
    commitLayout(next);
    setSelection([]);
    soundEngine.playSfx('uiClick');
    flashStatus(
      removed.length === 1
        ? `Deleted ${FURNITURE_SPECS[removed[0].type].label}`
        : `Deleted ${removed.length} objects`
    );
  }, [commitLayout, flashStatus, setSelection]);

  const handleNudgeSelected = useCallback(
    (dxPx: number, dyPx: number) => {
      const ids = selectedIdsRef.current;
      if (ids.length === 0) return;
      const cur = draftRef.current;
      const moveIdSet = new Set(ids);
      for (const f of cur.furniture) {
        if (moveIdSet.has(f.id) && f.type === 'desk_slot') {
          const pairedChair = findPairedChairForDesk(cur, f.id);
          if (pairedChair) moveIdSet.add(pairedChair.id);
        }
      }
      const items = cur.furniture.filter((f) => moveIdSet.has(f.id));
      if (items.length === 0) return;
      let minX = Infinity;
      let minY = Infinity;
      let maxR = -Infinity;
      let maxB = -Infinity;
      for (const it of items) {
        minX = Math.min(minX, it.x);
        minY = Math.min(minY, it.y);
        maxR = Math.max(maxR, it.x + it.w);
        maxB = Math.max(maxB, it.y + it.h);
      }
      const dx = Math.max(-minX, Math.min(cur.width - maxR, dxPx / TILE_SIZE));
      const dy = Math.max(-minY, Math.min(cur.height - maxB, dyPx / TILE_SIZE));
      if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return;
      const next = cloneLayout(cur);
      for (const it of next.furniture) {
        if (!moveIdSet.has(it.id)) continue;
        it.x += dx;
        it.y += dy;
      }
      commitLayout(next);
    },
    [commitLayout]
  );

  const handleAlignSelectedToTile = useCallback(() => {
    const ids = selectedIdsRef.current;
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const cur = draftRef.current;
    let changed = false;
    const next = cloneLayout(cur);
    for (const item of next.furniture) {
      if (!idSet.has(item.id)) continue;
      if (item.type === 'chair' && item.meta?.pairedDeskId && idSet.has(item.meta.pairedDeskId)) {
        continue;
      }
      const nx = Math.max(0, Math.min(next.width - item.w, Math.round(item.x)));
      const ny = Math.max(0, Math.min(next.height - item.h, Math.round(item.y)));
      if (Math.abs(nx - item.x) > 1e-6 || Math.abs(ny - item.y) > 1e-6) {
        item.x = nx;
        item.y = ny;
        changed = true;
      }
      if (item.type === 'desk_slot') {
        const pairedChair = findPairedChairForDesk(next, item.id);
        if (pairedChair) {
          const placement = getDeskPairedChairPlacement(item, next);
          if (
            Math.abs(placement.x - pairedChair.x) > 1e-6 ||
            Math.abs(placement.y - pairedChair.y) > 1e-6 ||
            pairedChair.dir !== placement.dir
          ) {
            pairedChair.x = placement.x;
            pairedChair.y = placement.y;
            pairedChair.dir = placement.dir;
            changed = true;
          }
        }
      }
    }
    if (!changed) {
      flashStatus('Already aligned to tile grid');
      return;
    }
    commitLayout(next);
    soundEngine.playSfx('uiClick');
    flashStatus('Aligned to tile grid');
  }, [commitLayout, flashStatus]);

  const isSideBySide = useMemo(() => hasOldOfficeOnLeft(draft), [draft]);

  const handleBuildSideBySide = useCallback(() => {
    if (!hasOldOfficeOnLeft(draftRef.current)) {
      const merged = mergeSideBySideLayout(createDefaultOfficeLayout(), draftRef.current);
      commitLayout(merged);
      setSelection([]);
      setWidthInput(String(merged.width));
      setHeightInput(String(merged.height));
      fitView(merged);
      soundEngine.playSfx('uiClick');
      flashStatus('Placed Old Office on left + your New Map on right (Spawn in Old Office)');
    } else {
      if (
        !window.confirm(
          'Reset the right-side New Map wing to a fresh empty room? (Old Office on the left stays untouched; Undoable with Ctrl+Z)'
        )
      ) {
        return;
      }
      const merged = mergeSideBySideLayout(
        createDefaultOfficeLayout(),
        createBlankOfficeShell(24, 19, 'floor_check')
      );
      commitLayout(merged);
      setSelection([]);
      setWidthInput(String(merged.width));
      setHeightInput(String(merged.height));
      fitView(merged);
      soundEngine.playSfx('uiClick');
      flashStatus('Created fresh New Map wing on right');
    }
  }, [commitLayout, fitView, flashStatus, setSelection]);

  const handleSave = useCallback(async () => {
    if (saving) return;
    const toSave = cloneLayout(draftRef.current);
    setSaving(true);
    try {
      await onSave(toSave);
      draftRef.current = toSave;
      setDraft(toSave);
      setWidthInput(String(toSave.width));
      setHeightInput(String(toSave.height));
      setDirty(false);
    } catch (e) {
      flashStatus(e instanceof Error ? e.message : 'Save failed');
    } finally {
      setSaving(false);
    }
  }, [flashStatus, onSave, saving]);

  const handleCancel = useCallback(() => {
    if (saving) return;
    if (dirty && !window.confirm('Discard unsaved map edits and return to the office?')) {
      return;
    }
    onCancel();
  }, [dirty, onCancel, saving]);

  const handleResize = useCallback(() => {
    const { width, height } = clampMapDimensions(Number(widthInput), Number(heightInput));
    setWidthInput(String(width));
    setHeightInput(String(height));
    const next = resizeOfficeLayout(draftRef.current, width, height);
    commitLayout(next);
    const prevIds = selectedIdsRef.current;
    if (prevIds.length > 0) {
      const pruned = prevIds.filter((id) => next.furniture.some((f) => f.id === id));
      if (pruned.length !== prevIds.length) setSelection(pruned);
    }
    fitView(next);
    soundEngine.playSfx('uiClick');
    flashStatus(`Resized map to ${width}×${height}`);
  }, [commitLayout, fitView, flashStatus, heightInput, setSelection, widthInput]);

  const handleClearObjects = useCallback(() => {
    if (draftRef.current.furniture.length === 0) return;
    if (
      !window.confirm(
        'Remove all placed objects? Floor and walls stay intact. (Undoable with Ctrl+Z)'
      )
    ) {
      return;
    }
    const next = { ...cloneLayout(draftRef.current), furniture: [] };
    commitLayout(next);
    setSelection([]);
    soundEngine.playSfx('uiClick');
    flashStatus('Cleared all objects');
  }, [commitLayout, flashStatus, setSelection]);

  const handleEmptyRoom = useCallback(() => {
    if (!window.confirm('Replace the current draft with an empty room shell? (Undoable with Ctrl+Z)')) {
      return;
    }
    const { width, height } = clampMapDimensions(Number(widthInput), Number(heightInput));
    setWidthInput(String(width));
    setHeightInput(String(height));
    const floorTile: TileType =
      activeTile.startsWith('floor_') ? activeTile : 'floor_check';
    const shell = createBlankOfficeShell(width, height, floorTile);
    commitLayout(shell);
    setSelection([]);
    fitView(shell);
    soundEngine.playSfx('uiClick');
    flashStatus(`Created empty ${width}×${height} room`);
  }, [activeTile, commitLayout, fitView, flashStatus, heightInput, setSelection, widthInput]);

  const handleResetDefault = useCallback(async () => {
    if (!canResetDefault || saving) return;
    const typed = window.prompt(
      'Type RESET to wipe the live office back to the default template:'
    );
    if (typed?.trim().toUpperCase() !== 'RESET') {
      return;
    }
    const def = createDefaultOfficeLayout();
    setSaving(true);
    try {
      await onResetDefault(def);
      draftRef.current = cloneLayout(def);
      setDraft(cloneLayout(def));
      setUndoStack([]);
      setRedoStack([]);
      setDirty(false);
      setSelection([]);
      setWidthInput(String(def.width));
      setHeightInput(String(def.height));
      fitView(def);
      flashStatus('Reset to default office layout');
    } catch (e) {
      flashStatus(e instanceof Error ? e.message : 'Reset failed');
    } finally {
      setSaving(false);
    }
  }, [canResetDefault, fitView, flashStatus, onResetDefault, saving, setSelection]);

  const handleZoomStep = useCallback((delta: number) => {
    setZoomIndex((prev) => {
      const next = Math.max(0, Math.min(ZOOM_STEPS.length - 1, prev + delta));
      cameraRef.current.zoomIndex = next;
      return next;
    });
  }, []);

  // Resize observer + initial fit
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const syncSize = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = el.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      cameraRef.current.baseScale = computeFitScale(
        cameraRef.current,
        draftRef.current.width * TILE_SIZE,
        draftRef.current.height * TILE_SIZE,
        rect.width,
        rect.height
      );
    };
    syncSize();
    fitView(draftRef.current);
    const ro = new ResizeObserver(syncSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fitView]);

  // 60fps Canvas render loop
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const loop = (now: number) => {
      const dt = Math.min(50, Math.max(1, now - lastTime));
      lastTime = now;

      const canvas = canvasRef.current;
      const el = containerRef.current;
      if (canvas && el) {
        const ctx = canvas.getContext('2d');
        const rect = el.getBoundingClientRect();
        const dpr = window.devicePixelRatio || 1;
        if (ctx && rect.width > 0 && rect.height > 0) {
          stepCamera(cameraRef.current, !preview25DRef.current, dt);

          const curMode = modeRef.current;
          const curSnap = getEffectiveSnapPx();
          const hover = hoverRef.current;
          const dragPayload = catalogDragRef.current;
          let editorPreview: EditorPreview | undefined;

          if (!preview25DRef.current) {
            const curDraft = draftRef.current;
            if (dragPayload?.kind === 'furniture') {
              const fp = getRotatedFootprint(dragPayload.furniture, dragPayload.dir);
              const rawX = snapTileCoord(hover.fx - fp.w / 2, curSnap);
              const rawY = snapTileCoord(hover.fy - fp.h / 2, curSnap);
              editorPreview = {
                active: true,
                showGrid: showGridRef.current,
                showSpawn: true,
                rectPreview: rectPreviewRef.current,
                selectedIds: selectedIdsRef.current,
                marqueeRect: marqueeRectRef.current,
                hoverTileX: Math.max(0, Math.min(curDraft.width - fp.w, rawX)),
                hoverTileY: Math.max(0, Math.min(curDraft.height - fp.h, rawY)),
                placeType: dragPayload.furniture,
                w: fp.w,
                h: fp.h,
                dir: dragPayload.dir,
                valid: true,
              };
            } else if (curMode === 'place_furniture') {
              const fType = activeFurnitureRef.current;
              const fDir = placeDirRef.current;
              const fp = getRotatedFootprint(fType, fDir);
              const rawX = curSnap === 32 ? Math.floor(hover.fx) : snapTileCoord(hover.fx, curSnap);
              const rawY = curSnap === 32 ? Math.floor(hover.fy) : snapTileCoord(hover.fy, curSnap);
              editorPreview = {
                active: true,
                showGrid: showGridRef.current,
                showSpawn: true,
                rectPreview: rectPreviewRef.current,
                selectedIds: selectedIdsRef.current,
                marqueeRect: marqueeRectRef.current,
                hoverTileX: Math.max(0, Math.min(curDraft.width - fp.w, rawX)),
                hoverTileY: Math.max(0, Math.min(curDraft.height - fp.h, rawY)),
                placeType: fType,
                w: fp.w,
                h: fp.h,
                dir: fDir,
                valid: true,
              };
            } else {
              const clampedTx = Math.max(0, Math.min(curDraft.width - 1, hover.tx));
              const clampedTy = Math.max(0, Math.min(curDraft.height - 1, hover.ty));
              editorPreview = {
                active: true,
                showGrid: showGridRef.current,
                showSpawn: true,
                rectPreview: rectPreviewRef.current,
                selectedIds: selectedIdsRef.current,
                marqueeRect: marqueeRectRef.current,
                dangerHoverId:
                  curMode === 'delete'
                    ? findTopFurnitureAt(curDraft, hover.fx, hover.fy)?.id ?? null
                    : null,
                hoverTileX: clampedTx,
                hoverTileY: clampedTy,
                w: 1,
                h: 1,
                valid:
                  curMode === 'delete'
                    ? false
                    : curMode === 'spawn'
                    ? !isTileSolid(curDraft, clampedTx, clampedTy)
                    : true,
              };
            }
          }

          renderOfficeScene({
            ctx,
            width: rect.width,
            height: rect.height,
            dpr,
            now,
            layout: draftRef.current,
            camera: cameraRef.current,
            lighting: lightingRef.current,
            players: [],
            localUserId: '',
            deskAssignments: deskAssignmentsRef.current,
            deskCustomizations: deskCustomizationsRef.current,
            floorLampStates: floorLampStatesRef.current,
            walkMarker: null,
            hoveredItem: null,
            nearestPrompt: null,
            jukeboxPlaying: false,
            particles: [],
            editorPreview,
          });

          const bar = floatingBarRef.current;
          if (bar) {
            const ids = selectedIdsRef.current;
            const isMarquee = dragStateRef.current?.kind === 'marquee';
            if (ids.length > 0 && !preview25DRef.current && !isMarquee) {
              const idSet = new Set(ids);
              let minX = Infinity;
              let maxX = -Infinity;
              let minY = Infinity;
              let found = false;
              for (const f of draftRef.current.furniture) {
                if (!idSet.has(f.id)) continue;
                found = true;
                minX = Math.min(minX, f.x);
                maxX = Math.max(maxX, f.x + f.w);
                minY = Math.min(minY, f.y);
              }
              if (found) {
                const p = projectWorld(
                  ((minX + maxX) / 2) * TILE_SIZE,
                  minY * TILE_SIZE,
                  0,
                  cameraRef.current,
                  rect.width,
                  rect.height
                );
                const cx = Math.max(88, Math.min(rect.width - 88, p.sx));
                const cy = Math.max(44, Math.min(rect.height - 12, p.sy));
                bar.style.display = 'flex';
                bar.style.transform = `translate3d(${Math.round(cx)}px, ${Math.round(cy - 8)}px, 0) translate(-50%, -100%)`;
              } else {
                bar.style.display = 'none';
              }
            } else {
              bar.style.display = 'none';
            }
          }
        }
      }

      rafId = window.requestAnimationFrame(loop);
    };

    rafId = window.requestAnimationFrame(loop);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTextInputTarget(e.target)) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (e.code === 'Space') {
        e.preventDefault();
        spaceHeldRef.current = true;
        return;
      }
      if (e.key === 'Alt') {
        altHeldRef.current = true;
        return;
      }

      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (mod && key === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (mod && key === 's') {
        e.preventDefault();
        void handleSave();
        return;
      }
      if (mod && key === 'd') {
        e.preventDefault();
        handleDuplicateSelected();
        return;
      }
      if (mod && key === 'a') {
        e.preventDefault();
        setMode('select');
        const allIds = draftRef.current.furniture.map((f) => f.id);
        setSelection(allIds);
        flashStatus(`Selected ${allIds.length} objects`);
        return;
      }

      if (key === 'r' || key === 'f') {
        e.preventDefault();
        handleRotateAction(hoverRef.current.fx, hoverRef.current.fy);
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedIdsRef.current.length > 0) {
          e.preventDefault();
          handleDeleteSelected();
        }
        return;
      }
      if (e.key === 'Escape') {
        rectPreviewRef.current = null;
        marqueeRectRef.current = null;
        dragStateRef.current = null;
        setCatalogDrag(null);
        setSelection([]);
        if (modeRef.current !== 'select') setMode('select');
        return;
      }

      if (selectedIdsRef.current.length > 0) {
        const baseStep = Math.max(1, snapPxRef.current);
        const step = e.shiftKey ? Math.max(8, baseStep * 2) : baseStep;
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          handleNudgeSelected(0, -step);
          return;
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          handleNudgeSelected(0, step);
          return;
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          handleNudgeSelected(-step, 0);
          return;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          handleNudgeSelected(step, 0);
          return;
        }
      }

      if (!mod && !e.altKey) {
        if (key === '1' || key === 'v') setMode('select');
        else if (key === '2' || key === 'b') {
          setMode('brush');
          setCatalogTab('tiles');
        } else if (key === '3' || key === 'g') {
          setMode('rect_fill');
          setCatalogTab('tiles');
        } else if (key === '4' || key === 'w') {
          setMode('wall_box');
          setCatalogTab('tiles');
          if (
            !activeTileRef.current.startsWith('wall_') &&
            !activeTileRef.current.startsWith('divider_') &&
            !activeTileRef.current.startsWith('glass_wall') &&
            activeTileRef.current !== 'window' &&
            activeTileRef.current !== 'window_side'
          ) {
            setActiveTile('wall_top');
          }
        } else if (key === '5' || key === 'x') {
          setMode('delete');
        } else if (key === 's') {
          const nextSnap = snapPxRef.current === 32 ? 1 : 32;
          snapPxRef.current = nextSnap;
          setSnapPx(nextSnap);
          soundEngine.playSfx('uiClick');
          flashStatus(nextSnap === 32 ? 'Snap: TILE (32px)' : 'Snap: FREE MOVE (1px)');
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spaceHeldRef.current = false;
      }
      if (e.key === 'Alt') {
        altHeldRef.current = false;
      }
    };

    const onBlur = () => {
      spaceHeldRef.current = false;
      altHeldRef.current = false;
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [
    flashStatus,
    handleDeleteSelected,
    handleDuplicateSelected,
    handleNudgeSelected,
    handleRedo,
    handleRotateAction,
    handleSave,
    handleUndo,
    setSelection,
  ]);

  const getWorldFromPointer = useCallback((clientX: number, clientY: number) => {
    const el = containerRef.current;
    if (!el) return { fx: 0, fy: 0, tx: 0, ty: 0 };
    const rect = el.getBoundingClientRect();
    const { wx, wy } = unprojectScreen(
      clientX - rect.left,
      clientY - rect.top,
      cameraRef.current,
      rect.width,
      rect.height,
      0
    );
    const fx = wx / TILE_SIZE;
    const fy = wy / TILE_SIZE;
    return { fx, fy, tx: Math.floor(fx), ty: Math.floor(fy) };
  }, []);

  const updateHover = useCallback(
    (clientX: number, clientY: number) => {
      const pt = getWorldFromPointer(clientX, clientY);
      hoverRef.current = pt;
      const cur = draftRef.current;
      const tx = Math.max(0, Math.min(cur.width - 1, pt.tx));
      const ty = Math.max(0, Math.min(cur.height - 1, pt.ty));
      const px = Math.round(pt.fx * TILE_SIZE);
      const py = Math.round(pt.fy * TILE_SIZE);
      setCursorReadout((prev) =>
        prev.tx === tx && prev.ty === ty && prev.px === px && prev.py === py
          ? prev
          : { tx, ty, px, py }
      );
      return pt;
    },
    [getWorldFromPointer]
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const target = e.currentTarget;
      target.setPointerCapture(e.pointerId);
      const pt = updateHover(e.clientX, e.clientY);

      if (e.button === 2 && !preview25DRef.current) {
        dragStateRef.current = {
          kind: 'right_pan_or_delete',
          startX: e.clientX,
          startY: e.clientY,
          lastX: e.clientX,
          lastY: e.clientY,
          panned: false,
        };
        return;
      }
      if (
        e.button === 1 ||
        (e.button === 2 && preview25DRef.current) ||
        spaceHeldRef.current ||
        preview25DRef.current
      ) {
        dragStateRef.current = { kind: 'pan', lastX: e.clientX, lastY: e.clientY };
        return;
      }
      if (e.button !== 0) return;

      const cur = draftRef.current;
      const curMode = modeRef.current;
      const curSnap = getEffectiveSnapPx(e.altKey);

      if (curMode === 'select') {
        const hit = findTopFurnitureAt(cur, pt.fx, pt.fy);
        if (hit) {
          let activeIds: string[];
          if (e.shiftKey) {
            if (selectedIdsRef.current.includes(hit.id)) {
              setSelection(selectedIdsRef.current.filter((id) => id !== hit.id));
              return;
            }
            activeIds = [...selectedIdsRef.current, hit.id];
            setSelection(activeIds);
          } else {
            const alreadySelected = selectedIdsRef.current.includes(hit.id);
            activeIds = alreadySelected ? selectedIdsRef.current : [hit.id];
            if (!alreadySelected) setSelection(activeIds);
          }
          const moveIdSet = new Set(activeIds);
          for (const f of cur.furniture) {
            if (moveIdSet.has(f.id) && f.type === 'desk_slot') {
              const pairedChair = findPairedChairForDesk(cur, f.id);
              if (pairedChair) moveIdSet.add(pairedChair.id);
            }
          }
          const origins = cur.furniture
            .filter((f) => moveIdSet.has(f.id))
            .map((f) => ({ id: f.id, x: f.x, y: f.y, w: f.w, h: f.h }));
          dragStateRef.current = {
            kind: 'move_furniture',
            ids: activeIds,
            clickedId: hit.id,
            wasMulti: activeIds.length > 1,
            startFx: pt.fx,
            startFy: pt.fy,
            origins,
            before: cloneLayout(cur),
            moved: false,
          };
        } else {
          const additive = e.shiftKey;
          const baseIds = additive ? [...selectedIdsRef.current] : [];
          if (!additive) setSelection([]);
          marqueeRectRef.current = { x0: pt.fx, y0: pt.fy, x1: pt.fx, y1: pt.fy };
          dragStateRef.current = {
            kind: 'marquee',
            startFx: pt.fx,
            startFy: pt.fy,
            additive,
            baseIds,
          };
        }
        return;
      }

      if (curMode === 'brush') {
        const before = cloneLayout(cur);
        const painted = applyTileList(cur, [{ x: pt.tx, y: pt.ty }], activeTileRef.current);
        if (painted !== cur) {
          draftRef.current = painted;
          setDraft(painted);
        }
        dragStateRef.current = { kind: 'brush', before, changed: painted !== cur };
        return;
      }

      if (curMode === 'rect_fill' || curMode === 'wall_box') {
        const sx = Math.max(0, Math.min(cur.width - 1, pt.tx));
        const sy = Math.max(0, Math.min(cur.height - 1, pt.ty));
        const rectKind = curMode === 'rect_fill' ? 'fill' : 'box';
        rectPreviewRef.current = { x0: sx, y0: sy, x1: sx, y1: sy, kind: rectKind };
        dragStateRef.current = { kind: 'rect', x0: sx, y0: sy, rectKind };
        return;
      }

      if (curMode === 'place_furniture') {
        const sx = curSnap === 32 ? pt.tx : snapTileCoord(pt.fx, curSnap);
        const sy = curSnap === 32 ? pt.ty : snapTileCoord(pt.fy, curSnap);
        const { layout: next, item } = createPlacedFurniture(
          cur,
          activeFurnitureRef.current,
          sx,
          sy,
          placeDirRef.current
        );
        commitLayout(next);
        setSelection([item.id]);
        soundEngine.playSfx('uiClick');
        return;
      }

      if (curMode === 'rotate') {
        const hit = findTopFurnitureAt(cur, pt.fx, pt.fy);
        if (hit) {
          setSelection([hit.id]);
          handleRotateAction(pt.fx, pt.fy);
        } else {
          handleRotateAction(pt.fx, pt.fy);
        }
        return;
      }

      if (curMode === 'delete') {
        const before = cloneLayout(cur);
        const res = eraseTopAt(cur, pt.fx, pt.fy, pt.tx, pt.ty);
        if (res) {
          draftRef.current = res.next;
          setDraft(res.next);
          if (res.removedIds && res.removedIds.length > 0) {
            const rmSet = new Set(res.removedIds);
            if (selectedIdsRef.current.some((id) => rmSet.has(id))) {
              setSelection(selectedIdsRef.current.filter((id) => !rmSet.has(id)));
            }
          }
        }
        dragStateRef.current = {
          kind: 'erase',
          before,
          erasedCount: res ? 1 : 0,
          lastLabel: res?.removedLabel ?? '',
        };
        return;
      }

      if (curMode === 'spawn') {
        const targetX = Math.max(1, Math.min(cur.width - 2, pt.tx));
        const targetY = Math.max(2, Math.min(cur.height - 2, pt.ty));
        let resolved: { x: number; y: number } | null = null;
        if (!isTileSolid(cur, targetX, targetY)) {
          resolved = { x: targetX, y: targetY };
        } else {
          const maxR = Math.max(cur.width, cur.height);
          for (let r = 1; r <= maxR && !resolved; r++) {
            let bestDist = Infinity;
            for (let dy = -r; dy <= r; dy++) {
              for (let dx = -r; dx <= r; dx++) {
                if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
                const cx = targetX + dx;
                const cy = targetY + dy;
                if (cx < 1 || cx > cur.width - 2 || cy < 2 || cy > cur.height - 2) continue;
                if (isTileSolid(cur, cx, cy)) continue;
                const d = dx * dx + dy * dy;
                if (d < bestDist) {
                  bestDist = d;
                  resolved = { x: cx, y: cy };
                }
              }
            }
          }
        }
        if (!resolved) {
          flashStatus('No walkable floor tile available for spawn');
          return;
        }
        const next = cloneLayout(cur);
        next.spawn = resolved;
        commitLayout(next);
        soundEngine.playSfx('uiClick');
        flashStatus(
          resolved.x === targetX && resolved.y === targetY
            ? `Moved spawn to (${resolved.x}, ${resolved.y})`
            : `Clamped spawn to walkable tile (${resolved.x}, ${resolved.y})`
        );
        return;
      }

      if (curMode === 'zone') {
        const label = zoneNameRef.current.trim() || 'ZONE';
        const sx = Math.max(1, Math.min(cur.width - 2, pt.tx));
        const sy = Math.max(2, Math.min(cur.height - 2, pt.ty));
        const next = cloneLayout(cur);
        next.zones.push({
          id: `zone-${Date.now().toString(36)}`,
          label: label.toUpperCase(),
          x: sx,
          y: sy,
          color: zoneColorRef.current,
        });
        commitLayout(next);
        soundEngine.playSfx('uiClick');
        flashStatus(`Added zone "${label.toUpperCase()}"`);
      }
    },
    [commitLayout, eraseTopAt, flashStatus, getEffectiveSnapPx, handleRotateAction, setSelection, updateHover]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = dragStateRef.current;
      const pt = updateHover(e.clientX, e.clientY);
      if (!drag) return;

      if (drag.kind === 'right_pan_or_delete') {
        if (!drag.panned && Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) >= 5) {
          drag.panned = true;
        }
        const dx = e.clientX - drag.lastX;
        const dy = e.clientY - drag.lastY;
        drag.lastX = e.clientX;
        drag.lastY = e.clientY;
        if (drag.panned) {
          const { dwx, dwy } = screenDeltaToWorld(dx, dy, cameraRef.current);
          cameraRef.current.x -= dwx;
          cameraRef.current.y -= dwy;
        }
        return;
      }

      if (drag.kind === 'erase') {
        const res = eraseTopAt(draftRef.current, pt.fx, pt.fy, pt.tx, pt.ty);
        if (res) {
          draftRef.current = res.next;
          setDraft(res.next);
          if (res.removedIds && res.removedIds.length > 0) {
            const rmSet = new Set(res.removedIds);
            if (selectedIdsRef.current.some((id) => rmSet.has(id))) {
              setSelection(selectedIdsRef.current.filter((id) => !rmSet.has(id)));
            }
          }
          drag.erasedCount += 1;
          drag.lastLabel = res.removedLabel;
        }
        return;
      }

      if (drag.kind === 'pan') {
        const dx = e.clientX - drag.lastX;
        const dy = e.clientY - drag.lastY;
        drag.lastX = e.clientX;
        drag.lastY = e.clientY;
        const { dwx, dwy } = screenDeltaToWorld(dx, dy, cameraRef.current);
        cameraRef.current.x -= dwx;
        cameraRef.current.y -= dwy;
        return;
      }

      if (drag.kind === 'marquee') {
        marqueeRectRef.current = { x0: drag.startFx, y0: drag.startFy, x1: pt.fx, y1: pt.fy };
        const hits = findFurnitureInBox(
          draftRef.current,
          drag.startFx,
          drag.startFy,
          pt.fx,
          pt.fy
        ).map((f) => f.id);
        const nextIds = drag.additive ? Array.from(new Set([...drag.baseIds, ...hits])) : hits;
        setSelection(nextIds);
        return;
      }

      if (drag.kind === 'move_furniture') {
        const cur = draftRef.current;
        const effSnap = getEffectiveSnapPx(e.altKey);
        const anchor = drag.origins.find((o) => o.id === drag.clickedId) ?? drag.origins[0];
        const rawDx =
          effSnap > 1 && anchor
            ? snapTileCoord(anchor.x + (pt.fx - drag.startFx), effSnap) - anchor.x
            : snapTileCoord(pt.fx - drag.startFx, 1);
        const rawDy =
          effSnap > 1 && anchor
            ? snapTileCoord(anchor.y + (pt.fy - drag.startFy), effSnap) - anchor.y
            : snapTileCoord(pt.fy - drag.startFy, 1);
        let minX = Infinity;
        let minY = Infinity;
        let maxR = -Infinity;
        let maxB = -Infinity;
        for (const o of drag.origins) {
          minX = Math.min(minX, o.x);
          minY = Math.min(minY, o.y);
          maxR = Math.max(maxR, o.x + o.w);
          maxB = Math.max(maxB, o.y + o.h);
        }
        const dx = Math.max(-minX, Math.min(cur.width - maxR, rawDx));
        const dy = Math.max(-minY, Math.min(cur.height - maxB, rawDy));
        const originById = new Map(drag.origins.map((o) => [o.id, o]));
        let changed = false;
        for (const f of cur.furniture) {
          const o = originById.get(f.id);
          if (!o) continue;
          if (Math.abs(o.x + dx - f.x) > 1e-6 || Math.abs(o.y + dy - f.y) > 1e-6) {
            changed = true;
            break;
          }
        }
        if (!changed) return;
        const next = cloneLayout(cur);
        for (const f of next.furniture) {
          const o = originById.get(f.id);
          if (!o) continue;
          f.x = o.x + dx;
          f.y = o.y + dy;
        }
        draftRef.current = next;
        setDraft(next);
        drag.moved = true;
        return;
      }

      if (drag.kind === 'brush') {
        const cur = draftRef.current;
        const painted = applyTileList(cur, [{ x: pt.tx, y: pt.ty }], activeTileRef.current);
        if (painted !== cur) {
          draftRef.current = painted;
          setDraft(painted);
          drag.changed = true;
        }
        return;
      }

      if (drag.kind === 'rect') {
        const cur = draftRef.current;
        const x1 = Math.max(0, Math.min(cur.width - 1, pt.tx));
        const y1 = Math.max(0, Math.min(cur.height - 1, pt.ty));
        rectPreviewRef.current = { x0: drag.x0, y0: drag.y0, x1, y1, kind: drag.rectKind };
      }
    },
    [eraseTopAt, getEffectiveSnapPx, setSelection, updateHover]
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      const drag = dragStateRef.current;
      dragStateRef.current = null;
      if (!drag) return;

      if (drag.kind === 'right_pan_or_delete' && !drag.panned) {
        const pt = getWorldFromPointer(e.clientX, e.clientY);
        const res = eraseTopAt(draftRef.current, pt.fx, pt.fy, pt.tx, pt.ty);
        if (res) {
          commitLayout(res.next);
          if (res.removedIds && res.removedIds.length > 0) {
            const rmSet = new Set(res.removedIds);
            if (selectedIdsRef.current.some((id) => rmSet.has(id))) {
              setSelection(selectedIdsRef.current.filter((id) => !rmSet.has(id)));
            }
          }
          soundEngine.playSfx('uiClick');
          flashStatus(`Deleted ${res.removedLabel}`);
        }
      } else if (drag.kind === 'erase' && drag.erasedCount > 0) {
        pushUndoSnapshot(drag.before);
        soundEngine.playSfx('uiClick');
        flashStatus(
          drag.erasedCount === 1
            ? `Deleted ${drag.lastLabel}`
            : `Deleted ${drag.erasedCount} objects`
        );
      } else if (drag.kind === 'marquee') {
        marqueeRectRef.current = null;
      } else if (drag.kind === 'move_furniture') {
        if (drag.moved) {
          pushUndoSnapshot(drag.before);
        } else if (drag.wasMulti) {
          setSelection([drag.clickedId]);
        }
      } else if (drag.kind === 'brush' && drag.changed) {
        pushUndoSnapshot(drag.before);
      } else if (drag.kind === 'rect') {
        const rp = rectPreviewRef.current;
        rectPreviewRef.current = null;
        if (rp) {
          const cur = draftRef.current;
          const next =
            rp.kind === 'fill'
              ? applyTileRectFill(cur, rp.x0, rp.y0, rp.x1, rp.y1, activeTileRef.current)
              : applyWallBox(cur, rp.x0, rp.y0, rp.x1, rp.y1, activeTileRef.current);
          if (next !== cur) {
            commitLayout(next);
            soundEngine.playSfx('uiClick');
          }
        }
      }
    },
    [commitLayout, pushUndoSnapshot]
  );

  const handleWheel = useCallback((e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const dir = e.deltaY < 0 ? 1 : -1;
    setZoomIndex((prev) => {
      const next = Math.max(0, Math.min(ZOOM_STEPS.length - 1, prev + dir));
      cameraRef.current.zoomIndex = next;
      return next;
    });
  }, []);

  const handleDragOver = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      if (preview25DRef.current) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      updateHover(e.clientX, e.clientY);
    },
    [updateHover]
  );

  const handleDrop = useCallback(
    (e: React.DragEvent<HTMLDivElement>) => {
      if (preview25DRef.current) return;
      e.preventDefault();
      let payload = catalogDragRef.current;
      if (!payload) {
        try {
          const raw = e.dataTransfer.getData('application/x-vo-catalog');
          if (raw) payload = JSON.parse(raw) as CatalogDragPayload;
        } catch {
          // ignore malformed drag payload
        }
      }
      setCatalogDrag(null);
      if (!payload) return;

      const pt = updateHover(e.clientX, e.clientY);
      const cur = draftRef.current;

      if (payload.kind === 'furniture') {
        const fp = getRotatedFootprint(payload.furniture, payload.dir);
        const effSnap = getEffectiveSnapPx(e.altKey);
        const sx = snapTileCoord(pt.fx - fp.w / 2, effSnap);
        const sy = snapTileCoord(pt.fy - fp.h / 2, effSnap);
        const { layout: next, item } = createPlacedFurniture(
          cur,
          payload.furniture,
          sx,
          sy,
          payload.dir
        );
        commitLayout(next);
        setSelection([item.id]);
        setMode('select');
        soundEngine.playSfx('uiClick');
        flashStatus(`Placed ${FURNITURE_SPECS[payload.furniture].label}`);
      } else {
        const next = applyTileList(cur, [{ x: pt.tx, y: pt.ty }], payload.tile);
        if (next !== cur) {
          commitLayout(next);
          soundEngine.playSfx('uiClick');
        }
      }
    },
    [commitLayout, flashStatus, updateHover]
  );

  const selectedItems = useMemo(() => {
    if (selectedIds.length === 0) return [];
    const idSet = new Set(selectedIds);
    return draft.furniture.filter((f) => idSet.has(f.id));
  }, [draft.furniture, selectedIds]);
  const selectedItem = selectedItems.length === 1 ? selectedItems[0] : null;

  const isTileTool = mode === 'brush' || mode === 'rect_fill' || mode === 'wall_box';
  const zoomLabel = `${Math.round(ZOOM_STEPS[zoomIndex] * 100)}%`;

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-[#0b101b] text-slate-100 select-none">
      {/* Top Studio Toolbar */}
      <header className="min-h-12 shrink-0 bg-[#101829] border-b border-[#243247] px-2.5 py-1 flex items-center gap-2 min-w-0">
        {/* Left Brand (pinned) */}
        <div className="flex items-center gap-1.5 pr-2 border-r border-[#243247] shrink-0 whitespace-nowrap">
          <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
          <span className="font-pixel text-[11px] font-bold text-amber-300 tracking-wide">
            MAP EDITOR<span className="hidden 2xl:inline"> STUDIO</span>
          </span>
          {floorLabel && (
            <span className="text-[9px] font-pixel px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-400/45 text-sky-200 uppercase">
              {floorLabel}
            </span>
          )}
          {dirty && (
            <span className="text-[8px] font-pixel px-1 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-200">
              UNSAVED
            </span>
          )}
        </div>

        {/* Scrollable Middle Controls (fits comfortably without scroll at 1280px) */}
        <div className="flex-1 min-w-0 flex items-center gap-1 overflow-x-auto whitespace-nowrap">
          {/* Map Size Controls */}
          <div className="flex items-center gap-1 bg-[#0b101b] border border-[#243247] rounded px-1 py-0.5 shrink-0">
            <input
              type="number"
              min={MIN_MAP_WIDTH}
              max={MAX_MAP_WIDTH}
              value={widthInput}
              onChange={(e) => setWidthInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleResize();
              }}
              className="w-9 bg-[#131c2c] border border-slate-700 rounded px-0.5 py-0.5 text-[10px] font-mono text-center text-white focus:outline-none focus:border-amber-400"
              title={`Width (${MIN_MAP_WIDTH}-${MAX_MAP_WIDTH})`}
            />
            <span className="text-[10px] text-slate-400">×</span>
            <input
              type="number"
              min={MIN_MAP_HEIGHT}
              max={MAX_MAP_HEIGHT}
              value={heightInput}
              onChange={(e) => setHeightInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleResize();
              }}
              className="w-9 bg-[#131c2c] border border-slate-700 rounded px-0.5 py-0.5 text-[10px] font-mono text-center text-white focus:outline-none focus:border-amber-400"
              title={`Height (${MIN_MAP_HEIGHT}-${MAX_MAP_HEIGHT})`}
            />
            <button
              type="button"
              onClick={handleResize}
              className="px-1.5 py-0.5 rounded bg-sky-600/80 hover:bg-sky-500 text-[9px] font-pixel text-white cursor-pointer"
            >
              RESIZE
            </button>
          </div>

          <button
            type="button"
            onClick={handleEmptyRoom}
            className="px-1.5 py-1 rounded bg-[#131c2c] hover:bg-[#1e293b] border border-[#243247] text-[10px] font-pixel text-slate-200 cursor-pointer shrink-0"
            title="Start from a blank room shell"
          >
            EMPTY
          </button>
          <button
            type="button"
            onClick={handleBuildSideBySide}
            className="px-1.5 py-1 rounded bg-emerald-900/50 hover:bg-emerald-800/70 border border-emerald-500/50 text-[10px] font-pixel text-emerald-200 cursor-pointer shrink-0"
            title={
              isSideBySide
                ? 'Keep Old Office on left and start a fresh New Map wing on right'
                : 'Keep Old Office on left (spawn there) and place your New Map beside it on right'
            }
          >
            {isSideBySide ? 'SIDE WING' : 'OLD+NEW'}
          </button>
          <button
            type="button"
            onClick={handleClearObjects}
            disabled={draft.furniture.length === 0}
            className="px-1.5 py-1 rounded bg-[#131c2c] hover:bg-red-950/60 border border-[#243247] hover:border-red-500/50 text-[10px] font-pixel text-slate-200 hover:text-red-200 cursor-pointer disabled:opacity-35 shrink-0"
            title="Remove all placed objects (keep floor & walls)"
          >
            CLEAR
          </button>
          {canResetDefault && (
            <button
              type="button"
              onClick={handleResetDefault}
              disabled={saving}
              className="px-1.5 py-1 rounded bg-[#131c2c] hover:bg-red-950/60 border border-[#243247] hover:border-red-500/50 text-[10px] font-pixel text-slate-300 hover:text-red-200 cursor-pointer disabled:opacity-40 shrink-0"
              title="Owner only: Reset live office to default template"
            >
              RESET
            </button>
          )}

          <div className="h-4 w-px bg-[#243247] mx-0.5 shrink-0" />

          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            className="px-1.5 py-1 rounded bg-[#131c2c] hover:bg-[#1e293b] border border-[#243247] text-[10px] font-pixel text-slate-200 cursor-pointer disabled:opacity-35 shrink-0"
            title="Undo (Ctrl+Z)"
          >
            ↶<span className="hidden 2xl:inline"> UNDO</span>
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            className="px-1.5 py-1 rounded bg-[#131c2c] hover:bg-[#1e293b] border border-[#243247] text-[10px] font-pixel text-slate-200 cursor-pointer disabled:opacity-35 shrink-0"
            title="Redo (Ctrl+Y)"
          >
            ↷<span className="hidden 2xl:inline"> REDO</span>
          </button>

          <div className="flex items-center gap-0.5 bg-[#0b101b] border border-[#243247] rounded p-0.5 shrink-0">
            <span className="px-1 text-[8px] font-pixel text-slate-500 hidden xl:inline">SNAP</span>
            {SNAP_OPTIONS.map((opt) => (
              <button
                key={opt.px}
                type="button"
                onClick={() => {
                  snapPxRef.current = opt.px;
                  setSnapPx(opt.px);
                }}
                className={`px-1.5 py-0.5 rounded text-[9px] font-pixel cursor-pointer ${
                  snapPx === opt.px
                    ? opt.px === 32
                      ? 'bg-amber-400 text-slate-950 font-bold'
                      : 'bg-sky-500 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
                title={opt.title}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowGrid((g) => !g)}
            className={`px-1.5 py-1 rounded border text-[10px] font-pixel cursor-pointer shrink-0 ${
              showGrid
                ? 'bg-slate-700 border-slate-500 text-white'
                : 'bg-[#131c2c] border-[#243247] text-slate-400'
            }`}
          >
            GRID
          </button>

          <button
            type="button"
            onClick={() => setPreview25D((v) => !v)}
            className={`px-1.5 py-1 rounded border text-[10px] font-pixel flex items-center gap-1 cursor-pointer shrink-0 ${
              preview25D
                ? 'bg-indigo-500 border-indigo-300 text-white font-bold'
                : 'bg-[#131c2c] border-[#243247] text-slate-200 hover:bg-[#1e293b]'
            }`}
            title="Toggle 2D Editing / 2.5D Diorama Preview"
          >
            <IconCube className="w-3 h-3" />
            {preview25D ? '2.5D' : '2D'}
          </button>

          {preview25D && (
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                onClick={() => rotateCamera(cameraRef.current, -1)}
                className="p-1 rounded bg-[#131c2c] hover:bg-[#1e293b] border border-[#243247] text-slate-200 cursor-pointer"
                title="Rotate 2.5D view left"
              >
                <IconTurnLeft className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => rotateCamera(cameraRef.current, 1)}
                className="p-1 rounded bg-[#131c2c] hover:bg-[#1e293b] border border-[#243247] text-slate-200 cursor-pointer"
                title="Rotate 2.5D view right"
              >
                <IconTurnRight className="w-3 h-3" />
              </button>
            </div>
          )}

          <div className="flex items-center gap-0.5 bg-[#0b101b] border border-[#243247] rounded p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => handleZoomStep(-1)}
              className="px-1.5 py-0.5 rounded hover:bg-[#1e293b] text-xs font-mono text-slate-200 cursor-pointer"
              title="Zoom out"
            >
              -
            </button>
            <span className="text-[10px] font-mono text-slate-300 w-8 text-center">
              {zoomLabel}
            </span>
            <button
              type="button"
              onClick={() => handleZoomStep(1)}
              className="px-1.5 py-0.5 rounded hover:bg-[#1e293b] text-xs font-mono text-slate-200 cursor-pointer"
              title="Zoom in"
            >
              +
            </button>
          </div>
        </div>

        {/* Right Pinned Actions: Fit, Cancel, Save & Publish */}
        <div className="flex items-center gap-1.5 shrink-0 pl-2 border-l border-[#243247] whitespace-nowrap">
          <button
            type="button"
            onClick={() => fitView()}
            className="px-2 py-1 rounded bg-[#131c2c] hover:bg-[#1e293b] border border-[#243247] text-[10px] font-pixel text-amber-300 flex items-center gap-1 cursor-pointer"
            title="Fit whole map"
          >
            <IconFit className="w-3 h-3" />
            <span>FIT</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleCancel}
            className="px-2.5 py-1 rounded bg-[#131c2c] hover:bg-[#1e293b] border border-slate-600 text-[10px] font-pixel text-slate-200 cursor-pointer disabled:opacity-40"
          >
            CANCEL
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            title="Save and publish this office layout for all teammates (Ctrl+S)"
            className="px-2.5 py-1 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-pixel font-bold text-[10px] shadow cursor-pointer disabled:opacity-50"
          >
            {saving ? 'PUBLISHING...' : 'SAVE & PUBLISH'}
          </button>
        </div>
      </header>

      {/* Main Studio Body */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Tool & Catalog Sidebar */}
        <aside className="w-80 shrink-0 bg-[#101829] border-r border-[#243247] flex flex-col min-h-0">
          {/* Tool Buttons */}
          <div className="p-3 border-b border-[#243247]">
            <div className="text-[10px] font-pixel text-slate-400 mb-1.5">TOOLS</div>
            <div className="grid grid-cols-4 gap-1.5">
              {MODE_BUTTONS.map((btn) => {
                const active = mode === btn.id;
                return (
                  <button
                    key={btn.id}
                    type="button"
                    onClick={() => {
                      setMode(btn.id);
                      if (btn.id === 'brush' || btn.id === 'rect_fill' || btn.id === 'wall_box') {
                        setCatalogTab('tiles');
                        if (
                          btn.id === 'wall_box' &&
                          !activeTile.startsWith('wall_') &&
                          !activeTile.startsWith('divider_') &&
                          !activeTile.startsWith('glass_wall') &&
                          activeTile !== 'window' &&
                          activeTile !== 'window_side'
                        ) {
                          setActiveTile('wall_top');
                        }
                      }
                    }}
                    className={`py-1.5 px-1 rounded border flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                      active
                        ? btn.id === 'delete'
                          ? 'bg-red-500 border-red-300 text-white font-bold'
                          : btn.id === 'spawn'
                          ? 'bg-emerald-500 border-emerald-300 text-slate-950 font-bold'
                          : 'bg-[#f5c84c] border-amber-200 text-[#1a1405] font-bold'
                        : 'bg-[#0b101b] border-[#243247] text-slate-200 hover:bg-[#162033]'
                    }`}
                  >
                    <span className="font-pixel text-[9px] leading-tight">{btn.label}</span>
                    {btn.keyHint && (
                      <span
                        className={`text-[8px] font-mono ${
                          active ? 'opacity-80' : 'text-slate-500'
                        }`}
                      >
                        {btn.keyHint}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Context Inspector */}
          <div className="p-3 border-b border-[#243247] bg-[#0d1422] space-y-2">
            {mode === 'select' && selectedItems.length > 1 ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-pixel text-sky-300">
                    {selectedItems.length} OBJECTS SELECTED
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelection([])}
                    className="text-[9px] font-pixel text-slate-400 hover:text-white cursor-pointer"
                  >
                    CLEAR SELECTION
                  </button>
                </div>
                <div className="text-[10px] text-slate-400">
                  Drag any selected item to move all • Del to delete
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleRotateAction()}
                    className="py-1 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/50 text-[10px] font-pixel text-amber-200 cursor-pointer"
                  >
                    ROTATE [R]
                  </button>
                  <button
                    type="button"
                    onClick={handleDuplicateSelected}
                    className="py-1 rounded bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/50 text-[10px] font-pixel text-sky-200 cursor-pointer"
                  >
                    CLONE
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteSelected}
                    className="py-1 rounded bg-red-500/20 hover:bg-red-500/35 border border-red-400/50 text-[10px] font-pixel text-red-200 cursor-pointer"
                  >
                    DELETE
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleAlignSelectedToTile}
                  className="w-full py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[9px] font-pixel text-amber-200 cursor-pointer"
                >
                  ALIGN TO TILE GRID
                </button>
              </div>
            ) : mode === 'select' && selectedItem ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <div className="w-12 h-9 rounded bg-[#131c2c] border border-sky-400/50 flex items-center justify-center shrink-0">
                    <img
                      src={getFurnitureThumbUrl(
                        selectedItem.type,
                        selectedItem.dir ?? (selectedItem.type === 'chair' ? 'up' : 'down')
                      )}
                      alt=""
                      className="max-w-full max-h-full"
                      style={{ imageRendering: 'pixelated' }}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-pixel text-sky-300 truncate">
                      {FURNITURE_SPECS[selectedItem.type].label}
                    </div>
                    <div className="text-[10px] font-mono text-slate-400">
                      ({selectedItem.x.toFixed(2)}, {selectedItem.y.toFixed(2)}) • {selectedItem.w}×
                      {selectedItem.h} • {(selectedItem.dir ?? 'down').toUpperCase()}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleRotateAction()}
                    className="py-1 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/50 text-[10px] font-pixel text-amber-200 cursor-pointer"
                  >
                    ROTATE [R]
                  </button>
                  <button
                    type="button"
                    onClick={handleDuplicateSelected}
                    className="py-1 rounded bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/50 text-[10px] font-pixel text-sky-200 cursor-pointer"
                  >
                    CLONE
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteSelected}
                    className="py-1 rounded bg-red-500/20 hover:bg-red-500/35 border border-red-400/50 text-[10px] font-pixel text-red-200 cursor-pointer"
                  >
                    DELETE
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleAlignSelectedToTile}
                  className="w-full py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-600 text-[9px] font-pixel text-amber-200 cursor-pointer"
                >
                  ALIGN TO TILE GRID
                </button>
              </div>
            ) : mode === 'place_furniture' ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <div className="w-12 h-9 rounded bg-[#131c2c] border border-amber-400/50 flex items-center justify-center shrink-0">
                    <img
                      src={placePreviewThumb}
                      alt=""
                      className="max-w-full max-h-full"
                      style={{ imageRendering: 'pixelated' }}
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-pixel text-amber-300 truncate">
                      {FURNITURE_SPECS[activeFurniture].label}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      Click map to place • R to rotate
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {DIR_BUTTONS.map((d) => (
                    <button
                      key={d.dir}
                      type="button"
                      onClick={() => setPlaceDir(d.dir)}
                      className={`py-1 rounded text-[10px] font-pixel border cursor-pointer ${
                        placeDir === d.dir
                          ? 'bg-amber-400 border-amber-200 text-slate-950 font-bold'
                          : 'bg-[#131c2c] border-[#243247] text-slate-300 hover:bg-[#1e293b]'
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : isTileTool ? (
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded bg-[#131c2c] border border-amber-400/50 flex items-center justify-center shrink-0 overflow-hidden">
                  <img
                    src={tileThumbs[activeTile]}
                    alt=""
                    className="w-8 h-8"
                    style={{ imageRendering: 'pixelated' }}
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-[11px] font-pixel text-amber-300 truncate">
                      {TILE_CHOICES.find((t) => t.id === activeTile)?.label ?? activeTile}
                    </div>
                    {rotateTileOrientation(activeTile) && (
                      <button
                        type="button"
                        onClick={() => handleRotateAction()}
                        className="px-1.5 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/50 text-[9px] font-pixel text-amber-200 cursor-pointer shrink-0"
                      >
                        ROTATE [R]
                      </button>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {mode === 'brush'
                      ? 'Click & drag to paint floor or walls.'
                      : mode === 'rect_fill'
                      ? 'Drag a rectangle to fill tiles.'
                      : 'Drag a rectangle to draw room walls.'}
                  </div>
                </div>
              </div>
            ) : mode === 'zone' ? (
              <div className="space-y-2">
                <div className="text-[10px] font-pixel text-slate-300">
                  NEW ZONE LABEL (click map to drop)
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={20}
                    value={zoneName}
                    onChange={(e) => setZoneName(e.target.value)}
                    placeholder="Zone label..."
                    className="flex-1 bg-[#070b13] border border-[#243247] rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                  <RgbColorWheel
                    value={zoneColor}
                    onChange={setZoneColor}
                    size="sm"
                    label="Zone color"
                  />
                </div>
              </div>
            ) : (
              <div className="text-[10px] text-slate-400 leading-relaxed">
                {mode === 'spawn'
                  ? 'Click any walkable floor tile to move the green SPAWN point.'
                  : mode === 'rotate'
                  ? 'Click any furniture, wall, window, or divider on the map to rotate it 90°.'
                  : mode === 'delete'
                  ? 'Click or drag across objects to erase them. Tip: Right-click any object in any tool to instant-delete!'
                  : 'Drag a box on empty floor to multi-select for move/delete • Shift+click to add • Ctrl+A select all • Right-drag or Space+drag to pan.'}
              </div>
            )}
          </div>

          {/* Catalog Tabs */}
          <div className="flex border-b border-[#243247] bg-[#0d1422] shrink-0">
            <button
              type="button"
              onClick={() => setCatalogTab('furniture')}
              className={`flex-1 py-2 text-[10px] font-pixel cursor-pointer border-b-2 ${
                catalogTab === 'furniture'
                  ? 'border-amber-400 text-amber-300 bg-[#131c2c]'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              FURNITURE ({FURNITURE_CHOICES.length})
            </button>
            <button
              type="button"
              onClick={() => setCatalogTab('tiles')}
              className={`flex-1 py-2 text-[10px] font-pixel cursor-pointer border-b-2 ${
                catalogTab === 'tiles'
                  ? 'border-amber-400 text-amber-300 bg-[#131c2c]'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              TILES ({TILE_CHOICES.length})
            </button>
          </div>

          {/* Catalog Grid */}
          <div className="flex-1 overflow-y-auto p-2.5">
            {catalogTab === 'furniture' ? (
              <div className="grid grid-cols-3 gap-1.5">
                {FURNITURE_CHOICES.map((ft) => {
                  const selected = mode === 'place_furniture' && activeFurniture === ft;
                  const defaultDir: Direction = ft === 'chair' ? 'up' : 'down';
                  return (
                    <button
                      key={ft}
                      type="button"
                      draggable
                      onDragStart={(e) => {
                        const payload: CatalogDragPayload = {
                          kind: 'furniture',
                          furniture: ft,
                          dir: selected ? placeDir : defaultDir,
                        };
                        setCatalogDrag(payload);
                        setPreview25D(false);
                        e.dataTransfer.setData('application/x-vo-catalog', JSON.stringify(payload));
                        e.dataTransfer.effectAllowed = 'copy';
                      }}
                      onDragEnd={() => setCatalogDrag(null)}
                      onClick={() => {
                        setActiveFurniture(ft);
                        setPlaceDir(defaultDir);
                        setMode('place_furniture');
                        setPreview25D(false);
                      }}
                      className={`px-1 py-1.5 rounded border flex flex-col items-center gap-1 cursor-grab active:cursor-grabbing ${
                        selected
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                          : 'bg-[#0b101b] border-[#243247] hover:border-slate-500 text-slate-300'
                      }`}
                      title={`${FURNITURE_SPECS[ft].label} — click to place or drag onto map`}
                    >
                      <div className="w-full h-10 flex items-center justify-center">
                        <img
                          src={furnitureThumbs[ft]}
                          alt={FURNITURE_SPECS[ft].label}
                          draggable={false}
                          className="max-w-full max-h-full pointer-events-none"
                          style={{ imageRendering: 'pixelated' }}
                        />
                      </div>
                      <span className="text-[10px] leading-tight text-center break-words w-full min-h-[2.3em] flex items-center justify-center">
                        {FURNITURE_SPECS[ft].label}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-1.5">
                {TILE_CHOICES.map((t) => {
                  const selected = isTileTool && activeTile === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      draggable
                      onDragStart={(e) => {
                        const payload: CatalogDragPayload = { kind: 'tile', tile: t.id };
                        setCatalogDrag(payload);
                        setPreview25D(false);
                        e.dataTransfer.setData('application/x-vo-catalog', JSON.stringify(payload));
                        e.dataTransfer.effectAllowed = 'copy';
                      }}
                      onDragEnd={() => setCatalogDrag(null)}
                      onClick={() => {
                        setActiveTile(t.id);
                        if (!isTileTool) setMode('brush');
                        setPreview25D(false);
                      }}
                      className={`px-1 py-1.5 rounded border flex flex-col items-center gap-1 cursor-grab active:cursor-grabbing ${
                        selected
                          ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                          : 'bg-[#0b101b] border-[#243247] hover:border-slate-500 text-slate-300'
                      }`}
                      title={`${t.label} — click to paint or drag onto map`}
                    >
                      <div className="w-10 h-10 rounded overflow-hidden border border-slate-700/70">
                        <img
                          src={tileThumbs[t.id]}
                          alt={t.label}
                          draggable={false}
                          className="w-full h-full pointer-events-none"
                          style={{ imageRendering: 'pixelated' }}
                        />
                      </div>
                      <span className="text-[10px] leading-tight text-center break-words w-full min-h-[2.3em] flex items-center justify-center">
                        {t.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </aside>

        {/* Interactive Full-Height Canvas Viewport */}
        <div
          ref={containerRef}
          className={`flex-1 relative min-w-0 min-h-0 overflow-hidden bg-[#070b13] ${
            preview25D
              ? 'cursor-grab active:cursor-grabbing'
              : mode === 'brush' || mode === 'rect_fill' || mode === 'wall_box' || mode === 'place_furniture'
              ? 'cursor-crosshair'
              : mode === 'select'
              ? 'cursor-default'
              : 'cursor-pointer'
          }`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onWheel={handleWheel}
          onDragOver={handleDragOver}
          onDrop={handleDrop}
          onContextMenu={(e) => e.preventDefault()}
        >
          <canvas ref={canvasRef} className="w-full h-full block" />

          {/* Floating On-Canvas Quick-Action Bar */}
          <div
            ref={floatingBarRef}
            style={{ display: 'none' }}
            onPointerDown={(e) => e.stopPropagation()}
            className="absolute top-0 left-0 z-20 flex items-center gap-1 bg-[#101829]/95 border border-sky-400/70 rounded-md px-1.5 py-1 shadow-xl"
          >
            {selectedIds.length > 1 && (
              <span className="px-1.5 py-0.5 rounded bg-sky-500/25 border border-sky-400/50 font-pixel text-[9px] text-sky-200 leading-none">
                {selectedIds.length}
              </span>
            )}
            <button
              type="button"
              onClick={() => handleRotateAction()}
              title="Rotate (R)"
              className="w-6 h-6 rounded bg-amber-500/20 hover:bg-amber-500/40 border border-amber-400/50 text-amber-200 text-xs flex items-center justify-center cursor-pointer"
            >
              ↻
            </button>
            <button
              type="button"
              onClick={handleDuplicateSelected}
              title="Clone (Ctrl+D)"
              className="w-6 h-6 rounded bg-sky-500/20 hover:bg-sky-500/40 border border-sky-400/50 text-sky-200 text-xs flex items-center justify-center cursor-pointer"
            >
              ⧉
            </button>
            <button
              type="button"
              onClick={handleDeleteSelected}
              title="Delete (Del)"
              className="w-6 h-6 rounded bg-red-500/25 hover:bg-red-500/50 border border-red-400/60 text-red-200 text-xs flex items-center justify-center cursor-pointer"
            >
              ✕
            </button>
          </div>

          {preview25D && (
            <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded bg-indigo-950/90 border border-indigo-400/60 font-pixel text-[10px] text-indigo-200 shadow-lg">
              2.5D PREVIEW ONLY — Switch back to 2D to edit
            </div>
          )}

          {statusMsg && (
            <div className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 px-3.5 py-1.5 rounded bg-[#101829]/95 border border-amber-400/60 font-pixel text-[11px] text-amber-200 shadow-xl">
              {statusMsg}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Status Bar */}
      <footer className="h-7 shrink-0 bg-[#0d1422] border-t border-[#243247] px-3 flex items-center justify-between gap-3 text-[10px] font-mono text-slate-400 overflow-hidden whitespace-nowrap">
        <div className="flex items-center gap-2.5 min-w-0 truncate whitespace-nowrap">
          <span className="shrink-0">
            Tile ({cursorReadout.tx}, {cursorReadout.ty}) • ({cursorReadout.px}px, {cursorReadout.py}px)
          </span>
          <span className="text-slate-600 shrink-0">|</span>
          <span className="shrink-0">
            Map {draft.width}×{draft.height}
          </span>
          <span className="text-slate-600 shrink-0">|</span>
          <span className="shrink-0">{draft.furniture.length} obj</span>
          <span className="text-slate-600 shrink-0">|</span>
          <span className="shrink-0">{draft.zones.length} zones</span>
          <span className="text-slate-600 shrink-0">|</span>
          <span className={`shrink-0 ${snapPx === 32 ? 'text-amber-300' : 'text-sky-300'}`}>
            Snap: {SNAP_OPTIONS.find((o) => o.px === snapPx)?.label ?? `${snapPx}px`}
          </span>
        </div>
        <div className="hidden lg:flex items-center gap-2.5 text-slate-500 min-w-0 truncate whitespace-nowrap">
          <span>V Select</span>
          <span>B Brush</span>
          <span>G Fill</span>
          <span>S Snap</span>
          <span>Alt Flip</span>
          <span>Drag-Box</span>
          <span>Ctrl+A All</span>
          <span>Del</span>
          <span>Ctrl+Z/Y Undo/Redo</span>
          <span>Ctrl+S Publish</span>
        </div>
      </footer>
    </div>
  );
};
