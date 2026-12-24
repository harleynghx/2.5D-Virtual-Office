import type { Direction } from '../types/avatar';
import type { FurnitureItem, FurnitureType, OfficeLayout, TileType } from '../types/office';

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

    // Meeting Room (top-center)
    { id: 'whiteboard-1', type: 'whiteboard', x: 16, y: 2, w: 2, h: 1 },
    { id: 'conf-table-1', type: 'conf_table', x: 12, y: 3, w: 4, h: 2 },
    { id: 'chair-meet-1', type: 'chair', x: 12, y: 2, w: 1, h: 1, dir: 'down', meta: { seatKind: 'meeting' } },
    { id: 'chair-meet-2', type: 'chair', x: 13, y: 2, w: 1, h: 1, dir: 'down', meta: { seatKind: 'meeting' } },
    { id: 'chair-meet-3', type: 'chair', x: 14, y: 2, w: 1, h: 1, dir: 'down', meta: { seatKind: 'meeting' } },
    { id: 'chair-meet-4', type: 'chair', x: 12, y: 5, w: 1, h: 1, dir: 'up', meta: { seatKind: 'meeting' } },
    { id: 'chair-meet-5', type: 'chair', x: 13, y: 5, w: 1, h: 1, dir: 'up', meta: { seatKind: 'meeting' } },
    { id: 'chair-meet-6', type: 'chair', x: 14, y: 5, w: 1, h: 1, dir: 'up', meta: { seatKind: 'meeting' } },
    { id: 'plant-meet-1', type: 'plant', x: 10, y: 2, w: 1, h: 1 },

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

  const zones = [
    { id: 'zone-lounge', label: 'LOUNGE', x: 4, y: 2, color: '#38bdf8' },
    { id: 'zone-meeting', label: 'MEETING ROOM', x: 13, y: 2, color: '#a78bfa' },
    { id: 'zone-kitchen', label: 'KITCHEN', x: 22, y: 2, color: '#fb923c' },
    { id: 'zone-work-a', label: 'WORK FLOOR A', x: 4, y: 8, color: '#60a5fa' },
    { id: 'zone-work-b', label: 'WORK FLOOR B', x: 22, y: 8, color: '#fbbf24' },
    { id: 'zone-reception', label: 'RECEPTION', x: 13, y: 11, color: '#f472b6' },
    { id: 'zone-game', label: 'GAME CORNER', x: 22, y: 14, color: '#34d399' },
  ];

  return {
    width,
    height,
    tiles,
    furniture,
    zones,
    spawn: { x: 13, y: 15 },
  };
}

export function cloneLayout(layout: OfficeLayout): OfficeLayout {
  return JSON.parse(JSON.stringify(layout)) as OfficeLayout;
}
