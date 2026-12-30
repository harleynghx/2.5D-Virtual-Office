import type { AvatarConfig, Direction, HeldItem } from '../types/avatar';
import type {
  DeskCustomization,
  FurnitureItem,
  FurnitureType,
  TileType,
} from '../types/office';
import type { AvatarPose } from './avatarSprites';
import { getZoomScale, projectWorld, type CameraState } from './camera';
import type { AutoWallFamily } from './mapEditorUtils';
import { createSurface, get2DContext, shadeHex, type SpriteSurface } from './spriteCompiler';

export interface SpriteStack {
  w: number;
  d: number;
  height: number;
  slices: SpriteSurface[];
}

class VoxelModel {
  readonly w: number;
  readonly d: number;
  readonly h: number;
  private grid: (string | null)[];

  constructor(w: number, d: number, h: number) {
    this.w = w;
    this.d = d;
    this.h = h;
    this.grid = new Array<string | null>(w * d * h).fill(null);
  }

  private idx(x: number, y: number, z: number): number {
    return (z * this.d + y) * this.w + x;
  }

  set(x: number, y: number, z: number, color: string | null): void {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    if (ix < 0 || iy < 0 || iz < 0 || ix >= this.w || iy >= this.d || iz >= this.h) return;
    this.grid[this.idx(ix, iy, iz)] = color;
  }

  box(
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    h: number,
    color: string | ((vx: number, vy: number, vz: number) => string | null)
  ): this {
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const z0 = Math.max(0, Math.floor(z));
    const x1 = Math.min(this.w, Math.ceil(x + w));
    const y1 = Math.min(this.d, Math.ceil(y + d));
    const z1 = Math.min(this.h, Math.ceil(z + h));
    for (let iz = z0; iz < z1; iz++) {
      for (let iy = y0; iy < y1; iy++) {
        for (let ix = x0; ix < x1; ix++) {
          const c = typeof color === 'function' ? color(ix, iy, iz) : color;
          if (c !== null) {
            this.grid[this.idx(ix, iy, iz)] = c;
          }
        }
      }
    }
    return this;
  }

  carve(x: number, y: number, z: number, w: number, d: number, h: number): this {
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const z0 = Math.max(0, Math.floor(z));
    const x1 = Math.min(this.w, Math.ceil(x + w));
    const y1 = Math.min(this.d, Math.ceil(y + d));
    const z1 = Math.min(this.h, Math.ceil(z + h));
    for (let iz = z0; iz < z1; iz++) {
      for (let iy = y0; iy < y1; iy++) {
        for (let ix = x0; ix < x1; ix++) {
          this.grid[this.idx(ix, iy, iz)] = null;
        }
      }
    }
    return this;
  }

  cyl(cx: number, cy: number, z: number, r: number, h: number, color: string): this {
    const r2 = r * r;
    const z0 = Math.max(0, Math.floor(z));
    const z1 = Math.min(this.h, Math.ceil(z + h));
    for (let iz = z0; iz < z1; iz++) {
      for (let iy = 0; iy < this.d; iy++) {
        for (let ix = 0; ix < this.w; ix++) {
          const dx = ix + 0.5 - cx;
          const dy = iy + 0.5 - cy;
          if (dx * dx + dy * dy <= r2) {
            this.grid[this.idx(ix, iy, iz)] = color;
          }
        }
      }
    }
    return this;
  }

  ellipsoid(
    cx: number,
    cy: number,
    cz: number,
    rx: number,
    ry: number,
    rz: number,
    color: string | ((vx: number, vy: number, vz: number) => string | null)
  ): this {
    const x0 = Math.max(0, Math.floor(cx - rx));
    const y0 = Math.max(0, Math.floor(cy - ry));
    const z0 = Math.max(0, Math.floor(cz - rz));
    const x1 = Math.min(this.w - 1, Math.ceil(cx + rx));
    const y1 = Math.min(this.d - 1, Math.ceil(cy + ry));
    const z1 = Math.min(this.h - 1, Math.ceil(cz + rz));
    for (let iz = z0; iz <= z1; iz++) {
      const dz = (iz + 0.5 - cz) / rz;
      for (let iy = y0; iy <= y1; iy++) {
        const dy = (iy + 0.5 - cy) / ry;
        for (let ix = x0; ix <= x1; ix++) {
          const dx = (ix + 0.5 - cx) / rx;
          if (dx * dx + dy * dy + dz * dz <= 1.0) {
            const c = typeof color === 'function' ? color(ix, iy, iz) : color;
            if (c !== null) {
              this.grid[this.idx(ix, iy, iz)] = c;
            }
          }
        }
      }
    }
    return this;
  }

  bake(): SpriteStack {
    const slices: SpriteSurface[] = [];
    for (let iz = 0; iz < this.h; iz++) {
      const s = createSurface(this.w, this.d);
      const ctx = get2DContext(s);
      // Slight vertical shading boost toward top of stack for natural depth
      const zShade = 0.92 + (iz / Math.max(1, this.h)) * 0.14;
      for (let iy = 0; iy < this.d; iy++) {
        for (let ix = 0; ix < this.w; ix++) {
          const c = this.grid[this.idx(ix, iy, iz)];
          if (!c) continue;
          const hasAbove = iz + 1 < this.h && this.grid[this.idx(ix, iy, iz + 1)] !== null;
          ctx.fillStyle = hasAbove ? shadeHex(c, zShade * 0.92) : shadeHex(c, zShade * 1.05);
          ctx.fillRect(ix, iy, 1, 1);
        }
      }
      slices.push(s);
    }
    return { w: this.w, d: this.d, height: this.h, slices };
  }
}

const stackCache = new Map<string, SpriteStack>();

function getOrBake(key: string, build: () => VoxelModel): SpriteStack {
  const hit = stackCache.get(key);
  if (hit) {
    // Promote hit to most-recently-used position
    stackCache.delete(key);
    stackCache.set(key, hit);
    return hit;
  }
  const baked = build().bake();
  while (stackCache.size >= 360) {
    const oldest = stackCache.keys().next().value;
    if (!oldest) break;
    stackCache.delete(oldest);
  }
  stackCache.set(key, baked);
  return baked;
}

export function getTileStack(tile: TileType): SpriteStack | null {
  switch (tile) {
    case 'wall_top':
      return getOrBake('tile:wall_top', () => {
        const m = new VoxelModel(32, 32, 40);
        m.box(0, 0, 0, 32, 32, 38, '#283245');
        m.box(0, 0, 38, 32, 32, 2, '#1b2230');
        return m;
      });
    case 'wall_front':
      return getOrBake('tile:wall_front', () => {
        const m = new VoxelModel(32, 12, 44);
        m.box(0, 0, 0, 32, 12, 4, '#2b3642'); // baseboard
        m.box(0, 0, 4, 32, 11, 14, '#485869'); // wainscot
        m.box(0, 0, 18, 32, 12, 2, '#cfd6e0'); // chair rail
        m.box(0, 0, 20, 32, 11, 22, '#697b8e'); // main wall
        m.box(0, 0, 42, 32, 12, 2, '#3a4756'); // crown cap
        return m;
      });
    case 'window':
      return getOrBake('tile:window', () => {
        const m = new VoxelModel(32, 12, 44);
        m.box(0, 0, 0, 32, 12, 4, '#2b3642');
        m.box(0, 0, 4, 32, 11, 14, '#485869');
        m.box(0, 0, 18, 32, 12, 2, '#cbd5e1');
        m.box(0, 0, 20, 32, 11, 22, '#697b8e');
        m.box(0, 0, 42, 32, 12, 2, '#3a4756');
        // Window cutout + glass
        m.box(3, 1, 18, 26, 10, 21, '#243040');
        m.box(5, 2, 20, 10, 8, 17, '#7dd3fc');
        m.box(17, 2, 20, 10, 8, 17, '#7dd3fc');
        m.box(15, 2, 20, 2, 8, 17, '#334155');
        m.box(5, 2, 28, 22, 8, 2, '#334155');
        return m;
      });
    case 'divider_blue':
      return getOrBake('tile:div_blue', () => {
        const m = new VoxelModel(32, 8, 22);
        m.box(0, 0, 0, 32, 8, 3, '#1e293b');
        m.box(0, 1, 3, 32, 6, 17, '#3b5998');
        m.box(0, 0, 20, 32, 8, 2, '#60a5fa');
        return m;
      });
    case 'divider_amber':
      return getOrBake('tile:div_amber', () => {
        const m = new VoxelModel(32, 8, 22);
        m.box(0, 0, 0, 32, 8, 3, '#451a03');
        m.box(0, 1, 3, 32, 6, 17, '#b45309');
        m.box(0, 0, 20, 32, 8, 2, '#fbbf24');
        return m;
      });
    case 'wall_side':
      return getOrBake('tile:wall_side', () => {
        const m = new VoxelModel(12, 32, 44);
        m.box(0, 0, 0, 12, 32, 4, '#2b3642'); // baseboard
        m.box(0, 0, 4, 11, 32, 14, '#485869'); // wainscot
        m.box(0, 0, 18, 12, 32, 2, '#cfd6e0'); // chair rail
        m.box(0, 0, 20, 11, 32, 22, '#697b8e'); // main wall
        m.box(0, 0, 42, 12, 32, 2, '#3a4756'); // crown cap
        return m;
      });
    case 'window_side':
      return getOrBake('tile:window_side', () => {
        const m = new VoxelModel(12, 32, 44);
        m.box(0, 0, 0, 12, 32, 4, '#2b3642');
        m.box(0, 0, 4, 11, 32, 14, '#485869');
        m.box(0, 0, 18, 12, 32, 2, '#cbd5e1');
        m.box(0, 0, 20, 11, 32, 22, '#697b8e');
        m.box(0, 0, 42, 12, 32, 2, '#3a4756');
        // Vertical window cutout + glass
        m.box(1, 3, 18, 10, 26, 21, '#243040');
        m.box(2, 5, 20, 8, 10, 17, '#7dd3fc');
        m.box(2, 17, 20, 8, 10, 17, '#7dd3fc');
        m.box(2, 15, 20, 8, 2, 17, '#334155');
        m.box(2, 5, 28, 8, 22, 2, '#334155');
        return m;
      });
    case 'divider_blue_v':
      return getOrBake('tile:div_blue_v', () => {
        const m = new VoxelModel(8, 32, 22);
        m.box(0, 0, 0, 8, 32, 3, '#1e293b');
        m.box(1, 0, 3, 6, 32, 17, '#3b5998');
        m.box(0, 0, 20, 8, 32, 2, '#60a5fa');
        return m;
      });
    case 'divider_amber_v':
      return getOrBake('tile:div_amber_v', () => {
        const m = new VoxelModel(8, 32, 22);
        m.box(0, 0, 0, 8, 32, 3, '#451a03');
        m.box(1, 0, 3, 6, 32, 17, '#b45309');
        m.box(0, 0, 20, 8, 32, 2, '#fbbf24');
        return m;
      });
    case 'glass_wall':
      return getOrBake('tile:glass_wall', () => {
        const m = new VoxelModel(32, 8, 42);
        m.box(0, 0, 0, 32, 8, 3, '#334155');
        m.box(0, 1, 3, 2, 6, 36, '#475569');
        m.box(30, 1, 3, 2, 6, 36, '#475569');
        m.box(2, 2, 3, 28, 4, 18, '#7dd3fc');
        m.box(2, 2, 21, 28, 4, 18, '#bae6fd');
        m.box(6, 2, 24, 6, 4, 5, '#e0f2fe');
        m.box(20, 2, 12, 6, 4, 5, '#e0f2fe');
        m.box(0, 0, 39, 32, 8, 3, '#64748b');
        return m;
      });
    case 'glass_wall_v':
      return getOrBake('tile:glass_wall_v', () => {
        const m = new VoxelModel(8, 32, 42);
        m.box(0, 0, 0, 8, 32, 3, '#334155');
        m.box(1, 0, 3, 6, 2, 36, '#475569');
        m.box(1, 30, 3, 6, 2, 36, '#475569');
        m.box(2, 2, 3, 4, 28, 18, '#7dd3fc');
        m.box(2, 2, 21, 4, 28, 18, '#bae6fd');
        m.box(2, 6, 24, 4, 6, 5, '#e0f2fe');
        m.box(2, 20, 12, 4, 6, 5, '#e0f2fe');
        m.box(0, 0, 39, 8, 32, 3, '#64748b');
        return m;
      });
    case 'railing':
      return getOrBake('tile:railing', () => {
        const m = new VoxelModel(32, 8, 22);
        // Bottom curb track
        m.box(0, 1, 0, 32, 6, 3, '#334155');
        // Translucent-feel sky glass balustrade core
        m.box(2, 3, 3, 28, 2, 14, '#7dd3fc');
        m.box(2, 3, 11, 28, 2, 6, '#bae6fd');
        m.box(6, 3, 11, 5, 2, 4, '#e0f2fe');
        m.box(21, 3, 7, 4, 2, 4, '#e0f2fe');
        // Brushed aluminum vertical posts
        m.box(0, 1, 3, 2, 6, 16, '#475569');
        m.box(15, 2, 3, 2, 4, 16, '#64748b');
        m.box(30, 1, 3, 2, 6, 16, '#475569');
        // Sleek brushed top handrail
        m.box(0, 1, 19, 32, 6, 2, '#64748b');
        m.box(0, 1, 21, 32, 6, 1, '#e2e8f0');
        return m;
      });
    case 'railing_v':
      return getOrBake('tile:railing_v', () => {
        const m = new VoxelModel(8, 32, 22);
        // Bottom curb track
        m.box(1, 0, 0, 6, 32, 3, '#334155');
        // Sky glass balustrade core
        m.box(3, 2, 3, 2, 28, 14, '#7dd3fc');
        m.box(3, 2, 11, 2, 28, 6, '#bae6fd');
        m.box(3, 6, 11, 2, 5, 4, '#e0f2fe');
        m.box(3, 21, 7, 2, 4, 4, '#e0f2fe');
        // Brushed aluminum posts
        m.box(1, 0, 3, 6, 2, 16, '#475569');
        m.box(2, 15, 3, 4, 2, 16, '#64748b');
        m.box(1, 30, 3, 6, 2, 16, '#475569');
        // Top brushed handrail
        m.box(1, 0, 19, 6, 32, 2, '#64748b');
        m.box(1, 0, 21, 6, 32, 1, '#e2e8f0');
        return m;
      });
    case 'wall_arcade':
      return getOrBake('tile:wall_arcade', () => {
        const m = new VoxelModel(32, 32, 40);
        // Baseboard & dark indigo structure
        m.box(0, 0, 0, 32, 32, 4, '#0c091a');
        m.box(0, 0, 4, 32, 32, 34, '#221a45');
        m.box(0, 0, 16, 32, 32, 2, '#a21caf');
        m.box(0, 0, 17, 32, 32, 1, '#f0abfc');
        m.box(0, 0, 30, 32, 32, 2, '#0891b2');
        m.box(0, 0, 31, 32, 32, 1, '#22d3ee');
        m.box(0, 0, 38, 32, 32, 2, '#130f26');
        return m;
      });
    default:
      return null;
  }
}

