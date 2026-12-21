import {
  compilePixelGrid,
  createSurface,
  get2DContext,
  shadeHex,
  type SpriteSurface,
} from './spriteCompiler';
import type {
  DeskPlantStyle,
  LampStyle,
  MonitorStyle,
  MugStyle,
  PlushieStyle,
  TileType,
} from '../types/office';
import type { Direction, HeldItem } from '../types/avatar';
import type { AutoWallFamily } from './mapEditorUtils';

export interface OfficeSpriteAtlas {
  tiles: Record<TileType, SpriteSurface>;
  chairSeat: Map<string, SpriteSurface>;
  chairBack: Map<string, SpriteSurface>;
  furniture: Record<string, SpriteSurface>;
  monitors: Record<string, SpriteSurface>;
  lamps: Record<LampStyle, SpriteSurface | null>;
  deskPlants: Record<DeskPlantStyle, SpriteSurface | null>;
  mugs: Record<MugStyle, SpriteSurface | null>;
  plushies: Record<PlushieStyle, SpriteSurface | null>;
  heldItems: Record<Exclude<HeldItem, 'none'>, SpriteSurface>;
}

let cachedAtlas: OfficeSpriteAtlas | null = null;

function makeTile(drawFn: (ctx: OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D) => void): SpriteSurface {
  const s = createSurface(32, 32);
  const ctx = get2DContext(s);
  drawFn(ctx);
  return s;
}

