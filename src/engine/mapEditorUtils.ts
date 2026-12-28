import { cloneLayout, getRotatedFootprint } from '../data/defaultOffice';
import type { Direction } from '../types/avatar';
import {
  DEFAULT_SIGNBOARD_CONFIG,
  TILE_SIZE,
  type FloorLevel,
  type FurnitureItem,
  type FurnitureType,
  type LowerFloorLayout,
  type OfficeLayout,
  type TileType,
} from '../types/office';
import { ensureLowerFloor } from './lowerFloor';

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

  const tiles: TileType[][] = Array.from({ length: nextH }, (_, y) =>
    Array.from({ length: nextW }, (_, x): TileType => {
      if (y === 0 || y === nextH - 1 || x === 0 || x === nextW - 1) {
        return 'wall_top';
      }
      if (y < oldH && x < oldW) {
        const prevTile = layout.tiles[y]?.[x] ?? 'floor_check';
        const wasOuterBorder = x === 0 || x === oldW - 1 || y === 0 || y === oldH - 1;
        if (wasOuterBorder && prevTile === 'wall_top') {
          return y === 1 ? 'wall_front' : 'floor_check';
        }
        if (y === 1 && prevTile !== 'wall_front' && prevTile !== 'window') {
          return 'wall_front';
        }
        return prevTile;
      }
      if (y === 1) {
        return 'wall_front';
      }
      return 'floor_check';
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

  const zones = layout.zones.map((z) => ({
    ...z,
    x: Math.max(1, Math.min(nextW - 2, z.x)),
    y: Math.max(2, Math.min(nextH - 2, z.y)),
  }));

  const spawn = {
    x: Math.max(1, Math.min(nextW - 2, layout.spawn.x)),
    y: Math.max(2, Math.min(nextH - 2, layout.spawn.y)),
  };

  let nextLowerFloor: LowerFloorLayout | undefined;
  if (layout.lowerFloor) {
    const lf = layout.lowerFloor;
    const lfTiles: TileType[][] = Array.from({ length: nextH }, (_, y) =>
      Array.from({ length: nextW }, (_, x): TileType => {
        if (y === 0 || y === nextH - 1 || x === 0 || x === nextW - 1) {
          return 'wall_top';
        }
        if (y < oldH && x < oldW) {
          const prevTile = lf.tiles[y]?.[x] ?? 'floor_wood';
          const wasOuterBorder = x === 0 || x === oldW - 1 || y === 0 || y === oldH - 1;
          if (wasOuterBorder && prevTile === 'wall_top') {
            return y === 1 ? 'wall_front' : 'floor_wood';
          }
          if (y === 1 && prevTile !== 'wall_front' && prevTile !== 'window') {
            return 'wall_front';
          }
          return prevTile;
        }
        if (y === 1) {
          return 'wall_front';
        }
        return 'floor_wood';
      })
    );

    const lfFurniture: FurnitureItem[] = [];
    for (const f of lf.furniture) {
      if (f.w > nextW || f.h > nextH) continue;
      const minX = f.x >= 1 && f.w <= nextW - 2 ? 1 : 0;
      const maxX = f.x >= 1 && f.w <= nextW - 2 ? nextW - 1 - f.w : nextW - f.w;
      const minY = f.y >= 2 && f.h <= nextH - 3 ? 2 : 0;
      const maxY = f.y >= 2 && f.h <= nextH - 3 ? nextH - 1 - f.h : nextH - f.h;
      lfFurniture.push({
        ...f,
        meta: f.meta ? { ...f.meta } : undefined,
        x: Math.max(minX, Math.min(Math.max(minX, maxX), f.x)),
        y: Math.max(minY, Math.min(Math.max(minY, maxY), f.y)),
      });
    }

    const lfZones = lf.zones.map((z) => ({
      ...z,
      x: Math.max(1, Math.min(nextW - 2, z.x)),
      y: Math.max(2, Math.min(nextH - 2, z.y)),
    }));

    const lfStairs = lf.stairs
      .filter((s) => s.w <= nextW - 2 && s.h <= nextH - 3)
      .map((s) => ({
        ...s,
        x: Math.max(1, Math.min(nextW - 1 - s.w, s.x)),
        y: Math.max(2, Math.min(nextH - 1 - s.h, s.y)),
      }));

    nextLowerFloor = {
      elevationPx: lf.elevationPx,
      tiles: lfTiles,
      furniture: lfFurniture,
      zones: lfZones,
      stairs: lfStairs,
    };
  }

  return {
    width: nextW,
    height: nextH,
    tiles,
    furniture,
    zones,
    spawn,
    ...(nextLowerFloor ? { lowerFloor: nextLowerFloor } : {}),
  };
}

export function getEditableFloorView(
  layout: OfficeLayout,
  floor: FloorLevel
): OfficeLayout {
  if (floor === 1) return layout;
  const ensured = layout.lowerFloor ? layout : ensureLowerFloor(layout);
  const lf = ensured.lowerFloor!;
  return {
    width: ensured.width,
    height: ensured.height,
    tiles: lf.tiles,
    furniture: lf.furniture,
    zones: lf.zones,
    spawn: ensured.spawn,
  };
}

export function applyFloorEdit(
  layout: OfficeLayout,
  floor: FloorLevel,
  updater: (floorView: OfficeLayout) => OfficeLayout
): OfficeLayout {
  if (floor === 1) {
    const next = updater(layout);
    if (next === layout) return layout;
    return {
      ...next,
      lowerFloor: next.lowerFloor ?? layout.lowerFloor,
    };
  }

  const ensured = layout.lowerFloor ? cloneLayout(layout) : ensureLowerFloor(layout);
  const lf = ensured.lowerFloor!;
  const view: OfficeLayout = {
    width: ensured.width,
    height: ensured.height,
    tiles: lf.tiles,
    furniture: lf.furniture,
    zones: lf.zones,
    spawn: ensured.spawn,
  };
  const prevIds = new Set(lf.furniture.map((f) => f.id));
  const updated = updater(view);
  if (updated === view) return layout;

  const fixedFurniture = updated.furniture.map((item) => {
    if (!prevIds.has(item.id) && !item.id.startsWith('f1-')) {
      return { ...item, id: `f1-${item.id}` };
    }
    return item;
  });

  return {
    ...ensured,
    lowerFloor: {
      ...lf,
      tiles: updated.tiles,
      furniture: fixedFurniture,
      zones: updated.zones,
    },
  };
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
        : type === 'signboard'
        ? { signboard: { ...DEFAULT_SIGNBOARD_CONFIG } }
        : undefined,
  };
  next.furniture.push(item);
  return { layout: next, item };
}

function isRugType(type: FurnitureType): boolean {
  return type === 'rug_lounge' || type === 'rug_entry';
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

export function removeLeftOldOffice(layout: OfficeLayout): OfficeLayout {
  const seamX = 27;
  if (layout.width <= seamX + 6) return layout;

  const nextW = layout.width - seamX;
  const nextH = layout.height;

  const sliceTiles = (tiles: TileType[][]): TileType[][] =>
    tiles.map((row) => {
      const sliced = row.slice(seamX);
      if (sliced.length > 0 && sliced[0] !== 'empty') {
        sliced[0] = 'wall_top';
      }
      return sliced;
    });

  const nextTiles = sliceTiles(layout.tiles);

  const nextFurniture: FurnitureItem[] = layout.furniture
    .filter((f) => f.x + f.w / 2 >= seamX)
    .map((f) => ({
      ...f,
      meta: f.meta ? { ...f.meta } : undefined,
      x: Math.max(0, Math.min(nextW - f.w, f.x - seamX)),
    }));

  const nextZones = layout.zones
    .filter((z) => z.x >= seamX)
    .map((z) => ({
      ...z,
      x: Math.max(1, Math.min(nextW - 2, z.x - seamX)),
    }));

  const isWalkableFloor = (t?: TileType) =>
    Boolean(t && t.startsWith('floor_'));

  let spawn = {
    x: layout.spawn.x - seamX,
    y: layout.spawn.y,
  };
  if (
    spawn.x < 1 ||
    spawn.x >= nextW - 1 ||
    spawn.y < 2 ||
    spawn.y >= nextH - 1 ||
    !isWalkableFloor(nextTiles[spawn.y]?.[spawn.x])
  ) {
    let found: { x: number; y: number } | null = null;
    for (let y = nextH - 2; y >= 2 && !found; y--) {
      for (let x = 1; x < nextW - 1; x++) {
        if (isWalkableFloor(nextTiles[y]?.[x])) {
          found = { x, y };
          break;
        }
      }
    }
    spawn = found ?? { x: Math.floor(nextW / 2), y: Math.max(2, nextH - 3) };
  }

  let nextLowerFloor: LowerFloorLayout | undefined;
  if (layout.lowerFloor) {
    const lf = layout.lowerFloor;
    const lfTiles = sliceTiles(lf.tiles);
    const lfFurniture: FurnitureItem[] = lf.furniture
      .filter((f) => f.x + f.w / 2 >= seamX)
      .map((f) => ({
        ...f,
        meta: f.meta ? { ...f.meta } : undefined,
        x: Math.max(0, Math.min(nextW - f.w, f.x - seamX)),
      }));
    const lfZones = lf.zones
      .filter((z) => z.x >= seamX)
      .map((z) => ({
        ...z,
        x: Math.max(1, Math.min(nextW - 2, z.x - seamX)),
      }));
    const lfStairs = lf.stairs
      .map((s) => ({ ...s, x: s.x - seamX }))
      .filter((s) => s.x >= 1 && s.x <= nextW - 1 - s.w);

    nextLowerFloor = {
      elevationPx: lf.elevationPx,
      tiles: lfTiles,
      furniture: lfFurniture,
      zones: lfZones,
      stairs: lfStairs,
    };
  }

  return {
    width: nextW,
    height: nextH,
    tiles: nextTiles,
    furniture: nextFurniture,
    zones: nextZones,
    spawn,
    ...(nextLowerFloor ? { lowerFloor: nextLowerFloor } : {}),
  };
}

export function mergeSideBySideLayout(
  oldOffice: OfficeLayout,
  newWing: OfficeLayout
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

  const oldFurniture: FurnitureItem[] = oldOffice.furniture.map((f) => ({
    ...f,
    meta: f.meta ? { ...f.meta } : undefined,
  }));
  const usedIds = new Set(oldFurniture.map((f) => f.id));
  const idMap = new Map<string, string>();
  for (const f of newWing.furniture) {
    const nextId = usedIds.has(f.id) ? `wing-${f.id}` : f.id;
    idMap.set(f.id, nextId);
    usedIds.add(nextId);
  }

  const wingFurniture: FurnitureItem[] = [];
  for (const f of newWing.furniture) {
    if (f.x + seamX >= totalW || f.w > totalW) continue;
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

  const oldZones = oldOffice.zones.map((z) => ({ ...z }));
  const usedZoneIds = new Set(oldZones.map((z) => z.id));
  const wingZones = newWing.zones.map((z, idx) => {
    const candidate = usedZoneIds.has(z.id) ? `wing-${z.id}-${idx}` : z.id;
    usedZoneIds.add(candidate);
    return {
      ...z,
      id: candidate,
      x: Math.min(totalW - 2, z.x + seamX),
      y: Math.min(totalH - 2, z.y),
    };
  });
  if (wingZones.length === 0) {
    wingZones.push({
      id: `zone-new-wing-${Date.now().toString(36)}`,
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
    furniture: [...oldFurniture, ...wingFurniture],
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
};

export function rotateTileOrientation(tile: TileType): TileType | null {
  return TILE_ROTATION_PAIRS[tile] ?? null;
}

export type AutoWallFamily = 'glass' | 'divider_blue' | 'divider_amber' | 'wall_side';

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
    return WALL_CONNECT_TILES.has(t);
  };
  let mask = 0;
  if (connects(tx, ty - 1)) mask |= 1; // N
  if (connects(tx + 1, ty)) mask |= 2; // E
  if (connects(tx, ty + 1)) mask |= 4; // S
  if (connects(tx - 1, ty)) mask |= 8; // W

  if (mask === 0) {
    return tile === 'glass_wall' || tile === 'divider_blue' || tile === 'divider_amber'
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
  if (family !== 'glass' && family !== 'divider_blue' && family !== 'divider_amber') {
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
