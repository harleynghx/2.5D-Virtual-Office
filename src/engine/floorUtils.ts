import {
  cloneLayout,
  createDefaultFloor2WorkFloor,
  createDefaultFloor3StudioMeetings,
  createDefaultFloor4RooftopGym,
} from '../data/defaultOffice';
import {
  TILE_SIZE,
  type FloorTheme,
  type FurnitureItem,
  type LowerFloorLayout,
  type OfficeFloor,
  type OfficeLayout,
  type TileType,
} from '../types/office';
import { isTileSolid } from './pathfinding';

export const DEFAULT_FLOOR_ID = 'floor-1';
export const MAX_FLOORS = 5;
export const MAX_TOTAL_TILES = 12000;

const legacyFloorsCache = new WeakMap<OfficeLayout, OfficeFloor[]>();
const floorViewCache = new WeakMap<OfficeLayout, Map<string, OfficeLayout>>();

function floorToLayoutView(floor: OfficeFloor): OfficeLayout {
  return {
    width: floor.width,
    height: floor.height,
    tiles: floor.tiles,
    furniture: floor.furniture,
    zones: floor.zones,
    spawn: floor.spawn,
  };
}

/**
 * Returns all floors for a layout sorted by ascending level.
 * Legacy v1 layouts without `floors` keep their top-level map verbatim as 1F
 * and append default 2F Open Work Floor, 3F Studio & Meetings, + 4F Rooftop Gym & Chill (WeakMap-memoized).
 */
export function getLayoutFloors(layout: OfficeLayout): OfficeFloor[] {
  if (layout.floors && layout.floors.length > 0) {
    return [...layout.floors].sort((a, b) => a.level - b.level);
  }

  const cached = legacyFloorsCache.get(layout);
  if (cached) return cached;

  const baseView = floorToLayoutView({
    id: DEFAULT_FLOOR_ID,
    name: 'Main HQ',
    shortLabel: '1F',
    level: 1,
    theme: 'office',
    width: layout.width,
    height: layout.height,
    tiles: layout.tiles,
    furniture: layout.furniture,
    zones: layout.zones,
    spawn: layout.spawn,
  });
  const upgradedFurniture = layout.furniture.map((item) => ({
    ...item,
    ...(item.meta ? { meta: { ...item.meta } } : {}),
  }));

  const isFootprintClear = (x: number, y: number, w: number, h: number, ignoreId?: string): boolean => {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        if (isTileSolid(baseView, x + dx, y + dy, { allowChairTiles: false, ignoreFurnitureId: ignoreId })) {
          return false;
        }
      }
    }
    return true;
  };

  if (!upgradedFurniture.some((f) => f.type === 'elevator')) {
    const meetPlant = upgradedFurniture.find((f) => f.id === 'plant-meet-1' && f.x === 10 && f.y === 2);
    const ignoreId = meetPlant?.id;
    const wallTypes = new Set<TileType>([
      'wall_top',
      'wall_front',
      'glass_wall',
      'window',
      'wall_arcade',
    ]);
    const isWallAt = (tx: number, ty: number): boolean => {
      const t = baseView.tiles[ty]?.[tx];
      return t !== undefined && wallTypes.has(t);
    };
    const elevatorCandidates: Array<[number, number]> = [
      [9, 2],
      [11, 2],
      [18, 2],
    ];
    for (let x = 2; x <= layout.width - 4; x++) {
      if (
        isWallAt(x, 0) &&
        isWallAt(x + 1, 0) &&
        !isTileSolid(baseView, x, 1, { allowChairTiles: false }) &&
        !isTileSolid(baseView, x + 1, 1, { allowChairTiles: false })
      ) {
        elevatorCandidates.push([x, 1]);
      }
      elevatorCandidates.push([x, 2]);
    }
    for (const [ex, ey] of elevatorCandidates) {
      if (
        isFootprintClear(ex, ey, 2, 1, ignoreId) &&
        !isTileSolid(baseView, ex, ey + 1, { allowChairTiles: false }) &&
        !isTileSolid(baseView, ex + 1, ey + 1, { allowChairTiles: false })
      ) {
        if (meetPlant && ex <= 10 && ex + 1 >= 10 && ey === 2) {
          if (isFootprintClear(18, 2, 1, 1)) {
            meetPlant.x = 18;
            meetPlant.y = 2;
          } else {
            continue;
          }
        }
        upgradedFurniture.push({
          id: 'elevator-f1',
          type: 'elevator',
          x: ex,
          y: ey,
          w: 2,
          h: 1,
          dir: 'down',
        });
        break;
      }
    }
  }

  if (!upgradedFurniture.some((f) => f.type === 'stairs_up')) {
    const stairsCandidates: Array<[number, number]> = [
      [16, 15],
      [15, 15],
      [17, 15],
      [9, 15],
      [8, 15],
    ];
    for (const [sx, sy] of stairsCandidates) {
      if (sx >= 1 && sy >= 2 && sx + 1 < layout.width - 1 && sy + 1 < layout.height - 1) {
        if (isFootprintClear(sx, sy, 2, 2)) {
          upgradedFurniture.push({
            id: 'stairs-up-f1',
            type: 'stairs_up',
            x: sx,
            y: sy,
            w: 2,
            h: 2,
            dir: 'up',
          });
          break;
        }
      }
    }
  }

  const floor1: OfficeFloor = {
    id: DEFAULT_FLOOR_ID,
    name: 'Main HQ',
    shortLabel: '1F',
    level: 1,
    theme: 'office',
    width: layout.width,
    height: layout.height,
    tiles: layout.tiles,
    furniture: upgradedFurniture,
    zones: layout.zones,
    spawn: layout.spawn,
  };

  const floors = [
    floor1,
    createDefaultFloor2WorkFloor(),
    createDefaultFloor3StudioMeetings(),
    createDefaultFloor4RooftopGym(),
  ];
  legacyFloorsCache.set(layout, floors);
  return floors;
}