export function getAutoWallStack(family: AutoWallFamily, mask: number): SpriteStack {
  return getOrBake(`autowall:${family}:${mask}`, () => {
    const H = family === 'glass' ? 42 : family === 'wall_side' ? 44 : 22;
    const m = new VoxelModel(32, 32, H);

    const drawSeg = (x: number, y: number, w: number, d: number) => {
      if (family === 'glass') {
        m.box(x, y, 0, w, d, 3, '#334155');
        m.box(x, y, 3, w, d, 18, '#7dd3fc');
        m.box(x, y, 21, w, d, 18, '#bae6fd');
        m.box(x, y, 39, w, d, 3, '#64748b');
      } else if (family === 'divider_blue') {
        m.box(x, y, 0, w, d, 3, '#1e293b');
        m.box(x, y, 3, w, d, 17, '#3b5998');
        m.box(x, y, 20, w, d, 2, '#60a5fa');
      } else if (family === 'divider_amber') {
        m.box(x, y, 0, w, d, 3, '#451a03');
        m.box(x, y, 3, w, d, 17, '#b45309');
        m.box(x, y, 20, w, d, 2, '#fbbf24');
      } else {
        m.box(x, y, 0, w, d, 4, '#2b3642');
        m.box(x, y, 4, w, d, 14, '#485869');
        m.box(x, y, 18, w, d, 2, '#cfd6e0');
        m.box(x, y, 20, w, d, 22, '#697b8e');
        m.box(x, y, 42, w, d, 2, '#3a4756');
      }
    };

    if (family === 'wall_side') {
      drawSeg(10, 10, 12, 12);
      if (mask & 1) drawSeg(10, 0, 12, 12); // N
      if (mask & 2) drawSeg(20, 10, 12, 12); // E
      if (mask & 4) drawSeg(10, 20, 12, 12); // S
      if (mask & 8) drawSeg(0, 10, 12, 12); // W
    } else if (family === 'glass') {
      const N = (mask & 1) !== 0;
      const E = (mask & 2) !== 0;
      const S = (mask & 4) !== 0;
      const W = (mask & 8) !== 0;
      const isStraightH = !N && !S && E && W;
      const isStraightV = N && S && !E && !W;
      const isJunction = (N || S) && (E || W);

      if (isStraightH) {
        // One continuous horizontal glass pane (no middle post)
        m.box(0, 13, 0, 32, 6, 3, '#334155');
        m.box(0, 13, 3, 32, 6, 18, '#7dd3fc');
        m.box(0, 13, 21, 32, 6, 18, '#bae6fd');
        m.box(8, 13, 22, 6, 6, 5, '#e0f2fe');
        m.box(0, 13, 39, 32, 6, 3, '#64748b');
      } else if (isStraightV) {
        // One continuous vertical glass pane (no middle post)
        m.box(13, 0, 0, 6, 32, 3, '#334155');
        m.box(13, 0, 3, 6, 32, 18, '#7dd3fc');
        m.box(13, 0, 21, 6, 32, 18, '#bae6fd');
        m.box(13, 8, 22, 6, 6, 5, '#e0f2fe');
        m.box(13, 0, 39, 6, 32, 3, '#64748b');
      } else {
        if (N) drawSeg(13, 0, 6, 14);
        if (E) drawSeg(18, 13, 14, 6);
        if (S) drawSeg(13, 18, 6, 14);
        if (W) drawSeg(0, 13, 14, 6);
        if (isJunction) {
          m.box(12, 12, 0, 8, 8, 39, '#475569');
          m.box(12, 12, 39, 8, 8, 3, '#64748b');
        } else {
          // Doorway end-cap post
          m.box(13, 13, 0, 6, 6, 39, '#475569');
          m.box(13, 13, 39, 6, 6, 3, '#64748b');
        }
      }
    } else {
      if (mask & 1) drawSeg(12, 0, 8, 13); // N
      if (mask & 2) drawSeg(19, 12, 13, 8); // E
      if (mask & 4) drawSeg(12, 19, 8, 13); // S
      if (mask & 8) drawSeg(0, 12, 13, 8); // W
      drawSeg(12, 12, 8, 8);
    }

    return m;
  });
}

export function getWallBridgeStack(
  family: 'glass' | 'divider_blue' | 'divider_amber',
  dir: 'n' | 'e' | 's' | 'w'
): SpriteStack {
  return getOrBake(`wallbridge:${family}:${dir}`, () => {
    const H = family === 'glass' ? 42 : 22;
    const isNS = dir === 'n' || dir === 's';
    const thick = family === 'glass' ? 6 : 8;
    const w = isNS ? thick : 14;
    const d = isNS ? 14 : thick;
    const m = new VoxelModel(w, d, H);
    if (family === 'glass') {
      m.box(0, 0, 0, w, d, 3, '#334155');
      m.box(0, 0, 3, w, d, 18, '#7dd3fc');
      m.box(0, 0, 21, w, d, 18, '#bae6fd');
      m.box(0, 0, 39, w, d, 3, '#64748b');
    } else if (family === 'divider_blue') {
      m.box(0, 0, 0, w, d, 3, '#1e293b');
      m.box(0, 0, 3, w, d, 17, '#3b5998');
      m.box(0, 0, 20, w, d, 2, '#60a5fa');
    } else {
      m.box(0, 0, 0, w, d, 3, '#451a03');
      m.box(0, 0, 3, w, d, 17, '#b45309');
      m.box(0, 0, 20, w, d, 2, '#fbbf24');
    }
    return m;
  });
}

export function getChairStack(color: string, dir: Direction): SpriteStack {
  return getOrBake(`chair:${color}:${dir}`, () => {
    const m = new VoxelModel(26, 26, 24);
    // Wheels / base
    m.box(11, 11, 0, 4, 4, 4, '#1e293b');
    m.box(6, 12, 0, 14, 2, 2, '#334155');
    m.box(12, 6, 0, 2, 14, 2, '#334155');
    // Seat cushion
    m.box(5, 5, 5, 16, 16, 4, color);
    m.box(6, 6, 9, 14, 14, 1, shadeHex(color, 1.15));
    // Backrest positioned opposite facing direction
    if (dir === 'up') {
      m.box(5, 18, 9, 16, 3, 14, shadeHex(color, 0.85));
    } else if (dir === 'down') {
      m.box(5, 5, 9, 16, 3, 14, shadeHex(color, 0.85));
    } else if (dir === 'left') {
      m.box(18, 5, 9, 3, 16, 14, shadeHex(color, 0.85));
    } else {
      m.box(5, 5, 9, 3, 16, 14, shadeHex(color, 0.85));
    }
    return m;
  });
}

export function getDeskStack(
  custom: DeskCustomization | undefined,
  lit: boolean,
  stickyColor?: string
): SpriteStack {
  const mon = custom?.monitorStyle ?? 'none';
  const lamp = custom?.lampStyle ?? 'none';
  const plant = custom?.plantStyle ?? 'none';
  const mug = custom?.mugStyle ?? 'none';
  const plush = custom?.plushieStyle ?? 'none';
  const resolvedSticky =
    stickyColor && stickyColor.trim().length > 0 ? stickyColor.trim() : '';
  const key = resolvedSticky
    ? `desk:v2:${mon}:${lit ? 1 : 0}:${lamp}:${plant}:${mug}:${plush}:st:${resolvedSticky}`
    : `desk:v2:${mon}:${lit ? 1 : 0}:${lamp}:${plant}:${mug}:${plush}`;

  return getOrBake(key, () => {
    const stackH =
      mon === 'quad' || mon === 'quad_wing' || mon === 'hexa' ? 44 : 34;
    const m = new VoxelModel(60, 30, stackH);
    // Legs
    m.box(3, 3, 0, 4, 24, 14, '#334155');
    m.box(53, 3, 0, 4, 24, 14, '#334155');
    // Tabletop
    m.box(1, 2, 14, 58, 26, 3, '#9c6635');
    m.box(2, 3, 17, 56, 24, 1, '#b37942');
    if (mon !== 'none') {
      // Desk mat + keyboard
      m.box(18, 13, 18, 24, 10, 1, '#1e293b');
      m.box(21, 15, 19, 14, 5, 1, '#94a3b8');

      // Monitor setup (uniform cyan for all modern displays, flush bezel-to-bezel)
      const offScr = '#1e293b';
      const scr = lit ? '#38bdf8' : offScr;
      if (mon === 'single') {
        m.box(27, 6, 18, 6, 4, 4, '#334155');
        m.box(19, 5, 21, 22, 3, 10, '#475569');
        m.box(20, 8, 22, 20, 1, 8, scr);
      } else if (mon === 'dual') {
        m.box(19, 6, 18, 4, 3, 4, '#334155');
        m.box(37, 6, 18, 4, 3, 4, '#334155');
        m.box(14, 5, 21, 16, 3, 10, '#475569');
        m.box(30, 5, 21, 16, 3, 10, '#475569');
        m.box(15, 8, 22, 14, 1, 8, scr);
        m.box(31, 8, 22, 14, 1, 8, scr);
      } else if (mon === 'ultrawide') {
        m.box(27, 6, 18, 6, 4, 4, '#334155');
        m.box(13, 5, 21, 34, 3, 10, '#475569');
        m.box(14, 8, 22, 32, 1, 8, scr);
      } else if (mon === 'triple') {
        // Wide triple mount
        m.box(27, 5, 18, 6, 3, 5, '#334155');
        m.box(11, 5, 22, 38, 2, 2, '#334155');
        // Flush bezel-to-bezel 3-screen wraparound
        m.box(7, 5, 21, 14, 3, 10, '#475569');
        m.box(8, 8, 22, 12, 1, 8, scr);
        m.box(21, 4, 21, 18, 3, 10, '#475569');
        m.box(22, 7, 22, 16, 1, 8, scr);
        m.box(39, 5, 21, 14, 3, 10, '#475569');
        m.box(40, 8, 22, 12, 1, 8, scr);
      } else if (mon === 'quad') {
        // Twin steel poles
        m.box(20, 4, 18, 2, 2, 20, '#334155');
        m.box(38, 4, 18, 2, 2, 20, '#334155');
        // Flush 2x2 wall
        m.box(13, 5, 20, 17, 3, 10, '#475569');
        m.box(14, 8, 21, 15, 1, 8, scr);
        m.box(30, 5, 20, 17, 3, 10, '#475569');
        m.box(31, 8, 21, 15, 1, 8, scr);
        m.box(13, 5, 30, 17, 3, 10, '#475569');
        m.box(14, 8, 31, 15, 1, 8, scr);
        m.box(30, 5, 30, 17, 3, 10, '#475569');
        m.box(31, 8, 31, 15, 1, 8, scr);
      } else if (mon === 'quad_wing') {
        // Rigging bars
        m.box(28, 4, 18, 4, 2, 20, '#334155');
        m.box(10, 5, 27, 40, 2, 2, '#334155');
        // Tall vertical portrait wings flush with stacked center pair
        m.box(8, 5, 20, 9, 3, 18, '#475569');
        m.box(9, 8, 21, 7, 1, 16, scr);
        m.box(43, 5, 20, 9, 3, 18, '#475569');
        m.box(44, 8, 21, 7, 1, 16, scr);
        m.box(17, 4, 20, 26, 3, 9, '#475569');
        m.box(18, 7, 21, 24, 1, 7, scr);
        m.box(17, 4, 29, 26, 3, 9, '#475569');
        m.box(18, 7, 30, 24, 1, 7, scr);
      } else if (mon === 'hexa') {
        // Heavy steel rigging
        m.box(14, 4, 18, 2, 2, 21, '#334155');
        m.box(44, 4, 18, 2, 2, 21, '#334155');
        m.box(8, 5, 29, 44, 2, 2, '#334155');
        // Uniform cyan desk-edge accent strip
        if (lit) {
          m.box(10, 3, 18, 40, 1, 1, '#38bdf8');
        }
        // Flush 3x2 6-screen command wall
        m.box(6, 5, 20, 14, 3, 10, '#475569');
        m.box(7, 8, 21, 12, 1, 8, scr);
        m.box(20, 4, 20, 20, 3, 10, '#475569');
        m.box(21, 7, 21, 18, 1, 8, scr);
        m.box(40, 5, 20, 14, 3, 10, '#475569');
        m.box(41, 8, 21, 12, 1, 8, scr);
        m.box(6, 5, 30, 14, 3, 10, '#475569');
        m.box(7, 8, 31, 12, 1, 8, scr);
        m.box(20, 4, 30, 20, 3, 10, '#475569');
        m.box(21, 7, 31, 18, 1, 8, scr);
        m.box(40, 5, 30, 14, 3, 10, '#475569');
        m.box(41, 8, 31, 12, 1, 8, scr);
      } else {
        m.box(20, 4, 18, 20, 12, 12, '#d6d3d1');
        m.box(22, 16, 20, 16, 1, 8, lit ? '#4ade80' : '#1c1917');
      }
    }

    // Lamp
    if (lamp !== 'none') {
      const shade =
        lamp === 'green' ? '#16a34a' : lamp === 'neon' ? '#ec4899' : '#fbbf24';
      m.box(5, 5, 18, 4, 4, 2, '#475569');
      m.box(6, 6, 20, 2, 2, 6, '#64748b');
      m.box(4, 5, 25, 6, 6, 4, shade);
    }

    // Desk plant
    if (plant !== 'none') {
      m.box(49, 5, 18, 6, 6, 4, '#b45309');
      m.box(48, 4, 22, 8, 8, 5, plant === 'cactus' ? '#22c55e' : '#10b981');
    }

    // Mug
    if (mug !== 'none') {
      m.box(45, 16, 18, 4, 4, 4, '#f8fafc');
      m.box(46, 17, 22, 2, 2, 1, mug === 'matcha' ? '#4ade80' : '#78350f');
    }

    // Plushie
    if (plush !== 'none') {
      const col = plush === 'duck' ? '#facc15' : plush === 'cat' ? '#f8fafc' : '#22c55e';
      m.box(5, 16, 18, 6, 6, 6, col);
    }

    // Sticky note (matches 2D right-side desktop note)
    if (resolvedSticky) {
      m.box(50, 15, 18, 6, 5, 1, resolvedSticky);
      m.box(52, 15, 18, 2, 1, 1, shadeHex(resolvedSticky, 0.8));
    }

    return m;
  });
}

