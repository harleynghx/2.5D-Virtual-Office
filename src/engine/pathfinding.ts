import { FURNITURE_SPECS } from '../data/defaultOffice';
import {
  findStairAtTile,
  getFloorFurniture,
  getFloorTiles,
} from './lowerFloor';
import {
  TILE_SIZE,
  type FloorLevel,
  type FurnitureItem,
  type OfficeLayout,
  type TileType,
} from '../types/office';

const BLOCKING_TILES = new Set<TileType>([
  'empty',
  'void',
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

export function isBaseTileBlocking(
  layout: OfficeLayout,
  tx: number,
  ty: number,
  floor: FloorLevel = 1
): boolean {
  if (tx < 0 || ty < 0 || tx >= layout.width || ty >= layout.height) return true;
  if (layout.lowerFloor && findStairAtTile(layout, tx, ty)) return false;
  const tiles = getFloorTiles(layout, floor);
  const tile = tiles[ty]?.[tx];
  return !tile || BLOCKING_TILES.has(tile);
}

export function isWorldPointBlockedByFurniture(
  layout: OfficeLayout,
  wx: number,
  wy: number,
  options?: { allowChairTiles?: boolean; ignoreFurnitureId?: string; floor?: FloorLevel }
): boolean {
  const ftx = wx / TILE_SIZE;
  const fty = wy / TILE_SIZE;
  const floor = options?.floor ?? 1;
  if (layout.lowerFloor && findStairAtTile(layout, Math.floor(ftx), Math.floor(fty))) {
    return false;
  }
  const furniture = getFloorFurniture(layout, floor);
  for (const item of furniture) {
    if (options?.ignoreFurnitureId && item.id === options.ignoreFurnitureId) continue;
    const spec = FURNITURE_SPECS[item.type];
    if (!spec) continue;
    if (ftx >= item.x && ftx < item.x + item.w && fty >= item.y && fty < item.y + item.h) {
      if (item.type === 'chair' && options?.allowChairTiles) continue;
      if (!spec.walkable) return true;
    }
  }
  return false;
}

export function isTileSolid(
  layout: OfficeLayout,
  tx: number,
  ty: number,
  options?: { allowChairTiles?: boolean; ignoreFurnitureId?: string; floor?: FloorLevel }
): boolean {
  const floor = options?.floor ?? 1;
  if (layout.lowerFloor && findStairAtTile(layout, tx, ty)) return false;
  if (isBaseTileBlocking(layout, tx, ty, floor)) return true;

  const cx = tx + 0.5;
  const cy = ty + 0.5;
  const furniture = getFloorFurniture(layout, floor);
  for (const item of furniture) {
    if (options?.ignoreFurnitureId && item.id === options.ignoreFurnitureId) continue;
    const spec = FURNITURE_SPECS[item.type];
    if (!spec) continue;
    if (cx >= item.x && cx < item.x + item.w && cy >= item.y && cy < item.y + item.h) {
      if (item.type === 'chair' && options?.allowChairTiles) {
        continue;
      }
      if (!spec.walkable) return true;
    }
  }
  return false;
}

export function getChairAtTile(
  layout: OfficeLayout,
  tx: number,
  ty: number,
  floor: FloorLevel = 1
): FurnitureItem | null {
  const cx = tx + 0.5;
  const cy = ty + 0.5;
  const furniture = getFloorFurniture(layout, floor);
  for (const item of furniture) {
    if (item.type !== 'chair') continue;
    if (cx >= item.x && cx < item.x + item.w && cy >= item.y && cy < item.y + item.h) {
      return item;
    }
  }
  return null;
}

export interface TilePoint {
  x: number;
  y: number;
  floor?: FloorLevel;
}

/**
 * Deterministic multi-level A* pathfinder across `(x, y, floor)`.
 * Stair connector tiles bridge `floor = 1` (2nd floor) and `floor = 0` (1st floor).
 */
export function findPath(
  layout: OfficeLayout,
  startX: number,
  startY: number,
  goalX: number,
  goalY: number,
  startFloor: FloorLevel = 1,
  goalFloor: FloorLevel = startFloor
): TilePoint[] {
  const hasLower = Boolean(layout.lowerFloor);
  const sf: FloorLevel = hasLower ? startFloor : 1;
  const gf: FloorLevel = hasLower ? goalFloor : 1;

  const sx = Math.max(0, Math.min(layout.width - 1, Math.round(startX)));
  const sy = Math.max(0, Math.min(layout.height - 1, Math.round(startY)));
  const gx = Math.max(0, Math.min(layout.width - 1, Math.round(goalX)));
  const gy = Math.max(0, Math.min(layout.height - 1, Math.round(goalY)));

  if (sx === gx && sy === gy && sf === gf) return [];

  const targetChair = getChairAtTile(layout, gx, gy, gf);
  if (isTileSolid(layout, gx, gy, { allowChairTiles: Boolean(targetChair), floor: gf })) {
    return [];
  }

  const layerSize = layout.width * layout.height;
  const total = hasLower ? layerSize * 2 : layerSize;
  const key = (x: number, y: number, f: FloorLevel) =>
    (hasLower ? f * layerSize : 0) + y * layout.width + x;

  const gScore = new Float64Array(total).fill(Infinity);
  const fScore = new Float64Array(total).fill(Infinity);
  const cameFrom = new Int32Array(total).fill(-1);
  const closed = new Uint8Array(total);
  const inOpen = new Uint8Array(total);

  const startKey = key(sx, sy, sf);
  const goalKey = key(gx, gy, gf);
  gScore[startKey] = 0;
  fScore[startKey] = Math.abs(gx - sx) + Math.abs(gy - sy) + (sf !== gf ? 1 : 0);

  const open: number[] = [startKey];
  inOpen[startKey] = 1;

  const dirs = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];

  let iterations = 0;
  const maxIterations = total * 2;

  while (open.length > 0 && iterations++ < maxIterations) {
    let bestIdx = 0;
    let bestKey = open[0];
    let bestF = fScore[bestKey];
    for (let i = 1; i < open.length; i++) {
      const k = open[i];
      const f = fScore[k];
      if (f < bestF || (f === bestF && k < bestKey)) {
        bestF = f;
        bestKey = k;
        bestIdx = i;
      }
    }

    if (bestKey === goalKey) {
      const path: TilePoint[] = [];
      let cur = goalKey;
      while (cur !== -1 && cur !== startKey) {
        const cf: FloorLevel = hasLower && cur >= layerSize ? 1 : hasLower ? 0 : 1;
        const rem = hasLower ? cur % layerSize : cur;
        const cx = rem % layout.width;
        const cy = Math.floor(rem / layout.width);
        path.push({ x: cx, y: cy, floor: cf });
        cur = cameFrom[cur];
      }
      path.reverse();
      return path;
    }

    open.splice(bestIdx, 1);
    inOpen[bestKey] = 0;
    closed[bestKey] = 1;

    const cf: FloorLevel = hasLower && bestKey >= layerSize ? 1 : hasLower ? 0 : 1;
    const rem = hasLower ? bestKey % layerSize : bestKey;
    const cx = rem % layout.width;
    const cy = Math.floor(rem / layout.width);

    for (let d = 0; d < dirs.length; d++) {
      const nx = cx + dirs[d][0];
      const ny = cy + dirs[d][1];
      if (nx < 0 || ny < 0 || nx >= layout.width || ny >= layout.height) continue;

      const nk = key(nx, ny, cf);
      if (closed[nk]) continue;

      const isGoal = nk === goalKey;
      if (
        isTileSolid(layout, nx, ny, {
          allowChairTiles: isGoal && Boolean(targetChair),
          floor: cf,
        })
      ) {
        continue;
      }

      const tentativeG = gScore[bestKey] + 1;
      if (tentativeG < gScore[nk]) {
        cameFrom[nk] = bestKey;
        gScore[nk] = tentativeG;
        fScore[nk] =
          tentativeG + Math.abs(gx - nx) + Math.abs(gy - ny) + (cf !== gf ? 1 : 0);
        if (!inOpen[nk]) {
          open.push(nk);
          inOpen[nk] = 1;
        }
      }
    }

    // Stair vertical connector between 1F (0) and 2F (1)
    if (hasLower && findStairAtTile(layout, cx, cy)) {
      const nf: FloorLevel = cf === 1 ? 0 : 1;
      const nk = key(cx, cy, nf);
      if (!closed[nk]) {
        const tentativeG = gScore[bestKey] + 0.5;
        if (tentativeG < gScore[nk]) {
          cameFrom[nk] = bestKey;
          gScore[nk] = tentativeG;
          fScore[nk] =
            tentativeG + Math.abs(gx - cx) + Math.abs(gy - cy) + (nf !== gf ? 1 : 0);
          if (!inOpen[nk]) {
            open.push(nk);
            inOpen[nk] = 1;
          }
        }
      }
    }
  }

  return [];
}

/** Find nearest walkable tile adjacent to a furniture item on a specific floor */
export function findAdjacentWalkableTile(
  layout: OfficeLayout,
  item: FurnitureItem,
  fromX: number,
  fromY: number,
  floor: FloorLevel = 1
): TilePoint | null {
  const candidates: TilePoint[] = [];
  for (let x = item.x - 1; x <= item.x + item.w; x++) {
    for (let y = item.y - 1; y <= item.y + item.h; y++) {
      const inside =
        x >= item.x && x < item.x + item.w && y >= item.y && y < item.y + item.h;
      if (inside) continue;
      const dx = x < item.x ? item.x - x : x >= item.x + item.w ? x - (item.x + item.w - 1) : 0;
      const dy = y < item.y ? item.y - y : y >= item.y + item.h ? y - (item.y + item.h - 1) : 0;
      if (dx + dy !== 1) continue;
      if (!isTileSolid(layout, x, y, { allowChairTiles: true, floor })) {
        candidates.push({ x, y, floor });
      }
    }
  }

  candidates.sort((a, b) => {
    const da = Math.abs(a.x - fromX) + Math.abs(a.y - fromY);
    const db = Math.abs(b.x - fromX) + Math.abs(b.y - fromY);
    return da - db || a.y - b.y || a.x - b.x;
  });

  return candidates[0] ?? null;
}
