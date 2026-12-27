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
  addFloorToLayout,
  deleteFloorFromLayout,
  duplicateFloorInLayout,
  getFloorAsLayout,
  getLayoutFloors,
  MAX_FLOORS,
  MAX_TOTAL_TILES,
  pasteSelectionIntoFloor,
  renameFloorInLayout,
  reorderFloorInLayout,
  replaceFloorInLayout,
} from '../engine/floorUtils';
import {
  applyFloodFill,
  applyPrefabStamp,
  applyTileList,
  applyTileRectFill,
  applyWallBox,
  clampMapDimensions,
  createBlankOfficeShell,
  createPlacedFurniture,
  DEFAULT_EDITOR_LAYERS,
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
  PREFAB_STAMPS,
  resizeOfficeLayout,
  rotateTileOrientation,
  snapTileCoord,
  validateImportedLayout,
  type EditorLayerVisibility,
  type PrefabStampId,
} from '../engine/mapEditorUtils';
import { isBaseTileBlocking, isTileSolid } from '../engine/pathfinding';
import { renderOfficeScene, type EditorPreview } from '../engine/renderer';
import type { Direction } from '../types/avatar';
import {
  TILE_SIZE,
  type DeskAssignment,
  type DeskCustomization,
  type FloorTheme,
  type FurnitureItem,
  type FurnitureType,
  type LightingMode,
  type OfficeFloor,
  type OfficeLayout,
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
  | 'fill'
  | 'eyedropper'
  | 'place_furniture'
  | 'place_prefab'
  | 'rotate'
  | 'delete'
  | 'spawn'
  | 'zone';

type NewFloorTheme = 'office' | 'rooftop' | 'arcade';

interface MapEditorStudioProps {
  initialLayout: OfficeLayout;
  initialFloorId?: string;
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

const MODE_BUTTONS: { id: StudioMode; label: string; keyHint: string; title: string }[] = [
  { id: 'select', label: 'SELECT', keyHint: 'V', title: 'Select / Move / Box-Select (V)' },
  { id: 'brush', label: 'BRUSH', keyHint: 'B', title: 'Paint tiles (B)' },
  { id: 'rect_fill', label: 'RECT', keyHint: 'G', title: 'Rectangle tile fill (G)' },
  { id: 'wall_box', label: 'WALL', keyHint: 'W', title: 'Rectangle wall box (W)' },
  { id: 'fill', label: 'FILL', keyHint: 'F', title: 'Flood fill contiguous tiles (F)' },
  { id: 'eyedropper', label: 'PICK', keyHint: 'I', title: 'Eyedropper: pick tile or furniture (I)' },
  { id: 'rotate', label: 'ROTATE', keyHint: 'R', title: 'Rotate object or tile 90° (R)' },
  { id: 'delete', label: 'DELETE', keyHint: 'X', title: 'Delete objects or zones (X)' },
  { id: 'spawn', label: 'SPAWN', keyHint: '', title: 'Move floor spawn point' },
  { id: 'zone', label: 'ZONE', keyHint: '', title: 'Place a zone label' },
];

const DIR_BUTTONS: { dir: Direction; label: string }[] = [
  { dir: 'down', label: '↓ S' },
  { dir: 'left', label: '← W' },
  { dir: 'up', label: '↑ N' },
  { dir: 'right', label: '→ E' },
];

const LAYER_ITEMS: ReadonlyArray<{ key: keyof EditorLayerVisibility; label: string }> = [
  { key: 'floor', label: 'Floor' },
  { key: 'walls', label: 'Walls' },
  { key: 'rugs', label: 'Rugs' },
  { key: 'furniture', label: 'Furniture' },
  { key: 'zones', label: 'Zones' },
  { key: 'collision', label: 'Collision Overlay' },
  { key: 'chairLinks', label: 'Chair Links' },
];

const FLOOR_THEME_OPTIONS: ReadonlyArray<{ id: NewFloorTheme; label: string; dot: string }> = [
  { id: 'office', label: 'Office', dot: 'bg-sky-400' },
  { id: 'rooftop', label: 'Rooftop', dot: 'bg-emerald-400' },
  { id: 'arcade', label: 'Arcade', dot: 'bg-pink-400' },
];

const FLOOR_THEME_DOT: Record<FloorTheme, string> = {
  office: 'bg-sky-400',
  rooftop: 'bg-emerald-400',
  arcade: 'bg-pink-400',
  custom: 'bg-amber-400',
};

function isTextInputTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || target.isContentEditable;
}

function parseDimInput(raw: string, fallback: number): number {
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function isRugLayerItem(type: FurnitureType): boolean {
  return type === 'rug_lounge' || type === 'rug_entry' || type === 'yoga_mat';
}

function isFurnitureItemVisible(item: FurnitureItem, layers: EditorLayerVisibility): boolean {
  return isRugLayerItem(item.type) ? layers.rugs : layers.furniture;
}

function findVisibleTopFurnitureAt(
  layout: OfficeLayout,
  fx: number,
  fy: number,
  layers: EditorLayerVisibility
): FurnitureItem | null {
  if (!layers.furniture && !layers.rugs) return null;
  if (layers.furniture && layers.rugs) return findTopFurnitureAt(layout, fx, fy);
  const filtered: OfficeLayout = {
    ...layout,
    furniture: layout.furniture.filter((f) => isFurnitureItemVisible(f, layers)),
  };
  return findTopFurnitureAt(filtered, fx, fy);
}

function normalizeToV2Layout(raw: OfficeLayout): OfficeLayout {
  const cloned = cloneLayout(raw);
  const floors = getLayoutFloors(cloned);
  const primary = floors[0];
  return {
    schemaVersion: 2,
    defaultFloorId:
      cloned.defaultFloorId && floors.some((f) => f.id === cloned.defaultFloorId)
        ? cloned.defaultFloorId
        : primary.id,
    floors,
    width: primary.width,
    height: primary.height,
    tiles: primary.tiles,
    furniture: primary.furniture,
    zones: primary.zones,
    spawn: primary.spawn,
  };
}

function resolveFloorId(layout: OfficeLayout, preferredId?: string): string {
  const floors = getLayoutFloors(layout);
  if (preferredId && floors.some((f) => f.id === preferredId)) return preferredId;
  if (layout.defaultFloorId && floors.some((f) => f.id === layout.defaultFloorId)) {
    return layout.defaultFloorId;
  }
  return floors[0].id;
}

function isWallTile(tile: TileType): boolean {
  return (
    tile.startsWith('wall_') ||
    tile.startsWith('divider_') ||
    tile.startsWith('glass_wall') ||
    tile === 'window' ||
    tile === 'window_side' ||
    tile === 'railing' ||
    tile === 'railing_v'
  );
}

const PrefabMiniPreview: React.FC<{ id: PrefabStampId }> = ({ id }) => {
  if (id === 'desk_cluster_4') {
    return (
      <div className="w-12 h-9 rounded border border-sky-400/50 bg-[#1e3a5f] p-1 grid grid-cols-2 grid-rows-2 gap-1 shrink-0">
        <div className="rounded-sm bg-amber-300/85 border border-slate-900/40" />
        <div className="rounded-sm bg-amber-300/85 border border-slate-900/40" />
        <div className="rounded-sm bg-amber-300/85 border border-slate-900/40" />
        <div className="rounded-sm bg-amber-300/85 border border-slate-900/40" />
      </div>
    );
  }
  if (id === 'meeting_pod') {
    return (
      <div className="w-12 h-9 rounded border border-amber-400/50 bg-[#4b3822] relative shrink-0 overflow-hidden">
        <div className="absolute top-1 left-3 right-3 h-1 rounded-sm bg-slate-100/90" />
        <div className="absolute top-3 left-2.5 right-2.5 bottom-2 rounded-sm bg-amber-500/80 border border-amber-200/70" />
      </div>
    );
  }
  if (id === 'kitchenette') {
    return (
      <div className="w-12 h-9 rounded border border-orange-400/50 bg-[#3a332e] relative shrink-0">
        <div className="absolute top-1 left-1 right-1 h-2 rounded-sm bg-orange-200/80" />
        <div className="absolute bottom-1.5 left-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-amber-300/85" />
      </div>
    );
  }
  if (id === 'lounge_corner') {
    return (
      <div className="w-12 h-9 rounded border border-indigo-400/50 bg-[#2b2640] relative shrink-0">
        <div className="absolute inset-1.5 rounded-sm bg-indigo-500/35 border border-indigo-300/40" />
        <div className="absolute top-1 left-2 right-2 h-2 rounded-sm bg-sky-300/85" />
        <div className="absolute bottom-2 left-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-amber-200/85" />
      </div>
    );
  }
  return (
    <div className="w-12 h-9 rounded border border-pink-400/60 bg-[#1a1033] relative shrink-0">
      <div className="absolute top-1 left-1 right-1 flex gap-0.5">
        <span className="h-2.5 flex-1 rounded-sm bg-cyan-400/90" />
        <span className="h-2.5 flex-1 rounded-sm bg-pink-400/90" />
        <span className="h-2.5 flex-1 rounded-sm bg-violet-400/90" />
        <span className="h-2.5 flex-1 rounded-sm bg-emerald-400/90" />
      </div>
      <div className="absolute bottom-1 left-2.5 right-3 h-2 rounded-sm bg-fuchsia-300/80" />
    </div>
  );
};

export const MapEditorStudio: React.FC<MapEditorStudioProps> = ({
  initialLayout,
  initialFloorId,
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
  const [initState] = useState(() => {
    const full = normalizeToV2Layout(initialLayout);
    const floorId = resolveFloorId(full, initialFloorId);
    const floorView = getFloorAsLayout(full, floorId);
    return { full, floorId, floorView };
  });

  const [draftFull, setDraftFull] = useState<OfficeLayout>(initState.full);
  const [activeFloorId, setActiveFloorId] = useState<string>(initState.floorId);
  const [undoStack, setUndoStack] = useState<OfficeLayout[]>([]);
  const [redoStack, setRedoStack] = useState<OfficeLayout[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const [mode, setMode] = useState<StudioMode>('select');
  const [activeTile, setActiveTile] = useState<TileType>('floor_wood');
  const [activeFurniture, setActiveFurniture] = useState<FurnitureType>('desk_slot');
  const [activePrefab, setActivePrefab] = useState<PrefabStampId>('desk_cluster_4');
  const [placeDir, setPlaceDir] = useState<Direction>('down');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [snapPx, setSnapPx] = useState<number>(1);
  const [catalogTab, setCatalogTab] = useState<'furniture' | 'tiles' | 'prefabs'>('furniture');
  const [showGrid, setShowGrid] = useState(true);
  const [preview25D, setPreview25D] = useState(false);
  const [zoomIndex, setZoomIndex] = useState(0);
  const [editorLayers, setEditorLayers] = useState<EditorLayerVisibility>(() => ({
    ...DEFAULT_EDITOR_LAYERS,
  }));
  const [layersOpen, setLayersOpen] = useState(false);
  const [layersPopoverPos, setLayersPopoverPos] = useState<{ top: number; right: number } | null>(
    null
  );

  // Floor Manager inline popovers
  const [addFloorOpen, setAddFloorOpen] = useState(false);
  const [newFloorName, setNewFloorName] = useState('');
  const [newFloorTheme, setNewFloorTheme] = useState<NewFloorTheme>('office');
  const [renameFloorOpen, setRenameFloorOpen] = useState(false);
  const [renameFloorName, setRenameFloorName] = useState('');
  const [renameFloorShort, setRenameFloorShort] = useState('');

  // Cross-floor clipboard
  const clipboardRef = useRef<{
    items: FurnitureItem[];
    sourceFloorId: string;
    lastPasteFloorId: string;
    pasteCount: number;
  }>({
    items: [],
    sourceFloorId: '',
    lastPasteFloorId: '',
    pasteCount: 0,
  });
  const [clipboardCount, setClipboardCount] = useState(0);
  const [catalogQuery, setCatalogQuery] = useState('');

  const [widthInput, setWidthInput] = useState(String(initState.floorView.width));
  const [heightInput, setHeightInput] = useState(String(initState.floorView.height));
  const [zoneName, setZoneName] = useState('QUIET ZONE');
  const [zoneColor, setZoneColor] = useState('#38bdf8');
  const [catalogDrag, setCatalogDrag] = useState<CatalogDragPayload | null>(null);
  const [cursorReadout, setCursorReadout] = useState<{
    tx: number;
    ty: number;
    px: number;
    py: number;
  }>({ tx: 0, ty: 0, px: 0, py: 0 });

  // Derived multi-floor views
  const floors = useMemo(() => getLayoutFloors(draftFull), [draftFull]);
  const activeFloorIndex = useMemo(() => {
    const idx = floors.findIndex((f) => f.id === activeFloorId);
    return idx >= 0 ? idx : 0;
  }, [floors, activeFloorId]);
  const activeFloor = floors[activeFloorIndex] ?? floors[0];
  const draft = useMemo(
    () => getFloorAsLayout(draftFull, activeFloor.id),
    [draftFull, activeFloor.id]
  );
  const totalTilesUsed = useMemo(
    () => floors.reduce((sum, f) => sum + f.width * f.height, 0),
    [floors]
  );
  const tileBudgetWarning = totalTilesUsed > MAX_TOTAL_TILES * 0.8;

  // Live refs for 60fps canvas loop & event handlers
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const floatingBarRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const layersWrapRef = useRef<HTMLDivElement | null>(null);
  const floorBarWrapRef = useRef<HTMLDivElement | null>(null);

  const draftFullRef = useRef<OfficeLayout>(draftFull);
  draftFullRef.current = draftFull;
  const activeFloorIdRef = useRef<string>(activeFloor.id);
  activeFloorIdRef.current = activeFloor.id;
  const draftRef = useRef<OfficeLayout>(draft);
  draftRef.current = draft;

  const undoRef = useRef<OfficeLayout[]>(undoStack);
  undoRef.current = undoStack;
  const redoRef = useRef<OfficeLayout[]>(redoStack);
  redoRef.current = redoStack;
  const cleanUndoIndexRef = useRef<number | null>(0);
  const savingRef = useRef<boolean>(false);
  const modeRef = useRef<StudioMode>(mode);
  modeRef.current = mode;
  const activeTileRef = useRef<TileType>(activeTile);
  activeTileRef.current = activeTile;
  const activeFurnitureRef = useRef<FurnitureType>(activeFurniture);
  activeFurnitureRef.current = activeFurniture;
  const activePrefabRef = useRef<PrefabStampId>(activePrefab);
  activePrefabRef.current = activePrefab;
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
  const editorLayersRef = useRef<EditorLayerVisibility>(editorLayers);
  editorLayersRef.current = editorLayers;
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
    x: (initState.floorView.width * TILE_SIZE) / 2,
    y: (initState.floorView.height * TILE_SIZE) / 2,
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
    const t = window.setTimeout(() => setStatusMsg(null), 2800);
    return () => window.clearTimeout(t);
  }, [statusMsg]);

  // Close popovers on outside click
  useEffect(() => {
    if (!layersOpen && !addFloorOpen && !renameFloorOpen) return;
    const onDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (layersOpen && layersWrapRef.current && !layersWrapRef.current.contains(target)) {
        setLayersOpen(false);
      }
      if (
        (addFloorOpen || renameFloorOpen) &&
        floorBarWrapRef.current &&
        !floorBarWrapRef.current.contains(target)
      ) {
        setAddFloorOpen(false);
        setRenameFloorOpen(false);
      }
    };
    const onResize = () => {
      if (layersOpen) setLayersOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('resize', onResize);
    };
  }, [layersOpen, addFloorOpen, renameFloorOpen]);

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

  const normalizedQuery = catalogQuery.trim().toLowerCase();
  const filteredFurniture = useMemo(() => {
    if (!normalizedQuery) return FURNITURE_CHOICES;
    return FURNITURE_CHOICES.filter(
      (ft) =>
        FURNITURE_SPECS[ft].label.toLowerCase().includes(normalizedQuery) ||
        ft.toLowerCase().includes(normalizedQuery)
    );
  }, [normalizedQuery]);
  const filteredTiles = useMemo(() => {
    if (!normalizedQuery) return TILE_CHOICES;
    return TILE_CHOICES.filter(
      (t) =>
        t.label.toLowerCase().includes(normalizedQuery) ||
        t.id.toLowerCase().includes(normalizedQuery)
    );
  }, [normalizedQuery]);
  const filteredPrefabs = useMemo(() => {
    if (!normalizedQuery) return PREFAB_STAMPS;
    return PREFAB_STAMPS.filter(
      (s) =>
        s.label.toLowerCase().includes(normalizedQuery) ||
        s.desc.toLowerCase().includes(normalizedQuery) ||
        s.id.toLowerCase().includes(normalizedQuery)
    );
  }, [normalizedQuery]);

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
      const hit = findVisibleTopFurnitureAt(layout, fx, fy, editorLayersRef.current);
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
      if (editorLayersRef.current.zones) {
        const zIdx = layout.zones.findIndex(
          (z) => Math.abs(z.x - tx) <= 1 && Math.abs(z.y - ty) <= 1
        );
        if (zIdx >= 0) {
          const next = cloneLayout(layout);
          const [removed] = next.zones.splice(zIdx, 1);
          return { next, removedLabel: `zone "${removed.label}"` };
        }
      }
      return null;
    },
    []
  );

  const pushUndoSnapshot = useCallback((snapshotFull: OfficeLayout) => {
    const prevLen = undoRef.current.length;
    const nextUndo = [...undoRef.current, snapshotFull];
    const trimmedCount = Math.max(0, nextUndo.length - MAX_UNDO);
    const trimmed = trimmedCount > 0 ? nextUndo.slice(trimmedCount) : nextUndo;
    if (cleanUndoIndexRef.current !== null) {
      if (cleanUndoIndexRef.current > prevLen) {
        cleanUndoIndexRef.current = null;
      } else {
        const shifted = cleanUndoIndexRef.current - trimmedCount;
        cleanUndoIndexRef.current = shifted >= 0 ? shifted : null;
      }
    }
    undoRef.current = trimmed;
    redoRef.current = [];
    setUndoStack(trimmed);
    setRedoStack([]);
    setDirty(cleanUndoIndexRef.current !== trimmed.length);
  }, []);

  const previewFloorView = useCallback((nextFloorView: OfficeLayout) => {
    const nextFull = replaceFloorInLayout(
      draftFullRef.current,
      activeFloorIdRef.current,
      nextFloorView
    );
    draftFullRef.current = nextFull;
    draftRef.current = getFloorAsLayout(nextFull, activeFloorIdRef.current);
    setDraftFull(nextFull);
  }, []);

  const commitFullLayout = useCallback(
    (nextFullRaw: OfficeLayout, nextFloorId?: string, markDirty = true) => {
      const prevFull = draftFullRef.current;
      const nextFull = normalizeToV2Layout(nextFullRaw);
      const resolvedFloorId = resolveFloorId(nextFull, nextFloorId ?? activeFloorIdRef.current);
      const prevLen = undoRef.current.length;
      const nextUndo = [...undoRef.current, cloneLayout(prevFull)];
      const trimmedCount = Math.max(0, nextUndo.length - MAX_UNDO);
      const trimmed = trimmedCount > 0 ? nextUndo.slice(trimmedCount) : nextUndo;
      if (cleanUndoIndexRef.current !== null) {
        if (cleanUndoIndexRef.current > prevLen) {
          cleanUndoIndexRef.current = null;
        } else {
          const shifted = cleanUndoIndexRef.current - trimmedCount;
          cleanUndoIndexRef.current = shifted >= 0 ? shifted : null;
        }
      }
      undoRef.current = trimmed;
      redoRef.current = [];
      setUndoStack(trimmed);
      setRedoStack([]);
      draftFullRef.current = nextFull;
      activeFloorIdRef.current = resolvedFloorId;
      draftRef.current = getFloorAsLayout(nextFull, resolvedFloorId);
      setDraftFull(nextFull);
      setActiveFloorId(resolvedFloorId);
      if (markDirty) setDirty(cleanUndoIndexRef.current !== trimmed.length);
      return { nextFull, resolvedFloorId };
    },
    []
  );

  const commitFloorView = useCallback(
    (nextFloorView: OfficeLayout, markDirty = true) => {
      const nextFull = replaceFloorInLayout(
        draftFullRef.current,
        activeFloorIdRef.current,
        nextFloorView
      );
      commitFullLayout(nextFull, activeFloorIdRef.current, markDirty);
    },
    [commitFullLayout]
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
      rect.height
    );
    setZoomIndex(idx);
  }, []);

  const switchEditorFloor = useCallback(
    (nextFloorId: string, fullOverride?: OfficeLayout) => {
      const targetFull = fullOverride ?? draftFullRef.current;
      const resolvedId = resolveFloorId(targetFull, nextFloorId);
      const floorView = getFloorAsLayout(targetFull, resolvedId);
      dragStateRef.current = null;
      rectPreviewRef.current = null;
      marqueeRectRef.current = null;
      setCatalogDrag(null);
      setSelection([]);
      setAddFloorOpen(false);
      setRenameFloorOpen(false);
      activeFloorIdRef.current = resolvedId;
      draftRef.current = floorView;
      setActiveFloorId(resolvedId);
      setWidthInput(String(floorView.width));
      setHeightInput(String(floorView.height));
      fitView(floorView);
    },
    [fitView, setSelection]
  );

  // Sync camera mode when 2D / 2.5D preview toggled
  useEffect(() => {
    cameraRef.current.viewMode = preview25D ? '2.5d' : '2d';
    const el = containerRef.current;
    if (el) {
      const rect = el.getBoundingClientRect();
      const targetCam: CameraState = preview25D
        ? { ...cameraRef.current, yaw: cameraRef.current.yawTarget, squash: 0.7 }
        : { ...cameraRef.current, yaw: 0, squash: 1 };
      cameraRef.current.baseScale = computeFitScale(
        targetCam,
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
    const previousFull = stack[stack.length - 1];
    const currentFull = draftFullRef.current;
    const nextUndo = stack.slice(0, -1);
    const nextRedo = [...redoRef.current, cloneLayout(currentFull)];
    undoRef.current = nextUndo;
    redoRef.current = nextRedo;
    setUndoStack(nextUndo);
    setRedoStack(nextRedo);
    dragStateRef.current = null;
    rectPreviewRef.current = null;
    marqueeRectRef.current = null;
    setAddFloorOpen(false);
    setRenameFloorOpen(false);
    const prevFloorId = activeFloorIdRef.current;
    const prevFloorW = draftRef.current.width;
    const prevFloorH = draftRef.current.height;
    const resolvedFloorId = resolveFloorId(previousFull, prevFloorId);
    const previousView = getFloorAsLayout(previousFull, resolvedFloorId);
    draftFullRef.current = previousFull;
    activeFloorIdRef.current = resolvedFloorId;
    draftRef.current = previousView;
    setDraftFull(previousFull);
    setActiveFloorId(resolvedFloorId);
    setWidthInput(String(previousView.width));
    setHeightInput(String(previousView.height));
    if (resolvedFloorId !== prevFloorId) {
      setSelection([]);
      fitView(previousView);
    } else {
      const prevIds = selectedIdsRef.current;
      if (prevIds.length > 0) {
        const pruned = prevIds.filter((id) => previousView.furniture.some((f) => f.id === id));
        if (pruned.length !== prevIds.length) setSelection(pruned);
      }
      if (previousView.width !== prevFloorW || previousView.height !== prevFloorH) {
        fitView(previousView);
      }
    }
    setDirty(cleanUndoIndexRef.current !== nextUndo.length);
    soundEngine.playSfx('uiClick');
    flashStatus('Undo');
  }, [fitView, flashStatus, setSelection]);

  const handleRedo = useCallback(() => {
    const stack = redoRef.current;
    if (stack.length === 0) return;
    const nextFull = stack[stack.length - 1];
    const currentFull = draftFullRef.current;
    const nextRedo = stack.slice(0, -1);
    const nextUndoRaw = [...undoRef.current, cloneLayout(currentFull)];
    const trimmedCount = Math.max(0, nextUndoRaw.length - MAX_UNDO);
    const nextUndo = trimmedCount > 0 ? nextUndoRaw.slice(trimmedCount) : nextUndoRaw;
    if (cleanUndoIndexRef.current !== null && trimmedCount > 0) {
      const shifted = cleanUndoIndexRef.current - trimmedCount;
      cleanUndoIndexRef.current = shifted >= 0 ? shifted : null;
    }
    redoRef.current = nextRedo;
    undoRef.current = nextUndo;
    setRedoStack(nextRedo);
    setUndoStack(nextUndo);
    dragStateRef.current = null;
    rectPreviewRef.current = null;
    marqueeRectRef.current = null;
    setAddFloorOpen(false);
    setRenameFloorOpen(false);
    const prevFloorId = activeFloorIdRef.current;
    const prevFloorW = draftRef.current.width;
    const prevFloorH = draftRef.current.height;
    const resolvedFloorId = resolveFloorId(nextFull, prevFloorId);
    const nextView = getFloorAsLayout(nextFull, resolvedFloorId);
    draftFullRef.current = nextFull;
    activeFloorIdRef.current = resolvedFloorId;
    draftRef.current = nextView;
    setDraftFull(nextFull);
    setActiveFloorId(resolvedFloorId);
    setWidthInput(String(nextView.width));
    setHeightInput(String(nextView.height));
    if (resolvedFloorId !== prevFloorId) {
      setSelection([]);
      fitView(nextView);
    } else {
      const prevIds = selectedIdsRef.current;
      if (prevIds.length > 0) {
        const pruned = prevIds.filter((id) => nextView.furniture.some((f) => f.id === id));
        if (pruned.length !== prevIds.length) setSelection(pruned);
      }
      if (nextView.width !== prevFloorW || nextView.height !== prevFloorH) {
        fitView(nextView);
      }
    }
    setDirty(cleanUndoIndexRef.current !== nextUndo.length);
    soundEngine.playSfx('uiClick');
    flashStatus('Redo');
  }, [fitView, flashStatus, setSelection]);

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
        modeRef.current === 'wall_box' ||
        modeRef.current === 'fill'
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
              const hit = findVisibleTopFurnitureAt(cur, fallbackFx, fallbackFy, editorLayersRef.current);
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
            commitFloorView(applyTileList(cur, [{ x: tx, y: ty }], rotated));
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
      commitFloorView(next);
      setSelection(rotatedIds);
      soundEngine.playSfx('uiClick');
      flashStatus(
        rotatedIds.length === 1
          ? `Rotated ${lastLabel} (${lastDir})`
          : `Rotated ${rotatedIds.length} objects`
      );
    },
    [commitFloorView, flashStatus, setSelection]
  );

  const handleCopySelected = useCallback(() => {
    const ids = selectedIdsRef.current;
    if (ids.length === 0) return;
    const cur = draftRef.current;
    const copyIdSet = new Set(ids);
    for (const f of cur.furniture) {
      if (copyIdSet.has(f.id) && f.type === 'desk_slot') {
        const pairedChair = findPairedChairForDesk(cur, f.id);
        if (pairedChair) copyIdSet.add(pairedChair.id);
      }
    }
    const items: FurnitureItem[] = cur.furniture
      .filter((f) => copyIdSet.has(f.id))
      .map((f) => ({
        ...f,
        ...(f.meta ? { meta: { ...f.meta } } : {}),
      }));
    if (items.length === 0) return;
    clipboardRef.current = {
      items,
      sourceFloorId: activeFloorIdRef.current,
      lastPasteFloorId: '',
      pasteCount: 0,
    };
    setClipboardCount(items.length);
    soundEngine.playSfx('uiClick');
    flashStatus(
      items.length === 1
        ? `Copied ${FURNITURE_SPECS[items[0].type].label} (Ctrl+V to paste)`
        : `Copied ${items.length} objects (switch floors & Ctrl+V to paste)`
    );
  }, [flashStatus]);

  const handlePasteClipboard = useCallback(() => {
    const clip = clipboardRef.current;
    if (clip.items.length === 0) {
      flashStatus('Clipboard is empty — select objects & press Ctrl+C');
      return;
    }
    const targetFloorId = activeFloorIdRef.current;
    const sameFloor = clip.sourceFloorId === targetFloorId;
    const repeatOnTarget = clip.lastPasteFloorId === targetFloorId;
    const step = sameFloor || repeatOnTarget ? clip.pasteCount + 1 : 0;
    const res = pasteSelectionIntoFloor(
      draftFullRef.current,
      targetFloorId,
      clip.items,
      step,
      step
    );
    if (res.pastedIds.length === 0) return;
    clip.pasteCount = step;
    clip.lastPasteFloorId = targetFloorId;
    commitFullLayout(res.layout, targetFloorId);
    setMode('select');
    setSelection(res.pastedIds);
    const curFloor = getLayoutFloors(res.layout).find((f) => f.id === targetFloorId);
    soundEngine.playSfx('uiClick');
    flashStatus(
      `Pasted ${res.pastedIds.length} object${res.pastedIds.length === 1 ? '' : 's'} onto ${curFloor?.shortLabel ?? 'floor'}`
    );
  }, [commitFullLayout, flashStatus, setSelection]);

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
    const usedIds = new Set<string>();
    for (const fl of getLayoutFloors(draftFullRef.current)) {
      for (const f of fl.furniture) usedIds.add(f.id);
    }
    const allocGlobalId = (baseType: string): string => {
      const stamp = Date.now().toString(36);
      let candidate = `${baseType}-${stamp}-${Math.random().toString(36).slice(2, 5)}`;
      let suffix = 2;
      while (usedIds.has(candidate)) {
        candidate = `${baseType}-${stamp}-${suffix}`;
        suffix += 1;
      }
      usedIds.add(candidate);
      return candidate;
    };

    const offset = snapPxRef.current >= 32 ? 1 : 0.5;
    const next = cloneLayout(cur);
    const newIds: string[] = [];
    const deskIdMap = new Map<string, string>();

    for (const src of sources) {
      if (src.type === 'chair' && src.meta?.pairedDeskId && clonedDeskIds.has(src.meta.pairedDeskId)) {
        continue;
      }
      const newId = allocGlobalId(src.type);
      if (src.type === 'desk_slot') {
        deskIdMap.set(src.id, newId);
      }
      const nextMeta: FurnitureItem['meta'] = src.meta ? { ...src.meta } : undefined;
      if (nextMeta?.pairedDeskId) {
        if (deskIdMap.has(nextMeta.pairedDeskId)) {
          nextMeta.pairedDeskId = deskIdMap.get(nextMeta.pairedDeskId);
        } else {
          delete nextMeta.pairedDeskId;
        }
      }
      const newItem: FurnitureItem = {
        ...src,
        id: newId,
        x: Math.max(0, Math.min(next.width - src.w, src.x + offset)),
        y: Math.max(0, Math.min(next.height - src.h, src.y + offset)),
        ...(nextMeta ? { meta: nextMeta } : {}),
      };
      next.furniture.push(newItem);
      newIds.push(newId);

      if (src.type === 'desk_slot') {
        const origChair = findPairedChairForDesk(cur, src.id);
        if (origChair) {
          const placement = getDeskPairedChairPlacement(newItem, next);
          const chairId = allocGlobalId('chair');
          const chairMeta: FurnitureItem['meta'] = {
            ...(origChair.meta ? { ...origChair.meta } : {}),
            seatKind: origChair.meta?.seatKind ?? 'desk',
            pairedDeskId: newItem.id,
          };
          next.furniture.push({
            ...origChair,
            id: chairId,
            x: placement.x,
            y: placement.y,
            dir: placement.dir,
            meta: chairMeta,
          });
        }
      }
    }
    commitFloorView(next);
    setSelection(newIds);
    soundEngine.playSfx('uiClick');
    flashStatus(
      newIds.length === 1
        ? `Duplicated ${FURNITURE_SPECS[sources[0].type].label}`
        : `Duplicated ${newIds.length} objects`
    );
  }, [commitFloorView, flashStatus, setSelection]);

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
    commitFloorView(next);
    setSelection([]);
    soundEngine.playSfx('uiClick');
    flashStatus(
      removed.length === 1
        ? `Deleted ${FURNITURE_SPECS[removed[0].type].label}`
        : `Deleted ${removed.length} objects`
    );
  }, [commitFloorView, flashStatus, setSelection]);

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
      commitFloorView(next);
    },
    [commitFloorView]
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
    commitFloorView(next);
    soundEngine.playSfx('uiClick');
    flashStatus('Aligned to tile grid');
  }, [commitFloorView, flashStatus]);

  const isSideBySide = useMemo(() => hasOldOfficeOnLeft(draft), [draft]);

  const handleBuildSideBySide = useCallback(() => {
    const curFull = draftFullRef.current;
    const otherFloors = getLayoutFloors(curFull).filter(
      (f) => f.id !== activeFloorIdRef.current
    );
    const otherTiles = otherFloors.reduce((sum, f) => sum + f.width * f.height, 0);
    const existingIds = new Set<string>();
    for (const fl of otherFloors) {
      for (const f of fl.furniture) existingIds.add(f.id);
      for (const z of fl.zones) existingIds.add(z.id);
    }

    if (!hasOldOfficeOnLeft(draftRef.current)) {
      const merged = mergeSideBySideLayout(
        createDefaultOfficeLayout(),
        draftRef.current,
        existingIds
      );
      if (otherTiles + merged.width * merged.height > MAX_TOTAL_TILES) {
        flashStatus(
          `Cannot merge OLD+NEW: total tiles (${(otherTiles + merged.width * merged.height).toLocaleString()}) would exceed ${MAX_TOTAL_TILES.toLocaleString()} limit`
        );
        return;
      }
      commitFloorView(merged);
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
        createBlankOfficeShell(24, 19, 'floor_check'),
        existingIds
      );
      if (otherTiles + merged.width * merged.height > MAX_TOTAL_TILES) {
        flashStatus(
          `Cannot merge OLD+NEW: total tiles (${(otherTiles + merged.width * merged.height).toLocaleString()}) would exceed ${MAX_TOTAL_TILES.toLocaleString()} limit`
        );
        return;
      }
      commitFloorView(merged);
      setSelection([]);
      setWidthInput(String(merged.width));
      setHeightInput(String(merged.height));
      fitView(merged);
      soundEngine.playSfx('uiClick');
      flashStatus('Created fresh New Map wing on right');
    }
  }, [commitFloorView, fitView, flashStatus, setSelection]);

  const handleSave = useCallback(async () => {
    if (savingRef.current) return;
    const toSave = normalizeToV2Layout(draftFullRef.current);
    const floorsList = getLayoutFloors(toSave);
    if (floorsList.length > MAX_FLOORS) {
      flashStatus(`Cannot save: floor count (${floorsList.length}) exceeds ${MAX_FLOORS} limit`);
      return;
    }
    const totalTiles = floorsList.reduce((sum, f) => sum + f.width * f.height, 0);
    if (totalTiles > MAX_TOTAL_TILES) {
      flashStatus(
        `Cannot save: total tiles (${totalTiles.toLocaleString()}) exceeds ${MAX_TOTAL_TILES.toLocaleString()} limit`
      );
      return;
    }
    savingRef.current = true;
    setSaving(true);
    try {
      await onSave(toSave);
      draftFullRef.current = toSave;
      draftRef.current = getFloorAsLayout(toSave, activeFloorIdRef.current);
      setDraftFull(toSave);
      setWidthInput(String(draftRef.current.width));
      setHeightInput(String(draftRef.current.height));
      cleanUndoIndexRef.current = undoRef.current.length;
      setDirty(false);
    } catch (e) {
      flashStatus(e instanceof Error ? e.message : 'Save failed');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [flashStatus, onSave]);

  const handleCancel = useCallback(() => {
    if (savingRef.current || saving) return;
    if (dirty && !window.confirm('Discard unsaved map edits and return to the office?')) {
      return;
    }
    onCancel();
  }, [dirty, onCancel, saving]);

  const handleResize = useCallback(() => {
    const curFull = draftFullRef.current;
    const curFloor = draftRef.current;
    const { width, height } = clampMapDimensions(
      parseDimInput(widthInput, curFloor.width),
      parseDimInput(heightInput, curFloor.height)
    );
    const otherTiles = getLayoutFloors(curFull)
      .filter((f) => f.id !== activeFloorIdRef.current)
      .reduce((sum, f) => sum + f.width * f.height, 0);
    if (otherTiles + width * height > MAX_TOTAL_TILES) {
      flashStatus(
        `Cannot resize: total tiles would exceed ${MAX_TOTAL_TILES.toLocaleString()} limit`
      );
      setWidthInput(String(curFloor.width));
      setHeightInput(String(curFloor.height));
      return;
    }
    setWidthInput(String(width));
    setHeightInput(String(height));
    const next = resizeOfficeLayout(curFloor, width, height);
    commitFloorView(next);
    const prevIds = selectedIdsRef.current;
    if (prevIds.length > 0) {
      const pruned = prevIds.filter((id) => next.furniture.some((f) => f.id === id));
      if (pruned.length !== prevIds.length) setSelection(pruned);
    }
    fitView(next);
    soundEngine.playSfx('uiClick');
    flashStatus(`Resized ${activeFloor.shortLabel} to ${width}×${height}`);
  }, [activeFloor.shortLabel, commitFloorView, fitView, flashStatus, heightInput, setSelection, widthInput]);

  const handleClearObjects = useCallback(() => {
    if (draftRef.current.furniture.length === 0) return;
    if (
      !window.confirm(
        `Remove all placed objects on ${activeFloor.shortLabel}? Floor and walls stay intact. (Undoable with Ctrl+Z)`
      )
    ) {
      return;
    }
    const next = { ...cloneLayout(draftRef.current), furniture: [] };
    commitFloorView(next);
    setSelection([]);
    soundEngine.playSfx('uiClick');
    flashStatus(`Cleared objects on ${activeFloor.shortLabel}`);
  }, [activeFloor.shortLabel, commitFloorView, flashStatus, setSelection]);

  const handleEmptyRoom = useCallback(() => {
    const curFull = draftFullRef.current;
    const curFloor = draftRef.current;
    const { width, height } = clampMapDimensions(
      parseDimInput(widthInput, curFloor.width),
      parseDimInput(heightInput, curFloor.height)
    );
    const otherTiles = getLayoutFloors(curFull)
      .filter((f) => f.id !== activeFloorIdRef.current)
      .reduce((sum, f) => sum + f.width * f.height, 0);
    if (otherTiles + width * height > MAX_TOTAL_TILES) {
      flashStatus(
        `Cannot create empty room: total tiles (${(otherTiles + width * height).toLocaleString()}) would exceed ${MAX_TOTAL_TILES.toLocaleString()} limit`
      );
      setWidthInput(String(curFloor.width));
      setHeightInput(String(curFloor.height));
      return;
    }
    if (
      !window.confirm(
        `Replace ${activeFloor.shortLabel} with an empty room shell? (Undoable with Ctrl+Z)`
      )
    ) {
      return;
    }
    setWidthInput(String(width));
    setHeightInput(String(height));
    const floorTile: TileType = activeTile.startsWith('floor_') ? activeTile : 'floor_check';
    const shell = createBlankOfficeShell(width, height, floorTile);
    commitFloorView(shell);
    setSelection([]);
    fitView(shell);
    soundEngine.playSfx('uiClick');
    flashStatus(`Created empty ${width}×${height} room on ${activeFloor.shortLabel}`);
  }, [activeFloor.shortLabel, activeTile, commitFloorView, fitView, flashStatus, heightInput, setSelection, widthInput]);

  const handleResetDefault = useCallback(async () => {
    if (!canResetDefault || savingRef.current) return;
    const typed = window.prompt(
      'Type RESET to wipe the live office back to the default multi-floor template:'
    );
    if (typed?.trim().toUpperCase() !== 'RESET') {
      return;
    }
    if (savingRef.current) return;
    const def = normalizeToV2Layout(createDefaultOfficeLayout());
    savingRef.current = true;
    setSaving(true);
    try {
      await onResetDefault(def);
      const targetId = resolveFloorId(def, def.defaultFloorId);
      const targetView = getFloorAsLayout(def, targetId);
      dragStateRef.current = null;
      rectPreviewRef.current = null;
      marqueeRectRef.current = null;
      setAddFloorOpen(false);
      setRenameFloorOpen(false);
      draftFullRef.current = cloneLayout(def);
      activeFloorIdRef.current = targetId;
      draftRef.current = targetView;
      undoRef.current = [];
      redoRef.current = [];
      cleanUndoIndexRef.current = 0;
      setDraftFull(cloneLayout(def));
      setActiveFloorId(targetId);
      setUndoStack([]);
      setRedoStack([]);
      setDirty(false);
      setSelection([]);
      setWidthInput(String(targetView.width));
      setHeightInput(String(targetView.height));
      fitView(targetView);
      flashStatus('Reset to default multi-floor layout');
    } catch (e) {
      flashStatus(e instanceof Error ? e.message : 'Reset failed');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [canResetDefault, fitView, flashStatus, onResetDefault, setSelection]);

  // Floor Manager handlers
  const handleAddFloorSubmit = useCallback(() => {
    const cleanName = newFloorName.trim() || `Floor ${floors.length + 1}`;
    try {
      const nextFull = addFloorToLayout(draftFullRef.current, {
        name: cleanName,
        theme: newFloorTheme,
      });
      const nextFloors = getLayoutFloors(nextFull);
      const created = nextFloors[nextFloors.length - 1];
      commitFullLayout(nextFull, created.id);
      switchEditorFloor(created.id, nextFull);
      setNewFloorName('');
      setAddFloorOpen(false);
      soundEngine.playSfx('uiClick');
      flashStatus(`Added ${created.shortLabel} · ${created.name}`);
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : 'Could not add floor');
    }
  }, [commitFullLayout, flashStatus, floors.length, newFloorName, newFloorTheme, switchEditorFloor]);

  const handleOpenRename = useCallback(() => {
    setAddFloorOpen(false);
    setRenameFloorName(activeFloor.name);
    setRenameFloorShort(activeFloor.shortLabel);
    setRenameFloorOpen((v) => !v);
  }, [activeFloor.name, activeFloor.shortLabel]);

  const handleRenameFloorSubmit = useCallback(() => {
    const trimmed = renameFloorName.trim();
    if (!trimmed) {
      flashStatus('Floor name cannot be empty');
      return;
    }
    const nextFull = renameFloorInLayout(
      draftFullRef.current,
      activeFloorIdRef.current,
      trimmed,
      renameFloorShort.trim() || undefined
    );
    commitFullLayout(nextFull, activeFloorIdRef.current);
    setRenameFloorOpen(false);
    soundEngine.playSfx('uiClick');
    flashStatus(`Renamed floor to ${trimmed}`);
  }, [commitFullLayout, flashStatus, renameFloorName, renameFloorShort]);

  const handleDuplicateFloor = useCallback(() => {
    try {
      const nextFull = duplicateFloorInLayout(draftFullRef.current, activeFloorIdRef.current);
      const nextFloors = getLayoutFloors(nextFull);
      const dup = nextFloors[nextFloors.length - 1];
      commitFullLayout(nextFull, dup.id);
      switchEditorFloor(dup.id, nextFull);
      soundEngine.playSfx('uiClick');
      flashStatus(`Duplicated to ${dup.shortLabel} · ${dup.name}`);
    } catch (err) {
      flashStatus(err instanceof Error ? err.message : 'Could not duplicate floor');
    }
  }, [commitFullLayout, flashStatus, switchEditorFloor]);

  const handleReorderFloor = useCallback(
    (delta: -1 | 1) => {
      const nextFull = reorderFloorInLayout(draftFullRef.current, activeFloorIdRef.current, delta);
      commitFullLayout(nextFull, activeFloorIdRef.current);
      soundEngine.playSfx('uiClick');
      const moved = getLayoutFloors(nextFull).find((f) => f.id === activeFloorIdRef.current);
      if (moved) flashStatus(`Moved to ${moved.shortLabel} · ${moved.name}`);
    },
    [commitFullLayout, flashStatus]
  );

  const handleDeleteFloor = useCallback(() => {
    const curFloors = getLayoutFloors(draftFullRef.current);
    if (curFloors.length <= 1) return;
    if (
      !window.confirm(
        `Delete floor "${activeFloor.shortLabel} · ${activeFloor.name}"? (Undoable with Ctrl+Z)`
      )
    ) {
      return;
    }
    const idx = curFloors.findIndex((f) => f.id === activeFloor.id);
    const nextFull = deleteFloorFromLayout(draftFullRef.current, activeFloor.id);
    const remaining = getLayoutFloors(nextFull);
    const nextActive = remaining[Math.max(0, Math.min(remaining.length - 1, idx - 1))];
    commitFullLayout(nextFull, nextActive.id);
    switchEditorFloor(nextActive.id, nextFull);
    soundEngine.playSfx('uiClick');
    flashStatus(`Deleted floor — now editing ${nextActive.shortLabel} · ${nextActive.name}`);
  }, [activeFloor.id, activeFloor.name, activeFloor.shortLabel, commitFullLayout, flashStatus, switchEditorFloor]);

  // JSON Export / Import
  const handleExportJson = useCallback(() => {
    const data = normalizeToV2Layout(draftFullRef.current);
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'virtual-office-layout.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    soundEngine.playSfx('uiClick');
    flashStatus('Exported virtual-office-layout.json');
  }, [flashStatus]);

  const handleImportFile = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      try {
        const text = await file.text();
        let parsed: unknown;
        try {
          parsed = JSON.parse(text);
        } catch {
          flashStatus('Import failed: invalid JSON syntax');
          return;
        }
        const validated = validateImportedLayout(parsed);
        if (!validated.ok) {
          flashStatus(`Import rejected: ${validated.error}`);
          return;
        }
        let nextFull: OfficeLayout;
        if (!validated.layout.floors?.length) {
          const single = cloneLayout(validated.layout);
          const singleFloor: OfficeFloor = {
            id: 'floor-1',
            name: 'Main Floor',
            shortLabel: '1F',
            level: 1,
            theme: 'office',
            width: single.width,
            height: single.height,
            tiles: single.tiles,
            furniture: single.furniture,
            zones: single.zones,
            spawn: single.spawn,
          };
          nextFull = {
            schemaVersion: 2,
            defaultFloorId: 'floor-1',
            floors: [singleFloor],
            width: single.width,
            height: single.height,
            tiles: single.tiles,
            furniture: single.furniture,
            zones: single.zones,
            spawn: single.spawn,
          };
        } else {
          nextFull = normalizeToV2Layout(validated.layout);
        }
        const targetId = resolveFloorId(nextFull, nextFull.defaultFloorId);
        commitFullLayout(nextFull, targetId);
        switchEditorFloor(targetId, nextFull);
        soundEngine.playSfx('uiClick');
        const count = getLayoutFloors(nextFull).length;
        flashStatus(`Imported ${count} floor${count === 1 ? '' : 's'} from ${file.name}`);
      } catch (err) {
        flashStatus(err instanceof Error ? err.message : 'Import failed');
      }
    },
    [commitFullLayout, flashStatus, switchEditorFloor]
  );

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
      const dpr = Math.min(2, window.devicePixelRatio || 1);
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
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        if (ctx && rect.width > 0 && rect.height > 0) {
          const targetW = Math.max(1, Math.round(rect.width * dpr));
          const targetH = Math.max(1, Math.round(rect.height * dpr));
          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
            cameraRef.current.baseScale = computeFitScale(
              cameraRef.current,
              draftRef.current.width * TILE_SIZE,
              draftRef.current.height * TILE_SIZE,
              rect.width,
              rect.height
            );
          }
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
            } else if (curMode === 'place_prefab') {
              const stamp = PREFAB_STAMPS.find((s) => s.id === activePrefabRef.current);
              const sw = stamp?.w ?? 4;
              const sh = stamp?.h ?? 4;
              const maxOx = Math.max(1, curDraft.width - 1 - sw);
              const maxOy = Math.max(2, curDraft.height - 1 - sh);
              const ox = Math.max(1, Math.min(maxOx, Math.floor(hover.fx)));
              const oy = Math.max(2, Math.min(maxOy, Math.floor(hover.fy)));
              let hasOverlap = false;
              for (let dy = 0; dy < sh && !hasOverlap; dy++) {
                for (let dx = 0; dx < sw; dx++) {
                  if (isBaseTileBlocking(curDraft, ox + dx, oy + dy)) {
                    hasOverlap = true;
                    break;
                  }
                }
              }
              if (!hasOverlap) {
                for (const item of curDraft.furniture) {
                  if (FURNITURE_SPECS[item.type]?.walkable) continue;
                  if (
                    item.x < ox + sw &&
                    item.x + item.w > ox &&
                    item.y < oy + sh &&
                    item.y + item.h > oy
                  ) {
                    hasOverlap = true;
                    break;
                  }
                }
              }
              editorPreview = {
                active: true,
                showGrid: showGridRef.current,
                showSpawn: true,
                rectPreview: rectPreviewRef.current,
                selectedIds: selectedIdsRef.current,
                marqueeRect: marqueeRectRef.current,
                hoverTileX: ox,
                hoverTileY: oy,
                w: sw,
                h: sh,
                valid: !hasOverlap,
                stampLabel: stamp ? `${stamp.w}×${stamp.h} ${stamp.label.toUpperCase()}` : undefined,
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
                    ? findVisibleTopFurnitureAt(
                        curDraft,
                        hover.fx,
                        hover.fy,
                        editorLayersRef.current
                      )?.id ?? null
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
            editorLayers: editorLayersRef.current,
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
                const cx = Math.max(96, Math.min(rect.width - 96, p.sx));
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
  }, [getEffectiveSnapPx]);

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
      if (savingRef.current) return;

      if (mod && key === 'z') {
        e.preventDefault();
        if (preview25DRef.current) return;
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (mod && key === 'y') {
        e.preventDefault();
        if (preview25DRef.current) return;
        handleRedo();
        return;
      }
      if (mod && key === 's') {
        e.preventDefault();
        if (e.repeat) return;
        void handleSave();
        return;
      }
      if (mod && key === 'c') {
        if (selectedIdsRef.current.length > 0) {
          e.preventDefault();
          handleCopySelected();
        }
        return;
      }
      if (mod && key === 'v') {
        if (clipboardRef.current.items.length > 0) {
          e.preventDefault();
          if (preview25DRef.current || e.repeat) return;
          handlePasteClipboard();
        }
        return;
      }
      if (mod && key === 'd') {
        e.preventDefault();
        if (preview25DRef.current || e.repeat) return;
        handleDuplicateSelected();
        return;
      }
      if (mod && key === 'a') {
        e.preventDefault();
        if (preview25DRef.current) return;
        setMode('select');
        const allIds = draftRef.current.furniture.map((f) => f.id);
        setSelection(allIds);
        flashStatus(`Selected ${allIds.length} objects`);
        return;
      }

      if (key === 'r' && !mod) {
        e.preventDefault();
        if (preview25DRef.current || e.repeat) return;
        handleRotateAction(hoverRef.current.fx, hoverRef.current.fy);
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedIdsRef.current.length > 0) {
          e.preventDefault();
          if (preview25DRef.current) return;
          handleDeleteSelected();
        }
        return;
      }
      if (e.key === 'Escape') {
        if (e.defaultPrevented) return;
        e.preventDefault();
        e.stopPropagation();
        const activeDrag = dragStateRef.current;
        if (
          activeDrag &&
          (activeDrag.kind === 'brush' ||
            activeDrag.kind === 'erase' ||
            activeDrag.kind === 'move_furniture')
        ) {
          const restored = activeDrag.before;
          const resolvedFloorId = resolveFloorId(restored, activeFloorIdRef.current);
          draftFullRef.current = restored;
          activeFloorIdRef.current = resolvedFloorId;
          draftRef.current = getFloorAsLayout(restored, resolvedFloorId);
          setDraftFull(restored);
          setActiveFloorId(resolvedFloorId);
        }
        rectPreviewRef.current = null;
        marqueeRectRef.current = null;
        dragStateRef.current = null;
        setCatalogDrag(null);
        setLayersOpen(false);
        setAddFloorOpen(false);
        setRenameFloorOpen(false);
        setSelection([]);
        if (modeRef.current !== 'select') setMode('select');
        return;
      }

      if (selectedIdsRef.current.length > 0 && !preview25DRef.current) {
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
          if (!isWallTile(activeTileRef.current)) {
            setActiveTile('wall_top');
          }
        } else if (key === '5' || key === 'f') {
          setMode('fill');
          setCatalogTab('tiles');
        } else if (key === '6' || key === 'i') {
          setMode('eyedropper');
        } else if (key === '7' || key === 'x') {
          setMode('delete');
        } else if (key === 's') {
          if (e.repeat) return;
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
    handleCopySelected,
    handleDeleteSelected,
    handleDuplicateSelected,
    handleNudgeSelected,
    handlePasteClipboard,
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
      if (savingRef.current || dragStateRef.current) return;
      const target = e.currentTarget;
      try {
        target.setPointerCapture(e.pointerId);
      } catch {
        // ignore synthetic or already-released pointer IDs
      }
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

      if (curMode === 'eyedropper') {
        const hit = findVisibleTopFurnitureAt(cur, pt.fx, pt.fy, editorLayersRef.current);
        if (hit) {
          const pickedDir = hit.dir ?? (hit.type === 'chair' ? 'up' : 'down');
          setActiveFurniture(hit.type);
          setPlaceDir(pickedDir);
          setCatalogTab('furniture');
          setMode('place_furniture');
          soundEngine.playSfx('uiClick');
          flashStatus(`Picked ${FURNITURE_SPECS[hit.type].label} (${pickedDir.toUpperCase()})`);
          return;
        }
        const tile = cur.tiles[pt.ty]?.[pt.tx];
        if (tile) {
          setActiveTile(tile);
          setCatalogTab('tiles');
          setMode('brush');
          soundEngine.playSfx('uiClick');
          const label = TILE_CHOICES.find((t) => t.id === tile)?.label ?? tile;
          flashStatus(`Picked tile: ${label}`);
        }
        return;
      }

      if (curMode === 'fill') {
        const { layout: next, changedCount } = applyFloodFill(
          cur,
          pt.tx,
          pt.ty,
          activeTileRef.current
        );
        if (changedCount > 0) {
          commitFloorView(next);
          soundEngine.playSfx('uiClick');
          flashStatus(`Flood filled ${changedCount} tile${changedCount === 1 ? '' : 's'}`);
        }
        return;
      }

      if (curMode === 'place_prefab') {
        const stampId = activePrefabRef.current;
        const stampMeta = PREFAB_STAMPS.find((s) => s.id === stampId);
        // Attach full floors list so applyPrefabStamp guarantees globally unique furniture IDs
        const withAllFloors: OfficeLayout = {
          ...cur,
          floors: draftFullRef.current.floors,
        };
        const { layout: next, placedIds } = applyPrefabStamp(
          withAllFloors,
          stampId,
          pt.tx,
          pt.ty,
          `stamp-${activeFloorIdRef.current}`
        );
        if (placedIds.length > 0) {
          const cleanFloor: OfficeLayout = {
            width: next.width,
            height: next.height,
            tiles: next.tiles,
            furniture: next.furniture,
            zones: next.zones,
            spawn: next.spawn,
          };
          commitFloorView(cleanFloor);
          setSelection(placedIds);
          setMode('select');
          soundEngine.playSfx('uiClick');
          flashStatus(`Placed ${stampMeta?.label ?? 'Prefab'} (${placedIds.length} items)`);
        }
        return;
      }

      if (curMode === 'select') {
        const hit = findVisibleTopFurnitureAt(cur, pt.fx, pt.fy, editorLayersRef.current);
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
            before: cloneLayout(draftFullRef.current),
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
        const before = cloneLayout(draftFullRef.current);
        const painted = applyTileList(cur, [{ x: pt.tx, y: pt.ty }], activeTileRef.current);
        if (painted !== cur) {
          previewFloorView(painted);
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
        commitFloorView(next);
        setSelection([item.id]);
        soundEngine.playSfx('uiClick');
        return;
      }

      if (curMode === 'rotate') {
        const hit = findVisibleTopFurnitureAt(cur, pt.fx, pt.fy, editorLayersRef.current);
        if (hit) {
          setSelection([hit.id]);
        }
        handleRotateAction(pt.fx, pt.fy);
        return;
      }

      if (curMode === 'delete') {
        const before = cloneLayout(draftFullRef.current);
        const res = eraseTopAt(cur, pt.fx, pt.fy, pt.tx, pt.ty);
        if (res) {
          previewFloorView(res.next);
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
        commitFloorView(next);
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
        const usedZoneIds = new Set<string>();
        for (const fl of getLayoutFloors(draftFullRef.current)) {
          for (const z of fl.zones) usedZoneIds.add(z.id);
        }
        const stamp = Date.now().toString(36);
        let zoneId = `zone-${stamp}-${Math.random().toString(36).slice(2, 6)}`;
        let suffix = 2;
        while (usedZoneIds.has(zoneId)) {
          zoneId = `zone-${stamp}-${suffix}`;
          suffix += 1;
        }
        const next = cloneLayout(cur);
        next.zones.push({
          id: zoneId,
          label: label.toUpperCase(),
          x: sx,
          y: sy,
          color: zoneColorRef.current,
        });
        commitFloorView(next);
        soundEngine.playSfx('uiClick');
        flashStatus(`Added zone "${label.toUpperCase()}"`);
      }
    },
    [
      commitFloorView,
      eraseTopAt,
      flashStatus,
      getEffectiveSnapPx,
      handleRotateAction,
      previewFloorView,
      setSelection,
      updateHover,
    ]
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
          previewFloorView(res.next);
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
        const layers = editorLayersRef.current;
        const hits = findFurnitureInBox(
          draftRef.current,
          drag.startFx,
          drag.startFy,
          pt.fx,
          pt.fy
        )
          .filter((f) => isFurnitureItemVisible(f, layers))
          .map((f) => f.id);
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
        previewFloorView(next);
        drag.moved = true;
        return;
      }

      if (drag.kind === 'brush') {
        const cur = draftRef.current;
        const painted = applyTileList(cur, [{ x: pt.tx, y: pt.ty }], activeTileRef.current);
        if (painted !== cur) {
          previewFloorView(painted);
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
    [eraseTopAt, getEffectiveSnapPx, previewFloorView, setSelection, updateHover]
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
          commitFloorView(res.next);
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
            commitFloorView(next);
            soundEngine.playSfx('uiClick');
          }
        }
      }
    },
    [commitFloorView, eraseTopAt, flashStatus, getWorldFromPointer, pushUndoSnapshot, setSelection]
  );

  const handlePointerCancel = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const drag = dragStateRef.current;
    dragStateRef.current = null;
    rectPreviewRef.current = null;
    marqueeRectRef.current = null;
    if (!drag) return;
    if (
      drag.kind === 'brush' ||
      drag.kind === 'erase' ||
      drag.kind === 'move_furniture'
    ) {
      const restored = drag.before;
      const resolvedFloorId = resolveFloorId(restored, activeFloorIdRef.current);
      draftFullRef.current = restored;
      activeFloorIdRef.current = resolvedFloorId;
      draftRef.current = getFloorAsLayout(restored, resolvedFloorId);
      setDraftFull(restored);
      setActiveFloorId(resolvedFloorId);
    }
  }, []);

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
        commitFloorView(next);
        setSelection([item.id]);
        setMode('select');
        soundEngine.playSfx('uiClick');
        flashStatus(`Placed ${FURNITURE_SPECS[payload.furniture].label}`);
      } else {
        const next = applyTileList(cur, [{ x: pt.tx, y: pt.ty }], payload.tile);
        if (next !== cur) {
          commitFloorView(next);
          soundEngine.playSfx('uiClick');
        }
      }
    },
    [commitFloorView, flashStatus, getEffectiveSnapPx, setSelection, updateHover]
  );

  const selectedItems = useMemo(() => {
    if (selectedIds.length === 0) return [];
    const idSet = new Set(selectedIds);
    return draft.furniture.filter((f) => idSet.has(f.id));
  }, [draft.furniture, selectedIds]);
  const selectedItem = selectedItems.length === 1 ? selectedItems[0] : null;

  const isTileTool =
    mode === 'brush' || mode === 'rect_fill' || mode === 'wall_box' || mode === 'fill';
  const zoomLabel = `${Math.round(ZOOM_STEPS[zoomIndex] * 100)}%`;
  const hasCustomLayers = useMemo(
    () =>
      (Object.keys(DEFAULT_EDITOR_LAYERS) as Array<keyof EditorLayerVisibility>).some(
        (k) => editorLayers[k] !== DEFAULT_EDITOR_LAYERS[k]
      ),
    [editorLayers]
  );
  const activePrefabMeta = useMemo(
    () => PREFAB_STAMPS.find((s) => s.id === activePrefab) ?? PREFAB_STAMPS[0],
    [activePrefab]
  );

  return (
    <div
      className="fixed inset-0 z-40 flex flex-col bg-[#0b101b] text-slate-100 select-none overflow-hidden"
      data-initial-label={floorLabel ?? ''}
    >
      {/* Hidden JSON import input */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => void handleImportFile(e)}
      />

      {/* Row 1: Top Studio Toolbar (fits cleanly within 1280px with zero overflow) */}
      <header className="h-[42px] shrink-0 bg-[#101829] border-b border-[#243247] px-2 flex items-center justify-between gap-1.5 min-w-0">
        {/* Left Brand (pinned) */}
        <div className="flex items-center gap-1.5 pr-1.5 border-r border-[#243247] shrink-0 whitespace-nowrap">
          <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" />
          <span className="font-pixel text-[10px] font-bold text-amber-300 tracking-wide">
            MAP STUDIO
          </span>
          {dirty && (
            <span className="text-[8px] font-pixel px-1 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-200 leading-none">
              UNSAVED
            </span>
          )}
        </div>

        {/* Middle Controls */}
        <div
          onScroll={() => {
            if (layersOpen) setLayersOpen(false);
          }}
          className="flex items-center gap-1 min-w-0 overflow-x-auto whitespace-nowrap"
        >
          {/* Map Size */}
          <div className="flex items-center gap-0.5 bg-[#0b101b] border border-[#243247] rounded px-1 py-0.5 shrink-0">
            <input
              type="number"
              min={MIN_MAP_WIDTH}
              max={MAX_MAP_WIDTH}
              value={widthInput}
              onChange={(e) => setWidthInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleResize();
              }}
              className="w-8 bg-[#131c2c] border border-slate-700 rounded px-0.5 py-0.5 text-[10px] font-mono text-center text-white focus:outline-none focus:border-amber-400"
              title={`Width (${MIN_MAP_WIDTH}-${MAX_MAP_WIDTH})`}
              aria-label={`Map width (${MIN_MAP_WIDTH}-${MAX_MAP_WIDTH})`}
            />
            <span className="text-[9px] text-slate-400">×</span>
            <input
              type="number"
              min={MIN_MAP_HEIGHT}
              max={MAX_MAP_HEIGHT}
              value={heightInput}
              onChange={(e) => setHeightInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleResize();
              }}
              className="w-8 bg-[#131c2c] border border-slate-700 rounded px-0.5 py-0.5 text-[10px] font-mono text-center text-white focus:outline-none focus:border-amber-400"
              title={`Height (${MIN_MAP_HEIGHT}-${MAX_MAP_HEIGHT})`}
              aria-label={`Map height (${MIN_MAP_HEIGHT}-${MAX_MAP_HEIGHT})`}
            />
            <button
              type="button"
              onClick={handleResize}
              className="px-1 py-0.5 rounded bg-sky-600/80 hover:bg-sky-500 text-[9px] font-pixel text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
            >
              SIZE
            </button>
          </div>

          <button
            type="button"
            onClick={handleEmptyRoom}
            className="px-1.5 py-1 rounded bg-[#131c2c] hover:bg-[#1e293b] border border-[#243247] text-[9px] font-pixel text-slate-200 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
            title="Start current floor from a blank room shell"
          >
            EMPTY
          </button>
          <button
            type="button"
            onClick={handleBuildSideBySide}
            className="px-1.5 py-1 rounded bg-emerald-900/50 hover:bg-emerald-800/70 border border-emerald-500/50 text-[9px] font-pixel text-emerald-200 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
            title={
              isSideBySide
                ? 'Keep Old Office on left and start a fresh New Map wing on right'
                : 'Keep Old Office on left (spawn there) and place your New Map beside it on right'
            }
          >
            {isSideBySide ? 'WING' : 'OLD+NEW'}
          </button>
          <button
            type="button"
            onClick={handleClearObjects}
            disabled={draft.furniture.length === 0}
            className="px-1.5 py-1 rounded bg-[#131c2c] hover:bg-red-950/60 border border-[#243247] hover:border-red-500/50 text-[9px] font-pixel text-slate-200 hover:text-red-200 cursor-pointer disabled:opacity-35 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
            title="Remove all placed objects on current floor"
          >
            CLEAR
          </button>
          {canResetDefault && (
            <button
              type="button"
              onClick={handleResetDefault}
              disabled={saving}
              className="px-1.5 py-1 rounded bg-[#131c2c] hover:bg-red-950/60 border border-[#243247] hover:border-red-500/50 text-[9px] font-pixel text-slate-300 hover:text-red-200 cursor-pointer disabled:opacity-40 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
              title="Owner only: Reset live office to default multi-floor template"
            >
              RESET
            </button>
          )}

          <div className="h-4 w-px bg-[#243247] mx-0.5 shrink-0" />

          {/* Undo / Redo with live counts */}
          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            className="px-1.5 py-1 rounded bg-[#131c2c] hover:bg-[#1e293b] border border-[#243247] text-[9px] font-pixel text-slate-200 cursor-pointer disabled:opacity-35 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
            title="Undo (Ctrl+Z)"
          >
            UNDO ({undoStack.length})
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            className="px-1.5 py-1 rounded bg-[#131c2c] hover:bg-[#1e293b] border border-[#243247] text-[9px] font-pixel text-slate-200 cursor-pointer disabled:opacity-35 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
            title="Redo (Ctrl+Y)"
          >
            REDO ({redoStack.length})
          </button>

          {/* Snap */}
          <div className="flex items-center gap-0.5 bg-[#0b101b] border border-[#243247] rounded p-0.5 shrink-0">
            {SNAP_OPTIONS.map((opt) => (
              <button
                key={opt.px}
                type="button"
                aria-pressed={snapPx === opt.px}
                onClick={() => {
                  snapPxRef.current = opt.px;
                  setSnapPx(opt.px);
                }}
                className={`px-1 py-0.5 rounded text-[9px] font-pixel cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 ${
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
            aria-pressed={showGrid}
            onClick={() => setShowGrid((g) => !g)}
            className={`px-1.5 py-1 rounded border text-[9px] font-pixel cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 ${
              showGrid
                ? 'bg-slate-700 border-slate-500 text-white'
                : 'bg-[#131c2c] border-[#243247] text-slate-400'
            }`}
          >
            GRID
          </button>

          {/* Layers Popover */}
          <div ref={layersWrapRef} className="relative shrink-0">
            <button
              type="button"
              aria-expanded={layersOpen}
              onClick={() => {
                setLayersOpen((v) => {
                  const next = !v;
                  if (next && layersWrapRef.current) {
                    const r = layersWrapRef.current.getBoundingClientRect();
                    setLayersPopoverPos({
                      top: r.bottom + 6,
                      right: Math.max(8, window.innerWidth - r.right),
                    });
                  }
                  return next;
                });
              }}
              className={`px-1.5 py-1 rounded border text-[9px] font-pixel flex items-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 ${
                layersOpen || hasCustomLayers
                  ? 'bg-cyan-900/60 border-cyan-400/70 text-cyan-200'
                  : 'bg-[#131c2c] border-[#243247] text-slate-200 hover:bg-[#1e293b]'
              }`}
              title="Toggle editor visibility layers"
            >
              <span>LAYERS</span>
              {hasCustomLayers && <span className="w-1.5 h-1.5 rounded-full bg-cyan-300" />}
            </button>
            {layersOpen && (
              <div
                style={
                  layersPopoverPos
                    ? { top: layersPopoverPos.top, right: layersPopoverPos.right }
                    : undefined
                }
                className="fixed z-50 w-48 rounded-lg bg-[#101829] border border-cyan-400/60 shadow-2xl p-2 space-y-1"
              >
                <div className="flex items-center justify-between pb-1 mb-1 border-b border-[#243247]">
                  <span className="font-pixel text-[9px] text-cyan-300">VISIBILITY LAYERS</span>
                  <button
                    type="button"
                    onClick={() => setEditorLayers({ ...DEFAULT_EDITOR_LAYERS })}
                    className="text-[9px] font-pixel text-slate-400 hover:text-white cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 rounded"
                  >
                    RESET
                  </button>
                </div>
                {LAYER_ITEMS.map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center gap-2 px-1 py-0.5 rounded hover:bg-[#162033] text-[10px] text-slate-200 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={editorLayers[item.key]}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        setEditorLayers((prev) => ({ ...prev, [item.key]: checked }));
                      }}
                      className="accent-cyan-400 cursor-pointer"
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            aria-pressed={preview25D}
            onClick={() => setPreview25D((v) => !v)}
            className={`px-1.5 py-1 rounded border text-[9px] font-pixel flex items-center gap-0.5 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 ${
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
                aria-label="Rotate 2.5D view left"
                onClick={() => rotateCamera(cameraRef.current, -1, false)}
                className="p-0.5 rounded bg-[#131c2c] hover:bg-[#1e293b] border border-[#243247] text-slate-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
                title="Rotate 2.5D view left"
              >
                <IconTurnLeft className="w-3 h-3" />
              </button>
              <button
                type="button"
                aria-label="Rotate 2.5D view right"
                onClick={() => rotateCamera(cameraRef.current, 1, false)}
                className="p-0.5 rounded bg-[#131c2c] hover:bg-[#1e293b] border border-[#243247] text-slate-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
                title="Rotate 2.5D view right"
              >
                <IconTurnRight className="w-3 h-3" />
              </button>
            </div>
          )}

          {/* Export / Import JSON */}
          <button
            type="button"
            onClick={handleExportJson}
            className="px-1.5 py-1 rounded bg-[#131c2c] hover:bg-[#1e293b] border border-[#243247] text-[9px] font-pixel text-sky-200 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
            title="Export multi-floor layout JSON (virtual-office-layout.json)"
          >
            EXPORT
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-1.5 py-1 rounded bg-[#131c2c] hover:bg-[#1e293b] border border-[#243247] text-[9px] font-pixel text-emerald-200 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
            title="Import multi-floor layout JSON (validated strictly)"
          >
            IMPORT
          </button>

          {/* Zoom */}
          <div className="flex items-center gap-0.5 bg-[#0b101b] border border-[#243247] rounded p-0.5 shrink-0">
            <button
              type="button"
              aria-label="Zoom out"
              onClick={() => handleZoomStep(-1)}
              className="px-1 py-0.5 rounded hover:bg-[#1e293b] text-[10px] font-mono text-slate-200 cursor-pointer leading-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
              title="Zoom out"
            >
              -
            </button>
            <span className="text-[9px] font-mono text-slate-300 w-7 text-center">{zoomLabel}</span>
            <button
              type="button"
              aria-label="Zoom in"
              onClick={() => handleZoomStep(1)}
              className="px-1 py-0.5 rounded hover:bg-[#1e293b] text-[10px] font-mono text-slate-200 cursor-pointer leading-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
              title="Zoom in"
            >
              +
            </button>
          </div>
        </div>

        {/* Right Pinned Actions */}
        <div className="flex items-center gap-1 shrink-0 pl-1.5 border-l border-[#243247] whitespace-nowrap">
          <button
            type="button"
            aria-label="Fit active floor"
            onClick={() => fitView()}
            className="px-1.5 py-1 rounded bg-[#131c2c] hover:bg-[#1e293b] border border-[#243247] text-[9px] font-pixel text-amber-300 flex items-center gap-0.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
            title="Fit active floor"
          >
            <IconFit className="w-3 h-3" />
            <span>FIT</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleCancel}
            className="px-2 py-1 rounded bg-[#131c2c] hover:bg-[#1e293b] border border-slate-600 text-[9px] font-pixel text-slate-200 cursor-pointer disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
          >
            CANCEL
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            title="Save and publish all floors for all teammates (Ctrl+S)"
            className="px-2 py-1 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-pixel font-bold text-[9px] shadow cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
          >
            {saving ? 'SAVING...' : 'SAVE & PUBLISH'}
          </button>
        </div>
      </header>

      {/* Row 2: Compact Floor Manager Bar */}
      <div
        ref={floorBarWrapRef}
        className="relative h-[34px] shrink-0 bg-[#0d1422] border-b border-[#243247] px-2.5 flex items-center justify-between gap-2 min-w-0"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[9px] font-pixel text-slate-500 shrink-0 mr-0.5">FLOORS</span>
          <div className="flex items-center gap-1 min-w-0 overflow-x-auto whitespace-nowrap">
            {floors.map((fl) => {
              const isActive = fl.id === activeFloor.id;
              const dotClass = FLOOR_THEME_DOT[fl.theme ?? 'custom'] ?? 'bg-amber-400';
              return (
                <button
                  key={fl.id}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => {
                    if (fl.id !== activeFloor.id) {
                      switchEditorFloor(fl.id);
                      soundEngine.playSfx('uiClick');
                      flashStatus(`Editing ${fl.shortLabel} · ${fl.name}`);
                    }
                  }}
                  className={`px-2 py-1 rounded border text-[9px] font-pixel flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 ${
                    isActive
                      ? 'bg-amber-500/20 border-amber-400 text-amber-200 font-bold'
                      : 'bg-[#101829] border-[#243247] text-slate-300 hover:border-slate-500 hover:text-white'
                  }`}
                  title={`${fl.shortLabel} · ${fl.name} (${fl.width}×${fl.height})`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${dotClass}`} />
                  <span>
                    {fl.shortLabel} {fl.name}
                  </span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            disabled={floors.length >= MAX_FLOORS}
            onClick={() => {
              setRenameFloorOpen(false);
              setAddFloorOpen((v) => !v);
            }}
            className="px-2 py-1 rounded bg-emerald-900/50 hover:bg-emerald-800/70 border border-emerald-500/60 text-[9px] font-pixel text-emerald-200 cursor-pointer disabled:opacity-35 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
            title={
              floors.length >= MAX_FLOORS
                ? `Maximum ${MAX_FLOORS} floors reached`
                : 'Add a new floor'
            }
          >
            + Floor
          </button>
        </div>

        {/* Active Floor Actions + Tile Budget */}
        <div className="flex items-center gap-1 shrink-0 whitespace-nowrap">
          <button
            type="button"
            onClick={handleOpenRename}
            className={`px-1.5 py-0.5 rounded border text-[9px] font-pixel cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 ${
              renameFloorOpen
                ? 'bg-sky-600/40 border-sky-400 text-sky-100'
                : 'bg-[#101829] hover:bg-[#1a2538] border-[#243247] text-slate-300'
            }`}
            title="Rename active floor"
          >
            Rename
          </button>
          <button
            type="button"
            disabled={floors.length >= MAX_FLOORS}
            onClick={handleDuplicateFloor}
            className="px-1.5 py-0.5 rounded bg-[#101829] hover:bg-[#1a2538] border border-[#243247] text-[9px] font-pixel text-slate-300 cursor-pointer disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
            title={
              floors.length >= MAX_FLOORS
                ? `Maximum ${MAX_FLOORS} floors reached`
                : 'Duplicate active floor'
            }
          >
            Duplicate
          </button>
          <button
            type="button"
            aria-label="Move floor left"
            disabled={activeFloorIndex <= 0}
            onClick={() => handleReorderFloor(-1)}
            className="px-1.5 py-0.5 rounded bg-[#101829] hover:bg-[#1a2538] border border-[#243247] text-[9px] font-mono text-slate-300 cursor-pointer disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
            title="Move floor left / down one level"
          >
            ◀
          </button>
          <button
            type="button"
            aria-label="Move floor right"
            disabled={activeFloorIndex >= floors.length - 1}
            onClick={() => handleReorderFloor(1)}
            className="px-1.5 py-0.5 rounded bg-[#101829] hover:bg-[#1a2538] border border-[#243247] text-[9px] font-mono text-slate-300 cursor-pointer disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
            title="Move floor right / up one level"
          >
            ▶
          </button>
          <button
            type="button"
            disabled={floors.length <= 1}
            onClick={handleDeleteFloor}
            className="px-1.5 py-0.5 rounded bg-[#101829] hover:bg-red-950/70 border border-[#243247] hover:border-red-500/60 text-[9px] font-pixel text-slate-300 hover:text-red-200 cursor-pointer disabled:opacity-35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
            title={floors.length <= 1 ? 'At least 1 floor is required' : 'Delete active floor'}
          >
            Delete
          </button>

          <div className="h-3.5 w-px bg-[#243247] mx-1" />

          <span
            className={`px-1.5 py-0.5 rounded border text-[9px] font-mono ${
              tileBudgetWarning
                ? 'bg-amber-950/70 border-amber-400/70 text-amber-200 font-bold'
                : 'bg-[#0b101b] border-[#243247] text-slate-400'
            }`}
            title="Total tile budget across all floors"
          >
            {floors.length}/{MAX_FLOORS}F · {totalTilesUsed} / {MAX_TOTAL_TILES}
            {tileBudgetWarning ? ' !' : ''}
          </span>
        </div>

        {/* Inline + Floor Popover */}
        {addFloorOpen && (
          <div className="absolute left-3 top-full mt-1 z-50 w-72 rounded-lg bg-[#101829] border border-emerald-400/60 shadow-2xl p-2.5 space-y-2">
            <div className="font-pixel text-[10px] text-emerald-300">ADD NEW FLOOR</div>
            <input
              type="text"
              maxLength={24}
              value={newFloorName}
              onChange={(e) => setNewFloorName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAddFloorSubmit();
                if (e.key === 'Escape') {
                  if (e.defaultPrevented) return;
                  e.preventDefault();
                  e.stopPropagation();
                  setAddFloorOpen(false);
                }
              }}
              placeholder={`Floor ${floors.length + 1} name...`}
              autoFocus
              className="w-full bg-[#070b13] border border-[#243247] rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-emerald-400"
            />
            <div className="grid grid-cols-3 gap-1">
              {FLOOR_THEME_OPTIONS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={newFloorTheme === t.id}
                  onClick={() => setNewFloorTheme(t.id)}
                  className={`py-1 px-1.5 rounded border text-[9px] font-pixel flex items-center justify-center gap-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 ${
                    newFloorTheme === t.id
                      ? 'bg-emerald-500/25 border-emerald-300 text-white font-bold'
                      : 'bg-[#0b101b] border-[#243247] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${t.dot}`} />
                  {t.label}
                </button>
              ))}
            </div>
            <div className="flex items-center justify-end gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => setAddFloorOpen(false)}
                className="px-2 py-1 rounded bg-[#131c2c] border border-[#243247] text-[9px] font-pixel text-slate-300 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
              >
                CANCEL
              </button>
              <button
                type="button"
                onClick={handleAddFloorSubmit}
                className="px-2.5 py-1 rounded bg-emerald-500 hover:bg-emerald-400 text-[9px] font-pixel font-bold text-slate-950 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
              >
                CREATE
              </button>
            </div>
          </div>
        )}

        {/* Inline Rename Popover */}
        {renameFloorOpen && (
          <div className="absolute right-40 top-full mt-1 z-50 w-72 rounded-lg bg-[#101829] border border-sky-400/60 shadow-2xl p-2.5 space-y-2">
            <div className="font-pixel text-[10px] text-sky-300">
              RENAME {activeFloor.shortLabel}
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                maxLength={6}
                value={renameFloorShort}
                onChange={(e) => setRenameFloorShort(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleRenameFloorSubmit();
                  if (e.key === 'Escape') {
                    if (e.defaultPrevented) return;
                    e.preventDefault();
                    e.stopPropagation();
                    setRenameFloorOpen(false);
                  }
                }}
                placeholder="1F"
                className="w-14 bg-[#070b13] border border-[#243247] rounded px-2 py-1 text-xs font-mono text-white text-center focus:outline-none focus:border-sky-400"
                title="Short label (max 6 chars)"
              />
              <input
                type="text"
                maxLength={24}
                value={renameFloorName}
                onChange={(e) => setRenameFloorName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleRenameFloorSubmit();
                  if (e.key === 'Escape') {
                    if (e.defaultPrevented) return;
                    e.preventDefault();
                    e.stopPropagation();
                    setRenameFloorOpen(false);
                  }
                }}
                placeholder="Floor name..."
                autoFocus
                className="flex-1 bg-[#070b13] border border-[#243247] rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-sky-400"
              />
            </div>
            <div className="flex items-center justify-end gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => setRenameFloorOpen(false)}
                className="px-2 py-1 rounded bg-[#131c2c] border border-[#243247] text-[9px] font-pixel text-slate-300 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
              >
                CANCEL
              </button>
              <button
                type="button"
                onClick={handleRenameFloorSubmit}
                className="px-2.5 py-1 rounded bg-sky-500 hover:bg-sky-400 text-[9px] font-pixel font-bold text-slate-950 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
              >
                APPLY
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Main Studio Body */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left Tool & Catalog Sidebar */}
        <aside className="w-80 shrink-0 bg-[#101829] border-r border-[#243247] flex flex-col min-h-0">
          {/* Tool Buttons (2 rows x 5) */}
          <div className="p-2.5 border-b border-[#243247]">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[10px] font-pixel text-slate-400">TOOLS</span>
              {clipboardCount > 0 && (
                <button
                  type="button"
                  onClick={handlePasteClipboard}
                  className="text-[9px] font-pixel px-1.5 py-0.5 rounded bg-violet-500/20 border border-violet-400/50 text-violet-200 hover:bg-violet-500/35 cursor-pointer"
                  title="Paste copied objects onto active floor (Ctrl+V)"
                >
                  PASTE ({clipboardCount})
                </button>
              )}
            </div>
            <div className="grid grid-cols-5 gap-1">
              {MODE_BUTTONS.map((btn) => {
                const active = mode === btn.id;
                return (
                  <button
                    key={btn.id}
                    type="button"
                    aria-pressed={active}
                    title={btn.title}
                    onClick={() => {
                      setMode(btn.id);
                      if (
                        btn.id === 'brush' ||
                        btn.id === 'rect_fill' ||
                        btn.id === 'wall_box' ||
                        btn.id === 'fill'
                      ) {
                        setCatalogTab('tiles');
                        if (btn.id === 'wall_box' && !isWallTile(activeTile)) {
                          setActiveTile('wall_top');
                        }
                      }
                    }}
                    className={`py-1.5 px-0.5 rounded border flex flex-col items-center justify-center gap-0.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 ${
                      active
                        ? btn.id === 'delete'
                          ? 'bg-red-500 border-red-300 text-white font-bold'
                          : btn.id === 'spawn'
                          ? 'bg-emerald-500 border-emerald-300 text-slate-950 font-bold'
                          : btn.id === 'eyedropper'
                          ? 'bg-cyan-400 border-cyan-200 text-slate-950 font-bold'
                          : btn.id === 'fill'
                          ? 'bg-sky-400 border-sky-200 text-slate-950 font-bold'
                          : 'bg-[#f5c84c] border-amber-200 text-[#1a1405] font-bold'
                        : 'bg-[#0b101b] border-[#243247] text-slate-200 hover:bg-[#162033]'
                    }`}
                  >
                    <span className="font-pixel text-[8px] leading-tight">{btn.label}</span>
                    {btn.keyHint && (
                      <span
                        className={`text-[8px] font-mono leading-none ${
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
          <div className="p-2.5 border-b border-[#243247] bg-[#0d1422] space-y-2">
            {mode === 'select' && selectedItems.length > 1 ? (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[11px] font-pixel text-sky-300">
                    {selectedItems.length} OBJECTS SELECTED
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelection([])}
                    className="text-[9px] font-pixel text-slate-400 hover:text-white cursor-pointer"
                  >
                    CLEAR
                  </button>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  <button
                    type="button"
                    onClick={() => handleRotateAction()}
                    className="py-1 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/50 text-[9px] font-pixel text-amber-200 cursor-pointer"
                  >
                    ROT [R]
                  </button>
                  <button
                    type="button"
                    onClick={handleCopySelected}
                    className="py-1 rounded bg-violet-500/20 hover:bg-violet-500/35 border border-violet-400/50 text-[9px] font-pixel text-violet-200 cursor-pointer"
                  >
                    COPY
                  </button>
                  <button
                    type="button"
                    onClick={handleDuplicateSelected}
                    className="py-1 rounded bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/50 text-[9px] font-pixel text-sky-200 cursor-pointer"
                  >
                    CLONE
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteSelected}
                    className="py-1 rounded bg-red-500/20 hover:bg-red-500/35 border border-red-400/50 text-[9px] font-pixel text-red-200 cursor-pointer"
                  >
                    DEL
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
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <div className="w-11 h-9 rounded bg-[#131c2c] border border-sky-400/50 flex items-center justify-center shrink-0">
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
                <div className="grid grid-cols-4 gap-1">
                  <button
                    type="button"
                    onClick={() => handleRotateAction()}
                    className="py-1 rounded bg-amber-500/20 hover:bg-amber-500/35 border border-amber-400/50 text-[9px] font-pixel text-amber-200 cursor-pointer"
                  >
                    ROT [R]
                  </button>
                  <button
                    type="button"
                    onClick={handleCopySelected}
                    className="py-1 rounded bg-violet-500/20 hover:bg-violet-500/35 border border-violet-400/50 text-[9px] font-pixel text-violet-200 cursor-pointer"
                  >
                    COPY
                  </button>
                  <button
                    type="button"
                    onClick={handleDuplicateSelected}
                    className="py-1 rounded bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/50 text-[9px] font-pixel text-sky-200 cursor-pointer"
                  >
                    CLONE
                  </button>
                  <button
                    type="button"
                    onClick={handleDeleteSelected}
                    className="py-1 rounded bg-red-500/20 hover:bg-red-500/35 border border-red-400/50 text-[9px] font-pixel text-red-200 cursor-pointer"
                  >
                    DEL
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
            ) : mode === 'place_prefab' ? (
              <div className="flex items-center gap-2.5">
                <PrefabMiniPreview id={activePrefabMeta.id} />
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] font-pixel text-amber-300 truncate">
                    {activePrefabMeta.label} ({activePrefabMeta.w}×{activePrefabMeta.h})
                  </div>
                  <div className="text-[10px] text-slate-400 leading-tight">
                    Click map to stamp • Esc to cancel
                  </div>
                </div>
              </div>
            ) : mode === 'place_furniture' ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <div className="w-11 h-9 rounded bg-[#131c2c] border border-amber-400/50 flex items-center justify-center shrink-0">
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
                      aria-pressed={placeDir === d.dir}
                      onClick={() => setPlaceDir(d.dir)}
                      className={`py-1 rounded text-[10px] font-pixel border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 ${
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
                        ROT [R]
                      </button>
                    )}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {mode === 'brush'
                      ? 'Click & drag to paint floor or walls.'
                      : mode === 'rect_fill'
                      ? 'Drag a rectangle to fill tiles.'
                      : mode === 'fill'
                      ? 'Click any region to flood fill contiguous tiles.'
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
                {mode === 'eyedropper'
                  ? 'Click any furniture or tile to sample its type and direction into your active tool.'
                  : mode === 'spawn'
                  ? 'Click any walkable floor tile to move the green SPAWN point.'
                  : mode === 'rotate'
                  ? 'Click any furniture, wall, window, divider, or railing to rotate 90°.'
                  : mode === 'delete'
                  ? 'Click or drag across objects to erase them. Right-click any object to instant-delete!'
                  : 'Drag a box to multi-select • Ctrl+C/V copy across floors • Right-drag or Space+drag to pan.'}
              </div>
            )}
          </div>

          {/* Catalog Tabs */}
          <div className="flex border-b border-[#243247] bg-[#0d1422] shrink-0">
            <button
              type="button"
              aria-pressed={catalogTab === 'furniture'}
              onClick={() => setCatalogTab('furniture')}
              className={`flex-1 py-2 text-[9px] font-pixel cursor-pointer border-b-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 ${
                catalogTab === 'furniture'
                  ? 'border-amber-400 text-amber-300 bg-[#131c2c]'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              FURNITURE ({FURNITURE_CHOICES.length})
            </button>
            <button
              type="button"
              aria-pressed={catalogTab === 'tiles'}
              onClick={() => setCatalogTab('tiles')}
              className={`flex-1 py-2 text-[9px] font-pixel cursor-pointer border-b-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 ${
                catalogTab === 'tiles'
                  ? 'border-amber-400 text-amber-300 bg-[#131c2c]'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              TILES ({TILE_CHOICES.length})
            </button>
            <button
              type="button"
              aria-pressed={catalogTab === 'prefabs'}
              onClick={() => setCatalogTab('prefabs')}
              className={`flex-1 py-2 text-[9px] font-pixel cursor-pointer border-b-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60 ${
                catalogTab === 'prefabs'
                  ? 'border-amber-400 text-amber-300 bg-[#131c2c]'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              PREFABS ({PREFAB_STAMPS.length})
            </button>
          </div>

          {/* Catalog Search */}
          <div className="px-2.5 pt-2 pb-1.5 border-b border-[#1c2940] bg-[#0f1726] shrink-0">
            <div className="relative">
              <input
                type="text"
                value={catalogQuery}
                onChange={(e) => setCatalogQuery(e.target.value)}
                placeholder={`Search ${catalogTab}...`}
                aria-label={`Search ${catalogTab}`}
                className="w-full h-6 pl-2 pr-6 rounded bg-[#0b101b] border border-[#243247] focus:border-amber-400/70 focus:outline-none text-[11px] text-slate-200 placeholder:text-slate-500"
              />
              {catalogQuery && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setCatalogQuery('')}
                  title="Clear search"
                  className="absolute right-1 top-1/2 -translate-y-1/2 w-4 h-4 rounded flex items-center justify-center text-[10px] text-slate-400 hover:text-slate-100 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
                >
                  ×
                </button>
              )}
            </div>
          </div>

          {/* Catalog Grid */}
          <div className="flex-1 overflow-y-auto p-2.5">
            {catalogTab === 'furniture' ? (
              filteredFurniture.length === 0 ? (
                <div className="py-6 text-center text-[11px] text-slate-500">
                  No furniture matches &ldquo;{catalogQuery.trim()}&rdquo;
                </div>
              ) : (
              <div className="grid grid-cols-3 gap-1.5">
                {filteredFurniture.map((ft) => {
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
              )
            ) : catalogTab === 'tiles' ? (
              filteredTiles.length === 0 ? (
                <div className="py-6 text-center text-[11px] text-slate-500">
                  No tiles match &ldquo;{catalogQuery.trim()}&rdquo;
                </div>
              ) : (
              <div className="grid grid-cols-3 gap-1.5">
                {filteredTiles.map((t) => {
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
              )
            ) : filteredPrefabs.length === 0 ? (
              <div className="py-6 text-center text-[11px] text-slate-500">
                No prefabs match &ldquo;{catalogQuery.trim()}&rdquo;
              </div>
            ) : (
              <div className="space-y-2">
                {filteredPrefabs.map((stamp) => {
                  const selected = mode === 'place_prefab' && activePrefab === stamp.id;
                  return (
                    <button
                      key={stamp.id}
                      type="button"
                      onClick={() => {
                        setActivePrefab(stamp.id);
                        setMode('place_prefab');
                        setPreview25D(false);
                        soundEngine.playSfx('uiClick');
                        flashStatus(`Prefab ready: ${stamp.label} — click map to stamp`);
                      }}
                      className={`w-full p-2 rounded border text-left flex items-center gap-2.5 cursor-pointer transition-colors ${
                        selected
                          ? 'bg-amber-500/20 border-amber-400 text-amber-100'
                          : 'bg-[#0b101b] border-[#243247] hover:border-slate-500 text-slate-200'
                      }`}
                    >
                      <PrefabMiniPreview id={stamp.id} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-pixel text-[10px] text-amber-200 truncate">
                            {stamp.label}
                          </span>
                          <span className="text-[9px] font-mono text-slate-400 shrink-0">
                            {stamp.w}×{stamp.h}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400 leading-snug mt-0.5">
                          {stamp.desc}
                        </div>
                      </div>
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
              : mode === 'brush' ||
                mode === 'rect_fill' ||
                mode === 'wall_box' ||
                mode === 'fill' ||
                mode === 'place_furniture' ||
                mode === 'place_prefab' ||
                mode === 'eyedropper'
              ? 'cursor-crosshair'
              : mode === 'select'
              ? 'cursor-default'
              : 'cursor-pointer'
          }`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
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
              aria-label="Rotate (R)"
              onClick={() => handleRotateAction()}
              title="Rotate (R)"
              className="w-6 h-6 rounded bg-amber-500/20 hover:bg-amber-500/40 border border-amber-400/50 text-amber-200 text-xs flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
            >
              ↻
            </button>
            <button
              type="button"
              aria-label="Copy across floors (Ctrl+C)"
              onClick={handleCopySelected}
              title="Copy across floors (Ctrl+C)"
              className="w-6 h-6 rounded bg-violet-500/20 hover:bg-violet-500/40 border border-violet-400/50 text-violet-200 text-[10px] font-pixel flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
            >
              C
            </button>
            <button
              type="button"
              aria-label="Clone (Ctrl+D)"
              onClick={handleDuplicateSelected}
              title="Clone (Ctrl+D)"
              className="w-6 h-6 rounded bg-sky-500/20 hover:bg-sky-500/40 border border-sky-400/50 text-sky-200 text-xs flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
            >
              ⧉
            </button>
            <button
              type="button"
              aria-label="Delete (Del)"
              onClick={handleDeleteSelected}
              title="Delete (Del)"
              className="w-6 h-6 rounded bg-red-500/25 hover:bg-red-500/50 border border-red-400/60 text-red-200 text-xs flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/60"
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
      <footer className="h-7 shrink-0 bg-[#0d1422] border-t border-[#243247] px-2.5 flex items-center justify-between gap-2 text-[10px] font-mono text-slate-400 overflow-hidden whitespace-nowrap">
        <div className="flex items-center gap-2 min-w-0 truncate whitespace-nowrap">
          <span className="text-amber-300 font-bold shrink-0">{activeFloor.shortLabel}</span>
          <span className="text-slate-600 shrink-0">|</span>
          <span className="shrink-0">
            Tile ({cursorReadout.tx},{cursorReadout.ty}) ({cursorReadout.px},{cursorReadout.py}px)
          </span>
          <span className="text-slate-600 shrink-0">|</span>
          <span className="shrink-0">
            {draft.width}×{draft.height}
          </span>
          <span className="text-slate-600 shrink-0">|</span>
          <span className="shrink-0">{draft.furniture.length} obj</span>
          <span className="text-slate-600 shrink-0">|</span>
          <span className="shrink-0">{draft.zones.length} zones</span>
          <span className="text-slate-600 shrink-0">|</span>
          <span className={`shrink-0 ${snapPx === 32 ? 'text-amber-300' : 'text-sky-300'}`}>
            Snap:{SNAP_OPTIONS.find((o) => o.px === snapPx)?.label ?? `${snapPx}px`}
          </span>
          {clipboardCount > 0 && (
            <>
              <span className="text-slate-600 shrink-0">|</span>
              <span className="text-violet-300 shrink-0">Clip:{clipboardCount}</span>
            </>
          )}
        </div>
        <div className="hidden lg:flex items-center gap-2 text-slate-500 min-w-0 truncate whitespace-nowrap">
          <span>V Sel</span>
          <span>B Brush</span>
          <span>G Rect</span>
          <span>F Fill</span>
          <span>I Pick</span>
          <span>R Rot</span>
          <span>S Snap</span>
          <span>Ctrl+C/V</span>
          <span>Ctrl+Z/Y</span>
          <span>Ctrl+S</span>
        </div>
      </footer>
    </div>
  );
};