/**
 * Returns a WeakMap-memoized OfficeLayout view for the specified floor so
 * renderer surface caches and simulation lookup maps remain referentially stable.
 */
export function getFloorAsLayout(
  layout: OfficeLayout,
  floorId?: string
): OfficeLayout {
  const floors = getLayoutFloors(layout);
  const desiredId = floorId ?? layout.defaultFloorId ?? DEFAULT_FLOOR_ID;
  const target = floors.find((f) => f.id === desiredId) ?? floors[0];
  const attachLower =
    target.id === (layout.defaultFloorId ?? DEFAULT_FLOOR_ID)
      ? layout.lowerFloor
      : undefined;

  let perFloor = floorViewCache.get(layout);
  if (!perFloor) {
    perFloor = new Map<string, OfficeLayout>();
    floorViewCache.set(layout, perFloor);
  }

  const cached = perFloor.get(target.id);
  if (
    cached &&
    cached.width === target.width &&
    cached.height === target.height &&
    cached.tiles === target.tiles &&
    cached.furniture === target.furniture &&
    cached.zones === target.zones &&
    cached.spawn === target.spawn &&
    cached.lowerFloor === attachLower
  ) {
    return cached;
  }

  const view = attachLower
    ? { ...floorToLayoutView(target), lowerFloor: attachLower }
    : floorToLayoutView(target);
  perFloor.set(target.id, view);
  return view;
}

/**
 * Returns a new v2 OfficeLayout with the matching floor replaced by updatedFloor,
 * preserving all other floors and mirroring floors[0] onto top-level fields.
 */
