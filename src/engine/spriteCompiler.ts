export type SpriteSurface = OffscreenCanvas | HTMLCanvasElement;

export interface PixelGridSpec {
  palette: Record<string, string>;
  grid: string[];
  scale?: number;
}

export function createSurface(width: number, height: number): SpriteSurface {
  if (typeof OffscreenCanvas !== 'undefined') {
    return new OffscreenCanvas(width, height);
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export function get2DContext(
  surface: SpriteSurface
): OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D {
  const ctx = surface.getContext('2d') as
    | OffscreenCanvasRenderingContext2D
    | CanvasRenderingContext2D
    | null;
  if (!ctx) {
    throw new Error('Could not initialize 2D context for sprite surface');
  }
  ctx.imageSmoothingEnabled = false;
  return ctx;
}

/**
 * Indexed-palette string-grid compiler.
 * Bakes crisp pixel grids once at boot onto offscreen surfaces.
 */
export function compilePixelGrid(spec: PixelGridSpec): SpriteSurface {
  const scale = spec.scale ?? 1;
  const rows = spec.grid.length;
  const cols = rows > 0 ? spec.grid[0].length : 0;
  const surface = createSurface(cols * scale, rows * scale);
  const ctx = get2DContext(surface);

  for (let y = 0; y < rows; y++) {
    const row = spec.grid[y];
    for (let x = 0; x < row.length; x++) {
      const ch = row[x];
      if (ch === '.' || ch === ' ') continue;
      const color = spec.palette[ch];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(x * scale, y * scale, scale, scale);
    }
  }

  return surface;
}

/** Helper to tint/adjust hex colors deterministically for procedural pixel shading */
export function shadeHex(hex: string, factor: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const num = parseInt(clean, 16);
  const r = Math.max(0, Math.min(255, Math.round(((num >> 16) & 0xff) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(((num >> 8) & 0xff) * factor)));
  const b = Math.max(0, Math.min(255, Math.round((num & 0xff) * factor)));
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}