export function getFurnitureStack(
  item: FurnitureItem,
  options?: { lampLit?: boolean }
): SpriteStack | null {
  const type: FurnitureType = item.type;

  if (type === 'floor_lamp') {
    const lit = options?.lampLit !== false;
    return getOrBake(`furn:floor_lamp:${lit ? 1 : 0}`, () => {
      const m = new VoxelModel(24, 24, 42);
      m.cyl(12, 12, 0, 5, 3, '#334155');
      m.cyl(12, 12, 3, 1.5, 26, '#475569');
      m.cyl(12, 12, 28, 7, 10, lit ? '#fde68a' : '#78716c');
      m.cyl(12, 12, 38, 5, 2, lit ? '#f59e0b' : '#57534e');
      return m;
    });
  }

  switch (type) {
    case 'conf_table':
      return getOrBake('furn:conf_table', () => {
        const m = new VoxelModel(120, 56, 20);
        m.box(10, 8, 0, 8, 40, 14, '#3f2a1d');
        m.box(102, 8, 0, 8, 40, 14, '#3f2a1d');
        m.box(2, 2, 14, 116, 52, 4, '#8b5e3c');
        m.box(4, 4, 18, 112, 48, 1, '#a4714a');
        m.box(40, 23, 19, 40, 10, 1, '#334155');
        m.box(88, 16, 19, 14, 10, 2, '#475569');
        return m;
      });
    case 'coffee_machine':
      return getOrBake('furn:coffee_machine', () => {
        const m = new VoxelModel(28, 28, 34);
        m.box(2, 2, 0, 24, 24, 14, '#78350f');
        m.box(3, 3, 14, 22, 22, 18, '#475569');
        m.box(6, 20, 16, 16, 4, 8, '#1e293b');
        m.box(10, 21, 16, 6, 3, 4, '#f8fafc');
        m.box(5, 5, 32, 18, 18, 2, '#94a3b8');
        return m;
      });
    case 'vending_machine':
      return getOrBake('furn:vending_machine', () => {
        const m = new VoxelModel(28, 28, 44);
        m.box(2, 2, 0, 24, 24, 42, '#b91c1c');
        m.box(4, 22, 14, 14, 4, 24, '#bae6fd');
        m.box(19, 22, 14, 5, 4, 24, '#1e293b');
        m.box(4, 22, 5, 20, 4, 6, '#1e293b');
        return m;
      });
    case 'water_cooler':
      return getOrBake('furn:water_cooler', () => {
        const m = new VoxelModel(24, 24, 38);
        m.box(5, 5, 0, 14, 14, 22, '#e2e8f0');
        m.cyl(12, 12, 22, 6, 14, '#38bdf8');
        m.cyl(12, 12, 34, 4, 2, '#bae6fd');
        return m;
      });
    case 'kitchen_counter':
      return getOrBake('furn:kitchen_counter', () => {
        const m = new VoxelModel(60, 28, 20);
        m.box(1, 2, 0, 58, 24, 16, '#64748b');
        m.box(0, 1, 16, 60, 26, 3, '#e2e8f0');
        m.box(8, 6, 17, 16, 14, 2, '#94a3b8');
        return m;
      });
    case 'sofa':
      return getOrBake('furn:sofa', () => {
        const m = new VoxelModel(92, 30, 22);
        m.box(2, 2, 0, 88, 26, 8, '#312e81');
        m.box(8, 6, 8, 76, 20, 4, '#4f46e5');
        m.box(2, 2, 8, 88, 6, 13, '#3730a3');
        m.box(2, 2, 8, 6, 26, 9, '#3730a3');
        m.box(84, 2, 8, 6, 26, 9, '#3730a3');
        return m;
      });
    case 'bookshelf':
      return getOrBake('furn:bookshelf', () => {
        const m = new VoxelModel(60, 24, 42);
        m.box(2, 2, 0, 56, 20, 42, '#5c3a21');
        m.carve(4, 12, 4, 52, 10, 34);
        for (const sz of [6, 18, 30]) {
          m.box(4, 6, sz, 52, 14, 2, '#7c4d2b');
          const cols = ['#ef4444', '#3b82f6', '#fbbf24', '#10b981', '#a855f7'];
          for (let bx = 6, i = 0; bx < 52; bx += 5, i++) {
            m.box(bx, 10, sz + 2, 4, 8, 8, cols[(i + sz) % cols.length]);
          }
        }
        return m;
      });
    case 'shelf':
      return getOrBake('furn:shelf:v2', () => {
        const m = new VoxelModel(28, 16, 36);
        // 4 ultra-slim 1x1 steel corner legs (zero back/side walls)
        m.box(3, 3, 0, 1, 1, 35, '#475569');
        m.box(24, 3, 0, 1, 1, 35, '#475569');
        m.box(3, 12, 0, 1, 1, 35, '#475569');
        m.box(24, 12, 0, 1, 1, 35, '#475569');
        // 4 thin light-oak shelf boards with wide open air gaps
        for (const sz of [5, 14, 23, 32]) {
          m.box(3, 3, sz, 22, 10, 1, '#a87642');
          m.box(3, 3, sz + 1, 22, 10, 1, '#e2b47d');
        }
        return m;
      });
    case 'cabinet':
      return getOrBake('furn:cabinet', () => {
        const m = new VoxelModel(60, 24, 22);
        // 4 short dark legs
        m.box(4, 4, 0, 3, 3, 3, '#3f2512');
        m.box(53, 4, 0, 3, 3, 3, '#3f2512');
        m.box(4, 17, 0, 3, 3, 3, '#3f2512');
        m.box(53, 17, 0, 3, 3, 3, '#3f2512');
        // Main wooden body
        m.box(3, 3, 3, 54, 18, 16, '#854d27');
        // Light-oak overhanging top slab
        m.box(2, 2, 19, 56, 20, 2, '#c89158');
        m.box(3, 3, 21, 54, 18, 1, '#dfb27e');
        // Two front doors + center seam + handles
        m.box(5, 20, 5, 24, 2, 12, '#a66b3a');
        m.box(31, 20, 5, 24, 2, 12, '#a66b3a');
        m.box(29, 20, 5, 2, 2, 12, '#5c3317');
        m.box(26, 21, 9, 2, 2, 5, '#334155');
        m.box(32, 21, 9, 2, 2, 5, '#334155');
        return m;
      });
    case 'plant':
      return getOrBake('furn:plant', () => {
        const m = new VoxelModel(24, 24, 34);
        m.cyl(12, 12, 0, 6, 10, '#b45309');
        m.cyl(12, 12, 9, 7, 2, '#d97706');
        m.cyl(12, 12, 11, 2, 6, '#78350f');
        m.cyl(12, 12, 16, 8, 9, '#15803d');
        m.cyl(10, 10, 23, 6, 6, '#22c55e');
        m.cyl(14, 13, 25, 5, 5, '#4ade80');
        return m;
      });
    case 'whiteboard':
      return getOrBake('furn:whiteboard', () => {
        const m = new VoxelModel(60, 18, 38);
        m.box(6, 7, 0, 4, 4, 34, '#475569');
        m.box(50, 7, 0, 4, 4, 34, '#475569');
        m.box(4, 6, 12, 52, 6, 24, '#64748b');
        m.box(6, 8, 14, 48, 4, 20, '#f8fafc');
        m.box(10, 11, 24, 18, 1, 2, '#3b82f6');
        m.box(34, 11, 18, 10, 1, 8, '#fef08a');
        return m;
      });
    case 'jukebox':
      return getOrBake('furn:jukebox', () => {
        const m = new VoxelModel(26, 26, 38);
        m.box(2, 2, 0, 22, 22, 30, '#7c2d12');
        m.box(4, 4, 30, 18, 18, 6, '#facc15');
        m.box(5, 22, 16, 16, 3, 14, '#38bdf8');
        m.box(7, 22, 19, 12, 3, 8, '#f472b6');
        return m;
      });
    case 'ping_pong':
      return getOrBake('furn:ping_pong', () => {
        const m = new VoxelModel(88, 56, 22);
        m.box(10, 8, 0, 6, 40, 14, '#1e293b');
        m.box(72, 8, 0, 6, 40, 14, '#1e293b');
        m.box(2, 2, 14, 84, 52, 3, '#047857');
        m.box(2, 2, 17, 84, 52, 1, '#f8fafc');
        m.box(4, 4, 17, 80, 48, 1, '#047857');
        m.box(43, 2, 18, 2, 52, 4, '#cbd5e1');
        return m;
      });
    case 'dartboard':
      return getOrBake('furn:dartboard', () => {
        const m = new VoxelModel(24, 20, 38);
        m.box(10, 8, 0, 4, 4, 22, '#64748b');
        m.box(6, 6, 0, 12, 8, 2, '#334155');
        m.box(3, 7, 16, 18, 6, 18, '#1e293b');
        m.box(5, 11, 18, 14, 3, 14, '#ef4444');
        m.box(8, 12, 21, 8, 3, 8, '#22c55e');
        m.box(10, 13, 23, 4, 3, 4, '#facc15');
        return m;
      });
    case 'reception_desk':
      return getOrBake('furn:reception_desk', () => {
        const m = new VoxelModel(92, 28, 24);
        m.box(2, 2, 0, 88, 24, 18, '#334155');
        m.box(6, 24, 10, 80, 3, 3, '#38bdf8');
        m.box(1, 1, 18, 90, 26, 3, '#cbd5e1');
        m.box(38, 8, 21, 16, 4, 7, '#0f172a');
        return m;
      });
    case 'cafe_table':
      return getOrBake('furn:cafe_table', () => {
        const m = new VoxelModel(26, 26, 20);
        m.cyl(13, 13, 0, 5, 2, '#334155');
        m.cyl(13, 13, 2, 2, 13, '#475569');
        m.cyl(13, 13, 15, 11, 3, '#b45309');
        m.cyl(13, 13, 18, 10, 1, '#f59e0b');
        return m;
      });
    case 'filing_cabinet':
      return getOrBake('furn:filing_cabinet', () => {
        const m = new VoxelModel(24, 24, 30);
        m.box(3, 3, 0, 18, 18, 28, '#475569');
        m.box(3, 3, 28, 18, 18, 2, '#64748b');
        for (const dz of [4, 12, 20]) {
          m.box(5, 20, dz, 14, 2, 6, '#94a3b8');
          m.box(9, 21, dz + 2, 6, 2, 2, '#1e293b');
        }
        return m;
      });
    case 'atrium_tree':
      return getOrBake('furn:atrium_tree:v2', () => {
        const m = new VoxelModel(92, 92, 58);
        const cx = 46;
        const cy = 46;

        // Smooth low-frequency warm walnut wood (3 cohesive tones)
        const woodGrain = (ix: number, iy: number, phase = 0): string => {
          const v =
            Math.sin(ix * 0.14 + iy * 0.06 + phase + Math.sin(iy * 0.15 + phase) * 0.7) * 0.7 +
            Math.sin(ix * 0.06 - iy * 0.12 + phase) * 0.3;
          if (v > 0.36) return '#b4855e';
          if (v > -0.34) return '#9e704b';
          return '#865b3a';
        };

        // Smooth matte concrete shaded purely by cylindrical circumference angle (zero speckle noise)
        const concreteTone = (dx: number, dy: number): string => {
          const ang = Math.atan2(dy, dx);
          const lit = Math.cos(ang - 2.35);
          if (lit > 0.5) return '#9298a0';
          if (lit > 0.0) return '#868c94';
          if (lit > -0.5) return '#787e86';
          return '#6a7078';
        };

        const setRadialWoodDisk = (dx: number, dy: number, z0: number, z1: number, r: number, phase: number) => {
          const r2 = r * r;
          for (let iy = Math.floor(dy - r); iy <= Math.ceil(dy + r); iy++) {
            for (let ix = Math.floor(dx - r); ix <= Math.ceil(dx + r); ix++) {
              const dist2 = (ix + 0.5 - dx) ** 2 + (iy + 0.5 - dy) ** 2;
              if (dist2 <= r2) {
                for (let iz = z0; iz <= z1; iz++) {
                  m.set(ix, iy, iz, iz === z0 ? '#553721' : woodGrain(ix, iy, phase));
                }
              }
            }
          }
        };

        // 1. Recessed concrete plinth (z=0..3, r=25)
        m.cyl(cx, cy, 0, 25, 4, '#4a4f57');

        // 2. Wide circular smooth walnut bench (z=4..7, r=31)
        m.cyl(cx, cy, 4, 31, 2, '#553721');
        for (let iy = cy - 32; iy <= cy + 32; iy++) {
          for (let ix = cx - 32; ix <= cx + 32; ix++) {
            const dist = Math.hypot(ix + 0.5 - cx, iy + 0.5 - cy);
            if (dist <= 31) {
              m.set(ix, iy, 6, woodGrain(ix, iy, 0.25));
              m.set(ix, iy, 7, woodGrain(ix, iy, 0.25));
            }
          }
        }

        // 3. Six cantilevered round wooden stools on sleek matte-black steel L-arms
        const stoolAngles = [70, 110, 190, 230, 310, 350];
        for (let si = 0; si < stoolAngles.length; si++) {
          const rad = (stoolAngles[si] * Math.PI) / 180;
          const cos = Math.cos(rad);
          const sin = Math.sin(rad);
          for (let rr = 24; rr <= 37.5; rr += 0.7) {
            const ax = cx + cos * rr;
            const ay = cy + sin * rr;
            m.box(ax - 0.9, ay - 0.9, 1, 2.0, 2.0, 2.2, '#161a20');
          }
          const sx = cx + cos * 37.5;
          const sy = cy + sin * 37.5;
          m.cyl(sx, sy, 2, 1.4, 6, '#161a20');
          setRadialWoodDisk(sx, sy, 8, 10, 7.5, si * 0.9);
        }

        // 4. Central smooth grey concrete cylinder planter (z=7..19, r=16.5)
        for (let iz = 7; iz <= 19; iz++) {
          for (let iy = cy - 17; iy <= cy + 17; iy++) {
            for (let ix = cx - 17; ix <= cx + 17; ix++) {
              const dx = ix + 0.5 - cx;
              const dy = iy + 0.5 - cy;
              const dist = Math.hypot(dx, dy);
              if (dist <= 16.5) {
                if (iz >= 17 && dist <= 14.5) {
                  m.set(ix, iy, iz, '#3b2c20'); // dark potting soil
                } else {
                  m.set(ix, iy, iz, concreteTone(dx, dy));
                }
              }
            }
          }
        }

        // 5. Clean black metal mesh planter collar (z=19..24, r=15.5..17)
        for (let iz = 19; iz <= 24; iz++) {
          for (let iy = cy - 18; iy <= cy + 18; iy++) {
            for (let ix = cx - 18; ix <= cx + 18; ix++) {
              const dx = ix + 0.5 - cx;
              const dy = iy + 0.5 - cy;
              const dist = Math.hypot(dx, dy);
              if (dist < 15.5 || dist > 17) continue;
              if (iz === 19 || iz === 23 || iz === 24) {
                m.set(ix, iy, iz, '#161a20');
              } else {
                const ang = Math.atan2(dy, dx);
                const seg = Math.floor(((ang + Math.PI) * 12) / Math.PI);
                if (seg % 4 === 0 || (seg + iz) % 2 === 0) {
                  m.set(ix, iy, iz, '#1d232c');
                }
              }
            }
          }
        }

        // 6. Smooth cohesive lush tropical foliage bed (z=21..29)
        const shrubCols = ['#194c28', '#266b3a', '#3c8d4d', '#5fb066'];
        const lobes: [number, number, number, number, number, number, number][] = [
          [cx - 10.5, cy - 6, 23, 7.5, 6, 3.4, 0],
          [cx + 9, cy - 7.5, 23, 7.5, 6, 3.4, 0],
          [cx - 9, cy + 9, 23, 7.5, 6, 3.4, 1],
          [cx + 10.5, cy + 7.5, 23, 7.5, 6, 3.4, 1],
          [cx - 14.2, cy + 1.5, 22, 6.4, 5, 2.8, 2],
          [cx + 14.2, cy - 1, 22, 6.4, 5, 2.8, 2],
          [cx, cy - 12, 23.5, 7.2, 5.2, 3, 2],
          [cx - 1.5, cy + 12, 23.5, 7.2, 5.2, 3, 2],
          [cx - 6, cy - 1.5, 26, 6.8, 6, 3.2, 2],
          [cx + 6, cy + 3, 26, 6.8, 6, 3.2, 3],
          [cx + 3.8, cy - 6.8, 26.8, 5.8, 5.2, 3, 3],
          [cx - 7.5, cy + 5.2, 26.8, 5.6, 4.8, 2.8, 3],
          [cx, cy + 1.5, 27.5, 6.4, 6.4, 2.6, 1],
        ];
        for (const [lx, ly, lz, rx, ry, rz, ci] of lobes) {
          m.ellipsoid(lx, ly, lz, rx, ry, rz, shrubCols[ci]);
        }

        // 7. Smooth curved tree trunk & upward branches (z=20..50) + cohesive canopy (z=36..52)
        const drawLine3D = (
          x0: number,
          y0: number,
          z0: number,
          x1: number,
          y1: number,
          z1: number,
          r0: number,
          r1: number,
          col: string
        ) => {
          const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0, z1 - z0) * 1.5);
          for (let i = 0; i <= steps; i++) {
            const t = steps === 0 ? 0 : i / steps;
            const px = x0 + (x1 - x0) * t;
            const py = y0 + (y1 - y0) * t;
            const pz = z0 + (z1 - z0) * t;
            const rr = r0 + (r1 - r0) * t;
            m.ellipsoid(px, py, pz, rr, rr, Math.max(1, rr * 0.9), col);
          }
        };

        drawLine3D(cx, cy, 20, cx - 1.5, cy + 0.8, 29, 2.0, 1.7, '#604e41');
        drawLine3D(cx - 1.5, cy + 0.8, 29, cx + 0.8, cy - 0.8, 36, 1.7, 1.4, '#786454');
        drawLine3D(cx + 1.5, cy - 0.8, 21, cx + 3, cy - 1.5, 35, 1.2, 1.0, '#604e41');

        drawLine3D(cx + 0.8, cy - 0.8, 36, cx - 10.5, cy - 6, 47.5, 1.1, 0.9, '#786454');
        drawLine3D(cx + 0.8, cy - 0.8, 36, cx + 9, cy - 8.2, 48, 1.1, 0.9, '#786454');
        drawLine3D(cx + 0.8, cy - 0.8, 36, cx - 8.2, cy + 9.5, 46.5, 1.1, 0.9, '#786454');
        drawLine3D(cx + 3, cy - 1.5, 35, cx + 11.2, cy + 7.5, 48.5, 1.1, 0.9, '#786454');
        drawLine3D(cx + 0.8, cy - 0.8, 36, cx + 0.8, cy + 1.5, 49.5, 1.1, 0.9, '#786454');

        const canopyCols = ['#245e33', '#367e46', '#53a15c', '#7ec47c'];
        const canopy: [number, number, number, number, number, number, number][] = [
          [cx - 11, cy - 6, 46.5, 8.2, 6.8, 4.0, 0],
          [cx + 9.8, cy - 8.2, 47.2, 8.2, 6.8, 4.0, 1],
          [cx - 8.2, cy + 9.5, 46, 7.6, 6.8, 3.8, 0],
          [cx + 11, cy + 7.5, 48, 7.6, 6.8, 3.8, 1],
          [cx, cy, 48.5, 9.6, 9, 4.0, 2],
          [cx - 5.2, cy - 10.5, 43, 6.0, 5.2, 3.4, 2],
          [cx + 7.5, cy + 1.5, 42, 6.0, 6.0, 3.4, 2],
          [cx - 6.8, cy + 3, 40.5, 5.6, 5.2, 3.0, 1],
          [cx - 9.8, cy - 4.5, 49.5, 5.4, 4.6, 2.6, 3],
          [cx + 8.2, cy - 6, 50.2, 5.4, 4.6, 2.6, 3],
          [cx + 1.5, cy + 3, 50.8, 6.0, 5.2, 2.6, 3],
          [cx + 9.8, cy + 6.8, 50, 4.8, 4.6, 2.6, 3],
        ];
        for (const [lx, ly, lz, rx, ry, rz, ci] of canopy) {
          m.ellipsoid(lx, ly, lz, rx, ry, rz, canopyCols[ci]);
        }

        // 8. Sleek flaring black perforated mesh funnel (z=32..57)
        for (let iy = 0; iy < 92; iy++) {
          for (let ix = 0; ix < 92; ix++) {
            const dx = ix + 0.5 - cx;
            const dy = iy + 0.5 - cy;
            const dist = Math.hypot(dx, dy);

            if (dist >= 14.5 && dist <= 16.5) {
              m.set(ix, iy, 32, '#14181e');
              m.set(ix, iy, 33, '#14181e');
            }
            if (dist >= 24 && dist <= 25.5) {
              m.set(ix, iy, 44, '#181d24');
              m.set(ix, iy, 45, '#181d24');
            }
            if (dist >= 34 && dist <= 36.5) {
              m.set(ix, iy, 55, '#11151b');
              m.set(ix, iy, 56, '#11151b');
              m.set(ix, iy, 57, '#2f3846');
            }
          }
        }

        // Clean diamond-lattice mesh shell (z=34..54)
        for (let iz = 34; iz < 55; iz++) {
          const r = 15.5 + ((iz - 33) / 22) * 19.5;
          const rMin = Math.floor(r - 1.2);
          const rMax = Math.ceil(r + 1.2);
          for (let iy = Math.max(0, Math.floor(cy - rMax)); iy <= Math.min(91, Math.ceil(cy + rMax)); iy++) {
            for (let ix = Math.max(0, Math.floor(cx - rMax)); ix <= Math.min(91, Math.ceil(cx + rMax)); ix++) {
              const dx = ix + 0.5 - cx;
              const dy = iy + 0.5 - cy;
              const dist = Math.hypot(dx, dy);
              if (dist < rMin || Math.abs(dist - r) > 0.85) continue;
              const angle = Math.atan2(dy, dx);
              if ((Math.floor(((angle + Math.PI) * 18) / Math.PI) + iz) % 2 === 0) {
                m.set(ix, iy, iz, '#1d232c');
              }
            }
          }
        }

        // 6 solid black diagonal structural ribs
        for (let ri = 0; ri < 6; ri++) {
          const rad = (ri * 60 * Math.PI) / 180;
          const cos = Math.cos(rad);
          const sin = Math.sin(rad);
          for (let iz = 33; iz <= 56; iz++) {
            const r = 15.5 + ((iz - 33) / 22) * 19.5;
            const px = cx + cos * r;
            const py = cy + sin * r;
            m.box(px - 0.8, py - 0.8, iz, 1.8, 1.8, 1.2, '#11151b');
          }
        }

        return m;
      });
    case 'elevator':
      return getOrBake('furn:elevator', () => {
        const m = new VoxelModel(60, 24, 48);
        // Outer steel shaft housing
        m.box(1, 0, 0, 58, 22, 46, '#334155');
        m.box(0, 0, 46, 60, 24, 2, '#64748b');
        // Threshold sill plate
        m.box(6, 20, 0, 44, 4, 2, '#cbd5e1');
        // Recessed stainless twin doors facing south (+y)
        m.box(7, 19, 2, 19, 3, 30, '#64748b');
        m.box(28, 19, 2, 19, 3, 30, '#64748b');
        m.box(10, 21, 3, 4, 1, 28, '#94a3b8');
        m.box(31, 21, 3, 4, 1, 28, '#94a3b8');
        // Dark center seam
        m.box(26, 19, 2, 2, 3, 30, '#0f172a');
        // Top transom indicator screen with amber/cyan LED bars
        m.box(8, 20, 34, 44, 3, 9, '#0f172a');
        m.box(12, 22, 37, 6, 1, 3, '#22d3ee');
        m.box(26, 22, 36, 8, 1, 5, '#facc15');
        m.box(42, 22, 37, 6, 1, 3, '#f472b6');
        // Call button panel on right jamb
        m.box(50, 21, 14, 6, 2, 12, '#1e293b');
        m.box(52, 22, 21, 2, 1, 3, '#22d3ee');
        m.box(52, 22, 16, 2, 1, 3, '#facc15');
        return m;
      });
    case 'stairs_up':
      return getOrBake('furn:stairs_up', () => {
        const m = new VoxelModel(60, 60, 28);
        // Side structural walls / stringers
        m.box(1, 1, 0, 4, 58, 22, '#334155');
        m.box(55, 1, 0, 4, 58, 22, '#334155');
        // Brushed steel handrails
        m.box(1, 1, 22, 4, 58, 2, '#94a3b8');
        m.box(55, 1, 22, 4, 58, 2, '#94a3b8');
        m.box(2, 1, 24, 2, 58, 1, '#e2e8f0');
        m.box(56, 1, 24, 2, 58, 1, '#e2e8f0');
        // 7 ascending warm oak steps toward +y (model forward; dir='up' rotates PI to ascend north)
        const treadColors = ['#785234', '#875d3c', '#966844', '#a5744e', '#b48058', '#c38d64', '#d19b72'];
        for (let i = 0; i < 7; i++) {
          const y0 = 1 + i * 8;
          const h = (i + 1) * 3;
          m.box(5, y0, 0, 50, 8, Math.max(1, h - 1), '#3f2818');
          m.box(5, y0, Math.max(1, h - 1), 50, 8, 1, treadColors[i]);
          // Subtle warm yellow chevron pointing forward (+y -> north when dir='up')
          if (i === 2 || i === 4) {
            m.box(28, y0 + 4, h, 4, 2, 1, '#fde047');
            m.box(25, y0 + 2, h, 10, 2, 1, '#fde047');
          }
        }
        return m;
      });
    case 'stairs_down':
      return getOrBake('furn:stairs_down', () => {
        const m = new VoxelModel(60, 60, 14);
        // Outer recessed stairwell rim
        m.box(1, 1, 0, 58, 58, 4, '#334155');
        // Carve interior stairwell opening
        m.carve(6, 4, 0, 48, 52, 4);
        // Dark stepping interior treads descending into shadow toward north
        const stepColors = ['#64748b', '#516075', '#404d61', '#313c4e', '#242d3d', '#18202c', '#0e141f'];
        for (let i = 0; i < 7; i++) {
          const y0 = 49 - i * 7;
          m.box(6, y0, i < 2 ? 1 : 0, 48, 7, 1, stepColors[i]);
        }
        // Brushed steel side rails framing stairwell
        m.box(1, 1, 4, 4, 58, 8, '#475569');
        m.box(55, 1, 4, 4, 58, 8, '#475569');
        m.box(1, 1, 12, 4, 58, 2, '#94a3b8');
        m.box(55, 1, 12, 4, 58, 2, '#94a3b8');
        // South threshold bar with sky-blue downward arrow marker
        m.box(5, 55, 4, 50, 4, 2, '#64748b');
        m.box(25, 55, 6, 10, 2, 1, '#38bdf8');
        m.box(28, 53, 6, 4, 2, 1, '#38bdf8');
        return m;
      });
    case 'arcade_cabinet': {
      const variant = item.meta?.variant ?? 'cyber';
      return getOrBake(`furn:arcade_cabinet:${variant}`, () => {
        const trim =
          variant === 'retro'
            ? '#f97316'
            : variant === 'synth'
            ? '#22d3ee'
            : variant === 'emerald'
            ? '#4ade80'
            : '#e879f9';
        const marquee =
          variant === 'retro'
            ? '#ef4444'
            : variant === 'synth'
            ? '#a855f7'
            : variant === 'emerald'
            ? '#10b981'
            : '#f472b6';
        const trimRight =
          variant === 'retro'
            ? '#facc15'
            : variant === 'synth'
            ? '#f472b6'
            : variant === 'emerald'
            ? '#22d3ee'
            : '#22d3ee';
        const m = new VoxelModel(26, 26, 44);
        // Main dark indigo cabinet shell
        m.box(2, 2, 0, 22, 18, 42, '#1e1b4b');
        // Vibrant side T-molding trim
        m.box(1, 2, 0, 1, 18, 42, trim);
        m.box(24, 2, 0, 1, 18, 42, trimRight);
        // Lower coin-door panel + glowing orange slots
        m.box(8, 19, 4, 10, 2, 10, '#0f172a');
        m.box(10, 20, 7, 2, 1, 4, '#f97316');
        m.box(14, 20, 7, 2, 1, 4, '#f97316');
        // Jutting slanted control deck with joystick + buttons
        m.box(2, 18, 16, 22, 7, 4, '#312e81');
        m.box(3, 19, 20, 20, 5, 1, '#4338ca');
        m.box(7, 21, 21, 1, 1, 2, '#94a3b8');
        m.box(6, 20, 23, 3, 3, 2, '#ef4444');
        m.box(15, 21, 21, 2, 2, 1, '#22d3ee');
        m.box(18, 20, 21, 2, 2, 1, '#facc15');
        m.box(20, 22, 21, 2, 2, 1, '#f472b6');
        // Recessed CRT screen with retro pixel game scene
        m.box(4, 19, 22, 18, 2, 12, '#090d1f');
        m.box(6, 20, 29, 3, 1, 2, '#4ade80');
        m.box(11, 20, 29, 3, 1, 2, '#4ade80');
        m.box(16, 20, 29, 3, 1, 2, '#4ade80');
        m.box(11, 20, 24, 4, 1, 2, '#22d3ee');
        m.box(12, 20, 26, 2, 1, 2, '#facc15');
        // Overhanging glowing backlit top marquee
        m.box(2, 4, 36, 22, 19, 7, '#1e1b4b');
        m.box(4, 21, 37, 18, 2, 5, marquee);
        m.box(6, 22, 38, 4, 1, 3, '#facc15');
        m.box(12, 22, 38, 3, 1, 3, '#f8fafc');
        m.box(17, 22, 38, 3, 1, 3, '#facc15');
        return m;
      });
    }
    case 'roulette_table':
      return getOrBake('furn:roulette_table', () => {
        const m = new VoxelModel(88, 56, 24);
        // Dark mahogany pedestal legs & center stretcher
        m.box(12, 10, 0, 8, 36, 12, '#3b1d0f');
        m.box(68, 10, 0, 8, 36, 12, '#3b1d0f');
        m.box(20, 24, 3, 48, 8, 4, '#4a2111');
        // Carved mahogany table body & skirt
        m.box(2, 2, 12, 84, 52, 4, '#5c2d16');
        m.box(2, 2, 16, 84, 52, 2, '#7c3f1e');
        // Gold brass corner accents
        m.box(2, 2, 16, 4, 4, 2, '#f59e0b');
        m.box(82, 2, 16, 4, 4, 2, '#f59e0b');
        m.box(2, 50, 16, 4, 4, 2, '#f59e0b');
        m.box(82, 50, 16, 4, 4, 2, '#f59e0b');
        // Emerald felt bed covering interior
        m.box(5, 5, 17, 78, 46, 1, '#047857');
        // Left half: circular roulette wheel bowl + brass rim + alternating pockets
        const cx = 24;
        const cy = 28;
        m.cyl(cx, cy, 17, 17, 2, '#3b1d0f');
        m.cyl(cx, cy, 18, 15.5, 1, '#d97706');
        for (let py = cy - 14; py <= cy + 14; py++) {
          for (let px = cx - 14; px <= cx + 14; px++) {
            const dx = px + 0.5 - cx;
            const dy = py + 0.5 - cy;
            const r2 = dx * dx + dy * dy;
            if (r2 > 14 * 14 || r2 < 6.5 * 6.5) continue;
            const ang = Math.atan2(dy, dx) + Math.PI;
            const idx = Math.floor((ang / (Math.PI * 2)) * 18) % 18;
            const col = idx === 0 ? '#16a34a' : idx % 2 === 1 ? '#dc2626' : '#111827';
            m.set(px, py, 19, col);
          }
        }
        // Raised wooden cone & gold brass cross turret
        m.cyl(cx, cy, 19, 6.5, 1, '#7c3f1e');
        m.cyl(cx, cy, 20, 4, 1, '#9a5429');
        m.box(cx - 5, cy - 1, 21, 10, 2, 1, '#fbbf24');
        m.box(cx - 1, cy - 5, 21, 2, 10, 1, '#fbbf24');
        m.box(cx - 1, cy - 1, 22, 2, 2, 2, '#f59e0b');
        // Ivory ball on wheel track
        m.box(cx + 9, cy - 7, 20, 2, 2, 2, '#f8fafc');
        // Right half: gold-trimmed betting layout + mini pockets + chip stacks
        m.box(46, 10, 18, 35, 1, 1, '#fbbf24');
        m.box(46, 36, 18, 35, 1, 1, '#fbbf24');
        m.box(46, 10, 18, 1, 27, 1, '#fbbf24');
        m.box(80, 10, 18, 1, 27, 1, '#fbbf24');
        m.box(47, 11, 18, 4, 25, 1, '#16a34a');
        for (let r = 0; r < 3; r++) {
          for (let c = 0; c < 5; c++) {
            const col = (r + c) % 2 === 0 ? '#dc2626' : '#111827';
            m.box(52 + c * 5, 12 + r * 8, 18, 4, 6, 1, col);
          }
        }
        // Outside bet strip + miniature chip stacks
        m.box(47, 40, 18, 10, 4, 1, '#dc2626');
        m.box(59, 40, 18, 10, 4, 1, '#111827');
        m.box(71, 40, 18, 9, 4, 1, '#fbbf24');
        m.cyl(44, 46, 18, 2.2, 2, '#ef4444');
        m.cyl(44, 46, 20, 2.2, 1, '#facc15');
        m.cyl(78, 46, 18, 2.2, 3, '#38bdf8');
        return m;
      });
    case 'patio_umbrella':
      return getOrBake('furn:patio_umbrella', () => {
        const m = new VoxelModel(60, 60, 44);
        const cx = 30;
        const cy = 30;
        // Heavy dark iron base & tall aluminum pole
        m.cyl(cx, cy, 0, 7, 2, '#334155');
        m.cyl(cx, cy, 2, 2, 34, '#64748b');
        // Round teak slatted patio table underneath
        m.cyl(cx, cy, 13, 17, 2, '#6b4226');
        m.cyl(cx, cy, 15, 17, 1, '#a4714a');
        // Stepped conical scalloped coastal umbrella canopy (alternating cream & terracotta wedges)
        const layers = 11;
        for (let i = 0; i < layers; i++) {
          const z = 30 + i;
          const r = 28 - i * 2.4;
          const r2 = r * r;
          const x0 = Math.max(0, Math.floor(cx - r));
          const x1 = Math.min(59, Math.ceil(cx + r));
          const y0 = Math.max(0, Math.floor(cy - r));
          const y1 = Math.min(59, Math.ceil(cy + r));
          for (let iy = y0; iy <= y1; iy++) {
            for (let ix = x0; ix <= x1; ix++) {
              const dx = ix + 0.5 - cx;
              const dy = iy + 0.5 - cy;
              const d2 = dx * dx + dy * dy;
              if (d2 > r2) continue;
              if (i < layers - 2 && d2 < (r - 3.5) * (r - 3.5)) continue;
              const ang = Math.atan2(dy, dx) + Math.PI;
              const wedge = Math.floor((ang / (Math.PI * 2)) * 8);
              const isTerra = wedge % 2 === 0;
              m.set(ix, iy, z, isTerra ? (i === 0 ? '#c2410c' : '#ea580c') : (i === 0 ? '#d6d0be' : '#f8f4e8'));
            }
          }
        }
        // Brass top finial
        m.cyl(cx, cy, 41, 2.5, 3, '#fbbf24');
        return m;
      });
    case 'planter_box':
      return getOrBake('furn:planter_box', () => {
        const m = new VoxelModel(60, 26, 26);
        // Dark steel corner brackets & cedar trough body
        m.box(2, 2, 0, 56, 22, 13, '#8b572a');
        m.box(2, 2, 4, 56, 22, 1, '#6c401d');
        m.box(2, 2, 9, 56, 22, 1, '#6c401d');
        m.box(2, 2, 0, 3, 22, 14, '#1e293b');
        m.box(55, 2, 0, 3, 22, 14, '#1e293b');
        // Overhanging rim + dark soil bed
        m.box(1, 1, 13, 58, 24, 2, '#a4714a');
        m.box(4, 4, 14, 52, 18, 2, '#3b2c20');
        // Lush multi-lobe green hedge
        m.ellipsoid(14, 13, 18, 10, 8, 5, '#15803d');
        m.ellipsoid(28, 13, 19, 12, 9, 6, '#22c55e');
        m.ellipsoid(42, 13, 18, 11, 8, 5, '#15803d');
        m.ellipsoid(50, 13, 17, 7, 7, 4, '#14532d');
        m.ellipsoid(21, 12, 21, 6, 5, 4, '#4ade80');
        m.ellipsoid(36, 13, 21, 6, 5, 4, '#4ade80');
        // Cheerful rooftop flowers
        m.box(11, 11, 22, 3, 3, 2, '#fb7185');
        m.box(20, 15, 23, 3, 3, 2, '#facc15');
        m.box(28, 10, 24, 3, 3, 2, '#fef9ec');
        m.box(36, 14, 23, 3, 3, 2, '#c084fc');
        m.box(46, 11, 21, 3, 3, 2, '#fb7185');
        return m;
      });
    case 'treadmill':
      return getOrBake('furn:treadmill', () => {
        const m = new VoxelModel(28, 60, 34);
        // Heavy matte chassis deck base
        m.box(2, 2, 0, 24, 56, 4, '#1e293b');
        m.box(3, 3, 4, 22, 54, 1, '#334155');
        // Brushed silver side foot rails
        m.box(2, 14, 4, 4, 44, 2, '#94a3b8');
        m.box(22, 14, 4, 4, 44, 2, '#94a3b8');
        m.box(3, 15, 6, 2, 42, 1, '#cbd5e1');
        m.box(23, 15, 6, 2, 42, 1, '#cbd5e1');
        // Dark rubber running belt tread + groove stripes
        m.box(6, 14, 4, 16, 43, 2, '#0f172a');
        for (let ty = 17; ty <= 54; ty += 5) {
          m.box(7, ty, 6, 14, 1, 1, '#1e293b');
        }
        // Front motor shroud
        m.box(2, 2, 4, 24, 12, 5, '#1e293b');
        m.box(4, 3, 9, 20, 9, 1, '#334155');
        // Angled dual uprights rising toward console
        for (let iz = 6; iz < 26; iz++) {
          const yOff = 10 - Math.floor((iz - 6) * 0.25);
          m.box(2, yOff, iz, 3, 3, 1, '#334155');
          m.box(23, yOff, iz, 3, 3, 1, '#334155');
        }
        // Side handrails
        m.box(2, 8, 22, 2, 18, 2, '#64748b');
        m.box(24, 8, 22, 2, 18, 2, '#64748b');
        m.box(2, 18, 23, 2, 7, 1, '#94a3b8');
        m.box(24, 18, 23, 2, 7, 1, '#94a3b8');
        // Angled upper console hood
        m.box(1, 2, 25, 26, 11, 7, '#0f172a');
        m.box(2, 3, 26, 24, 10, 6, '#1e293b');
        m.box(3, 4, 32, 22, 7, 2, '#334155');
        // Glowing LED telemetry display facing the runner (+y)
        m.box(5, 11, 27, 18, 2, 4, '#04121f');
        m.box(6, 12, 29, 7, 1, 1, '#38bdf8');
        m.box(6, 12, 27, 5, 1, 1, '#38bdf8');
        m.box(15, 12, 29, 4, 1, 1, '#4ade80');
        m.box(20, 12, 27, 2, 1, 3, '#4ade80');
        // Red emergency stop clip
        m.box(12, 12, 26, 4, 2, 1, '#ef4444');
        return m;
      });
    case 'bench_press':
      return getOrBake('furn:bench_press', () => {
        const m = new VoxelModel(60, 28, 34);
        // Heavy floor base frame + rear stabilizer
        m.box(12, 2, 0, 36, 4, 2, '#0f172a');
        m.box(14, 2, 0, 4, 14, 2, '#1e293b');
        m.box(42, 2, 0, 4, 14, 2, '#1e293b');
        m.box(22, 23, 0, 16, 3, 2, '#1e293b');
        // Bench pedestal legs
        m.box(27, 10, 2, 6, 4, 10, '#334155');
        m.box(27, 22, 2, 6, 3, 10, '#334155');
        // Tall steel barbell uprights
        m.box(14, 3, 2, 4, 4, 26, '#1e293b');
        m.box(42, 3, 2, 4, 4, 26, '#1e293b');
        m.box(15, 4, 2, 1, 2, 25, '#475569');
        m.box(43, 4, 2, 1, 2, 25, '#475569');
        // J-hook cradles extending forward (+y)
        m.box(14, 4, 20, 4, 6, 2, '#64748b');
        m.box(42, 4, 20, 4, 6, 2, '#64748b');
        m.box(14, 9, 20, 4, 1, 4, '#94a3b8');
        m.box(42, 9, 20, 4, 1, 4, '#94a3b8');
        // Padded dark leather bench running front-to-back (+y)
        m.box(21, 5, 11, 18, 21, 3, '#0f172a');
        m.box(22, 6, 14, 16, 19, 2, '#1e293b');
        // Crisp red racing stripe down center
        m.box(29, 6, 15, 2, 19, 2, '#dc2626');
        // Metallic barbell resting in J-hooks
        m.box(2, 6, 22, 56, 2, 2, '#cbd5e1');
        m.box(20, 6, 23, 20, 2, 1, '#94a3b8');
        // Safety collars
        m.box(10, 5, 21, 2, 4, 4, '#334155');
        m.box(48, 5, 21, 2, 4, 4, '#334155');
        // Symmetrical Olympic weight plates (red inner, blue outer)
        const drawPlate = (x0: number, thick: number, r: number, color: string) => {
          const cy = 7;
          const cz = 23;
          const r2 = r * r;
          for (let iz = Math.floor(cz - r); iz <= Math.ceil(cz + r); iz++) {
            for (let iy = Math.floor(cy - r); iy <= Math.ceil(cy + r); iy++) {
              const d2 = (iy + 0.5 - cy) ** 2 + (iz + 0.5 - cz) ** 2;
              if (d2 <= r2) {
                for (let ix = x0; ix < x0 + thick; ix++) {
                  m.set(ix, iy, iz, d2 < 2.2 ? '#475569' : color);
                }
              }
            }
          }
        };
        drawPlate(6, 4, 7.2, '#dc2626');
        drawPlate(3, 3, 5.8, '#2563eb');
        drawPlate(50, 4, 7.2, '#dc2626');
        drawPlate(54, 3, 5.8, '#2563eb');
        return m;
      });
    case 'dumbbell_rack':
      return getOrBake('furn:dumbbell_rack', () => {
        const m = new VoxelModel(60, 26, 26);
        // Wide bolted foot rails
        m.box(2, 2, 0, 6, 22, 2, '#0f172a');
        m.box(52, 2, 0, 6, 22, 2, '#0f172a');
        // A-frame matte steel uprights
        m.box(3, 4, 2, 4, 16, 10, '#1e293b');
        m.box(53, 4, 2, 4, 16, 10, '#1e293b');
        m.box(3, 4, 12, 4, 11, 10, '#1e293b');
        m.box(53, 4, 12, 4, 11, 10, '#1e293b');
        // Two shelf tray beams
        m.box(6, 12, 7, 48, 8, 2, '#334155');
        m.box(6, 19, 7, 48, 1, 3, '#475569');
        m.box(6, 6, 17, 48, 8, 2, '#334155');
        m.box(6, 13, 17, 48, 1, 3, '#475569');
        // Graduated dumbbells on lower and upper tiers
        const drawVoxelDumbbell = (
          cx: number,
          cy: number,
          z: number,
          headW: number,
          headD: number,
          headH: number,
          accent: string
        ) => {
          m.box(cx - Math.floor(headW / 2), cy - 4, z, headW, headD, headH, '#0f172a');
          m.box(cx - Math.floor(headW / 2), cy + 1, z, headW, headD, headH, '#0f172a');
          m.box(cx - Math.floor(headW / 2), cy - 1, z + 1, headW, 1, Math.max(1, headH - 2), accent);
          m.box(cx - Math.floor(headW / 2), cy + 1, z + 1, headW, 1, Math.max(1, headH - 2), accent);
          m.box(cx - 1, cy - 2, z + Math.floor(headH / 2), 2, 4, 2, '#cbd5e1');
        };
        const xs = [12, 21, 30, 39, 48];
        xs.forEach((x, idx) => {
          // Lower tier (heavier)
          drawVoxelDumbbell(x, 16, 9, 5 + (idx >= 2 ? 1 : 0), 3, 4 + (idx >= 3 ? 1 : 0), idx >= 3 ? '#ef4444' : '#f59e0b');
          // Upper tier (lighter chrome/cyan)
          drawVoxelDumbbell(x, 10, 19, 4 + (idx >= 3 ? 1 : 0), 3, 3 + (idx >= 2 ? 1 : 0), '#38bdf8');
        });
        return m;
      });
    case 'yoga_mat': {
      const isLav = item.meta?.variant === 'lavender';
      return getOrBake(`furn:yoga_mat:${isLav ? 'lav' : 'teal'}`, () => {
        const base = isLav ? '#8b5cf6' : '#14b8a6';
        const dark = isLav ? '#5b21b6' : '#0f766e';
        const rollHi = isLav ? '#c4b5fd' : '#5eead4';
        const m = new VoxelModel(28, 58, 8);
        // Flat woven mat body
        m.box(2, 6, 0, 24, 50, 1, dark);
        m.box(3, 7, 1, 22, 48, 1, base);
        // Alignment center stripe & lotus diamond
        m.box(13, 14, 1, 2, 34, 1, '#e2e8f0');
        m.box(11, 30, 1, 6, 2, 1, '#e2e8f0');
        // Rolled top edge cylinder along x axis
        for (let iz = 0; iz < 7; iz++) {
          for (let iy = 1; iy < 9; iy++) {
            const dy = iy + 0.5 - 5;
            const dz = iz + 0.5 - 3.5;
            const d2 = dy * dy + dz * dz;
            if (d2 <= 12.5) {
              const col = d2 < 2.2 ? '#0f172a' : iz >= 5 ? rollHi : dz < 0 ? dark : base;
              m.box(2, iy, iz, 24, 1, 1, col);
            }
          }
        }
        return m;
      });
    }
    case 'punching_bag':
      return getOrBake('furn:punching_bag', () => {
        const m = new VoxelModel(26, 26, 44);
        // Heavy dark steel cross base stand
        m.cyl(13, 13, 0, 9, 2, '#0f172a');
        m.cyl(13, 13, 2, 6, 2, '#334155');
        // Rear curved steel support mast & overhead hanger arm
        m.box(19, 11, 2, 4, 4, 38, '#1e293b');
        m.box(20, 12, 2, 1, 2, 37, '#475569');
        m.box(10, 11, 38, 13, 4, 3, '#1e293b');
        m.box(11, 12, 41, 10, 2, 1, '#475569');
        // Hanging metallic link chain
        m.box(11, 12, 33, 2, 2, 5, '#cbd5e1');
        // Thick crimson leather heavy bag cylinder
        m.cyl(12, 13, 10, 5.2, 23, '#b91c1c');
        // Subtle leather highlight band & black stitched collars
        m.box(7, 13, 12, 2, 3, 18, '#ef4444');
        m.cyl(12, 13, 30, 5.4, 2, '#0f172a');
        m.cyl(12, 13, 11, 5.4, 2, '#0f172a');
        m.box(9, 17, 20, 6, 2, 2, '#f8fafc');
        return m;
      });
    case 'pullup_rig':
      return getOrBake('furn:pullup_rig', () => {
        const m = new VoxelModel(60, 26, 46);
        // Bolted matte-black floor plates
        m.box(3, 6, 0, 12, 14, 2, '#0f172a');
        m.box(45, 6, 0, 12, 14, 2, '#0f172a');
        m.box(4, 7, 2, 10, 12, 1, '#334155');
        m.box(46, 7, 2, 10, 12, 1, '#334155');
        // Anchor bolt dots
        m.set(5, 8, 3, '#94a3b8');
        m.set(12, 8, 3, '#94a3b8');
        m.set(5, 17, 3, '#94a3b8');
        m.set(12, 17, 3, '#94a3b8');
        m.set(47, 8, 3, '#94a3b8');
        m.set(54, 8, 3, '#94a3b8');
        m.set(47, 17, 3, '#94a3b8');
        m.set(54, 17, 3, '#94a3b8');
        // Twin heavy matte-black steel upright columns
        m.box(7, 11, 2, 4, 4, 42, '#0f172a');
        m.box(49, 11, 2, 4, 4, 42, '#0f172a');
        m.box(8, 12, 3, 2, 2, 40, '#1e293b');
        m.box(50, 12, 3, 2, 2, 40, '#1e293b');
        // Upper structural beam & corner gussets
        m.box(6, 10, 42, 48, 6, 3, '#1e293b');
        m.box(7, 11, 45, 46, 4, 1, '#334155');
        m.box(11, 11, 36, 4, 4, 6, '#334155');
        m.box(45, 11, 36, 4, 4, 6, '#334155');
        // Main knurled steel pull-up crossbar
        m.box(11, 12, 38, 38, 2, 2, '#94a3b8');
        m.box(11, 12, 40, 38, 2, 1, '#cbd5e1');
        // Bright yellow outer grip sleeves
        m.box(15, 11, 37, 8, 4, 4, '#eab308');
        m.box(37, 11, 37, 8, 4, 4, '#eab308');
        m.box(16, 11, 41, 6, 4, 1, '#fef08a');
        m.box(38, 11, 41, 6, 4, 1, '#fef08a');
        // Bright cyan inner neutral grip handles & sleeves
        m.box(26, 11, 37, 3, 4, 4, '#0891b2');
        m.box(31, 11, 37, 3, 4, 4, '#0891b2');
        m.box(26, 8, 38, 3, 9, 2, '#22d3ee');
        m.box(31, 8, 38, 3, 9, 2, '#22d3ee');
        return m;
      });
    default:
      return null;
  }
}