export function replaceFloorInLayout(
  layout: OfficeLayout,
  floorId: string,
  updatedFloor: OfficeLayout
): OfficeLayout {
  const clonedUpdated = cloneLayout(updatedFloor);
  const baseFloors = getLayoutFloors(layout).map((floor) => ({
    ...floor,
    tiles: floor.tiles.map((row) => [...row]),
    furniture: floor.furniture.map((item) => ({
      ...item,
      ...(item.meta ? { meta: { ...item.meta } } : {}),
    })),
    zones: floor.zones.map((z) => ({ ...z })),
    spawn: { ...floor.spawn },
  }));

  const idx = baseFloors.findIndex((f) => f.id === floorId);
  if (idx >= 0) {
    baseFloors[idx] = {
      ...baseFloors[idx],
      width: clonedUpdated.width,
      height: clonedUpdated.height,
      tiles: clonedUpdated.tiles,
      furniture: clonedUpdated.furniture,
      zones: clonedUpdated.zones,
      spawn: clonedUpdated.spawn,
    };
  } else {
    baseFloors.push({
      id: floorId,
      name: `Floor ${baseFloors.length + 1}`,
      shortLabel: `${baseFloors.length + 1}F`,
      level: baseFloors.length + 1,
      theme: 'custom',
      width: clonedUpdated.width,
      height: clonedUpdated.height,
      tiles: clonedUpdated.tiles,
      furniture: clonedUpdated.furniture,
      zones: clonedUpdated.zones,
      spawn: clonedUpdated.spawn,
    });
  }

  baseFloors.sort((a, b) => a.level - b.level);
  const primary = baseFloors[0];
  const preservedLower =
    floorId === (layout.defaultFloorId ?? primary.id)
      ? updatedFloor.lowerFloor ?? layout.lowerFloor
      : layout.lowerFloor;

  return {
    schemaVersion: 2,
    defaultFloorId: layout.defaultFloorId ?? primary.id ?? DEFAULT_FLOOR_ID,
    floors: baseFloors,
    ...(preservedLower ? { lowerFloor: preservedLower } : {}),
    width: primary.width,
    height: primary.height,
    tiles: primary.tiles,
    furniture: primary.furniture,
    zones: primary.zones,
    spawn: primary.spawn,
  };
}

export function findDeskFloorId(
  layout: OfficeLayout,
  deskId: string
): string | null {
  const floors = getLayoutFloors(layout);
  for (const floor of floors) {
    if (floor.furniture.some((f) => f.type === 'desk_slot' && f.id === deskId)) {
      return floor.id;
    }
  }
  return null;
}

function computeReachableTiles(
  view: OfficeLayout,
  originTx: number,
  originTy: number
): Uint8Array | null {
  const w = view.width;
  const h = view.height;
  if (w <= 0 || h <= 0) return null;
  const ox = Math.max(0, Math.min(w - 1, Math.floor(originTx)));
  const oy = Math.max(0, Math.min(h - 1, Math.floor(originTy)));
  if (!Number.isFinite(ox) || !Number.isFinite(oy)) return null;

  const dirs: [number, number][] = [
    [0, 1],
    [1, 0],
    [-1, 0],
    [0, -1],
  ];

  let seedX = ox;
  let seedY = oy;
  if (isTileSolid(view, seedX, seedY, { allowChairTiles: false })) {
    // Anchor itself sits on a solid tile; find nearest walkable seed first.
    const seedVisited = new Uint8Array(w * h);
    const seedQueue: number[] = [seedY * w + seedX];
    seedVisited[seedY * w + seedX] = 1;
    let found = false;
    let sh = 0;
    while (sh < seedQueue.length && !found) {
      const idx = seedQueue[sh++];
      const cx = idx % w;
      const cy = (idx - cx) / w;
      for (const [dx, dy] of dirs) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const nIdx = ny * w + nx;
        if (seedVisited[nIdx]) continue;
        seedVisited[nIdx] = 1;
        if (!isTileSolid(view, nx, ny, { allowChairTiles: false })) {
          seedX = nx;
          seedY = ny;
          found = true;
          break;
        }
        seedQueue.push(nIdx);
      }
    }
    if (!found) return null;
  }

  const reachable = new Uint8Array(w * h);
  const startIdx = seedY * w + seedX;
  reachable[startIdx] = 1;
  const queue: number[] = [startIdx];
  let head = 0;
  while (head < queue.length) {
    const idx = queue[head++];
    const cx = idx % w;
    const cy = (idx - cx) / w;
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const nIdx = ny * w + nx;
      if (reachable[nIdx]) continue;
      if (isTileSolid(view, nx, ny, { allowChairTiles: false })) continue;
      reachable[nIdx] = 1;
      queue.push(nIdx);
    }
  }
  return reachable;
}

