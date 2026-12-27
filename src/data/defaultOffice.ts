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
  treadmill: { w: 1, h: 2, walkable: false, label: 'Treadmill', interactive: true },
  bench_press: { w: 2, h: 1, walkable: false, label: 'Bench Press', interactive: true },
  dumbbell_rack: { w: 2, h: 1, walkable: false, label: 'Dumbbell Rack', interactive: true },
  yoga_mat: { w: 1, h: 2, walkable: true, label: 'Yoga Mat', interactive: true },
  punching_bag: { w: 1, h: 1, walkable: false, label: 'Punching Bag', interactive: true },
  pullup_rig: { w: 2, h: 1, walkable: false, label: 'Pull-up Rig', interactive: true },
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

function makePairedDesk(
  deskId: string,
  chairId: string,
  x: number,
  y: number,
  deskLabel: string,
  dir: 'down' | 'up' = 'down'
): FurnitureItem[] {
  const chairY = dir === 'down' ? y + 1 : y - 1;
  const chairDir: Direction = dir === 'down' ? 'up' : 'down';
  return [
    { id: deskId, type: 'desk_slot', x, y, w: 2, h: 1, dir, meta: { deskLabel } },
    {
      id: chairId,
      type: 'chair',
      x,
      y: chairY,
      w: 1,
      h: 1,
      dir: chairDir,
      meta: { seatKind: 'desk', pairedDeskId: deskId },
    },
  ];
}

