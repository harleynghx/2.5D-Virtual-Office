import {
  DEFAULT_SIGNBOARD_CONFIG,
  normalizeSignboardConfig,
  TILE_SIZE,
  type FurnitureItem,
  type SignboardConfig,
  type SignboardFontFamily,
} from '../types/office';
import { projectWorld, type CameraState } from './camera';
import { createSurface, get2DContext, type SpriteSurface } from './spriteCompiler';

type Any2DContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export const SIGNBOARD_FONT_STACKS: Record<
  SignboardFontFamily,
  { label: string; css: string }
> = {
  pixel: { label: 'Pixel', css: "'Silkscreen', ui-monospace, monospace" },
  sans: { label: 'Sans', css: "'Plus Jakarta Sans', system-ui, sans-serif" },
  mono: { label: 'Mono', css: 'ui-monospace, SFMono-Regular, Menlo, monospace' },
  serif: { label: 'Serif', css: "Georgia, 'Times New Roman', serif" },
  display: { label: 'Display', css: "Impact, 'Arial Black', sans-serif" },
  hand: { label: 'Hand', css: "'Comic Sans MS', 'Marker Felt', cursive" },
};

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return `rgba(56, 189, 248, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function roundedRectPath(
  ctx: Any2DContext,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function wrapSignText(
  ctx: Any2DContext,
  rawText: string,
  maxWidth: number
): string[] {
  const paragraphs = (rawText || ' ').split('\n');
  const lines: string[] = [];

  for (const para of paragraphs) {
    if (para.trim().length === 0) {
      lines.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (!current || ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }

  return lines.length > 0 ? lines : [''];
}

export function drawSignboardPanel(
  ctx: Any2DContext,
  x: number,
  y: number,
  panelW: number,
  panelH: number,
  rawConfig: Partial<SignboardConfig> | undefined,
  now: number,
  scale = 1
): void {
  const cfg = normalizeSignboardConfig(rawConfig);
  const rad = Math.min(panelH / 2, cfg.borderRadius * scale);
  const bw = Math.max(0, cfg.borderWidth * scale);

  ctx.save();

  // Outer drop shadow or neon aura
  if (cfg.boardStyle === 'neon') {
    const pulse = 0.8 + 0.2 * Math.sin(now * 0.006);
    ctx.shadowColor = cfg.borderColor;
    ctx.shadowBlur = Math.max(4, 14 * scale) * pulse;
  } else {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = Math.max(2, 6 * scale);
    ctx.shadowOffsetY = Math.max(1, 2 * scale);
  }

  roundedRectPath(ctx, x, y, panelW, panelH, rad);
  if (cfg.boardStyle === 'minimal') {
    ctx.fillStyle = hexToRgba(cfg.bgColor, 0.86);
  } else {
    ctx.fillStyle = cfg.bgColor;
  }
  ctx.fill();

  // Clear shadow for interior details
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  // Interior style texture clipped inside board bounds
  ctx.save();
  roundedRectPath(ctx, x, y, panelW, panelH, rad);
  ctx.clip();

  if (cfg.boardStyle === 'modern') {
    const sheen = ctx.createLinearGradient(x, y, x, y + panelH * 0.52);
    sheen.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
    sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(x, y, panelW, panelH * 0.52);
  } else if (cfg.boardStyle === 'wood') {
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.14)';
    ctx.lineWidth = Math.max(1, 1.2 * scale);
    const step = Math.max(4, 7 * scale);
    for (let gy = y + step * 0.6; gy < y + panelH; gy += step) {
      ctx.beginPath();
      ctx.moveTo(x, gy);
      ctx.bezierCurveTo(
        x + panelW * 0.3,
        gy - 1.5 * scale,
        x + panelW * 0.7,
        gy + 1.5 * scale,
        x + panelW,
        gy
      );
      ctx.stroke();
    }
    const edgeGrad = ctx.createLinearGradient(x, y, x, y + panelH);
    edgeGrad.addColorStop(0, 'rgba(255, 236, 200, 0.12)');
    edgeGrad.addColorStop(0.5, 'rgba(255, 255, 255, 0)');
    edgeGrad.addColorStop(1, 'rgba(0, 0, 0, 0.22)');
    ctx.fillStyle = edgeGrad;
    ctx.fillRect(x, y, panelW, panelH);
  } else if (cfg.boardStyle === 'minimal') {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.fillRect(x, y, panelW, panelH * 0.35);
  } else if (cfg.boardStyle === 'neon') {
    ctx.fillStyle = hexToRgba(cfg.borderColor, 0.1);
    ctx.fillRect(x, y, panelW, panelH);
  }
  ctx.restore();

  // Board frame & border styling
  if (cfg.boardStyle === 'neon') {
    roundedRectPath(ctx, x, y, panelW, panelH, rad);
    ctx.strokeStyle = cfg.borderColor;
    ctx.lineWidth = Math.max(1.5, Math.max(2, bw) * 1.15);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
    ctx.lineWidth = Math.max(0.75, 1.1 * scale);
    ctx.stroke();
  } else if (cfg.boardStyle === 'marquee') {
    const outerBw = Math.max(2.5 * scale, bw);
    roundedRectPath(ctx, x, y, panelW, panelH, rad);
    ctx.strokeStyle = cfg.borderColor;
    ctx.lineWidth = outerBw;
    ctx.stroke();

    // Inner pinstripe
    if (panelW > outerBw * 4 && panelH > outerBw * 4) {
      roundedRectPath(
        ctx,
        x + outerBw * 0.9,
        y + outerBw * 0.9,
        panelW - outerBw * 1.8,
        panelH - outerBw * 1.8,
        Math.max(0, rad - outerBw * 0.5)
      );
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.lineWidth = Math.max(0.75, scale * 0.9);
      ctx.stroke();
    }

    // Chasing marquee bulbs along top & bottom edges
    const spacing = Math.max(8, 12 * scale);
    const bulbR = Math.max(1.3, 2 * scale);
    const phase = Math.floor(now / 260) % 2;
    const cols = Math.max(2, Math.floor((panelW - 10 * scale) / spacing));
    for (let i = 0; i <= cols; i++) {
      const bx = x + 5 * scale + ((panelW - 10 * scale) * i) / cols;
      const lit = (i + phase) % 2 === 0;
      ctx.fillStyle = lit ? '#fef08a' : 'rgba(254, 240, 138, 0.3)';
      ctx.beginPath();
      ctx.arc(bx, y + outerBw * 0.08, bulbR, 0, Math.PI * 2);
      ctx.arc(bx, y + panelH - outerBw * 0.08, bulbR, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (bw > 0) {
    roundedRectPath(ctx, x, y, panelW, panelH, rad);
    ctx.strokeStyle = cfg.borderColor;
    ctx.lineWidth = bw;
    ctx.stroke();
  }

  // Corner hardware rivets (modern & wood)
  if (
    (cfg.boardStyle === 'modern' || cfg.boardStyle === 'wood') &&
    panelW > 24 * scale &&
    panelH > 18 * scale
  ) {
    const off = Math.max(4, 6 * scale);
    const rDot = Math.max(1, 1.5 * scale);
    ctx.fillStyle =
      cfg.boardStyle === 'wood' ? '#fbbf24' : 'rgba(226, 232, 240, 0.55)';
    for (const [cx, cy] of [
      [x + off, y + off],
      [x + panelW - off, y + off],
      [x + off, y + panelH - off],
      [x + panelW - off, y + panelH - off],
    ]) {
      ctx.beginPath();
      ctx.arc(cx, cy, rDot, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Text rendering (clipped inside padded area)
  const padX = Math.max(4, 10 * scale + bw * 0.5);
  const padY = Math.max(2, 6 * scale + bw * 0.5);
  const innerW = Math.max(8, panelW - padX * 2);
  const innerH = Math.max(8, panelH - padY * 2);

  ctx.save();
  ctx.beginPath();
  ctx.rect(x + padX * 0.6, y + padY * 0.6, panelW - padX * 1.2, panelH - padY * 1.2);
  ctx.clip();

  const fontStack = SIGNBOARD_FONT_STACKS[cfg.fontFamily].css;
  const fStyle = cfg.italic ? 'italic ' : '';
  const fWeight = cfg.bold ? '700 ' : '400 ';
  const fPx = Math.max(5, cfg.fontSize * scale);
  ctx.font = `${fStyle}${fWeight}${fPx}px ${fontStack}`;
  ctx.fillStyle = cfg.textColor;
  ctx.textAlign = cfg.align;
  ctx.textBaseline = 'middle';

  const displayText = cfg.uppercase ? cfg.text.toUpperCase() : cfg.text;
  const lines = wrapSignText(ctx, displayText, innerW);
  const lineH = fPx * 1.22;
  const totalH = lines.length * lineH;
  const startY = y + padY + (innerH - totalH) / 2 + lineH / 2;
  const textX =
    cfg.align === 'left'
      ? x + padX
      : cfg.align === 'right'
      ? x + panelW - padX
      : x + panelW / 2;

  if (cfg.glow || cfg.boardStyle === 'neon') {
    ctx.shadowColor = cfg.textColor;
    ctx.shadowBlur = Math.max(3, 9 * scale);
  }

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const ly = startY + i * lineH;
    ctx.fillText(line, textX, ly);

    if (cfg.underline && line.trim().length > 0) {
      const m = ctx.measureText(line);
      const uw = m.width;
      const ux =
        cfg.align === 'left'
          ? textX
          : cfg.align === 'right'
          ? textX - uw
          : textX - uw / 2;
      ctx.beginPath();
      ctx.moveTo(ux, ly + fPx * 0.48);
      ctx.lineTo(ux + uw, ly + fPx * 0.48);
      ctx.strokeStyle = cfg.textColor;
      ctx.lineWidth = Math.max(0.8, fPx * 0.08);
      ctx.stroke();
    }
  }

  ctx.restore();
  ctx.restore();
}

function getPostColors(style: SignboardConfig['boardStyle']): { fill: string; stroke: string } {
  if (style === 'wood') return { fill: '#784826', stroke: '#3f220e' };
  if (style === 'minimal') return { fill: 'rgba(148, 163, 184, 0.72)', stroke: 'rgba(226, 232, 240, 0.6)' };
  return { fill: '#334155', stroke: '#0f172a' };
}

export function drawSignboard2D(
  ctx: Any2DContext,
  item: FurnitureItem,
  now: number
): void {
  const cfg = normalizeSignboardConfig(item.meta?.signboard);
  const cx = (item.x + item.w / 2) * TILE_SIZE;
  const cy = (item.y + item.h / 2) * TILE_SIZE;
  const panelW = cfg.widthTiles * TILE_SIZE;
  const panelH = cfg.heightPx;
  const lift = cfg.standHeight * 0.45;
  const postColors = getPostColors(cfg.boardStyle);

  ctx.save();
  // Footprint ground shadow
  ctx.fillStyle = 'rgba(15, 23, 42, 0.3)';
  ctx.beginPath();
  ctx.ellipse(
    cx,
    cy + 6,
    Math.min(panelW * 0.48, (item.w * TILE_SIZE) / 2 + 8),
    Math.max(5, (item.h * TILE_SIZE) * 0.24),
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();

  const panelBottomY = cy - lift;
  const panelTopY = panelBottomY - panelH + 10;

  if (cfg.standHeight > 0) {
    const postOffsets =
      cfg.widthTiles <= 1.5 ? [0] : [-panelW * 0.34, panelW * 0.34];
    for (const off of postOffsets) {
      ctx.fillStyle = postColors.fill;
      ctx.strokeStyle = postColors.stroke;
      ctx.lineWidth = 1;
      ctx.fillRect(cx + off - 2.5, panelBottomY + 4, 5, cy + 5 - (panelBottomY + 4));
      ctx.strokeRect(cx + off - 2.5, panelBottomY + 4, 5, cy + 5 - (panelBottomY + 4));
    }
  }

  drawSignboardPanel(
    ctx,
    cx - panelW / 2,
    panelTopY,
    panelW,
    panelH,
    cfg,
    now,
    1
  );
  ctx.restore();
}

export function drawSignboard25D(
  ctx: Any2DContext,
  item: FurnitureItem,
  baseZ: number,
  now: number,
  camera: CameraState,
  width: number,
  height: number,
  zoom: number
): void {
  const cfg = normalizeSignboardConfig(item.meta?.signboard);
  const wx = (item.x + item.w / 2) * TILE_SIZE;
  const wy = (item.y + item.h / 2) * TILE_SIZE;
  const isSideways = item.dir === 'left' || item.dir === 'right';
  const postColors = getPostColors(cfg.boardStyle);

  const ground = projectWorld(wx, wy, baseZ, camera, width, height);
  const top = projectWorld(wx, wy, baseZ + cfg.standHeight, camera, width, height);

  ctx.save();
  // Ground shadow
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.beginPath();
  ctx.ellipse(
    ground.sx,
    ground.sy,
    Math.max(10, cfg.widthTiles * TILE_SIZE * 0.36 * zoom),
    Math.max(4, 9 * zoom * camera.squash),
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();

  // Stand post(s) anchored in 3D space
  if (cfg.standHeight > 0) {
    const halfSpan = cfg.widthTiles <= 1.5 ? 0 : cfg.widthTiles * TILE_SIZE * 0.34;
    const offsets = halfSpan === 0 ? [0] : [-halfSpan, halfSpan];
    for (const off of offsets) {
      const px = isSideways ? wx : wx + off;
      const py = isSideways ? wy + off : wy;
      const bPt = projectWorld(px, py, baseZ, camera, width, height);
      const tPt = projectWorld(px, py, baseZ + cfg.standHeight + 4, camera, width, height);

      ctx.strokeStyle = postColors.stroke;
      ctx.lineWidth = Math.max(3, 6.2 * zoom);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bPt.sx, bPt.sy);
      ctx.lineTo(tPt.sx, tPt.sy);
      ctx.stroke();

      ctx.strokeStyle = postColors.fill;
      ctx.lineWidth = Math.max(1.8, 3.8 * zoom);
      ctx.beginPath();
      ctx.moveTo(bPt.sx, bPt.sy);
      ctx.lineTo(tPt.sx, tPt.sy);
      ctx.stroke();
    }
  }

  const panelW = cfg.widthTiles * TILE_SIZE * zoom;
  const panelH = cfg.heightPx * zoom;
  drawSignboardPanel(
    ctx,
    top.sx - panelW / 2,
    top.sy - panelH,
    panelW,
    panelH,
    cfg,
    now,
    zoom
  );
  ctx.restore();
}

export function createSignboardThumbSurface(): SpriteSurface {
  const s = createSurface(96, 44);
  const ctx = get2DContext(s);
  ctx.fillStyle = '#334155';
  ctx.fillRect(20, 31, 5, 11);
  ctx.fillRect(71, 31, 5, 11);
  drawSignboardPanel(
    ctx,
    4,
    3,
    88,
    30,
    {
      ...DEFAULT_SIGNBOARD_CONFIG,
      text: 'SIGN',
      fontSize: 13,
      borderRadius: 5,
      borderWidth: 2,
    },
    0,
    1
  );
  return s;
}