export function findNearestWalkableWorldSpot(
  view: OfficeLayout,
  startTx: number,
  startTy: number,
  reachableFrom?: { x: number; y: number }
): { x: number; y: number } | null {
  const w = view.width;
  const h = view.height;
  if (w <= 0 || h <= 0) return null;
  const sx = Math.max(0, Math.min(w - 1, Math.floor(startTx)));
  const sy = Math.max(0, Math.min(h - 1, Math.floor(startTy)));

  const anchor = reachableFrom ?? view.spawn;
  const reachable =
    anchor && Number.isFinite(anchor.x) && Number.isFinite(anchor.y)
      ? computeReachableTiles(view, anchor.x, anchor.y)
      : null;

  const isValidTile = (tx: number, ty: number): boolean => {
    if (isTileSolid(view, tx, ty, { allowChairTiles: false })) return false;
    return reachable ? reachable[ty * w + tx] === 1 : true;
  };

  if (isValidTile(sx, sy)) {
    return { x: (sx + 0.5) * TILE_SIZE, y: (sy + 0.5) * TILE_SIZE };
  }

  const visited = new Uint8Array(w * h);
  const queue: number[] = [sy * w + sx];
  visited[sy * w + sx] = 1;
  const dirs: [number, number][] = [
    [0, 1],
    [1, 0],
    [-1, 0],
    [0, -1],
  ];

  let head = 0;
  while (head < queue.length) {
    const idx = queue[head++];
    const cx = idx % w;
    const cy = (idx - cx) / w;
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const nIdx = ny * w + nx;
      if (visited[nIdx]) continue;
      visited[nIdx] = 1;
      if (isValidTile(nx, ny)) {
        return { x: (nx + 0.5) * TILE_SIZE, y: (ny + 0.5) * TILE_SIZE };
      }
      queue.push(nIdx);
    }
  }

  return null;
}

/**
 * Returns safe walkable pixel world coordinates for arriving on a floor:
 * directly south of `elevator`, center of `stairs_up` / `stairs_down`,
 * or nearest walkable BFS tile around the portal, falling back to `floor.spawn`.
 */
export function findFloorArrivalSpot(
  floor: OfficeFloor,
  preferType?: 'elevator' | 'stairs_down' | 'stairs_up'
): { x: number; y: number } {
  const view = floorToLayoutView(floor);
  const targetType = preferType ?? 'elevator';
  const portal = floor.furniture.find((item) => item.type === targetType);

  if (portal) {
    if (portal.type === 'elevator') {
      const southY = Math.floor(portal.y + portal.h);
      const centerX = Math.floor(portal.x + portal.w / 2);
      const candidates = [
        { x: centerX, y: southY },
        { x: Math.floor(portal.x), y: southY },
        { x: Math.floor(portal.x + portal.w - 1), y: southY },
      ];
      for (const c of candidates) {
        if (
          c.x >= 0 &&
          c.y >= 0 &&
          c.x < view.width &&
          c.y < view.height &&
          !isTileSolid(view, c.x, c.y, { allowChairTiles: false })
        ) {
          return { x: (c.x + 0.5) * TILE_SIZE, y: (c.y + 0.5) * TILE_SIZE };
        }
      }
      const near = findNearestWalkableWorldSpot(view, centerX, southY);
      if (near) return near;
    } else {
      const cx = portal.x + portal.w / 2;
      const cy = portal.y + portal.h / 2;
      const cTx = Math.floor(cx);
      const cTy = Math.floor(cy);
      if (
        cTx >= 0 &&
        cTy >= 0 &&
        cTx < view.width &&
        cTy < view.height &&
        !isTileSolid(view, cTx, cTy, { allowChairTiles: false })
      ) {
        return { x: cx * TILE_SIZE, y: cy * TILE_SIZE };
      }
      const near = findNearestWalkableWorldSpot(view, cTx, cTy);
      if (near) return near;
    }
  }

  const spawnSpot = findNearestWalkableWorldSpot(view, floor.spawn.x, floor.spawn.y);
  return (
    spawnSpot ?? {
      x: (floor.spawn.x + 0.5) * TILE_SIZE,
      y: (floor.spawn.y + 0.5) * TILE_SIZE,
    }
  );
}

