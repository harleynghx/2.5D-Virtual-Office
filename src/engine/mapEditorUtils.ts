import { cloneLayout, FURNITURE_SPECS, getRotatedFootprint } from '../data/defaultOffice';
import type { Direction } from '../types/avatar';
import {
  TILE_SIZE,
  type FloorTheme,
  type FurnitureItem,
  type FurnitureType,
  type OfficeFloor,
  type OfficeLayout,
  type TileType,
  type ZoneLabel,
} from '../types/office';
import { MAX_FLOORS, MAX_TOTAL_TILES } from './floorUtils';
import { isBaseTileBlocking } from './pathfinding';

export const MIN_MAP_WIDTH = 14;
export const MAX_MAP_WIDTH = 96;
export const MIN_MAP_HEIGHT = 10;
export const MAX_MAP_HEIGHT = 64;

export function snapTileCoord(tileVal: number, snapPx: number): number {
  const safeSnap = Math.max(1, snapPx);
  return Math.round((tileVal * TILE_SIZE) / safeSnap) * (safeSnap / TILE_SIZE);
}

export function clampMapDimensions(rawW: number, rawH: number): { width: number; height: number } {
  const width = Math.max(MIN_MAP_WIDTH, Math.min(MAX_MAP_WIDTH, Math.round(rawW) || MIN_MAP_WIDTH));
  const height = Math.max(MIN_MAP_HEIGHT, Math.min(MAX_MAP_HEIGHT, Math.round(rawH) || MIN_MAP_HEIGHT));
  return { width, height };
}

export function resizeOfficeLayout(
  layout: OfficeLayout,
  rawW: number,
  rawH: number
): OfficeLayout {
  const { width: nextW, height: nextH } = clampMapDimensions(rawW, rawH);
  const oldW = layout.width;
  const oldH = layout.height;

  const outerCornerTile: TileType = layout.tiles[0]?.[0] ?? 'wall_top';
  const hasVoidBorder =
    outerCornerTile === 'floor_void' ||
    (layout.tiles[0]?.[oldW - 1] === 'floor_void' &&
      layout.tiles[oldH - 1]?.[0] === 'floor_void');
  const usesWallTopBorder = !hasVoidBorder && outerCornerTile === 'wall_top';
  const outerEdgeTile: TileType = hasVoidBorder
    ? 'floor_void'
    : usesWallTopBorder
    ? 'wall_top'
    : outerCornerTile;

  // Detect dominant row-1 shell wall type (wall_front vs wall_arcade vs railing)
  let topWallCounts = { wall_front: 0, wall_arcade: 0, railing: 0 };
  const row1 = layout.tiles[1];
  if (row1) {
    for (let x = 1; x < oldW - 1; x++) {
      const t = row1[x];
      if (t === 'wall_arcade') topWallCounts.wall_arcade++;
      else if (t === 'railing' || t === 'railing_v') topWallCounts.railing++;
      else if (t === 'wall_front' || t === 'window') topWallCounts.wall_front++;
    }
  }
  const topWallTile: TileType =
    topWallCounts.wall_arcade > topWallCounts.wall_front &&
    topWallCounts.wall_arcade >= topWallCounts.railing
      ? 'wall_arcade'
      : topWallCounts.railing > topWallCounts.wall_front &&
        topWallCounts.railing > topWallCounts.wall_arcade
      ? 'railing'
      : 'wall_front';

  // Detect dominant inner walkable floor tile so expanding 3F arcade uses floor_arcade, etc.
  const floorFreq = new Map<TileType, number>();
  for (let y = 1; y < oldH - 1; y++) {
    const r = layout.tiles[y];
    if (!r) continue;
    for (let x = 1; x < oldW - 1; x++) {
      const t = r[x];
      if (t && t.startsWith('floor_') && t !== 'floor_void') {
        floorFreq.set(t, (floorFreq.get(t) ?? 0) + 1);
      }
    }
  }
  let defaultInnerFloor: TileType = 'floor_check';
  let bestFreq = 0;
  for (const [t, count] of floorFreq.entries()) {
    if (count > bestFreq) {
      bestFreq = count;
      defaultInnerFloor = t;
    }
  }

  const preserveRow1Tiles = new Set<TileType>([
    'wall_front',
    'wall_arcade',
    'window',
    'railing',
    'railing_v',
    'floor_void',
  ]);

  const tiles: TileType[][] = Array.from({ length: nextH }, (_, y) =>
    Array.from({ length: nextW }, (_, x): TileType => {
      if (y === 0 || y === nextH - 1 || x === 0 || x === nextW - 1) {
        return outerEdgeTile;
      }
      if (y < oldH && x < oldW) {
        const prevTile = layout.tiles[y]?.[x] ?? defaultInnerFloor;
        const wasOuterBorder = x === 0 || x === oldW - 1 || y === 0 || y === oldH - 1;
        if (wasOuterBorder) {
          if (hasVoidBorder && prevTile === 'floor_void') {
            return 'floor_void';
          }
          if (prevTile === outerEdgeTile || prevTile === 'wall_top') {
            return y === 1 ? topWallTile : defaultInnerFloor;
          }
        }
        if (y === 1 && usesWallTopBorder && !preserveRow1Tiles.has(prevTile)) {
          return topWallTile;
        }
        return prevTile;
      }
      if (hasVoidBorder) {
        return 'floor_void';
      }
      if (y === 1) {
        return topWallTile;
      }
      return defaultInnerFloor;
    })
  );

  const furniture: FurnitureItem[] = [];
  for (const f of layout.furniture) {
    if (f.w > nextW || f.h > nextH) continue;
    const minX = f.x >= 1 && f.w <= nextW - 2 ? 1 : 0;
    const maxX = f.x >= 1 && f.w <= nextW - 2 ? nextW - 1 - f.w : nextW - f.w;
    const minY = f.y >= 2 && f.h <= nextH - 3 ? 2 : 0;
    const maxY = f.y >= 2 && f.h <= nextH - 3 ? nextH - 1 - f.h : nextH - f.h;
    furniture.push({
      ...f,
      meta: f.meta ? { ...f.meta } : undefined,
      x: Math.max(minX, Math.min(Math.max(minX, maxX), f.x)),
      y: Math.max(minY, Math.min(Math.max(minY, maxY), f.y)),
    });
  }
  const finalIds = new Set(furniture.map((f) => f.id));
  for (const f of furniture) {
    if (f.meta?.pairedDeskId && !finalIds.has(f.meta.pairedDeskId)) {
      delete f.meta.pairedDeskId;
    }
  }

  const zones = layout.zones.map((z) => ({
    ...z,
    x: Math.max(1, Math.min(nextW - 2, z.x)),
    y: Math.max(2, Math.min(nextH - 2, z.y)),
  }));

  const spawn = {
    x: Math.max(1, Math.min(nextW - 2, layout.spawn.x)),
    y: Math.max(2, Math.min(nextH - 2, layout.spawn.y)),
  };

  return { width: nextW, height: nextH, tiles, furniture, zones, spawn };
}

