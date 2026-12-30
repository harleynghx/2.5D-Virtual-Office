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
import { createSignboardThumbSurface } from './signboardRenderer';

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
    empty: makeTile(() => {
      // Completely empty space (nothing rendered)
    }),

    void: makeTile(() => {
      // Transparent atrium opening cut through the 2nd floor mezzanine
    }),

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

    floor_rooftop_deck: makeTile((ctx) => {
      // Warm cedar rooftop deck planks
      ctx.fillStyle = '#976139';
      ctx.fillRect(0, 0, 32, 32);
      const planks = [
        { y: 0, col: '#a86f44', hi: '#bb8256' },
        { y: 8, col: '#b37a4e', hi: '#c58c60' },
        { y: 16, col: '#9e673e', hi: '#b1794e' },
        { y: 24, col: '#aa7247', hi: '#bc8459' },
      ];
      for (const p of planks) {
        ctx.fillStyle = p.col;
        ctx.fillRect(0, p.y, 32, 7);
        ctx.fillStyle = p.hi;
        ctx.fillRect(0, p.y, 32, 1);
        // Recessed drainage groove
        ctx.fillStyle = '#6c4223';
        ctx.fillRect(0, p.y + 7, 32, 1);
      }
      // Staggered plank butt seams + tiny nail dots
      const seams = [
        [6, 0],
        [21, 8],
        [12, 16],
        [27, 24],
      ];
      for (const [sx, sy] of seams) {
        ctx.fillStyle = '#6c4223';
        ctx.fillRect(sx, sy, 1, 7);
        ctx.fillStyle = '#5c371c';
        ctx.fillRect(sx - 2, sy + 2, 1, 1);
        ctx.fillRect(sx - 2, sy + 5, 1, 1);
        ctx.fillRect(sx + 2, sy + 2, 1, 1);
        ctx.fillRect(sx + 2, sy + 5, 1, 1);
      }
    }),

    floor_rooftop_turf: makeTile((ctx) => {
      // Mowed rooftop garden turf with subtle directional stripes & blades
      ctx.fillStyle = '#4a8844';
      ctx.fillRect(0, 0, 32, 32);
      ctx.fillStyle = '#55964e';
      ctx.fillRect(0, 0, 16, 32);
      ctx.fillStyle = '#66aa5b';
      const tuftsLight = [
        [2, 3], [9, 6], [13, 14], [4, 21], [11, 27],
        [19, 4], [26, 9], [22, 18], [29, 25], [17, 28],
      ];
      for (const [gx, gy] of tuftsLight) {
        ctx.fillRect(gx, gy, 2, 1);
        ctx.fillRect(gx, gy - 1, 1, 1);
      }
      ctx.fillStyle = '#3b6f36';
      const tuftsDark = [
        [6, 11], [1, 17], [12, 23], [24, 2], [18, 13], [28, 19], [21, 29],
      ];
      for (const [gx, gy] of tuftsDark) {
        ctx.fillRect(gx, gy, 2, 1);
      }
    }),

    floor_rooftop_concrete: makeTile((ctx) => {
      // Clean architectural light-slate stone paver slabs
      ctx.fillStyle = '#8b95a3';
      ctx.fillRect(0, 0, 32, 32);
      const slabs = [
        { x: 1, y: 1, w: 14, h: 14, c: '#b7c0ca' },
        { x: 17, y: 1, w: 14, h: 14, c: '#adb6c1' },
        { x: 1, y: 17, w: 14, h: 14, c: '#afb8c3' },
        { x: 17, y: 17, w: 14, h: 14, c: '#bac2cc' },
      ];
      for (const s of slabs) {
        ctx.fillStyle = s.c;
        ctx.fillRect(s.x, s.y, s.w, s.h);
        ctx.fillStyle = '#cad2db';
        ctx.fillRect(s.x, s.y, s.w, 1);
        ctx.fillRect(s.x, s.y, 1, s.h);
        ctx.fillStyle = '#9aa3b0';
        ctx.fillRect(s.x, s.y + s.h - 1, s.w, 1);
      }
      // Subtle mineral fleck
      ctx.fillStyle = '#9ea7b4';
      ctx.fillRect(5, 6, 2, 1);
      ctx.fillRect(23, 9, 1, 2);
      ctx.fillRect(9, 24, 2, 1);
      ctx.fillRect(24, 22, 2, 1);
    }),

    floor_arcade: makeTile((ctx) => {
      // Deep midnight-indigo retro arcade carpet with subtle synthwave pixel confetti
      ctx.fillStyle = '#171b33';
      ctx.fillRect(0, 0, 32, 32);
      ctx.fillStyle = '#1e2442';
      for (let y = 0; y < 32; y += 8) {
        ctx.fillRect(0, y, 32, 1);
        ctx.fillRect(y, 0, 1, 32);
      }
      ctx.fillStyle = '#252c52';
      ctx.fillRect(4, 4, 2, 2);
      ctx.fillRect(20, 4, 2, 2);
      ctx.fillRect(12, 20, 2, 2);
      ctx.fillRect(28, 20, 2, 2);
      // Sparse crisp arcade carpet specks
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(6, 12, 2, 1);
      ctx.fillRect(25, 27, 1, 2);
      ctx.fillStyle = '#e879f9';
      ctx.fillRect(22, 6, 2, 1);
      ctx.fillRect(11, 26, 2, 1);
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(15, 14, 1, 1);
      ctx.fillRect(27, 15, 1, 1);
    }),

    floor_gym: makeTile((ctx) => {
      // Dark slate-charcoal interlocking rubber gym mat
      ctx.fillStyle = '#1f2633';
      ctx.fillRect(0, 0, 32, 32);
      // Alternating subtle vulcanized tile panels
      ctx.fillStyle = '#252e3d';
      ctx.fillRect(1, 1, 14, 14);
      ctx.fillRect(17, 17, 14, 14);
      ctx.fillStyle = '#212a38';
      ctx.fillRect(17, 1, 14, 14);
      ctx.fillRect(1, 17, 14, 14);
      // Recessed matte tile seams + crisp muted cyan-slate bevel
      ctx.fillStyle = '#151b24';
      ctx.fillRect(0, 15, 32, 2);
      ctx.fillRect(15, 0, 2, 32);
      ctx.fillRect(0, 31, 32, 1);
      ctx.fillRect(31, 0, 1, 32);
      ctx.fillStyle = '#2f3d52';
      ctx.fillRect(1, 1, 14, 1);
      ctx.fillRect(17, 1, 14, 1);
      ctx.fillRect(1, 17, 14, 1);
      ctx.fillRect(17, 17, 14, 1);
      // Faint muted cyan seam accent & subtle track dashes
      ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.fillRect(4, 7, 6, 1);
      ctx.fillRect(21, 7, 6, 1);
      ctx.fillRect(4, 23, 6, 1);
      ctx.fillRect(21, 23, 6, 1);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
      ctx.fillRect(0, 16, 32, 1);
      // Recycled rubber crumb speckles
      ctx.fillStyle = '#334155';
      const lightSpecks: [number, number][] = [
        [3, 4], [11, 5], [7, 11], [20, 3], [28, 10], [24, 13],
        [5, 20], [12, 27], [2, 28], [19, 21], [26, 26], [29, 19],
      ];
      for (const [sx, sy] of lightSpecks) {
        ctx.fillRect(sx, sy, 1, 1);
      }
      ctx.fillStyle = '#141923';
      const darkSpecks: [number, number][] = [
        [8, 3], [4, 12], [13, 9], [22, 6], [27, 4], [18, 12],
        [9, 19], [3, 25], [13, 22], [23, 20], [28, 28], [20, 29],
      ];
      for (const [sx, sy] of darkSpecks) {
        ctx.fillRect(sx, sy, 1, 1);
      }
    }),

    floor_void: makeTile(() => {
      // Fully transparent so renderer draws lighting-aware sky/sunset/stars backdrop
    }),

    railing: makeTile((ctx) => {
      // Transparent background — glass & brushed aluminum horizontal balustrade
      ctx.fillStyle = 'rgba(15, 23, 42, 0.2)';
      ctx.fillRect(0, 25, 32, 3);
      // Bottom curb rail
      ctx.fillStyle = '#334155';
      ctx.fillRect(0, 22, 32, 3);
      // Tinted translucent glass pane
      ctx.fillStyle = 'rgba(125, 211, 252, 0.42)';
      ctx.fillRect(0, 10, 32, 12);
      // Specular glass sheen
      ctx.fillStyle = 'rgba(240, 249, 255, 0.65)';
      ctx.fillRect(5, 12, 3, 2);
      ctx.fillRect(4, 14, 3, 2);
      ctx.fillRect(22, 13, 2, 2);
      ctx.fillRect(21, 15, 2, 2);
      // Sleek aluminum vertical posts
      ctx.fillStyle = '#475569';
      ctx.fillRect(0, 8, 2, 17);
      ctx.fillRect(15, 8, 2, 17);
      ctx.fillRect(30, 8, 2, 17);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(0, 8, 1, 16);
      ctx.fillRect(15, 8, 1, 16);
      ctx.fillRect(30, 8, 1, 16);
      // Top brushed handrail
      ctx.fillStyle = '#64748b';
      ctx.fillRect(0, 7, 32, 3);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(0, 7, 32, 1);
    }),

    railing_v: makeTile((ctx) => {
      // Transparent background — glass & brushed aluminum vertical balustrade
      ctx.fillStyle = 'rgba(15, 23, 42, 0.18)';
      ctx.fillRect(21, 0, 3, 32);
      // Outer glass body
      ctx.fillStyle = '#334155';
      ctx.fillRect(12, 0, 9, 32);
      ctx.clearRect(13, 0, 7, 32);
      ctx.fillStyle = 'rgba(125, 211, 252, 0.42)';
      ctx.fillRect(13, 0, 7, 32);
      // Specular glass sheen streaks
      ctx.fillStyle = 'rgba(240, 249, 255, 0.62)';
      ctx.fillRect(14, 5, 2, 3);
      ctx.fillRect(15, 8, 2, 2);
      ctx.fillRect(14, 21, 2, 3);
      ctx.fillRect(15, 24, 2, 2);
      // Steel posts
      ctx.fillStyle = '#475569';
      ctx.fillRect(11, 0, 10, 2);
      ctx.fillRect(11, 15, 10, 2);
      ctx.fillRect(11, 30, 10, 2);
      // Top rail edge
      ctx.fillStyle = '#64748b';
      ctx.fillRect(11, 0, 3, 32);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(11, 0, 1, 32);
    }),

    wall_arcade: makeTile((ctx) => {
      ctx.fillStyle = '#130f26';
      ctx.fillRect(0, 0, 32, 32);
      // Upper indigo acoustic wall panel
      ctx.fillStyle = '#221a45';
      ctx.fillRect(0, 0, 32, 20);
      ctx.fillStyle = '#2d225c';
      ctx.fillRect(2, 2, 28, 12);
      // Top cyan neon accent bar
      ctx.fillStyle = '#0891b2';
      ctx.fillRect(0, 5, 32, 3);
      ctx.fillStyle = '#22d3ee';
      ctx.fillRect(0, 6, 32, 1);
      // Mid magenta neon trim strip
      ctx.fillStyle = '#a21caf';
      ctx.fillRect(0, 18, 32, 3);
      ctx.fillStyle = '#f0abfc';
      ctx.fillRect(0, 19, 32, 1);
      // Recessed dark lower panel
      ctx.fillStyle = '#191333';
      ctx.fillRect(0, 21, 32, 8);
      ctx.fillStyle = '#261d4a';
      ctx.fillRect(3, 23, 11, 4);
      ctx.fillRect(18, 23, 11, 4);
      // Baseboard
      ctx.fillStyle = '#0c091a';
      ctx.fillRect(0, 29, 32, 3);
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

const MAX_CHAIR_SPRITE_CACHE = 64;

function renderChairSpritePair(
  color: string,
  dir: Direction
): { seat: SpriteSurface; back: SpriteSurface } {
  const dark = shadeHex(color, 0.72);
  const light = shadeHex(color, 1.18);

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

  return { seat, back };
}

function buildChairLayers(): {
  seats: Map<string, SpriteSurface>;
  backs: Map<string, SpriteSurface>;
} {
  const seats = new Map<string, SpriteSurface>();
  const backs = new Map<string, SpriteSurface>();
  const colors = ['#1f242d', '#3b82f6', '#475569', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6'];
  const dirs: Direction[] = ['up', 'down', 'left', 'right'];

  for (const color of colors) {
    for (const dir of dirs) {
      const key = `${color}_${dir}`;
      const { seat, back } = renderChairSpritePair(color, dir);
      seats.set(key, seat);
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
  const cachedSeat = atlas.chairSeat.get(key);
  const cachedBack = atlas.chairBack.get(key);
  if (cachedSeat && cachedBack) {
    // Promote in LRU order
    atlas.chairSeat.delete(key);
    atlas.chairSeat.set(key, cachedSeat);
    atlas.chairBack.delete(key);
    atlas.chairBack.set(key, cachedBack);
    return { seat: cachedSeat, back: cachedBack };
  }

  // Dynamically bake custom chair color using the exact default chair geometry
  const { seat, back } = renderChairSpritePair(color, dir);

  while (atlas.chairSeat.size >= MAX_CHAIR_SPRITE_CACHE) {
    const oldestKey = atlas.chairSeat.keys().next().value;
    if (!oldestKey) break;
    atlas.chairSeat.delete(oldestKey);
    atlas.chairBack.delete(oldestKey);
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

  map.signboard = createSignboardThumbSurface();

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

  // Atrium Tree Bench centerpiece (96x144, 3x3 tile footprint + 48px overhead headroom)
  map.atrium_tree = (() => {
    const s = createSurface(96, 144);
    const ctx = get2DContext(s);
    const cx = 48;
    const benchCy = 109;

    // Smooth walnut ellipse with soft linear gradient + gentle curved grain ribbons
    const drawSmoothWalnutEllipse = (
      ex: number,
      ey: number,
      rx: number,
      ry: number,
      phase = 0
    ) => {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(ex, ey, rx, ry, 0, 0, Math.PI * 2);
      ctx.clip();

      const grad = ctx.createLinearGradient(ex - rx, ey - ry * 0.4, ex + rx, ey + ry * 0.6);
      grad.addColorStop(0, '#70482b');
      grad.addColorStop(0.28, '#966844');
      grad.addColorStop(0.55, '#b5875f');
      grad.addColorStop(0.78, '#8d5e3c');
      grad.addColorStop(1, '#684226');
      ctx.fillStyle = grad;
      ctx.fillRect(ex - rx, ey - ry, rx * 2, ry * 2);

      // Soft low-contrast wood grain ribbons
      ctx.lineCap = 'round';
      for (let i = -2; i <= 2; i++) {
        const yOff = ey + i * (ry * 0.34);
        const wave = Math.sin(phase + i * 1.1) * (ry * 0.22);
        ctx.strokeStyle = i % 2 === 0 ? 'rgba(68, 38, 18, 0.20)' : 'rgba(232, 195, 152, 0.18)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(ex - rx - 2, yOff + wave);
        ctx.bezierCurveTo(
          ex - rx * 0.35,
          yOff - wave * 0.9,
          ex + rx * 0.35,
          yOff + wave * 1.1,
          ex + rx + 2,
          yOff - wave * 0.5
        );
        ctx.stroke();
      }
      ctx.restore();
    };

    const drawStool = (
      sx: number,
      sy: number,
      armAnchorX: number,
      armAnchorY: number,
      phase: number
    ) => {
      // Soft shadow beneath stool
      ctx.fillStyle = 'rgba(15, 23, 42, 0.20)';
      ctx.beginPath();
      ctx.ellipse(sx, sy + 9, 9, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Sleek matte-black steel L-arm connecting bench underside to stool center
      const elbowY = sy + 7.5;
      ctx.strokeStyle = '#151920';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(armAnchorX, armAnchorY);
      ctx.lineTo(armAnchorX, elbowY);
      ctx.lineTo(sx, elbowY);
      ctx.lineTo(sx, sy + 1.5);
      ctx.stroke();

      ctx.strokeStyle = '#343d4a';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(armAnchorX - 0.7, armAnchorY);
      ctx.lineTo(armAnchorX - 0.7, elbowY - 0.7);
      ctx.lineTo(sx - 0.7, elbowY - 0.7);
      ctx.lineTo(sx - 0.7, sy + 1.5);
      ctx.stroke();

      // Wooden rim thickness
      ctx.fillStyle = '#4e311d';
      ctx.beginPath();
      ctx.ellipse(sx, sy + 2.4, 8.2, 4.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#684228';
      ctx.beginPath();
      ctx.ellipse(sx, sy + 1.2, 8.2, 4.8, 0, 0, Math.PI * 2);
      ctx.fill();

      // Smooth walnut seat top
      drawSmoothWalnutEllipse(sx, sy, 8.2, 4.8, phase);

      // Subtle rim highlight
      ctx.strokeStyle = 'rgba(235, 204, 168, 0.30)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.ellipse(sx, sy, 7.9, 4.5, 0, Math.PI, Math.PI * 2);
      ctx.stroke();
    };

    // 1. Wide soft ground shadow covering entire bench + 6 stools
    ctx.fillStyle = 'rgba(15, 23, 42, 0.24)';
    ctx.beginPath();
    ctx.ellipse(cx, 113, 46, 26, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
    ctx.beginPath();
    ctx.ellipse(cx, 115, 42, 23, 0, 0, Math.PI * 2);
    ctx.fill();

    // 2. Rear pair of cantilevered stools
    drawStool(15, 97, 27, 104, 0.7);
    drawStool(81, 97, 69, 104, 2.2);

    // 3. Recessed matte concrete plinth beneath circular bench
    ctx.fillStyle = '#3a3f46';
    ctx.beginPath();
    ctx.ellipse(cx, 117.5, 24, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4c525a';
    ctx.fillRect(cx - 24, 111.5, 48, 6.5);

    // 4. Wide circular smooth walnut bench (rx=31, ry=17.5)
    ctx.fillStyle = '#4e311d';
    ctx.beginPath();
    ctx.ellipse(cx, benchCy + 4, 31, 17.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6e482b';
    ctx.beginPath();
    ctx.ellipse(cx, benchCy + 1.8, 31, 17.5, 0, 0, Math.PI * 2);
    ctx.fill();
    drawSmoothWalnutEllipse(cx, benchCy, 31, 17.5, 0.25);

    ctx.strokeStyle = 'rgba(235, 204, 168, 0.28)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.ellipse(cx, benchCy, 30.6, 17.1, 0, Math.PI * 0.95, Math.PI * 2.05);
    ctx.stroke();

    // 5. Side & front pairs of cantilevered stools
    drawStool(11, 108, 21, 114, 3.3);
    drawStool(85, 108, 75, 114, 4.6);
    drawStool(34, 125, 38, 120, 1.4);
    drawStool(62, 125, 58, 120, 5.1);

    // 6. Smooth matte grey concrete cylinder planter (x=30..66, width=36, y=78..108)
    // Soft contact shadow on wooden bench
    ctx.fillStyle = 'rgba(20, 18, 16, 0.28)';
    ctx.beginPath();
    ctx.ellipse(cx, 108, 19.5, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Cylinder body with smooth horizontal linear gradient
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx - 18, 79);
    ctx.ellipse(cx, 79, 18, 7.2, 0, Math.PI, Math.PI * 2);
    ctx.lineTo(cx + 18, 107);
    ctx.ellipse(cx, 107, 18, 8.2, 0, 0, Math.PI);
    ctx.closePath();
    const concreteGrad = ctx.createLinearGradient(cx - 18, 79, cx + 18, 79);
    concreteGrad.addColorStop(0, '#5b6169');
    concreteGrad.addColorStop(0.22, '#7b8189');
    concreteGrad.addColorStop(0.4, '#959ba3');
    concreteGrad.addColorStop(0.72, '#7c828a');
    concreteGrad.addColorStop(1, '#575d65');
    ctx.fillStyle = concreteGrad;
    ctx.fill();

    // Subtle vertical ambient shade just under the planter collar rim
    const rimShade = ctx.createLinearGradient(cx, 79, cx, 88);
    rimShade.addColorStop(0, 'rgba(15, 20, 26, 0.26)');
    rimShade.addColorStop(1, 'rgba(15, 20, 26, 0)');
    ctx.fillStyle = rimShade;
    ctx.fillRect(cx - 18, 79, 36, 9);
    ctx.restore();

    // Concrete top lip & dark potting soil
    ctx.fillStyle = '#6c727a';
    ctx.beginPath();
    ctx.ellipse(cx, 79, 18, 7.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3b2c20';
    ctx.beginPath();
    ctx.ellipse(cx, 79, 16, 5.8, 0, 0, Math.PI * 2);
    ctx.fill();

    // 7. Clean black metal mesh planter collar (y=72..79)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx - 18, 72);
    ctx.ellipse(cx, 72, 18, 6.8, 0, Math.PI, 0, true);
    ctx.lineTo(cx + 18, 79);
    ctx.ellipse(cx, 79, 18, 7.2, 0, 0, Math.PI);
    ctx.closePath();
    ctx.clip();
    ctx.strokeStyle = 'rgba(18, 22, 29, 0.58)';
    ctx.lineWidth = 0.8;
    for (let d = -26; d <= 52; d += 4) {
      ctx.beginPath();
      ctx.moveTo(cx - 18 + d, 68);
      ctx.lineTo(cx - 18 + d + 16, 86);
      ctx.moveTo(cx - 18 + d + 16, 68);
      ctx.lineTo(cx - 18 + d, 86);
      ctx.stroke();
    }
    ctx.restore();

    // Slender vertical collar posts
    ctx.strokeStyle = '#151920';
    ctx.lineWidth = 1.4;
    for (let i = 0; i <= 6; i++) {
      const a = Math.PI * (i / 6);
      const px = cx + Math.cos(a) * 17.6;
      const py = 79 + Math.sin(a) * 7.2;
      ctx.beginPath();
      ctx.moveTo(px, py - 7);
      ctx.lineTo(px, py);
      ctx.stroke();
    }

    // Bottom & top collar rims
    ctx.strokeStyle = '#151920';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.ellipse(cx, 79, 18, 7.2, 0, 0, Math.PI);
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(cx, 72, 18, 6.8, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#2d3542';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.ellipse(cx, 71.5, 17.5, 6.4, 0, Math.PI, Math.PI * 2);
    ctx.stroke();

    // 8. Smooth lush tropical foliage bed (y=60..80, x=18..78)
    const leafColors = ['#164424', '#226134', '#338046', '#4fa15c', '#76c47a'];
    const drawLeaf = (lx: number, ly: number, ang: number, rx: number, ry: number, col: string) => {
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(ang);
      const lg = ctx.createLinearGradient(-rx, 0, rx, 0);
      lg.addColorStop(0, '#133d20');
      lg.addColorStop(0.55, col);
      lg.addColorStop(1, col);
      ctx.fillStyle = lg;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(15, 45, 24, 0.35)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(-rx * 0.65, 0);
      ctx.lineTo(rx * 0.55, 0);
      ctx.stroke();
      ctx.restore();
    };

    const backLeaves: [number, number, number, number, number, number][] = [
      [30, 68, -0.5, 8.2, 3.8, 0],
      [39, 65, -0.9, 7.5, 3.8, 0],
      [48, 64, 0.2, 9, 3.8, 0],
      [58, 66, 0.7, 8.2, 3.8, 0],
      [66, 69, 0.4, 7.5, 3.8, 0],
      [23, 71, -0.25, 7.5, 3.4, 1],
      [72, 71, 0.3, 7.5, 3.4, 1],
    ];
    for (const [lx, ly, ang, rx, ry, ci] of backLeaves) {
      drawLeaf(lx, ly, ang, rx, ry, leafColors[ci]);
    }
    const frontLeaves: [number, number, number, number, number, number][] = [
      [28, 72, -0.35, 8.2, 3.8, 2],
      [36, 70.5, -0.6, 7.5, 4.1, 3],
      [45, 70, -0.1, 6.8, 3.8, 2],
      [53, 70.5, 0.45, 8.2, 4.1, 3],
      [63, 72, 0.25, 8.2, 3.8, 2],
      [21, 74, -0.15, 6.4, 3, 3],
      [40.5, 74, 0.2, 6.8, 3.4, 4],
      [57.5, 74, -0.2, 7.1, 3.4, 4],
      [70.5, 74, 0.2, 6.4, 3, 3],
      [32, 74, -0.5, 6, 3, 1],
      [49, 73.5, 0.1, 6.8, 3.4, 3],
      [36, 66.5, -0.7, 6, 3, 4],
      [59, 67.5, 0.6, 6, 3, 4],
      [26, 69, -0.8, 5.2, 2.6, 3],
      [68, 69, 0.8, 5.2, 2.6, 3],
    ];
    for (const [lx, ly, ang, rx, ry, ci] of frontLeaves) {
      drawLeaf(lx, ly, ang, rx, ry, leafColors[ci]);
    }

    // Funnel geometry (3x3 scale)
    const topCy = 15;
    const topRx = 39;
    const topRy = 10;
    const midY = 35;
    const midRx = 27.5;
    const midRy = 7.7;
    const botCy = 55;
    const botRx = 16;
    const botRy = 5.5;

    // 9. Back half of inverted black mesh funnel (behind tree)
    ctx.fillStyle = 'rgba(228, 242, 255, 0.18)';
    ctx.beginPath();
    ctx.ellipse(cx, topCy, topRx - 1.5, topRy - 1.5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx - topRx, topCy);
    ctx.ellipse(cx, topCy, topRx, topRy, 0, Math.PI, Math.PI * 2);
    ctx.lineTo(cx + botRx, botCy);
    ctx.ellipse(cx, botCy, botRx, botRy, 0, 0, Math.PI, true);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = 'rgba(14, 18, 24, 0.12)';
    ctx.fillRect(cx - topRx, topCy - topRy, topRx * 2, botCy - topCy + topRy * 2);
    ctx.strokeStyle = 'rgba(18, 22, 29, 0.30)';
    ctx.lineWidth = 0.85;
    for (let d = -56; d <= 136; d += 5) {
      ctx.beginPath();
      ctx.moveTo(cx - topRx + d, topCy - topRy);
      ctx.lineTo(cx - topRx + d + 56, botCy + botRy);
      ctx.moveTo(cx - topRx + d + 56, topCy - topRy);
      ctx.lineTo(cx - topRx + d, botCy + botRy);
      ctx.stroke();
    }
    ctx.restore();

    // 3 back steel ribs
    ctx.strokeStyle = '#191f28';
    ctx.lineWidth = 1.6;
    for (const frac of [-0.62, 0.0, 0.62]) {
      ctx.beginPath();
      ctx.moveTo(cx + frac * topRx, topCy - Math.sqrt(Math.max(0, 1 - frac * frac)) * topRy);
      ctx.lineTo(cx + frac * botRx, botCy - Math.sqrt(Math.max(0, 1 - frac * frac)) * botRy);
      ctx.stroke();
    }
    // Back arc of mid reinforcing band
    ctx.strokeStyle = '#1c222c';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(cx, midY, midRx, midRy, 0, Math.PI, Math.PI * 2);
    ctx.stroke();

    // 10. Smooth branching tree trunk & airy sunlit canopy (y=14..73)
    const drawBranch = (x0: number, y0: number, x1: number, y1: number, width: number, col: string) => {
      ctx.strokeStyle = col;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    };
    drawBranch(48, 73, 46.5, 61, 3.8, '#55463a');
    drawBranch(46.5, 61, 48.5, 48, 3, '#635143');
    drawBranch(48.5, 48, 45.5, 36, 2.2, '#735f50');
    drawBranch(47.2, 72, 45.8, 61, 1.1, '#927e6c');
    drawBranch(45.8, 61, 47.8, 48, 0.9, '#927e6c');
    drawBranch(49, 71, 51, 57, 2, '#55463a');
    drawBranch(51, 57, 54.5, 42, 1.5, '#735f50');

    drawBranch(47, 46, 36, 31, 1.6, '#635143');
    drawBranch(36, 31, 25, 19, 1.1, '#735f50');
    drawBranch(36, 31, 34, 18, 1.0, '#735f50');
    drawBranch(45.5, 36, 43, 19, 1.3, '#635143');
    drawBranch(48, 39, 53, 18, 1.2, '#735f50');
    drawBranch(54.5, 42, 64, 27, 1.3, '#635143');
    drawBranch(64, 27, 70, 18, 1.0, '#735f50');
    drawBranch(54.5, 42, 58.5, 21, 1.0, '#735f50');

    // Smooth sunlit canopy leaf clusters inside upper funnel
    const canopyCols = ['#20562e', '#327b44', '#50a25d', '#7dc87b', '#a8e09d'];
    const canopyPuffs: [number, number, number, number, number][] = [
      [26, 20, 6.2, 3.8, 0], [34, 19, 6.8, 4.5, 1], [43, 17.5, 7.5, 4.5, 0],
      [53, 18, 6.8, 3.8, 1], [63, 19.5, 6.8, 3.8, 0], [69, 21, 5.2, 3, 1],
      [31, 25.5, 6, 3.8, 2], [40, 23.5, 6.8, 4.5, 2], [49, 22.5, 7.5, 4.5, 2],
      [59, 24, 6, 3.8, 2], [45, 30, 6, 3.8, 1], [37, 30.5, 4.5, 3, 2],
      [56, 30.5, 5.2, 3, 1], [30, 21.5, 3.8, 2.2, 3], [39, 19.5, 4.5, 3, 3],
      [48, 18, 4.5, 3, 4], [57, 19.5, 4.5, 2.6, 3], [66, 20.5, 3.8, 2.2, 3],
      [45.5, 26, 3.8, 2.2, 4], [35, 27, 3, 2.2, 3], [55, 26, 3.8, 2.2, 3],
    ];
    for (const [lx, ly, rx, ry, ci] of canopyPuffs) {
      ctx.fillStyle = canopyCols[ci];
      ctx.beginPath();
      ctx.ellipse(lx, ly, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 11. Front half of inverted black mesh funnel (clean anti-aliased wire lattice)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx - topRx, topCy);
    ctx.ellipse(cx, topCy, topRx, topRy, 0, Math.PI, 0, true);
    ctx.lineTo(cx + botRx, botCy);
    ctx.ellipse(cx, botCy, botRx, botRy, 0, 0, Math.PI);
    ctx.closePath();
    ctx.clip();

    ctx.fillStyle = 'rgba(14, 18, 24, 0.14)';
    ctx.fillRect(cx - topRx, topCy - topRy, topRx * 2, botCy - topCy + topRy * 2);
    ctx.strokeStyle = 'rgba(18, 22, 29, 0.50)';
    ctx.lineWidth = 0.85;
    for (let d = -56; d <= 136; d += 5) {
      ctx.beginPath();
      ctx.moveTo(cx - topRx + d, topCy - 2);
      ctx.lineTo(cx - topRx + d + 56, botCy + botRy + 2);
      ctx.moveTo(cx - topRx + d + 56, topCy - 2);
      ctx.lineTo(cx - topRx + d, botCy + botRy + 2);
      ctx.stroke();
    }
    ctx.restore();

    // 4 front sleek structural steel struts
    for (const frac of [-0.94, -0.34, 0.34, 0.94]) {
      const tx = cx + frac * topRx;
      const ty = topCy + Math.sqrt(Math.max(0, 1 - frac * frac)) * topRy;
      const bx = cx + frac * botRx;
      const by = botCy + Math.sqrt(Math.max(0, 1 - frac * frac)) * botRy;
      ctx.strokeStyle = '#14181f';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(bx, by);
      ctx.stroke();
      ctx.strokeStyle = '#303946';
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.moveTo(tx - 0.7, ty);
      ctx.lineTo(bx - 0.7, by);
      ctx.stroke();
    }

    // Front mid-height reinforcing band
    ctx.strokeStyle = '#14181f';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(cx, midY, midRx, midRy, 0, 0, Math.PI);
    ctx.stroke();

    // Bold clean bottom ring
    ctx.strokeStyle = '#12161d';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.ellipse(cx, botCy, botRx, botRy, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#303946';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.ellipse(cx, botCy - 0.8, botRx - 0.8, botRy - 0.8, 0, Math.PI, Math.PI * 2);
    ctx.stroke();

    // Bold clean top ring
    ctx.strokeStyle = '#12161d';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.ellipse(cx, topCy, topRx, topRy, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#303946';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.ellipse(cx, topCy - 0.8, topRx - 1.2, topRy - 1.2, 0, Math.PI, Math.PI * 2);
    ctx.stroke();

    return s;
  })();

  // Elevator (64x50, w=2, h=1, topOffset=-18)
  map.elevator = (() => {
    const s = createSurface(64, 50);
    const ctx = get2DContext(s);
    // Floor shadow & metallic sill threshold
    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.fillRect(2, 46, 60, 4);
    // Outer brushed steel frame
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(2, 2, 60, 45);
    ctx.fillStyle = '#475569';
    ctx.fillRect(4, 4, 56, 41);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(4, 4, 56, 2);
    // Transom LED indicator header
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(10, 6, 44, 8);
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(14, 9, 6, 2);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(28, 8, 8, 4);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(30, 9, 4, 2);
    ctx.fillStyle = '#38bdf8';
    // Up chevron on left indicator
    ctx.fillRect(16, 8, 2, 1);
    // Down chevron on right indicator
    ctx.fillStyle = '#f472b6';
    ctx.fillRect(44, 9, 6, 2);
    ctx.fillRect(46, 11, 2, 1);
    // Twin sliding brushed stainless steel doors
    ctx.fillStyle = '#334155';
    ctx.fillRect(9, 16, 40, 29);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(10, 17, 18, 27);
    ctx.fillRect(30, 17, 18, 27);
    // Specular vertical brushed sheen
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(12, 18, 4, 25);
    ctx.fillRect(32, 18, 4, 25);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(13, 18, 1, 25);
    ctx.fillRect(33, 18, 1, 25);
    // Center seam
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(28, 16, 2, 29);
    // Side call button panel
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(51, 23, 7, 12);
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(53, 25, 3, 3);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(53, 30, 3, 3);
    // Threshold plate
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(7, 45, 44, 2);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(7, 47, 44, 1);
    return s;
  })();

  // Stairs Up (64x64, w=2, h=2, topOffset=0)
  map.stairs_up = (() => {
    const s = createSurface(64, 64);
    const ctx = get2DContext(s);
    // Outer stairwell shadow/frame
    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.fillRect(2, 4, 60, 58);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(2, 2, 60, 60);
    // 7 ascending warm oak/slate treads toward north
    const stepColors = [
      '#785234',
      '#875d3c',
      '#966844',
      '#a5744e',
      '#b48058',
      '#c38d64',
      '#d19b72',
    ];
    for (let i = 0; i < 7; i++) {
      const y = 52 - i * 8;
      // Dark riser
      ctx.fillStyle = '#3f2818';
      ctx.fillRect(8, y + 6, 48, 2);
      // Warm tread
      ctx.fillStyle = stepColors[i];
      ctx.fillRect(8, y, 48, 6);
      // Crisp front nosing highlight
      ctx.fillStyle = '#e5bc96';
      ctx.fillRect(8, y + 5, 48, 1);
    }
    // Steel side stringers & handrails
    ctx.fillStyle = '#334155';
    ctx.fillRect(3, 2, 5, 60);
    ctx.fillRect(56, 2, 5, 60);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(4, 3, 2, 58);
    ctx.fillRect(58, 3, 2, 58);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(4, 3, 1, 58);
    ctx.fillRect(58, 3, 1, 58);
    // Glowing subtle emerald/amber upward chevrons
    ctx.fillStyle = '#fde047';
    const drawUpChevron = (cy: number) => {
      ctx.fillRect(31, cy, 2, 2);
      ctx.fillRect(29, cy + 2, 2, 2);
      ctx.fillRect(33, cy + 2, 2, 2);
      ctx.fillRect(27, cy + 4, 2, 2);
      ctx.fillRect(35, cy + 4, 2, 2);
    };
    drawUpChevron(24);
    drawUpChevron(36);
    return s;
  })();

  // Stairs Down (64x64, w=2, h=2, topOffset=0)
  map.stairs_down = (() => {
    const s = createSurface(64, 64);
    const ctx = get2DContext(s);
    // Recessed concrete rim framing stairwell opening
    ctx.fillStyle = '#475569';
    ctx.fillRect(2, 2, 60, 60);
    ctx.fillStyle = '#090d16';
    ctx.fillRect(7, 4, 50, 56);
    // Descending slate treads fading deeper into shadow toward north
    const stepColors = [
      '#64748b',
      '#516075',
      '#404d61',
      '#313c4e',
      '#242d3d',
      '#18202c',
      '#0e141f',
    ];
    for (let i = 0; i < 7; i++) {
      const y = 52 - i * 8;
      ctx.fillStyle = stepColors[i];
      ctx.fillRect(8, y, 48, 6);
      ctx.fillStyle = '#090d16';
      ctx.fillRect(8, y + 6, 48, 2);
      if (i < 4) {
        ctx.fillStyle = 'rgba(203, 213, 225, 0.35)';
        ctx.fillRect(8, y, 48, 1);
      }
    }
    // Side walls & handrails
    ctx.fillStyle = '#334155';
    ctx.fillRect(3, 2, 5, 60);
    ctx.fillRect(56, 2, 5, 60);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(4, 3, 2, 58);
    ctx.fillRect(58, 3, 2, 58);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(4, 3, 1, 58);
    ctx.fillRect(58, 3, 1, 58);
    // Bottom entry rim
    ctx.fillStyle = '#64748b';
    ctx.fillRect(3, 59, 58, 3);
    // Crisp sky-blue downward chevrons
    ctx.fillStyle = '#38bdf8';
    const drawDownChevron = (cy: number) => {
      ctx.fillRect(27, cy, 2, 2);
      ctx.fillRect(35, cy, 2, 2);
      ctx.fillRect(29, cy + 2, 2, 2);
      ctx.fillRect(33, cy + 2, 2, 2);
      ctx.fillRect(31, cy + 4, 2, 2);
    };
    drawDownChevron(34);
    drawDownChevron(46);
    return s;
  })();

  // Arcade Cabinet (32x50, w=1, h=1, topOffset=-18)
  map.arcade_cabinet = (() => {
    const s = createSurface(32, 50);
    const ctx = get2DContext(s);
    // Ground shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
    ctx.fillRect(4, 45, 24, 5);
    // Cabinet outer shell + vibrant magenta/cyan side T-molding
    ctx.fillStyle = '#1e1b4b';
    ctx.fillRect(4, 2, 24, 45);
    ctx.fillStyle = '#e879f9';
    ctx.fillRect(4, 2, 2, 44);
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(26, 2, 2, 44);
    // Glowing backlit marquee header
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(6, 4, 20, 7);
    ctx.fillStyle = '#f472b6';
    ctx.fillRect(7, 5, 18, 5);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(9, 6, 4, 3);
    ctx.fillRect(15, 6, 3, 3);
    ctx.fillRect(20, 6, 3, 3);
    // CRT screen recess with retro space game art
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(6, 12, 20, 15);
    ctx.fillStyle = '#090d1f';
    ctx.fillRect(8, 14, 16, 11);
    ctx.fillStyle = '#4ade80';
    ctx.fillRect(10, 16, 3, 2);
    ctx.fillRect(15, 16, 3, 2);
    ctx.fillRect(20, 16, 2, 2);
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(14, 21, 4, 2);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(15, 19, 2, 2);
    // Slanted control deck with joystick + buttons
    ctx.fillStyle = '#312e81';
    ctx.fillRect(4, 27, 24, 7);
    ctx.fillStyle = '#4338ca';
    ctx.fillRect(6, 28, 20, 4);
    // Joystick ball
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(10, 27, 2, 4);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(9, 25, 4, 3);
    // Arcade buttons
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(17, 29, 2, 2);
    ctx.fillStyle = '#facc15';
    ctx.fillRect(20, 28, 2, 2);
    ctx.fillStyle = '#f472b6';
    ctx.fillRect(22, 30, 2, 2);
    // Lower front panel & glowing coin slots
    ctx.fillStyle = '#17153b';
    ctx.fillRect(6, 34, 20, 12);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(11, 36, 10, 8);
    ctx.fillStyle = '#f97316';
    ctx.fillRect(13, 38, 2, 3);
    ctx.fillRect(17, 38, 2, 3);
    ctx.fillStyle = '#334155';
    ctx.fillRect(5, 45, 22, 2);
    return s;
  })();

  // Roulette Table (96x64, w=3, h=2, topOffset=0)
  map.roulette_table = (() => {
    const s = createSurface(96, 64);
    const ctx = get2DContext(s);
    // Ground drop shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.34)';
    ctx.fillRect(5, 53, 86, 8);
    // Pedestal legs peeking beneath frame
    ctx.fillStyle = '#3b1d0f';
    ctx.fillRect(14, 52, 8, 6);
    ctx.fillRect(74, 52, 8, 6);
    // Mahogany outer table body + rounded brass bevel
    ctx.fillStyle = '#4a2111';
    ctx.fillRect(4, 7, 88, 48);
    ctx.fillStyle = '#7c3f1e';
    ctx.fillRect(4, 5, 88, 45);
    ctx.fillStyle = '#9a5429';
    ctx.fillRect(6, 7, 84, 41);
    // Corner brass ornaments
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(4, 5, 4, 4);
    ctx.fillRect(88, 5, 4, 4);
    ctx.fillRect(4, 46, 4, 4);
    ctx.fillRect(88, 46, 4, 4);
    // Inner emerald felt deck
    ctx.fillStyle = '#065f46';
    ctx.fillRect(8, 9, 80, 37);
    ctx.fillStyle = '#047857';
    ctx.fillRect(10, 11, 76, 33);

    // Left half: recessed European roulette wheel bowl
    const wcx = 27;
    const wcy = 27.5;
    ctx.fillStyle = '#3b1d0f';
    ctx.beginPath();
    ctx.arc(wcx, wcy, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#d97706';
    ctx.beginPath();
    ctx.arc(wcx, wcy, 15.5, 0, Math.PI * 2);
    ctx.fill();
    // 18 alternating pockets around wheel ring
    for (let i = 0; i < 18; i++) {
      const a0 = (i / 18) * Math.PI * 2 - Math.PI / 2;
      const a1 = ((i + 1) / 18) * Math.PI * 2 - Math.PI / 2;
      ctx.fillStyle = i === 0 ? '#16a34a' : i % 2 === 1 ? '#dc2626' : '#0f172a';
      ctx.beginPath();
      ctx.moveTo(wcx, wcy);
      ctx.arc(wcx, wcy, 13.5, a0, a1);
      ctx.closePath();
      ctx.fill();
    }
    // Inner wooden cone & brass cross turret
    ctx.fillStyle = '#7c3f1e';
    ctx.beginPath();
    ctx.arc(wcx, wcy, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(wcx - 5, wcy - 1, 10, 2);
    ctx.fillRect(wcx - 1, wcy - 5, 2, 10);
    ctx.beginPath();
    ctx.arc(wcx, wcy, 2.3, 0, Math.PI * 2);
    ctx.fill();
    // Ivory ball perched on outer wheel track
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(wcx + 10.5, wcy - 6.5, 1.8, 0, Math.PI * 2);
    ctx.fill();

    // Right half: gold-framed betting felt grid
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1;
    ctx.strokeRect(49.5, 13.5, 34, 21);
    // 0 green header cell
    ctx.fillStyle = '#16a34a';
    ctx.fillRect(50, 14, 4, 20);
    // 3×6 mini colored number cells
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 6; c++) {
        const isRed = (r + c) % 2 === 0;
        ctx.fillStyle = isRed ? '#dc2626' : '#111827';
        ctx.fillRect(55 + c * 4.5, 14 + r * 6.5 + 0.5, 4, 5.5);
      }
    }
    // Outside bet strips below grid
    ctx.fillStyle = '#065f46';
    ctx.fillRect(50, 36, 33, 6);
    ctx.strokeStyle = '#fbbf24';
    ctx.strokeRect(50.5, 36.5, 10, 5);
    ctx.strokeRect(61.5, 36.5, 10, 5);
    ctx.strokeRect(72.5, 36.5, 10, 5);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(52, 38, 7, 2);
    ctx.fillStyle = '#111827';
    ctx.fillRect(63, 38, 7, 2);
    ctx.fillStyle = '#fbbf24';
    ctx.fillRect(74, 38, 7, 2);

    // Miniature stacked casino chips on lower felt edge
    const drawChip = (x: number, y: number, color: string) => {
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(x, y + 1, 4, 2);
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 4, 2);
      ctx.fillStyle = '#fef9c3';
      ctx.fillRect(x + 1, y, 2, 1);
    };
    drawChip(46, 40, '#ef4444');
    drawChip(46, 38, '#ef4444');
    drawChip(82, 41, '#38bdf8');
    drawChip(82, 39, '#facc15');
    return s;
  })();

  // Patio Umbrella with round teak table (64x78, w=2, h=2, topOffset=-14)
  map.patio_umbrella = (() => {
    const s = createSurface(64, 78);
    const ctx = get2DContext(s);
    const cx = 32;
    // Wide ground shadow beneath canopy
    ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
    ctx.beginPath();
    ctx.ellipse(cx, 59, 27, 13, 0, 0, Math.PI * 2);
    ctx.fill();
    // Iron stand & pole
    ctx.fillStyle = '#334155';
    ctx.fillRect(cx - 5, 58, 10, 4);
    ctx.fillRect(cx - 2, 36, 4, 24);
    // Round teak table edge & surface tucked under umbrella
    ctx.fillStyle = '#6b4226';
    ctx.beginPath();
    ctx.ellipse(cx, 50, 17, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#a4714a';
    ctx.beginPath();
    ctx.ellipse(cx, 48, 17, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#c48f62';
    ctx.fillRect(cx - 12, 46, 24, 1);
    ctx.fillRect(cx - 14, 49, 28, 1);
    // Lower canopy shade band
    const canopyCy = 26;
    const rx = 29;
    const ry = 18;
    // Alternating coastal terracotta & warm cream scalloped wedges
    const wedges = 8;
    for (let i = 0; i < wedges; i++) {
      const a0 = (i / wedges) * Math.PI * 2 - Math.PI / 2;
      const a1 = ((i + 1) / wedges) * Math.PI * 2 - Math.PI / 2;
      const isTerracotta = i % 2 === 0;
      ctx.beginPath();
      ctx.moveTo(cx, canopyCy - 11);
      ctx.ellipse(cx, canopyCy + 2, rx, ry, 0, a0, a1);
      ctx.closePath();
      ctx.fillStyle = isTerracotta ? '#c2410c' : '#d6d0be';
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(cx, canopyCy - 12);
      ctx.ellipse(cx, canopyCy, rx, ry, 0, a0, a1);
      ctx.closePath();
      ctx.fillStyle = isTerracotta ? '#ea580c' : '#f8f4e8';
      ctx.fill();

      // Subtle ridge seam
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, canopyCy - 12);
      ctx.lineTo(cx + Math.cos(a0) * rx, canopyCy + Math.sin(a0) * ry);
      ctx.stroke();
    }
    // Warm sunlit upper ring highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.beginPath();
    ctx.ellipse(cx - 4, canopyCy - 6, 12, 6, -0.3, 0, Math.PI * 2);
    ctx.fill();
    // Brass finial cap
    ctx.fillStyle = '#92400e';
    ctx.beginPath();
    ctx.arc(cx, canopyCy - 12, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(cx - 0.5, canopyCy - 12.5, 2, 0, Math.PI * 2);
    ctx.fill();
    return s;
  })();

  // Planter Box (64x42, w=2, h=1, topOffset=-10)
  map.planter_box = (() => {
    const s = createSurface(64, 42);
    const ctx = get2DContext(s);
    // Ground shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.26)';
    ctx.fillRect(4, 36, 56, 5);
    // Cedar trough planter body
    ctx.fillStyle = '#5c3419';
    ctx.fillRect(4, 18, 56, 19);
    ctx.fillStyle = '#8b572a';
    ctx.fillRect(6, 20, 52, 15);
    // Horizontal cedar slat grooves
    ctx.fillStyle = '#6c401d';
    ctx.fillRect(6, 24, 52, 1);
    ctx.fillRect(6, 29, 52, 1);
    // Matte dark steel corner straps
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(4, 18, 3, 19);
    ctx.fillRect(57, 18, 3, 19);
    // Top rim & dark soil
    ctx.fillStyle = '#a4714a';
    ctx.fillRect(3, 16, 58, 3);
    ctx.fillStyle = '#3b2c20';
    ctx.fillRect(6, 15, 52, 3);
    // Lush layered foliage hedge
    const blobs: [number, number, number, number, string][] = [
      [14, 13, 9, 7, '#14532d'],
      [28, 12, 11, 8, '#14532d'],
      [44, 13, 10, 7, '#14532d'],
      [53, 14, 7, 6, '#14532d'],
      [13, 11, 7, 5, '#15803d'],
      [25, 9, 9, 6, '#22c55e'],
      [39, 10, 8, 6, '#22c55e'],
      [51, 12, 6, 5, '#15803d'],
      [19, 10, 5, 4, '#4ade80'],
      [34, 8, 6, 4, '#4ade80'],
      [46, 10, 5, 4, '#4ade80'],
    ];
    for (const [bx, by, rx, ry, col] of blobs) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(bx, by, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Cheerful rooftop flowers
    const flowers: [number, number, string][] = [
      [12, 10, '#fb7185'],
      [22, 12, '#facc15'],
      [30, 7, '#fef9ec'],
      [38, 11, '#c084fc'],
      [48, 9, '#fb7185'],
      [54, 13, '#facc15'],
    ];
    for (const [fx, fy, col] of flowers) {
      ctx.fillStyle = col;
      ctx.fillRect(fx, fy, 3, 3);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(fx + 1, fy + 1, 1, 1);
    }
    return s;
  })();

  // Treadmill (32x68, w=1, h=2, topOffset=-4)
  map.treadmill = (() => {
    const s = createSurface(32, 68);
    const ctx = get2DContext(s);
    // Ground shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.30)';
    ctx.fillRect(3, 61, 26, 6);
    // Heavy matte chassis deck
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(3, 18, 26, 46);
    ctx.fillStyle = '#334155';
    ctx.fillRect(4, 19, 24, 44);
    // Brushed silver side foot rails
    ctx.fillStyle = '#64748b';
    ctx.fillRect(4, 21, 4, 41);
    ctx.fillRect(24, 21, 4, 41);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(5, 22, 2, 39);
    ctx.fillRect(25, 22, 2, 39);
    // Grip texture dots on rails
    ctx.fillStyle = '#475569';
    for (let gy = 26; gy <= 56; gy += 6) {
      ctx.fillRect(5, gy, 2, 1);
      ctx.fillRect(25, gy, 2, 1);
    }
    // Dark rubber running belt tread
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(8, 22, 16, 40);
    ctx.fillStyle = '#1e293b';
    for (let by = 24; by <= 58; by += 4) {
      ctx.fillRect(9, by, 14, 1);
    }
    // Subtle center speed stripe on belt
    ctx.fillStyle = '#334155';
    ctx.fillRect(15, 24, 2, 34);
    // Rear end-caps & leveling rollers
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(3, 62, 26, 3);
    ctx.fillStyle = '#475569';
    ctx.fillRect(4, 62, 4, 2);
    ctx.fillRect(24, 62, 4, 2);
    // Front motor shroud
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(3, 15, 26, 9);
    ctx.fillStyle = '#334155';
    ctx.fillRect(5, 16, 22, 6);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(8, 17, 16, 2);
    // Side handrails reaching back from console
    ctx.fillStyle = '#475569';
    ctx.fillRect(2, 14, 3, 22);
    ctx.fillRect(27, 14, 3, 22);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(3, 15, 1, 18);
    ctx.fillRect(28, 15, 1, 18);
    // Angled upper console hood
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(2, 2, 28, 15);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(3, 3, 26, 13);
    ctx.fillStyle = '#334155';
    ctx.fillRect(4, 3, 24, 2);
    // Glowing LED display screen (cyan/emerald telemetry)
    ctx.fillStyle = '#04121f';
    ctx.fillRect(6, 5, 20, 7);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(7, 6, 8, 2);
    ctx.fillStyle = '#4ade80';
    ctx.fillRect(16, 6, 4, 2);
    ctx.fillRect(21, 7, 3, 4);
    ctx.fillRect(18, 9, 2, 2);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(7, 9, 5, 2);
    ctx.fillRect(13, 10, 4, 1);
    // Console control buttons + red safety clip
    ctx.fillStyle = '#64748b';
    ctx.fillRect(6, 13, 4, 2);
    ctx.fillRect(22, 13, 4, 2);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(14, 13, 4, 2);
    return s;
  })();

  // Bench Press (64x40, w=2, h=1, topOffset=-8)
  map.bench_press = (() => {
    const s = createSurface(64, 40);
    const ctx = get2DContext(s);
    // Ground shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.30)';
    ctx.fillRect(8, 33, 48, 5);
    // Rear steel cross-stabilizer & floor plates
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(14, 26, 36, 4);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(16, 6, 4, 25);
    ctx.fillRect(44, 6, 4, 25);
    ctx.fillStyle = '#475569';
    ctx.fillRect(17, 7, 1, 22);
    ctx.fillRect(45, 7, 1, 22);
    // Front foot stabilizer for bench
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(24, 31, 16, 4);
    ctx.fillStyle = '#334155';
    ctx.fillRect(29, 27, 6, 5);
    // J-hook cradles holding barbell
    ctx.fillStyle = '#64748b';
    ctx.fillRect(15, 11, 6, 3);
    ctx.fillRect(43, 11, 6, 3);
    // Leather padded bench running forward (+y)
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(23, 9, 18, 26);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(24, 10, 16, 24);
    // Subtle cushioned edge sheen
    ctx.fillStyle = '#334155';
    ctx.fillRect(25, 11, 3, 21);
    ctx.fillRect(36, 11, 3, 21);
    // Red racing center stripe on pad
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(31, 11, 2, 22);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(31, 12, 1, 20);
    // Split gap between headrest and seat pad
    ctx.fillStyle = '#0b0f18';
    ctx.fillRect(24, 26, 16, 1);
    // Knurled chrome barbell shaft across uprights
    ctx.fillStyle = '#64748b';
    ctx.fillRect(3, 12, 58, 3);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(3, 12, 58, 1);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(22, 12, 20, 3);
    // Collars
    ctx.fillStyle = '#334155';
    ctx.fillRect(11, 10, 2, 7);
    ctx.fillRect(51, 10, 2, 7);
    // Olympic weight plates (left: blue outer, red inner)
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(4, 6, 3, 15);
    ctx.fillStyle = '#3b82f6';
    ctx.fillRect(4, 6, 1, 14);
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(7, 4, 4, 19);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(7, 4, 2, 18);
    // Olympic weight plates (right: red inner, blue outer)
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(53, 4, 4, 19);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(53, 4, 2, 18);
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(57, 6, 3, 15);
    ctx.fillStyle = '#3b82f6';
    ctx.fillRect(57, 6, 1, 14);
    return s;
  })();

  // Dumbbell Rack (64x38, w=2, h=1, topOffset=-6)
  map.dumbbell_rack = (() => {
    const s = createSurface(64, 38);
    const ctx = get2DContext(s);
    // Ground shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.30)';
    ctx.fillRect(4, 32, 56, 5);
    // Matte steel A-frame end legs & crossbars
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(4, 29, 7, 5);
    ctx.fillRect(53, 29, 7, 5);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(5, 8, 5, 25);
    ctx.fillRect(54, 8, 5, 25);
    ctx.fillStyle = '#334155';
    ctx.fillRect(6, 9, 2, 22);
    ctx.fillRect(55, 9, 2, 22);
    // Steel bolts on frame
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(7, 10, 1, 1);
    ctx.fillRect(7, 22, 1, 1);
    ctx.fillRect(56, 10, 1, 1);
    ctx.fillRect(56, 22, 1, 1);
    // Two angled steel shelf trays
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(8, 12, 48, 5);
    ctx.fillRect(8, 23, 48, 6);
    ctx.fillStyle = '#475569';
    ctx.fillRect(8, 16, 48, 2);
    ctx.fillRect(8, 27, 48, 2);

    // Helper for crisp graduated hex dumbbell
    const drawDumbbell = (cx: number, cy: number, headW: number, headH: number, accent: string) => {
      // Top & bottom hex heads (vertical pair sitting on angled tray)
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(cx - Math.floor(headW / 2), cy - headH - 2, headW, headH);
      ctx.fillRect(cx - Math.floor(headW / 2), cy + 2, headW, headH);
      ctx.fillStyle = '#334155';
      ctx.fillRect(cx - Math.floor(headW / 2) + 1, cy - headH - 2, Math.max(1, headW - 2), 1);
      ctx.fillRect(cx - Math.floor(headW / 2) + 1, cy + 2, Math.max(1, headW - 2), 1);
      // Weight color ring
      ctx.fillStyle = accent;
      ctx.fillRect(cx - Math.floor(headW / 2), cy - 3, headW, 1);
      ctx.fillRect(cx - Math.floor(headW / 2), cy + 2, headW, 1);
      // Knurled chrome handle
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(cx - 1, cy - 2, 2, 4);
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(cx - 1, cy - 1, 1, 2);
    };

    // Upper tier: lighter graduated chrome/cyan dumbbells
    const upperXs = [14, 23, 32, 41, 50];
    upperXs.forEach((x, idx) => {
      drawDumbbell(x, 12, 5 + (idx >= 3 ? 1 : 0), 3 + (idx >= 2 ? 1 : 0), '#38bdf8');
    });
    // Lower tier: heavier obsidian/crimson dumbbells
    const lowerXs = [14, 23, 32, 41, 50];
    lowerXs.forEach((x, idx) => {
      drawDumbbell(x, 24, 6 + (idx >= 2 ? 1 : 0), 4 + (idx >= 3 ? 1 : 0), idx >= 3 ? '#ef4444' : '#f59e0b');
    });
    return s;
  })();

  // Helper for crisp walkable rolled yoga mat (32x64, w=1, h=2, topOffset=0)
  const makeYogaMat = (base: string, dark: string, light: string, rollHi: string) => {
    const s = createSurface(32, 64);
    const ctx = get2DContext(s);
    // Soft grounded shadow edge
    ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
    ctx.fillRect(6, 5, 22, 56);
    // Main flat mat body with rounded-edge border
    ctx.fillStyle = dark;
    ctx.fillRect(4, 7, 24, 53);
    ctx.fillStyle = base;
    ctx.fillRect(5, 8, 22, 51);
    // Subtle woven horizontal grip texture
    ctx.fillStyle = light;
    ctx.globalAlpha = 0.22;
    for (let my = 14; my <= 56; my += 4) {
      ctx.fillRect(6, my, 20, 1);
    }
    ctx.globalAlpha = 1;
    // Serene alignment center line & small lotus-diamond guide
    ctx.fillStyle = 'rgba(248, 250, 252, 0.30)';
    ctx.fillRect(15, 16, 2, 36);
    ctx.fillRect(13, 33, 6, 2);
    ctx.fillRect(14, 32, 4, 4);
    ctx.fillStyle = 'rgba(248, 250, 252, 0.22)';
    ctx.fillRect(7, 13, 18, 1);
    ctx.fillRect(7, 54, 18, 1);
    // Rolled cylinder top edge
    ctx.fillStyle = dark;
    ctx.fillRect(3, 3, 26, 8);
    ctx.fillStyle = base;
    ctx.fillRect(4, 4, 24, 6);
    ctx.fillStyle = rollHi;
    ctx.fillRect(5, 4, 22, 2);
    // Spiral end-cap rings on left & right of roll
    ctx.fillStyle = dark;
    ctx.fillRect(3, 5, 2, 4);
    ctx.fillRect(27, 5, 2, 4);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(4, 6, 1, 2);
    ctx.fillRect(27, 6, 1, 2);
    return s;
  };

  map.yoga_mat = makeYogaMat('#14b8a6', '#0f766e', '#5eead4', '#99f6e4');
  map.yoga_mat_lavender = makeYogaMat('#8b5cf6', '#5b21b6', '#c4b5fd', '#ddd6fe');

  // Punching Bag (32x44, w=1, h=1, topOffset=-12, upright)
  map.punching_bag = (() => {
    const s = createSurface(32, 44);
    const ctx = get2DContext(s);
    // Ground shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
    ctx.beginPath();
    ctx.ellipse(16, 39, 12, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    // Sturdy dark steel cross base stand
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(6, 36, 20, 4);
    ctx.fillRect(12, 34, 8, 7);
    ctx.fillStyle = '#334155';
    ctx.fillRect(7, 36, 18, 2);
    // Curved rear steel gantry pole & overhead arm
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(23, 4, 4, 34);
    ctx.fillRect(14, 2, 13, 4);
    ctx.fillStyle = '#475569';
    ctx.fillRect(24, 5, 1, 31);
    ctx.fillRect(15, 2, 11, 1);
    // Hanging metal chain & swivel ring
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(14, 6, 2, 6);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(14, 7, 1, 2);
    ctx.fillRect(15, 10, 1, 2);
    // Heavy crimson leather cylindrical bag
    ctx.fillStyle = '#7f1d1d';
    ctx.fillRect(9, 12, 12, 22);
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(10, 12, 10, 21);
    // Left crimson highlight + specular stripe
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(10, 13, 4, 19);
    ctx.fillStyle = '#fca5a5';
    ctx.fillRect(11, 15, 1, 12);
    // Top & bottom rounded bag caps
    ctx.fillStyle = '#991b1b';
    ctx.fillRect(10, 11, 10, 2);
    ctx.fillStyle = '#7f1d1d';
    ctx.fillRect(10, 33, 10, 2);
    // Black stitched leather collar straps
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(9, 13, 12, 2);
    ctx.fillRect(9, 30, 12, 2);
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(12, 21, 6, 2);
    return s;
  })();

  // Pull-Up Rig (64x48, w=2, h=1, topOffset=-16, upright)
  map.pullup_rig = (() => {
    const s = createSurface(64, 48);
    const ctx = get2DContext(s);
    // Ground shadows under bolted plates
    ctx.fillStyle = 'rgba(15, 23, 42, 0.30)';
    ctx.fillRect(4, 41, 14, 5);
    ctx.fillRect(46, 41, 14, 5);
    // Bolted steel floor plates
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(5, 38, 12, 6);
    ctx.fillRect(47, 38, 12, 6);
    ctx.fillStyle = '#334155';
    ctx.fillRect(6, 39, 10, 3);
    ctx.fillRect(48, 39, 10, 3);
    // Anchor bolts
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(7, 40, 1, 1);
    ctx.fillRect(14, 40, 1, 1);
    ctx.fillRect(49, 40, 1, 1);
    ctx.fillRect(56, 40, 1, 1);
    // Twin matte-black square upright columns
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(8, 4, 6, 37);
    ctx.fillRect(50, 4, 6, 37);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(9, 5, 4, 35);
    ctx.fillRect(51, 5, 4, 35);
    // Steel edge highlights & J-cup rack pin holes
    ctx.fillStyle = '#475569';
    ctx.fillRect(9, 5, 1, 35);
    ctx.fillRect(51, 5, 1, 35);
    for (let hy = 12; hy <= 34; hy += 4) {
      ctx.fillStyle = '#0b0f18';
      ctx.fillRect(11, hy, 1, 1);
      ctx.fillRect(53, hy, 1, 1);
    }
    // Corner gusset plates
    ctx.fillStyle = '#334155';
    ctx.fillRect(14, 10, 5, 5);
    ctx.fillRect(45, 10, 5, 5);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(14, 10, 3, 7);
    ctx.fillRect(47, 10, 3, 7);
    // Upper structural beam
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(7, 3, 50, 4);
    ctx.fillStyle = '#334155';
    ctx.fillRect(8, 4, 48, 2);
    // Main knurled steel pull-up crossbar
    ctx.fillStyle = '#475569';
    ctx.fillRect(14, 10, 36, 3);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(14, 10, 36, 1);
    // High-contrast bright yellow outer grip sleeves
    ctx.fillStyle = '#eab308';
    ctx.fillRect(18, 9, 7, 5);
    ctx.fillRect(39, 9, 7, 5);
    ctx.fillStyle = '#fef08a';
    ctx.fillRect(19, 9, 5, 1);
    ctx.fillRect(40, 9, 5, 1);
    // Bright cyan inner neutral grip handles & sleeve accents
    ctx.fillStyle = '#0891b2';
    ctx.fillRect(28, 9, 3, 5);
    ctx.fillRect(33, 9, 3, 5);
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(28, 9, 2, 1);
    ctx.fillRect(33, 9, 2, 1);
    ctx.fillRect(28, 12, 3, 5);
    ctx.fillRect(33, 12, 3, 5);
    // Matte-black top end caps
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(8, 2, 6, 2);
    ctx.fillRect(50, 2, 6, 2);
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
        h: number
      ) => {
        ctx.fillStyle = '#475569';
        ctx.fillRect(x, y, w, h);
        ctx.fillStyle = screenBg;
        ctx.fillRect(x + 1, y + 1, Math.max(1, w - 2), Math.max(1, h - 2));
        if (lit) {
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(x + 2, y + 2, Math.max(1, w - 5), 2);
          if (h >= 9) {
            ctx.fillStyle = '#7dd3fc';
            ctx.fillRect(x + 2, y + 5, Math.max(1, w - 7), 2);
          }
          if (h >= 14) {
            ctx.fillStyle = '#38bdf8';
            ctx.fillRect(x + 2, y + 8, Math.max(1, w - 6), 2);
            ctx.fillStyle = '#7dd3fc';
            ctx.fillRect(x + 2, y + 11, Math.max(1, w - 5), 1);
            ctx.fillStyle = '#38bdf8';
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
          ctx.fillStyle = '#7dd3fc';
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
        ctx.fillRect(2, 2, 16, 12);
        ctx.fillRect(18, 2, 16, 12);
        ctx.fillStyle = screenBg;
        ctx.fillRect(3, 3, 14, 10);
        ctx.fillRect(19, 3, 14, 10);
        if (lit) {
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(4, 5, 10, 2);
          ctx.fillStyle = '#7dd3fc';
          ctx.fillRect(4, 8, 7, 2);
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(20, 5, 10, 2);
          ctx.fillStyle = '#7dd3fc';
          ctx.fillRect(20, 8, 7, 2);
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
          ctx.fillRect(6, 6, 22, 2);
          ctx.fillStyle = '#7dd3fc';
          ctx.fillRect(6, 9, 16, 2);
        }
        ctx.restore();
      } else if (style === 'triple') {
        // Wide triple-arm stand
        ctx.fillStyle = '#334155';
        ctx.fillRect(10, 19, 28, 2);
        ctx.fillRect(22, 17, 4, 6);
        ctx.fillRect(15, 22, 18, 2);
        // 3-screen flush bezel-to-bezel wraparound
        drawScreen(2, 9, 14, 10);
        drawScreen(16, 8, 16, 11);
        drawScreen(32, 9, 14, 10);
      } else if (style === 'quad') {
        // Heavy central dual-pole stand
        ctx.fillStyle = '#334155';
        ctx.fillRect(17, 5, 2, 18);
        ctx.fillRect(29, 5, 2, 18);
        ctx.fillRect(12, 22, 24, 2);
        // 2x2 flush bezel-to-bezel wall
        drawScreen(8, 2, 16, 10);
        drawScreen(24, 2, 16, 10);
        drawScreen(8, 12, 16, 10);
        drawScreen(24, 12, 16, 10);
      } else if (style === 'quad_wing') {
        // Wide wing arm + center mast
        ctx.fillStyle = '#334155';
        ctx.fillRect(6, 13, 36, 2);
        ctx.fillRect(22, 6, 4, 17);
        ctx.fillRect(14, 22, 20, 2);
        // Tall vertical portrait wings flush with stacked center pair
        drawScreen(4, 4, 9, 17);
        drawScreen(13, 3, 22, 9);
        drawScreen(13, 12, 22, 9);
        drawScreen(35, 4, 9, 17);
      } else if (style === 'hexa') {
        // Heavy steel command rigging + clean single-color bar
        ctx.fillStyle = '#334155';
        ctx.fillRect(10, 4, 3, 19);
        ctx.fillRect(35, 4, 3, 19);
        ctx.fillRect(4, 11, 40, 2);
        ctx.fillRect(8, 22, 32, 2);
        if (lit) {
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(8, 23, 32, 1);
        }
        // Full 3x2 flush bezel-to-bezel 6-screen wall
        drawScreen(2, 3, 14, 9);
        drawScreen(16, 2, 16, 10);
        drawScreen(32, 3, 14, 9);
        drawScreen(2, 12, 14, 9);
        drawScreen(16, 12, 16, 9);
        drawScreen(32, 12, 14, 9);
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