export function getFloorShortLabel(
  layout: OfficeLayout,
  floorId?: string
): string {
  const floors = getLayoutFloors(layout);
  const desiredId = floorId ?? layout.defaultFloorId ?? DEFAULT_FLOOR_ID;
  const floor = floors.find((f) => f.id === desiredId) ?? floors[0];
  return floor?.shortLabel ?? '1F';
}

function cloneFloorDeep(floor: OfficeFloor): OfficeFloor {
  return {
    ...floor,
    tiles: floor.tiles.map((row) => [...row]),
    furniture: floor.furniture.map((item) => ({
      ...item,
      ...(item.meta ? { meta: { ...item.meta } } : {}),
    })),
    zones: floor.zones.map((z) => ({ ...z })),
    spawn: { ...floor.spawn },
  };
}

function collectAllFurnitureIds(floors: OfficeFloor[]): Set<string> {
  const ids = new Set<string>();
  for (const floor of floors) {
    for (const item of floor.furniture) {
      ids.add(item.id);
    }
  }
  return ids;
}

function allocUniqueId(base: string, usedIds: Set<string>): string {
  let candidate = base;
  let counter = 2;
  while (usedIds.has(candidate)) {
    candidate = `${base}-${counter}`;
    counter += 1;
  }
  usedIds.add(candidate);
  return candidate;
}

function totalTileCount(floors: OfficeFloor[]): number {
  let sum = 0;
  for (const floor of floors) {
    sum += floor.width * floor.height;
  }
  return sum;
}

function finalizeFloors(
  floors: OfficeFloor[],
  preferredDefaultId?: string,
  syncStandardShortLabels = false,
  lowerFloor?: LowerFloorLayout
): OfficeLayout {
  const sorted = [...floors].sort((a, b) => a.level - b.level);
  for (let i = 0; i < sorted.length; i++) {
    const nextLevel = i + 1;
    sorted[i] = {
      ...sorted[i],
      level: nextLevel,
      ...(syncStandardShortLabels && /^\d+F$/i.test(sorted[i].shortLabel)
        ? { shortLabel: `${nextLevel}F` }
        : {}),
    };
  }
  const primary = sorted[0];
  const defaultFloorId =
    preferredDefaultId && sorted.some((f) => f.id === preferredDefaultId)
      ? preferredDefaultId
      : primary.id;

  return {
    schemaVersion: 2,
    defaultFloorId,
    floors: sorted,
    ...(lowerFloor ? { lowerFloor } : {}),
    width: primary.width,
    height: primary.height,
    tiles: primary.tiles,
    furniture: primary.furniture,
    zones: primary.zones,
    spawn: primary.spawn,
  };
}

function clampFloorDim(raw: number | undefined, fallback: number, min: number, max: number): number {
  const v = typeof raw === 'number' && Number.isFinite(raw) ? Math.round(raw) : fallback;
  return Math.max(min, Math.min(max, v));
}