export function createBlankOfficeShell(
  rawW: number,
  rawH: number,
  floorTile: TileType = 'floor_check'
): OfficeLayout {
  const { width, height } = clampMapDimensions(rawW, rawH);
  const w1 = Math.max(2, Math.floor(width * 0.28));
  const w2 = Math.min(width - 4, Math.floor(width * 0.7));

  const tiles: TileType[][] = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x): TileType => {
      if (y === 0 || y === height - 1 || x === 0 || x === width - 1) {
        return 'wall_top';
      }
      if (y === 1) {
        if (x === w1 || x === w1 + 1 || x === w2 || x === w2 + 1) {
          return 'window';
        }
        return 'wall_front';
      }
      return floorTile;
    })
  );

  return {
    width,
    height,
    tiles,
    furniture: [],
    zones: [],
    spawn: {
      x: Math.floor(width / 2),
      y: Math.max(2, height - 3),
    },
  };
}

export function applyTileList(
  layout: OfficeLayout,
  coords: Array<{ x: number; y: number }>,
  tile: TileType
): OfficeLayout {
  let changed = false;
  for (const c of coords) {
    if (c.y >= 0 && c.y < layout.height && c.x >= 0 && c.x < layout.width) {
      if (layout.tiles[c.y]?.[c.x] !== tile) {
        changed = true;
        break;
      }
    }
  }
  if (!changed) return layout;

  const next = cloneLayout(layout);
  for (const c of coords) {
    if (c.y >= 0 && c.y < next.height && c.x >= 0 && c.x < next.width && next.tiles[c.y]) {
      next.tiles[c.y][c.x] = tile;
    }
  }
  return next;
}

export function applyTileRectFill(
  layout: OfficeLayout,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  tile: TileType
): OfficeLayout {
  const minX = Math.max(0, Math.min(x0, x1));
  const maxX = Math.min(layout.width - 1, Math.max(x0, x1));
  const minY = Math.max(0, Math.min(y0, y1));
  const maxY = Math.min(layout.height - 1, Math.max(y0, y1));
  const coords: Array<{ x: number; y: number }> = [];
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      coords.push({ x, y });
    }
  }
  return applyTileList(layout, coords, tile);
}

export function applyWallBox(
  layout: OfficeLayout,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  wallTile: TileType
): OfficeLayout {
  const minX = Math.max(0, Math.min(x0, x1));
  const maxX = Math.min(layout.width - 1, Math.max(x0, x1));
  const minY = Math.max(0, Math.min(y0, y1));
  const maxY = Math.min(layout.height - 1, Math.max(y0, y1));

  if (wallTile === 'wall_front') {
    let changed = false;
    for (let y = minY; y <= maxY && !changed; y++) {
      for (let x = minX; x <= maxX; x++) {
        const isCorner = (y === minY || y === maxY) && (x === minX || x === maxX);
        const isLR = x === minX || x === maxX;
        const isTB = y === minY || y === maxY;
        if (!isLR && !isTB) continue;
        const targetTile: TileType = isCorner
          ? 'wall_top'
          : isLR
          ? 'wall_side'
          : 'wall_front';
        if (layout.tiles[y]?.[x] !== targetTile) {
          changed = true;
          break;
        }
      }
    }
    if (!changed) return layout;

    const next = cloneLayout(layout);
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const isCorner = (y === minY || y === maxY) && (x === minX || x === maxX);
        const isLR = x === minX || x === maxX;
        const isTB = y === minY || y === maxY;
        if (!isLR && !isTB) continue;
        if (!next.tiles[y]) continue;
        if (isCorner) next.tiles[y][x] = 'wall_top';
        else if (isLR) next.tiles[y][x] = 'wall_side';
        else next.tiles[y][x] = 'wall_front';
      }
    }
    return next;
  }

  const coords: Array<{ x: number; y: number }> = [];
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (y === minY || y === maxY || x === minX || x === maxX) {
        coords.push({ x, y });
      }
    }
  }
  return applyTileList(layout, coords, wallTile);
}

function isRugType(type: FurnitureType): boolean {
  return type === 'rug_lounge' || type === 'rug_entry' || type === 'yoga_mat';
}

export function getDeskPairedChairPlacement(
  desk: FurnitureItem,
  layout?: Pick<OfficeLayout, 'width' | 'height'>
): { x: number; y: number; dir: Direction } {
  const deskDir = desk.dir ?? 'down';
  let x: number;
  let y: number;
  let dir: Direction;

  if (deskDir === 'up') {
    x = desk.x;
    y = desk.y - 1;
    dir = 'down';
  } else if (deskDir === 'left') {
    x = desk.x - 1;
    y = desk.y;
    dir = 'right';
  } else if (deskDir === 'right') {
    x = desk.x + desk.w;
    y = desk.y;
    dir = 'left';
  } else {
    x = desk.x;
    y = desk.y + desk.h;
    dir = 'up';
  }

  if (layout) {
    const maxX = Math.max(1, layout.width - 2);
    const maxY = Math.max(2, layout.height - 2);
    x = Math.max(1, Math.min(maxX, x));
    y = Math.max(2, Math.min(maxY, y));
  }

  return { x, y, dir };
}

function getDeskChairSlotCenter(desk: FurnitureItem): { cx: number; cy: number } {
  const deskDir = desk.dir ?? 'down';
  if (deskDir === 'up') {
    return { cx: desk.x + desk.w / 2, cy: desk.y - 0.5 };
  }
  if (deskDir === 'left') {
    return { cx: desk.x - 0.5, cy: desk.y + desk.h / 2 };
  }
  if (deskDir === 'right') {
    return { cx: desk.x + desk.w + 0.5, cy: desk.y + desk.h / 2 };
  }
  return { cx: desk.x + desk.w / 2, cy: desk.y + desk.h + 0.5 };
}

function chairDistanceToDeskSlot(desk: FurnitureItem, chair: FurnitureItem): number {
  const chairCx = chair.x + chair.w / 2;
  const chairCy = chair.y + chair.h / 2;
  // Reject chairs overlapping the interior of the desk footprint
  if (
    chairCx > desk.x + 0.05 &&
    chairCx < desk.x + desk.w - 0.05 &&
    chairCy > desk.y + 0.05 &&
    chairCy < desk.y + desk.h - 0.05
  ) {
    return Infinity;
  }
  const { cx, cy } = getDeskChairSlotCenter(desk);
  return Math.hypot(chairCx - cx, chairCy - cy);
}

function isChairSlotBlocked(layout: OfficeLayout, cx: number, cy: number): boolean {
  if (cx < 0 || cy < 0 || cx + 1 > layout.width || cy + 1 > layout.height) {
    return true;
  }
  const samplePoints = [
    [cx + 0.2, cy + 0.2],
    [cx + 0.8, cy + 0.2],
    [cx + 0.2, cy + 0.8],
    [cx + 0.8, cy + 0.8],
  ];
  for (const [px, py] of samplePoints) {
    if (isBaseTileBlocking(layout, Math.floor(px), Math.floor(py))) {
      return true;
    }
  }
  const eps = 0.05;
  for (const f of layout.furniture) {
    if (isRugType(f.type) || f.type === 'spark_pet') continue;
    if (
      cx + eps < f.x + f.w &&
      cx + 1 - eps > f.x &&
      cy + eps < f.y + f.h &&
      cy + 1 - eps > f.y
    ) {
      return true;
    }
  }
  return false;
}

