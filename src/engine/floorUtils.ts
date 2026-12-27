import {
  cloneLayout,
  createDefaultFloor2SkyTerrace,
  createDefaultFloor3ArcadeDojo,
} from '../data/defaultOffice';
import {
  TILE_SIZE,
  type OfficeFloor,
  type OfficeLayout,
} from '../types/office';
import { isTileSolid } from './pathfinding';

export const DEFAULT_FLOOR_ID = 'floor-1';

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
 * and append default 2F Sky Terrace + 3F Arcade & Dojo (WeakMap-memoized).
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
    const elevatorCandidates: Array<[number, number]> = [
      [9, 2],
      [11, 2],
      [18, 2],
    ];
    for (let x = 2; x <= layout.width - 4; x++) {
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
    createDefaultFloor2SkyTerrace(),
    createDefaultFloor3ArcadeDojo(),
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
    cached.spawn === target.spawn
  ) {
    return cached;
  }

  const view = floorToLayoutView(target);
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

  return {
    schemaVersion: 2,
    defaultFloorId: layout.defaultFloorId ?? primary.id ?? DEFAULT_FLOOR_ID,
    floors: baseFloors,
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

function findNearestWalkableWorldSpot(
  view: OfficeLayout,
  startTx: number,
  startTy: number
): { x: number; y: number } | null {
  const w = view.width;
  const h = view.height;
  const sx = Math.max(0, Math.min(w - 1, Math.floor(startTx)));
  const sy = Math.max(0, Math.min(h - 1, Math.floor(startTy)));

  if (!isTileSolid(view, sx, sy, { allowChairTiles: false })) {
    return { x: (sx + 0.5) * TILE_SIZE, y: (sy + 0.5) * TILE_SIZE };
  }

  const visited = new Uint8Array(w * h);
  const queue: [number, number][] = [[sx, sy]];
  visited[sy * w + sx] = 1;
  const dirs: [number, number][] = [
    [0, 1],
    [1, 0],
    [-1, 0],
    [0, -1],
  ];

  let head = 0;
  while (head < queue.length) {
    const [cx, cy] = queue[head++];
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const idx = ny * w + nx;
      if (visited[idx]) continue;
      visited[idx] = 1;
      if (!isTileSolid(view, nx, ny, { allowChairTiles: false })) {
        return { x: (nx + 0.5) * TILE_SIZE, y: (ny + 0.5) * TILE_SIZE };
      }
      queue.push([nx, ny]);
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
