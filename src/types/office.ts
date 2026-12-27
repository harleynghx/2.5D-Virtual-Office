import type { Direction } from './avatar';

export const TILE_SIZE = 32;

export type TileType =
  | 'floor_check'
  | 'floor_wood'
  | 'floor_carpet_blue'
  | 'floor_carpet_amber'
  | 'floor_kitchen'
  | 'floor_lounge'
  | 'floor_rooftop_deck'
  | 'floor_rooftop_turf'
  | 'floor_rooftop_concrete'
  | 'floor_arcade'
  | 'floor_gym'
  | 'floor_void'
  | 'wall_top'
  | 'wall_front'
  | 'wall_side'
  | 'wall_arcade'
  | 'window'
  | 'window_side'
  | 'divider_blue'
  | 'divider_blue_v'
  | 'divider_amber'
  | 'divider_amber_v'
  | 'glass_wall'
  | 'glass_wall_v'
  | 'railing'
  | 'railing_v';

export type FurnitureType =
  | 'desk_slot'
  | 'chair'
  | 'conf_table'
  | 'coffee_machine'
  | 'vending_machine'
  | 'water_cooler'
  | 'kitchen_counter'
  | 'sofa'
  | 'bookshelf'
  | 'shelf'
  | 'cabinet'
  | 'plant'
  | 'atrium_tree'
  | 'spark_pet'
  | 'whiteboard'
  | 'jukebox'
  | 'ping_pong'
  | 'dartboard'
  | 'reception_desk'
  | 'rug_lounge'
  | 'rug_entry'
  | 'cafe_table'
  | 'filing_cabinet'
  | 'floor_lamp'
  | 'elevator'
  | 'stairs_up'
  | 'stairs_down'
  | 'arcade_cabinet'
  | 'patio_umbrella'
  | 'planter_box'
  | 'treadmill'
  | 'bench_press'
  | 'dumbbell_rack'
  | 'yoga_mat'
  | 'punching_bag'
  | 'pullup_rig';

export interface FurnitureItem {
  id: string;
  type: FurnitureType;
  /** Grid tile X (top-left of base footprint) */
  x: number;
  /** Grid tile Y (top-left of base footprint) */
  y: number;
  /** Base collision footprint width in tiles */
  w: number;
  /** Base collision footprint height in tiles */
  h: number;
  /** Optional facing direction (chairs, sofas, desks) */
  dir?: Direction;
  /** Optional metadata e.g. desk label, chair seat role, or floor portal link */
  meta?: {
    deskLabel?: string;
    seatKind?: 'desk' | 'meeting' | 'lounge';
    pairedDeskId?: string;
    variant?: string;
    targetFloorId?: string;
    portalGroupId?: string;
  };
}

export interface ZoneLabel {
  id: string;
  label: string;
  x: number; // tile x
  y: number; // tile y
  color: string;
}

export type FloorTheme = 'office' | 'rooftop' | 'arcade' | 'custom';

export interface OfficeFloor {
  id: string;
  name: string;
  shortLabel: string;
  level: number;
  theme?: FloorTheme;
  width: number;
  height: number;
  tiles: TileType[][];
  furniture: FurnitureItem[];
  zones: ZoneLabel[];
  spawn: { x: number; y: number };
}

export interface OfficeLayout {
  width: number;
  height: number;
  tiles: TileType[][];
  furniture: FurnitureItem[];
  zones: ZoneLabel[];
  spawn: { x: number; y: number };
  schemaVersion?: 1 | 2;
  defaultFloorId?: string;
  floors?: OfficeFloor[];
}

export type MonitorStyle =
  | 'none'
  | 'single'
  | 'dual'
  | 'ultrawide'
  | 'triple'
  | 'quad'
  | 'quad_wing'
  | 'hexa'
  | 'retro';
export type LampStyle = 'none' | 'warm' | 'green' | 'neon';
export type DeskPlantStyle = 'none' | 'succulent' | 'bonsai' | 'cactus';
export type MugStyle = 'none' | 'coffee' | 'tea' | 'matcha';
export type PlushieStyle = 'none' | 'duck' | 'cat' | 'sprout';

export interface DeskCustomization {
  deskId: string;
  ownerId: string;
  monitorStyle: MonitorStyle;
  lampStyle: LampStyle;
  plantStyle: DeskPlantStyle;
  mugStyle: MugStyle;
  plushieStyle: PlushieStyle;
  chairColor: string;
  rugColor: string;
  stickyText: string;
  stickyColor: string;
  updatedAt: string;
}

export interface DeskAssignment {
  deskId: string;
  userId: string;
  ownerName: string;
  claimedAt: string;
}

export type LightingMode = 'day' | 'evening' | 'night';

export const DEFAULT_CHAIR_COLOR = '#1f242d';

export const DEFAULT_DESK_CUSTOMIZATION = (
  deskId: string,
  ownerId: string
): DeskCustomization => ({
  deskId,
  ownerId,
  monitorStyle: 'none',
  lampStyle: 'none',
  plantStyle: 'none',
  mugStyle: 'none',
  plushieStyle: 'none',
  chairColor: DEFAULT_CHAIR_COLOR,
  rugColor: 'none',
  stickyText: '',
  stickyColor: '#fef08a',
  updatedAt: new Date().toISOString(),
});