export function addFloorToLayout(
  layout: OfficeLayout,
  opts: { name: string; theme: FloorTheme; width?: number; height?: number; flair?: 'gym' }
): OfficeLayout {
  const floors = getLayoutFloors(layout).map(cloneFloorDeep);
  if (floors.length >= MAX_FLOORS) {
    throw new Error(`Maximum floor limit reached (${MAX_FLOORS} floors).`);
  }

  const width = clampFloorDim(opts.width, 28, 14, 96);
  const height = clampFloorDim(opts.height, 19, 10, 64);
  const nextTotal = totalTileCount(floors) + width * height;
  if (nextTotal > MAX_TOTAL_TILES) {
    throw new Error(
      `Adding a ${width}×${height} floor would exceed the ${MAX_TOTAL_TILES.toLocaleString()} total tile limit.`
    );
  }

  const usedFloorIds = new Set(floors.map((f) => f.id));
  const usedFurnIds = collectAllFurnitureIds(floors);
  const nextLevel = floors.length + 1;
  const floorId = allocUniqueId(`floor-${nextLevel}`, usedFloorIds);
  const elevX = Math.max(2, Math.min(width - 4, Math.floor(width / 2) - 1));
  const w1 = Math.max(2, Math.floor(width * 0.25));
  const w2 = Math.min(width - 4, Math.floor(width * 0.72));
  const wantsGym = opts.flair === 'gym' || /\b(gym|fitness|workout)\b/i.test(opts.name);

  const tiles: TileType[][] = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x): TileType => {
      if (opts.theme === 'rooftop') {
        if (y === 0 || y === height - 1 || x === 0 || x === width - 1) return 'floor_void';
        if (y === 1) {
          if (x >= elevX - 1 && x <= elevX + 2) return 'wall_front';
          return 'railing';
        }
        if (y === height - 2) return 'railing';
        if (x === 1 || x === width - 2) return 'railing_v';
        if (y >= 2 && y <= 5 && x >= elevX - 1 && x <= elevX + 2) return 'floor_rooftop_concrete';
        if (wantsGym && x >= 2 && x <= Math.max(2, elevX - 2) && y >= 2 && y <= height - 3) {
          return 'floor_gym';
        }
        return 'floor_rooftop_deck';
      }
      if (opts.theme === 'arcade') {
        if (y === 0 || y === height - 1 || x === 0 || x === width - 1) return 'wall_arcade';
        if (y === 1) {
          if (x === w1 || x === w1 + 1 || x === w2 || x === w2 + 1) return 'window';
          return 'wall_arcade';
        }
        return 'floor_arcade';
      }
      if (opts.theme === 'office') {
        if (y === 0 || y === height - 1 || x === 0 || x === width - 1) return 'wall_top';
        if (y === 1) {
          if (x === w1 || x === w1 + 1 || x === w2 || x === w2 + 1) return 'window';
          return 'wall_front';
        }
        return 'floor_check';
      }
      // custom theme
      if (y === 0 || y === height - 1 || x === 0 || x === width - 1) return 'wall_top';
      if (y === 1) return 'wall_front';
      return wantsGym ? 'floor_gym' : 'floor_wood';
    })
  );

  const stairsY = Math.max(4, height - 4);
  const furniture: FurnitureItem[] = [
    {
      id: allocUniqueId(`elevator-f${nextLevel}`, usedFurnIds),
      type: 'elevator',
      x: elevX,
      y: 2,
      w: 2,
      h: 1,
      dir: 'down',
      meta: { portalGroupId: 'main-elevator' },
    },
    {
      id: allocUniqueId(`stairs-down-f${nextLevel}`, usedFurnIds),
      type: 'stairs_down',
      x: elevX,
      y: stairsY,
      w: 2,
      h: 2,
      dir: 'down',
    },
  ];

  const zoneColor =
    opts.theme === 'rooftop'
      ? '#4ade80'
      : opts.theme === 'arcade'
      ? '#f472b6'
      : opts.theme === 'office'
      ? '#38bdf8'
      : '#fbbf24';
  const cleanName = opts.name.trim() || `Floor ${nextLevel}`;
  const newFloor: OfficeFloor = {
    id: floorId,
    name: cleanName,
    shortLabel: `${nextLevel}F`,
    level: nextLevel,
    theme: opts.theme,
    width,
    height,
    tiles,
    furniture,
    zones: [
      {
        id: `${floorId}-zone-main`,
        label: cleanName.toUpperCase().slice(0, 18),
        x: Math.max(2, Math.min(width - 3, elevX + 1)),
        y: Math.min(height - 3, 4),
        color: zoneColor,
      },
    ],
    spawn: {
      x: Math.max(1, Math.min(width - 2, elevX)),
      y: Math.max(2, Math.min(height - 2, 3)),
    },
  };

  return finalizeFloors([...floors, newFloor], layout.defaultFloorId, false, layout.lowerFloor);
}

