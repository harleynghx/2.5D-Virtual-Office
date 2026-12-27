import type { Direction } from '../types/avatar';
import type {
  FurnitureItem,
  FurnitureType,
  OfficeFloor,
  OfficeLayout,
  TileType,
  ZoneLabel,
} from '../types/office';

export interface FurnitureFootprintSpec {
  w: number;
  h: number;
  walkable: boolean;
  label: string;
  interactive?: boolean;
}

export const FURNITURE_SPECS: Record<FurnitureType, FurnitureFootprintSpec> = {
  desk_slot: { w: 2, h: 1, walkable: false, label: 'Personal Desk', interactive: true },
  chair: { w: 1, h: 1, walkable: true, label: 'Office Chair', interactive: true },
  conf_table: { w: 4, h: 2, walkable: false, label: 'Conference Table', interactive: false },
  coffee_machine: { w: 1, h: 1, walkable: false, label: 'Coffee Machine', interactive: true },
  vending_machine: { w: 1, h: 1, walkable: false, label: 'Vending Machine', interactive: true },
  water_cooler: { w: 1, h: 1, walkable: false, label: 'Water Cooler', interactive: true },
  kitchen_counter: { w: 2, h: 1, walkable: false, label: 'Kitchen Counter', interactive: false },
  sofa: { w: 3, h: 1, walkable: false, label: 'Lounge Sofa', interactive: true },
  bookshelf: { w: 2, h: 1, walkable: false, label: 'Bookshelf', interactive: false },
  shelf: { w: 1, h: 1, walkable: false, label: 'Shelf', interactive: false },
  cabinet: { w: 2, h: 1, walkable: false, label: 'Cabinet', interactive: false },
  plant: { w: 1, h: 1, walkable: false, label: 'Potted Plant', interactive: false },
  atrium_tree: { w: 3, h: 3, walkable: false, label: 'Atrium Tree Bench', interactive: true },
  spark_pet: { w: 1, h: 1, walkable: true, label: 'Pikachu', interactive: false },
  whiteboard: { w: 2, h: 1, walkable: false, label: 'Shared Whiteboard', interactive: true },
  jukebox: { w: 1, h: 1, walkable: false, label: 'Lo-fi Jukebox', interactive: true },
  ping_pong: { w: 3, h: 2, walkable: false, label: 'Ping-Pong Table', interactive: true },
  dartboard: { w: 1, h: 1, walkable: false, label: 'Dartboard', interactive: true },
  reception_desk: { w: 3, h: 1, walkable: false, label: 'Reception Desk', interactive: false },
  rug_lounge: { w: 4, h: 3, walkable: true, label: 'Lounge Rug', interactive: false },
  rug_entry: { w: 3, h: 2, walkable: true, label: 'Welcome Rug', interactive: false },
  cafe_table: { w: 1, h: 1, walkable: false, label: 'Cafe Table', interactive: false },
  filing_cabinet: { w: 1, h: 1, walkable: false, label: 'Filing Cabinet', interactive: false },
  floor_lamp: { w: 1, h: 1, walkable: false, label: 'Floor Lamp', interactive: true },
  elevator: { w: 2, h: 1, walkable: false, label: 'Elevator', interactive: true },
  stairs_up: { w: 2, h: 2, walkable: true, label: 'Stairs Up', interactive: true },
  stairs_down: { w: 2, h: 2, walkable: true, label: 'Stairs Down', interactive: true },
  arcade_cabinet: { w: 1, h: 1, walkable: false, label: 'Arcade Cabinet', interactive: true },
  patio_umbrella: { w: 2, h: 2, walkable: false, label: 'Patio Umbrella', interactive: false },
  planter_box: { w: 2, h: 1, walkable: false, label: 'Planter Box', interactive: false },
};

const DIR_CW: Record<Direction, Direction> = {
  down: 'left',
  left: 'up',
  up: 'right',
  right: 'down',
};

export function rotateDirectionCW(dir: Direction): Direction {
  return DIR_CW[dir];
}

export function getRotatedFootprint(
  type: FurnitureType,
  dir: Direction
): { w: number; h: number } {
  const spec = FURNITURE_SPECS[type];
  if (dir === 'left' || dir === 'right') {
    return { w: spec.h, h: spec.w };
  }
  return { w: spec.w, h: spec.h };
}

