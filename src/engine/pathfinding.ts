import { FURNITURE_SPECS } from '../data/defaultOffice';
import { TILE_SIZE, type FurnitureItem, type OfficeLayout, type TileType } from '../types/office';

const BLOCKING_TILES = new Set<TileType>([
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

export function isBaseTileBlocking(layout: OfficeLayout, tx: number, ty: number): boolean {
  if (tx < 0 || ty < 0 || tx >= layout.width || ty >= layout.height) return true;
  const tile = layout.tiles[ty]?.[tx];
  return !tile || BLOCKING_TILES.has(tile);
}

export function isWorldPointBlockedByFurniture(
  layout: OfficeLayout,
  wx: number,
  wy: number,
  options?: { allowChairTiles?: boolean; ignoreFurnitureId?: string }
): boolean {
  const ftx = wx / TILE_SIZE;
  const fty = wy / TILE_SIZE;
  for (const item of layout.furniture) {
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
  options?: { allowChairTiles?: boolean; ignoreFurnitureId?: string }
): boolean {
  if (isBaseTileBlocking(layout, tx, ty)) return true;

  const cx = tx + 0.5;
  const cy = ty + 0.5;
  for (const item of layout.furniture) {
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
  ty: number
): FurnitureItem | null {
  const cx = tx + 0.5;
  const cy = ty + 0.5;
  for (const item of layout.furniture) {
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
}

/**
 * Deterministic 4-directional A* pathfinder on base tile footprints.
 * Consistent tie-breaking guarantees identical paths on all connected clients.
 */
export function findPath(
  layout: OfficeLayout,
  startX: number,
  startY: number,
  goalX: number,
  goalY: number
): TilePoint[] {
  const sx = Math.max(0, Math.min(layout.width - 1, Math.round(startX)));
  const sy = Math.max(0, Math.min(layout.height - 1, Math.round(startY)));
  const gx = Math.max(0, Math.min(layout.width - 1, Math.round(goalX)));
  const gy = Math.max(0, Math.min(layout.height - 1, Math.round(goalY)));

  if (sx === gx && sy === gy) return [];

  const targetChair = getChairAtTile(layout, gx, gy);
  if (isTileSolid(layout, gx, gy, { allowChairTiles: Boolean(targetChair) })) {
    return [];
  }

  const key = (x: number, y: number) => y * layout.width + x;
  const total = layout.width * layout.height;

  const gScore = new Float64Array(total).fill(Infinity);
  const fScore = new Float64Array(total).fill(Infinity);
  const cameFrom = new Int32Array(total).fill(-1);
  const closed = new Uint8Array(total);
  const inOpen = new Uint8Array(total);

  const startKey = key(sx, sy);
  const goalKey = key(gx, gy);
  gScore[startKey] = 0;
  fScore[startKey] = Math.abs(gx - sx) + Math.abs(gy - sy);

  const open: number[] = [startKey];
  inOpen[startKey] = 1;

  // Fixed cardinal direction order for strict determinism
  const dirs = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];

  let iterations = 0;
  const maxIterations = total * 2;

  while (open.length > 0 && iterations++ < maxIterations) {
    // Deterministic min selection (tie-break by lowest fScore, then lowest node index)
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
        const cx = cur % layout.width;
        const cy = Math.floor(cur / layout.width);
        path.push({ x: cx, y: cy });
        cur = cameFrom[cur];
      }
      path.reverse();
      return path;
    }

    open.splice(bestIdx, 1);
    inOpen[bestKey] = 0;
    closed[bestKey] = 1;

    const cx = bestKey % layout.width;
    const cy = Math.floor(bestKey / layout.width);

    for (let d = 0; d < dirs.length; d++) {
      const nx = cx + dirs[d][0];
      const ny = cy + dirs[d][1];
      if (nx < 0 || ny < 0 || nx >= layout.width || ny >= layout.height) continue;

      const nk = key(nx, ny);
      if (closed[nk]) continue;

      const isGoal = nk === goalKey;
      if (
        isTileSolid(layout, nx, ny, {
          allowChairTiles: isGoal && Boolean(targetChair),
        })
      ) {
        continue;
      }

      const tentativeG = gScore[bestKey] + 1;
      if (tentativeG < gScore[nk]) {
        cameFrom[nk] = bestKey;
        gScore[nk] = tentativeG;
        fScore[nk] = tentativeG + Math.abs(gx - nx) + Math.abs(gy - ny);
        if (!inOpen[nk]) {
          open.push(nk);
          inOpen[nk] = 1;
        }
      }
    }
  }

  return [];
}

/** Find nearest walkable tile adjacent to a furniture item */
export function findAdjacentWalkableTile(
  layout: OfficeLayout,
  item: FurnitureItem,
  fromX: number,
  fromY: number
): TilePoint | null {
  const candidates: TilePoint[] = [];
  for (let x = item.x - 1; x <= item.x + item.w; x++) {
    for (let y = item.y - 1; y <= item.y + item.h; y++) {
      const inside =
        x >= item.x && x < item.x + item.w && y >= item.y && y < item.y + item.h;
      if (inside) continue;
      // Prefer cardinal adjacency to footprint
      const dx = x < item.x ? item.x - x : x >= item.x + item.w ? x - (item.x + item.w - 1) : 0;
      const dy = y < item.y ? item.y - y : y >= item.y + item.h ? y - (item.y + item.h - 1) : 0;
      if (dx + dy !== 1) continue;
      if (!isTileSolid(layout, x, y, { allowChairTiles: true })) {
        candidates.push({ x, y });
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