export function duplicateFloorInLayout(
  layout: OfficeLayout,
  sourceFloorId: string
): OfficeLayout {
  const floors = getLayoutFloors(layout).map(cloneFloorDeep);
  if (floors.length >= MAX_FLOORS) {
    throw new Error(`Maximum floor limit reached (${MAX_FLOORS} floors).`);
  }
  const source = floors.find((f) => f.id === sourceFloorId);
  if (!source) {
    throw new Error(`Source floor "${sourceFloorId}" not found.`);
  }
  const nextTotal = totalTileCount(floors) + source.width * source.height;
  if (nextTotal > MAX_TOTAL_TILES) {
    throw new Error(
      `Duplicating "${source.name}" would exceed the ${MAX_TOTAL_TILES.toLocaleString()} total tile limit.`
    );
  }

  const usedFloorIds = new Set(floors.map((f) => f.id));
  const usedFurnIds = collectAllFurnitureIds(floors);
  const usedZoneIds = new Set<string>();
  for (const fl of floors) {
    for (const z of fl.zones) usedZoneIds.add(z.id);
  }

  const nextLevel = floors.length + 1;
  const newFloorId = allocUniqueId(`${source.id}-copy`, usedFloorIds);
  const idMap = new Map<string, string>();
  for (const item of source.furniture) {
    const newId = allocUniqueId(`${newFloorId}-${item.type}`, usedFurnIds);
    idMap.set(item.id, newId);
  }

  const clonedFurniture: FurnitureItem[] = source.furniture.map((item) => {
    const nextMeta = item.meta ? { ...item.meta } : undefined;
    if (nextMeta?.pairedDeskId) {
      nextMeta.pairedDeskId = idMap.get(nextMeta.pairedDeskId) ?? undefined;
      if (!nextMeta.pairedDeskId) delete nextMeta.pairedDeskId;
    }
    return {
      ...item,
      id: idMap.get(item.id) ?? item.id,
      ...(nextMeta ? { meta: nextMeta } : {}),
    };
  });

  const clonedZones = source.zones.map((z) => ({
    ...z,
    id: allocUniqueId(`${newFloorId}-${z.id}`, usedZoneIds),
  }));

  const dupFloor: OfficeFloor = {
    id: newFloorId,
    name: `${source.name} Copy`,
    shortLabel: `${nextLevel}F`,
    level: nextLevel,
    theme: source.theme ?? 'custom',
    width: source.width,
    height: source.height,
    tiles: source.tiles.map((row) => [...row]),
    furniture: clonedFurniture,
    zones: clonedZones,
    spawn: { ...source.spawn },
  };

  return finalizeFloors([...floors, dupFloor], layout.defaultFloorId, false, layout.lowerFloor);
}

export function renameFloorInLayout(
  layout: OfficeLayout,
  floorId: string,
  name: string,
  shortLabel?: string
): OfficeLayout {
  const floors = getLayoutFloors(layout).map(cloneFloorDeep);
  const target = floors.find((f) => f.id === floorId);
  if (!target) return layout;

  const trimmedName = name.trim();
  if (trimmedName) {
    target.name = trimmedName;
  }
  if (shortLabel !== undefined) {
    const trimmedLabel = shortLabel.trim();
    if (trimmedLabel) {
      target.shortLabel = trimmedLabel.slice(0, 6);
    }
  }
  return finalizeFloors(floors, layout.defaultFloorId, false, layout.lowerFloor);
}