export function createDefaultFloor2WorkFloor(): OfficeFloor {
  const width = 28;
  const height = 19;

  const tiles: TileType[][] = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x): TileType => {
      if (y === 0 || y === height - 1 || x === 0 || x === width - 1) return 'wall_top';
      if (y === 1) {
        if (x === 3 || x === 4 || x === 8 || x === 9 || x === 18 || x === 19 || x === 23 || x === 24) {
          return 'window';
        }
        return 'wall_front';
      }

      // Central north-south boulevard & east-west crossing
      if (x >= 11 && x <= 16) return 'floor_wood';
      if (y === 8 || y === 9) return 'floor_wood';

      // Bottom-left mini-lounge & bottom-right hydration corner
      if (y >= 15 && y <= 17 && x >= 1 && x <= 10) return 'floor_lounge';
      if (y >= 15 && y <= 17 && x >= 17 && x <= 26) return 'floor_kitchen';

      // Team desk pods
      if (x >= 1 && x <= 10 && y >= 2 && y <= 14) return 'floor_carpet_blue';
      if (x >= 17 && x <= 26 && y >= 2 && y <= 14) return 'floor_carpet_amber';

      return 'floor_check';
    })
  );

  const furniture: FurnitureItem[] = [
    // Core Portals
    {
      id: 'elevator-f2',
      type: 'elevator',
      x: 13,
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
      x: 13,
      y: 15,
      w: 2,
      h: 2,
      dir: 'down',
      meta: { portalGroupId: 'stairs-1-2' },
    },

    // West Wing Team Pods (8 paired desks)
    ...makePairedDesk('f2-desk-1', 'f2-chair-desk-1', 3, 3, 'Pod A1'),
    ...makePairedDesk('f2-desk-2', 'f2-chair-desk-2', 7, 3, 'Pod A2'),
    ...makePairedDesk('f2-desk-3', 'f2-chair-desk-3', 3, 6, 'Pod A3'),
    ...makePairedDesk('f2-desk-4', 'f2-chair-desk-4', 7, 6, 'Pod A4'),
    ...makePairedDesk('f2-desk-5', 'f2-chair-desk-5', 3, 10, 'Pod B1'),
    ...makePairedDesk('f2-desk-6', 'f2-chair-desk-6', 7, 10, 'Pod B2'),
    ...makePairedDesk('f2-desk-7', 'f2-chair-desk-7', 3, 13, 'Pod B3'),
    ...makePairedDesk('f2-desk-8', 'f2-chair-desk-8', 7, 13, 'Pod B4'),

    // East Wing Team Pods (8 paired desks)
    ...makePairedDesk('f2-desk-9', 'f2-chair-desk-9', 18, 3, 'Pod C1'),
    ...makePairedDesk('f2-desk-10', 'f2-chair-desk-10', 22, 3, 'Pod C2'),
    ...makePairedDesk('f2-desk-11', 'f2-chair-desk-11', 18, 6, 'Pod C3'),
    ...makePairedDesk('f2-desk-12', 'f2-chair-desk-12', 22, 6, 'Pod C4'),
    ...makePairedDesk('f2-desk-13', 'f2-chair-desk-13', 18, 10, 'Pod D1'),
    ...makePairedDesk('f2-desk-14', 'f2-chair-desk-14', 22, 10, 'Pod D2'),
    ...makePairedDesk('f2-desk-15', 'f2-chair-desk-15', 18, 13, 'Pod D3'),
    ...makePairedDesk('f2-desk-16', 'f2-chair-desk-16', 22, 13, 'Pod D4'),

    // Side Storage & Foliage
    { id: 'f2-filing-1', type: 'filing_cabinet', x: 1, y: 3, w: 1, h: 1 },
    { id: 'f2-filing-2', type: 'filing_cabinet', x: 1, y: 6, w: 1, h: 1 },
    { id: 'f2-filing-3', type: 'filing_cabinet', x: 1, y: 10, w: 1, h: 1 },
    { id: 'f2-filing-4', type: 'filing_cabinet', x: 1, y: 13, w: 1, h: 1 },
    { id: 'f2-filing-5', type: 'filing_cabinet', x: 26, y: 3, w: 1, h: 1 },
    { id: 'f2-filing-6', type: 'filing_cabinet', x: 26, y: 6, w: 1, h: 1 },
    { id: 'f2-filing-7', type: 'filing_cabinet', x: 26, y: 10, w: 1, h: 1 },
    { id: 'f2-filing-8', type: 'filing_cabinet', x: 26, y: 13, w: 1, h: 1 },
    { id: 'f2-plant-1', type: 'plant', x: 1, y: 2, w: 1, h: 1 },
    { id: 'f2-plant-2', type: 'plant', x: 11, y: 2, w: 1, h: 1 },
    { id: 'f2-plant-3', type: 'plant', x: 16, y: 2, w: 1, h: 1 },
    { id: 'f2-plant-4', type: 'plant', x: 26, y: 2, w: 1, h: 1 },
    { id: 'f2-lamp-1', type: 'floor_lamp', x: 1, y: 8, w: 1, h: 1 },
    { id: 'f2-lamp-2', type: 'floor_lamp', x: 26, y: 8, w: 1, h: 1 },

    // Bottom-Left Mini Lounge
    { id: 'f2-plant-5', type: 'plant', x: 1, y: 17, w: 1, h: 1 },
    { id: 'f2-sofa-1', type: 'sofa', x: 2, y: 17, w: 3, h: 1, dir: 'up' },
    { id: 'f2-bookshelf-1', type: 'bookshelf', x: 6, y: 17, w: 2, h: 1 },

    // Bottom-Right Compact Hydration Corner
    { id: 'f2-cafe-1', type: 'cafe_table', x: 19, y: 16, w: 1, h: 1 },
    { id: 'f2-chair-cafe-1', type: 'chair', x: 18, y: 16, w: 1, h: 1, dir: 'right', meta: { seatKind: 'lounge' } },
    { id: 'f2-chair-cafe-2', type: 'chair', x: 20, y: 16, w: 1, h: 1, dir: 'left', meta: { seatKind: 'lounge' } },
    { id: 'f2-counter-1', type: 'kitchen_counter', x: 22, y: 17, w: 2, h: 1 },
    { id: 'f2-coffee-1', type: 'coffee_machine', x: 24, y: 17, w: 1, h: 1 },
    { id: 'f2-water-1', type: 'water_cooler', x: 25, y: 17, w: 1, h: 1 },
    { id: 'f2-vending-1', type: 'vending_machine', x: 26, y: 17, w: 1, h: 1 },
  ];

  const zones: ZoneLabel[] = [
    { id: 'f2-zone-west-pods', label: 'WEST PODS', x: 5, y: 8, color: '#60a5fa' },
    { id: 'f2-zone-east-pods', label: 'EAST PODS', x: 21, y: 8, color: '#fbbf24' },
    { id: 'f2-zone-hydration', label: 'HYDRATION', x: 23, y: 15, color: '#fb923c' },
    { id: 'f2-zone-lobby', label: '2F LOBBY', x: 14, y: 8, color: '#a78bfa' },
  ];

  return {
    id: 'floor-2',
    name: 'Open Work Floor',
    shortLabel: '2F',
    level: 2,
    theme: 'office',
    width,
    height,
    tiles,
    furniture,
    zones,
    spawn: { x: 14, y: 12 },
  };
}

