import * as Popover from '@radix-ui/react-popover';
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
import { ensureLowerFloor } from '../engine/lowerFloor';
import {
  DEFAULT_FLOOR_ID,
  getFloorAsLayout,
  getLayoutFloors,
  replaceFloorInLayout,
} from '../engine/floorUtils';
import {
  applyFloorEdit,
  applyTileList,
  applyTileRectFill,
  applyWallBox,
  clampMapDimensions,
  createBlankOfficeShell,
  createPlacedFurniture,
  findFurnitureInBox,
  findTopFurnitureAt,
  getEditableFloorView,
  hasOldOfficeOnLeft,
  MAX_MAP_HEIGHT,
  MAX_MAP_WIDTH,
  mergeSideBySideLayout,
  MIN_MAP_HEIGHT,
  MIN_MAP_WIDTH,
  removeLeftOldOffice,
  resizeOfficeLayout,
  rotateTileOrientation,
  snapTileCoord,
} from '../engine/mapEditorUtils';
import { renderOfficeScene, type EditorPreview } from '../engine/renderer';
import type { Direction } from '../types/avatar';
import {
  getSignboardFootprint,
  normalizeSignboardConfig,
  TILE_SIZE,
  type DeskAssignment,
  type DeskCustomization,
  type FloorLevel,
  type FurnitureType,
  type LightingMode,
  type OfficeLayout,
  type SignboardConfig,
  type TileType,
} from '../types/office';
import {
  FURNITURE_CHOICES,
  getFurnitureThumbUrl,
  getTileThumbUrl,
  TILE_CHOICES,
  type CatalogDragPayload,
} from '../data/editorCatalog';
import {
  IconChevronDown,
  IconClose,
  IconCube,
  IconEdit,
  IconFit,
  IconGrid,
  IconMinus,
  IconPlus,
  IconSearch,
  IconTurnLeft,
  IconTurnRight,
} from './PixelIcons';
import { RgbColorWheel } from './RgbColorWheel';
import { SignboardEditorModal } from './SignboardEditorModal';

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

type FurnitureCategory = 'all' | 'desks' | 'seating' | 'lounge' | 'kitchen' | 'decor';
type TileCategory = 'all' | 'floors' | 'walls' | 'dividers' | 'atrium';

interface MapEditorStudioProps {
  initialLayout: OfficeLayout;
  initialFloorId?: string;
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
  { px: 1, label: 'FREE', title: 'Free Move (1px) — hold Alt to snap to tile' },
  { px: 4, label: '4px', title: 'Snap to 4px sub-grid' },
  { px: 8, label: '8px', title: 'Snap to 8px quarter-tile grid' },
  { px: 32, label: 'TILE', title: 'Snap to Tile (32px) — hold Alt for free move' },
];

const FURNITURE_CATEGORY_MAP: Record<FurnitureType, Exclude<FurnitureCategory, 'all'>> = {
  desk_slot: 'desks',
  reception_desk: 'desks',
  conf_table: 'desks',
  cafe_table: 'desks',
  whiteboard: 'desks',
  chair: 'seating',
  sofa: 'seating',
  jukebox: 'lounge',
  ping_pong: 'lounge',
  dartboard: 'lounge',
  rug_lounge: 'lounge',
  rug_entry: 'lounge',
  coffee_machine: 'kitchen',
  vending_machine: 'kitchen',
  water_cooler: 'kitchen',
  kitchen_counter: 'kitchen',
  bookshelf: 'decor',
  shelf: 'decor',
  cabinet: 'decor',
  filing_cabinet: 'decor',
  plant: 'decor',
  atrium_tree: 'decor',
  floor_lamp: 'decor',
  signboard: 'decor',
  elevator: 'decor',
  stairs_up: 'decor',
  stairs_down: 'decor',
  arcade_cabinet: 'lounge',
  roulette_table: 'lounge',
  patio_umbrella: 'decor',
  planter_box: 'decor',
  treadmill: 'lounge',
  bench_press: 'lounge',
  dumbbell_rack: 'lounge',
  yoga_mat: 'lounge',
  punching_bag: 'lounge',
  pullup_rig: 'lounge',
};

const TILE_CATEGORY_MAP: Record<TileType, Exclude<TileCategory, 'all'>> = {
  floor_check: 'floors',
  floor_wood: 'floors',
  floor_lounge: 'floors',
  floor_kitchen: 'floors',
  floor_carpet_blue: 'floors',
  floor_carpet_amber: 'floors',
  wall_front: 'walls',
  wall_side: 'walls',
  wall_top: 'walls',
  window: 'walls',
  window_side: 'walls',
  glass_wall: 'walls',
  glass_wall_v: 'walls',
  divider_blue: 'dividers',
  divider_blue_v: 'dividers',
  divider_amber: 'dividers',
  divider_amber_v: 'dividers',
  void: 'atrium',
  empty: 'atrium',
  floor_rooftop_deck: 'floors',
  floor_rooftop_turf: 'floors',
  floor_rooftop_concrete: 'floors',
  floor_arcade: 'floors',
  floor_gym: 'floors',
  floor_void: 'atrium',
  wall_arcade: 'walls',
  railing: 'dividers',
  railing_v: 'dividers',
};

const FURNITURE_CAT_TABS: ReadonlyArray<{ id: FurnitureCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'desks', label: 'Desks' },
  { id: 'seating', label: 'Seating' },
  { id: 'lounge', label: 'Lounge' },
  { id: 'kitchen', label: 'Kitchen' },
  { id: 'decor', label: 'Decor' },
];

const TILE_CAT_TABS: ReadonlyArray<{ id: TileCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'floors', label: 'Floors' },
  { id: 'walls', label: 'Walls' },
  { id: 'dividers', label: 'Dividers' },
  { id: 'atrium', label: 'Cutout' },
];

const DIR_BUTTONS: { dir: Direction; label: string }[] = [
  { dir: 'up', label: 'N' },
  { dir: 'right', label: 'E' },
  { dir: 'down', label: 'S' },
  { dir: 'left', label: 'W' },
];

function ToolIcon({ mode }: { mode: Exclude<StudioMode, 'place_furniture'> }) {
  const cls = 'w-4 h-4 shrink-0';
  switch (mode) {
    case 'select':
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 3l14 9-6 1.5L9.5 20z" />
        </svg>
      );
    case 'brush':
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M9.06 11.9l8.07-8.06a2.85 2.85 0 114.03 4.03l-8.06 8.08" />
          <path d="M7.07 14.94c-1.66 0-3 1.35-3 3.02 0 1.33-2.5 1.52-2 2.02 1.08 1.1 2.49 2.02 4 2.02 2.2 0 4-1.8 4-4.04a3.01 3.01 0 00-3-3.02z" />
        </svg>
      );
    case 'rect_fill':
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="3" width="18" height="18" rx="2" fill="currentColor" fillOpacity="0.22" />
          <path d="M3 9h18M9 3v18" />
        </svg>
      );
    case 'wall_box':
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="4" y="4" width="16" height="16" rx="1.5" />
          <rect x="8" y="8" width="8" height="8" rx="1" strokeDasharray="2 2" strokeOpacity="0.55" />
        </svg>
      );
    case 'rotate':
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 12a9 9 0 11-2.64-6.36" />
          <path d="M21 3v6h-6" />
        </svg>
      );
    case 'delete':
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
        </svg>
      );
    case 'spawn':
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 21s7-5.6 7-11a7 7 0 10-14 0c0 5.4 7 11 7 11z" />
          <circle cx="12" cy="10" r="2.5" />
        </svg>
      );
    case 'zone':
      return (
        <svg className={cls} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 21V4m0 0h11l-2 4 2 4H4" />
        </svg>
      );
  }
}

const MODE_BUTTONS: ReadonlyArray<{
  id: Exclude<StudioMode, 'place_furniture'>;
  label: string;
  keyHint: string;
}> = [
  { id: 'select', label: 'Select', keyHint: 'V' },
  { id: 'brush', label: 'Brush', keyHint: 'B' },
  { id: 'rect_fill', label: 'Fill', keyHint: 'G' },
  { id: 'wall_box', label: 'Wall', keyHint: 'W' },
  { id: 'rotate', label: 'Rotate', keyHint: 'R' },
  { id: 'delete', label: 'Erase', keyHint: 'X' },
  { id: 'spawn', label: 'Spawn', keyHint: '' },
  { id: 'zone', label: 'Zone', keyHint: '' },
];

function isTextInputTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
}