function buildTiles(): Record<TileType, SpriteSurface> {
  return {
    floor_check: makeTile((ctx) => {
      ctx.fillStyle = '#c8cdd6';
      ctx.fillRect(0, 0, 32, 32);
      ctx.fillStyle = '#bdc3cd';
      ctx.fillRect(0, 0, 16, 16);
      ctx.fillRect(16, 16, 16, 16);
      ctx.fillStyle = '#d2d7df';
      ctx.fillRect(0, 0, 16, 1);
      ctx.fillRect(16, 16, 16, 1);
    }),

    floor_wood: makeTile((ctx) => {
      ctx.fillStyle = '#9b7753';
      ctx.fillRect(0, 0, 32, 32);
      // Warm muted planks
      ctx.fillStyle = '#a5815c';
      ctx.fillRect(0, 1, 32, 6);
      ctx.fillRect(0, 17, 32, 6);
      ctx.fillStyle = '#8b6847';
      ctx.fillRect(0, 7, 32, 1);
      ctx.fillRect(0, 15, 32, 1);
      ctx.fillRect(0, 23, 32, 1);
      ctx.fillRect(0, 31, 32, 1);
      ctx.fillRect(10, 0, 1, 8);
      ctx.fillRect(24, 8, 1, 8);
      ctx.fillRect(6, 16, 1, 8);
      ctx.fillRect(20, 24, 1, 8);
    }),

    floor_carpet_blue: makeTile((ctx) => {
      ctx.fillStyle = '#3b516e';
      ctx.fillRect(0, 0, 32, 32);
      ctx.fillStyle = '#445c7b';
      for (let y = 0; y < 32; y += 4) {
        for (let x = (y % 8 === 0 ? 0 : 2); x < 32; x += 4) {
          ctx.fillRect(x, y, 2, 2);
        }
      }
    }),

    floor_carpet_amber: makeTile((ctx) => {
      ctx.fillStyle = '#7c5943';
      ctx.fillRect(0, 0, 32, 32);
      ctx.fillStyle = '#8a644c';
      for (let y = 0; y < 32; y += 4) {
        for (let x = (y % 8 === 0 ? 0 : 2); x < 32; x += 4) {
          ctx.fillRect(x, y, 2, 2);
        }
      }
    }),

    floor_kitchen: makeTile((ctx) => {
      ctx.fillStyle = '#dcd8cf';
      ctx.fillRect(0, 0, 32, 32);
      ctx.fillStyle = '#c8c4b9';
      ctx.fillRect(0, 0, 16, 16);
      ctx.fillRect(16, 16, 16, 16);
      ctx.fillStyle = '#b4b0a5';
      ctx.fillRect(0, 15, 32, 1);
      ctx.fillRect(15, 0, 1, 32);
    }),

    floor_lounge: makeTile((ctx) => {
      ctx.fillStyle = '#627281';
      ctx.fillRect(0, 0, 32, 32);
      ctx.fillStyle = '#6d7e8f';
      ctx.fillRect(1, 1, 30, 14);
      ctx.fillRect(1, 17, 30, 14);
      ctx.fillStyle = '#566573';
      ctx.fillRect(0, 15, 32, 2);
      ctx.fillRect(0, 31, 32, 1);
    }),

    wall_top: makeTile((ctx) => {
      ctx.fillStyle = '#1b2230';
      ctx.fillRect(0, 0, 32, 32);
      ctx.fillStyle = '#283245';
      ctx.fillRect(1, 1, 30, 26);
      ctx.fillStyle = '#36435c';
      ctx.fillRect(1, 1, 30, 3);
      ctx.fillStyle = '#141923';
      ctx.fillRect(0, 27, 32, 5);
    }),

    wall_front: makeTile((ctx) => {
      ctx.fillStyle = '#596b7d';
      ctx.fillRect(0, 0, 32, 32);
      // Calm slate upper wall
      ctx.fillStyle = '#697b8e';
      ctx.fillRect(0, 0, 32, 18);
      // Chair rail
      ctx.fillStyle = '#cfd6e0';
      ctx.fillRect(0, 18, 32, 2);
      // Wainscot panel
      ctx.fillStyle = '#485869';
      ctx.fillRect(0, 20, 32, 9);
      ctx.fillStyle = '#3f4d5c';
      ctx.fillRect(2, 22, 12, 5);
      ctx.fillRect(18, 22, 12, 5);
      // Baseboard
      ctx.fillStyle = '#2b3642';
      ctx.fillRect(0, 29, 32, 3);
    }),

    window: makeTile((ctx) => {
      ctx.fillStyle = '#697b8e';
      ctx.fillRect(0, 0, 32, 18);
      ctx.fillStyle = '#cfd6e0';
      ctx.fillRect(0, 18, 32, 2);
      ctx.fillStyle = '#485869';
      ctx.fillRect(0, 20, 32, 9);
      ctx.fillStyle = '#2b3642';
      ctx.fillRect(0, 29, 32, 3);
      // Window frame
      ctx.fillStyle = '#243040';
      ctx.fillRect(3, 2, 26, 19);
      ctx.fillStyle = '#7dd3fc';
      ctx.fillRect(5, 4, 10, 6);
      ctx.fillRect(17, 4, 10, 6);
      ctx.fillRect(5, 12, 10, 7);
      ctx.fillRect(17, 12, 10, 7);
      // Sky gleam
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(6, 5, 4, 2);
      ctx.fillRect(18, 5, 4, 2);
      // Sill
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(2, 20, 28, 3);
    }),

    divider_blue: makeTile((ctx) => {
      ctx.fillStyle = '#d3d7df';
      ctx.fillRect(0, 0, 32, 32);
      // Shadow
      ctx.fillStyle = 'rgba(15,23,42,0.22)';
      ctx.fillRect(0, 22, 32, 5);
      // Partition wall
      ctx.fillStyle = '#1e40af';
      ctx.fillRect(0, 8, 32, 16);
      ctx.fillStyle = '#3b82f6';
      ctx.fillRect(0, 6, 32, 5);
      ctx.fillStyle = '#60a5fa';
      ctx.fillRect(0, 6, 32, 2);
      ctx.fillStyle = '#172554';
      ctx.fillRect(0, 22, 32, 2);
    }),

    divider_amber: makeTile((ctx) => {
      ctx.fillStyle = '#d3d7df';
      ctx.fillRect(0, 0, 32, 32);
      ctx.fillStyle = 'rgba(15,23,42,0.22)';
      ctx.fillRect(0, 22, 32, 5);
      ctx.fillStyle = '#b45309';
      ctx.fillRect(0, 8, 32, 16);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(0, 6, 32, 5);
      ctx.fillStyle = '#fcd34d';
      ctx.fillRect(0, 6, 32, 2);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(0, 22, 32, 2);
    }),

    wall_side: makeTile((ctx) => {
      ctx.fillStyle = '#d3d7df';
      ctx.fillRect(0, 0, 32, 32);
      ctx.fillStyle = 'rgba(15,23,42,0.2)';
      ctx.fillRect(22, 0, 4, 32);
      ctx.fillStyle = '#2b3642';
      ctx.fillRect(10, 0, 12, 32);
      ctx.fillStyle = '#3a4756';
      ctx.fillRect(10, 0, 2, 32);
      ctx.fillStyle = '#697b8e';
      ctx.fillRect(12, 0, 5, 32);
      ctx.fillStyle = '#cfd6e0';
      ctx.fillRect(17, 0, 1, 32);
      ctx.fillStyle = '#485869';
      ctx.fillRect(18, 0, 3, 32);
      ctx.fillStyle = '#283245';
      ctx.fillRect(21, 0, 1, 32);
    }),

    window_side: makeTile((ctx) => {
      ctx.fillStyle = '#d3d7df';
      ctx.fillRect(0, 0, 32, 32);
      ctx.fillStyle = 'rgba(15,23,42,0.2)';
      ctx.fillRect(22, 0, 4, 32);
      ctx.fillStyle = '#2b3642';
      ctx.fillRect(10, 0, 12, 32);
      ctx.fillStyle = '#697b8e';
      ctx.fillRect(12, 0, 8, 32);
      // Vertical window frame + glass panes
      ctx.fillStyle = '#243040';
      ctx.fillRect(11, 3, 10, 26);
      ctx.fillStyle = '#7dd3fc';
      ctx.fillRect(13, 5, 6, 10);
      ctx.fillRect(13, 17, 6, 10);
      // Sky gleam
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(14, 6, 2, 4);
      ctx.fillRect(14, 18, 2, 4);
      // Sill edge
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(20, 2, 2, 28);
    }),

    divider_blue_v: makeTile((ctx) => {
      ctx.fillStyle = '#d3d7df';
      ctx.fillRect(0, 0, 32, 32);
      ctx.fillStyle = 'rgba(15,23,42,0.22)';
      ctx.fillRect(21, 0, 4, 32);
      ctx.fillStyle = '#1e40af';
      ctx.fillRect(11, 0, 10, 32);
      ctx.fillStyle = '#3b82f6';
      ctx.fillRect(13, 0, 5, 32);
      ctx.fillStyle = '#60a5fa';
      ctx.fillRect(13, 0, 2, 32);
      ctx.fillStyle = '#172554';
      ctx.fillRect(19, 0, 2, 32);
    }),

    divider_amber_v: makeTile((ctx) => {
      ctx.fillStyle = '#d3d7df';
      ctx.fillRect(0, 0, 32, 32);
      ctx.fillStyle = 'rgba(15,23,42,0.22)';
      ctx.fillRect(21, 0, 4, 32);
      ctx.fillStyle = '#b45309';
      ctx.fillRect(11, 0, 10, 32);
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(13, 0, 5, 32);
      ctx.fillStyle = '#fcd34d';
      ctx.fillRect(13, 0, 2, 32);
      ctx.fillStyle = '#78350f';
      ctx.fillRect(19, 0, 2, 32);
    }),

    glass_wall: makeTile((ctx) => {
      ctx.fillStyle = '#d3d7df';
      ctx.fillRect(0, 0, 32, 32);
      // Soft floor shadow
      ctx.fillStyle = 'rgba(15,23,42,0.18)';
      ctx.fillRect(0, 23, 32, 4);
      // Bottom aluminum track
      ctx.fillStyle = '#334155';
      ctx.fillRect(0, 21, 32, 3);
      // Glass pane body
      ctx.fillStyle = '#7dd3fc';
      ctx.fillRect(0, 7, 32, 14);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(0, 7, 32, 6);
      // White diagonal sheen streaks
      ctx.fillStyle = '#f0f9ff';
      ctx.fillRect(5, 8, 3, 2);
      ctx.fillRect(4, 10, 3, 2);
      ctx.fillRect(3, 12, 2, 2);
      ctx.fillRect(21, 9, 3, 2);
      ctx.fillRect(20, 11, 3, 2);
      // Center aluminum mullion
      ctx.fillStyle = '#475569';
      ctx.fillRect(15, 7, 2, 14);
      // Top aluminum cap
      ctx.fillStyle = '#64748b';
      ctx.fillRect(0, 5, 32, 3);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(0, 5, 32, 1);
    }),

    glass_wall_v: makeTile((ctx) => {
      ctx.fillStyle = '#d3d7df';
      ctx.fillRect(0, 0, 32, 32);
      // Soft floor shadow
      ctx.fillStyle = 'rgba(15,23,42,0.18)';
      ctx.fillRect(21, 0, 4, 32);
      // Side aluminum frame rails
      ctx.fillStyle = '#334155';
      ctx.fillRect(11, 0, 10, 32);
      // Vertical glass panes
      ctx.fillStyle = '#7dd3fc';
      ctx.fillRect(12, 0, 8, 32);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(12, 0, 4, 32);
      // Specular white reflection streaks
      ctx.fillStyle = '#f0f9ff';
      ctx.fillRect(13, 4, 2, 3);
      ctx.fillRect(14, 7, 2, 2);
      ctx.fillRect(13, 20, 2, 3);
      ctx.fillRect(14, 23, 2, 2);
      // Mid mullion
      ctx.fillStyle = '#475569';
      ctx.fillRect(11, 15, 10, 2);
      // Metallic highlight edges
      ctx.fillStyle = '#64748b';
      ctx.fillRect(11, 0, 2, 32);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(11, 0, 1, 32);
    }),
  };
}