export function createDefaultFloor3StudioMeetings(): OfficeFloor {
  const width = 28;
  const height = 19;

  const tiles: TileType[][] = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x): TileType => {
      if (y === 0 || y === height - 1 || x === 0 || x === width - 1) return 'wall_top';
      if (y === 1) {
        if (x === 3 || x === 4 || x === 8 || x === 9 || x === 20 || x === 21 || x === 24 || x === 25) {
          return 'window';
        }
        return 'wall_front';
      }

      // Glass-walled Boardroom (top-right, x=19..26, y=2..7) with wide 2-tile door (y=4..5)
      if (x === 18 && y >= 2 && y <= 7) {
        if (y === 4 || y === 5) return 'floor_wood';
        return 'glass_wall_v';
      }
      if (y === 8 && x >= 18 && x <= 26) return 'glass_wall';

      // Glass-walled Huddle Room (mid-right, x=19..26, y=9..14) with wide 2-tile door (y=11..12)
      if (x === 18 && y >= 9 && y <= 14) {
        if (y === 11 || y === 12) return 'floor_wood';
        return 'glass_wall_v';
      }
      if (y === 15 && x >= 18 && x <= 26) return 'glass_wall';

      // Room floorings
      if (x >= 19 && x <= 26 && y >= 2 && y <= 7) return 'floor_carpet_blue';
      if (x >= 19 && x <= 26 && y >= 9 && y <= 14) return 'floor_carpet_amber';

      // Bottom-right break & coffee strip
      if (x >= 18 && x <= 26 && y >= 16 && y <= 17) return 'floor_kitchen';

      // Left Studio desk wing & bottom-left lounge
      if (x >= 1 && x <= 11 && y >= 2 && y <= 14) return 'floor_carpet_blue';
      if (x >= 1 && x <= 9 && y >= 15 && y <= 17) return 'floor_lounge';

      // Central wood atrium
      return 'floor_wood';
    })
  );

  const furniture: FurnitureItem[] = [
    // Core Portals
    {
      id: 'elevator-f3',
      type: 'elevator',
      x: 13,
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
    {
      id: 'stairs-up-f3',
      type: 'stairs_up',
      x: 16,
      y: 15,
      w: 2,
      h: 2,
      dir: 'up',
      meta: { portalGroupId: 'stairs-3-4' },
    },

    // Central Lobby
    { id: 'f3-lamp-1', type: 'floor_lamp', x: 12, y: 2, w: 1, h: 1 },
    { id: 'f3-plant-1', type: 'plant', x: 16, y: 2, w: 1, h: 1 },
    { id: 'f3-rug-entry', type: 'rug_entry', x: 13, y: 12, w: 3, h: 2 },

    // Left Studio Wing (12 paired desks: 3 cols x 4 rows)
    ...makePairedDesk('f3-desk-1', 'f3-chair-desk-1', 2, 3, 'Studio 1'),
    ...makePairedDesk('f3-desk-2', 'f3-chair-desk-2', 5, 3, 'Studio 2'),
    ...makePairedDesk('f3-desk-3', 'f3-chair-desk-3', 8, 3, 'Studio 3'),
    ...makePairedDesk('f3-desk-4', 'f3-chair-desk-4', 2, 6, 'Studio 4'),
    ...makePairedDesk('f3-desk-5', 'f3-chair-desk-5', 5, 6, 'Studio 5'),
    ...makePairedDesk('f3-desk-6', 'f3-chair-desk-6', 8, 6, 'Studio 6'),
    ...makePairedDesk('f3-desk-7', 'f3-chair-desk-7', 2, 9, 'Studio 7'),
    ...makePairedDesk('f3-desk-8', 'f3-chair-desk-8', 5, 9, 'Studio 8'),
    ...makePairedDesk('f3-desk-9', 'f3-chair-desk-9', 8, 9, 'Studio 9'),
    ...makePairedDesk('f3-desk-10', 'f3-chair-desk-10', 2, 12, 'Studio 10'),
    ...makePairedDesk('f3-desk-11', 'f3-chair-desk-11', 5, 12, 'Studio 11'),
    ...makePairedDesk('f3-desk-12', 'f3-chair-desk-12', 8, 12, 'Studio 12'),

    { id: 'f3-filing-1', type: 'filing_cabinet', x: 1, y: 2, w: 1, h: 1 },
    { id: 'f3-plant-2', type: 'plant', x: 11, y: 2, w: 1, h: 1 },

    // Bottom-Left Studio Lounge
    { id: 'f3-lamp-2', type: 'floor_lamp', x: 1, y: 17, w: 1, h: 1 },
    { id: 'f3-sofa-1', type: 'sofa', x: 2, y: 17, w: 3, h: 1, dir: 'up' },
    { id: 'f3-bookshelf-1', type: 'bookshelf', x: 6, y: 17, w: 2, h: 1 },
    { id: 'f3-plant-3', type: 'plant', x: 8, y: 17, w: 1, h: 1 },

    // Glass Meeting Room 1: Boardroom (top-right)
    { id: 'f3-whiteboard-1', type: 'whiteboard', x: 22, y: 2, w: 2, h: 1 },
    { id: 'f3-plant-meet-1', type: 'plant', x: 26, y: 2, w: 1, h: 1 },
    { id: 'f3-conf-1', type: 'conf_table', x: 21, y: 4, w: 4, h: 2 },
    { id: 'f3-chair-meet-1', type: 'chair', x: 21, y: 3, w: 1, h: 1, dir: 'down', meta: { seatKind: 'meeting' } },
    { id: 'f3-chair-meet-2', type: 'chair', x: 22, y: 3, w: 1, h: 1, dir: 'down', meta: { seatKind: 'meeting' } },
    { id: 'f3-chair-meet-3', type: 'chair', x: 23, y: 3, w: 1, h: 1, dir: 'down', meta: { seatKind: 'meeting' } },
    { id: 'f3-chair-meet-4', type: 'chair', x: 21, y: 6, w: 1, h: 1, dir: 'up', meta: { seatKind: 'meeting' } },
    { id: 'f3-chair-meet-5', type: 'chair', x: 22, y: 6, w: 1, h: 1, dir: 'up', meta: { seatKind: 'meeting' } },
    { id: 'f3-chair-meet-6', type: 'chair', x: 23, y: 6, w: 1, h: 1, dir: 'up', meta: { seatKind: 'meeting' } },
    { id: 'f3-lamp-meet-1', type: 'floor_lamp', x: 26, y: 7, w: 1, h: 1 },

    // Glass Meeting Room 2: Huddle Room (mid-right)
    { id: 'f3-whiteboard-2', type: 'whiteboard', x: 22, y: 9, w: 2, h: 1 },
    { id: 'f3-plant-meet-2', type: 'plant', x: 26, y: 9, w: 1, h: 1 },
    { id: 'f3-conf-2', type: 'conf_table', x: 21, y: 11, w: 4, h: 2 },
    { id: 'f3-chair-huddle-1', type: 'chair', x: 21, y: 10, w: 1, h: 1, dir: 'down', meta: { seatKind: 'meeting' } },
    { id: 'f3-chair-huddle-2', type: 'chair', x: 22, y: 10, w: 1, h: 1, dir: 'down', meta: { seatKind: 'meeting' } },
    { id: 'f3-chair-huddle-3', type: 'chair', x: 23, y: 10, w: 1, h: 1, dir: 'down', meta: { seatKind: 'meeting' } },
    { id: 'f3-chair-huddle-4', type: 'chair', x: 21, y: 13, w: 1, h: 1, dir: 'up', meta: { seatKind: 'meeting' } },
    { id: 'f3-chair-huddle-5', type: 'chair', x: 22, y: 13, w: 1, h: 1, dir: 'up', meta: { seatKind: 'meeting' } },
    { id: 'f3-chair-huddle-6', type: 'chair', x: 23, y: 13, w: 1, h: 1, dir: 'up', meta: { seatKind: 'meeting' } },
    { id: 'f3-lamp-meet-2', type: 'floor_lamp', x: 26, y: 14, w: 1, h: 1 },

    // Bottom-Right Break & Coffee Strip
    { id: 'f3-sofa-break', type: 'sofa', x: 19, y: 17, w: 3, h: 1, dir: 'up' },
    { id: 'f3-water-1', type: 'water_cooler', x: 23, y: 17, w: 1, h: 1 },
    { id: 'f3-coffee-1', type: 'coffee_machine', x: 24, y: 17, w: 1, h: 1 },
    { id: 'f3-plant-4', type: 'plant', x: 26, y: 17, w: 1, h: 1 },
  ];

  const zones: ZoneLabel[] = [
    { id: 'f3-zone-studio', label: 'STUDIO DESKS', x: 5, y: 2, color: '#60a5fa' },
    { id: 'f3-zone-boardroom', label: 'BOARDROOM', x: 22, y: 7, color: '#38bdf8' },
    { id: 'f3-zone-huddle', label: 'HUDDLE ROOM', x: 22, y: 14, color: '#fbbf24' },
    { id: 'f3-zone-lobby', label: '3F ATRIUM', x: 14, y: 6, color: '#a78bfa' },
  ];

  return {
    id: 'floor-3',
    name: 'Studio & Meetings',
    shortLabel: '3F',
    level: 3,
    theme: 'office',
    width,
    height,
    tiles,
    furniture,
    zones,
    spawn: { x: 14, y: 13 },
  };
}

