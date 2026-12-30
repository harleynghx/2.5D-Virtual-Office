import type { Direction } from './avatar';

export const TILE_SIZE = 32;

export type FloorLevel = 0 | 1;

export type TileType =
  | 'empty'
  | 'void'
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
  | 'signboard'
  | 'elevator'
  | 'stairs_up'
  | 'stairs_down'
  | 'arcade_cabinet'
  | 'roulette_table'
  | 'patio_umbrella'
  | 'planter_box'
  | 'treadmill'
  | 'bench_press'
  | 'dumbbell_rack'
  | 'yoga_mat'
  | 'punching_bag'
  | 'pullup_rig';

export type SignboardFontFamily =
  | 'pixel'
  | 'sans'
  | 'mono'
  | 'serif'
  | 'display'
  | 'hand';

export type SignboardBoardStyle =
  | 'modern'
  | 'neon'
  | 'wood'
  | 'marquee'
  | 'minimal';

export type SignboardAlign = 'left' | 'center' | 'right';

export interface SignboardConfig {
  text: string;
  widthTiles: number;
  heightPx: number;
  standHeight: number;
  bgColor: string;
  textColor: string;
  borderColor: string;
  borderWidth: number;
  borderRadius: number;
  fontFamily: SignboardFontFamily;
  fontSize: number;
  boardStyle: SignboardBoardStyle;
  bold: boolean;
  italic: boolean;
  underline: boolean;
  uppercase: boolean;
  glow: boolean;
  align: SignboardAlign;
}

export const DEFAULT_SIGNBOARD_CONFIG: SignboardConfig = {
  text: 'WELCOME TO HQ',
  widthTiles: 3,
  heightPx: 48,
  standHeight: 18,
  bgColor: '#0f172a',
  textColor: '#f8fafc',
  borderColor: '#38bdf8',
  borderWidth: 2,
  borderRadius: 6,
  fontFamily: 'pixel',
  fontSize: 14,
  boardStyle: 'modern',
  bold: true,
  italic: false,
  underline: false,
  uppercase: false,
  glow: false,
  align: 'center',
};

const VALID_SIGNBOARD_FONTS = new Set<SignboardFontFamily>([
  'pixel',
  'sans',
  'mono',
  'serif',
  'display',
  'hand',
]);

const VALID_SIGNBOARD_STYLES = new Set<SignboardBoardStyle>([
  'modern',
  'neon',
  'wood',
  'marquee',
  'minimal',
]);

const VALID_SIGNBOARD_ALIGNS = new Set<SignboardAlign>(['left', 'center', 'right']);

function clampNum(val: unknown, min: number, max: number, fallback: number, step = 1): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  const clamped = Math.max(min, Math.min(max, n));
  return Math.round(clamped / step) * step;
}

function validHex(val: unknown, fallback: string): string {
  if (typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim())) {
    return val.trim().toLowerCase();
  }
  return fallback;
}

export function normalizeSignboardConfig(
  raw?: Partial<SignboardConfig> | null
): SignboardConfig {
  const r = raw && typeof raw === 'object' ? raw : {};
  return {
    text:
      typeof r.text === 'string'
        ? r.text.replace(/\r\n/g, '\n').slice(0, 140)
        : DEFAULT_SIGNBOARD_CONFIG.text,
    widthTiles: clampNum(r.widthTiles, 1, 8, DEFAULT_SIGNBOARD_CONFIG.widthTiles, 0.5),
    heightPx: clampNum(r.heightPx, 28, 120, DEFAULT_SIGNBOARD_CONFIG.heightPx, 1),
    standHeight: clampNum(r.standHeight, 0, 48, DEFAULT_SIGNBOARD_CONFIG.standHeight, 1),
    bgColor: validHex(r.bgColor, DEFAULT_SIGNBOARD_CONFIG.bgColor),
    textColor: validHex(r.textColor, DEFAULT_SIGNBOARD_CONFIG.textColor),
    borderColor: validHex(r.borderColor, DEFAULT_SIGNBOARD_CONFIG.borderColor),
    borderWidth: clampNum(r.borderWidth, 0, 8, DEFAULT_SIGNBOARD_CONFIG.borderWidth, 1),
    borderRadius: clampNum(r.borderRadius, 0, 18, DEFAULT_SIGNBOARD_CONFIG.borderRadius, 1),
    fontFamily: VALID_SIGNBOARD_FONTS.has(r.fontFamily as SignboardFontFamily)
      ? (r.fontFamily as SignboardFontFamily)
      : DEFAULT_SIGNBOARD_CONFIG.fontFamily,
    fontSize: clampNum(r.fontSize, 8, 40, DEFAULT_SIGNBOARD_CONFIG.fontSize, 1),
    boardStyle: VALID_SIGNBOARD_STYLES.has(r.boardStyle as SignboardBoardStyle)
      ? (r.boardStyle as SignboardBoardStyle)
      : DEFAULT_SIGNBOARD_CONFIG.boardStyle,
    bold: typeof r.bold === 'boolean' ? r.bold : DEFAULT_SIGNBOARD_CONFIG.bold,
    italic: typeof r.italic === 'boolean' ? r.italic : DEFAULT_SIGNBOARD_CONFIG.italic,
    underline:
      typeof r.underline === 'boolean' ? r.underline : DEFAULT_SIGNBOARD_CONFIG.underline,
    uppercase:
      typeof r.uppercase === 'boolean' ? r.uppercase : DEFAULT_SIGNBOARD_CONFIG.uppercase,
    glow: typeof r.glow === 'boolean' ? r.glow : DEFAULT_SIGNBOARD_CONFIG.glow,
    align: VALID_SIGNBOARD_ALIGNS.has(r.align as SignboardAlign)
      ? (r.align as SignboardAlign)
      : DEFAULT_SIGNBOARD_CONFIG.align,
  };
}

export function getSignboardFootprint(
  config: SignboardConfig,
  dir?: Direction
): { w: number; h: number } {
  const span = Math.max(1, Math.min(8, config.widthTiles));
  if (dir === 'left' || dir === 'right') {
    return { w: 1, h: span };
  }
  return { w: span, h: 1 };
}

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
  /** Optional metadata e.g. desk label or chair seat role */
  meta?: {
    deskLabel?: string;
    seatKind?: 'desk' | 'meeting' | 'lounge';
    pairedDeskId?: string;
    variant?: string;
    signboard?: SignboardConfig;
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

export interface StairConnector {
  id: string;
  /** Top-left tile of the staircase ramp bounding box */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Direction walked to descend from 2F (level 1) to 1F (level 0) */
  downDir: 'up' | 'down' | 'left' | 'right';
}

export interface LowerFloorLayout {
  tiles: TileType[][];
  furniture: FurnitureItem[];
  zones: ZoneLabel[];
  elevationPx: number;
  stairs: StairConnector[];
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
  lowerFloor?: LowerFloorLayout;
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