function paintAvatarHead(
  m: VoxelModel,
  ox: number,
  oy: number,
  hz: number,
  cfg: AvatarConfig
): void {
  const skin = cfg.skin ?? 'none';
  const cx = ox + 7;
  const cy = oy + 6;
  const cz = hz + 6.2;

  if (skin === 'captain_america') {
    // Glossy round blue helmet cowl with seamless peach lower jaw inside the sphere
    m.ellipsoid(cx, cy, cz, 7.1, 6.6, 6.4, (vx, vy, vz) => {
      if (vy >= oy + 9 && vz <= hz + 4.5 && Math.abs(vx + 0.5 - cx) <= 4.5) {
        return '#fed7aa';
      }
      if (vz >= hz + 10.8 && Math.abs(vx + 0.5 - cx) <= 3.5 && vy >= oy + 5) {
        return '#60a5fa';
      }
      return vz < hz + 2 ? '#1d4ed8' : '#2563eb';
    });
    // Sparkly kawaii eyes + rosy cheeks + tiny cute smile
    m.box(ox + 3, oy + 11, hz + 4, 2, 2, 3, '#0f172a');
    m.box(ox + 9, oy + 11, hz + 4, 2, 2, 3, '#0f172a');
    m.set(ox + 3, oy + 12, hz + 6, '#ffffff');
    m.set(ox + 9, oy + 12, hz + 6, '#ffffff');
    m.box(ox + 1, oy + 10, hz + 3, 2, 2, 2, '#f472b6');
    m.box(ox + 11, oy + 10, hz + 3, 2, 2, 2, '#f472b6');
    m.box(ox + 6, oy + 12, hz + 2, 2, 1, 1, '#7c2d12');
    // Forehead 'A' + curved white side wings
    m.box(ox + 6, oy + 11, hz + 8, 2, 2, 3, '#f8fafc');
    m.box(ox - 1, oy + 5, hz + 6, 1, 3, 3, '#f8fafc');
    m.box(ox - 2, oy + 4, hz + 8, 1, 2, 2, '#f8fafc');
    m.box(ox + 14, oy + 5, hz + 6, 1, 3, 3, '#f8fafc');
    m.box(ox + 15, oy + 4, hz + 8, 1, 2, 2, '#f8fafc');
    return;
  }

  if (skin === 'spider_man') {
    // Vibrant glossy crimson round head + subtle web line
    m.ellipsoid(cx, cy, cz, 7.1, 6.6, 6.4, (vx, vy, vz) => {
      if (vz >= hz + 10.8 && Math.abs(vx + 0.5 - cx) <= 3.5 && vy >= oy + 5) {
        return '#fca5a5';
      }
      if (Math.abs(vx + 0.5 - cx) < 0.7 && vz >= hz + 10.5) return '#b91c1c';
      if (vy >= oy + 4 && vy <= oy + 5 && vz >= hz + 11) return '#b91c1c';
      return vz < hz + 2 ? '#b91c1c' : '#ef4444';
    });
    // Big adorable rounded black-outlined white Spidey eyes
    m.box(ox + 2, oy + 11, hz + 4, 4, 2, 4, '#0f172a');
    m.box(ox + 8, oy + 11, hz + 4, 4, 2, 4, '#0f172a');
    m.box(ox + 3, oy + 12, hz + 5, 2, 1, 2, '#ffffff');
    m.box(ox + 9, oy + 12, hz + 5, 2, 1, 2, '#ffffff');
    m.set(ox + 2, oy + 12, hz + 6, '#ffffff');
    m.set(ox + 11, oy + 12, hz + 6, '#ffffff');
    // Subtle blush dots underneath
    m.box(ox + 1, oy + 10, hz + 3, 2, 2, 1, '#fb7185');
    m.box(ox + 11, oy + 10, hz + 3, 2, 2, 1, '#fb7185');
    return;
  }

  if (skin === 'hulk') {
    // Bright cute round gamma-green head with highlight
    m.ellipsoid(cx, cy, cz, 7.2, 6.7, 6.4, (vx, vy, vz) => {
      if (vz >= hz + 6.5 && vz <= hz + 8.5 && vy >= oy + 10 && Math.abs(vx + 0.5 - cx) <= 3.5) {
        return '#4ade80';
      }
      return vz < hz + 2 ? '#16a34a' : '#22c55e';
    });
    // Fluffy domed dark hair cap
    m.ellipsoid(cx, cy - 0.3, cz + 0.4, 7.5, 7.0, 6.7, (_vx, vy, vz) => {
      if (vz >= hz + 8.8) return '#0f172a';
      if (vy <= oy + 4 && vz >= hz + 2.5) return '#0f172a';
      return null;
    });
    // Cute tiny brows + sparkly kawaii eyes + rosy cheeks + small smile
    m.box(ox + 2, oy + 11, hz + 7, 3, 2, 1, '#0f172a');
    m.box(ox + 9, oy + 11, hz + 7, 3, 2, 1, '#0f172a');
    m.box(ox + 3, oy + 11, hz + 4, 2, 2, 3, '#0f172a');
    m.box(ox + 9, oy + 11, hz + 4, 2, 2, 3, '#0f172a');
    m.set(ox + 3, oy + 12, hz + 6, '#ffffff');
    m.set(ox + 9, oy + 12, hz + 6, '#ffffff');
    m.box(ox + 1, oy + 10, hz + 3, 2, 2, 2, '#f472b6');
    m.box(ox + 11, oy + 10, hz + 3, 2, 2, 2, '#f472b6');
    m.box(ox + 5, oy + 12, hz + 2, 4, 1, 1, '#14532d');
    return;
  }

  if (skin === 'batman') {
    // Smooth glossy round midnight cowl with seamless peach chin inside sphere
    m.ellipsoid(cx, cy, cz, 7.1, 6.6, 6.4, (vx, vy, vz) => {
      if (vy >= oy + 9.5 && vz <= hz + 3.8 && Math.abs(vx + 0.5 - cx) <= 4.2) {
        return '#fed7aa';
      }
      if (vz >= hz + 10.8 && Math.abs(vx + 0.5 - cx) <= 3.5 && vy >= oy + 5) {
        return '#334155';
      }
      return vz < hz + 2 ? '#0f172a' : '#1e293b';
    });
    // Tapered pointed chibi bat ears (2x2x3 base + 1x1x2 tip)
    m.box(ox + 1, oy + 3, hz + 10, 2, 2, 3, '#0f172a');
    m.box(ox + 1, oy + 3, hz + 13, 1, 1, 2, '#0f172a');
    m.box(ox + 11, oy + 3, hz + 10, 2, 2, 3, '#0f172a');
    m.box(ox + 12, oy + 3, hz + 13, 1, 1, 2, '#0f172a');
    // Cute white cowl eyes + rosy cheeks + tiny smile
    m.box(ox + 3, oy + 11, hz + 5, 3, 2, 2, '#f8fafc');
    m.box(ox + 8, oy + 11, hz + 5, 3, 2, 2, '#f8fafc');
    m.box(ox + 1, oy + 10, hz + 3, 2, 2, 1, '#f472b6');
    m.box(ox + 11, oy + 10, hz + 3, 2, 2, 1, '#f472b6');
    m.box(ox + 6, oy + 12, hz + 2, 2, 1, 1, '#7c2d12');
    return;
  }

  // Cute spherical Chibi Head with soft chin shading
  m.ellipsoid(cx, cy, cz, 7.1, 6.6, 6.4, (_vx, _vy, vz) =>
    vz < hz + 2 ? shadeHex(cfg.skinColor, 0.88) : cfg.skinColor
  );

  // Kawaii sparkly eyes + rosy blush + tiny cute smile on south (+y) face
  m.box(ox + 3, oy + 11, hz + 4, 2, 2, 3, '#0f172a');
  m.box(ox + 9, oy + 11, hz + 4, 2, 2, 3, '#0f172a');
  m.set(ox + 3, oy + 12, hz + 6, '#ffffff');
  m.set(ox + 9, oy + 12, hz + 6, '#ffffff');
  m.box(ox + 1, oy + 10, hz + 3, 2, 2, 2, '#f472b6');
  m.box(ox + 11, oy + 10, hz + 3, 2, 2, 2, '#f472b6');
  m.box(ox + 6, oy + 12, hz + 2, 2, 1, 1, '#7c2d12');

  if (cfg.accessory === 'beard') {
    m.ellipsoid(cx, cy + 1.2, hz + 2.2, 6.2, 5.4, 2.8, (_vx, vy, vz) =>
      vy >= oy + 8 && vz <= hz + 3 ? shadeHex(cfg.hairColor, 0.8) : null
    );
  }

  // Domed hair shell hugging circular head
  m.ellipsoid(cx, cy - 0.3, cz + 0.4, 7.5, 7.0, 6.8, (_vx, vy, vz) => {
    if (vz >= hz + 8.5) return cfg.hairColor;
    if (vy <= oy + 4 && vz >= hz + 2) return cfg.hairColor;
    return null;
  });

  if (cfg.hairStyle === 'long' || cfg.hairStyle === 'bob') {
    const len = cfg.hairStyle === 'long' ? 11 : 7;
    m.ellipsoid(ox + 0.5, oy + 5, hz + 9 - len * 0.5, 1.8, 4.5, len * 0.55, cfg.hairColor);
    m.ellipsoid(ox + 13.5, oy + 5, hz + 9 - len * 0.5, 1.8, 4.5, len * 0.55, cfg.hairColor);
  } else if (cfg.hairStyle === 'curly') {
    m.ellipsoid(ox + 0.5, oy + 5.5, hz + 6.5, 2.2, 4.6, 3.8, cfg.hairColor);
    m.ellipsoid(ox + 13.5, oy + 5.5, hz + 6.5, 2.2, 4.6, 3.8, cfg.hairColor);
    m.ellipsoid(cx, oy + 3, hz + 12, 5.5, 4.2, 2.0, cfg.hairColor);
  } else if (cfg.hairStyle === 'bun') {
    m.ellipsoid(cx, oy + 1.5, hz + 13.2, 3.4, 3.0, 2.6, shadeHex(cfg.hairColor, 0.85));
  } else if (cfg.hairStyle === 'spiky') {
    m.ellipsoid(ox + 3, oy + 5, hz + 13, 2.0, 2.5, 2.0, cfg.hairColor);
    m.ellipsoid(cx, oy + 5.5, hz + 13.5, 2.2, 2.6, 2.2, cfg.hairColor);
    m.ellipsoid(ox + 11, oy + 5, hz + 13, 2.0, 2.5, 2.0, cfg.hairColor);
  }

  if (cfg.accessory === 'glasses') {
    m.box(ox + 2, oy + 12, hz + 4, 4, 1, 3, '#0f172a');
    m.box(ox + 8, oy + 12, hz + 4, 4, 1, 3, '#0f172a');
    m.box(ox + 6, oy + 12, hz + 5, 2, 1, 1, '#0f172a');
  } else if (cfg.accessory === 'headphones') {
    m.ellipsoid(ox - 0.5, cy, hz + 6.2, 1.5, 2.6, 2.6, '#0284c7');
    m.ellipsoid(ox + 14.5, cy, hz + 6.2, 1.5, 2.6, 2.6, '#0284c7');
    m.ellipsoid(cx, cy, cz + 0.6, 7.9, 1.6, 7.2, (_vx, _vy, vz) =>
      vz >= hz + 7.5 ? '#38bdf8' : null
    );
  } else if (cfg.accessory === 'beanie') {
    m.ellipsoid(cx, cy, cz + 0.6, 7.6, 7.1, 6.8, (_vx, _vy, vz) =>
      vz >= hz + 9.2 ? '#ef4444' : null
    );
    m.ellipsoid(cx, oy + 5.5, hz + 13.8, 2.4, 2.4, 2.2, '#f8fafc');
  } else if (cfg.accessory === 'cap') {
    m.ellipsoid(cx, cy, cz + 0.4, 7.5, 7.0, 6.6, (_vx, _vy, vz) =>
      vz >= hz + 9.4 ? '#2563eb' : null
    );
    m.box(ox + 1, oy + 11, hz + 9, 12, 4, 1, '#1d4ed8');
  }
}