export function createDefaultFloor4RooftopGym(): OfficeFloor {
  const width = 28;
  const height = 19;

  const tiles: TileType[][] = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x): TileType => {
      // Open-air dynamic sky border surrounding the rooftop
      if (y === 0 || y === height - 1 || x === 0 || x === width - 1) return 'floor_void';

      // North edge: elevator bulkhead core + glass balcony railings
      if (y === 1) {
        if (x >= 12 && x <= 15) return 'wall_front';
        return 'railing';
      }

      // South edge railing
      if (y === height - 2) return 'railing';

      // West & East edge railings
      if (x === 1 || x === width - 2) return 'railing_v';

      // Concrete elevator plaza & stairwell landing
      if (x >= 12 && x <= 18 && y >= 2 && y <= 5) return 'floor_rooftop_concrete';
      if (x >= 12 && x <= 18 && y >= 14 && y <= 16) return 'floor_rooftop_concrete';

      // West Gym Zone (rubber mat flooring)
      if (x >= 2 && x <= 11 && y >= 2 && y <= 16) return 'floor_gym';

      // Center Turf Yoga Lawn
      if (x >= 12 && x <= 18 && y >= 6 && y <= 13) return 'floor_rooftop_turf';

      // East Fun Chill Deck (warm cedar deck)
      return 'floor_rooftop_deck';
    })
  );

  const furniture: FurnitureItem[] = [
    // Core Portals
    {
      id: 'elevator-f4',
      type: 'elevator',
      x: 13,
      y: 2,
      w: 2,
      h: 1,
      dir: 'down',
      meta: { portalGroupId: 'main-elevator' },
    },
    {
      id: 'stairs-down-f4',
      type: 'stairs_down',
      x: 16,
      y: 15,
      w: 2,
      h: 2,
      dir: 'down',
      meta: { portalGroupId: 'stairs-3-4' },
    },

    // Hydration Bar (Concrete Elevator Plaza)
    { id: 'f4-water-1', type: 'water_cooler', x: 16, y: 2, w: 1, h: 1 },
    { id: 'f4-vending-1', type: 'vending_machine', x: 17, y: 2, w: 1, h: 1 },

    // West Rooftop Gym Zone (rubber mats, wide workout lanes)
    { id: 'f4-treadmill-1', type: 'treadmill', x: 2, y: 2, w: 1, h: 2, dir: 'down' },
    { id: 'f4-treadmill-2', type: 'treadmill', x: 4, y: 2, w: 1, h: 2, dir: 'down' },
    { id: 'f4-treadmill-3', type: 'treadmill', x: 6, y: 2, w: 1, h: 2, dir: 'down' },
    { id: 'f4-pullup-1', type: 'pullup_rig', x: 9, y: 2, w: 2, h: 1, dir: 'down' },
    { id: 'f4-bench-1', type: 'bench_press', x: 2, y: 7, w: 2, h: 1, dir: 'down' },
    { id: 'f4-bench-2', type: 'bench_press', x: 6, y: 7, w: 2, h: 1, dir: 'down' },
    { id: 'f4-dumbbell-1', type: 'dumbbell_rack', x: 4, y: 10, w: 2, h: 1, dir: 'down' },
    { id: 'f4-bag-1', type: 'punching_bag', x: 3, y: 13, w: 1, h: 1 },
    { id: 'f4-bag-2', type: 'punching_bag', x: 7, y: 13, w: 1, h: 1 },
    { id: 'f4-planter-gym-1', type: 'planter_box', x: 2, y: 16, w: 2, h: 1 },
    { id: 'f4-plant-gym-1', type: 'plant', x: 10, y: 16, w: 1, h: 1 },

    // Center Turf Yoga Lawn (walkable yoga mats, flower hedges, mascot)
    { id: 'f4-planter-1', type: 'planter_box', x: 12, y: 6, w: 2, h: 1 },
    { id: 'f4-planter-2', type: 'planter_box', x: 15, y: 6, w: 2, h: 1 },
    { id: 'f4-yoga-1', type: 'yoga_mat', x: 12, y: 8, w: 1, h: 2, dir: 'down' },
    { id: 'f4-yoga-2', type: 'yoga_mat', x: 14, y: 8, w: 1, h: 2, dir: 'down', meta: { variant: 'lavender' } },
    { id: 'f4-yoga-3', type: 'yoga_mat', x: 16, y: 8, w: 1, h: 2, dir: 'down' },
    { id: 'f4-spark-pet', type: 'spark_pet', x: 15, y: 10, w: 1, h: 1 },
    { id: 'f4-planter-3', type: 'planter_box', x: 12, y: 12, w: 2, h: 1 },
    { id: 'f4-planter-4', type: 'planter_box', x: 15, y: 12, w: 2, h: 1 },

    // East Fun Chill Deck (arcade, music, ping-pong, patio umbrellas, sofa)
    { id: 'f4-jukebox-1', type: 'jukebox', x: 20, y: 2, w: 1, h: 1 },
    { id: 'f4-arcade-1', type: 'arcade_cabinet', x: 22, y: 2, w: 1, h: 1, dir: 'down', meta: { variant: 'cyber' } },
    { id: 'f4-arcade-2', type: 'arcade_cabinet', x: 23, y: 2, w: 1, h: 1, dir: 'down', meta: { variant: 'retro' } },
    { id: 'f4-dartboard-1', type: 'dartboard', x: 25, y: 2, w: 1, h: 1 },
    { id: 'f4-pingpong-1', type: 'ping_pong', x: 20, y: 6, w: 3, h: 2 },
    { id: 'f4-lamp-1', type: 'floor_lamp', x: 25, y: 6, w: 1, h: 1 },
    { id: 'f4-umbrella-1', type: 'patio_umbrella', x: 20, y: 10, w: 2, h: 2 },
    { id: 'f4-chair-patio-1', type: 'chair', x: 19, y: 10, w: 1, h: 1, dir: 'right', meta: { seatKind: 'lounge' } },
    { id: 'f4-chair-patio-2', type: 'chair', x: 22, y: 11, w: 1, h: 1, dir: 'left', meta: { seatKind: 'lounge' } },
    { id: 'f4-lamp-2', type: 'floor_lamp', x: 25, y: 10, w: 1, h: 1 },
    { id: 'f4-umbrella-2', type: 'patio_umbrella', x: 23, y: 13, w: 2, h: 2 },
    { id: 'f4-chair-patio-3', type: 'chair', x: 22, y: 13, w: 1, h: 1, dir: 'right', meta: { seatKind: 'lounge' } },
    { id: 'f4-chair-patio-4', type: 'chair', x: 25, y: 14, w: 1, h: 1, dir: 'left', meta: { seatKind: 'lounge' } },
    { id: 'f4-sofa-1', type: 'sofa', x: 19, y: 16, w: 3, h: 1, dir: 'up' },
    { id: 'f4-planter-5', type: 'planter_box', x: 23, y: 16, w: 2, h: 1 },
    { id: 'f4-plant-1', type: 'plant', x: 25, y: 16, w: 1, h: 1 },
  ];

  const zones: ZoneLabel[] = [
    { id: 'f4-zone-gym', label: 'ROOFTOP GYM', x: 6, y: 5, color: '#f97316' },
    { id: 'f4-zone-yoga', label: 'YOGA LAWN', x: 14, y: 7, color: '#4ade80' },
    { id: 'f4-zone-chill', label: 'CHILL DECK', x: 22, y: 4, color: '#38bdf8' },
    { id: 'f4-zone-stairs', label: 'STAIRWELL', x: 14, y: 14, color: '#c084fc' },
  ];

  return {
    id: 'floor-4',
    name: 'Rooftop Gym & Chill',
    shortLabel: '4F',
    level: 4,
    theme: 'rooftop',
    width,
    height,
    tiles,
    furniture,
    zones,
    spawn: { x: 14, y: 14 },
  };
}

