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
  findTopFurnitureAt,
  MAX_MAP_HEIGHT,
  MAX_MAP_WIDTH,
  MIN_MAP_HEIGHT,
  MIN_MAP_WIDTH,
  resizeOfficeLayout,
  snapTileCoord,
} from '../engine/mapEditorUtils';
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
  deskAssignments: DeskAssignment[];
  deskCustomizations: Record<string, DeskCustomization>;
  floorLampStates: Record<string, boolean>;
  lighting: LightingMode;
  onSave: (nextLayout: OfficeLayout) => Promise<void>;
  onResetDefault: (defaultLayout: OfficeLayout) => Promise<void>;
  onCancel: () => void;
}

const MAX_UNDO = 50;
const SNAP_OPTIONS = [1, 4, 8, 32] as const;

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
  deskAssignments,
  deskCustomizations,
  floorLampStates,
  lighting,
  onSave,
  onResetDefault,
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
  const [selectedId, setSelectedId] = useState<string | null>(null);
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
  const selectedIdRef = useRef<string | null>(selectedId);
  selectedIdRef.current = selectedId;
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
        id: string;
        offX: number;
        offY: number;
        before: OfficeLayout;
        moved: boolean;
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
    ): { next: OfficeLayout; removedLabel: string; removedId?: string } | null => {
      const hit = findTopFurnitureAt(layout, fx, fy);
      if (hit) {
        const next = cloneLayout(layout);
        next.furniture = next.furniture.filter((f) => f.id !== hit.id);
        return {
          next,
          removedLabel: FURNITURE_SPECS[hit.type].label,
          removedId: hit.id,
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
    if (selectedIdRef.current && !previous.furniture.some((f) => f.id === selectedIdRef.current)) {
      setSelectedId(null);
    }
    setDirty(true);
    soundEngine.playSfx('uiClick');
    flashStatus('Undo');
  }, [flashStatus]);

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
      const cur = draftRef.current;
      const target = selectedIdRef.current
        ? cur.furniture.find((f) => f.id === selectedIdRef.current) ?? null
        : fallbackFx !== undefined && fallbackFy !== undefined
        ? findTopFurnitureAt(cur, fallbackFx, fallbackFy)
        : null;
      if (!target) return;

      const next = cloneLayout(cur);
      const item = next.furniture.find((f) => f.id === target.id);
      if (!item) return;
      const nextDir = rotateDirectionCW(item.dir ?? (item.type === 'chair' ? 'up' : 'down'));
      const { w, h } = getRotatedFootprint(item.type, nextDir);
      item.dir = nextDir;
      item.w = w;
      item.h = h;
      item.x = Math.max(0, Math.min(next.width - w, item.x));
      item.y = Math.max(0, Math.min(next.height - h, item.y));
      commitLayout(next);
      setSelectedId(item.id);
      soundEngine.playSfx('uiClick');
      flashStatus(`Rotated ${FURNITURE_SPECS[item.type].label} (${nextDir.toUpperCase()})`);
    },
    [commitLayout, flashStatus]
  );

  const handleDuplicateSelected = useCallback(() => {
    const id = selectedIdRef.current;
    if (!id) return;
    const cur = draftRef.current;
    const src = cur.furniture.find((f) => f.id === id);
    if (!src) return;
    const offset = snapPxRef.current >= 32 ? 1 : 0.5;
    const { layout: next, item } = createPlacedFurniture(
      cur,
      src.type,
      src.x + offset,
      src.y + offset,
      src.dir ?? (src.type === 'chair' ? 'up' : 'down')
    );
    commitLayout(next);
    setSelectedId(item.id);
    soundEngine.playSfx('uiClick');
    flashStatus(`Duplicated ${FURNITURE_SPECS[src.type].label}`);
  }, [commitLayout, flashStatus]);

  const handleDeleteSelected = useCallback(() => {
    const id = selectedIdRef.current;
    if (!id) return;
    const cur = draftRef.current;
    const idx = cur.furniture.findIndex((f) => f.id === id);
    if (idx < 0) return;
    const next = cloneLayout(cur);
    const [removed] = next.furniture.splice(idx, 1);
    commitLayout(next);
    setSelectedId(null);
    soundEngine.playSfx('uiClick');
    flashStatus(`Deleted ${FURNITURE_SPECS[removed.type].label}`);
  }, [commitLayout, flashStatus]);

  const handleNudgeSelected = useCallback(
    (dxPx: number, dyPx: number) => {
      const id = selectedIdRef.current;
      if (!id) return;
      const cur = draftRef.current;
      const itemSrc = cur.furniture.find((f) => f.id === id);
      if (!itemSrc) return;
      const nx = Math.max(0, Math.min(cur.width - itemSrc.w, itemSrc.x + dxPx / TILE_SIZE));
      const ny = Math.max(0, Math.min(cur.height - itemSrc.h, itemSrc.y + dyPx / TILE_SIZE));
      if (Math.abs(nx - itemSrc.x) < 1e-6 && Math.abs(ny - itemSrc.y) < 1e-6) return;
      const next = cloneLayout(cur);
      const item = next.furniture.find((f) => f.id === id);
      if (!item) return;
      item.x = nx;
      item.y = ny;
      commitLayout(next);
    },
    [commitLayout]
  );

  const handleSave = useCallback(async () => {
    if (saving) return;
    setSaving(true);
    try {
      await onSave(cloneLayout(draftRef.current));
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
    if (selectedIdRef.current && !next.furniture.some((f) => f.id === selectedIdRef.current)) {
      setSelectedId(null);
    }
    fitView(next);
    soundEngine.playSfx('uiClick');
    flashStatus(`Resized map to ${width}×${height}`);
  }, [commitLayout, fitView, flashStatus, heightInput, widthInput]);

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
    setSelectedId(null);
    soundEngine.playSfx('uiClick');
    flashStatus('Cleared all objects');
  }, [commitLayout, flashStatus]);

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
    setSelectedId(null);
    fitView(shell);
    soundEngine.playSfx('uiClick');
    flashStatus(`Created empty ${width}×${height} room`);
  }, [activeTile, commitLayout, fitView, flashStatus, heightInput, widthInput]);

  const handleResetDefault = useCallback(async () => {
    if (saving) return;
    if (!window.confirm('Reset the live office back to the built-in default layout?')) {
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
      setSelectedId(null);
      setWidthInput(String(def.width));
      setHeightInput(String(def.height));
      fitView(def);
      flashStatus('Reset to default office layout');
    } catch (e) {
      flashStatus(e instanceof Error ? e.message : 'Reset failed');
    } finally {
      setSaving(false);
    }
  }, [fitView, flashStatus, onResetDefault, saving]);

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
          const curSnap = snapPxRef.current;
          const hover = hoverRef.current;
          const dragPayload = catalogDragRef.current;
          let editorPreview: EditorPreview | undefined;

          if (!preview25DRef.current) {
            if (dragPayload?.kind === 'furniture') {
              const fp = getRotatedFootprint(dragPayload.furniture, dragPayload.dir);
              editorPreview = {
                active: true,
                showGrid: showGridRef.current,
                showSpawn: true,
                rectPreview: rectPreviewRef.current,
                selectedId: selectedIdRef.current,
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
                showGrid: showGridRef.current,
                showSpawn: true,
                rectPreview: rectPreviewRef.current,
                selectedId: selectedIdRef.current,
                hoverTileX: snapTileCoord(hover.fx, curSnap),
                hoverTileY: snapTileCoord(hover.fy, curSnap),
                placeType: fType,
                w: fp.w,
                h: fp.h,
                dir: fDir,
                valid: true,
              };
            } else {
              editorPreview = {
                active: true,
                showGrid: showGridRef.current,
                showSpawn: true,
                rectPreview: rectPreviewRef.current,
                selectedId: selectedIdRef.current,
                dangerHoverId:
                  curMode === 'delete'
                    ? findTopFurnitureAt(draftRef.current, hover.fx, hover.fy)?.id ?? null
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
            editorPreview,
          });

          const bar = floatingBarRef.current;
          if (bar) {
            const selId = selectedIdRef.current;
            const sel =
              selId && !preview25DRef.current
                ? draftRef.current.furniture.find((f) => f.id === selId) ?? null
                : null;
            if (sel) {
              const p = projectWorld(
                (sel.x + sel.w / 2) * TILE_SIZE,
                sel.y * TILE_SIZE,
                0,
                cameraRef.current,
                rect.width,
                rect.height
              );
              const cx = Math.max(76, Math.min(rect.width - 76, p.sx));
              const cy = Math.max(44, Math.min(rect.height - 12, p.sy));
              bar.style.display = 'flex';
              bar.style.transform = `translate3d(${Math.round(cx)}px, ${Math.round(cy - 8)}px, 0) translate(-50%, -100%)`;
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

      if (key === 'r' || key === 'f') {
        e.preventDefault();
        handleRotateAction(hoverRef.current.fx, hoverRef.current.fy);
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedIdRef.current) {
          e.preventDefault();
          handleDeleteSelected();
        }
        return;
      }
      if (e.key === 'Escape') {
        rectPreviewRef.current = null;
        dragStateRef.current = null;
        setCatalogDrag(null);
        setSelectedId(null);
        if (modeRef.current !== 'select') setMode('select');
        return;
      }

      if (selectedIdRef.current) {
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
          if (!activeTileRef.current.startsWith('wall_') && !activeTileRef.current.startsWith('divider_') && activeTileRef.current !== 'window') {
            setActiveTile('wall_top');
          }
        } else if (key === '5' || key === 'x') {
          setMode('delete');
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spaceHeldRef.current = false;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    handleDeleteSelected,
    handleDuplicateSelected,
    handleNudgeSelected,
    handleRedo,
    handleRotateAction,
    handleSave,
    handleUndo,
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
      const curSnap = snapPxRef.current;

      if (curMode === 'select') {
        const hit = findTopFurnitureAt(cur, pt.fx, pt.fy);
        if (hit) {
          setSelectedId(hit.id);
          dragStateRef.current = {
            kind: 'move_furniture',
            id: hit.id,
            offX: pt.fx - hit.x,
            offY: pt.fy - hit.y,
            before: cloneLayout(cur),
            moved: false,
          };
        } else {
          setSelectedId(null);
          dragStateRef.current = { kind: 'pan', lastX: e.clientX, lastY: e.clientY };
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
        const sx = snapTileCoord(pt.fx, curSnap);
        const sy = snapTileCoord(pt.fy, curSnap);
        const { layout: next, item } = createPlacedFurniture(
          cur,
          activeFurnitureRef.current,
          sx,
          sy,
          placeDirRef.current
        );
        commitLayout(next);
        setSelectedId(item.id);
        soundEngine.playSfx('uiClick');
        return;
      }

      if (curMode === 'rotate') {
        const hit = findTopFurnitureAt(cur, pt.fx, pt.fy);
        if (hit) {
          setSelectedId(hit.id);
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
          if (res.removedId && selectedIdRef.current === res.removedId) {
            setSelectedId(null);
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
    [commitLayout, flashStatus, handleRotateAction, updateHover]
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
          if (res.removedId && selectedIdRef.current === res.removedId) {
            setSelectedId(null);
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

      if (drag.kind === 'move_furniture') {
        const cur = draftRef.current;
        const item = cur.furniture.find((f) => f.id === drag.id);
        if (!item) return;
        const rawX = pt.fx - drag.offX;
        const rawY = pt.fy - drag.offY;
        const nx = Math.max(0, Math.min(cur.width - item.w, snapTileCoord(rawX, snapPxRef.current)));
        const ny = Math.max(0, Math.min(cur.height - item.h, snapTileCoord(rawY, snapPxRef.current)));
        if (Math.abs(nx - item.x) < 1e-6 && Math.abs(ny - item.y) < 1e-6) return;
        const next = cloneLayout(cur);
        const target = next.furniture.find((f) => f.id === drag.id);
        if (!target) return;
        target.x = nx;
        target.y = ny;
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
    [updateHover]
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
          if (res.removedId && selectedIdRef.current === res.removedId) {
            setSelectedId(null);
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
      } else if (drag.kind === 'move_furniture' && drag.moved) {
        pushUndoSnapshot(drag.before);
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
        const sx = snapTileCoord(pt.fx - fp.w / 2, snapPxRef.current);
        const sy = snapTileCoord(pt.fy - fp.h / 2, snapPxRef.current);
        const { layout: next, item } = createPlacedFurniture(
          cur,
          payload.furniture,
          sx,
          sy,
          payload.dir
        );
        commitLayout(next);
        setSelectedId(item.id);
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

  const selectedItem = selectedId
    ? draft.furniture.find((f) => f.id === selectedId) ?? null
    : null;

  const isTileTool = mode === 'brush' || mode === 'rect_fill' || mode === 'wall_box';
  const zoomLabel = `${Math.round(ZOOM_STEPS[zoomIndex] * 100)}%`;

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-[#0b101b] text-slate-100 select-none">
      {/* Top Studio Toolbar */}
      <header className="h-13 shrink-0 bg-[#101829] border-b border-[#243247] px-3 flex items-center justify-between gap-2 overflow-x-auto">
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-2 pr-2 border-r border-[#243247]">
            <span className="w-2 h-2 rounded-full bg-amber-400" />
            <span className="font-pixel text-xs font-bold text-amber-300 tracking-wide">
              MAP EDITOR STUDIO
            </span>
            {dirty && (
              <span className="text-[9px] font-pixel px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-200">
                UNSAVED
              </span>
            )}
          </div>

          {/* Map Size Controls */}
          <div className="flex items-center gap-1 bg-[#0b101b] border border-[#243247] rounded px-1.5 py-1">
            <input
              type="number"
              min={MIN_MAP_WIDTH}
              max={MAX_MAP_WIDTH}
              value={widthInput}
              onChange={(e) => setWidthInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleResize();
              }}
              className="w-11 bg-[#131c2c] border border-slate-700 rounded px-1 py-0.5 text-[11px] font-mono text-center text-white focus:outline-none focus:border-amber-400"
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
              className="w-11 bg-[#131c2c] border border-slate-700 rounded px-1 py-0.5 text-[11px] font-mono text-center text-white focus:outline-none focus:border-amber-400"
              title={`Height (${MIN_MAP_HEIGHT}-${MAX_MAP_HEIGHT})`}
            />
            <button
              type="button"
              onClick={handleResize}
              className="px-2 py-0.5 rounded bg-sky-600/80 hover:bg-sky-500 text-[10px] font-pixel text-white cursor-pointer"
            >
              RESIZE
            </button>
          </div>

          <button
            type="button"
            onClick={handleEmptyRoom}
            className="px-2 py-1 rounded bg-[#131c2c] hover:bg-[#1e293b] border border-[#243247] text-[10px] font-pixel text-slate-200 cursor-pointer"
            title="Start from a blank room shell"
          >
            EMPTY ROOM
          </button>
          <button
            type="button"
            onClick={handleClearObjects}
            disabled={draft.furniture.length === 0}
            className="px-2 py-1 rounded bg-[#131c2c] hover:bg-red-950/60 border border-[#243247] hover:border-red-500/50 text-[10px] font-pixel text-slate-200 hover:text-red-200 cursor-pointer disabled:opacity-35"
            title="Remove all placed objects (keep floor & walls)"
          >
            CLEAR OBJECTS
          </button>
          <button
            type="button"
            onClick={handleResetDefault}
            disabled={saving}
            className="px-2 py-1 rounded bg-[#131c2c] hover:bg-red-950/60 border border-[#243247] hover:border-red-500/50 text-[10px] font-pixel text-slate-300 hover:text-red-200 cursor-pointer disabled:opacity-40"
            title="Reset live office to default template"
          >
            RESET DEFAULT
          </button>
        </div>

        {/* Center Undo/Redo, Snap, Grid, View, Zoom */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleUndo}
            disabled={undoStack.length === 0}
            className="px-2 py-1 rounded bg-[#131c2c] hover:bg-[#1e293b] border border-[#243247] text-[10px] font-pixel text-slate-200 cursor-pointer disabled:opacity-35"
            title="Undo (Ctrl+Z)"
          >
            ↶ UNDO
          </button>
          <button
            type="button"
            onClick={handleRedo}
            disabled={redoStack.length === 0}
            className="px-2 py-1 rounded bg-[#131c2c] hover:bg-[#1e293b] border border-[#243247] text-[10px] font-pixel text-slate-200 cursor-pointer disabled:opacity-35"
            title="Redo (Ctrl+Y)"
          >
            ↷ REDO
          </button>

          <div className="flex items-center gap-0.5 bg-[#0b101b] border border-[#243247] rounded p-0.5">
            {SNAP_OPTIONS.map((px) => (
              <button
                key={px}
                type="button"
                onClick={() => setSnapPx(px)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-pixel cursor-pointer ${
                  snapPx === px
                    ? 'bg-sky-500 text-slate-950 font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
                title={`Snap furniture to ${px}px`}
              >
                {px}px
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowGrid((g) => !g)}
            className={`px-2 py-1 rounded border text-[10px] font-pixel cursor-pointer ${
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
            className={`px-2 py-1 rounded border text-[10px] font-pixel flex items-center gap-1 cursor-pointer ${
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
            <div className="flex items-center gap-0.5">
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

          <div className="flex items-center gap-0.5 bg-[#0b101b] border border-[#243247] rounded p-0.5">
            <button
              type="button"
              onClick={() => handleZoomStep(-1)}
              className="px-1.5 py-0.5 rounded hover:bg-[#1e293b] text-xs font-mono text-slate-200 cursor-pointer"
              title="Zoom out"
            >
              -
            </button>
            <span className="text-[10px] font-mono text-slate-300 w-9 text-center">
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
            <button
              type="button"
              onClick={() => fitView()}
              className="p-1 rounded hover:bg-[#1e293b] text-amber-300 cursor-pointer"
              title="Fit whole map"
            >
              <IconFit className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Right Cancel / Save & Publish */}
        <div className="flex items-center gap-1.5 shrink-0 pl-2 border-l border-[#243247]">
          <button
            type="button"
            disabled={saving}
            onClick={handleCancel}
            className="px-3 py-1.5 rounded bg-[#131c2c] hover:bg-[#1e293b] border border-slate-600 text-[11px] font-pixel text-slate-200 cursor-pointer disabled:opacity-40"
          >
            CANCEL
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="px-3.5 py-1.5 rounded bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-pixel font-bold text-[11px] shadow cursor-pointer disabled:opacity-50"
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
                          activeTile !== 'window'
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
            {mode === 'select' && selectedItem ? (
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
                <div>
                  <div className="text-[11px] font-pixel text-amber-300">
                    {TILE_CHOICES.find((t) => t.id === activeTile)?.label ?? activeTile}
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
                  ? 'Click any furniture item on the map to rotate it 90°.'
                  : mode === 'delete'
                  ? 'Click or drag across objects to erase them. Tip: Right-click any object in any tool to instant-delete!'
                  : 'Click an object to drag/rotate/delete it, right-click any object to instant-delete, or drag items out of the catalog.'}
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
                      className={`p-1.5 rounded border flex flex-col items-center gap-1 cursor-grab active:cursor-grabbing ${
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
                      <span className="text-[9px] leading-tight text-center truncate w-full">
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
                      className={`p-1.5 rounded border flex flex-col items-center gap-1 cursor-grab active:cursor-grabbing ${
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
                      <span className="text-[9px] leading-tight text-center truncate w-full">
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
      <footer className="h-7 shrink-0 bg-[#0d1422] border-t border-[#243247] px-3 flex items-center justify-between text-[10px] font-mono text-slate-400">
        <div className="flex items-center gap-3">
          <span>
            Tile ({cursorReadout.tx}, {cursorReadout.ty}) • ({cursorReadout.px}px, {cursorReadout.py}
            px)
          </span>
          <span className="text-slate-600">|</span>
          <span>
            Map {draft.width}×{draft.height}
          </span>
          <span className="text-slate-600">|</span>
          <span>{draft.furniture.length} objects</span>
          <span className="text-slate-600">|</span>
          <span>{draft.zones.length} zones</span>
        </div>
        <div className="hidden md:flex items-center gap-3 text-slate-500">
          <span>V Select</span>
          <span>B Brush</span>
          <span>G Fill</span>
          <span>W Wall Box</span>
          <span>X Erase</span>
          <span>R Rotate</span>
          <span>Right-Click Delete</span>
          <span>Ctrl+Z/Y Undo/Redo</span>
          <span>Ctrl+S Publish</span>
          <span>Space+Drag Pan</span>
        </div>
      </footer>
    </div>
  );
};