export function getAvatarStack(
  cfg: AvatarConfig,
  pose: AvatarPose,
  held: HeldItem
): SpriteStack {
  const skin = cfg.skin ?? 'none';
  const charClass = cfg.characterClass ?? 'office';
  const key = `av:round2:${charClass}:${skin}:${cfg.skinColor}:${cfg.hairStyle}:${cfg.hairColor}:${cfg.outfitStyle}:${cfg.outfitColor}:${cfg.pantsColor}:${cfg.accessory}:${pose}:${held}`;
  return getOrBake(key, () => {
    const m = new VoxelModel(20, 20, 34);
    const lOff = pose === 'walk1' ? -1 : pose === 'walk2' ? 1 : 0;
    const rOff = -lOff;
    const tz = 6;
    const lArmZ = pose === 'dance1' || pose === 'wave' ? tz + 5 : tz + 2;
    const rArmZ = pose === 'dance2' ? tz + 5 : tz + 2;

    if (skin !== 'none') {
      const bootCol =
        skin === 'captain_america' || skin === 'spider_man'
          ? '#dc2626'
          : skin === 'hulk'
          ? '#16a34a'
          : '#0f172a';
      const legCol =
        skin === 'captain_america'
          ? '#1e3a8a'
          : skin === 'spider_man'
          ? '#1d4ed8'
          : skin === 'hulk'
          ? '#7e22ce'
          : '#1e293b';
      const torsoCol =
        skin === 'captain_america'
          ? '#1d4ed8'
          : skin === 'spider_man'
          ? '#dc2626'
          : skin === 'hulk'
          ? '#22c55e'
          : '#475569';
      const armCol =
        skin === 'captain_america'
          ? '#1d4ed8'
          : skin === 'spider_man'
          ? '#1d4ed8'
          : skin === 'hulk'
          ? '#22c55e'
          : '#334155';
      const handCol = bootCol;

      m.box(6, 8 + lOff, 0, 3, 3, 2, bootCol);
      m.box(11, 8 + rOff, 0, 3, 3, 2, bootCol);
      m.box(6, 8 + lOff, 2, 3, 3, 4, legCol);
      m.box(11, 8 + rOff, 2, 3, 3, 4, shadeHex(legCol, 0.88));

      if (skin === 'hulk') {
        m.ellipsoid(10, 9.5, tz + 3.4, 5.4, 4.0, 4.0, (_vx, _vy, vz) =>
          vz < tz + 2 ? '#7e22ce' : torsoCol
        );
        m.box(3, 8, lArmZ, 2, 3, 5, '#16a34a');
        m.box(15, 8, rArmZ, 2, 3, 5, '#16a34a');
      } else {
        m.ellipsoid(10, 9.5, tz + 3.4, 4.7, 3.6, 3.9, torsoCol);
        m.box(4, 8, lArmZ, 2, 3, 4, armCol);
        m.box(4, 8, lArmZ - 1, 2, 3, 1, handCol);
        m.box(14, 8, rArmZ, 2, 3, 4, armCol);
        m.box(14, 8, rArmZ - 1, 2, 3, 1, handCol);
      }

      if (skin === 'captain_america') {
        // White star + belly stripes
        m.box(9, 12, tz + 4, 2, 2, 2, '#f8fafc');
        m.box(7, 11, tz, 6, 2, 2, '#dc2626');
        // Round Vibranium shield on back
        m.ellipsoid(10, 5.5, tz + 4.5, 4.4, 1.1, 4.4, (vx, _vy, vz) => {
          const d = Math.hypot(vx + 0.5 - 10, vz + 0.5 - (tz + 4.5));
          if (d < 1.3) return '#1d4ed8';
          if (d < 2.4) return '#dc2626';
          if (d < 3.4) return '#f8fafc';
          return '#dc2626';
        });
      } else if (skin === 'spider_man') {
        m.box(9, 12, tz + 3, 2, 2, 2, '#0f172a');
        m.box(6, 7, tz, 2, 5, 4, '#1d4ed8');
        m.box(12, 7, tz, 2, 5, 4, '#1d4ed8');
      } else if (skin === 'batman') {
        m.box(8, 12, tz + 3, 4, 2, 2, '#facc15');
        m.box(6, 7, tz, 8, 5, 1, '#eab308');
        // Flowing dark back cape
        m.box(4, 5, 2, 12, 2, 12, '#0f172a');
      }

      if (held !== 'none') {
        const hCol = held === 'coffee' ? '#92400e' : held === 'soda' ? '#ef4444' : '#38bdf8';
        m.box(14, 11, rArmZ, 3, 3, 4, hCol);
      }

      paintAvatarHead(m, 3, 4, tz + 7, cfg);
      return m;
    }

    // Shorter stubby legs & shoes (z=0..6)
    m.box(6, 8 + lOff, 0, 3, 3, 2, '#0f172a');
    m.box(11, 8 + rOff, 0, 3, 3, 2, '#0f172a');
    m.box(6, 8 + lOff, 2, 3, 3, 4, cfg.pantsColor);
    m.box(11, 8 + rOff, 2, 3, 3, 4, shadeHex(cfg.pantsColor, 0.88));

    // Plump rounded bean torso
    m.ellipsoid(10, 9.5, tz + 3.4, 4.7, 3.6, 3.9, cfg.outfitColor);
    if (cfg.outfitStyle === 'blazer') {
      m.box(8, 12, tz + 2, 4, 1, 5, '#f8fafc');
    } else if (cfg.outfitStyle === 'overalls') {
      m.ellipsoid(10, 9.5, tz + 3.4, 4.8, 3.7, 3.9, (_vx, _vy, vz) =>
        vz < tz + 4 ? cfg.pantsColor : null
      );
    }

    // Stubby arms
    m.box(4, 8, lArmZ, 2, 3, 4, shadeHex(cfg.outfitColor, 0.82));
    m.box(4, 8, lArmZ - 1, 2, 3, 1, cfg.skinColor);
    m.box(14, 8, rArmZ, 2, 3, 4, shadeHex(cfg.outfitColor, 0.82));
    m.box(14, 8, rArmZ - 1, 2, 3, 1, cfg.skinColor);

    if (held !== 'none') {
      const hCol = held === 'coffee' ? '#92400e' : held === 'soda' ? '#ef4444' : '#38bdf8';
      m.box(14, 11, rArmZ, 3, 3, 4, hCol);
    }

    paintAvatarHead(m, 3, 4, tz + 7, cfg);
    return m;
  });
}