export function findPairedChairForDesk(
  layout: OfficeLayout,
  deskId: string
): FurnitureItem | undefined {
  return layout.furniture.find(
    (f) => f.type === 'chair' && f.meta?.pairedDeskId === deskId
  );
}

export function findUnpairedDeskForChair(
  layout: OfficeLayout,
  chair: FurnitureItem
): FurnitureItem | undefined {
  const pairedDeskIds = new Set<string>();
  for (const f of layout.furniture) {
    if (f.type === 'chair' && f.id !== chair.id && f.meta?.pairedDeskId) {
      pairedDeskIds.add(f.meta.pairedDeskId);
    }
  }

  let bestDesk: FurnitureItem | undefined;
  let bestDist = Infinity;
  for (const f of layout.furniture) {
    if (f.type !== 'desk_slot') continue;
    if (pairedDeskIds.has(f.id)) continue;
    const dist = chairDistanceToDeskSlot(f, chair);
    if (dist <= 1.1 && dist < bestDist) {
      bestDist = dist;
      bestDesk = f;
    }
  }
  return bestDesk;
}

const ensureDeskChairsCache = new WeakMap<OfficeLayout, OfficeLayout>();

export function ensureDeskChairs(layout: OfficeLayout): OfficeLayout {
  const cached = ensureDeskChairsCache.get(layout);
  if (cached) return cached;

  const deskIds = new Set<string>();
  for (const f of layout.furniture) {
    if (f.type === 'desk_slot') deskIds.add(f.id);
  }
  if (deskIds.size === 0) {
    ensureDeskChairsCache.set(layout, layout);
    return layout;
  }

  const pairedDeskIds = new Set<string>();
  const claimedChairIds = new Set<string>();
  for (const f of layout.furniture) {
    if (f.type === 'chair' && f.meta?.pairedDeskId && deskIds.has(f.meta.pairedDeskId)) {
      pairedDeskIds.add(f.meta.pairedDeskId);
      claimedChairIds.add(f.id);
    }
  }

  let nextFurniture: FurnitureItem[] | null = null;
  let workingLayout: OfficeLayout = layout;
  const ensureMutable = () => {
    if (!nextFurniture) {
      nextFurniture = layout.furniture.map((f) => ({
        ...f,
        meta: f.meta ? { ...f.meta } : undefined,
      }));
      workingLayout = { ...layout, furniture: nextFurniture };
    }
    return nextFurniture;
  };

  for (const desk of layout.furniture) {
    if (desk.type !== 'desk_slot') continue;
    if (pairedDeskIds.has(desk.id)) continue;

    const placement = getDeskPairedChairPlacement(desk);

    // 1. Check for an existing unpaired chair sitting in this desk's paired chair slot
    let bestChairIdx = -1;
    let bestDist = Infinity;
    const currentList = nextFurniture ?? layout.furniture;
    for (let i = 0; i < currentList.length; i++) {
      const candidate = currentList[i];
      if (candidate.type !== 'chair') continue;
      if (claimedChairIds.has(candidate.id)) continue;
      const dist = chairDistanceToDeskSlot(desk, candidate);
      if (dist <= 1.1 && dist < bestDist) {
        bestDist = dist;
        bestChairIdx = i;
      }
    }

    if (bestChairIdx >= 0) {
      const list = ensureMutable();
      const chair = list[bestChairIdx];
      chair.dir = placement.dir;
      chair.meta = {
        ...chair.meta,
        seatKind: 'desk',
        pairedDeskId: desk.id,
      };
      claimedChairIds.add(chair.id);
      pairedDeskIds.add(desk.id);
      continue;
    }

    // 2. Otherwise synthesize a deterministic chair if the paired slot is in-bounds & unblocked
    if (!isChairSlotBlocked(workingLayout, placement.x, placement.y)) {
      const list = ensureMutable();
      const existingIds = new Set(list.map((f) => f.id));
      let autoId = `chair-auto-${desk.id}`;
      let suffix = 2;
      while (existingIds.has(autoId)) {
        autoId = `chair-auto-${desk.id}-${suffix}`;
        suffix += 1;
      }
      list.push({
        id: autoId,
        type: 'chair',
        x: placement.x,
        y: placement.y,
        w: 1,
        h: 1,
        dir: placement.dir,
        meta: { seatKind: 'desk', pairedDeskId: desk.id },
      });
      claimedChairIds.add(autoId);
      pairedDeskIds.add(desk.id);
    }
  }

  if (!nextFurniture) {
    ensureDeskChairsCache.set(layout, layout);
    return layout;
  }

  ensureDeskChairsCache.set(layout, workingLayout);
  ensureDeskChairsCache.set(workingLayout, workingLayout);
  return workingLayout;
}

