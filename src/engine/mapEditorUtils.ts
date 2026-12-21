import { cloneLayout, getRotatedFootprint } from '../data/defaultOffice';
import type { Direction } from '../types/avatar';
import {
  TILE_SIZE,
  type FurnitureItem,
  type FurnitureType,
  type OfficeLayout,
  type TileType,
} from '../types/office';

export const MIN_MAP_WIDTH = 14;
export const MAX_MAP_WIDTH = 64;
export const MIN_MAP_HEIGHT = 10;
export const MAX_MAP_HEIGHT = 48;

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