export const MapEditorStudio: React.FC<MapEditorStudioProps> = ({
  initialLayout,
  initialFloorId,
  deskAssignments,
  deskCustomizations,
  floorLampStates,
  lighting,
  onSave,
  onResetDefault,
  canResetDefault,
  onCancel,
}) => {
  const fullLayoutRef = useRef<OfficeLayout>(ensureLowerFloor(cloneLayout(initialLayout)));
  const allFloors = useMemo(
    () => getLayoutFloors(fullLayoutRef.current),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [initialLayout]
  );
  const resolvedInitialFloorId = useMemo(() => {
    const list = getLayoutFloors(fullLayoutRef.current);
    if (initialFloorId && list.some((f) => f.id === initialFloorId)) return initialFloorId;
    return fullLayoutRef.current.defaultFloorId ?? list[0]?.id ?? DEFAULT_FLOOR_ID;
  }, [initialFloorId]);
  const [editingFloorId, setEditingFloorId] = useState<string>(resolvedInitialFloorId);
  const editingFloorIdRef = useRef<string>(editingFloorId);
  editingFloorIdRef.current = editingFloorId;
  const primaryFloorId = fullLayoutRef.current.defaultFloorId ?? DEFAULT_FLOOR_ID;
  const isEditingPrimaryFloor = editingFloorId === primaryFloorId;

  const [draft, setDraft] = useState<OfficeLayout>(() =>
    cloneLayout(getFloorAsLayout(fullLayoutRef.current, resolvedInitialFloorId))
  );
  const [undoStack, setUndoStack] = useState<OfficeLayout[]>([]);
  const [redoStack, setRedoStack] = useState<OfficeLayout[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [activeFloor, setActiveFloor] = useState<FloorLevel>(1);
  const [mode, setMode] = useState<StudioMode>('select');
  const [activeTile, setActiveTile] = useState<TileType>('floor_wood');
  const [activeFurniture, setActiveFurniture] = useState<FurnitureType>('desk_slot');
  const [placeDir, setPlaceDir] = useState<Direction>('down');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [snapPx, setSnapPx] = useState<number>(1);
  const [catalogOpen, setCatalogOpen] = useState(true);
  const [catalogTab, setCatalogTab] = useState<'furniture' | 'tiles'>('furniture');
  const [catalogSearch, setCatalogSearch] = useState('');
  const [furnitureCat, setFurnitureCat] = useState<FurnitureCategory>('all');
  const [tileCat, setTileCat] = useState<TileCategory>('all');
  const [showGrid, setShowGrid] = useState(true);
  const [preview25D, setPreview25D] = useState(false);
  const [zoomIndex, setZoomIndex] = useState(0);

  const [widthInput, setWidthInput] = useState(String(draft.width));
  const [heightInput, setHeightInput] = useState(String(draft.height));
  const [zoneName, setZoneName] = useState('QUIET ZONE');
  const [zoneColor, setZoneColor] = useState('#38bdf8');
  const [catalogDrag, setCatalogDrag] = useState<CatalogDragPayload | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editingSignboardId, setEditingSignboardId] = useState<string | null>(null);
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
  const activeFloorRef = useRef<FloorLevel>(activeFloor);
  activeFloorRef.current = activeFloor;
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

  const flashStatus = useCallback((msg: string) => {
    setStatusMsg(msg);
  }, []);

  useEffect(() => {
    if (!statusMsg) return;
    const t = window.setTimeout(() => setStatusMsg(null), 2600);
    return () => window.clearTimeout(t);
  }, [statusMsg]);

  const eraseTopAt = useCallback(
    (
      floorView: OfficeLayout,
      fx: number,
      fy: number,
      tx: number,
      ty: number
    ): { nextView: OfficeLayout; removedLabel: string; removedId?: string } | null => {
      const hit = findTopFurnitureAt(floorView, fx, fy);
      if (hit) {
        const nextView = cloneLayout(floorView);
        nextView.furniture = nextView.furniture.filter((f) => f.id !== hit.id);
        return {
          nextView,
          removedLabel: FURNITURE_SPECS[hit.type].label,
          removedId: hit.id,
        };
      }
      const zIdx = floorView.zones.findIndex(
        (z) => Math.abs(z.x - tx) <= 1 && Math.abs(z.y - ty) <= 1
      );
      if (zIdx >= 0) {
        const nextView = cloneLayout(floorView);
        const [removed] = nextView.zones.splice(zIdx, 1);
        return { nextView, removedLabel: `zone "${removed.label}"` };
      }
      return null;
    },
    []
  );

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

  const switchFloor = useCallback(
    (nextFloor: FloorLevel) => {
      if (activeFloorRef.current === nextFloor) return;
      activeFloorRef.current = nextFloor;
      setActiveFloor(nextFloor);
      setSelection([]);
      marqueeRectRef.current = null;
      rectPreviewRef.current = null;
      dragStateRef.current = null;
      soundEngine.playSfx('uiClick');
      flashStatus(
        nextFloor === 1
          ? 'Editing 2F Main Floor'
          : 'Editing 1F Atrium Floor (cyan outline = 2F skylight)'
      );
    },
    [flashStatus, setSelection]
  );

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
      rect.height,
      0.7
    );
    setZoomIndex(idx);
  }, []);

  const switchEditingFloor = useCallback(
    (nextFloorId: string) => {
      if (nextFloorId === editingFloorIdRef.current) return;
      const list = getLayoutFloors(fullLayoutRef.current);
      const targetMeta = list.find((f) => f.id === nextFloorId);
      if (!targetMeta) return;
      fullLayoutRef.current = replaceFloorInLayout(
        fullLayoutRef.current,
        editingFloorIdRef.current,
        draftRef.current
      );
      const nextView = cloneLayout(getFloorAsLayout(fullLayoutRef.current, nextFloorId));
      editingFloorIdRef.current = nextFloorId;
      setEditingFloorId(nextFloorId);
      activeFloorRef.current = 1;
      setActiveFloor(1);
      draftRef.current = nextView;
      setDraft(nextView);
      setUndoStack([]);
      setRedoStack([]);
      setSelection([]);
      marqueeRectRef.current = null;
      rectPreviewRef.current = null;
      dragStateRef.current = null;
      setWidthInput(String(nextView.width));
      setHeightInput(String(nextView.height));
      fitView(nextView);
      soundEngine.playSfx('uiClick');
      flashStatus(`Editing ${targetMeta.shortLabel} — ${targetMeta.name}`);
    },
    [fitView, flashStatus, setSelection]
  );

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
        rect.height,
        0.7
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
      const fv = getEditableFloorView(previous, activeFloorRef.current);
      const pruned = prevIds.filter((id) => fv.furniture.some((f) => f.id === id));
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
    const prevIds = selectedIdsRef.current;
    if (prevIds.length > 0) {
      const fv = getEditableFloorView(next, activeFloorRef.current);
      const pruned = prevIds.filter((id) => fv.furniture.some((f) => f.id === id));
      if (pruned.length !== prevIds.length) setSelection(pruned);
    }
    setDirty(true);
    soundEngine.playSfx('uiClick');
    flashStatus('Redo');
  }, [flashStatus, setSelection]);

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
      const floor = activeFloorRef.current;
      const fv = getEditableFloorView(cur, floor);
      const targetIds =
        selectedIdsRef.current.length > 0
          ? selectedIdsRef.current
          : fallbackFx !== undefined && fallbackFy !== undefined
          ? (() => {
              const hit = findTopFurnitureAt(fv, fallbackFx, fallbackFy);
              return hit ? [hit.id] : [];
            })()
          : [];
      if (targetIds.length === 0) {
        if (fallbackFx !== undefined && fallbackFy !== undefined) {
          const tx = Math.floor(fallbackFx);
          const ty = Math.floor(fallbackFy);
          const tile = fv.tiles[ty]?.[tx];
          const rotated = tile ? rotateTileOrientation(tile) : null;
          if (rotated) {
            commitLayout(
              applyFloorEdit(cur, floor, (view) =>
                applyTileList(view, [{ x: tx, y: ty }], rotated)
              )
            );
            soundEngine.playSfx('uiClick');
            const label = TILE_CHOICES.find((t) => t.id === rotated)?.label ?? rotated;
            flashStatus(`Rotated tile: ${label}`);
          }
        }
        return;
      }

      const idSet = new Set(targetIds);
      const rotatedIds: string[] = [];
      let lastLabel = '';
      let lastDir = '';
      const nextLayout = applyFloorEdit(cur, floor, (view) => {
        const nextView = cloneLayout(view);
        for (const item of nextView.furniture) {
          if (!idSet.has(item.id)) continue;
          const nextDir = rotateDirectionCW(item.dir ?? (item.type === 'chair' ? 'up' : 'down'));
          const { w, h } =
            item.type === 'signboard'
              ? getSignboardFootprint(normalizeSignboardConfig(item.meta?.signboard), nextDir)
              : getRotatedFootprint(item.type, nextDir);
          item.dir = nextDir;
          item.w = w;
          item.h = h;
          item.x = Math.max(0, Math.min(nextView.width - w, item.x));
          item.y = Math.max(0, Math.min(nextView.height - h, item.y));
          rotatedIds.push(item.id);
          lastLabel = FURNITURE_SPECS[item.type].label;
          lastDir = nextDir.toUpperCase();
        }
        return nextView;
      });
      if (rotatedIds.length === 0) return;
      commitLayout(nextLayout);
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

  const handleSetSelectedDir = useCallback(
    (dir: Direction) => {
      const ids = selectedIdsRef.current;
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      const cur = draftRef.current;
      const floor = activeFloorRef.current;
      const nextLayout = applyFloorEdit(cur, floor, (view) => {
        const nextView = cloneLayout(view);
        for (const item of nextView.furniture) {
          if (!idSet.has(item.id)) continue;
          const { w, h } =
            item.type === 'signboard'
              ? getSignboardFootprint(normalizeSignboardConfig(item.meta?.signboard), dir)
              : getRotatedFootprint(item.type, dir);
          item.dir = dir;
          item.w = w;
          item.h = h;
          item.x = Math.max(0, Math.min(nextView.width - w, item.x));
          item.y = Math.max(0, Math.min(nextView.height - h, item.y));
        }
        return nextView;
      });
      commitLayout(nextLayout);
      soundEngine.playSfx('uiClick');
    },
    [commitLayout]
  );

  const handleDuplicateSelected = useCallback(() => {
    const ids = selectedIdsRef.current;
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const cur = draftRef.current;
    const floor = activeFloorRef.current;
    const fv = getEditableFloorView(cur, floor);
    const sources = fv.furniture.filter((f) => idSet.has(f.id));
    if (sources.length === 0) return;
    const offset = snapPxRef.current >= 32 ? 1 : 0.5;
    const newIds: string[] = [];
    const nextLayout = applyFloorEdit(cur, floor, (view) => {
      let nextView = view;
      for (const src of sources) {
        const res = createPlacedFurniture(
          nextView,
          src.type,
          src.x + offset,
          src.y + offset,
          src.dir ?? (src.type === 'chair' ? 'up' : 'down')
        );
        if (src.type === 'signboard' && src.meta?.signboard) {
          const clonedCfg = normalizeSignboardConfig(src.meta.signboard);
          const fp = getSignboardFootprint(clonedCfg, src.dir);
          const placed = res.layout.furniture.find((f) => f.id === res.item.id);
          if (placed) {
            placed.meta = { ...placed.meta, signboard: clonedCfg };
            placed.w = fp.w;
            placed.h = fp.h;
            placed.x = Math.max(0, Math.min(res.layout.width - fp.w, placed.x));
            placed.y = Math.max(0, Math.min(res.layout.height - fp.h, placed.y));
          }
        }
        nextView = res.layout;
        newIds.push(floor === 0 && !res.item.id.startsWith('f1-') ? `f1-${res.item.id}` : res.item.id);
      }
      return nextView;
    });
    commitLayout(nextLayout);
    setSelection(newIds);
    soundEngine.playSfx('uiClick');
    flashStatus(
      newIds.length === 1
        ? `Cloned ${FURNITURE_SPECS[sources[0].type].label}`
        : `Cloned ${newIds.length} objects`
    );
  }, [commitLayout, flashStatus, setSelection]);

  const handleDeleteSelected = useCallback(() => {
    const ids = selectedIdsRef.current;
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const cur = draftRef.current;
    const floor = activeFloorRef.current;
    const fv = getEditableFloorView(cur, floor);
    const removed = fv.furniture.filter((f) => idSet.has(f.id));
    if (removed.length === 0) return;
    const nextLayout = applyFloorEdit(cur, floor, (view) => {
      const nextView = cloneLayout(view);
      nextView.furniture = nextView.furniture.filter((f) => !idSet.has(f.id));
      return nextView;
    });
    commitLayout(nextLayout);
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
      const idSet = new Set(ids);
      const cur = draftRef.current;
      const floor = activeFloorRef.current;
      const fv = getEditableFloorView(cur, floor);
      const items = fv.furniture.filter((f) => idSet.has(f.id));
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
      const dx = Math.max(-minX, Math.min(fv.width - maxR, dxPx / TILE_SIZE));
      const dy = Math.max(-minY, Math.min(fv.height - maxB, dyPx / TILE_SIZE));
      if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) return;
      const nextLayout = applyFloorEdit(cur, floor, (view) => {
        const nextView = cloneLayout(view);
        for (const it of nextView.furniture) {
          if (!idSet.has(it.id)) continue;
          it.x += dx;
          it.y += dy;
        }
        return nextView;
      });
      commitLayout(nextLayout);
    },
    [commitLayout]
  );

  const handleAlignSelectedToTile = useCallback(() => {
    const ids = selectedIdsRef.current;
    if (ids.length === 0) return;
    const idSet = new Set(ids);
    const cur = draftRef.current;
    const floor = activeFloorRef.current;
    let changed = false;
    const nextLayout = applyFloorEdit(cur, floor, (view) => {
      const nextView = cloneLayout(view);
      for (const item of nextView.furniture) {
        if (!idSet.has(item.id)) continue;
        const nx = Math.max(0, Math.min(nextView.width - item.w, Math.round(item.x)));
        const ny = Math.max(0, Math.min(nextView.height - item.h, Math.round(item.y)));
        if (Math.abs(nx - item.x) > 1e-6 || Math.abs(ny - item.y) > 1e-6) {
          item.x = nx;
          item.y = ny;
          changed = true;
        }
      }
      return nextView;
    });
    if (!changed) {
      flashStatus('Already aligned to tile grid');
      return;
    }
    commitLayout(nextLayout);
    soundEngine.playSfx('uiClick');
    flashStatus('Aligned to tile grid');
  }, [commitLayout, flashStatus]);

  const isSideBySide = useMemo(
    () => isEditingPrimaryFloor && hasOldOfficeOnLeft(draft),
    [draft, isEditingPrimaryFloor]
  );

  const handleBuildSideBySide = useCallback(() => {
    if (!hasOldOfficeOnLeft(draftRef.current)) {
      const merged = ensureLowerFloor(
        mergeSideBySideLayout(createDefaultOfficeLayout(), draftRef.current)
      );
      commitLayout(merged);
      setSelection([]);
      setWidthInput(String(merged.width));
      setHeightInput(String(merged.height));
      fitView(merged);
      soundEngine.playSfx('uiClick');
      flashStatus('Placed Old Office on left + your New Map on right');
    } else {
      if (
        !window.confirm(
          'Reset the right-side New Map wing to a fresh empty room? (Old Office on the left stays untouched; undoable with Ctrl+Z)'
        )
      ) {
        return;
      }
      const merged = ensureLowerFloor(
        mergeSideBySideLayout(
          createDefaultOfficeLayout(),
          createBlankOfficeShell(24, 19, 'floor_check')
        )
      );
      commitLayout(merged);
      setSelection([]);
      setWidthInput(String(merged.width));
      setHeightInput(String(merged.height));
      fitView(merged);
      soundEngine.playSfx('uiClick');
      flashStatus('Created fresh New Map wing on right');
    }
    setSettingsOpen(false);
  }, [commitLayout, fitView, flashStatus, setSelection]);

  const handleRemoveLeftOldOffice = useCallback(() => {
    if (!hasOldOfficeOnLeft(draftRef.current)) return;
    const trimmed = removeLeftOldOffice(draftRef.current);
    commitLayout(trimmed);
    setSelection([]);
    setWidthInput(String(trimmed.width));
    setHeightInput(String(trimmed.height));
    fitView(trimmed);
    soundEngine.playSfx('uiClick');
    flashStatus('Removed left Old Office — click Replace & Publish to save');
    setSettingsOpen(false);
  }, [commitLayout, fitView, flashStatus, setSelection]);

  const handleSave = useCallback(
    async (saveMode: 'auto' | 'override' = 'auto') => {
      if (saving) return;
      const isPrimary =
        editingFloorIdRef.current === (fullLayoutRef.current.defaultFloorId ?? DEFAULT_FLOOR_ID);
      const floorToFold =
        isPrimary && saveMode === 'auto' && !hasOldOfficeOnLeft(draftRef.current)
          ? ensureLowerFloor(mergeSideBySideLayout(createDefaultOfficeLayout(), draftRef.current))
          : cloneLayout(draftRef.current);
      const mergedFull = replaceFloorInLayout(
        fullLayoutRef.current,
        editingFloorIdRef.current,
        floorToFold
      );
      setSaving(true);
      try {
        await onSave(mergedFull);
        fullLayoutRef.current = mergedFull;
        const refreshed = cloneLayout(getFloorAsLayout(mergedFull, editingFloorIdRef.current));
        draftRef.current = refreshed;
        setDraft(refreshed);
        setWidthInput(String(refreshed.width));
        setHeightInput(String(refreshed.height));
        setDirty(false);
      } catch (e) {
        flashStatus(e instanceof Error ? e.message : 'Save failed');
      } finally {
        setSaving(false);
      }
    },
    [flashStatus, onSave, saving]
  );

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
      const fv = getEditableFloorView(next, activeFloorRef.current);
      const pruned = prevIds.filter((id) => fv.furniture.some((f) => f.id === id));
      if (pruned.length !== prevIds.length) setSelection(pruned);
    }
    fitView(next);
    soundEngine.playSfx('uiClick');
    flashStatus(`Resized 2F & 1F to ${width}×${height}`);
    setSettingsOpen(false);
  }, [commitLayout, fitView, flashStatus, heightInput, setSelection, widthInput]);

  const handleClearFloorObjects = useCallback(() => {
    const floor = activeFloorRef.current;
    const fv = getEditableFloorView(draftRef.current, floor);
    if (fv.furniture.length === 0 && fv.zones.length === 0) return;
    const label = floor === 1 ? '2F Main' : '1F Atrium';
    if (
      !window.confirm(
        `Remove all objects and zones on ${label}? Floors & walls stay intact. (Undoable with Ctrl+Z)`
      )
    ) {
      return;
    }
    const next = applyFloorEdit(draftRef.current, floor, (view) => ({
      ...cloneLayout(view),
      furniture: [],
      zones: [],
    }));
    commitLayout(next);
    setSelection([]);
    soundEngine.playSfx('uiClick');
    flashStatus(`Cleared all objects on ${label}`);
    setSettingsOpen(false);
  }, [commitLayout, flashStatus, setSelection]);

  const handleEmptyRoom = useCallback(() => {
    if (!window.confirm('Replace the current floor with an empty room shell? (Undoable with Ctrl+Z)')) {
      return;
    }
    const { width, height } = clampMapDimensions(Number(widthInput), Number(heightInput));
    setWidthInput(String(width));
    setHeightInput(String(height));
    const floor = activeFloorRef.current;
    const floorTile: TileType =
      activeTile.startsWith('floor_') ? activeTile : floor === 0 ? 'floor_wood' : 'floor_check';
    const shell = createBlankOfficeShell(width, height, floorTile);
    if (floor === 1) {
      const next = resizeOfficeLayout(draftRef.current, width, height);
      commitLayout({ ...next, tiles: shell.tiles, furniture: [], zones: [], spawn: shell.spawn });
    } else {
      const resized = resizeOfficeLayout(draftRef.current, width, height);
      const next = applyFloorEdit(resized, 0, () => shell);
      commitLayout(next);
    }
    setSelection([]);
    fitView(draftRef.current);
    soundEngine.playSfx('uiClick');
    flashStatus(`Created empty ${width}×${height} ${floor === 1 ? '2F' : '1F'} room`);
    setSettingsOpen(false);
  }, [activeTile, commitLayout, fitView, flashStatus, heightInput, setSelection, widthInput]);

  const handleResetDefault = useCallback(async () => {
    if (!canResetDefault || saving) return;
    const typed = window.prompt(
      'Type RESET to wipe the live office back to the default template:'
    );
    if (typed?.trim().toUpperCase() !== 'RESET') {
      return;
    }
    const def = ensureLowerFloor(createDefaultOfficeLayout());
    setSaving(true);
    try {
      await onResetDefault(def);
      fullLayoutRef.current = cloneLayout(def);
      editingFloorIdRef.current = DEFAULT_FLOOR_ID;
      setEditingFloorId(DEFAULT_FLOOR_ID);
      activeFloorRef.current = 1;
      setActiveFloor(1);
      const primaryView = cloneLayout(getFloorAsLayout(def, DEFAULT_FLOOR_ID));
      draftRef.current = primaryView;
      setDraft(primaryView);
      setUndoStack([]);
      setRedoStack([]);
      setDirty(false);
      setSelection([]);
      setWidthInput(String(primaryView.width));
      setHeightInput(String(primaryView.height));
      fitView(primaryView);
      flashStatus('Reset to default office layout');
    } catch (e) {
      flashStatus(e instanceof Error ? e.message : 'Reset failed');
    } finally {
      setSaving(false);
      setSettingsOpen(false);
    }
  }, [canResetDefault, fitView, flashStatus, onResetDefault, saving, setSelection]);

  const handleZoomStep = useCallback((delta: number) => {
    setZoomIndex((prev) => {
      const next = Math.max(0, Math.min(ZOOM_STEPS.length - 1, prev + delta));
      cameraRef.current.zoomIndex = next;
      return next;
    });
  }, []);

  const handleCycleSnap = useCallback(() => {
    const idx = SNAP_OPTIONS.findIndex((o) => o.px === snapPxRef.current);
    const next = SNAP_OPTIONS[(idx + 1) % SNAP_OPTIONS.length];
    snapPxRef.current = next.px;
    setSnapPx(next.px);
    soundEngine.playSfx('uiClick');
    flashStatus(`Snap: ${next.label}`);
  }, [flashStatus]);

  const handleSelectMode = useCallback(
    (nextMode: Exclude<StudioMode, 'place_furniture'>) => {
      if (nextMode === 'spawn' && activeFloorRef.current === 0) {
        switchFloor(1);
        flashStatus('Spawn lives on 2F — switched to 2F Main');
      }
      setMode(nextMode);
      if (nextMode === 'brush' || nextMode === 'rect_fill' || nextMode === 'wall_box') {
        setCatalogTab('tiles');
        setCatalogOpen(true);
        if (
          nextMode === 'wall_box' &&
          !activeTileRef.current.startsWith('wall_') &&
          !activeTileRef.current.startsWith('divider_') &&
          !activeTileRef.current.startsWith('glass_wall') &&
          activeTileRef.current !== 'window' &&
          activeTileRef.current !== 'window_side'
        ) {
          setActiveTile('wall_top');
        }
      } else if (nextMode === 'zone') {
        setCatalogOpen(true);
      }
      soundEngine.playSfx('uiClick');
    },
    [flashStatus, switchFloor]
  );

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
        rect.height,
        0.7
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
          const curFloor = activeFloorRef.current;
          const curSnap = getEffectiveSnapPx();
          const hover = hoverRef.current;
          const dragPayload = catalogDragRef.current;
          const activeView = getEditableFloorView(draftRef.current, curFloor);
          let editorPreview: EditorPreview | undefined;

          if (!preview25DRef.current) {
            if (dragPayload?.kind === 'furniture') {
              const fp = getRotatedFootprint(dragPayload.furniture, dragPayload.dir);
              editorPreview = {
                active: true,
                editorFloor: curFloor,
                showGrid: showGridRef.current,
                showSpawn: curFloor === 1,
                rectPreview: rectPreviewRef.current,
                selectedIds: selectedIdsRef.current,
                marqueeRect: marqueeRectRef.current,
                hoverTileX: snapTileCoord(hover.fx - fp.w / 2, curSnap),
                hoverTileY: snapTileCoord(hover.fy - fp.h / 2, curSnap),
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
              editorPreview = {
                active: true,
                editorFloor: curFloor,
                showGrid: showGridRef.current,
                showSpawn: curFloor === 1,
                rectPreview: rectPreviewRef.current,
                selectedIds: selectedIdsRef.current,
                marqueeRect: marqueeRectRef.current,
                hoverTileX: curSnap === 32 ? Math.floor(hover.fx) : snapTileCoord(hover.fx, curSnap),
                hoverTileY: curSnap === 32 ? Math.floor(hover.fy) : snapTileCoord(hover.fy, curSnap),
                placeType: fType,
                w: fp.w,
                h: fp.h,
                dir: fDir,
                valid: true,
              };
            } else {
              editorPreview = {
                active: true,
                editorFloor: curFloor,
                showGrid: showGridRef.current,
                showSpawn: curFloor === 1,
                rectPreview: rectPreviewRef.current,
                selectedIds: selectedIdsRef.current,
                marqueeRect: marqueeRectRef.current,
                dangerHoverId:
                  curMode === 'delete'
                    ? findTopFurnitureAt(activeView, hover.fx, hover.fy)?.id ?? null
                    : null,
                hoverTileX: hover.tx,
                hoverTileY: hover.ty,
                w: 1,
                h: 1,
                valid: curMode !== 'delete',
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
            upperFloorAlpha: preview25DRef.current && curFloor === 0 ? 0.28 : 1,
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
              for (const f of activeView.furniture) {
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
                const cx = Math.max(120, Math.min(rect.width - 120, p.sx));
                const cy = Math.max(88, Math.min(rect.height - 80, p.sy));
                bar.style.display = 'flex';
                bar.style.transform = `translate3d(${Math.round(cx)}px, ${Math.round(cy - 10)}px, 0) translate(-50%, -100%)`;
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
  }, [getEffectiveSnapPx]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTextInputTarget(e.target)) return;
      if (document.querySelector('[data-hud-modal="true"]')) return;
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
        void handleSave('override');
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
        const fv = getEditableFloorView(draftRef.current, activeFloorRef.current);
        const allIds = fv.furniture.map((f) => f.id);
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
        const step = e.shiftKey ? 8 : Math.max(1, snapPxRef.current);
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
        if (key === '1' || key === 'v') handleSelectMode('select');
        else if (key === '2' || key === 'b') handleSelectMode('brush');
        else if (key === '3' || key === 'g') handleSelectMode('rect_fill');
        else if (key === '4' || key === 'w') handleSelectMode('wall_box');
        else if (key === '5' || key === 'x') handleSelectMode('delete');
        else if (key === 's') handleCycleSnap();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') spaceHeldRef.current = false;
      if (e.key === 'Alt') altHeldRef.current = false;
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
    handleCycleSnap,
    handleDeleteSelected,
    handleDuplicateSelected,
    handleNudgeSelected,
    handleRedo,
    handleRotateAction,
    handleSave,
    handleSelectMode,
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
      const floor = activeFloorRef.current;
      const fv = getEditableFloorView(cur, floor);
      const curMode = modeRef.current;
      const curSnap = getEffectiveSnapPx(e.altKey);

      if (curMode === 'select') {
        const hit = findTopFurnitureAt(fv, pt.fx, pt.fy);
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
          const idSet = new Set(activeIds);
          const origins = fv.furniture
            .filter((f) => idSet.has(f.id))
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
        const painted = applyFloorEdit(cur, floor, (view) =>
          applyTileList(view, [{ x: pt.tx, y: pt.ty }], activeTileRef.current)
        );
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
        let placedId = '';
        const nextLayout = applyFloorEdit(cur, floor, (view) => {
          const res = createPlacedFurniture(
            view,
            activeFurnitureRef.current,
            sx,
            sy,
            placeDirRef.current
          );
          placedId = floor === 0 && !res.item.id.startsWith('f1-') ? `f1-${res.item.id}` : res.item.id;
          return res.layout;
        });
        commitLayout(nextLayout);
        setSelection([placedId]);
        soundEngine.playSfx('uiClick');
        return;
      }

      if (curMode === 'rotate') {
        const hit = findTopFurnitureAt(fv, pt.fx, pt.fy);
        if (hit) setSelection([hit.id]);
        handleRotateAction(pt.fx, pt.fy);
        return;
      }

      if (curMode === 'delete') {
        const before = cloneLayout(cur);
        const res = eraseTopAt(fv, pt.fx, pt.fy, pt.tx, pt.ty);
        if (res) {
          const next = applyFloorEdit(cur, floor, () => res.nextView);
          draftRef.current = next;
          setDraft(next);
          if (res.removedId && selectedIdsRef.current.includes(res.removedId)) {
            setSelection(selectedIdsRef.current.filter((id) => id !== res.removedId));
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
        if (floor === 0) {
          flashStatus('Spawn must be on 2F Main');
          return;
        }
        const sx = Math.max(1, Math.min(cur.width - 2, pt.tx));
        const sy = Math.max(2, Math.min(cur.height - 2, pt.ty));
        const next = cloneLayout(cur);
        next.spawn = { x: sx, y: sy };
        commitLayout(next);
        soundEngine.playSfx('uiClick');
        flashStatus(`Moved spawn to (${sx}, ${sy})`);
        return;
      }

      if (curMode === 'zone') {
        const label = zoneNameRef.current.trim() || 'ZONE';
        const sx = Math.max(1, Math.min(cur.width - 2, pt.tx));
        const sy = Math.max(2, Math.min(cur.height - 2, pt.ty));
        const next = applyFloorEdit(cur, floor, (view) => {
          const nv = cloneLayout(view);
          nv.zones.push({
            id: `${floor === 0 ? 'f1-' : ''}zone-${Date.now().toString(36)}`,
            label: label.toUpperCase(),
            x: sx,
            y: sy,
            color: zoneColorRef.current,
          });
          return nv;
        });
        commitLayout(next);
        soundEngine.playSfx('uiClick');
        flashStatus(`Added "${label.toUpperCase()}" on ${floor === 1 ? '2F' : '1F'}`);
      }
    },
    [commitLayout, eraseTopAt, flashStatus, getEffectiveSnapPx, handleRotateAction, setSelection, updateHover]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const drag = dragStateRef.current;
      const pt = updateHover(e.clientX, e.clientY);
      if (!drag) return;

      const floor = activeFloorRef.current;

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
        const cur = draftRef.current;
        const fv = getEditableFloorView(cur, floor);
        const res = eraseTopAt(fv, pt.fx, pt.fy, pt.tx, pt.ty);
        if (res) {
          const next = applyFloorEdit(cur, floor, () => res.nextView);
          draftRef.current = next;
          setDraft(next);
          if (res.removedId && selectedIdsRef.current.includes(res.removedId)) {
            setSelection(selectedIdsRef.current.filter((id) => id !== res.removedId));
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
        const fv = getEditableFloorView(draftRef.current, floor);
        const hits = findFurnitureInBox(fv, drag.startFx, drag.startFy, pt.fx, pt.fy).map(
          (f) => f.id
        );
        const nextIds = drag.additive ? Array.from(new Set([...drag.baseIds, ...hits])) : hits;
        setSelection(nextIds);
        return;
      }

      if (drag.kind === 'move_furniture') {
        const cur = draftRef.current;
        const fv = getEditableFloorView(cur, floor);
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
        const dx = Math.max(-minX, Math.min(fv.width - maxR, rawDx));
        const dy = Math.max(-minY, Math.min(fv.height - maxB, rawDy));
        const originById = new Map(drag.origins.map((o) => [o.id, o]));
        let changed = false;
        for (const f of fv.furniture) {
          const o = originById.get(f.id);
          if (!o) continue;
          if (Math.abs(o.x + dx - f.x) > 1e-6 || Math.abs(o.y + dy - f.y) > 1e-6) {
            changed = true;
            break;
          }
        }
        if (!changed) return;
        const next = applyFloorEdit(cur, floor, (view) => {
          const nv = cloneLayout(view);
          for (const f of nv.furniture) {
            const o = originById.get(f.id);
            if (!o) continue;
            f.x = o.x + dx;
            f.y = o.y + dy;
          }
          return nv;
        });
        draftRef.current = next;
        setDraft(next);
        drag.moved = true;
        return;
      }

      if (drag.kind === 'brush') {
        const cur = draftRef.current;
        const painted = applyFloorEdit(cur, floor, (view) =>
          applyTileList(view, [{ x: pt.tx, y: pt.ty }], activeTileRef.current)
        );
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
      const floor = activeFloorRef.current;

      if (drag.kind === 'right_pan_or_delete' && !drag.panned) {
        const pt = getWorldFromPointer(e.clientX, e.clientY);
        const cur = draftRef.current;
        const fv = getEditableFloorView(cur, floor);
        const res = eraseTopAt(fv, pt.fx, pt.fy, pt.tx, pt.ty);
        if (res) {
          const next = applyFloorEdit(cur, floor, () => res.nextView);
          commitLayout(next);
          if (res.removedId && selectedIdsRef.current.includes(res.removedId)) {
            setSelection(selectedIdsRef.current.filter((id) => id !== res.removedId));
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
          const next = applyFloorEdit(cur, floor, (view) =>
            rp.kind === 'fill'
              ? applyTileRectFill(view, rp.x0, rp.y0, rp.x1, rp.y1, activeTileRef.current)
              : applyWallBox(view, rp.x0, rp.y0, rp.x1, rp.y1, activeTileRef.current)
          );
          if (next !== cur) {
            commitLayout(next);
            soundEngine.playSfx('uiClick');
          }
        }
      }
    },
    [commitLayout, eraseTopAt, flashStatus, getWorldFromPointer, pushUndoSnapshot, setSelection]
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
      const floor = activeFloorRef.current;

      if (payload.kind === 'furniture') {
        const fp = getRotatedFootprint(payload.furniture, payload.dir);
        const effSnap = getEffectiveSnapPx(e.altKey);
        const sx = snapTileCoord(pt.fx - fp.w / 2, effSnap);
        const sy = snapTileCoord(pt.fy - fp.h / 2, effSnap);
        let placedId = '';
        const next = applyFloorEdit(cur, floor, (view) => {
          const res = createPlacedFurniture(
            view,
            payload.furniture,
            sx,
            sy,
            payload.dir
          );
          placedId = floor === 0 && !res.item.id.startsWith('f1-') ? `f1-${res.item.id}` : res.item.id;
          return res.layout;
        });
        commitLayout(next);
        setSelection([placedId]);
        setMode('select');
        soundEngine.playSfx('uiClick');
        flashStatus(`Placed ${FURNITURE_SPECS[payload.furniture].label} on ${floor === 1 ? '2F' : '1F'}`);
      } else {
        const next = applyFloorEdit(cur, floor, (view) =>
          applyTileList(view, [{ x: pt.tx, y: pt.ty }], payload.tile)
        );
        if (next !== cur) {
          commitLayout(next);
          soundEngine.playSfx('uiClick');
        }
      }
    },
    [commitLayout, flashStatus, getEffectiveSnapPx, setSelection, updateHover]
  );

  const activeFloorView = useMemo(
    () => getEditableFloorView(draft, activeFloor),
    [draft, activeFloor]
  );

  const selectedItems = useMemo(() => {
    if (selectedIds.length === 0) return [];
    const idSet = new Set(selectedIds);
    return activeFloorView.furniture.filter((f) => idSet.has(f.id));
  }, [activeFloorView.furniture, selectedIds]);
  const selectedItem = selectedItems.length === 1 ? selectedItems[0] : null;

  const filteredFurniture = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return FURNITURE_CHOICES.filter((ft) => {
      if (furnitureCat !== 'all' && FURNITURE_CATEGORY_MAP[ft] !== furnitureCat) return false;
      if (!q) return true;
      const spec = FURNITURE_SPECS[ft];
      return spec.label.toLowerCase().includes(q) || ft.toLowerCase().includes(q);
    });
  }, [catalogSearch, furnitureCat]);

  const filteredTiles = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    return TILE_CHOICES.filter((t) => {
      if (tileCat !== 'all' && TILE_CATEGORY_MAP[t.id] !== tileCat) return false;
      if (!q) return true;
      return t.label.toLowerCase().includes(q) || t.id.toLowerCase().includes(q);
    });
  }, [catalogSearch, tileCat]);

  const isTileTool = mode === 'brush' || mode === 'rect_fill' || mode === 'wall_box';
  const zoomLabel = `${Math.round(ZOOM_STEPS[zoomIndex] * 100)}%`;
  const activeSnapOption = SNAP_OPTIONS.find((o) => o.px === snapPx) ?? SNAP_OPTIONS[0];
  const cursorClass = preview25D
    ? 'cursor-grab active:cursor-grabbing'
    : mode === 'delete'
    ? 'cursor-not-allowed'
    : mode === 'brush' || mode === 'rect_fill' || mode === 'wall_box' || mode === 'place_furniture' || mode === 'spawn' || mode === 'zone'
    ? 'cursor-crosshair'
    : 'cursor-default';

  return (
    <div
      data-lighting={lighting}
      className="fixed inset-0 z-50 overflow-hidden bg-[#0a0f1d] text-slate-100 select-none font-sans"
    >
      {/* Full-Bleed 100% Interactive Canvas */}
      <div
        ref={containerRef}
        className={`absolute inset-0 ${cursorClass}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={handleWheel}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        onContextMenu={(e) => e.preventDefault()}
      >
        <canvas ref={canvasRef} className="block w-full h-full" />

        {/* On-Canvas Floating Mini Action Bar above selected item(s) */}
        <div
          ref={floatingBarRef}
          style={{ display: 'none' }}
          onPointerDown={(e) => e.stopPropagation()}
          className="pointer-events-auto absolute top-0 left-0 z-20 items-center gap-1 rounded-xl hud-glass-strong px-1.5 py-1 shadow-2xl border border-white/15"
        >
          <span className="px-2 text-[11px] font-semibold text-slate-200 max-w-[120px] truncate">
            {selectedItems.length === 1
              ? FURNITURE_SPECS[selectedItems[0].type].label
              : `${selectedItems.length} selected`}
          </span>
          <div className="w-px h-4 bg-white/15" />
          <button
            type="button"
            onClick={() => handleRotateAction()}
            title="Rotate (R)"
            className="h-7 px-2 rounded-lg text-[11px] font-medium text-slate-200 hover:bg-white/10 transition cursor-pointer"
          >
            Rotate
          </button>
          <button
            type="button"
            onClick={handleDuplicateSelected}
            title="Clone (⌘D)"
            className="h-7 px-2 rounded-lg text-[11px] font-medium text-slate-200 hover:bg-white/10 transition cursor-pointer"
          >
            Clone
          </button>
          <button
            type="button"
            onClick={handleAlignSelectedToTile}
            title="Align to Tile Grid"
            className="h-7 px-2 rounded-lg text-[11px] font-medium text-slate-200 hover:bg-white/10 transition cursor-pointer"
          >
            Align
          </button>
          <button
            type="button"
            onClick={handleDeleteSelected}
            title="Delete (Del)"
            className="h-7 px-2 rounded-lg text-[11px] font-medium text-rose-300 hover:bg-rose-500/20 transition cursor-pointer"
          >
            Delete
          </button>
        </div>
      </div>

      {/* Top-Left Floating Glass Pill: Studio Badge + 2F/1F Switcher + Undo/Redo */}
      <div className="fixed top-4 left-4 z-30 flex items-center gap-2 pointer-events-none">
        <div className="pointer-events-auto hud-glass-strong rounded-xl p-1.5 shadow-2xl border border-white/12 flex items-center gap-2">
          <div className="flex items-center gap-2 pl-2 pr-2.5 border-r border-white/10">
            <div className="w-8 h-8 rounded-xl bg-[var(--hud-accent-soft)] border border-[var(--hud-border-strong)] flex items-center justify-center text-[var(--hud-accent)]">
              <IconEdit className="w-4 h-4" />
            </div>
            <div className="flex flex-col leading-none">
              <span className="font-pixel text-[11px] font-bold text-[var(--hud-accent)] tracking-wide">
                MAP STUDIO
              </span>
              {dirty ? (
                <span className="text-[10px] font-semibold text-amber-300 mt-0.5">
                  Unsaved
                </span>
              ) : (
                <span className="text-[10px] text-slate-400 mt-0.5">Synced</span>
              )}
            </div>
          </div>

          {/* Multi-floor Selector (1F–4F) */}
          {allFloors.length > 1 && (
            <div className="flex items-center bg-black/30 rounded-xl p-0.5 border border-white/10 gap-0.5">
              {allFloors.map((fl) => (
                <button
                  key={fl.id}
                  type="button"
                  onClick={() => switchEditingFloor(fl.id)}
                  title={`${fl.shortLabel} · ${fl.name}`}
                  className={`h-9 px-2.5 rounded-lg text-[11px] font-pixel font-bold transition cursor-pointer ${
                    editingFloorId === fl.id
                      ? 'bg-[#f5c84c] text-[#1a1405] shadow-sm'
                      : 'text-slate-300 hover:text-white hover:bg-white/5'
                  }`}
                >
                  {fl.shortLabel}
                </button>
              ))}
            </div>
          )}

          {/* Stacked 2F Main / 1F Atrium Switcher (Main HQ only) */}
          {Boolean(draft.lowerFloor) && (
            <div className="flex items-center bg-black/30 rounded-xl p-0.5 border border-white/10">
              <button
                type="button"
                onClick={() => switchFloor(1)}
                className={`h-9 px-2.5 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                  activeFloor === 1
                    ? 'bg-sky-400 text-slate-950 shadow-sm'
                    : 'text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                Upper
              </button>
              <button
                type="button"
                onClick={() => switchFloor(0)}
                className={`h-9 px-2.5 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                  activeFloor === 0
                    ? 'bg-sky-400 text-slate-950 shadow-sm'
                    : 'text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                Atrium
              </button>
            </div>
          )}

          {/* Undo / Redo */}
          <div className="flex items-center gap-1 pl-1 border-l border-white/10">
            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              title={`Undo (⌘Z) · ${undoStack.length} steps`}
              className="h-9 w-9 rounded-xl flex items-center justify-center text-slate-200 hover:bg-white/10 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
            >
              <IconTurnLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              title={`Redo (⌘⇧Z) · ${redoStack.length} steps`}
              className="h-9 w-9 rounded-xl flex items-center justify-center text-slate-200 hover:bg-white/10 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer"
            >
              <IconTurnRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Top-Center Floating Tool Dock */}
      <div className="fixed top-4 left-1/2 -translate-x-1/2 z-30 pointer-events-none hidden xl:flex">
        <div className="pointer-events-auto hud-glass-strong rounded-xl p-1.5 shadow-2xl border border-white/12 flex items-center gap-1">
          {MODE_BUTTONS.map((btn) => {
            const active = mode === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() => handleSelectMode(btn.id)}
                title={`${btn.label}${btn.keyHint ? ` (${btn.keyHint})` : ''}`}
                className={`h-10 px-3 rounded-xl flex items-center gap-1.5 text-[12px] font-medium transition cursor-pointer ${
                  active
                    ? 'bg-[var(--hud-accent)] text-[var(--hud-accent-ink)] font-semibold shadow-sm'
                    : 'text-slate-200 hover:bg-white/10'
                }`}
              >
                <ToolIcon mode={btn.id} />
                <span>{btn.label}</span>
                {btn.keyHint && (
                  <kbd
                    className={`text-[10px] px-1 py-0.5 rounded leading-none font-mono ${
                      active
                        ? 'bg-black/20 text-[var(--hud-accent-ink)]'
                        : 'bg-white/10 text-slate-400'
                    }`}
                  >
                    {btn.keyHint}
                  </kbd>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Compact Tool Dock for narrower screens (< xl) */}
      <div className="fixed bottom-16 left-1/2 -translate-x-1/2 z-30 pointer-events-none flex xl:hidden max-w-[calc(100vw-2rem)]">
        <div className="pointer-events-auto hud-glass-strong rounded-xl p-1.5 shadow-2xl border border-white/12 flex items-center gap-1 overflow-x-auto">
          {MODE_BUTTONS.map((btn) => {
            const active = mode === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                onClick={() => handleSelectMode(btn.id)}
                title={`${btn.label}${btn.keyHint ? ` (${btn.keyHint})` : ''}`}
                className={`h-9 px-2.5 rounded-xl flex items-center gap-1 text-[12px] font-medium transition cursor-pointer shrink-0 ${
                  active
                    ? 'bg-[var(--hud-accent)] text-[var(--hud-accent-ink)] font-semibold shadow-sm'
                    : 'text-slate-200 hover:bg-white/10'
                }`}
              >
                <ToolIcon mode={btn.id} />
                <span>{btn.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Top-Right Floating Action Pill */}
      <div className="fixed top-4 right-4 z-30 flex items-center gap-2 pointer-events-none">
        <div className="pointer-events-auto hud-glass-strong rounded-xl p-1.5 shadow-2xl border border-white/12 flex items-center gap-1.5">
          {/* 2D / 2.5D Preview Toggle */}
          <div className="flex items-center bg-black/30 rounded-xl p-0.5 border border-white/10">
            <button
              type="button"
              onClick={() => setPreview25D(false)}
              className={`h-9 px-2.5 rounded-lg text-[12px] font-semibold transition cursor-pointer ${
                !preview25D
                  ? 'bg-white/15 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              2D
            </button>
            <button
              type="button"
              onClick={() => setPreview25D(true)}
              className={`h-9 px-2.5 rounded-lg text-[12px] font-semibold flex items-center gap-1 transition cursor-pointer ${
                preview25D
                  ? 'bg-[var(--hud-accent-soft)] text-[var(--hud-accent)] border border-[var(--hud-border-strong)]'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <IconCube className="w-3.5 h-3.5" />
              2.5D
            </button>
          </div>

          {preview25D && (
            <div className="flex items-center gap-0.5 pr-1 border-r border-white/10">
              <button
                type="button"
                onClick={() => rotateCamera(cameraRef.current, -1)}
                title="Rotate camera left"
                className="h-9 w-9 rounded-xl flex items-center justify-center text-slate-200 hover:bg-white/10 transition cursor-pointer"
              >
                <IconTurnLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => rotateCamera(cameraRef.current, 1)}
                title="Rotate camera right"
                className="h-9 w-9 rounded-xl flex items-center justify-center text-slate-200 hover:bg-white/10 transition cursor-pointer"
              >
                <IconTurnRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Grid & Snap directly outside */}
          <button
            type="button"
            onClick={() => setShowGrid((g) => !g)}
            title="Toggle Grid"
            className={`h-9 px-2.5 rounded-xl flex items-center gap-1.5 text-[12px] font-medium transition cursor-pointer ${
              showGrid
                ? 'bg-white/12 text-white'
                : 'text-slate-400 hover:bg-white/10 hover:text-white'
            }`}
          >
            <IconGrid className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={handleCycleSnap}
            title={activeSnapOption.title}
            className="h-9 px-2.5 rounded-xl text-[11px] font-mono font-semibold text-slate-200 bg-white/5 hover:bg-white/10 border border-white/10 transition cursor-pointer whitespace-nowrap"
          >
            {activeSnapOption.label}
          </button>

          {/* Map Settings Popover */}
          <Popover.Root open={settingsOpen} onOpenChange={setSettingsOpen}>
            <Popover.Trigger asChild>
              <button
                type="button"
                className="h-9 px-3 rounded-xl flex items-center gap-1 text-[12px] font-semibold text-slate-200 bg-white/5 hover:bg-white/10 border border-white/10 transition cursor-pointer"
              >
                Map
                <IconChevronDown className="w-3.5 h-3.5 opacity-75" />
              </button>
            </Popover.Trigger>
            <Popover.Portal>
              <Popover.Content
                sideOffset={10}
                align="end"
                className="z-[60] w-72 hud-glass-strong rounded-xl p-4 shadow-2xl border border-white/15 text-slate-100 space-y-4"
              >
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                    Map Size (2F & 1F)
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="flex-1">
                      <span className="sr-only">Width</span>
                      <input
                        type="number"
                        min={MIN_MAP_WIDTH}
                        max={MAX_MAP_WIDTH}
                        value={widthInput}
                        onChange={(e) => setWidthInput(e.target.value)}
                        className="w-full h-9 rounded-xl bg-black/40 border border-white/15 px-2.5 text-[13px] font-mono text-white focus:outline-none focus:border-[var(--hud-accent)]"
                      />
                    </label>
                    <span className="text-slate-400 text-xs">×</span>
                    <label className="flex-1">
                      <span className="sr-only">Height</span>
                      <input
                        type="number"
                        min={MIN_MAP_HEIGHT}
                        max={MAX_MAP_HEIGHT}
                        value={heightInput}
                        onChange={(e) => setHeightInput(e.target.value)}
                        className="w-full h-9 rounded-xl bg-black/40 border border-white/15 px-2.5 text-[13px] font-mono text-white focus:outline-none focus:border-[var(--hud-accent)]"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={handleResize}
                      className="h-9 px-3 rounded-xl bg-[var(--hud-accent)] text-[var(--hud-accent-ink)] text-[12px] font-semibold hover:brightness-110 transition cursor-pointer"
                    >
                      Resize
                    </button>
                  </div>
                </div>

                <div className="h-px bg-white/10" />

                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                    Floor Actions ({activeFloor === 1 ? '2F Main' : '1F Atrium'})
                  </div>
                  <button
                    type="button"
                    onClick={handleClearFloorObjects}
                    className="w-full h-9 px-3 rounded-xl text-left text-[12px] font-medium text-slate-200 bg-white/5 hover:bg-white/10 transition cursor-pointer"
                  >
                    Clear Floor Objects & Zones
                  </button>
                  <button
                    type="button"
                    onClick={handleEmptyRoom}
                    className="w-full h-9 px-3 rounded-xl text-left text-[12px] font-medium text-slate-200 bg-white/5 hover:bg-white/10 transition cursor-pointer"
                  >
                    Replace with Empty Room Shell
                  </button>
                  {isSideBySide && (
                    <button
                      type="button"
                      onClick={handleRemoveLeftOldOffice}
                      className="w-full h-9 px-3 rounded-xl text-left text-[12px] font-medium text-amber-200 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/30 transition cursor-pointer"
                    >
                      Remove Left Old Office
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleBuildSideBySide}
                    className="w-full h-9 px-3 rounded-xl text-left text-[12px] font-medium text-sky-300 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-400/20 transition cursor-pointer"
                  >
                    {isSideBySide ? 'Reset Right New Wing' : 'Build Old + New Side-by-Side'}
                  </button>
                  {canResetDefault && (
                    <button
                      type="button"
                      onClick={() => void handleResetDefault()}
                      className="w-full h-9 px-3 rounded-xl text-left text-[12px] font-medium text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 border border-rose-400/20 transition cursor-pointer"
                    >
                      Reset Live Office to Default…
                    </button>
                  )}
                </div>
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>

          <div className="w-px h-6 bg-white/10 mx-0.5" />

          <button
            type="button"
            onClick={handleCancel}
            disabled={saving}
            className="h-9 px-3 rounded-xl text-[12px] font-semibold text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer"
          >
            Cancel
          </button>

          {isEditingPrimaryFloor && !isSideBySide && (
            <button
              type="button"
              onClick={() => void handleSave('auto')}
              disabled={saving}
              title="Publish beside Old Office"
              className="h-9 px-3 rounded-xl text-[12px] font-semibold text-sky-200 bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/30 transition cursor-pointer whitespace-nowrap"
            >
              Beside Old
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleSave('override')}
            disabled={saving}
            className="h-9 px-4 rounded-xl text-[12px] font-bold bg-emerald-400 text-emerald-950 hover:bg-emerald-300 disabled:opacity-50 shadow-sm transition cursor-pointer whitespace-nowrap"
          >
            {saving ? 'Saving…' : isSideBySide ? 'Publish' : 'Replace & Publish'}
          </button>
        </div>
      </div>

      {/* Left Collapsible Floating Glass Catalog Drawer */}
      {catalogOpen ? (
        <aside className="fixed left-4 top-[76px] bottom-[72px] w-[320px] z-20 hud-glass-strong rounded-xl shadow-2xl border border-white/12 flex flex-col overflow-hidden">
          {/* Header: Tabs + Collapse */}
          <div className="p-3 pb-2.5 border-b border-white/10 space-y-2.5 shrink-0">
            <div className="flex items-center gap-1.5">
              <div className="flex-1 flex items-center bg-black/35 rounded-xl p-0.5 border border-white/10">
                <button
                  type="button"
                  onClick={() => setCatalogTab('furniture')}
                  className={`flex-1 h-9 rounded-lg text-[12px] font-semibold transition cursor-pointer ${
                    catalogTab === 'furniture'
                      ? 'bg-[var(--hud-accent)] text-[var(--hud-accent-ink)] shadow-sm'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Furniture ({FURNITURE_CHOICES.length})
                </button>
                <button
                  type="button"
                  onClick={() => setCatalogTab('tiles')}
                  className={`flex-1 h-9 rounded-lg text-[12px] font-semibold transition cursor-pointer ${
                    catalogTab === 'tiles'
                      ? 'bg-[var(--hud-accent)] text-[var(--hud-accent-ink)] shadow-sm'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Tiles ({TILE_CHOICES.length})
                </button>
              </div>
              <button
                type="button"
                onClick={() => setCatalogOpen(false)}
                title="Collapse Catalog"
                className="h-9 w-9 rounded-xl flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M15 18l-6-6 6-6" />
                </svg>
              </button>
            </div>

            {/* Search Input */}
            <div className="relative">
              <IconSearch className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
                placeholder={catalogTab === 'furniture' ? 'Search furniture…' : 'Search tiles…'}
                className="w-full h-9 rounded-xl bg-black/35 border border-white/10 pl-8 pr-8 text-[12px] text-white placeholder:text-slate-500 focus:outline-none focus:border-[var(--hud-accent)]"
              />
              {catalogSearch && (
                <button
                  type="button"
                  onClick={() => setCatalogSearch('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  <IconClose className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Category Filter Chips */}
            <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
              {(catalogTab === 'furniture' ? FURNITURE_CAT_TABS : TILE_CAT_TABS).map((tab) => {
                const active =
                  catalogTab === 'furniture'
                    ? furnitureCat === tab.id
                    : tileCat === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      if (catalogTab === 'furniture') {
                        setFurnitureCat(tab.id as FurnitureCategory);
                      } else {
                        setTileCat(tab.id as TileCategory);
                      }
                    }}
                    className={`h-7 px-2.5 rounded-lg text-[11px] font-medium whitespace-nowrap transition cursor-pointer shrink-0 ${
                      active
                        ? 'bg-white/15 text-white border border-white/20'
                        : 'text-slate-400 hover:text-slate-200 hover:bg-white/5 border border-transparent'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Contextual Strip: Furniture Placement / Zone Creator / 1F Hint */}
          {mode === 'place_furniture' && (
            <div className="p-3 border-b border-white/10 bg-white/[0.03] flex items-center gap-3 shrink-0">
              <div className="w-12 h-12 rounded-xl bg-black/40 border border-white/10 flex items-center justify-center shrink-0">
                <img
                  src={placePreviewThumb}
                  alt={FURNITURE_SPECS[activeFurniture].label}
                  className="max-w-10 max-h-10"
                  style={{ imageRendering: 'pixelated' }}
                />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-[12px] font-semibold text-white truncate">
                  {FURNITURE_SPECS[activeFurniture].label}
                </div>
                <div className="flex items-center gap-1 mt-1.5">
                  {DIR_BUTTONS.map((d) => (
                    <button
                      key={d.dir}
                      type="button"
                      onClick={() => setPlaceDir(d.dir)}
                      className={`h-6 w-6 rounded-md text-[10px] font-bold transition cursor-pointer ${
                        placeDir === d.dir
                          ? 'bg-[var(--hud-accent)] text-[var(--hud-accent-ink)]'
                          : 'bg-white/10 text-slate-300 hover:bg-white/20'
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                  <span className="text-[10px] text-slate-400 ml-1">R rotate</span>
                </div>
              </div>
            </div>
          )}

          {mode === 'zone' && (
            <div className="p-3 border-b border-white/10 bg-white/[0.03] space-y-2.5 shrink-0">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                Zone Label ({activeFloor === 1 ? '2F' : '1F'})
              </div>
              <input
                type="text"
                value={zoneName}
                onChange={(e) => setZoneName(e.target.value)}
                placeholder="e.g. ATRIUM CAFE"
                maxLength={24}
                className="w-full h-9 rounded-xl bg-black/40 border border-white/15 px-3 text-[12px] text-white uppercase tracking-wide focus:outline-none focus:border-[var(--hud-accent)]"
              />
              <RgbColorWheel value={zoneColor} onChange={setZoneColor} />
              <div className="text-[10px] text-slate-400">
                Click map to place · Right-click label to delete
              </div>
            </div>
          )}

          {activeFloor === 0 && catalogTab === 'tiles' && (
            <div className="mx-3 mt-2.5 px-2.5 py-2 rounded-xl bg-sky-500/12 border border-sky-400/25 text-[11px] text-sky-200 leading-snug shrink-0">
              Editing <b>1F Atrium</b>. Dashed cyan outline shows the open <b>2F skylight</b> above.
            </div>
          )}

          {/* 2-Column Catalog Grid */}
          <div className="flex-1 overflow-y-auto p-3">
            {catalogTab === 'furniture' ? (
              filteredFurniture.length > 0 ? (
                <div className="grid grid-cols-2 gap-2">
                  {filteredFurniture.map((ft) => {
                    const spec = FURNITURE_SPECS[ft];
                    const selected = mode === 'place_furniture' && activeFurniture === ft;
                    return (
                      <button
                        key={ft}
                        type="button"
                        draggable={!preview25D}
                        onDragStart={(e) => {
                          const payload: CatalogDragPayload = {
                            kind: 'furniture',
                            furniture: ft,
                            dir: ft === 'chair' ? 'up' : 'down',
                          };
                          setCatalogDrag(payload);
                          setActiveFurniture(ft);
                          setPlaceDir(payload.dir);
                          e.dataTransfer.setData('application/x-vo-catalog', JSON.stringify(payload));
                          e.dataTransfer.effectAllowed = 'copy';
                        }}
                        onDragEnd={() => setCatalogDrag(null)}
                        onClick={() => {
                          setActiveFurniture(ft);
                          setPlaceDir(ft === 'chair' ? 'up' : 'down');
                          setMode('place_furniture');
                          soundEngine.playSfx('uiClick');
                        }}
                        className={`p-2.5 rounded-xl border text-left flex flex-col items-center gap-1.5 transition cursor-pointer ${
                          selected
                            ? 'bg-[var(--hud-accent-soft)] border-[var(--hud-accent)] text-white shadow-sm'
                            : 'bg-white/[0.04] border-white/10 hover:bg-white/[0.09] hover:border-white/20 text-slate-200'
                        }`}
                      >
                        <div className="w-12 h-12 rounded-lg bg-black/35 flex items-center justify-center">
                          <img
                            src={furnitureThumbs[ft]}
                            alt={spec.label}
                            className="max-w-11 max-h-11 pointer-events-none"
                            style={{ imageRendering: 'pixelated' }}
                          />
                        </div>
                        <span className="text-[11px] font-medium leading-tight text-center line-clamp-1 w-full">
                          {spec.label}
                        </span>
                        <span className="text-[10px] font-mono text-slate-400">
                          {spec.w}×{spec.h}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="py-12 text-center text-[12px] text-slate-400">
                  No furniture matches “{catalogSearch}”
                </div>
              )
            ) : filteredTiles.length > 0 ? (
              <div className="grid grid-cols-2 gap-2">
                {filteredTiles.map((t) => {
                  const selected = isTileTool && activeTile === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      draggable={!preview25D}
                      onDragStart={(e) => {
                        const payload: CatalogDragPayload = { kind: 'tile', tile: t.id };
                        setCatalogDrag(payload);
                        setActiveTile(t.id);
                        e.dataTransfer.setData('application/x-vo-catalog', JSON.stringify(payload));
                        e.dataTransfer.effectAllowed = 'copy';
                      }}
                      onDragEnd={() => setCatalogDrag(null)}
                      onClick={() => {
                        setActiveTile(t.id);
                        if (!isTileTool) setMode('brush');
                        soundEngine.playSfx('uiClick');
                      }}
                      className={`p-2.5 rounded-xl border text-left flex flex-col items-center gap-1.5 transition cursor-pointer ${
                        selected
                          ? 'bg-[var(--hud-accent-soft)] border-[var(--hud-accent)] text-white shadow-sm'
                          : 'bg-white/[0.04] border-white/10 hover:bg-white/[0.09] hover:border-white/20 text-slate-200'
                      }`}
                    >
                      <div className="w-12 h-12 rounded-lg bg-black/35 flex items-center justify-center overflow-hidden">
                        <img
                          src={tileThumbs[t.id]}
                          alt={t.label}
                          className="w-11 h-11 pointer-events-none"
                          style={{ imageRendering: 'pixelated' }}
                        />
                      </div>
                      <span className="text-[11px] font-medium leading-tight text-center line-clamp-1 w-full">
                        {t.label}
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="py-12 text-center text-[12px] text-slate-400">
                No tiles match “{catalogSearch}”
              </div>
            )}
          </div>
        </aside>
      ) : (
        <button
          type="button"
          onClick={() => setCatalogOpen(true)}
          className="fixed left-4 top-[76px] z-20 h-11 px-4 rounded-xl hud-glass-strong shadow-2xl border border-white/12 flex items-center gap-2 text-[13px] font-semibold text-white hover:bg-white/10 transition cursor-pointer"
        >
          <IconGrid className="w-4 h-4 text-[var(--hud-accent)]" />
          Catalog
        </button>
      )}

      {/* Right Floating Contextual Inspector (appears only when 1+ objects selected) */}
      {selectedItems.length > 0 && !preview25D && (
        <aside className="fixed right-4 top-[76px] w-[260px] z-20 hud-glass-strong rounded-xl p-3.5 shadow-2xl border border-white/12 space-y-3">
          {selectedItem ? (
            <>
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-black/40 border border-white/10 flex items-center justify-center shrink-0">
                  <img
                    src={getFurnitureThumbUrl(
                      selectedItem.type,
                      selectedItem.dir ?? (selectedItem.type === 'chair' ? 'up' : 'down')
                    )}
                    alt={FURNITURE_SPECS[selectedItem.type].label}
                    className="max-w-10 max-h-10"
                    style={{ imageRendering: 'pixelated' }}
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] font-semibold text-white truncate">
                    {FURNITURE_SPECS[selectedItem.type].label}
                  </div>
                  <div className="flex items-center gap-1.5 mt-0.5 text-[11px] font-mono text-slate-400">
                    <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 font-semibold">
                      {activeFloor === 1 ? '2F' : '1F'}
                    </span>
                    <span>
                      ({selectedItem.x.toFixed(selectedItem.x % 1 === 0 ? 0 : 1)},{' '}
                      {selectedItem.y.toFixed(selectedItem.y % 1 === 0 ? 0 : 1)})
                    </span>
                    <span>
                      · {selectedItem.w}×{selectedItem.h}
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
                  Facing
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {DIR_BUTTONS.map((d) => {
                    const curDir = selectedItem.dir ?? (selectedItem.type === 'chair' ? 'up' : 'down');
                    return (
                      <button
                        key={d.dir}
                        type="button"
                        onClick={() => handleSetSelectedDir(d.dir)}
                        className={`h-8 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                          curDir === d.dir
                            ? 'bg-[var(--hud-accent)] text-[var(--hud-accent-ink)]'
                            : 'bg-white/5 text-slate-300 hover:bg-white/15 border border-white/10'
                        }`}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleRotateAction()}
                  className="h-9 rounded-xl bg-white/8 hover:bg-white/15 text-[12px] font-medium text-white transition cursor-pointer"
                >
                  Rotate (R)
                </button>
                <button
                  type="button"
                  onClick={handleDuplicateSelected}
                  className="h-9 rounded-xl bg-white/8 hover:bg-white/15 text-[12px] font-medium text-white transition cursor-pointer"
                >
                  Clone (⌘D)
                </button>
                <button
                  type="button"
                  onClick={handleAlignSelectedToTile}
                  className="h-9 rounded-xl bg-white/8 hover:bg-white/15 text-[12px] font-medium text-white transition cursor-pointer"
                >
                  Align Grid
                </button>
                <button
                  type="button"
                  onClick={handleDeleteSelected}
                  className="h-9 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/25 text-[12px] font-medium text-rose-300 transition cursor-pointer"
                >
                  Delete
                </button>
              </div>

              {selectedItem.type === 'signboard' && (() => {
                const sb = normalizeSignboardConfig(selectedItem.meta?.signboard);
                return (
                  <div className="pt-2 border-t border-white/10 space-y-2">
                    <div className="rounded-lg bg-black/35 border border-white/10 p-2.5 space-y-1">
                      <div className="text-[11px] font-semibold text-white truncate">
                        {sb.text || '(Empty signboard)'}
                      </div>
                      <div className="text-[10px] font-mono text-slate-400 capitalize">
                        {sb.widthTiles}t × {sb.heightPx}px · {sb.boardStyle} · {sb.fontFamily} {sb.fontSize}px
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEditingSignboardId(selectedItem.id)}
                      className="w-full h-9 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-emerald-950 font-pixel text-[10px] font-bold cursor-pointer transition"
                    >
                      CUSTOMIZE SIGNBOARD
                    </button>
                  </div>
                );
              })()}
            </>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[13px] font-semibold text-white">
                    {selectedItems.length} items selected
                  </div>
                  <div className="text-[11px] text-slate-400">
                    On {activeFloor === 1 ? '2F Main' : '1F Atrium'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelection([])}
                  className="h-7 px-2 rounded-lg text-[11px] text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
                >
                  Clear
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={handleDuplicateSelected}
                  className="h-9 rounded-xl bg-white/8 hover:bg-white/15 text-[12px] font-medium text-white transition cursor-pointer"
                >
                  Clone All
                </button>
                <button
                  type="button"
                  onClick={handleAlignSelectedToTile}
                  className="h-9 rounded-xl bg-white/8 hover:bg-white/15 text-[12px] font-medium text-white transition cursor-pointer"
                >
                  Align All
                </button>
                <button
                  type="button"
                  onClick={() => handleRotateAction()}
                  className="h-9 rounded-xl bg-white/8 hover:bg-white/15 text-[12px] font-medium text-white transition cursor-pointer"
                >
                  Rotate All
                </button>
                <button
                  type="button"
                  onClick={handleDeleteSelected}
                  className="h-9 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/25 text-[12px] font-medium text-rose-300 transition cursor-pointer"
                >
                  Delete All
                </button>
              </div>
            </>
          )}
        </aside>
      )}

      {/* Status Toast Pill */}
      {statusMsg && (
        <div className="fixed top-[76px] left-1/2 -translate-x-1/2 z-40 pointer-events-none">
          <div className="hud-glass-strong rounded-lg px-4 py-1.5 text-[12px] font-semibold text-white shadow-xl border border-white/15">
            {statusMsg}
          </div>
        </div>
      )}

      {/* Bottom-Left Telemetry Pill */}
      <div className="fixed bottom-4 left-4 z-20 pointer-events-none">
        <div className="hud-glass rounded-xl px-3.5 py-2 shadow-xl border border-white/10 flex items-center gap-3 text-[12px] font-mono text-slate-300">
          <span className="px-1.5 py-0.5 rounded-md bg-sky-500/20 text-sky-300 font-bold">
            {activeFloor === 1 ? '2F' : '1F'}
          </span>
          <span>
            ({cursorReadout.tx}, {cursorReadout.ty})
          </span>
          <span className="text-slate-500">·</span>
          <span>
            {draft.width}×{draft.height}
          </span>
          <span className="text-slate-500">·</span>
          <span>{activeFloorView.furniture.length} obj</span>
          <span className="hidden md:inline text-slate-500">·</span>
          <span className="hidden md:inline text-slate-400 font-sans text-[11px]">
            Space+Drag pan · Right-click erase · Alt flip snap
          </span>
        </div>
      </div>

      {/* Bottom-Right Zoom Pill */}
      <div className="fixed bottom-4 right-4 z-20 pointer-events-auto hud-glass-strong rounded-xl p-1 shadow-xl border border-white/12 flex items-center gap-1">
        <button
          type="button"
          onClick={() => handleZoomStep(-1)}
          disabled={zoomIndex === 0}
          title="Zoom out"
          className="h-9 w-9 rounded-lg flex items-center justify-center text-slate-200 hover:bg-white/10 disabled:opacity-35 transition cursor-pointer"
        >
          <IconMinus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => fitView()}
          title="Click to fit map"
          className="h-9 min-w-[56px] px-2 rounded-lg text-[12px] font-mono font-semibold text-white hover:bg-white/10 transition cursor-pointer"
        >
          {zoomLabel}
        </button>
        <button
          type="button"
          onClick={() => handleZoomStep(1)}
          disabled={zoomIndex === ZOOM_STEPS.length - 1}
          title="Zoom in"
          className="h-9 w-9 rounded-lg flex items-center justify-center text-slate-200 hover:bg-white/10 disabled:opacity-35 transition cursor-pointer"
        >
          <IconPlus className="w-4 h-4" />
        </button>
        <div className="w-px h-5 bg-white/10 mx-0.5" />
        <button
          type="button"
          onClick={() => fitView()}
          title="Fit map to screen"
          className="h-9 px-2.5 rounded-lg flex items-center gap-1.5 text-[12px] font-medium text-slate-200 hover:bg-white/10 transition cursor-pointer"
        >
          <IconFit className="w-3.5 h-3.5" />
          Fit
        </button>
      </div>

      {editingSignboardId && (() => {
        const target = activeFloorView.furniture.find(
          (f) => f.id === editingSignboardId && f.type === 'signboard'
        );
        if (!target) return null;
        return (
          <SignboardEditorModal
            initialConfig={target.meta?.signboard}
            onSave={(nextCfg: SignboardConfig) => {
              const floor = activeFloorRef.current;
              const nextLayout = applyFloorEdit(draftRef.current, floor, (view) => {
                const nextView = cloneLayout(view);
                const found = nextView.furniture.find((f) => f.id === target.id);
                if (found) {
                  const fp = getSignboardFootprint(nextCfg, found.dir);
                  found.meta = { ...found.meta, signboard: nextCfg };
                  found.w = fp.w;
                  found.h = fp.h;
                  found.x = Math.max(0, Math.min(nextView.width - fp.w, found.x));
                  found.y = Math.max(0, Math.min(nextView.height - fp.h, found.y));
                }
                return nextView;
              });
              commitLayout(nextLayout);
              soundEngine.playSfx('uiClick');
              flashStatus('Updated signboard');
            }}
            onClose={() => setEditingSignboardId(null)}
          />
        );
      })()}
    </div>
  );
};