export function createDefaultFloor2SkyTerrace(): OfficeFloor {
  const width = 28;
  const height = 19;

  const tiles: TileType[][] = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x): TileType => {
      // Open-air sky border surrounding the rooftop terrace
      if (y === 0 || y === height - 1 || x === 0 || x === width - 1) return 'floor_void';

      // North edge: elevator bulkhead core + glass balcony railings
      if (y === 1) {
        if (x >= 8 && x <= 12) return 'wall_front';
        return 'railing';
      }

      // South edge railing
      if (y === height - 2) return 'railing';

      // West & East edge railings
      if (x === 1 || x === width - 2) return 'railing_v';

      // Concrete elevator plaza, meeting terrace, coffee patio, and stairwell landing
      if (y >= 2 && y <= 6 && x >= 8 && x <= 18) return 'floor_rooftop_concrete';
      if (y >= 2 && y <= 5 && x >= 19 && x <= 25) return 'floor_rooftop_concrete';
      if (y >= 14 && y <= 16 && x >= 8 && x <= 18) return 'floor_rooftop_concrete';

      // West Sky Lawn & East Garden Turf
      if (x >= 2 && x <= 7 && y >= 2 && y <= 16) return 'floor_rooftop_turf';
      if (x >= 20 && x <= 25 && y >= 12 && y <= 16) return 'floor_rooftop_turf';

      // Warm cedar rooftop deck across center & east terrace
      return 'floor_rooftop_deck';
    })
  );

  const furniture: FurnitureItem[] = [
    // Core Portals
    {
      id: 'elevator-f2',
      type: 'elevator',
      x: 9,
      y: 2,
      w: 2,
      h: 1,
      dir: 'down',
      meta: { portalGroupId: 'main-elevator' },
    },
    {
      id: 'stairs-up-f2',
      type: 'stairs_up',
      x: 10,
      y: 15,
      w: 2,
      h: 2,
      dir: 'up',
      meta: { portalGroupId: 'stairs-2-3' },
    },
    {
      id: 'stairs-down-f2',
      type: 'stairs_down',
      x: 16,
      y: 15,
      w: 2,
      h: 2,
      dir: 'down',
      meta: { portalGroupId: 'stairs-1-2' },
    },

    // West Sky Garden (turf lawn, hedges, umbrella lounges)
    { id: 'f2-planter-1', type: 'planter_box', x: 2, y: 2, w: 2, h: 1 },
    { id: 'f2-planter-2', type: 'planter_box', x: 5, y: 2, w: 2, h: 1 },
    { id: 'f2-plant-1', type: 'plant', x: 7, y: 2, w: 1, h: 1 },
    { id: 'f2-umbrella-1', type: 'patio_umbrella', x: 3, y: 5, w: 2, h: 2 },
    { id: 'f2-chair-lawn-1', type: 'chair', x: 2, y: 5, w: 1, h: 1, dir: 'right', meta: { seatKind: 'lounge' } },
    { id: 'f2-chair-lawn-2', type: 'chair', x: 5, y: 6, w: 1, h: 1, dir: 'left', meta: { seatKind: 'lounge' } },
    { id: 'f2-umbrella-2', type: 'patio_umbrella', x: 3, y: 10, w: 2, h: 2 },
    { id: 'f2-chair-lawn-3', type: 'chair', x: 2, y: 10, w: 1, h: 1, dir: 'right', meta: { seatKind: 'lounge' } },
    { id: 'f2-chair-lawn-4', type: 'chair', x: 5, y: 11, w: 1, h: 1, dir: 'left', meta: { seatKind: 'lounge' } },
    { id: 'f2-planter-3', type: 'planter_box', x: 2, y: 15, w: 2, h: 1 },
    { id: 'f2-sofa-1', type: 'sofa', x: 4, y: 15, w: 3, h: 1, dir: 'up' },
    { id: 'f2-lamp-4', type: 'floor_lamp', x: 7, y: 13, w: 1, h: 1 },

    // North Meeting Terrace
    { id: 'f2-whiteboard-1', type: 'whiteboard', x: 15, y: 2, w: 2, h: 1 },
    { id: 'f2-planter-5', type: 'planter_box', x: 18, y: 2, w: 2, h: 1 },
    { id: 'f2-conf-1', type: 'conf_table', x: 13, y: 4, w: 4, h: 2 },
    { id: 'f2-chair-meet-1', type: 'chair', x: 13, y: 3, w: 1, h: 1, dir: 'down', meta: { seatKind: 'meeting' } },
    { id: 'f2-chair-meet-2', type: 'chair', x: 15, y: 3, w: 1, h: 1, dir: 'down', meta: { seatKind: 'meeting' } },
    { id: 'f2-chair-meet-3', type: 'chair', x: 13, y: 6, w: 1, h: 1, dir: 'up', meta: { seatKind: 'meeting' } },
    { id: 'f2-chair-meet-4', type: 'chair', x: 15, y: 6, w: 1, h: 1, dir: 'up', meta: { seatKind: 'meeting' } },

    // Outdoor Coffee Bar (top-right)
    { id: 'f2-counter-1', type: 'kitchen_counter', x: 20, y: 2, w: 2, h: 1 },
    { id: 'f2-coffee-1', type: 'coffee_machine', x: 22, y: 2, w: 1, h: 1 },
    { id: 'f2-water-1', type: 'water_cooler', x: 24, y: 2, w: 1, h: 1 },
    { id: 'f2-cafe-1', type: 'cafe_table', x: 22, y: 5, w: 1, h: 1 },
    { id: 'f2-chair-cafe-1', type: 'chair', x: 21, y: 5, w: 1, h: 1, dir: 'right', meta: { seatKind: 'lounge' } },
    { id: 'f2-chair-cafe-2', type: 'chair', x: 23, y: 5, w: 1, h: 1, dir: 'left', meta: { seatKind: 'lounge' } },

    // Scenic Sky Desks (center cedar deck)
    { id: 'f2-desk-1', type: 'desk_slot', x: 9, y: 9, w: 2, h: 1, dir: 'down', meta: { deskLabel: 'Sky Desk 1' } },
    { id: 'f2-chair-desk-1', type: 'chair', x: 9, y: 10, w: 1, h: 1, dir: 'up', meta: { seatKind: 'desk', pairedDeskId: 'f2-desk-1' } },
    { id: 'f2-desk-2', type: 'desk_slot', x: 13, y: 9, w: 2, h: 1, dir: 'down', meta: { deskLabel: 'Sky Desk 2' } },
    { id: 'f2-chair-desk-2', type: 'chair', x: 13, y: 10, w: 1, h: 1, dir: 'up', meta: { seatKind: 'desk', pairedDeskId: 'f2-desk-2' } },
    { id: 'f2-desk-3', type: 'desk_slot', x: 18, y: 9, w: 2, h: 1, dir: 'down', meta: { deskLabel: 'Sky Desk 3' } },
    { id: 'f2-chair-desk-3', type: 'chair', x: 18, y: 10, w: 1, h: 1, dir: 'up', meta: { seatKind: 'desk', pairedDeskId: 'f2-desk-3' } },
    { id: 'f2-desk-4', type: 'desk_slot', x: 22, y: 9, w: 2, h: 1, dir: 'down', meta: { deskLabel: 'Sky Desk 4' } },
    { id: 'f2-chair-desk-4', type: 'chair', x: 22, y: 10, w: 1, h: 1, dir: 'up', meta: { seatKind: 'desk', pairedDeskId: 'f2-desk-4' } },

    // East Garden Lounge & Patio Lighting
    { id: 'f2-lamp-1', type: 'floor_lamp', x: 8, y: 6, w: 1, h: 1 },
    { id: 'f2-lamp-2', type: 'floor_lamp', x: 25, y: 6, w: 1, h: 1 },
    { id: 'f2-lamp-3', type: 'floor_lamp', x: 25, y: 12, w: 1, h: 1 },
    { id: 'f2-umbrella-3', type: 'patio_umbrella', x: 21, y: 13, w: 2, h: 2 },
    { id: 'f2-chair-east-1', type: 'chair', x: 20, y: 13, w: 1, h: 1, dir: 'right', meta: { seatKind: 'lounge' } },
    { id: 'f2-chair-east-2', type: 'chair', x: 23, y: 14, w: 1, h: 1, dir: 'left', meta: { seatKind: 'lounge' } },
    { id: 'f2-planter-4', type: 'planter_box', x: 21, y: 16, w: 2, h: 1 },
    { id: 'f2-plant-2', type: 'plant', x: 25, y: 16, w: 1, h: 1 },
  ];

  const zones: ZoneLabel[] = [
    { id: 'f2-zone-garden', label: 'SKY GARDEN', x: 4, y: 3, color: '#4ade80' },
    { id: 'f2-zone-meet', label: 'TERRACE MEET', x: 14, y: 3, color: '#38bdf8' },
    { id: 'f2-zone-cafe', label: 'ROOFTOP CAFE', x: 22, y: 3, color: '#fb923c' },
    { id: 'f2-zone-desks', label: 'SKY DESKS', x: 15, y: 8, color: '#fbbf24' },
    { id: 'f2-zone-stairs', label: 'STAIRWELL', x: 13, y: 14, color: '#c084fc' },
  ];

  return {
    id: 'floor-2',
    name: 'Sky Terrace',
    shortLabel: '2F',
    level: 2,
    theme: 'rooftop',
    width,
    height,
    tiles,
    furniture,
    zones,
    spawn: { x: 13, y: 14 },
  };
}