// Backwards-compatible aliases for legacy imports
export const createDefaultFloor2SkyTerrace = createDefaultFloor2WorkFloor;
export const createDefaultFloor3ArcadeDojo = createDefaultFloor3StudioMeetings;

export function createDefaultOfficeLayout(): OfficeLayout {
  const width = 28;
  const height = 19;

  const tiles: TileType[][] = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x): TileType => {
      if (y === 0 || y === height - 1 || x === 0 || x === width - 1) return 'wall_top';
      if (y === 1) {
        if (x === 3 || x === 4 || x === 8 || x === 9 || x === 18 || x === 19 || x === 23 || x === 24) {
          return 'window';
        }
        return 'wall_front';
      }

      // Left / Top-Left: Pantry & Cafe (x=1..12, y=2..8)
      if (y >= 2 && y <= 8 && x >= 1 && x <= 6) return 'floor_kitchen';
      if (y >= 2 && y <= 8 && x >= 7 && x <= 12) return 'floor_lounge';

      // Two glass-walled Meeting Rooms (x=1..12, y=10..17) with wide 2-tile doors
      if (y === 10 && x >= 1 && x <= 12) {
        if (x === 2 || x === 3 || x === 7 || x === 8) return 'floor_wood';
        return 'glass_wall';
      }
      if ((x === 6 || x === 12) && y >= 11 && y <= 17) return 'glass_wall_v';
      if (y >= 11 && y <= 17 && x >= 1 && x <= 5) return 'floor_carpet_blue';
      if (y >= 11 && y <= 17 && x >= 7 && x <= 11) return 'floor_carpet_amber';

      // Right-Hand Work Hub (x=16..26, y=2..17)
      if (x >= 16 && x <= 26 && y >= 2 && y <= 8) return 'floor_carpet_blue';
      if (x >= 16 && x <= 26 && y === 9) return 'floor_wood';
      if (x >= 16 && x <= 26 && y >= 10 && y <= 17) return 'floor_carpet_amber';

      // Core boulevard & cross-walkway
      if (x >= 13 && x <= 15) return 'floor_wood';
      if (y === 9 && x >= 1 && x <= 12) return 'floor_wood';

      return 'floor_check';
    })
  );

  const furniture: FurnitureItem[] = [
    // Pantry & Cafe (top-left, x=1..12, y=2..8)
    { id: 'kitchen-counter-1', type: 'kitchen_counter', x: 1, y: 2, w: 2, h: 1 },
    { id: 'coffee-1', type: 'coffee_machine', x: 3, y: 2, w: 1, h: 1 },
    { id: 'water-1', type: 'water_cooler', x: 4, y: 2, w: 1, h: 1 },
    { id: 'vending-1', type: 'vending_machine', x: 5, y: 2, w: 1, h: 1 },
    { id: 'plant-pantry-1', type: 'plant', x: 6, y: 2, w: 1, h: 1 },
    { id: 'cafe-kitchen-1', type: 'cafe_table', x: 3, y: 5, w: 1, h: 1 },
    { id: 'chair-kitchen-1', type: 'chair', x: 2, y: 5, w: 1, h: 1, dir: 'right', meta: { seatKind: 'lounge' } },
    { id: 'chair-kitchen-2', type: 'chair', x: 4, y: 5, w: 1, h: 1, dir: 'left', meta: { seatKind: 'lounge' } },
    { id: 'cafe-kitchen-2', type: 'cafe_table', x: 3, y: 7, w: 1, h: 1 },
    { id: 'chair-kitchen-3', type: 'chair', x: 2, y: 7, w: 1, h: 1, dir: 'right', meta: { seatKind: 'lounge' } },
    { id: 'chair-kitchen-4', type: 'chair', x: 4, y: 7, w: 1, h: 1, dir: 'left', meta: { seatKind: 'lounge' } },
    { id: 'plant-pantry-2', type: 'plant', x: 1, y: 7, w: 1, h: 1 },

    // Cozy Lounge inside Pantry Wing
    { id: 'jukebox-1', type: 'jukebox', x: 7, y: 2, w: 1, h: 1 },
    { id: 'sofa-1', type: 'sofa', x: 8, y: 2, w: 3, h: 1, dir: 'down' },
    { id: 'lamp-lounge-1', type: 'floor_lamp', x: 11, y: 2, w: 1, h: 1 },
    { id: 'rug-lounge-1', type: 'rug_lounge', x: 8, y: 4, w: 4, h: 3 },
    { id: 'cafe-lounge-1', type: 'cafe_table', x: 9, y: 5, w: 1, h: 1 },
    { id: 'spark-pet-1', type: 'spark_pet', x: 10, y: 6, w: 1, h: 1 },

    // Meeting Room 1 (West, x=1..5, y=11..17)
    { id: 'whiteboard-1', type: 'whiteboard', x: 4, y: 11, w: 2, h: 1 },
    { id: 'conf-table-1', type: 'conf_table', x: 1, y: 14, w: 4, h: 2 },
    { id: 'chair-meet-1', type: 'chair', x: 1, y: 13, w: 1, h: 1, dir: 'down', meta: { seatKind: 'meeting' } },
    { id: 'chair-meet-2', type: 'chair', x: 2, y: 13, w: 1, h: 1, dir: 'down', meta: { seatKind: 'meeting' } },
    { id: 'chair-meet-3', type: 'chair', x: 3, y: 13, w: 1, h: 1, dir: 'down', meta: { seatKind: 'meeting' } },
    { id: 'chair-meet-4', type: 'chair', x: 1, y: 16, w: 1, h: 1, dir: 'up', meta: { seatKind: 'meeting' } },
    { id: 'chair-meet-5', type: 'chair', x: 2, y: 16, w: 1, h: 1, dir: 'up', meta: { seatKind: 'meeting' } },
    { id: 'chair-meet-6', type: 'chair', x: 3, y: 16, w: 1, h: 1, dir: 'up', meta: { seatKind: 'meeting' } },

    // Meeting Room 2 (East, x=7..11, y=11..17)
    { id: 'whiteboard-2', type: 'whiteboard', x: 9, y: 11, w: 2, h: 1 },
    { id: 'conf-table-2', type: 'conf_table', x: 8, y: 14, w: 4, h: 2 },
    { id: 'chair-meet-7', type: 'chair', x: 8, y: 13, w: 1, h: 1, dir: 'down', meta: { seatKind: 'meeting' } },
    { id: 'chair-meet-8', type: 'chair', x: 9, y: 13, w: 1, h: 1, dir: 'down', meta: { seatKind: 'meeting' } },
    { id: 'chair-meet-9', type: 'chair', x: 10, y: 13, w: 1, h: 1, dir: 'down', meta: { seatKind: 'meeting' } },
    { id: 'chair-meet-10', type: 'chair', x: 8, y: 16, w: 1, h: 1, dir: 'up', meta: { seatKind: 'meeting' } },
    { id: 'chair-meet-11', type: 'chair', x: 9, y: 16, w: 1, h: 1, dir: 'up', meta: { seatKind: 'meeting' } },
    { id: 'chair-meet-12', type: 'chair', x: 10, y: 16, w: 1, h: 1, dir: 'up', meta: { seatKind: 'meeting' } },

    // Core Vertical Transport (1F)
    {
      id: 'elevator-f1',
      type: 'elevator',
      x: 13,
      y: 2,
      w: 2,
      h: 1,
      dir: 'down',
      meta: { portalGroupId: 'main-elevator' },
    },
    { id: 'rug-entry-1', type: 'rug_entry', x: 13, y: 12, w: 3, h: 2 },
    {
      id: 'stairs-up-f1',
      type: 'stairs_up',
      x: 13,
      y: 15,
      w: 2,
      h: 2,
      dir: 'up',
      meta: { portalGroupId: 'stairs-1-2' },
    },

    // Right-Hand Work Hub (12 paired desks: 3 cols x 4 rows)
    ...makePairedDesk('desk-1', 'chair-desk-1', 17, 3, 'Desk A1'),
    ...makePairedDesk('desk-2', 'chair-desk-2', 20, 3, 'Desk A2'),
    ...makePairedDesk('desk-3', 'chair-desk-3', 23, 3, 'Desk A3'),
    ...makePairedDesk('desk-4', 'chair-desk-4', 17, 6, 'Desk A4'),
    ...makePairedDesk('desk-5', 'chair-desk-5', 20, 6, 'Desk A5'),
    ...makePairedDesk('desk-6', 'chair-desk-6', 23, 6, 'Desk A6'),
    ...makePairedDesk('desk-7', 'chair-desk-7', 17, 10, 'Desk B1'),
    ...makePairedDesk('desk-8', 'chair-desk-8', 20, 10, 'Desk B2'),
    ...makePairedDesk('desk-9', 'chair-desk-9', 23, 10, 'Desk B3'),
    ...makePairedDesk('desk-10', 'chair-desk-10', 17, 13, 'Desk B4'),
    ...makePairedDesk('desk-11', 'chair-desk-11', 20, 13, 'Desk B5'),
    ...makePairedDesk('desk-12', 'chair-desk-12', 23, 13, 'Desk B6'),

    // Work Hub Storage, Lighting & Foliage
    { id: 'cabinet-b1', type: 'filing_cabinet', x: 26, y: 3, w: 1, h: 1 },
    { id: 'cabinet-b2', type: 'filing_cabinet', x: 26, y: 6, w: 1, h: 1 },
    { id: 'cabinet-b3', type: 'filing_cabinet', x: 26, y: 10, w: 1, h: 1 },
    { id: 'cabinet-b4', type: 'filing_cabinet', x: 26, y: 13, w: 1, h: 1 },
    { id: 'plant-work-1', type: 'plant', x: 26, y: 2, w: 1, h: 1 },
    { id: 'lamp-work-1', type: 'floor_lamp', x: 26, y: 9, w: 1, h: 1 },
    { id: 'lamp-work-2', type: 'floor_lamp', x: 16, y: 17, w: 1, h: 1 },
    { id: 'bookshelf-1', type: 'bookshelf', x: 20, y: 17, w: 2, h: 1 },
    { id: 'plant-work-2', type: 'plant', x: 26, y: 17, w: 1, h: 1 },
  ];

  const zones: ZoneLabel[] = [
    { id: 'zone-pantry', label: 'PANTRY & CAFE', x: 6, y: 3, color: '#fb923c' },
    { id: 'zone-meeting-1', label: 'MEETING A', x: 3, y: 12, color: '#38bdf8' },
    { id: 'zone-meeting-2', label: 'MEETING B', x: 9, y: 12, color: '#fbbf24' },
    { id: 'zone-work-hub', label: 'WORK HUB', x: 21, y: 9, color: '#60a5fa' },
    { id: 'zone-lobby', label: '1F LOBBY', x: 14, y: 8, color: '#f472b6' },
  ];

  const floor1: OfficeFloor = {
    id: 'floor-1',
    name: 'Pantry & Work Hub',
    shortLabel: '1F',
    level: 1,
    theme: 'office',
    width,
    height,
    tiles,
    furniture,
    zones,
    spawn: { x: 14, y: 13 },
  };

  const floor2 = createDefaultFloor2WorkFloor();
  const floor3 = createDefaultFloor3StudioMeetings();
  const floor4 = createDefaultFloor4RooftopGym();

  return {
    schemaVersion: 2,
    defaultFloorId: 'floor-1',
    floors: [floor1, floor2, floor3, floor4],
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
