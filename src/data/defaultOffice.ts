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
  plant: { w: 1, h: 1, walkable: false, label: 'Potted Plant', interactive: false },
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

export function createDefaultOfficeLayout(): OfficeLayout {
  const width = 36;
  const height = 24;

  const tiles: TileType[][] = Array.from({ length: height }, (_, y) =>
    Array.from({ length: width }, (_, x): TileType => {
      if (y === 0) return 'wall_top';
      if (y === 1) {
        if (x === 4 || x === 5 || x === 16 || x === 17 || x === 28 || x === 29) {
          return 'window';
        }
        return 'wall_front';
      }
      if (y === height - 1) return 'wall_top';
      if (x === 0 || x === width - 1) return 'wall_top';

      // Zone floors
      if (y >= 2 && y <= 7 && x >= 1 && x <= 11) return 'floor_lounge';
      if (y >= 2 && y <= 8 && x >= 12 && x <= 23) return 'floor_wood';
      if (y >= 2 && y <= 7 && x >= 24 && x <= 34) return 'floor_kitchen';

      // Dividers separating top rooms from work floor
      if (y === 8 && x >= 1 && x <= 10) return 'divider_blue';
      if (y === 8 && x >= 25 && x <= 34) return 'divider_amber';

      // Work pods
      if (y >= 9 && y <= 17 && x >= 2 && x <= 11) return 'floor_carpet_blue';
      if (y >= 9 && y <= 17 && x >= 24 && x <= 33) return 'floor_carpet_amber';

      // Lower dividers
      if (y === 18 && x >= 2 && x <= 9) return 'divider_blue';
      if (y === 18 && x >= 26 && x <= 33) return 'divider_amber';

      // Game corner floor
      if (y >= 19 && y <= 22 && x >= 22 && x <= 34) return 'floor_wood';

      return 'floor_check';
    })
  );

  const furniture: FurnitureItem[] = [
    // Lounge (top-left)
    { id: 'rug-lounge-1', type: 'rug_lounge', x: 3, y: 3, w: 4, h: 3 },
    { id: 'sofa-1', type: 'sofa', x: 3, y: 2, w: 3, h: 1, dir: 'down' },
    { id: 'bookshelf-1', type: 'bookshelf', x: 1, y: 2, w: 2, h: 1 },
    { id: 'jukebox-1', type: 'jukebox', x: 8, y: 2, w: 1, h: 1 },
    { id: 'plant-lounge-1', type: 'plant', x: 10, y: 2, w: 1, h: 1 },
    { id: 'cafe-lounge-1', type: 'cafe_table', x: 7, y: 4, w: 1, h: 1 },

    // Meeting Room (top-center)
    { id: 'whiteboard-1', type: 'whiteboard', x: 19, y: 2, w: 2, h: 1 },
    { id: 'conf-table-1', type: 'conf_table', x: 15, y: 4, w: 4, h: 2 },
    { id: 'chair-meet-1', type: 'chair', x: 15, y: 3, w: 1, h: 1, dir: 'down', meta: { seatKind: 'meeting' } },
    { id: 'chair-meet-2', type: 'chair', x: 16, y: 3, w: 1, h: 1, dir: 'down', meta: { seatKind: 'meeting' } },
    { id: 'chair-meet-3', type: 'chair', x: 17, y: 3, w: 1, h: 1, dir: 'down', meta: { seatKind: 'meeting' } },
    { id: 'chair-meet-4', type: 'chair', x: 18, y: 3, w: 1, h: 1, dir: 'down', meta: { seatKind: 'meeting' } },
    { id: 'chair-meet-5', type: 'chair', x: 15, y: 6, w: 1, h: 1, dir: 'up', meta: { seatKind: 'meeting' } },
    { id: 'chair-meet-6', type: 'chair', x: 16, y: 6, w: 1, h: 1, dir: 'up', meta: { seatKind: 'meeting' } },
    { id: 'chair-meet-7', type: 'chair', x: 17, y: 6, w: 1, h: 1, dir: 'up', meta: { seatKind: 'meeting' } },
    { id: 'chair-meet-8', type: 'chair', x: 18, y: 6, w: 1, h: 1, dir: 'up', meta: { seatKind: 'meeting' } },
    { id: 'plant-meet-1', type: 'plant', x: 12, y: 2, w: 1, h: 1 },

    // Kitchen (top-right)
    { id: 'kitchen-counter-1', type: 'kitchen_counter', x: 25, y: 2, w: 2, h: 1 },
    { id: 'coffee-1', type: 'coffee_machine', x: 27, y: 2, w: 1, h: 1 },
    { id: 'vending-1', type: 'vending_machine', x: 31, y: 2, w: 1, h: 1 },
    { id: 'water-1', type: 'water_cooler', x: 32, y: 2, w: 1, h: 1 },
    { id: 'cafe-kitchen-1', type: 'cafe_table', x: 28, y: 5, w: 1, h: 1 },
    { id: 'chair-kitchen-1', type: 'chair', x: 27, y: 5, w: 1, h: 1, dir: 'right', meta: { seatKind: 'lounge' } },
    { id: 'chair-kitchen-2', type: 'chair', x: 29, y: 5, w: 1, h: 1, dir: 'left', meta: { seatKind: 'lounge' } },

    // Left Work Pod (Desks 1-4)
    { id: 'desk-1', type: 'desk_slot', x: 3, y: 10, w: 2, h: 1, dir: 'down', meta: { deskLabel: 'Desk A1' } },
    { id: 'chair-desk-1', type: 'chair', x: 3, y: 11, w: 1, h: 1, dir: 'up', meta: { seatKind: 'desk', pairedDeskId: 'desk-1' } },

    { id: 'desk-2', type: 'desk_slot', x: 8, y: 10, w: 2, h: 1, dir: 'down', meta: { deskLabel: 'Desk A2' } },
    { id: 'chair-desk-2', type: 'chair', x: 8, y: 11, w: 1, h: 1, dir: 'up', meta: { seatKind: 'desk', pairedDeskId: 'desk-2' } },

    { id: 'desk-3', type: 'desk_slot', x: 3, y: 14, w: 2, h: 1, dir: 'down', meta: { deskLabel: 'Desk A3' } },
    { id: 'chair-desk-3', type: 'chair', x: 3, y: 15, w: 1, h: 1, dir: 'up', meta: { seatKind: 'desk', pairedDeskId: 'desk-3' } },

    { id: 'desk-4', type: 'desk_slot', x: 8, y: 14, w: 2, h: 1, dir: 'down', meta: { deskLabel: 'Desk A4' } },
    { id: 'chair-desk-4', type: 'chair', x: 8, y: 15, w: 1, h: 1, dir: 'up', meta: { seatKind: 'desk', pairedDeskId: 'desk-4' } },

    // Right Work Pod (Desks 5-8)
    { id: 'desk-5', type: 'desk_slot', x: 25, y: 10, w: 2, h: 1, dir: 'down', meta: { deskLabel: 'Desk B1' } },
    { id: 'chair-desk-5', type: 'chair', x: 25, y: 11, w: 1, h: 1, dir: 'up', meta: { seatKind: 'desk', pairedDeskId: 'desk-5' } },

    { id: 'desk-6', type: 'desk_slot', x: 30, y: 10, w: 2, h: 1, dir: 'down', meta: { deskLabel: 'Desk B2' } },
    { id: 'chair-desk-6', type: 'chair', x: 30, y: 11, w: 1, h: 1, dir: 'up', meta: { seatKind: 'desk', pairedDeskId: 'desk-6' } },

    { id: 'desk-7', type: 'desk_slot', x: 25, y: 14, w: 2, h: 1, dir: 'down', meta: { deskLabel: 'Desk B3' } },
    { id: 'chair-desk-7', type: 'chair', x: 25, y: 15, w: 1, h: 1, dir: 'up', meta: { seatKind: 'desk', pairedDeskId: 'desk-7' } },

    { id: 'desk-8', type: 'desk_slot', x: 30, y: 14, w: 2, h: 1, dir: 'down', meta: { deskLabel: 'Desk B4' } },
    { id: 'chair-desk-8', type: 'chair', x: 30, y: 15, w: 1, h: 1, dir: 'up', meta: { seatKind: 'desk', pairedDeskId: 'desk-8' } },

    // Center lounge/atrium plants, floor lamps & bookshelf
    { id: 'plant-mid-1', type: 'plant', x: 13, y: 10, w: 1, h: 1 },
    { id: 'plant-mid-2', type: 'plant', x: 22, y: 10, w: 1, h: 1 },
    { id: 'lamp-lounge-1', type: 'floor_lamp', x: 10, y: 4, w: 1, h: 1 },
    { id: 'lamp-atrium-1', type: 'floor_lamp', x: 13, y: 17, w: 1, h: 1 },
    { id: 'cabinet-a1', type: 'filing_cabinet', x: 2, y: 9, w: 1, h: 1 },
    { id: 'cabinet-b1', type: 'filing_cabinet', x: 33, y: 9, w: 1, h: 1 },
    { id: 'bookshelf-2', type: 'bookshelf', x: 2, y: 20, w: 2, h: 1 },
    { id: 'sofa-2', type: 'sofa', x: 5, y: 20, w: 3, h: 1, dir: 'up' },

    // Reception (bottom-center)
    { id: 'rug-entry-1', type: 'rug_entry', x: 16, y: 20, w: 3, h: 2 },
    { id: 'reception-1', type: 'reception_desk', x: 16, y: 17, w: 3, h: 1 },
    { id: 'plant-rec-1', type: 'plant', x: 15, y: 17, w: 1, h: 1 },
    { id: 'plant-rec-2', type: 'plant', x: 19, y: 17, w: 1, h: 1 },

    // Game Corner (bottom-right)
    { id: 'pingpong-1', type: 'ping_pong', x: 24, y: 20, w: 3, h: 2 },
    { id: 'dartboard-1', type: 'dartboard', x: 31, y: 19, w: 1, h: 1 },
    { id: 'plant-game-1', type: 'plant', x: 33, y: 21, w: 1, h: 1 },
  ];

  const zones = [
    { id: 'zone-lounge', label: 'LOUNGE', x: 6, y: 2, color: '#38bdf8' },
    { id: 'zone-meeting', label: 'MEETING ROOM', x: 17, y: 2, color: '#a78bfa' },
    { id: 'zone-kitchen', label: 'KITCHEN', x: 29, y: 2, color: '#fb923c' },
    { id: 'zone-work-a', label: 'WORK FLOOR A', x: 6, y: 9, color: '#60a5fa' },
    { id: 'zone-work-b', label: 'WORK FLOOR B', x: 29, y: 9, color: '#fbbf24' },
    { id: 'zone-game', label: 'GAME CORNER', x: 27, y: 19, color: '#34d399' },
    { id: 'zone-reception', label: 'RECEPTION', x: 17, y: 16, color: '#f472b6' },
  ];

  return {
    width,
    height,
    tiles,
    furniture,
    zones,
    spawn: { x: 17, y: 20 },
  };
}

export function cloneLayout(layout: OfficeLayout): OfficeLayout {
  return JSON.parse(JSON.stringify(layout)) as OfficeLayout;
}