export function createDefaultFloor3ArcadeDojo(): OfficeFloor {
  const width = 28;
  const height = 19;

  const tiles: TileType[][] = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x): TileType => {
      if (y === 0 || y === height - 1 || x === 0 || x === width - 1) return 'wall_arcade';
      if (y === 1) {
        if (x === 3 || x === 4 || x === 23 || x === 24) return 'window';
        return 'wall_arcade';
      }

      // Glass acoustic partition framing Dojo Lounge with wide open entries
      if (y === 8 && x >= 19 && x <= 24) return 'glass_wall';

      // Dojo Lounge (top-right)
      if (y >= 2 && y <= 7 && x >= 15 && x <= 26) return 'floor_wood';

      // R&D Studio (bottom-right)
      if (y >= 9 && y <= 17 && x >= 15 && x <= 26) return 'floor_carpet_blue';

      // Arcade Alley & Central Hall
      return 'floor_arcade';
    })
  );

  const furniture: FurnitureItem[] = [
    // Core Portals
    {
      id: 'elevator-f3',
      type: 'elevator',
      x: 9,
      y: 2,
      w: 2,
      h: 1,
      dir: 'down',
      meta: { portalGroupId: 'main-elevator' },
    },
    {
      id: 'stairs-down-f3',
      type: 'stairs_down',
      x: 10,
      y: 15,
      w: 2,
      h: 2,
      dir: 'down',
      meta: { portalGroupId: 'stairs-2-3' },
    },

    // Arcade Alley (left wing)
    { id: 'f3-jukebox-1', type: 'jukebox', x: 1, y: 2, w: 1, h: 1 },
    { id: 'f3-arcade-1', type: 'arcade_cabinet', x: 2, y: 2, w: 1, h: 1, dir: 'down', meta: { variant: 'cyber' } },
    { id: 'f3-arcade-2', type: 'arcade_cabinet', x: 3, y: 2, w: 1, h: 1, dir: 'down', meta: { variant: 'retro' } },
    { id: 'f3-arcade-3', type: 'arcade_cabinet', x: 5, y: 2, w: 1, h: 1, dir: 'down', meta: { variant: 'synth' } },
    { id: 'f3-arcade-4', type: 'arcade_cabinet', x: 6, y: 2, w: 1, h: 1, dir: 'down', meta: { variant: 'emerald' } },
    { id: 'f3-lamp-1', type: 'floor_lamp', x: 7, y: 2, w: 1, h: 1 },
    { id: 'f3-dartboard-1', type: 'dartboard', x: 1, y: 6, w: 1, h: 1 },
    { id: 'f3-vending-1', type: 'vending_machine', x: 1, y: 10, w: 1, h: 1 },
    { id: 'f3-pingpong-1', type: 'ping_pong', x: 3, y: 9, w: 3, h: 2 },
    { id: 'f3-rug-arcade', type: 'rug_lounge', x: 2, y: 13, w: 4, h: 3 },
    { id: 'f3-sofa-arcade', type: 'sofa', x: 3, y: 16, w: 3, h: 1, dir: 'up' },
    { id: 'f3-cafe-1', type: 'cafe_table', x: 7, y: 15, w: 1, h: 1 },
    { id: 'f3-lamp-2', type: 'floor_lamp', x: 1, y: 16, w: 1, h: 1 },
    { id: 'f3-plant-1', type: 'plant', x: 8, y: 16, w: 1, h: 1 },

    // Dojo Lounge (top-right)
    { id: 'f3-plant-dojo-1', type: 'plant', x: 14, y: 2, w: 1, h: 1 },
    { id: 'f3-whiteboard-1', type: 'whiteboard', x: 16, y: 2, w: 2, h: 1 },
    { id: 'f3-bookshelf-1', type: 'bookshelf', x: 20, y: 2, w: 2, h: 1 },
    { id: 'f3-coffee-dojo', type: 'coffee_machine', x: 25, y: 2, w: 1, h: 1 },
    { id: 'f3-plant-dojo-2', type: 'plant', x: 26, y: 2, w: 1, h: 1 },
    { id: 'f3-spark-pet', type: 'spark_pet', x: 19, y: 5, w: 1, h: 1 },
    { id: 'f3-sofa-dojo', type: 'sofa', x: 22, y: 4, w: 3, h: 1, dir: 'down' },
    { id: 'f3-rug-dojo', type: 'rug_entry', x: 22, y: 5, w: 3, h: 2 },
    { id: 'f3-cafe-dojo', type: 'cafe_table', x: 25, y: 4, w: 1, h: 1 },

    // R&D Studio (bottom-right)
    { id: 'f3-shelf-1', type: 'shelf', x: 15, y: 10, w: 1, h: 1 },
    { id: 'f3-filing-1', type: 'filing_cabinet', x: 26, y: 9, w: 1, h: 1 },
    { id: 'f3-desk-1', type: 'desk_slot', x: 17, y: 10, w: 2, h: 1, dir: 'down', meta: { deskLabel: 'R&D Lab 1' } },
    { id: 'f3-chair-desk-1', type: 'chair', x: 17, y: 11, w: 1, h: 1, dir: 'up', meta: { seatKind: 'desk', pairedDeskId: 'f3-desk-1' } },
    { id: 'f3-desk-2', type: 'desk_slot', x: 22, y: 10, w: 2, h: 1, dir: 'down', meta: { deskLabel: 'R&D Lab 2' } },
    { id: 'f3-chair-desk-2', type: 'chair', x: 22, y: 11, w: 1, h: 1, dir: 'up', meta: { seatKind: 'desk', pairedDeskId: 'f3-desk-2' } },
    { id: 'f3-desk-3', type: 'desk_slot', x: 17, y: 14, w: 2, h: 1, dir: 'down', meta: { deskLabel: 'R&D Lab 3' } },
    { id: 'f3-chair-desk-3', type: 'chair', x: 17, y: 15, w: 1, h: 1, dir: 'up', meta: { seatKind: 'desk', pairedDeskId: 'f3-desk-3' } },
    { id: 'f3-desk-4', type: 'desk_slot', x: 22, y: 14, w: 2, h: 1, dir: 'down', meta: { deskLabel: 'R&D Lab 4' } },
    { id: 'f3-chair-desk-4', type: 'chair', x: 22, y: 15, w: 1, h: 1, dir: 'up', meta: { seatKind: 'desk', pairedDeskId: 'f3-desk-4' } },
    { id: 'f3-lamp-3', type: 'floor_lamp', x: 26, y: 16, w: 1, h: 1 },
  ];

  const zones: ZoneLabel[] = [
    { id: 'f3-zone-arcade', label: 'ARCADE ALLEY', x: 4, y: 5, color: '#f472b6' },
    { id: 'f3-zone-dojo', label: 'DOJO LOUNGE', x: 21, y: 3, color: '#a78bfa' },
    { id: 'f3-zone-rnd', label: 'R&D STUDIO', x: 20, y: 13, color: '#38bdf8' },
    { id: 'f3-zone-stairs', label: 'STAIRWELL', x: 11, y: 14, color: '#22d3ee' },
  ];

  return {
    id: 'floor-3',
    name: 'Arcade & Dojo',
    shortLabel: '3F',
    level: 3,
    theme: 'arcade',
    width,
    height,
    tiles,
    furniture,
    zones,
    spawn: { x: 13, y: 14 },
  };
}