function buildChairLayers(): {
  seats: Map<string, SpriteSurface>;
  backs: Map<string, SpriteSurface>;
} {
  const seats = new Map<string, SpriteSurface>();
  const backs = new Map<string, SpriteSurface>();
  const colors = ['#3b82f6', '#475569', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6'];
  const dirs: Direction[] = ['up', 'down', 'left', 'right'];

  for (const color of colors) {
    const dark = shadeHex(color, 0.72);
    const light = shadeHex(color, 1.18);

    for (const dir of dirs) {
      const key = `${color}_${dir}`;

      // Seat cushion + base wheels
      const seat = createSurface(32, 32);
      const sctx = get2DContext(seat);
      sctx.fillStyle = 'rgba(15,23,42,0.24)';
      sctx.fillRect(8, 22, 16, 5);
      // Base post/legs
      sctx.fillStyle = '#1e293b';
      sctx.fillRect(14, 21, 4, 4);
      sctx.fillRect(9, 24, 14, 2);
      // Cushion
      sctx.fillStyle = dark;
      sctx.fillRect(7, 14, 18, 9);
      sctx.fillStyle = color;
      sctx.fillRect(8, 14, 16, 7);
      sctx.fillStyle = light;
      sctx.fillRect(9, 14, 14, 2);
      // Armrests for up/down
      if (dir === 'up' || dir === 'down') {
        sctx.fillStyle = '#334155';
        sctx.fillRect(6, 13, 2, 7);
        sctx.fillRect(24, 13, 2, 7);
      }
      seats.set(key, seat);

      // Backrest (rendered above avatar when facing up, behind when facing down)
      const back = createSurface(32, 32);
      const bctx = get2DContext(back);
      if (dir === 'up') {
        bctx.fillStyle = dark;
        bctx.fillRect(8, 17, 16, 7);
        bctx.fillStyle = color;
        bctx.fillRect(9, 18, 14, 5);
        bctx.fillStyle = light;
        bctx.fillRect(9, 17, 14, 2);
      } else if (dir === 'down') {
        bctx.fillStyle = dark;
        bctx.fillRect(8, 4, 16, 11);
        bctx.fillStyle = color;
        bctx.fillRect(9, 5, 14, 9);
        bctx.fillStyle = light;
        bctx.fillRect(9, 5, 14, 2);
      } else if (dir === 'left') {
        bctx.fillStyle = dark;
        bctx.fillRect(21, 5, 5, 15);
        bctx.fillStyle = color;
        bctx.fillRect(22, 6, 3, 13);
      } else {
        bctx.fillStyle = dark;
        bctx.fillRect(6, 5, 5, 15);
        bctx.fillStyle = color;
        bctx.fillRect(7, 6, 3, 13);
      }
      backs.set(key, back);
    }
  }

  return { seats, backs };
}

export function getChairSpritePair(
  atlas: OfficeSpriteAtlas,
  color: string,
  dir: Direction
): { seat: SpriteSurface; back: SpriteSurface } {
  const key = `${color}_${dir}`;
  if (atlas.chairSeat.has(key) && atlas.chairBack.has(key)) {
    return {
      seat: atlas.chairSeat.get(key)!,
      back: atlas.chairBack.get(key)!,
    };
  }
  // Dynamically bake custom chair color once and cache
  const dark = shadeHex(color, 0.72);
  const light = shadeHex(color, 1.18);
  const seat = createSurface(32, 32);
  const sctx = get2DContext(seat);
  sctx.fillStyle = 'rgba(15,23,42,0.24)';
  sctx.fillRect(8, 22, 16, 5);
  sctx.fillStyle = '#1e293b';
  sctx.fillRect(14, 21, 4, 4);
  sctx.fillRect(9, 24, 14, 2);
  sctx.fillStyle = dark;
  sctx.fillRect(7, 14, 18, 9);
  sctx.fillStyle = color;
  sctx.fillRect(8, 14, 16, 7);
  sctx.fillStyle = light;
  sctx.fillRect(9, 14, 14, 2);

  const back = createSurface(32, 32);
  const bctx = get2DContext(back);
  if (dir === 'up') {
    bctx.fillStyle = dark;
    bctx.fillRect(8, 14, 16, 9);
    bctx.fillStyle = color;
    bctx.fillRect(9, 15, 14, 6);
  } else if (dir === 'down') {
    bctx.fillStyle = dark;
    bctx.fillRect(8, 4, 16, 11);
    bctx.fillStyle = color;
    bctx.fillRect(9, 5, 14, 9);
  } else if (dir === 'left') {
    bctx.fillStyle = dark;
    bctx.fillRect(21, 5, 5, 15);
    bctx.fillStyle = color;
    bctx.fillRect(22, 6, 3, 13);
  } else {
    bctx.fillStyle = dark;
    bctx.fillRect(6, 5, 5, 15);
    bctx.fillStyle = color;
    bctx.fillRect(7, 6, 3, 13);
  }

  atlas.chairSeat.set(key, seat);
  atlas.chairBack.set(key, back);
  return { seat, back };
}

function buildFurniture(): Record<string, SpriteSurface> {
  const map: Record<string, SpriteSurface> = {};

  // Desk (64x36, top overhangs slightly)
  map.desk_slot = makeDeskSprite();

  // Conference table (128x64)
  map.conf_table = (() => {
    const s = createSurface(128, 64);
    const ctx = get2DContext(s);
    ctx.fillStyle = 'rgba(15,23,42,0.24)';
    ctx.fillRect(6, 54, 116, 8);
    // Legs
    ctx.fillStyle = '#3f2a1d';
    ctx.fillRect(14, 42, 8, 16);
    ctx.fillRect(106, 42, 8, 16);
    // Table edge
    ctx.fillStyle = '#5c3c28';
    ctx.fillRect(4, 34, 120, 10);
    // Table surface
    ctx.fillStyle = '#8b5e3c';
    ctx.fillRect(4, 8, 120, 28);
    ctx.fillStyle = '#a4714a';
    ctx.fillRect(6, 10, 116, 24);
    // Center cable tray + notepad + laptop
    ctx.fillStyle = '#334155';
    ctx.fillRect(44, 19, 40, 6);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(20, 15, 12, 9);
    ctx.fillStyle = '#475569';
    ctx.fillRect(92, 14, 16, 10);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(94, 16, 12, 6);
    return s;
  })();

  // Coffee Machine (32x42)
  map.coffee_machine = compilePixelGrid({
    scale: 2,
    palette: {
      S: 'rgba(15,23,42,0.25)',
      D: '#1e293b',
      M: '#475569',
      L: '#94a3b8',
      W: '#f8fafc',
      C: '#6b4226',
      R: '#ef4444',
      G: '#22c55e',
      B: '#78350f',
    },
    grid: [
      '................',
      '..DDDDDDDDDDDD..',
      '.DLLLLLLLLLLLLD.',
      '.DLWWWWWWWWWWLD.',
      '.DLWCCCCCCCCWLD.',
      '.DLWCCCCCCCCWLD.',
      '.DMMMMMMMMMMMMD.',
      '.DMDDDDDDDDDDMD.',
      '.DMD..L..L..DMD.',
      '.DMD..WWWW..DMD.',
      '.DMD..WCCW..DMD.',
      '.DMR..WWWW..GMD.',
      '.DDDDDDDDDDDDDD.',
      '.DBBBBBBBBBBBBD.',
      '.DBBBBBBBBBBBBD.',
      '.DBBBBBBBBBBBBD.',
      '.DBBBBBBBBBBBBD.',
      '..SSSSSSSSSSSS..',
    ],
  });

  // Vending Machine (32x48)
  map.vending_machine = compilePixelGrid({
    scale: 2,
    palette: {
      S: 'rgba(15,23,42,0.28)',
      R: '#b91c1c',
      r: '#ef4444',
      H: '#fca5a5',
      D: '#1e293b',
      G: '#bae6fd',
      Y: '#facc15',
      B: '#3b82f6',
      W: '#f8fafc',
      M: '#475569',
    },
    grid: [
      '..RRRRRRRRRRRR..',
      '.RrrrrrrrrrrrrR.',
      '.RrHHHHHHHHHHrR.',
      '.RrGGGGGGGGMMrR.',
      '.RrGYYGBBGWMMrR.',
      '.RrGGGGGGGGMMrR.',
      '.RrGrrGYYGBMMrR.',
      '.RrGGGGGGGGMMrR.',
      '.RrGBBGrrGYMMrR.',
      '.RrGGGGGGGGMMrR.',
      '.RrGGGGGGGGMMrR.',
      '.RrDDDDDDDDMMrR.',
      '.RrDMMMMMMMDMrR.',
      '.RrDDDDDDDDDDrR.',
      '.RRRRRRRRRRRRRR.',
      '..DDDD....DDDD..',
      '..SSSSSSSSSSSS..',
    ],
  });

  // Water Cooler (32x44)
  map.water_cooler = compilePixelGrid({
    scale: 2,
    palette: {
      S: 'rgba(15,23,42,0.24)',
      B: '#38bdf8',
      b: '#7dd3fc',
      L: '#e0f2fe',
      W: '#f1f5f9',
      G: '#cbd5e1',
      D: '#64748b',
      R: '#ef4444',
      C: '#0284c7',
    },
    grid: [
      '.....BBBBBB.....',
      '....BbbLLbbB....',
      '....BbbbbbbB....',
      '....BbbLLbbB....',
      '....BbbbbbbB....',
      '.....BBBBBB.....',
      '....WWWWWWWW....',
      '....WGGGGGGW....',
      '....WGCRWWGW....',
      '....WWWWWWWW....',
      '....WGGGGGGW....',
      '....WGGGGGGW....',
      '....WGGGGGGW....',
      '....DDDDDDDD....',
      '....SSSSSSSS....',
    ],
  });

  // Kitchen Counter (64x36)
  map.kitchen_counter = (() => {
    const s = createSurface(64, 36);
    const ctx = get2DContext(s);
    ctx.fillStyle = 'rgba(15,23,42,0.22)';
    ctx.fillRect(2, 30, 60, 5);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(2, 4, 60, 14);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(4, 5, 56, 11);
    // Sink basin
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(10, 7, 16, 7);
    ctx.fillStyle = '#475569';
    ctx.fillRect(17, 4, 2, 4);
    // Cabinet front
    ctx.fillStyle = '#64748b';
    ctx.fillRect(2, 18, 60, 14);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(4, 20, 26, 10);
    ctx.fillRect(34, 20, 26, 10);
    ctx.fillStyle = '#334155';
    ctx.fillRect(15, 24, 4, 2);
    ctx.fillRect(45, 24, 4, 2);
    return s;
  })();

  // Sofa (96x38)
  map.sofa = (() => {
    const s = createSurface(96, 38);
    const ctx = get2DContext(s);
    ctx.fillStyle = 'rgba(15,23,42,0.26)';
    ctx.fillRect(4, 31, 88, 6);
    // Backrest
    ctx.fillStyle = '#312e81';
    ctx.fillRect(4, 4, 88, 14);
    ctx.fillStyle = '#4338ca';
    ctx.fillRect(8, 6, 80, 10);
    // Cushions
    ctx.fillStyle = '#4f46e5';
    ctx.fillRect(8, 16, 26, 14);
    ctx.fillRect(35, 16, 26, 14);
    ctx.fillRect(62, 16, 26, 14);
    ctx.fillStyle = '#6366f1';
    ctx.fillRect(10, 17, 22, 10);
    ctx.fillRect(37, 17, 22, 10);
    ctx.fillRect(64, 17, 22, 10);
    // Armrests
    ctx.fillStyle = '#3730a3';
    ctx.fillRect(2, 10, 7, 22);
    ctx.fillRect(87, 10, 7, 22);
    // Front base
    ctx.fillStyle = '#1e1b4b';
    ctx.fillRect(4, 29, 88, 4);
    return s;
  })();

  // Bookshelf (64x48)
  map.bookshelf = (() => {
    const s = createSurface(64, 48);
    const ctx = get2DContext(s);
    ctx.fillStyle = 'rgba(15,23,42,0.28)';
    ctx.fillRect(4, 42, 56, 5);
    ctx.fillStyle = '#5c3a21';
    ctx.fillRect(4, 2, 56, 42);
    ctx.fillStyle = '#7c4d2b';
    ctx.fillRect(6, 4, 52, 36);
    // Shelves
    const shelfY = [13, 24, 35];
    const bookColors = ['#ef4444', '#3b82f6', '#fbbf24', '#10b981', '#a855f7', '#f97316'];
    for (let row = 0; row < shelfY.length; row++) {
      const sy = shelfY[row];
      ctx.fillStyle = '#472c18';
      ctx.fillRect(6, sy - 8, 52, 8);
      for (let bx = 8, i = row; bx < 54; bx += 5, i++) {
        ctx.fillStyle = bookColors[i % bookColors.length];
        const bh = 6 + ((i + row) % 2);
        ctx.fillRect(bx, sy - bh, 4, bh);
      }
      ctx.fillStyle = '#8b5a2b';
      ctx.fillRect(6, sy, 52, 2);
    }
    return s;
  })();

  // Airy open 4-tier shelving rack (32x44) — transparent between tiers
  map.shelf = (() => {
    const s = createSurface(32, 44);
    const ctx = get2DContext(s);
    // Soft light ground shadow
    ctx.fillStyle = 'rgba(15,23,42,0.18)';
    ctx.fillRect(4, 39, 24, 3);
    // Slender 2px slate uprights (no back panel)
    ctx.fillStyle = '#475569';
    ctx.fillRect(4, 6, 2, 35);
    ctx.fillRect(26, 6, 2, 35);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(5, 6, 1, 35);
    ctx.fillRect(26, 6, 1, 35);
    // 4 thin light-oak shelf planks with wide open air gaps
    for (const sy of [6, 15, 24, 33]) {
      ctx.fillStyle = '#e2b47d';
      ctx.fillRect(4, sy, 24, 1);
      ctx.fillStyle = '#b07d48';
      ctx.fillRect(4, sy + 1, 24, 2);
    }
    return s;
  })();

  // Low wooden 2-door storage Cabinet / credenza (64x38)
  map.cabinet = (() => {
    const s = createSurface(64, 38);
    const ctx = get2DContext(s);
    // Ground shadow
    ctx.fillStyle = 'rgba(15,23,42,0.24)';
    ctx.fillRect(4, 33, 56, 4);
    // Short dark-wood legs
    ctx.fillStyle = '#3f2512';
    ctx.fillRect(6, 31, 4, 4);
    ctx.fillRect(54, 31, 4, 4);
    // Main wooden body
    ctx.fillStyle = '#854d27';
    ctx.fillRect(4, 10, 56, 22);
    // Light-oak beveled top
    ctx.fillStyle = '#c89158';
    ctx.fillRect(3, 6, 58, 6);
    ctx.fillStyle = '#dfb27e';
    ctx.fillRect(4, 6, 56, 2);
    // Two recessed doors + center seam
    ctx.fillStyle = '#a66b3a';
    ctx.fillRect(7, 13, 24, 17);
    ctx.fillRect(33, 13, 24, 17);
    ctx.fillStyle = '#5c3317';
    ctx.fillRect(31, 13, 2, 17);
    // Two handles with warm highlight
    ctx.fillStyle = '#334155';
    ctx.fillRect(28, 19, 2, 5);
    ctx.fillRect(34, 19, 2, 5);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(28, 20, 1, 3);
    ctx.fillRect(35, 20, 1, 3);
    return s;
  })();

  // Potted Plant (32x42)
  map.plant = compilePixelGrid({
    scale: 2,
    palette: {
      S: 'rgba(15,23,42,0.24)',
      g: '#15803d',
      G: '#22c55e',
      L: '#86efac',
      P: '#b45309',
      p: '#d97706',
      D: '#78350f',
    },
    grid: [
      '......gggg......',
      '....ggGGGgg.....',
      '...gGGLGGLGg....',
      '..gGGGGGgGGGg...',
      '..gGLGGgGGGLg...',
      '...ggGGGGGgg....',
      '....gGGGGGg.....',
      '.....ggGgg......',
      '......gDg.......',
      '....pppppppp....',
      '....PPPPPPPP....',
      '.....PPPPPP.....',
      '.....PPPPPP.....',
      '.....DDDDDD.....',
      '....SSSSSSSS....',
    ],
  });

  // Whiteboard (64x44)
  map.whiteboard = (() => {
    const s = createSurface(64, 44);
    const ctx = get2DContext(s);
    ctx.fillStyle = 'rgba(15,23,42,0.2)';
    ctx.fillRect(4, 38, 56, 4);
    // Stand legs
    ctx.fillStyle = '#475569';
    ctx.fillRect(10, 30, 4, 10);
    ctx.fillRect(50, 30, 4, 10);
    // Frame
    ctx.fillStyle = '#64748b';
    ctx.fillRect(4, 4, 56, 28);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(7, 7, 50, 22);
    // Sketch lines & sticky notes
    ctx.fillStyle = '#3b82f6';
    ctx.fillRect(11, 11, 18, 2);
    ctx.fillRect(11, 15, 12, 2);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(34, 12, 10, 8);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(47, 10, 7, 7);
    ctx.fillStyle = '#a7f3d0';
    ctx.fillRect(47, 19, 7, 7);
    // Marker tray
    ctx.fillStyle = '#334155';
    ctx.fillRect(14, 30, 36, 3);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(18, 29, 4, 2);
    ctx.fillStyle = '#2563eb';
    ctx.fillRect(24, 29, 4, 2);
    return s;
  })();

  // Jukebox (32x46)
  map.jukebox = compilePixelGrid({
    scale: 2,
    palette: {
      S: 'rgba(15,23,42,0.28)',
      W: '#7c2d12',
      w: '#b45309',
      G: '#facc15',
      N: '#38bdf8',
      P: '#f472b6',
      D: '#1e293b',
      M: '#94a3b8',
    },
    grid: [
      '....GGGGGGGG....',
      '..GGNNNNNNNNGG..',
      '.GNNPPPPPPPPNNG.',
      '.GNPWwwwwwwWPNG.',
      '.GNPWDDDDDDWPNG.',
      '.GNPWDNNNNDWPNG.',
      '.GNPWDPPPPDWPNG.',
      '.GNPWDDDDDDWPNG.',
      '.GwwWMMMMMMWwwG.',
      '.GwwWDDDDDDWwwG.',
      '.GwwWGWGWGWWwwG.',
      '.GwwWDDDDDDWwwG.',
      '.GwwwwwwwwwwwwG.',
      '..WWWWWWWWWWWW..',
      '..SSSSSSSSSSSS..',
    ],
  });

  // Ping-Pong Table (96x64)
  map.ping_pong = (() => {
    const s = createSurface(96, 64);
    const ctx = get2DContext(s);
    ctx.fillStyle = 'rgba(15,23,42,0.26)';
    ctx.fillRect(6, 54, 84, 8);
    // Legs
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(12, 42, 6, 14);
    ctx.fillRect(78, 42, 6, 14);
    // Frame
    ctx.fillStyle = '#064e3b';
    ctx.fillRect(4, 34, 88, 10);
    // Table surface
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(4, 8, 88, 28);
    ctx.fillStyle = '#047857';
    ctx.fillRect(6, 10, 84, 24);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(6, 21, 84, 2);
    // Center net
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(46, 6, 4, 30);
    ctx.fillStyle = '#334155';
    ctx.fillRect(47, 6, 2, 30);
    // Paddles
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(16, 15, 6, 6);
    ctx.fillStyle = '#3b82f6';
    ctx.fillRect(74, 24, 6, 6);
    return s;
  })();

  // Dartboard on stand (32x44)
  map.dartboard = compilePixelGrid({
    scale: 2,
    palette: {
      S: 'rgba(15,23,42,0.25)',
      D: '#1e293b',
      W: '#f8fafc',
      R: '#ef4444',
      G: '#22c55e',
      B: '#0f172a',
      M: '#64748b',
    },
    grid: [
      '....MMMMMMMM....',
      '...MDDDDDDDDM...',
      '..MDWWWWWWWWD...',
      '..MDWRRRRRRWD...',
      '..MDWRGGGGWRD...',
      '..MDWRGRRGWRD...',
      '..MDWRGGGGWRD...',
      '..MDWRRRRRRWD...',
      '..MDWWWWWWWWD...',
      '...MDDDDDDDDM...',
      '.......MM.......',
      '......MMMM......',
      '.....MM..MM.....',
      '....MM....MM....',
      '....SS....SS....',
    ],
  });

  // Reception Desk (96x38)
  map.reception_desk = (() => {
    const s = createSurface(96, 38);
    const ctx = get2DContext(s);
    ctx.fillStyle = 'rgba(15,23,42,0.26)';
    ctx.fillRect(2, 32, 92, 5);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(2, 12, 92, 22);
    ctx.fillStyle = '#334155';
    ctx.fillRect(4, 14, 88, 18);
    // Accent bar
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(10, 20, 76, 3);
    // Top counter
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(2, 4, 92, 10);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(4, 5, 88, 7);
    // Front monitor + bell
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(40, 2, 16, 10);
    ctx.fillStyle = '#60a5fa';
    ctx.fillRect(42, 4, 12, 6);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(68, 7, 5, 4);
    return s;
  })();

  // Lounge Rug (128x96)
  map.rug_lounge = (() => {
    const s = createSurface(128, 96);
    const ctx = get2DContext(s);
    ctx.fillStyle = '#1e3a5f';
    ctx.fillRect(4, 4, 120, 88);
    ctx.fillStyle = '#2b507f';
    ctx.fillRect(10, 10, 108, 76);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(14, 14, 100, 2);
    ctx.fillRect(14, 80, 100, 2);
    ctx.fillRect(14, 14, 2, 68);
    ctx.fillRect(112, 14, 2, 68);
    return s;
  })();

  // Entry Rug (96x64)
  map.rug_entry = (() => {
    const s = createSurface(96, 64);
    const ctx = get2DContext(s);
    ctx.fillStyle = '#7c2d12';
    ctx.fillRect(4, 4, 88, 56);
    ctx.fillStyle = '#9a3412';
    ctx.fillRect(9, 9, 78, 46);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(12, 12, 72, 2);
    ctx.fillRect(12, 50, 72, 2);
    return s;
  })();

  // Cafe Table (32x34)
  map.cafe_table = (() => {
    const s = createSurface(32, 34);
    const ctx = get2DContext(s);
    ctx.fillStyle = 'rgba(15,23,42,0.22)';
    ctx.fillRect(6, 26, 20, 5);
    ctx.fillStyle = '#334155';
    ctx.fillRect(14, 16, 4, 12);
    ctx.fillRect(10, 26, 12, 3);
    ctx.fillStyle = '#b45309';
    ctx.fillRect(4, 6, 24, 12);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(5, 7, 22, 9);
    return s;
  })();

  // Filing Cabinet (32x42)
  map.filing_cabinet = (() => {
    const s = createSurface(32, 42);
    const ctx = get2DContext(s);
    ctx.fillStyle = 'rgba(15,23,42,0.25)';
    ctx.fillRect(6, 35, 20, 5);
    ctx.fillStyle = '#475569';
    ctx.fillRect(6, 6, 20, 30);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(7, 4, 18, 5);
    for (const dy of [11, 20, 28]) {
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(8, dy, 16, 6);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(13, dy + 2, 6, 2);
    }
    return s;
  })();

  // Floor Lamp (32x46)
  map.floor_lamp = (() => {
    const s = createSurface(32, 46);
    const ctx = get2DContext(s);
    ctx.fillStyle = 'rgba(15,23,42,0.24)';
    ctx.fillRect(10, 39, 12, 4);
    ctx.fillStyle = '#334155';
    ctx.fillRect(11, 38, 10, 3);
    ctx.fillRect(15, 16, 2, 23);
    // Warm shade
    ctx.fillStyle = '#d97706';
    ctx.fillRect(8, 4, 16, 12);
    ctx.fillStyle = '#fde68a';
    ctx.fillRect(10, 6, 12, 8);
    ctx.fillStyle = '#fef9c3';
    ctx.fillRect(12, 14, 8, 2);
    return s;
  })();

  return map;
}

function makeDeskSprite(): SpriteSurface {
  const s = createSurface(64, 38);
  const ctx = get2DContext(s);
  ctx.fillStyle = 'rgba(15,23,42,0.25)';
  ctx.fillRect(2, 31, 60, 6);
  // Legs
  ctx.fillStyle = '#334155';
  ctx.fillRect(5, 22, 4, 12);
  ctx.fillRect(55, 22, 4, 12);
  // Front lip
  ctx.fillStyle = '#6b4423';
  ctx.fillRect(2, 20, 60, 5);
  // Desktop surface (clean by default; mat/keyboard/monitor render from DeskCustomization)
  ctx.fillStyle = '#9c6635';
  ctx.fillRect(2, 4, 60, 17);
  ctx.fillStyle = '#b37942';
  ctx.fillRect(4, 6, 56, 13);
  return s;
}

function buildMonitors(): Record<string, SpriteSurface> {
  const styles: MonitorStyle[] = [
    'single',
    'dual',
    'ultrawide',
    'triple',
    'quad',
    'quad_wing',
    'hexa',
    'retro',
  ];
  const map: Record<string, SpriteSurface> = {};

  for (const style of styles) {
    for (const lit of [false, true]) {
      const s = createSurface(48, 26);
      const ctx = get2DContext(s);
      const screenBg = lit ? '#0f172a' : '#1e293b';
      const glow = lit ? '#38bdf8' : '#334155';

      const drawScreen = (
        x: number,
        y: number,
        w: number,
        h: number,
        accentA: string,
        accentB: string
      ) => {
        ctx.fillStyle = '#475569';
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = screenBg;
        ctx.fillRect(x + 1, y + 1, Math.max(1, w - 2), Math.max(1, h - 2));
        if (lit) {
          ctx.fillStyle = accentA;
          ctx.fillRect(x + 2, y + 2, Math.max(1, w - 5), 2);
          if (h >= 9) {
            ctx.fillStyle = accentB;
            ctx.fillRect(x + 2, y + 5, Math.max(1, w - 7), 2);
          }
          if (h >= 14) {
            ctx.fillStyle = accentA;
            ctx.fillRect(x + 2, y + 8, Math.max(1, w - 6), 2);
            ctx.fillStyle = '#94a3b8';
            ctx.fillRect(x + 2, y + 11, Math.max(1, w - 5), 1);
            ctx.fillStyle = accentB;
            ctx.fillRect(x + 2, y + 13, Math.max(1, w - 8), 2);
          }
        }
      };

      if (style === 'single') {
        ctx.save();
        ctx.translate(6, 6);
        ctx.fillStyle = '#334155';
        ctx.fillRect(15, 13, 6, 4);
        ctx.fillRect(12, 16, 12, 2);
        ctx.fillStyle = '#475569';
        ctx.fillRect(8, 2, 20, 12);
        ctx.fillStyle = screenBg;
        ctx.fillRect(10, 4, 16, 8);
        if (lit) {
          ctx.fillStyle = glow;
          ctx.fillRect(11, 5, 10, 2);
          ctx.fillStyle = '#34d399';
          ctx.fillRect(11, 8, 7, 2);
        }
        ctx.restore();
      } else if (style === 'dual') {
        ctx.save();
        ctx.translate(6, 6);
        ctx.fillStyle = '#334155';
        ctx.fillRect(8, 13, 4, 4);
        ctx.fillRect(24, 13, 4, 4);
        ctx.fillRect(6, 16, 24, 2);
        ctx.fillStyle = '#475569';
        ctx.fillRect(2, 2, 15, 12);
        ctx.fillRect(19, 2, 15, 12);
        ctx.fillStyle = screenBg;
        ctx.fillRect(4, 4, 11, 8);
        ctx.fillRect(21, 4, 11, 8);
        if (lit) {
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(5, 5, 8, 2);
          ctx.fillStyle = '#a78bfa';
          ctx.fillRect(5, 8, 6, 2);
          ctx.fillStyle = '#34d399';
          ctx.fillRect(22, 5, 8, 2);
          ctx.fillStyle = '#fbbf24';
          ctx.fillRect(22, 8, 5, 2);
        }
        ctx.restore();
      } else if (style === 'ultrawide') {
        ctx.save();
        ctx.translate(6, 6);
        ctx.fillStyle = '#334155';
        ctx.fillRect(15, 13, 6, 4);
        ctx.fillRect(10, 16, 16, 2);
        ctx.fillStyle = '#475569';
        ctx.fillRect(2, 3, 32, 11);
        ctx.fillStyle = screenBg;
        ctx.fillRect(4, 5, 28, 7);
        if (lit) {
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(6, 6, 12, 2);
          ctx.fillStyle = '#f472b6';
          ctx.fillRect(20, 6, 10, 2);
          ctx.fillStyle = '#34d399';
          ctx.fillRect(6, 9, 18, 2);
        }
        ctx.restore();
      } else if (style === 'triple') {
        // Wide triple-arm stand
        ctx.fillStyle = '#334155';
        ctx.fillRect(10, 19, 28, 2);
        ctx.fillRect(22, 17, 4, 6);
        ctx.fillRect(15, 22, 18, 2);
        // 3-screen curved wraparound
        drawScreen(1, 10, 14, 10, '#38bdf8', '#22d3ee');
        drawScreen(17, 8, 14, 11, '#a78bfa', '#f472b6');
        drawScreen(33, 10, 14, 10, '#34d399', '#fbbf24');
      } else if (style === 'quad') {
        // Heavy central dual-pole stand
        ctx.fillStyle = '#334155';
        ctx.fillRect(17, 5, 2, 18);
        ctx.fillRect(29, 5, 2, 18);
        ctx.fillRect(12, 22, 24, 2);
        // 2x2 stacked wall
        drawScreen(7, 1, 16, 10, '#f472b6', '#a78bfa');
        drawScreen(25, 1, 16, 10, '#fbbf24', '#f97316');
        drawScreen(7, 12, 16, 10, '#38bdf8', '#22d3ee');
        drawScreen(25, 12, 16, 10, '#34d399', '#4ade80');
      } else if (style === 'quad_wing') {
        // Wide wing arm + center mast
        ctx.fillStyle = '#334155';
        ctx.fillRect(6, 13, 36, 2);
        ctx.fillRect(22, 6, 4, 17);
        ctx.fillRect(14, 22, 20, 2);
        // Tall vertical portrait wings + stacked center pair
        drawScreen(2, 4, 9, 17, '#a78bfa', '#38bdf8');
        drawScreen(13, 2, 22, 9, '#34d399', '#fbbf24');
        drawScreen(13, 12, 22, 9, '#38bdf8', '#22d3ee');
        drawScreen(37, 4, 9, 17, '#f472b6', '#fbbf24');
      } else if (style === 'hexa') {
        // Heavy steel command rigging + RGB underglow bar
        ctx.fillStyle = '#334155';
        ctx.fillRect(10, 4, 3, 19);
        ctx.fillRect(35, 4, 3, 19);
        ctx.fillRect(4, 11, 40, 2);
        ctx.fillRect(8, 22, 32, 2);
        if (lit) {
          ctx.fillStyle = '#ec4899';
          ctx.fillRect(8, 23, 11, 1);
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(19, 23, 11, 1);
          ctx.fillStyle = '#34d399';
          ctx.fillRect(30, 23, 10, 1);
        }
        // Full 3x2 6-screen command wall
        drawScreen(1, 2, 14, 9, '#fbbf24', '#f97316');
        drawScreen(17, 1, 14, 10, '#a78bfa', '#f472b6');
        drawScreen(33, 2, 14, 9, '#22d3ee', '#38bdf8');
        drawScreen(1, 12, 14, 9, '#38bdf8', '#60a5fa');
        drawScreen(17, 12, 14, 9, '#34d399', '#4ade80');
        drawScreen(33, 12, 14, 9, '#f472b6', '#fb7185');
      } else {
        // retro CRT
        ctx.save();
        ctx.translate(6, 6);
        ctx.fillStyle = '#d6d3d1';
        ctx.fillRect(8, 1, 20, 15);
        ctx.fillStyle = '#a8a29e';
        ctx.fillRect(11, 15, 14, 3);
        ctx.fillStyle = lit ? '#052e16' : '#1c1917';
        ctx.fillRect(10, 3, 16, 10);
        if (lit) {
          ctx.fillStyle = '#4ade80';
          ctx.fillRect(12, 5, 9, 2);
          ctx.fillRect(12, 8, 6, 2);
        }
        ctx.restore();
      }
      map[`${style}_${lit ? 'on' : 'off'}`] = s;
    }
  }

  return map;
}

function buildDeskProps() {
  const lamps: Record<LampStyle, SpriteSurface | null> = {
    none: null,
    warm: compilePixelGrid({
      palette: { D: '#475569', Y: '#fbbf24', L: '#fef08a' },
      grid: ['..YYYY..', '.YLLLLy.'.replace('y', 'Y'), '.YYYYYY.', '....D...', '....D...', '..DDDD..'],
    }),
    green: compilePixelGrid({
      palette: { D: '#78350f', G: '#16a34a', L: '#86efac' },
      grid: ['..GGGG..', '.GLLLLG.', '.GGGGGG.', '....D...', '....D...', '..DDDD..'],
    }),
    neon: compilePixelGrid({
      palette: { D: '#334155', N: '#ec4899', L: '#fbcfe8' },
      grid: ['..NNNN..', '.NLLLLN.', '..NNNN..', '....D...', '....D...', '..DDDD..'],
    }),
  };

  const deskPlants: Record<DeskPlantStyle, SpriteSurface | null> = {
    none: null,
    succulent: compilePixelGrid({
      palette: { G: '#10b981', L: '#6ee7b7', P: '#d97706', D: '#92400e' },
      grid: ['..LGGL..', '.GLLLLG.', '.GGGGGG.', '..PPPP..', '..DDDD..'],
    }),
    bonsai: compilePixelGrid({
      palette: { G: '#15803d', L: '#4ade80', T: '#78350f', P: '#334155' },
      grid: ['.GGGLLL.', 'GGGGGGGG', '..TT....', '...TT...', '.PPPPPP.'],
    }),
    cactus: compilePixelGrid({
      palette: { G: '#22c55e', L: '#bbf7d0', P: '#b45309' },
      grid: ['...GG...', '.G.GL.G.', '.GGGGGG.', '..GGGG..', '..PPPP..'],
    }),
  };

  const mugs: Record<MugStyle, SpriteSurface | null> = {
    none: null,
    coffee: compilePixelGrid({
      palette: { W: '#f8fafc', C: '#6b4226' },
      grid: ['.CCCC.', '.WWWW.', '.WWWWW', '.WWWW.'],
    }),
    tea: compilePixelGrid({
      palette: { W: '#fca5a5', C: '#b45309' },
      grid: ['.CCCC.', '.WWWW.', '.WWWWW', '.WWWW.'],
    }),
    matcha: compilePixelGrid({
      palette: { W: '#e2e8f0', C: '#4ade80' },
      grid: ['.CCCC.', '.WWWW.', '.WWWWW', '.WWWW.'],
    }),
  };

  const plushies: Record<PlushieStyle, SpriteSurface | null> = {
    none: null,
    duck: compilePixelGrid({
      palette: { Y: '#facc15', O: '#f97316', B: '#0f172a' },
      grid: ['..YYY..', '.YBYYO.', '.YYYY..', 'YYYYYY.', '.YYYY..'],
    }),
    cat: compilePixelGrid({
      palette: { W: '#f8fafc', P: '#f472b6', B: '#0f172a' },
      grid: ['.W...W.', '.WWWWW.', '.WBWBW.', '.WWPWW.', '.WWWWW.'],
    }),
    sprout: compilePixelGrid({
      palette: { G: '#22c55e', L: '#86efac', B: '#0f172a' },
      grid: ['.LL.LL.', '...G...', '.GGGGG.', 'GGBGBGG', '.GGGGG.'],
    }),
  };

  const heldItems: Record<Exclude<HeldItem, 'none'>, SpriteSurface> = {
    coffee: compilePixelGrid({
      palette: { W: '#f8fafc', L: '#cbd5e1', C: '#92400e' },
      grid: ['.LLL.', '.CCC.', '.WWW.', '.WWW.'],
    }),
    soda: compilePixelGrid({
      palette: { R: '#ef4444', W: '#f8fafc', S: '#94a3b8' },
      grid: ['.SSS.', '.RRR.', '.RWR.', '.RRR.'],
    }),
    water: compilePixelGrid({
      palette: { B: '#38bdf8', L: '#e0f2fe' },
      grid: ['.LLL.', '.BLB.', '.BBB.', '.BBB.'],
    }),
  };

  return { lamps, deskPlants, mugs, plushies, heldItems };
}

export function getOfficeSpriteAtlas(): OfficeSpriteAtlas {
  if (cachedAtlas) return cachedAtlas;
  const chairs = buildChairLayers();
  const props = buildDeskProps();
  cachedAtlas = {
    tiles: buildTiles(),
    chairSeat: chairs.seats,
    chairBack: chairs.backs,
    furniture: buildFurniture(),
    monitors: buildMonitors(),
    ...props,
  };
  return cachedAtlas;
}

const autoWallSpriteCache = new Map<string, SpriteSurface>();

export function getAutoWallSprite(family: AutoWallFamily, mask: number): SpriteSurface {
  const key = `${family}:${mask}`;
  const hit = autoWallSpriteCache.get(key);
  if (hit) return hit;

  const s = createSurface(32, 32);
  const ctx = get2DContext(s);
  ctx.fillStyle = '#d3d7df';
  ctx.fillRect(0, 0, 32, 32);

  const N = (mask & 1) !== 0;
  const E = (mask & 2) !== 0;
  const S = (mask & 4) !== 0;
  const W = (mask & 8) !== 0;

  const drawArms = (x0: number, thick: number, color: string, ext = 0) => {
    ctx.fillStyle = color;
    const mid = x0 + Math.floor(thick / 2);
    ctx.fillRect(x0 - ext, x0 - ext, thick + ext * 2, thick + ext * 2);
    if (N) ctx.fillRect(x0, 0, thick, mid + 1);
    if (S) ctx.fillRect(x0, mid, thick, 32 - mid);
    if (W) ctx.fillRect(0, x0, mid + 1, thick);
    if (E) ctx.fillRect(mid, x0, 32 - mid, thick);
  };

  if (family === 'glass') {
    const isStraightH = !N && !S && E && W;
    const isStraightV = N && S && !E && !W;
    const isJunction = (N || S) && (E || W);
    const isEndCap = !isStraightH && !isStraightV && !isJunction;

    // Soft floor shadow
    ctx.fillStyle = 'rgba(15,23,42,0.18)';
    if (isStraightH) {
      ctx.fillRect(0, 21, 32, 4);
    } else if (isStraightV) {
      ctx.fillRect(21, 0, 4, 32);
    } else {
      ctx.fillRect(11, 15, 14, 10);
      if (W) ctx.fillRect(0, 21, 16, 4);
      if (E) ctx.fillRect(16, 21, 16, 4);
      if (N) ctx.fillRect(21, 0, 4, 16);
      if (S) ctx.fillRect(21, 16, 4, 16);
    }

    if (isStraightH) {
      // Seamless horizontal glass sheet (edge-to-edge, no middle post)
      ctx.fillStyle = '#334155';
      ctx.fillRect(0, 11, 32, 10);
      ctx.fillStyle = '#7dd3fc';
      ctx.fillRect(0, 13, 32, 6);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(0, 13, 32, 3);
      ctx.fillStyle = '#f0f9ff';
      ctx.fillRect(10, 14, 3, 2);
      ctx.fillRect(12, 16, 2, 1);
    } else if (isStraightV) {
      // Seamless vertical glass sheet (edge-to-edge, no middle post)
      ctx.fillStyle = '#334155';
      ctx.fillRect(11, 0, 10, 32);
      ctx.fillStyle = '#7dd3fc';
      ctx.fillRect(13, 0, 6, 32);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(13, 0, 3, 32);
      ctx.fillStyle = '#f0f9ff';
      ctx.fillRect(14, 10, 2, 3);
      ctx.fillRect(16, 12, 1, 2);
    } else {
      // Outer aluminum frame (10px thick, centered 11..21)
      drawArms(11, 10, '#334155');
      // Cyan glass core (6px thick)
      drawArms(13, 6, '#7dd3fc');
      // Upper light tint
      drawArms(13, 3, '#bae6fd');

      // Glint streaks along connected arms
      ctx.fillStyle = '#f0f9ff';
      if (W) {
        ctx.fillRect(4, 14, 3, 2);
        ctx.fillRect(6, 16, 2, 1);
      }
      if (E) {
        ctx.fillRect(24, 14, 3, 2);
        ctx.fillRect(26, 16, 2, 1);
      }
      if (N) {
        ctx.fillRect(14, 4, 2, 3);
        ctx.fillRect(16, 6, 1, 2);
      }
      if (S) {
        ctx.fillRect(14, 24, 2, 3);
        ctx.fillRect(16, 26, 1, 2);
      }

      if (isJunction) {
        // Slim aluminum corner/intersection post
        ctx.fillStyle = '#475569';
        ctx.fillRect(12, 12, 8, 8);
        ctx.fillStyle = '#64748b';
        ctx.fillRect(13, 13, 6, 6);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(13, 13, 6, 2);
      } else if (isEndCap) {
        // Slim 3px aluminum end-cap at doorway edge
        ctx.fillStyle = '#475569';
        if (N || S) {
          ctx.fillRect(11, 14, 10, 3);
          ctx.fillStyle = '#cbd5e1';
          ctx.fillRect(12, 14, 8, 1);
        } else {
          ctx.fillRect(14, 11, 3, 10);
          ctx.fillStyle = '#cbd5e1';
          ctx.fillRect(14, 12, 1, 8);
        }
      }
    }
  } else if (family === 'divider_blue') {
    drawArms(11, 10, '#1e40af');
    drawArms(13, 6, '#3b82f6');
    drawArms(15, 2, '#60a5fa');
    ctx.fillStyle = '#172554';
    ctx.fillRect(12, 12, 8, 8);
    ctx.fillStyle = '#3b82f6';
    ctx.fillRect(13, 13, 6, 6);
    ctx.fillStyle = '#60a5fa';
    ctx.fillRect(13, 13, 6, 2);
  } else if (family === 'divider_amber') {
    drawArms(11, 10, '#b45309');
    drawArms(13, 6, '#f59e0b');
    drawArms(15, 2, '#fcd34d');
    ctx.fillStyle = '#78350f';
    ctx.fillRect(12, 12, 8, 8);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(13, 13, 6, 6);
    ctx.fillStyle = '#fcd34d';
    ctx.fillRect(13, 13, 6, 2);
  } else {
    // wall_side auto-junction
    drawArms(10, 12, '#2b3642');
    drawArms(12, 8, '#485869');
    drawArms(14, 4, '#697b8e');
    ctx.fillStyle = '#3a4756';
    ctx.fillRect(11, 11, 10, 10);
    ctx.fillStyle = '#697b8e';
    ctx.fillRect(12, 12, 8, 8);
  }

  autoWallSpriteCache.set(key, s);
  return s;
}