export function createPlacedFurniture(
  layout: OfficeLayout,
  type: FurnitureType,
  x: number,
  y: number,
  dir: Direction
): { layout: OfficeLayout; item: FurnitureItem } {
  const next = cloneLayout(layout);
  const { w, h } = getRotatedFootprint(type, dir);
  const id = `${type}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
  const item: FurnitureItem = {
    id,
    type,
    x: Math.max(0, Math.min(next.width - w, x)),
    y: Math.max(0, Math.min(next.height - h, y)),
    w,
    h,
    dir,
    meta:
      type === 'desk_slot'
        ? { deskLabel: `Desk ${next.furniture.filter((f) => f.type === 'desk_slot').length + 1}` }
        : type === 'chair'
        ? { seatKind: 'lounge' }
        : undefined,
  };

  if (type === 'chair') {
    const unpairedDesk = findUnpairedDeskForChair(next, item);
    if (unpairedDesk) {
      const placement = getDeskPairedChairPlacement(unpairedDesk);
      item.dir = placement.dir;
      item.meta = { seatKind: 'desk', pairedDeskId: unpairedDesk.id };
    }
    next.furniture.push(item);
    return { layout: next, item };
  }

  next.furniture.push(item);

  if (type === 'desk_slot') {
    const placement = getDeskPairedChairPlacement(item);
    // Link an existing unpaired chair sitting in front, or spawn a paired chair if unblocked
    const pairedChairIds = new Set<string>();
    for (const f of next.furniture) {
      if (f.type === 'chair' && f.meta?.pairedDeskId) {
        pairedChairIds.add(f.id);
      }
    }
    let existingChair: FurnitureItem | undefined;
    let bestDist = Infinity;
    for (const f of next.furniture) {
      if (f.type !== 'chair' || pairedChairIds.has(f.id)) continue;
      const dist = chairDistanceToDeskSlot(item, f);
      if (dist <= 1.1 && dist < bestDist) {
        bestDist = dist;
        existingChair = f;
      }
    }
    if (existingChair) {
      existingChair.dir = placement.dir;
      existingChair.meta = {
        ...existingChair.meta,
        seatKind: 'desk',
        pairedDeskId: item.id,
      };
    } else if (!isChairSlotBlocked(next, placement.x, placement.y)) {
      let chairId = `chair-${item.id}`;
      let suffix = 2;
      while (next.furniture.some((f) => f.id === chairId)) {
        chairId = `chair-${item.id}-${suffix}`;
        suffix += 1;
      }
      next.furniture.push({
        id: chairId,
        type: 'chair',
        x: placement.x,
        y: placement.y,
        w: 1,
        h: 1,
        dir: placement.dir,
        meta: { seatKind: 'desk', pairedDeskId: item.id },
      });
    }
  }

  return { layout: next, item };
}

export function findTopFurnitureAt(
  layout: OfficeLayout,
  fx: number,
  fy: number
): FurnitureItem | null {
  for (let i = layout.furniture.length - 1; i >= 0; i--) {
    const f = layout.furniture[i];
    if (isRugType(f.type)) continue;
    if (fx >= f.x && fx < f.x + f.w && fy >= f.y && fy < f.y + f.h) {
      return f;
    }
  }
  for (let i = layout.furniture.length - 1; i >= 0; i--) {
    const f = layout.furniture[i];
    if (!isRugType(f.type)) continue;
    if (fx >= f.x && fx < f.x + f.w && fy >= f.y && fy < f.y + f.h) {
      return f;
    }
  }
  return null;
}

export function findFurnitureInBox(
  layout: OfficeLayout,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): FurnitureItem[] {
  const minX = Math.min(x0, x1);
  const maxX = Math.max(x0, x1);
  const minY = Math.min(y0, y1);
  const maxY = Math.max(y0, y1);
  return layout.furniture.filter(
    (f) => f.x < maxX && f.x + f.w > minX && f.y < maxY && f.y + f.h > minY
  );
}

export function hasOldOfficeOnLeft(layout: OfficeLayout): boolean {
  return (
    layout.width >= 36 &&
    layout.furniture.some((f) => f.id === 'reception-1' && f.x <= 20) &&
    layout.zones.some((z) => z.id === 'zone-lounge' && z.x <= 10)
  );
}

export function mergeSideBySideLayout(
  oldOffice: OfficeLayout,
  newWing: OfficeLayout,
  existingIds?: Set<string>
): OfficeLayout {
  const seamX = oldOffice.width - 1;
  const totalW = Math.min(MAX_MAP_WIDTH, oldOffice.width + newWing.width - 1);
  const totalH = Math.min(MAX_MAP_HEIGHT, Math.max(oldOffice.height, newWing.height));

  const doorEnd = Math.min(Math.min(oldOffice.height, newWing.height) - 2, 15);
  const doorStart = Math.max(2, doorEnd - 2);

  const tiles: TileType[][] = Array.from({ length: totalH }, (_, y) =>
    Array.from({ length: totalW }, (_, x): TileType => {
      if (x < seamX) {
        return y < oldOffice.height ? oldOffice.tiles[y]?.[x] ?? 'wall_top' : 'wall_top';
      }
      if (x > seamX) {
        const nx = x - seamX;
        return y < newWing.height && nx < newWing.width
          ? newWing.tiles[y]?.[nx] ?? 'wall_top'
          : 'wall_top';
      }
      if (y === 0 || y === totalH - 1) return 'wall_top';
      if (y === 1) return 'wall_front';
      if (y >= doorStart && y <= doorEnd) return 'floor_check';
      return 'wall_top';
    })
  );

  const usedIds = new Set<string>(existingIds ? Array.from(existingIds) : []);
  const allocUniqueId = (base: string, prefix: string): string => {
    let candidate = base;
    if (usedIds.has(candidate)) {
      candidate = `${prefix}-${base}`;
      let counter = 2;
      while (usedIds.has(candidate)) {
        candidate = `${prefix}-${counter}-${base}`;
        counter += 1;
      }
    }
    usedIds.add(candidate);
    return candidate;
  };

  const oldIdMap = new Map<string, string>();
  for (const f of oldOffice.furniture) {
    oldIdMap.set(f.id, allocUniqueId(f.id, 'old'));
  }
  const oldFurniture: FurnitureItem[] = oldOffice.furniture.map((f) => {
    const nextMeta = f.meta ? { ...f.meta } : undefined;
    if (nextMeta?.pairedDeskId) {
      nextMeta.pairedDeskId = oldIdMap.get(nextMeta.pairedDeskId) ?? nextMeta.pairedDeskId;
    }
    return {
      ...f,
      id: oldIdMap.get(f.id) ?? f.id,
      meta: nextMeta,
    };
  });

  const idMap = new Map<string, string>();
  for (const f of newWing.furniture) {
    idMap.set(f.id, allocUniqueId(f.id, 'wing'));
  }

  const wingFurniture: FurnitureItem[] = [];
  for (const f of newWing.furniture) {
    if (seamX + 1 + f.w > totalW || f.h > totalH || f.x + seamX >= totalW) continue;
    const nextId = idMap.get(f.id) ?? f.id;
    const nextMeta = f.meta ? { ...f.meta } : undefined;
    if (nextMeta?.pairedDeskId) {
      nextMeta.pairedDeskId = idMap.get(nextMeta.pairedDeskId) ?? nextMeta.pairedDeskId;
    }
    wingFurniture.push({
      ...f,
      id: nextId,
      x: Math.max(seamX + 1, Math.min(totalW - f.w, f.x + seamX)),
      y: Math.max(0, Math.min(totalH - f.h, f.y)),
      meta: nextMeta,
    });
  }

  const mergedFurniture = [...oldFurniture, ...wingFurniture];
  const mergedIds = new Set(mergedFurniture.map((f) => f.id));
  for (const f of mergedFurniture) {
    if (f.meta?.pairedDeskId && !mergedIds.has(f.meta.pairedDeskId)) {
      delete f.meta.pairedDeskId;
    }
  }

  const usedZoneIds = new Set<string>(existingIds ? Array.from(existingIds) : []);
  const allocZoneId = (base: string, prefix: string, idx?: number): string => {
    let candidate = base;
    if (usedZoneIds.has(candidate)) {
      candidate = idx !== undefined ? `${prefix}-${base}-${idx}` : `${prefix}-${base}`;
      let counter = 2;
      while (usedZoneIds.has(candidate)) {
        candidate =
          idx !== undefined ? `${prefix}-${counter}-${base}-${idx}` : `${prefix}-${counter}-${base}`;
        counter += 1;
      }
    }
    usedZoneIds.add(candidate);
    return candidate;
  };

  const oldZones = oldOffice.zones.map((z) => ({
    ...z,
    id: allocZoneId(z.id, 'old'),
  }));
  const wingZones = newWing.zones.map((z, idx) => ({
    ...z,
    id: allocZoneId(z.id, 'wing', idx),
    x: Math.min(totalW - 2, z.x + seamX),
    y: Math.min(totalH - 2, z.y),
  }));
  if (wingZones.length === 0) {
    wingZones.push({
      id: allocZoneId(`zone-new-wing-${Date.now().toString(36)}`, 'wing'),
      label: 'NEW MAP',
      x: Math.min(totalW - 2, seamX + Math.max(2, Math.floor((totalW - seamX) / 2))),
      y: 2,
      color: '#34d399',
    });
  }

  return {
    width: totalW,
    height: totalH,
    tiles,
    furniture: mergedFurniture,
    zones: [...oldZones, ...wingZones],
    spawn: { x: oldOffice.spawn.x, y: oldOffice.spawn.y },
  };
}

const TILE_ROTATION_PAIRS: Partial<Record<TileType, TileType>> = {
  wall_front: 'wall_side',
  wall_side: 'wall_front',
  window: 'window_side',
  window_side: 'window',
  divider_blue: 'divider_blue_v',
  divider_blue_v: 'divider_blue',
  divider_amber: 'divider_amber_v',
  divider_amber_v: 'divider_amber',
  glass_wall: 'glass_wall_v',
  glass_wall_v: 'glass_wall',
  railing: 'railing_v',
  railing_v: 'railing',
};

export function rotateTileOrientation(tile: TileType): TileType | null {
  return TILE_ROTATION_PAIRS[tile] ?? null;
}

export type AutoWallFamily = 'glass' | 'divider_blue' | 'divider_amber' | 'wall_side' | 'railing';

const WALL_CONNECT_TILES = new Set<TileType>([
  'wall_top',
  'wall_front',
  'wall_side',
  'window',
  'window_side',
  'divider_blue',
  'divider_blue_v',
  'divider_amber',
  'divider_amber_v',
  'glass_wall',
  'glass_wall_v',
  'railing',
  'railing_v',
]);

const SOLID_WALL_TILES = new Set<TileType>([
  'wall_top',
  'wall_front',
  'wall_side',
  'window',
  'window_side',
]);

const THIN_FACE_TILES = new Set<TileType>([
  'wall_front',
  'wall_side',
  'window',
  'window_side',
  'divider_blue',
  'divider_blue_v',
  'divider_amber',
  'divider_amber_v',
  'railing',
  'railing_v',
]);

export function getAutoWallFamily(tile: TileType): AutoWallFamily | null {
  switch (tile) {
    case 'glass_wall':
    case 'glass_wall_v':
      return 'glass';
    case 'divider_blue':
    case 'divider_blue_v':
      return 'divider_blue';
    case 'divider_amber':
    case 'divider_amber_v':
      return 'divider_amber';
    case 'wall_side':
      return 'wall_side';
    case 'railing':
    case 'railing_v':
      return 'railing';
    default:
      return null;
  }
}

export function getAutoWallMask(
  layout: OfficeLayout,
  tx: number,
  ty: number,
  tile: TileType
): number {
  const family = getAutoWallFamily(tile);
  const connects = (x: number, y: number): boolean => {
    const t = layout.tiles[y]?.[x];
    if (!t) return false;
    if (family === 'wall_side') return SOLID_WALL_TILES.has(t);
    if (family === 'divider_blue') {
      return t === 'divider_blue' || t === 'divider_blue_v' || SOLID_WALL_TILES.has(t);
    }
    if (family === 'divider_amber') {
      return t === 'divider_amber' || t === 'divider_amber_v' || SOLID_WALL_TILES.has(t);
    }
    if (family === 'railing') {
      return t === 'railing' || t === 'railing_v' || SOLID_WALL_TILES.has(t);
    }
    return WALL_CONNECT_TILES.has(t);
  };
  let mask = 0;
  if (connects(tx, ty - 1)) mask |= 1; // N
  if (connects(tx + 1, ty)) mask |= 2; // E
  if (connects(tx, ty + 1)) mask |= 4; // S
  if (connects(tx - 1, ty)) mask |= 8; // W

  if (mask === 0) {
    return tile === 'glass_wall' ||
      tile === 'divider_blue' ||
      tile === 'divider_amber' ||
      tile === 'railing'
      ? 2 | 8
      : 1 | 4;
  }
  return mask;
}

export function getWallFaceBridgeMask(
  layout: OfficeLayout,
  tx: number,
  ty: number,
  tile: TileType
): number {
  const family = getAutoWallFamily(tile);
  if (
    family !== 'glass' &&
    family !== 'divider_blue' &&
    family !== 'divider_amber' &&
    family !== 'railing'
  ) {
    return 0;
  }
  const needsBridge = (x: number, y: number): boolean => {
    const nt = layout.tiles[y]?.[x];
    if (!nt || nt === 'wall_top') return false;
    if (getAutoWallFamily(nt) === family) return false;
    if (family === 'glass') return THIN_FACE_TILES.has(nt);
    return (
      nt === 'wall_front' ||
      nt === 'wall_side' ||
      nt === 'window' ||
      nt === 'window_side'
    );
  };
  let mask = 0;
  if (needsBridge(tx, ty - 1)) mask |= 1; // N
  if (needsBridge(tx + 1, ty)) mask |= 2; // E
  if (needsBridge(tx, ty + 1)) mask |= 4; // S
  if (needsBridge(tx - 1, ty)) mask |= 8; // W
  return mask;
}

export type EditorLayerVisibility = {
  floor: boolean;
  walls: boolean;
  rugs: boolean;
  furniture: boolean;
  zones: boolean;
  collision: boolean;
  chairLinks: boolean;
};

export const DEFAULT_EDITOR_LAYERS: EditorLayerVisibility = {
  floor: true,
  walls: true,
  rugs: true,
  furniture: true,
  zones: true,
  collision: false,
  chairLinks: false,
};

/**
 * 4-directional BFS tile flood fill. Returns the original layout and changedCount 0
 * if the start tile is out of bounds or already matches targetTile.
 */
export function applyFloodFill(
  layout: OfficeLayout,
  startX: number,
  startY: number,
  targetTile: TileType
): { layout: OfficeLayout; changedCount: number } {
  const sx = Math.floor(startX);
  const sy = Math.floor(startY);
  if (sx < 0 || sy < 0 || sx >= layout.width || sy >= layout.height) {
    return { layout, changedCount: 0 };
  }
  const sourceTile = layout.tiles[sy]?.[sx];
  if (!sourceTile || sourceTile === targetTile) {
    return { layout, changedCount: 0 };
  }

  const w = layout.width;
  const h = layout.height;
  const visited = new Uint8Array(w * h);
  const queueX: number[] = [sx];
  const queueY: number[] = [sy];
  visited[sy * w + sx] = 1;

  const next = cloneLayout(layout);
  let changedCount = 0;
  let head = 0;
  const dirs: ReadonlyArray<readonly [number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  while (head < queueX.length) {
    const cx = queueX[head];
    const cy = queueY[head];
    head += 1;
    if (next.tiles[cy]) {
      next.tiles[cy][cx] = targetTile;
      changedCount += 1;
    }
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const idx = ny * w + nx;
      if (visited[idx]) continue;
      if (layout.tiles[ny]?.[nx] !== sourceTile) continue;
      visited[idx] = 1;
      queueX.push(nx);
      queueY.push(ny);
    }
  }

  return { layout: next, changedCount };
}

export type PrefabStampId =
  | 'desk_cluster_4'
  | 'meeting_pod'
  | 'kitchenette'
  | 'lounge_corner'
  | 'arcade_bay';

export const PREFAB_STAMPS: ReadonlyArray<{
  id: PrefabStampId;
  label: string;
  w: number;
  h: number;
  desc: string;
}> = [
  {
    id: 'desk_cluster_4',
    label: 'Desk Cluster (4)',
    w: 6,
    h: 4,
    desc: '2×2 pod of desks with paired chairs on blue carpet',
  },
  {
    id: 'meeting_pod',
    label: 'Meeting Pod',
    w: 6,
    h: 5,
    desc: 'Conference table, 6 seats & whiteboard on amber carpet',
  },
  {
    id: 'kitchenette',
    label: 'Kitchenette',
    w: 5,
    h: 3,
    desc: 'Counters, coffee, water cooler, vending & cafe table',
  },
  {
    id: 'lounge_corner',
    label: 'Lounge Corner',
    w: 5,
    h: 4,
    desc: 'Lounge rug, sofa, cafe table, lamp & potted plant',
  },
  {
    id: 'arcade_bay',
    label: 'Arcade Bay',
    w: 6,
    h: 4,
    desc: '4 arcade cabinets, jukebox, sofa & neon floor tile',
  },
];

const STAMP_PAINTABLE_FLOOR_EXCLUSIONS = new Set<TileType>([
  'wall_top',
  'wall_front',
  'wall_side',
  'wall_arcade',
  'window',
  'window_side',
  'divider_blue',
  'divider_blue_v',
  'divider_amber',
  'divider_amber_v',
  'glass_wall',
  'glass_wall_v',
  'railing',
  'railing_v',
  'floor_void',
]);

export function applyPrefabStamp(
  layout: OfficeLayout,
  stampId: PrefabStampId,
  tx: number,
  ty: number,
  idPrefix = 'stamp'
): { layout: OfficeLayout; placedIds: string[] } {
  const stamp = PREFAB_STAMPS.find((s) => s.id === stampId);
  if (!stamp) return { layout, placedIds: [] };

  const next = cloneLayout(layout);
  const maxOx = Math.max(1, next.width - 1 - stamp.w);
  const maxOy = Math.max(2, next.height - 1 - stamp.h);
  const ox = Math.max(1, Math.min(maxOx, Math.floor(tx)));
  const oy = Math.max(2, Math.min(maxOy, Math.floor(ty)));

  // Collect IDs across active layout and any multi-floor list for global uniqueness
  const usedIds = new Set<string>(next.furniture.map((f) => f.id));
  if (layout.floors) {
    for (const fl of layout.floors) {
      for (const f of fl.furniture) usedIds.add(f.id);
    }
  }
  const safePrefix = idPrefix.trim() || 'stamp';
  let seq = 1;
  const allocId = (kind: string): string => {
    let candidate = `${safePrefix}-${kind}-${seq}`;
    seq += 1;
    while (usedIds.has(candidate)) {
      candidate = `${safePrefix}-${kind}-${seq}`;
      seq += 1;
    }
    usedIds.add(candidate);
    return candidate;
  };

  const paintFloor = (tile: TileType) => {
    for (let dy = 0; dy < stamp.h; dy++) {
      const py = oy + dy;
      if (py < 2 || py >= next.height - 1) continue;
      for (let dx = 0; dx < stamp.w; dx++) {
        const px = ox + dx;
        if (px < 1 || px >= next.width - 1) continue;
        const cur = next.tiles[py]?.[px];
        if (cur && !STAMP_PAINTABLE_FLOOR_EXCLUSIONS.has(cur) && next.tiles[py]) {
          next.tiles[py][px] = tile;
        }
      }
    }
  };

  const placedIds: string[] = [];
  const pushItem = (
    type: FurnitureType,
    rx: number,
    ry: number,
    dir: Direction = 'down',
    meta?: FurnitureItem['meta']
  ): string => {
    const { w, h } = getRotatedFootprint(type, dir);
    const id = allocId(type);
    const x = Math.max(0, Math.min(next.width - w, ox + rx));
    const y = Math.max(0, Math.min(next.height - h, oy + ry));
    next.furniture.push({
      id,
      type,
      x,
      y,
      w,
      h,
      dir,
      ...(meta ? { meta } : {}),
    });
    placedIds.push(id);
    return id;
  };

  if (stampId === 'desk_cluster_4') {
    paintFloor('floor_carpet_blue');
    const usedDeskLabels = new Set<string>();
    let maxDeskNum = 0;
    for (const f of next.furniture) {
      if (f.type !== 'desk_slot') continue;
      const lbl = f.meta?.deskLabel?.trim();
      if (!lbl) continue;
      usedDeskLabels.add(lbl.toLowerCase());
      const m = /^desk\s+(\d+)$/i.exec(lbl);
      if (m) {
        const n = Number.parseInt(m[1], 10);
        if (Number.isFinite(n) && n > maxDeskNum) maxDeskNum = n;
      }
    }
    let deskNum = maxDeskNum + 1;
    const allocDeskLabel = (): string => {
      let label = `Desk ${deskNum++}`;
      while (usedDeskLabels.has(label.toLowerCase())) {
        label = `Desk ${deskNum++}`;
      }
      usedDeskLabels.add(label.toLowerCase());
      return label;
    };
    const placePairedDesk = (rx: number, ry: number, dir: 'up' | 'down') => {
      const deskId = pushItem('desk_slot', rx, ry, dir, { deskLabel: allocDeskLabel() });
      const chairRy = dir === 'up' ? ry - 1 : ry + 1;
      const chairDir: Direction = dir === 'up' ? 'down' : 'up';
      pushItem('chair', rx, chairRy, chairDir, { seatKind: 'desk', pairedDeskId: deskId });
    };
    placePairedDesk(0, 1, 'up');
    placePairedDesk(3, 1, 'up');
    placePairedDesk(0, 2, 'down');
    placePairedDesk(3, 2, 'down');
    pushItem('plant', 5, 0, 'down');
  } else if (stampId === 'meeting_pod') {
    paintFloor('floor_carpet_amber');
    pushItem('whiteboard', 2, 0, 'down');
    pushItem('conf_table', 1, 2, 'down');
    pushItem('chair', 1, 1, 'down', { seatKind: 'meeting' });
    pushItem('chair', 4, 1, 'down', { seatKind: 'meeting' });
    pushItem('chair', 1, 4, 'up', { seatKind: 'meeting' });
    pushItem('chair', 4, 4, 'up', { seatKind: 'meeting' });
    pushItem('chair', 0, 2, 'right', { seatKind: 'meeting' });
    pushItem('chair', 5, 2, 'left', { seatKind: 'meeting' });
  } else if (stampId === 'kitchenette') {
    paintFloor('floor_kitchen');
    pushItem('kitchen_counter', 0, 0, 'down');
    pushItem('coffee_machine', 2, 0, 'down');
    pushItem('water_cooler', 3, 0, 'down');
    pushItem('vending_machine', 4, 0, 'down');
    pushItem('chair', 1, 2, 'right', { seatKind: 'lounge' });
    pushItem('cafe_table', 2, 2, 'down');
    pushItem('chair', 3, 2, 'left', { seatKind: 'lounge' });
  } else if (stampId === 'lounge_corner') {
    paintFloor('floor_lounge');
    pushItem('rug_lounge', 0, 1, 'down');
    pushItem('floor_lamp', 0, 0, 'down');
    pushItem('sofa', 1, 0, 'down');
    pushItem('plant', 4, 0, 'down');
    pushItem('chair', 0, 2, 'right', { seatKind: 'lounge' });
    pushItem('cafe_table', 2, 2, 'down');
    pushItem('chair', 4, 2, 'left', { seatKind: 'lounge' });
  } else if (stampId === 'arcade_bay') {
    paintFloor('floor_arcade');
    pushItem('jukebox', 0, 0, 'down');
    pushItem('arcade_cabinet', 1, 0, 'down', { variant: 'cyber' });
    pushItem('arcade_cabinet', 2, 0, 'down', { variant: 'retro' });
    pushItem('arcade_cabinet', 3, 0, 'down', { variant: 'synth' });
    pushItem('arcade_cabinet', 4, 0, 'down', { variant: 'emerald' });
    pushItem('floor_lamp', 5, 0, 'down');
    pushItem('sofa', 1, 3, 'up');
    pushItem('cafe_table', 5, 3, 'down');
  }

  return { layout: next, placedIds };
}

const VALID_TILE_TYPES = new Set<TileType>([
  'floor_check',
  'floor_wood',
  'floor_carpet_blue',
  'floor_carpet_amber',
  'floor_kitchen',
  'floor_lounge',
  'floor_rooftop_deck',
  'floor_rooftop_turf',
  'floor_rooftop_concrete',
  'floor_arcade',
  'floor_gym',
  'floor_void',
  'wall_top',
  'wall_front',
  'wall_side',
  'wall_arcade',
  'window',
  'window_side',
  'divider_blue',
  'divider_blue_v',
  'divider_amber',
  'divider_amber_v',
  'glass_wall',
  'glass_wall_v',
  'railing',
  'railing_v',
]);

const VALID_DIRECTIONS = new Set<Direction>(['up', 'down', 'left', 'right']);
const VALID_FLOOR_THEMES = new Set<FloorTheme>(['office', 'rooftop', 'arcade', 'custom']);

function isPlainRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

const VALID_SEAT_KINDS = new Set<'desk' | 'meeting' | 'lounge'>(['desk', 'meeting', 'lounge']);

function sanitizeFurnitureMeta(raw: Record<string, unknown>): FurnitureItem['meta'] | undefined {
  const clean: NonNullable<FurnitureItem['meta']> = {};
  if (typeof raw.deskLabel === 'string' && raw.deskLabel.trim()) {
    clean.deskLabel = raw.deskLabel.trim().slice(0, 40);
  }
  if (typeof raw.seatKind === 'string' && VALID_SEAT_KINDS.has(raw.seatKind as 'desk' | 'meeting' | 'lounge')) {
    clean.seatKind = raw.seatKind as 'desk' | 'meeting' | 'lounge';
  }
  if (typeof raw.pairedDeskId === 'string' && raw.pairedDeskId.trim()) {
    clean.pairedDeskId = raw.pairedDeskId.trim();
  }
  if (typeof raw.variant === 'string' && raw.variant.trim()) {
    clean.variant = raw.variant.trim().slice(0, 32);
  }
  if (typeof raw.targetFloorId === 'string' && raw.targetFloorId.trim()) {
    clean.targetFloorId = raw.targetFloorId.trim().slice(0, 64);
  }
  if (typeof raw.portalGroupId === 'string' && raw.portalGroupId.trim()) {
    clean.portalGroupId = raw.portalGroupId.trim().slice(0, 64);
  }
  return Object.keys(clean).length > 0 ? clean : undefined;
}

function validateSingleMapData(
  obj: Record<string, unknown>,
  label: string,
  seenFurnitureIds: Set<string>,
  seenZoneIds: Set<string>
): { ok: true; data: OfficeLayout } | { ok: false; error: string } {
  const width = obj.width;
  const height = obj.height;
  if (typeof width !== 'number' || !Number.isInteger(width) || width < MIN_MAP_WIDTH || width > MAX_MAP_WIDTH) {
    return {
      ok: false,
      error: `${label}: width must be an integer between ${MIN_MAP_WIDTH} and ${MAX_MAP_WIDTH}.`,
    };
  }
  if (typeof height !== 'number' || !Number.isInteger(height) || height < MIN_MAP_HEIGHT || height > MAX_MAP_HEIGHT) {
    return {
      ok: false,
      error: `${label}: height must be an integer between ${MIN_MAP_HEIGHT} and ${MAX_MAP_HEIGHT}.`,
    };
  }

  if (!Array.isArray(obj.tiles) || obj.tiles.length !== height) {
    return { ok: false, error: `${label}: tiles must be an array of ${height} rows.` };
  }
  const tiles: TileType[][] = [];
  for (let y = 0; y < height; y++) {
    const row = obj.tiles[y];
    if (!Array.isArray(row) || row.length !== width) {
      return { ok: false, error: `${label}: tiles[${y}] must be an array of length ${width}.` };
    }
    const cleanRow: TileType[] = [];
    for (let x = 0; x < width; x++) {
      const cell = row[x];
      if (typeof cell !== 'string' || !VALID_TILE_TYPES.has(cell as TileType)) {
        return { ok: false, error: `${label}: invalid tile type "${String(cell)}" at (${x}, ${y}).` };
      }
      cleanRow.push(cell as TileType);
    }
    tiles.push(cleanRow);
  }

  if (!Array.isArray(obj.furniture)) {
    return { ok: false, error: `${label}: furniture must be an array.` };
  }
  const maxW = Math.min(width, 16);
  const maxH = Math.min(height, 16);
  const furniture: FurnitureItem[] = [];
  for (let i = 0; i < obj.furniture.length; i++) {
    const f = obj.furniture[i];
    if (!isPlainRecord(f)) {
      return { ok: false, error: `${label}: furniture[${i}] must be an object.` };
    }
    if (typeof f.id !== 'string' || !f.id.trim()) {
      return { ok: false, error: `${label}: furniture[${i}].id must be a non-empty string.` };
    }
    const cleanId = f.id.trim();
    if (seenFurnitureIds.has(cleanId)) {
      return { ok: false, error: `${label}: duplicate furniture id "${cleanId}".` };
    }
    seenFurnitureIds.add(cleanId);

    if (typeof f.type !== 'string' || !Object.prototype.hasOwnProperty.call(FURNITURE_SPECS, f.type)) {
      return { ok: false, error: `${label}: unknown furniture type "${String(f.type)}" at furniture[${i}].` };
    }
    const x = f.x;
    const y = f.y;
    const w = f.w;
    const h = f.h;
    if (
      typeof x !== 'number' || !Number.isFinite(x) ||
      typeof y !== 'number' || !Number.isFinite(y) ||
      typeof w !== 'number' || !Number.isFinite(w) || w < 0.5 || w > maxW ||
      typeof h !== 'number' || !Number.isFinite(h) || h < 0.5 || h > maxH
    ) {
      return {
        ok: false,
        error: `${label}: furniture[${i}] has invalid geometry (x, y finite; w in [0.5, ${maxW}], h in [0.5, ${maxH}]).`,
      };
    }
    const dir = f.dir !== undefined ? f.dir : undefined;
    if (dir !== undefined && (typeof dir !== 'string' || !VALID_DIRECTIONS.has(dir as Direction))) {
      return { ok: false, error: `${label}: furniture[${i}].dir "${String(dir)}" is invalid.` };
    }
    let meta: FurnitureItem['meta'];
    if (f.meta !== undefined) {
      if (!isPlainRecord(f.meta)) {
        return { ok: false, error: `${label}: furniture[${i}].meta must be an object.` };
      }
      meta = sanitizeFurnitureMeta(f.meta);
    }
    furniture.push({
      id: cleanId,
      type: f.type as FurnitureType,
      x: Math.max(0, Math.min(width - w, x)),
      y: Math.max(0, Math.min(height - h, y)),
      w,
      h,
      ...(dir ? { dir: dir as Direction } : {}),
      ...(meta ? { meta } : {}),
    });
  }

  const zones: ZoneLabel[] = [];
  if (obj.zones !== undefined) {
    if (!Array.isArray(obj.zones)) {
      return { ok: false, error: `${label}: zones must be an array.` };
    }
    for (let i = 0; i < obj.zones.length; i++) {
      const z = obj.zones[i];
      if (!isPlainRecord(z)) {
        return { ok: false, error: `${label}: zones[${i}] must be an object.` };
      }
      if (
        typeof z.id !== 'string' || !z.id.trim() ||
        typeof z.label !== 'string' ||
        typeof z.x !== 'number' || !Number.isFinite(z.x) ||
        typeof z.y !== 'number' || !Number.isFinite(z.y) ||
        typeof z.color !== 'string'
      ) {
        return { ok: false, error: `${label}: zones[${i}] has invalid fields.` };
      }
      const cleanZoneId = z.id.trim();
      if (seenZoneIds.has(cleanZoneId)) {
        return { ok: false, error: `${label}: duplicate zone id "${cleanZoneId}".` };
      }
      seenZoneIds.add(cleanZoneId);
      zones.push({
        id: cleanZoneId,
        label: z.label,
        x: Math.max(0, Math.min(width - 1, z.x)),
        y: Math.max(0, Math.min(height - 1, z.y)),
        color: z.color,
      });
    }
  }

  let spawnX = Math.floor(width / 2);
  let spawnY = Math.max(2, height - 3);
  if (obj.spawn !== undefined) {
    if (
      !isPlainRecord(obj.spawn) ||
      typeof obj.spawn.x !== 'number' || !Number.isFinite(obj.spawn.x) ||
      typeof obj.spawn.y !== 'number' || !Number.isFinite(obj.spawn.y)
    ) {
      return { ok: false, error: `${label}: spawn must have finite numeric x and y.` };
    }
    spawnX = Math.max(0, Math.min(width - 1, Math.round(obj.spawn.x)));
    spawnY = Math.max(0, Math.min(height - 1, Math.round(obj.spawn.y)));
  }

  return {
    ok: true,
    data: {
      width,
      height,
      tiles,
      furniture,
      zones,
      spawn: { x: spawnX, y: spawnY },
    },
  };
}

export function validateImportedLayout(
  raw: unknown
): { ok: true; layout: OfficeLayout } | { ok: false; error: string } {
  if (!isPlainRecord(raw)) {
    return { ok: false, error: 'Layout JSON must be an object.' };
  }

  const seenFurnitureIds = new Set<string>();
  const seenZoneIds = new Set<string>();

  if (raw.floors !== undefined) {
    if (!Array.isArray(raw.floors) || raw.floors.length === 0) {
      return { ok: false, error: 'floors must be a non-empty array.' };
    }
    if (raw.floors.length > MAX_FLOORS) {
      return {
        ok: false,
        error: `Too many floors (${raw.floors.length}). Maximum supported is ${MAX_FLOORS}.`,
      };
    }

    const parsedFloors: OfficeFloor[] = [];
    const seenIds = new Set<string>();
    let totalTiles = 0;

    for (let i = 0; i < raw.floors.length; i++) {
      const rf = raw.floors[i];
      if (!isPlainRecord(rf)) {
        return { ok: false, error: `floors[${i}] must be an object.` };
      }
      if (typeof rf.id !== 'string' || !rf.id.trim()) {
        return { ok: false, error: `floors[${i}].id must be a non-empty string.` };
      }
      const cleanFloorId = rf.id.trim();
      if (seenIds.has(cleanFloorId)) {
        return { ok: false, error: `Duplicate floor id "${cleanFloorId}".` };
      }
      seenIds.add(cleanFloorId);

      const name = typeof rf.name === 'string' && rf.name.trim() ? rf.name.trim() : `Floor ${i + 1}`;
      const level =
        typeof rf.level === 'number' && Number.isFinite(rf.level) ? rf.level : i + 1;
      let shortLabel = `${Math.max(1, Math.round(level))}F`;
      if (typeof rf.shortLabel === 'string' && rf.shortLabel.trim()) {
        const trimmedShort = rf.shortLabel.trim();
        if (trimmedShort.length > 12) {
          return {
            ok: false,
            error: `floors[${i}].shortLabel "${trimmedShort}" exceeds maximum length of 12 characters.`,
          };
        }
        shortLabel = trimmedShort;
      }
      let theme: FloorTheme | undefined;
      if (rf.theme !== undefined) {
        if (typeof rf.theme !== 'string' || !VALID_FLOOR_THEMES.has(rf.theme as FloorTheme)) {
          return { ok: false, error: `floors[${i}].theme "${String(rf.theme)}" is invalid.` };
        }
        theme = rf.theme as FloorTheme;
      }

      const mapRes = validateSingleMapData(
        rf,
        `floors[${i}] ("${name}")`,
        seenFurnitureIds,
        seenZoneIds
      );
      if (!mapRes.ok) return mapRes;

      totalTiles += mapRes.data.width * mapRes.data.height;
      if (totalTiles > MAX_TOTAL_TILES) {
        return {
          ok: false,
          error: `Total tile count (${totalTiles}) exceeds the limit of ${MAX_TOTAL_TILES}.`,
        };
      }

      parsedFloors.push({
        id: cleanFloorId,
        name,
        shortLabel,
        level,
        ...(theme ? { theme } : {}),
        width: mapRes.data.width,
        height: mapRes.data.height,
        tiles: mapRes.data.tiles,
        furniture: mapRes.data.furniture,
        zones: mapRes.data.zones,
        spawn: mapRes.data.spawn,
      });
    }

    parsedFloors.sort((a, b) => a.level - b.level);
    for (let i = 0; i < parsedFloors.length; i++) {
      parsedFloors[i].level = i + 1;
    }
    const primary = parsedFloors[0];
    const trimmedDefaultId =
      typeof raw.defaultFloorId === 'string' ? raw.defaultFloorId.trim() : '';
    const requestedDefault =
      trimmedDefaultId && seenIds.has(trimmedDefaultId) ? trimmedDefaultId : primary.id;

    return {
      ok: true,
      layout: {
        schemaVersion: 2,
        defaultFloorId: requestedDefault,
        floors: parsedFloors,
        width: primary.width,
        height: primary.height,
        tiles: primary.tiles,
        furniture: primary.furniture,
        zones: primary.zones,
        spawn: primary.spawn,
      },
    };
  }

  const singleRes = validateSingleMapData(raw, 'layout', seenFurnitureIds, seenZoneIds);
  if (!singleRes.ok) return singleRes;
  const tileCount = singleRes.data.width * singleRes.data.height;
  if (tileCount > MAX_TOTAL_TILES) {
    return {
      ok: false,
      error: `Total tile count (${tileCount}) exceeds the limit of ${MAX_TOTAL_TILES}.`,
    };
  }
  return { ok: true, layout: singleRes.data };
}