export function createDefaultOfficeLayout(): OfficeLayout {
  const width = 28;
  const height = 19;

  const tiles: TileType[][] = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x): TileType => {
      if (y === 0 || y === height - 1 || x === 0 || x === width - 1) return 'wall_top';
      if (y === 1) {
        if (x === 3 || x === 4 || x === 12 || x === 15 || x === 23 || x === 24) {
          return 'window';
        }
        return 'wall_front';
      }

      // Top rooms
      if (y >= 2 && y <= 6 && x >= 1 && x <= 8) return 'floor_lounge';
      if (y >= 2 && y <= 6 && x >= 9 && x <= 18) return 'floor_wood';
      if (y >= 2 && y <= 6 && x >= 19 && x <= 26) return 'floor_kitchen';

      // Horizontal dividers with wide 2-tile entryways into central atrium
      if (y === 7 && x >= 1 && x <= 7) return 'divider_blue';
      if (y === 7 && x >= 20 && x <= 26) return 'divider_amber';

      // Left & right work pods
      if (y >= 8 && y <= 14 && x >= 1 && x <= 8) return 'floor_carpet_blue';
      if (y >= 8 && y <= 14 && x >= 19 && x <= 26) return 'floor_carpet_amber';

      // Lower corners (Lounge corner & Game corner)
      if (y >= 15 && y <= 17 && x >= 1 && x <= 8) return 'floor_wood';
      if (y >= 15 && y <= 17 && x >= 19 && x <= 26) return 'floor_wood';

      return 'floor_check';
    })
  );

  const furniture: FurnitureItem[] = [
    // Lounge (top-left)
    { id: 'rug-lounge-1', type: 'rug_lounge', x: 3, y: 3, w: 4, h: 3 },
    { id: 'bookshelf-1', type: 'bookshelf', x: 1, y: 2, w: 2, h: 1 },
    { id: 'sofa-1', type: 'sofa', x: 3, y: 2, w: 3, h: 1, dir: 'down' },
    { id: 'jukebox-1', type: 'jukebox', x: 7, y: 2, w: 1, h: 1 },
    { id: 'cafe-lounge-1', type: 'cafe_table', x: 6, y: 4, w: 1, h: 1 },
    { id: 'lamp-lounge-1', type: 'floor_lamp', x: 1, y: 5, w: 1, h: 1 },
    { id: 'plant-lounge-1', type: 'plant', x: 8, y: 2, w: 1, h: 1 },
    { id: 'spark-pet-1', type: 'spark_pet', x: 2, y: 4, w: 1, h: 1 },

    // Core Vertical Transport (1F)
    {
      id: 'elevator-f1',
      type: 'elevator',
      x: 9,
      y: 2,
      w: 2,
      h: 1,
      dir: 'down',
      meta: { portalGroupId: 'main-elevator' },
    },
    {
      id: 'stairs-up-f1',
      type: 'stairs_up',
      x: 16,
      y: 15,
      w: 2,
      h: 2,
      dir: 'up',
      meta: { portalGroupId: 'stairs-1-2' },
    },

    // Meeting Room (top-center)
    { id: 'whiteboard-1', type: 'whiteboard', x: 16, y: 2, w: 2, h: 1 },
    { id: 'conf-table-1', type: 'conf_table', x: 12, y: 3, w: 4, h: 2 },
    { id: 'chair-meet-1', type: 'chair', x: 12, y: 2, w: 1, h: 1, dir: 'down', meta: { seatKind: 'meeting' } },
    { id: 'chair-meet-2', type: 'chair', x: 13, y: 2, w: 1, h: 1, dir: 'down', meta: { seatKind: 'meeting' } },
    { id: 'chair-meet-3', type: 'chair', x: 14, y: 2, w: 1, h: 1, dir: 'down', meta: { seatKind: 'meeting' } },
    { id: 'chair-meet-4', type: 'chair', x: 12, y: 5, w: 1, h: 1, dir: 'up', meta: { seatKind: 'meeting' } },
    { id: 'chair-meet-5', type: 'chair', x: 13, y: 5, w: 1, h: 1, dir: 'up', meta: { seatKind: 'meeting' } },
    { id: 'chair-meet-6', type: 'chair', x: 14, y: 5, w: 1, h: 1, dir: 'up', meta: { seatKind: 'meeting' } },
    { id: 'plant-meet-1', type: 'plant', x: 18, y: 2, w: 1, h: 1 },

    // Kitchen (top-right)
    { id: 'kitchen-counter-1', type: 'kitchen_counter', x: 20, y: 2, w: 2, h: 1 },
    { id: 'coffee-1', type: 'coffee_machine', x: 22, y: 2, w: 1, h: 1 },
    { id: 'vending-1', type: 'vending_machine', x: 24, y: 2, w: 1, h: 1 },
    { id: 'water-1', type: 'water_cooler', x: 25, y: 2, w: 1, h: 1 },
    { id: 'cafe-kitchen-1', type: 'cafe_table', x: 23, y: 5, w: 1, h: 1 },
    { id: 'chair-kitchen-1', type: 'chair', x: 22, y: 5, w: 1, h: 1, dir: 'right', meta: { seatKind: 'lounge' } },
    { id: 'chair-kitchen-2', type: 'chair', x: 24, y: 5, w: 1, h: 1, dir: 'left', meta: { seatKind: 'lounge' } },

    // Left Work Pod (Desks A1-A4)
    { id: 'cabinet-a1', type: 'filing_cabinet', x: 1, y: 8, w: 1, h: 1 },
    { id: 'desk-1', type: 'desk_slot', x: 2, y: 9, w: 2, h: 1, dir: 'down', meta: { deskLabel: 'Desk A1' } },
    { id: 'chair-desk-1', type: 'chair', x: 2, y: 10, w: 1, h: 1, dir: 'up', meta: { seatKind: 'desk', pairedDeskId: 'desk-1' } },

    { id: 'desk-2', type: 'desk_slot', x: 6, y: 9, w: 2, h: 1, dir: 'down', meta: { deskLabel: 'Desk A2' } },
    { id: 'chair-desk-2', type: 'chair', x: 6, y: 10, w: 1, h: 1, dir: 'up', meta: { seatKind: 'desk', pairedDeskId: 'desk-2' } },

    { id: 'desk-3', type: 'desk_slot', x: 2, y: 12, w: 2, h: 1, dir: 'down', meta: { deskLabel: 'Desk A3' } },
    { id: 'chair-desk-3', type: 'chair', x: 2, y: 13, w: 1, h: 1, dir: 'up', meta: { seatKind: 'desk', pairedDeskId: 'desk-3' } },

    { id: 'desk-4', type: 'desk_slot', x: 6, y: 12, w: 2, h: 1, dir: 'down', meta: { deskLabel: 'Desk A4' } },
    { id: 'chair-desk-4', type: 'chair', x: 6, y: 13, w: 1, h: 1, dir: 'up', meta: { seatKind: 'desk', pairedDeskId: 'desk-4' } },

    // Right Work Pod (Desks B1-B4)
    { id: 'cabinet-b1', type: 'filing_cabinet', x: 26, y: 8, w: 1, h: 1 },
    { id: 'desk-5', type: 'desk_slot', x: 20, y: 9, w: 2, h: 1, dir: 'down', meta: { deskLabel: 'Desk B1' } },
    { id: 'chair-desk-5', type: 'chair', x: 20, y: 10, w: 1, h: 1, dir: 'up', meta: { seatKind: 'desk', pairedDeskId: 'desk-5' } },

    { id: 'desk-6', type: 'desk_slot', x: 24, y: 9, w: 2, h: 1, dir: 'down', meta: { deskLabel: 'Desk B2' } },
    { id: 'chair-desk-6', type: 'chair', x: 24, y: 10, w: 1, h: 1, dir: 'up', meta: { seatKind: 'desk', pairedDeskId: 'desk-6' } },

    { id: 'desk-7', type: 'desk_slot', x: 20, y: 12, w: 2, h: 1, dir: 'down', meta: { deskLabel: 'Desk B3' } },
    { id: 'chair-desk-7', type: 'chair', x: 20, y: 13, w: 1, h: 1, dir: 'up', meta: { seatKind: 'desk', pairedDeskId: 'desk-7' } },

    { id: 'desk-8', type: 'desk_slot', x: 24, y: 12, w: 2, h: 1, dir: 'down', meta: { deskLabel: 'Desk B4' } },
    { id: 'chair-desk-8', type: 'chair', x: 24, y: 13, w: 1, h: 1, dir: 'up', meta: { seatKind: 'desk', pairedDeskId: 'desk-8' } },

    // Central Atrium & Reception
    { id: 'plant-mid-1', type: 'plant', x: 10, y: 9, w: 1, h: 1 },
    { id: 'plant-mid-2', type: 'plant', x: 17, y: 9, w: 1, h: 1 },
    { id: 'lamp-atrium-1', type: 'floor_lamp', x: 10, y: 12, w: 1, h: 1 },
    { id: 'reception-1', type: 'reception_desk', x: 12, y: 12, w: 3, h: 1 },
    { id: 'plant-rec-1', type: 'plant', x: 16, y: 12, w: 1, h: 1 },
    { id: 'rug-entry-1', type: 'rug_entry', x: 12, y: 15, w: 3, h: 2 },

    // Lower Lounge Corner (bottom-left)
    { id: 'bookshelf-2', type: 'bookshelf', x: 1, y: 16, w: 2, h: 1 },
    { id: 'sofa-2', type: 'sofa', x: 4, y: 16, w: 3, h: 1, dir: 'up' },

    // Game Corner (bottom-right)
    { id: 'pingpong-1', type: 'ping_pong', x: 20, y: 15, w: 3, h: 2 },
    { id: 'dartboard-1', type: 'dartboard', x: 25, y: 15, w: 1, h: 1 },
    { id: 'plant-game-1', type: 'plant', x: 26, y: 16, w: 1, h: 1 },
  ];

  const zones: ZoneLabel[] = [
    { id: 'zone-lounge', label: 'LOUNGE', x: 4, y: 2, color: '#38bdf8' },
    { id: 'zone-meeting', label: 'MEETING ROOM', x: 13, y: 2, color: '#a78bfa' },
    { id: 'zone-kitchen', label: 'KITCHEN', x: 22, y: 2, color: '#fb923c' },
    { id: 'zone-work-a', label: 'WORK FLOOR A', x: 4, y: 8, color: '#60a5fa' },
    { id: 'zone-work-b', label: 'WORK FLOOR B', x: 22, y: 8, color: '#fbbf24' },
    { id: 'zone-reception', label: 'RECEPTION', x: 13, y: 11, color: '#f472b6' },
    { id: 'zone-game', label: 'GAME CORNER', x: 22, y: 14, color: '#34d399' },
  ];

  const floor1: OfficeFloor = {
    id: 'floor-1',
    name: 'Main HQ',
    shortLabel: '1F',
    level: 1,
    theme: 'office',
    width,
    height,
    tiles,
    furniture,
    zones,
    spawn: { x: 13, y: 15 },
  };

  const floor2 = createDefaultFloor2SkyTerrace();
  const floor3 = createDefaultFloor3ArcadeDojo();

  return {
    schemaVersion: 2,
    defaultFloorId: 'floor-1',
    floors: [floor1, floor2, floor3],
    width: floor1.width,
    height: floor1.height,
    tiles: floor1.tiles,
    furniture: floor1.furniture,
    zones: floor1.zones,
    spawn: floor1.spawn,
  };
}

export function cloneLayout(layout: OfficeLayout): OfficeLayout {
  return JSON.parse(JSON.stringify(layout)) as OfficeLayout;
}
