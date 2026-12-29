import {
  TILE_SIZE,
  type FloorLevel,
  type FurnitureItem,
  type LowerFloorLayout,
  type OfficeLayout,
  type StairConnector,
  type TileType,
  type ZoneLabel,
} from '../types/office';

export const DEFAULT_UPPER_ELEVATION_PX = 48;

export function getFloorElevation(layout: OfficeLayout, floor: FloorLevel): number {
  return floor === 1 && layout.lowerFloor ? layout.lowerFloor.elevationPx : 0;
}

export function getFloorTiles(layout: OfficeLayout, floor: FloorLevel): TileType[][] {
  return floor === 0 && layout.lowerFloor ? layout.lowerFloor.tiles : layout.tiles;
}

export function getFloorFurniture(layout: OfficeLayout, floor: FloorLevel): FurnitureItem[] {
  return floor === 0 && layout.lowerFloor ? layout.lowerFloor.furniture : layout.furniture;
}

export function findStairAtWorld(
  layout: OfficeLayout,
  wx: number,
  wy: number
): StairConnector | null {
  const stairs = layout.lowerFloor?.stairs;
  if (!stairs?.length) return null;
  const ftx = wx / TILE_SIZE;
  const fty = wy / TILE_SIZE;
  for (const s of stairs) {
    if (ftx >= s.x && ftx < s.x + s.w && fty >= s.y && fty < s.y + s.h) {
      return s;
    }
  }
  return null;
}

export function findStairAtTile(
  layout: OfficeLayout,
  tx: number,
  ty: number
): StairConnector | null {
  const stairs = layout.lowerFloor?.stairs;
  if (!stairs?.length) return null;
  for (const s of stairs) {
    if (tx >= s.x && tx < s.x + s.w && ty >= s.y && ty < s.y + s.h) {
      return s;
    }
  }
  return null;
}

/** Returns t ∈ [0, 1] where 0 = 1F bottom landing and 1 = 2F top landing. */
export function getStairProgress(stair: StairConnector, wx: number, wy: number): number {
  let raw = 1;
  switch (stair.downDir) {
    case 'up':
      raw = (wy / TILE_SIZE - stair.y) / Math.max(0.01, stair.h);
      break;
    case 'down':
      raw = 1 - (wy / TILE_SIZE - stair.y) / Math.max(0.01, stair.h);
      break;
    case 'left':
      raw = (wx / TILE_SIZE - stair.x) / Math.max(0.01, stair.w);
      break;
    case 'right':
      raw = 1 - (wx / TILE_SIZE - stair.x) / Math.max(0.01, stair.w);
      break;
  }
  return Math.max(0, Math.min(1, raw));
}

export function getStairEntryTile(
  stair: StairConnector,
  targetFloor: FloorLevel
): { x: number; y: number } {
  const midX = stair.x + Math.floor(stair.w / 2);
  const midY = stair.y + Math.floor(stair.h / 2);
  switch (stair.downDir) {
    case 'up':
      return targetFloor === 1
        ? { x: midX, y: stair.y + stair.h }
        : { x: midX, y: stair.y - 1 };
    case 'down':
      return targetFloor === 1
        ? { x: midX, y: stair.y - 1 }
        : { x: midX, y: stair.y + stair.h };
    case 'left':
      return targetFloor === 1
        ? { x: stair.x + stair.w, y: midY }
        : { x: stair.x - 1, y: midY };
    case 'right':
      return targetFloor === 1
        ? { x: stair.x - 1, y: midY }
        : { x: stair.x + stair.w, y: midY };
  }
}

function hasFurnitureAtTile(furniture: FurnitureItem[], tx: number, ty: number): boolean {
  for (const item of furniture) {
    if (item.type === 'rug_lounge' || item.type === 'rug_entry') continue;
    if (
      tx >= Math.floor(item.x) &&
      tx < Math.ceil(item.x + item.w) &&
      ty >= Math.floor(item.y) &&
      ty < Math.ceil(item.y + item.h)
    ) {
      return true;
    }
  }
  return false;
}

function makeBaseLowerTiles(w: number, h: number, minX = 0): TileType[][] {
  return Array.from({ length: h }, (_, y) =>
    Array.from({ length: w }, (_, x): TileType => {
      if (x < minX) return 'empty';
      if (x === minX) return 'wall_top';
      if (y === 0 || y === h - 1 || x === w - 1) return 'wall_top';
      if (y === 1) {
        if (x % 8 === 3 || x % 8 === 4) return 'window';
        return 'wall_front';
      }
      return 'floor_check';
    })
  );
}