/**
 * Unified Chair + Seated Avatar in one voxel grid so there is zero Z-fighting
 * or backrest clipping at any 360-degree camera turn.
 * Oriented facing south (+y) in model space; draw with turn = dirToTurnRad(chairDir).
 */
export function getSeatedAvatarInChairStack(
  cfg: AvatarConfig,
  chairColor: string,
  pose: 'sit1' | 'sit2',
  held: HeldItem
): SpriteStack {
  const skin = cfg.skin ?? 'none';
  const charClass = cfg.characterClass ?? 'office';
  const key = `sit:round2:${charClass}:${skin}:${chairColor}:${cfg.skinColor}:${cfg.hairStyle}:${cfg.hairColor}:${cfg.outfitStyle}:${cfg.outfitColor}:${cfg.pantsColor}:${cfg.accessory}:${pose}:${held}`;
  return getOrBake(key, () => {
    const m = new VoxelModel(26, 26, 37);

    const legCol =
      skin === 'captain_america'
        ? '#1e3a8a'
        : skin === 'spider_man'
        ? '#1d4ed8'
        : skin === 'hulk'
        ? '#7e22ce'
        : skin === 'batman'
        ? '#1e293b'
        : cfg.pantsColor;
    const bootCol =
      skin === 'captain_america' || skin === 'spider_man'
        ? '#dc2626'
        : skin === 'hulk'
        ? '#16a34a'
        : '#0f172a';
    const torsoCol =
      skin === 'captain_america'
        ? '#1d4ed8'
        : skin === 'spider_man'
        ? '#dc2626'
        : skin === 'hulk'
        ? '#22c55e'
        : skin === 'batman'
        ? '#475569'
        : cfg.outfitColor;
    const armCol =
      skin === 'captain_america' || skin === 'spider_man'
        ? '#1d4ed8'
        : skin === 'hulk'
        ? '#22c55e'
        : skin === 'batman'
        ? '#334155'
        : shadeHex(cfg.outfitColor, 0.84);
    const handCol = skin === 'none' ? cfg.skinColor : bootCol;

    // 1. Chair base, seat, backrest (-y, trimmed to z=9..18 for big chibi head clearance), armrests
    m.box(11, 11, 0, 4, 4, 5, '#1e293b');
    m.box(6, 12, 0, 14, 2, 2, '#334155');
    m.box(12, 6, 0, 2, 14, 2, '#334155');
    m.box(5, 5, 5, 16, 15, 4, chairColor);
    m.box(6, 6, 9, 14, 13, 1, shadeHex(chairColor, 1.15));
    m.box(5, 5, 9, 16, 3, 9, shadeHex(chairColor, 0.85));
    m.box(4, 8, 9, 2, 9, 4, '#334155');
    m.box(20, 8, 9, 2, 9, 4, '#334155');

    // 2. Compact seated legs extending forward (+y)
    m.box(9, 10, 9, 3, 7, 3, legCol);
    m.box(14, 10, 9, 3, 7, 3, shadeHex(legCol, 0.9));
    m.box(9, 16, 2, 3, 3, 7, legCol);
    m.box(14, 16, 2, 3, 3, 7, shadeHex(legCol, 0.9));
    m.box(9, 16, 0, 3, 4, 2, bootCol);
    m.box(14, 16, 0, 3, 4, 2, bootCol);

    // 3. Plump rounded bean torso
    const tz = 10;
    m.ellipsoid(13, 11, tz + 3.4, 4.7, 3.2, 3.9, torsoCol);
    if (skin === 'none') {
      if (cfg.outfitStyle === 'blazer') {
        m.box(11, 13, tz + 2, 4, 1, 5, '#f8fafc');
      } else if (cfg.outfitStyle === 'overalls') {
        m.ellipsoid(13, 11, tz + 3.4, 4.8, 3.3, 3.9, (_vx, _vy, vz) =>
          vz < tz + 4 ? cfg.pantsColor : null
        );
      }
    } else if (skin === 'captain_america') {
      m.box(12, 13, tz + 4, 2, 1, 2, '#f8fafc');
    } else if (skin === 'spider_man') {
      m.box(12, 13, tz + 3, 2, 1, 2, '#0f172a');
    } else if (skin === 'batman') {
      m.box(11, 13, tz + 3, 4, 1, 2, '#facc15');
      m.box(9, 9, tz, 8, 4, 1, '#eab308');
    }

    // 4. Animated stubby typing arms reaching forward (+y)
    const lTap = pose === 'sit1' ? 1 : 0;
    const rTap = pose === 'sit2' ? 1 : 0;
    m.box(7, 11, tz + 2 + lTap, 2, 7, 2, armCol);
    m.box(7, 18, tz + 2 + lTap, 2, 2, 2, handCol);
    m.box(17, 11, tz + 2 + rTap, 2, 7, 2, armCol);
    m.box(17, 18, tz + 2 + rTap, 2, 2, 2, handCol);

    if (held !== 'none') {
      const hCol = held === 'coffee' ? '#92400e' : held === 'soda' ? '#ef4444' : '#38bdf8';
      m.box(17, 18, tz + 4, 3, 3, 4, hCol);
    }

    // 5. Big Chibi Head cleanly above backrest (z=17..29+)
    paintAvatarHead(m, 6, 6, tz + 7, cfg);
    return m;
  });
}