export function deleteFloorFromLayout(
  layout: OfficeLayout,
  floorId: string
): OfficeLayout {
  const floors = getLayoutFloors(layout).map(cloneFloorDeep);
  if (floors.length <= 1) return finalizeFloors(floors, layout.defaultFloorId, false, layout.lowerFloor);
  const remaining = floors.filter((f) => f.id !== floorId);
  if (remaining.length === floors.length) return finalizeFloors(floors, layout.defaultFloorId, false, layout.lowerFloor);
  const nextDefault =
    layout.defaultFloorId === floorId ? remaining[0].id : layout.defaultFloorId;
  return finalizeFloors(remaining, nextDefault, true, layout.lowerFloor);
}

export function reorderFloorInLayout(
  layout: OfficeLayout,
  floorId: string,
  delta: -1 | 1
): OfficeLayout {
  const floors = getLayoutFloors(layout).map(cloneFloorDeep);
  const idx = floors.findIndex((f) => f.id === floorId);
  const targetIdx = idx + delta;
  if (idx < 0 || targetIdx < 0 || targetIdx >= floors.length) {
    return finalizeFloors(floors, layout.defaultFloorId, false, layout.lowerFloor);
  }
  const tmp = floors[idx];
  floors[idx] = floors[targetIdx];
  floors[targetIdx] = tmp;
  for (let i = 0; i < floors.length; i++) {
    floors[i].level = i + 1;
  }
  return finalizeFloors(floors, layout.defaultFloorId, true, layout.lowerFloor);
}

export function pasteSelectionIntoFloor(
  layout: OfficeLayout,
  targetFloorId: string,
  items: FurnitureItem[],
  dx = 1,
  dy = 1
): { layout: OfficeLayout; pastedIds: string[] } {
  if (items.length === 0) {
    return { layout, pastedIds: [] };
  }
  const floors = getLayoutFloors(layout).map(cloneFloorDeep);
  const target = floors.find((f) => f.id === targetFloorId);
  if (!target) {
    return { layout, pastedIds: [] };
  }

  const usedIds = collectAllFurnitureIds(floors);
  const idMap = new Map<string, string>();
  for (const item of items) {
    const newId = allocUniqueId(`${target.id}-${item.type}`, usedIds);
    idMap.set(item.id, newId);
  }

  const pastedIds: string[] = [];
  for (const item of items) {
    const newId = idMap.get(item.id) ?? item.id;
    const minX = item.w <= target.width - 2 ? 1 : 0;
    const maxX = Math.max(minX, item.w <= target.width - 2 ? target.width - 1 - item.w : target.width - item.w);
    const minY = item.h <= target.height - 3 ? 2 : 0;
    const maxY = Math.max(minY, item.h <= target.height - 3 ? target.height - 1 - item.h : target.height - item.h);
    const nextX = Math.max(minX, Math.min(maxX, item.x + dx));
    const nextY = Math.max(minY, Math.min(maxY, item.y + dy));
    const nextMeta = item.meta ? { ...item.meta } : undefined;
    if (nextMeta?.pairedDeskId) {
      const remapped = idMap.get(nextMeta.pairedDeskId);
      if (remapped) {
        nextMeta.pairedDeskId = remapped;
      } else {
        delete nextMeta.pairedDeskId;
      }
    }
    target.furniture.push({
      ...item,
      id: newId,
      x: nextX,
      y: nextY,
      ...(nextMeta ? { meta: nextMeta } : {}),
    });
    pastedIds.push(newId);
  }

  return {
    layout: finalizeFloors(floors, layout.defaultFloorId, false, layout.lowerFloor),
    pastedIds,
  };
}