function paintRect(
  tiles: TileType[][],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  tile: TileType,
  minX = 0
): void {
  const h = tiles.length;
  const w = tiles[0]?.length ?? 0;
  for (let y = Math.max(2, y0); y <= Math.min(h - 2, y1); y++) {
    for (let x = Math.max(minX + 1, x0); x <= Math.min(w - 2, x1); x++) {
      tiles[y][x] = tile;
    }
  }
}

/**
 * Non-destructively promotes an existing single-floor layout into the 2nd Floor
 * (`level = 1`, `wz = 48px`) and attaches a brand-new 1st Floor (`level = 0`, `wz = 0`)
 * connected via an open center atrium cutout (`'void'`) and a grand staircase.
 */
function stripLegacySparkPets(items: FurnitureItem[]): FurnitureItem[] {
  return items.filter((f) => (f.type as string) !== 'spark_pet');
}

export function ensureLowerFloor(layout: OfficeLayout): OfficeLayout {
  if (layout.lowerFloor && layout.lowerFloor.tiles?.length) {
    const cleanUpper = stripLegacySparkPets(layout.furniture);
    const cleanLower = stripLegacySparkPets(layout.lowerFloor.furniture);
    if (
      cleanUpper.length === layout.furniture.length &&
      cleanLower.length === layout.lowerFloor.furniture.length
    ) {
      return layout;
    }
    return {
      ...layout,
      furniture: cleanUpper,
      lowerFloor: {
        ...layout.lowerFloor,
        furniture: cleanLower,
      },
    };
  }

  const w = layout.width;
  const h = layout.height;
  const upperTiles = layout.tiles.map((row) => [...row]);

  const safeCutVoid = (x0: number, y0: number, x1: number, y1: number) => {
    for (let y = y0; y <= y1; y++) {
      if (y < 2 || y >= h - 1) continue;
      for (let x = x0; x <= x1; x++) {
        if (x < 1 || x >= w - 1) continue;
        if (!hasFurnitureAtTile(layout.furniture, x, y)) {
          upperTiles[y][x] = 'void';
        }
      }
    }
  };

  let lowerFloor: LowerFloorLayout;

  // Case A: Live 55×21 Office — open the verified empty glass-walled center hall (x=29..36, y=2..7)
  if (w >= 48 && h >= 20) {
    safeCutVoid(29, 2, 36, 7);
    safeCutVoid(32, 8, 33, 8);

    const stair: StairConnector = {
      id: 'stair-main',
      x: 32,
      y: 7,
      w: 2,
      h: 2,
      downDir: 'up',
    };

    // Respect empty left-side columns on the upper floor so 1F never extends under void space
    let minX = w;
    for (let y = 0; y < layout.tiles.length; y++) {
      const row = layout.tiles[y];
      if (!row) continue;
      for (let x = 0; x < row.length; x++) {
        if (row[x] !== 'empty' && x < minX) {
          minX = x;
          break;
        }
      }
    }
    if (minX >= w) minX = 0;

    const tiles = makeBaseLowerTiles(w, h, minX);
    // Warm sunlit courtyard frame under the 2F atrium opening
    paintRect(tiles, 27, 2, 38, 10, 'floor_lounge', minX);
    paintRect(tiles, 29, 2, 36, 7, 'floor_wood', minX);
    // Left 1F Café Bar
    paintRect(tiles, 18, 3, 26, 12, 'floor_kitchen', minX);
    // Right 1F Chill & Arcade Lounge
    paintRect(tiles, 39, 3, 51, 14, 'floor_carpet_blue', minX);
    // West 1F Quiet Study (only when upper floor actually occupies the left wing)
    if (minX <= 2) {
      paintRect(tiles, 2, 3, 15, 16, 'floor_carpet_amber', minX);
    }
    // South 1F Lobby walkway
    paintRect(tiles, 28, 11, 38, 18, 'floor_wood', minX);

    const furniture: FurnitureItem[] = [
      // Open Atrium Courtyard (clearly visible looking straight down from 2F!)
      { id: 'f1-atrium-tree', type: 'atrium_tree', x: 31.5, y: 2.5, w: 3, h: 3 },
      { id: 'f1-cafe-l', type: 'cafe_table', x: 29.8, y: 4.5, w: 1, h: 1 },
      { id: 'f1-chair-l1', type: 'chair', x: 29.0, y: 4.5, w: 1, h: 1, dir: 'right', meta: { seatKind: 'lounge' } },
      { id: 'f1-cafe-r', type: 'cafe_table', x: 35.2, y: 4.5, w: 1, h: 1 },
      { id: 'f1-chair-r1', type: 'chair', x: 36.0, y: 4.5, w: 1, h: 1, dir: 'left', meta: { seatKind: 'lounge' } },
      { id: 'f1-lamp-1', type: 'floor_lamp', x: 29, y: 2, w: 1, h: 1 },
      { id: 'f1-lamp-2', type: 'floor_lamp', x: 36, y: 2, w: 1, h: 1 },
      { id: 'f1-lamp-3', type: 'floor_lamp', x: 29, y: 7, w: 1, h: 1 },
      { id: 'f1-lamp-4', type: 'floor_lamp', x: 36, y: 7, w: 1, h: 1 },
      { id: 'f1-plant-1', type: 'plant', x: 30, y: 2, w: 1, h: 1 },
      { id: 'f1-plant-2', type: 'plant', x: 35, y: 2, w: 1, h: 1 },

      // 1F Left Café Bar
      { id: 'f1-kitchen-counter', type: 'kitchen_counter', x: 19, y: 3, w: 2, h: 1 },
      { id: 'f1-coffee', type: 'coffee_machine', x: 21, y: 3, w: 1, h: 1 },
      { id: 'f1-vending', type: 'vending_machine', x: 23, y: 3, w: 1, h: 1 },
      { id: 'f1-water', type: 'water_cooler', x: 24, y: 3, w: 1, h: 1 },
      { id: 'f1-cafe-b1', type: 'cafe_table', x: 21, y: 7, w: 1, h: 1 },
      { id: 'f1-chair-b1', type: 'chair', x: 20, y: 7, w: 1, h: 1, dir: 'right', meta: { seatKind: 'lounge' } },
      { id: 'f1-chair-b2', type: 'chair', x: 22, y: 7, w: 1, h: 1, dir: 'left', meta: { seatKind: 'lounge' } },
      { id: 'f1-cafe-b2', type: 'cafe_table', x: 21, y: 10, w: 1, h: 1 },
      { id: 'f1-chair-b3', type: 'chair', x: 20, y: 10, w: 1, h: 1, dir: 'right', meta: { seatKind: 'lounge' } },
      { id: 'f1-chair-b4', type: 'chair', x: 22, y: 10, w: 1, h: 1, dir: 'left', meta: { seatKind: 'lounge' } },

      // 1F Right Arcade & Chill Lounge
      { id: 'f1-rug-lounge', type: 'rug_lounge', x: 41, y: 5, w: 4, h: 3 },
      { id: 'f1-bookshelf-1', type: 'bookshelf', x: 40, y: 3, w: 2, h: 1 },
      { id: 'f1-sofa-1', type: 'sofa', x: 42, y: 4, w: 3, h: 1, dir: 'down' },
      { id: 'f1-jukebox', type: 'jukebox', x: 46, y: 4, w: 1, h: 1 },
      { id: 'f1-lamp-r', type: 'floor_lamp', x: 48, y: 4, w: 1, h: 1 },
      { id: 'f1-pingpong', type: 'ping_pong', x: 42, y: 10, w: 3, h: 2 },
      { id: 'f1-dartboard', type: 'dartboard', x: 47, y: 10, w: 1, h: 1 },
      { id: 'f1-plant-r1', type: 'plant', x: 49, y: 6, w: 1, h: 1 },
      { id: 'f1-plant-r2', type: 'plant', x: 49, y: 12, w: 1, h: 1 },

      // 1F South Grand Lobby
      { id: 'f1-rug-entry', type: 'rug_entry', x: 31, y: 15, w: 4, h: 2 },
      { id: 'f1-reception', type: 'reception_desk', x: 31.5, y: 13, w: 3, h: 1 },
      { id: 'f1-sofa-lobby-l', type: 'sofa', x: 28, y: 16, w: 3, h: 1, dir: 'up' },
      { id: 'f1-sofa-lobby-r', type: 'sofa', x: 36, y: 16, w: 3, h: 1, dir: 'up' },
      { id: 'f1-plant-lob-l', type: 'plant', x: 29, y: 13, w: 1, h: 1 },
      { id: 'f1-plant-lob-r', type: 'plant', x: 36, y: 13, w: 1, h: 1 },

      // 1F West Gallery Lounge (only when upper floor covers x <= 2)
      ...(minX <= 2
        ? ([
            { id: 'f1-whiteboard', type: 'whiteboard', x: 7, y: 3, w: 2, h: 1 },
            { id: 'f1-conf-table', type: 'conf_table', x: 6, y: 7, w: 4, h: 2 },
            { id: 'f1-mchair-1', type: 'chair', x: 6, y: 6, w: 1, h: 1, dir: 'down', meta: { seatKind: 'meeting' } },
            { id: 'f1-mchair-2', type: 'chair', x: 8, y: 6, w: 1, h: 1, dir: 'down', meta: { seatKind: 'meeting' } },
            { id: 'f1-mchair-3', type: 'chair', x: 6, y: 9, w: 1, h: 1, dir: 'up', meta: { seatKind: 'meeting' } },
            { id: 'f1-mchair-4', type: 'chair', x: 8, y: 9, w: 1, h: 1, dir: 'up', meta: { seatKind: 'meeting' } },
            { id: 'f1-bookshelf-w', type: 'bookshelf', x: 2, y: 3, w: 2, h: 1 },
          ] as FurnitureItem[])
        : []),
    ];

    const zones: ZoneLabel[] = [
      { id: 'f1-zone-atrium', label: '1F SUNLIT ATRIUM', x: 32, y: 2, color: '#fde047' },
      { id: 'f1-zone-cafe', label: '1F CAFÉ BAR', x: 21, y: 3, color: '#fb923c' },
      { id: 'f1-zone-arcade', label: '1F ARCADE & LOUNGE', x: 44, y: 3, color: '#38bdf8' },
      { id: 'f1-zone-lobby', label: '1F GRAND LOBBY', x: 32, y: 12, color: '#f472b6' },
      ...(minX <= 2
        ? [{ id: 'f1-zone-forum', label: '1F TOWN HALL', x: 7, y: 3, color: '#a78bfa' }]
        : []),
    ];

    lowerFloor = {
      tiles,
      furniture,
      zones,
      elevationPx: DEFAULT_UPPER_ELEVATION_PX,
      stairs: [stair],
    };
  } else {
    // Case B: Default 28×19 Demo Office (or custom compact sizes)
    const x0 = Math.max(2, Math.floor(w / 2) - 3);
    const x1 = Math.min(w - 3, x0 + 5);
    const y0 = Math.max(2, Math.floor(h / 2) - 3);
    const y1 = Math.min(h - 4, y0 + 3);
    safeCutVoid(x0, y0, x1, y1);

    const stairX = Math.floor((x0 + x1) / 2);
    const stairY = Math.max(2, y1 - 1);
    safeCutVoid(stairX, stairY, stairX + 1, stairY + 1);

    const stair: StairConnector = {
      id: 'stair-main',
      x: stairX,
      y: stairY,
      w: 2,
      h: 2,
      downDir: 'up',
    };

    const tiles = makeBaseLowerTiles(w, h);
    paintRect(tiles, Math.max(1, x0 - 2), Math.max(2, y0 - 1), Math.min(w - 2, x1 + 2), Math.min(h - 2, y1 + 2), 'floor_lounge');
    paintRect(tiles, x0, y0, x1, y1, 'floor_wood');
    paintRect(tiles, 1, 2, Math.max(2, x0 - 3), h - 3, 'floor_kitchen');
    paintRect(tiles, Math.min(w - 2, x1 + 3), 2, w - 2, h - 3, 'floor_carpet_blue');

    const furniture: FurnitureItem[] = [
      { id: 'f1-atrium-tree', type: 'atrium_tree', x: stairX - 0.5, y: Math.max(2, y0 - 0.5), w: 3, h: 3 },
      { id: 'f1-lamp-1', type: 'floor_lamp', x: x0, y: y0, w: 1, h: 1 },
      { id: 'f1-lamp-2', type: 'floor_lamp', x: x1, y: y0, w: 1, h: 1 },
      { id: 'f1-lamp-3', type: 'floor_lamp', x: x0, y: y1, w: 1, h: 1 },
      { id: 'f1-lamp-4', type: 'floor_lamp', x: x1, y: y1, w: 1, h: 1 },
      { id: 'f1-coffee', type: 'coffee_machine', x: 3, y: 2, w: 1, h: 1 },
      { id: 'f1-vending', type: 'vending_machine', x: 5, y: 2, w: 1, h: 1 },
      { id: 'f1-sofa', type: 'sofa', x: Math.max(1, w - 6), y: 4, w: 3, h: 1, dir: 'down' },
      { id: 'f1-jukebox', type: 'jukebox', x: Math.max(1, w - 3), y: 4, w: 1, h: 1 },
      { id: 'f1-pingpong', type: 'ping_pong', x: Math.max(1, w - 6), y: Math.min(h - 4, 10), w: 3, h: 2 },
    ];

    const zones: ZoneLabel[] = [
      { id: 'f1-zone-atrium', label: '1F ATRIUM', x: stairX, y: y0, color: '#fde047' },
      { id: 'f1-zone-cafe', label: '1F CAFÉ', x: 3, y: 2, color: '#fb923c' },
      { id: 'f1-zone-arcade', label: '1F LOUNGE', x: Math.max(1, w - 5), y: 3, color: '#38bdf8' },
    ];

    lowerFloor = {
      tiles,
      furniture,
      zones,
      elevationPx: DEFAULT_UPPER_ELEVATION_PX,
      stairs: [stair],
    };
  }

  return {
    ...layout,
    tiles: upperTiles,
    lowerFloor,
  };
}