/**
 * Draw a sprite stack projected onto the 2D canvas with crisp nearest-neighbor scaling.
 */
export function drawSpriteStack(
  ctx: CanvasRenderingContext2D,
  stack: SpriteStack,
  wx: number,
  wy: number,
  wz: number,
  turnRad: number,
  cam: CameraState,
  viewW: number,
  viewH: number,
  options?: { maxZ?: number; shadow?: boolean; alpha?: number }
): void {
  const scale = getZoomScale(cam);
  const pos = projectWorld(wx, wy, wz, cam, viewW, viewH);
  const maxSlice = Math.min(
    stack.slices.length,
    options?.maxZ ?? stack.slices.length
  );

  // Viewport culling with generous padding so tall objects never pop at screen edges
  const horizPad = (Math.max(stack.w, stack.d) * 0.85 + 48) * scale;
  const topPad = (maxSlice + Math.max(stack.w, stack.d) * 0.85 + 48) * scale;
  const bottomPad = (Math.max(stack.w, stack.d) * 0.85 + 48) * scale;
  if (
    pos.sx + horizPad < 0 ||
    pos.sx - horizPad > viewW ||
    pos.sy + bottomPad < 0 ||
    pos.sy - topPad > viewH
  ) {
    return;
  }

  // Soft grounded shadow ellipse
  if (options?.shadow !== false) {
    ctx.save();
    ctx.translate(pos.sx, pos.sy);
    ctx.scale(1, cam.squash);
    ctx.rotate(cam.yaw + turnRad);
    ctx.fillStyle = 'rgba(10, 15, 28, 0.24)';
    ctx.beginPath();
    ctx.ellipse(
      0,
      0,
      (stack.w * 0.52) * scale,
      (stack.d * 0.52) * scale,
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();
    ctx.restore();
  }

  const prevAlpha = ctx.globalAlpha;
  if (options?.alpha !== undefined) ctx.globalAlpha = options.alpha;

  const angle = cam.yaw + turnRad;
  const hw = stack.w / 2;
  const hd = stack.d / 2;

  if (maxSlice > 0 && scale > 0 && cam.squash > 0) {
    const invDenom = 1 / (scale * cam.squash);
    const unitX = -Math.sin(angle) * invDenom;
    const unitY = -Math.cos(angle) * invDenom;
    ctx.save();
    ctx.translate(Math.round(pos.sx), Math.round(pos.sy));
    ctx.scale(scale, scale * cam.squash);
    ctx.rotate(angle);
    for (let iz = 0; iz < maxSlice; iz++) {
      const liftPx = Math.round(iz * cam.spacing * scale);
      ctx.drawImage(
        stack.slices[iz] as CanvasImageSource,
        -hw + unitX * liftPx,
        -hd + unitY * liftPx
      );
    }
    ctx.restore();
  }

  if (options?.alpha !== undefined) ctx.globalAlpha = prevAlpha;
}
