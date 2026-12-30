import { FURNITURE_SPECS } from '../data/defaultOffice';
import {
  EMOTE_META,
  STATUS_META,
  type Direction,
} from '../types/avatar';
import {
  DEFAULT_CHAIR_COLOR,
  DEFAULT_SIGNBOARD_CONFIG,
  normalizeSignboardConfig,
  TILE_SIZE,
  type DeskAssignment,
  type DeskCustomization,
  type FloorLevel,
  type FurnitureItem,
  type LightingMode,
  type OfficeLayout,
} from '../types/office';
import type {
  ActiveProjectile,
  ActiveSlashEffect,
  FloatingCombatText,
} from './combat';
import type { CompanionPetRenderItem } from './companionPet';
import { getCompanionPetSpriteSet } from './companionPetSprites';
import { getAvatarSpriteSet, type AvatarPose } from './avatarSprites';
import {
  getZoomScale,
  isCameraFlat,
  projectWorld,
  ZOOM_STEPS,
  type CameraState,
  type ViewMode,
} from './camera';
import {
  findStairAtTile,
  getFloorElevation,
  getFloorFurniture,
  getFloorTiles,
} from './lowerFloor';
import {
  getAutoWallFamily,
  getAutoWallMask,
  getWallFaceBridgeMask,
} from './mapEditorUtils';
import { getAutoWallSprite, getChairSpritePair, getOfficeSpriteAtlas } from './officeSprites';
import {
  drawSignboard25D,
  drawSignboard2D,
  hexToRgba,
} from './signboardRenderer';
import { getChairSeatAnchor, type Particle, type SimPlayer } from './simulation';
import { createSurface, get2DContext, type SpriteSurface } from './spriteCompiler';
import {
  drawSpriteStack,
  getAutoWallStack,
  getChairStack,
  getDeskStack,
  getFurnitureStack,
  getTileStack,
  getWallBridgeStack,
} from './voxelStacks';

export { getZoomScale, ZOOM_STEPS, type CameraState, type ViewMode };

export interface EditorPreview {
  active: boolean;
  editorFloor?: FloorLevel;
  hoverTileX: number;
  hoverTileY: number;
  placeType?: FurnitureItem['type'];
  w?: number;
  h?: number;
  dir?: Direction;
  selectedId?: string | null;
  selectedIds?: string[];
  dangerHoverId?: string | null;
  marqueeRect?: {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
  } | null;
  valid?: boolean;
  showGrid?: boolean;
  showSpawn?: boolean;
  rectPreview?: {
    x0: number;
    y0: number;
    x1: number;
    y1: number;
    kind: 'fill' | 'box';
  } | null;
}

export interface RenderSceneInput {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  dpr: number;
  now: number;
  layout: OfficeLayout;
  camera: CameraState;
  lighting: LightingMode;
  players: SimPlayer[];
  localUserId: string;
  deskAssignments: DeskAssignment[];
  deskCustomizations: Record<string, DeskCustomization>;
  floorLampStates: Record<string, boolean>;
  walkMarker: { x: number; y: number; until: number } | null;
  hoveredItem: FurnitureItem | null;
  nearestPrompt: { item: FurnitureItem; label: string } | null;
  jukeboxPlaying: boolean;
  particles: Particle[];
  companionPets?: CompanionPetRenderItem[];
  upperFloorAlpha?: number;
  showCombat?: boolean;
  slashes?: ActiveSlashEffect[];
  projectiles?: ActiveProjectile[];
  floatingTexts?: FloatingCombatText[];
  shakeOffset?: { x: number; y: number };
  editorPreview?: EditorPreview;
}

interface RenderableEntity {
  sortY: number;
  subLayer: number;
  draw: (ctx: CanvasRenderingContext2D) => void;
}

function resolveAvatarPose(p: SimPlayer, now: number): AvatarPose {
  if (p.activeEmote === 'dance') {
    return Math.floor(now / 240) % 2 === 0 ? 'dance1' : 'dance2';
  }
  if (p.activeEmote === 'wave') {
    return 'wave';
  }
  if (p.sittingChairId) {
    const period = p.status === 'working' ? 220 : 650;
    return Math.floor(now / period) % 2 === 0 ? 'sit1' : 'sit2';
  }
  if (p.isMoving) {
    return Math.floor(p.walkAnimTime * 7) % 2 === 0 ? 'walk1' : 'walk2';
  }
  return 'idle';
}

function dirToTurnRad(dir: Direction): number {
  switch (dir) {
    case 'down':
      return 0;
    case 'left':
      return Math.PI / 2;
    case 'up':
      return Math.PI;
    case 'right':
      return -Math.PI / 2;
  }
}

function projectDirToScreen(dir: Direction, yaw: number): Direction {
  const fx = dir === 'right' ? 1 : dir === 'left' ? -1 : 0;
  const fy = dir === 'down' ? 1 : dir === 'up' ? -1 : 0;
  const cs = Math.cos(yaw);
  const sn = Math.sin(yaw);
  const svx = fx * cs - fy * sn;
  const svy = fx * sn + fy * cs;
  if (Math.abs(svy) >= Math.abs(svx)) {
    return svy >= 0 ? 'down' : 'up';
  }
  return svx >= 0 ? 'right' : 'left';
}

function drawAvatarBillboard(
  ctx: CanvasRenderingContext2D,
  sprite: SpriteSurface,
  heldSpr: SpriteSurface | null,
  screenDir: Direction,
  wx: number,
  wy: number,
  wz: number,
  isSit: boolean,
  hitFlash: boolean,
  spawnProtected: boolean,
  now: number,
  camera: CameraState,
  viewW: number,
  viewH: number
): void {
  const pos = projectWorld(wx, wy, wz, camera, viewW, viewH);
  const spriteScale = getZoomScale(camera) * 1.1;
  const drawW = Math.round(24 * spriteScale);
  const drawH = Math.round(32 * spriteScale);
  const dx = Math.round(pos.sx - drawW / 2);
  const dy = Math.round(pos.sy - drawH + Math.round((isSit ? 5 : 3) * spriteScale));

  if (spawnProtected) {
    const pulse = 0.45 + 0.35 * Math.sin(now * 0.015);
    ctx.save();
    ctx.strokeStyle = `rgba(56, 189, 248, ${pulse})`;
    ctx.lineWidth = Math.max(1.5, 1.5 * spriteScale);
    ctx.beginPath();
    ctx.ellipse(pos.sx, pos.sy, 11 * spriteScale, 5.5 * spriteScale, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(sprite as CanvasImageSource, dx, dy, drawW, drawH);

  if (hitFlash) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = 'rgba(255, 120, 120, 0.55)';
    ctx.fillRect(dx + Math.round(4 * spriteScale), dy + Math.round(3 * spriteScale), drawW - Math.round(8 * spriteScale), drawH - Math.round(5 * spriteScale));
    ctx.restore();
  }

  if (heldSpr) {
    const heldSz = Math.round(8 * spriteScale);
    const hx =
      screenDir === 'left'
        ? dx + Math.round(1 * spriteScale)
        : dx + Math.round(18 * spriteScale);
    const hy = dy + Math.round(17 * spriteScale);
    ctx.drawImage(heldSpr as CanvasImageSource, hx, hy, heldSz, heldSz);
  }
}

function drawCombatSlashAtScreen(
  ctx: CanvasRenderingContext2D,
  slash: ActiveSlashEffect,
  sx: number,
  sy: number,
  scale: number,
  now: number,
  yaw: number,
  squash: number
): void {
  const progress = Math.max(0, Math.min(1, (now - slash.createdAt) / slash.durationMs));
  if (progress >= 1) return;
  const alpha = 1 - progress * progress;

  ctx.save();
  ctx.translate(sx, sy);
  ctx.scale(1, squash);
  ctx.globalAlpha = alpha;

  if (slash.kind === 'shockwave') {
    const r = slash.range * (0.25 + progress * 0.85) * scale;
    ctx.strokeStyle = slash.color;
    ctx.lineWidth = Math.max(2, (5 - progress * 3.5) * scale);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = slash.glow;
    ctx.lineWidth = Math.max(1, 2 * scale);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.68, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    const screenAngle = slash.angle + yaw;
    const radius = slash.range * scale * (0.82 + progress * 0.18);
    const halfArc = slash.arcRad / 2;
    const startA = screenAngle - halfArc;
    const endA = screenAngle + halfArc;

    ctx.shadowColor = slash.color;
    ctx.shadowBlur = 10 * scale;
    ctx.strokeStyle = slash.color;
    ctx.lineWidth = Math.max(2.5, (slash.weaponId === 'fists' ? 4 : 7) * (1 - progress * 0.45) * scale);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, 0, radius, startA, endA);
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(1, 2.2 * (1 - progress * 0.5) * scale);
    ctx.beginPath();
    ctx.arc(0, 0, radius, startA + 0.1, endA - 0.1);
    ctx.stroke();
  }

  ctx.restore();
}

function drawCombatProjectileAtScreen(
  ctx: CanvasRenderingContext2D,
  proj: ActiveProjectile,
  sx: number,
  sy: number,
  scale: number,
  yaw: number
): void {
  ctx.save();
  ctx.translate(sx, sy);

  if (proj.weaponId === 'blaster') {
    const ang = Math.atan2(proj.vy, proj.vx) + yaw;
    ctx.rotate(ang);
    ctx.shadowColor = '#ef4444';
    ctx.shadowBlur = 8 * scale;
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(-9 * scale, -2.5 * scale, 18 * scale, 5 * scale);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-6 * scale, -1 * scale, 12 * scale, 2 * scale);
  } else if (proj.weaponId === 'cap_shield') {
    const r = 7.5 * scale;
    ctx.rotate(proj.spin);
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.48, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2563eb';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-1 * scale, -1 * scale, 2 * scale, 2 * scale);
  } else if (proj.weaponId === 'batarang') {
    ctx.rotate(proj.spin);
    ctx.shadowColor = '#facc15';
    ctx.shadowBlur = 6 * scale;
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(-7 * scale, -3 * scale);
    ctx.lineTo(0, 1 * scale);
    ctx.lineTo(7 * scale, -3 * scale);
    ctx.lineTo(4 * scale, 3 * scale);
    ctx.lineTo(0, 1.5 * scale);
    ctx.lineTo(-4 * scale, 3 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = Math.max(1, 1.4 * scale);
    ctx.stroke();
  } else if (proj.weaponId === 'doom_bolt') {
    const r = 5.4 * scale;
    ctx.shadowColor = '#22c55e';
    ctx.shadowBlur = 10 * scale;
    ctx.fillStyle = '#22c55e';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.rotate(proj.spin * 1.4);
    ctx.strokeStyle = '#4ade80';
    ctx.lineWidth = Math.max(1.2, 1.8 * scale);
    ctx.strokeRect(-r * 0.95, -r * 0.95, r * 1.9, r * 1.9);
    ctx.restore();
    ctx.fillStyle = '#bbf7d0';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.5, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Web-shooter silk orb
    ctx.fillStyle = '#f8fafc';
    ctx.shadowColor = '#cbd5e1';
    ctx.shadowBlur = 5 * scale;
    ctx.beginPath();
    ctx.arc(0, 0, 4.2 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = Math.max(1, scale);
    ctx.stroke();
  }

  ctx.restore();
}

function getCanonicalTopOffset(type: FurnitureItem['type']): number {
  switch (type) {
    case 'desk_slot':
    case 'kitchen_counter':
    case 'sofa':
    case 'reception_desk':
    case 'coffee_machine':
    case 'cabinet':
      return -4;
    case 'bookshelf':
      return -16;
    case 'whiteboard':
      return -10;
    case 'elevator':
      return -18;
    case 'filing_cabinet':
      return -8;
    case 'floor_lamp':
    case 'shelf':
      return -12;
    case 'atrium_tree':
      return -48;
    case 'conf_table':
    case 'ping_pong':
    case 'roulette_table':
      return 0;
    default:
      return -2;
  }
}

function getFurnitureDrawAnchor(item: FurnitureItem): {
  dx: number;
  dy: number;
  sortY: number;
} {
  const px = Math.round(item.x * TILE_SIZE);
  const py = Math.round(item.y * TILE_SIZE);
  const footY = Math.round((item.y + item.h) * TILE_SIZE);
  return { dx: px, dy: py + getCanonicalTopOffset(item.type), sortY: footY };
}

let floorCache: {
  tilesRef: OfficeLayout['tiles'];
  furnitureRef: OfficeLayout['furniture'];
  customRef: Record<string, DeskCustomization>;
  width: number;
  height: number;
  surface: SpriteSurface;
} | null = null;

let lowerFloorCache: {
  lowerTilesRef: OfficeLayout['tiles'];
  lowerFurnitureRef: OfficeLayout['furniture'];
  upperTilesRef: OfficeLayout['tiles'];
  width: number;
  height: number;
  surface: SpriteSurface;
} | null = null;

let upperRimCache: {
  tilesRef: OfficeLayout['tiles'];
  width: number;
  height: number;
  surface: SpriteSurface;
} | null = null;

const slabCache = new Map<
  string,
  { tilesRef: OfficeLayout['tiles']; width: number; height: number; surface: SpriteSurface }
>();

let lowerVisMaskCache: {
  tilesRef: OfficeLayout['tiles'];
  width: number;
  height: number;
  mask: Uint8Array;
} | null = null;

function getLowerVisibilityMask(layout: OfficeLayout): Uint8Array {
  if (
    lowerVisMaskCache &&
    lowerVisMaskCache.tilesRef === layout.tiles &&
    lowerVisMaskCache.width === layout.width &&
    lowerVisMaskCache.height === layout.height
  ) {
    return lowerVisMaskCache.mask;
  }
  const w = layout.width;
  const h = layout.height;
  const mask = new Uint8Array(w * h);
  const RADIUS = 3;
  for (let ty = 0; ty < h; ty++) {
    const row = layout.tiles[ty];
    if (!row) continue;
    for (let tx = 0; tx < w; tx++) {
      if (tx === 0 || tx === w - 1 || ty === 0 || ty === h - 1) {
        mask[ty * w + tx] = 1;
      }
      const tile = row[tx];
      if (tile === 'void' || tile === 'empty') {
        const y0 = Math.max(0, ty - RADIUS);
        const y1 = Math.min(h - 1, ty + RADIUS);
        const x0 = Math.max(0, tx - RADIUS);
        const x1 = Math.min(w - 1, tx + RADIUS);
        for (let ny = y0; ny <= y1; ny++) {
          const base = ny * w;
          for (let nx = x0; nx <= x1; nx++) {
            mask[base + nx] = 1;
          }
        }
      }
    }
  }
  lowerVisMaskCache = { tilesRef: layout.tiles, width: w, height: h, mask };
  return mask;
}

function getCachedFloorSurface(
  layout: OfficeLayout,
  deskCustomizations: Record<string, DeskCustomization>
): SpriteSurface {
  if (
    floorCache &&
    floorCache.tilesRef === layout.tiles &&
    floorCache.furnitureRef === layout.furniture &&
    floorCache.customRef === deskCustomizations &&
    floorCache.width === layout.width &&
    floorCache.height === layout.height
  ) {
    return floorCache.surface;
  }

  const atlas = getOfficeSpriteAtlas();
  const s = createSurface(layout.width * TILE_SIZE, layout.height * TILE_SIZE);
  const c = get2DContext(s);

  for (let ty = 0; ty < layout.height; ty++) {
    const row = layout.tiles[ty];
    if (!row) continue;
    for (let tx = 0; tx < layout.width; tx++) {
      const tile = row[tx];
      if (tile === 'empty' || tile === 'void' || tile === 'wall_top') continue;
      const baseTile =
        tile === 'wall_front' ||
        tile === 'wall_side' ||
        tile === 'window' ||
        tile === 'window_side' ||
        tile === 'divider_blue' ||
        tile === 'divider_blue_v' ||
        tile === 'divider_amber' ||
        tile === 'divider_amber_v' ||
        tile === 'glass_wall' ||
        tile === 'glass_wall_v'
          ? atlas.tiles.floor_check
          : atlas.tiles[tile] ?? atlas.tiles.floor_check;
      if (baseTile) {
        c.drawImage(baseTile as CanvasImageSource, tx * TILE_SIZE, ty * TILE_SIZE);
      }
    }
  }

  for (const item of layout.furniture) {
    if (item.type === 'rug_lounge' || item.type === 'rug_entry') {
      const spr = atlas.furniture[item.type];
      if (spr) {
        const dir = item.dir ?? 'down';
        if (dir === 'down') {
          c.drawImage(spr as CanvasImageSource, item.x * TILE_SIZE, item.y * TILE_SIZE);
        } else {
          const spec = FURNITURE_SPECS[item.type];
          const cw = spec.w * TILE_SIZE;
          const ch = spec.h * TILE_SIZE;
          c.save();
          c.translate((item.x + item.w / 2) * TILE_SIZE, (item.y + item.h / 2) * TILE_SIZE);
          c.rotate(dirToTurnRad(dir));
          c.drawImage(spr as CanvasImageSource, -cw / 2, -ch / 2);
          c.restore();
        }
      }
    }
    if (item.type === 'desk_slot') {
      const custom = deskCustomizations[item.id];
      if (custom && custom.rugColor && custom.rugColor !== 'none') {
        c.fillStyle = custom.rugColor;
        c.globalAlpha = 0.48;
        c.fillRect(
          item.x * TILE_SIZE - 4,
          item.y * TILE_SIZE - 4,
          item.w * TILE_SIZE + 8,
          item.h * TILE_SIZE + 26
        );
        c.globalAlpha = 1;
      }
    }
  }

  floorCache = {
    tilesRef: layout.tiles,
    furnitureRef: layout.furniture,
    customRef: deskCustomizations,
    width: layout.width,
    height: layout.height,
    surface: s,
  };
  return s;
}

function getCachedLowerFloorSurface(layout: OfficeLayout): SpriteSurface | null {
  const lower = layout.lowerFloor;
  if (!lower) return null;
  if (
    lowerFloorCache &&
    lowerFloorCache.lowerTilesRef === lower.tiles &&
    lowerFloorCache.lowerFurnitureRef === lower.furniture &&
    lowerFloorCache.upperTilesRef === layout.tiles &&
    lowerFloorCache.width === layout.width &&
    lowerFloorCache.height === layout.height
  ) {
    return lowerFloorCache.surface;
  }

  const atlas = getOfficeSpriteAtlas();
  const s = createSurface(layout.width * TILE_SIZE, layout.height * TILE_SIZE);
  const c = get2DContext(s);

  for (let ty = 0; ty < layout.height; ty++) {
    const row = lower.tiles[ty];
    if (!row) continue;
    for (let tx = 0; tx < layout.width; tx++) {
      const tile = row[tx];
      if (tile === 'empty' || tile === 'wall_top' || tile === 'void') continue;
      const baseTile =
        tile === 'wall_front' ||
        tile === 'wall_side' ||
        tile === 'window' ||
        tile === 'window_side' ||
        tile === 'divider_blue' ||
        tile === 'divider_blue_v' ||
        tile === 'divider_amber' ||
        tile === 'divider_amber_v' ||
        tile === 'glass_wall' ||
        tile === 'glass_wall_v'
          ? atlas.tiles.floor_check
          : atlas.tiles[tile] ?? atlas.tiles.floor_check;
      if (baseTile) {
        c.drawImage(baseTile as CanvasImageSource, tx * TILE_SIZE, ty * TILE_SIZE);
      }
    }
  }

  for (const item of lower.furniture) {
    if (item.type === 'rug_lounge' || item.type === 'rug_entry') {
      const spr = atlas.furniture[item.type];
      if (spr) {
        c.drawImage(spr as CanvasImageSource, item.x * TILE_SIZE, item.y * TILE_SIZE);
      }
    }
  }

  // Subtle shadow tint under solid 2F overhang so the sunlit atrium well pops!
  for (let ty = 0; ty < layout.height; ty++) {
    const upperRow = layout.tiles[ty];
    const lowerRow = lower.tiles[ty];
    if (!upperRow || !lowerRow) continue;
    for (let tx = 0; tx < layout.width; tx++) {
      if (
        lowerRow[tx] === 'wall_top' ||
        lowerRow[tx] === 'void' ||
        lowerRow[tx] === 'empty'
      ) {
        continue;
      }
      if (upperRow[tx] !== 'void' && upperRow[tx] !== 'empty') {
        c.fillStyle = 'rgba(8, 12, 22, 0.20)';
        c.fillRect(tx * TILE_SIZE, ty * TILE_SIZE, TILE_SIZE, TILE_SIZE);
      }
    }
  }

  lowerFloorCache = {
    lowerTilesRef: lower.tiles,
    lowerFurnitureRef: lower.furniture,
    upperTilesRef: layout.tiles,
    width: layout.width,
    height: layout.height,
    surface: s,
  };
  return s;
}

function getCachedUpperRimSurface(layout: OfficeLayout): SpriteSurface {
  if (
    upperRimCache &&
    upperRimCache.tilesRef === layout.tiles &&
    upperRimCache.width === layout.width &&
    upperRimCache.height === layout.height
  ) {
    return upperRimCache.surface;
  }

  const s = createSurface(layout.width * TILE_SIZE, layout.height * TILE_SIZE);
  const c = get2DContext(s);
  c.fillStyle = '#273144';
  for (let ty = 0; ty < layout.height; ty++) {
    const row = layout.tiles[ty];
    if (!row) continue;
    for (let tx = 0; tx < layout.width; tx++) {
      if (row[tx] !== 'void' && row[tx] !== 'empty') {
        c.fillRect(tx * TILE_SIZE, ty * TILE_SIZE, TILE_SIZE, TILE_SIZE);
      }
    }
  }
  upperRimCache = {
    tilesRef: layout.tiles,
    width: layout.width,
    height: layout.height,
    surface: s,
  };
  return s;
}

function getCachedSlabSurface(layout: OfficeLayout, fillColor: string): SpriteSurface {
  const tiles = layout.lowerFloor ? layout.lowerFloor.tiles : layout.tiles;
  const cached = slabCache.get(fillColor);
  if (
    cached &&
    cached.tilesRef === tiles &&
    cached.width === layout.width &&
    cached.height === layout.height
  ) {
    return cached.surface;
  }

  const s = createSurface(layout.width * TILE_SIZE, layout.height * TILE_SIZE);
  const c = get2DContext(s);
  c.fillStyle = fillColor;
  for (let ty = 0; ty < layout.height; ty++) {
    const row = tiles[ty];
    if (!row) continue;
    for (let tx = 0; tx < layout.width; tx++) {
      const tile = row[tx];
      if (tile !== 'empty' && tile !== 'void') {
        c.fillRect(tx * TILE_SIZE, ty * TILE_SIZE, TILE_SIZE, TILE_SIZE);
      }
    }
  }
  slabCache.set(fillColor, {
    tilesRef: tiles,
    width: layout.width,
    height: layout.height,
    surface: s,
  });
  return s;
}

function drawRoundedBubble(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  tailX: number
): void {
  const rad = Math.min(r, w / 2 - 2, h / 2 - 2);
  const tx = Math.max(x + rad + 6, Math.min(x + w - rad - 6, tailX));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(tx + 5, y + h);
  ctx.quadraticCurveTo(tx + 2, y + h + 4, tx, y + h + 6);
  ctx.quadraticCurveTo(tx - 2, y + h + 4, tx - 5, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function wrapSpeechLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';

  const pushTruncated = (line: string) => {
    let s = line;
    while (s.length > 3 && ctx.measureText(`${s}...`).width > maxWidth) {
      s = s.slice(0, -1);
    }
    lines.push(`${s.trimEnd()}...`);
  };

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else if (!current) {
      let chunk = word;
      while (chunk.length > 1 && ctx.measureText(chunk).width > maxWidth) {
        chunk = chunk.slice(0, -1);
      }
      if (lines.length === 1) {
        pushTruncated(chunk);
        return lines;
      }
      lines.push(chunk);
      current = word.slice(chunk.length);
    } else {
      if (lines.length === 1) {
        pushTruncated(current);
        return lines;
      }
      lines.push(current);
      current = word;
    }
  }
  if (current) {
    if (lines.length >= 2) {
      pushTruncated(`${lines.pop() ?? ''} ${current}`);
    } else if (ctx.measureText(current).width > maxWidth) {
      pushTruncated(current);
    } else {
      lines.push(current);
    }
  }
  return lines.length > 0 ? lines.slice(0, 2) : ['...'];
}

export function renderOfficeScene(input: RenderSceneInput): void {
  const {
    ctx,
    width,
    height,
    dpr,
    now,
    layout,
    camera: rawCamera,
    players,
    localUserId,
    deskAssignments,
    nearestPrompt,
    showCombat = false,
    floatingTexts,
    shakeOffset,
    editorPreview,
  } = input;

  const camera =
    shakeOffset && (shakeOffset.x !== 0 || shakeOffset.y !== 0)
      ? {
          ...rawCamera,
          x: rawCamera.x + shakeOffset.x,
          y: rawCamera.y + shakeOffset.y,
        }
      : rawCamera;

  const zoom = getZoomScale(camera);
  const flat = isCameraFlat(camera);

  const assignmentByDesk = new Map<string, DeskAssignment>();
  for (const a of deskAssignments) {
    assignmentByDesk.set(a.deskId, a);
  }
  const deskOccupied = new Map<string, boolean>();
  for (const p of players) {
    if (p.isDead) continue;
    if (p.sittingChairId) {
      const chair = layout.furniture.find((f) => f.id === p.sittingChairId);
      if (chair?.meta?.pairedDeskId) {
        deskOccupied.set(chair.meta.pairedDeskId, true);
      }
    }
  }

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#070b13';
  ctx.fillRect(0, 0, width, height);

  if (flat) {
    renderClassic2D({
      ...input,
      camera,
      zoom,
      assignmentByDesk,
      deskOccupied,
    });
  } else {
    renderDiorama25D({
      ...input,
      camera,
      zoom,
      assignmentByDesk,
      deskOccupied,
    });
  }

  // ============================================================================
  // PASS 5: NATIVE-DPR OVERLAY (SHARED BY 2D & 2.5D — PROJECTED & CLAMPED)
  // ============================================================================
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = true;

  const toScreen = (wx: number, wy: number, wz = 0) => {
    const p = projectWorld(wx, wy, wz, camera, width, height);
    return { sx: Math.round(p.sx), sy: Math.round(p.sy) };
  };

  const upperElev = getFloorElevation(layout, 1);
  const localPlayer = players.find((p) => p.userId === input.localUserId);
  const localFloor = editorPreview?.active
    ? editorPreview.editorFloor ?? 1
    : localPlayer?.floor ?? 1;
  const upperAlpha = input.upperFloorAlpha ?? 1;

  // Zone headers (2F zones when visible, 1F zones when downstairs or peeking into atrium)
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  if ((!layout.lowerFloor || upperAlpha > 0.45) && (!flat || !editorPreview?.active || localFloor === 1)) {
    for (const z of layout.zones) {
      const pos = toScreen(z.x * TILE_SIZE + 16, z.y * TILE_SIZE - 8, flat ? 0 : upperElev + 12);
      if (pos.sx < -120 || pos.sx > width + 120 || pos.sy < -40 || pos.sy > height + 40) continue;
      const textW = ctx.measureText(z.label).width + 14;
      const cx = Math.max(textW / 2 + 6, Math.min(width - textW / 2 - 6, pos.sx));
      const cy = Math.max(14, Math.min(height - 14, pos.sy));
      ctx.globalAlpha = layout.lowerFloor ? Math.min(1, upperAlpha) : 1;
      ctx.fillStyle = 'rgba(13, 20, 34, 0.82)';
      ctx.fillRect(cx - textW / 2, cy - 9, textW, 18);
      ctx.strokeStyle = z.color;
      ctx.lineWidth = 1;
      ctx.strokeRect(cx - textW / 2 + 0.5, cy - 8.5, textW - 1, 17);
      ctx.fillStyle = z.color;
      ctx.fillText(z.label, cx, cy + 0.5);
    }
    ctx.globalAlpha = 1;
  }
  if (layout.lowerFloor && (localFloor === 0 || !flat)) {
    for (const z of layout.lowerFloor.zones) {
      if (flat && localFloor === 1) continue;
      const pos = toScreen(z.x * TILE_SIZE + 16, z.y * TILE_SIZE - 8, flat ? 0 : 12);
      if (pos.sx < -120 || pos.sx > width + 120 || pos.sy < -40 || pos.sy > height + 40) continue;
      const textW = ctx.measureText(z.label).width + 14;
      const cx = Math.max(textW / 2 + 6, Math.min(width - textW / 2 - 6, pos.sx));
      const cy = Math.max(14, Math.min(height - 14, pos.sy));
      ctx.globalAlpha = localFloor === 0 ? 1 : 0.72;
      ctx.fillStyle = 'rgba(13, 20, 34, 0.82)';
      ctx.fillRect(cx - textW / 2, cy - 9, textW, 18);
      ctx.strokeStyle = z.color;
      ctx.lineWidth = 1;
      ctx.strokeRect(cx - textW / 2 + 0.5, cy - 8.5, textW - 1, 17);
      ctx.fillStyle = z.color;
      ctx.fillText(z.label, cx, cy + 0.5);
    }
    ctx.globalAlpha = 1;
  }

  // Desk owner plaques (2F)
  if (!layout.lowerFloor || !flat || localFloor === 1) {
    ctx.font = 'bold 10px ui-sans-serif, system-ui, sans-serif';
    ctx.globalAlpha = layout.lowerFloor ? Math.max(0.2, upperAlpha) : 1;
    for (const item of layout.furniture) {
      if (item.type !== 'desk_slot') continue;
      const assign = assignmentByDesk.get(item.id);
      const label = assign ? assign.ownerName : item.meta?.deskLabel ?? 'Open Desk';
      const pos = toScreen(
        (item.x + item.w / 2) * TILE_SIZE,
        (item.y + item.h) * TILE_SIZE + 4,
        flat ? 0 : upperElev
      );
      if (pos.sx < -80 || pos.sx > width + 80 || pos.sy < -30 || pos.sy > height + 30) continue;
      const w = ctx.measureText(label).width + 10;
      ctx.fillStyle = assign ? 'rgba(13, 20, 34, 0.88)' : 'rgba(27, 38, 56, 0.72)';
      ctx.fillRect(pos.sx - w / 2, pos.sy - 7, w, 14);
      ctx.fillStyle = assign ? '#f5c84c' : '#94a3b8';
      ctx.fillText(label, pos.sx, pos.sy + 0.5);
    }
    ctx.globalAlpha = 1;
  }

  // Players: nameplates (with overlap separation), HP bars, status dots, custom status, emotes, speech bubbles
  const placedTags: { x: number; y: number; w: number; h: number }[] = [];

  for (const p of players) {
    if (p.isDead) continue;
    const pFloor = p.floor ?? 1;
    const pZ = flat ? 0 : p.z ?? getFloorElevation(layout, pFloor);
    const otherFloor = Boolean(layout.lowerFloor && pFloor !== localFloor);
    if (flat && otherFloor) {
      // In flat 2D on 2F, only show 1F peers standing inside the open void well
      const ptx = Math.floor(p.x / TILE_SIZE);
      const pty = Math.floor(p.y / TILE_SIZE);
      if (!(localFloor === 1 && layout.tiles[pty]?.[ptx] === 'void')) continue;
    }

    const headScreen = toScreen(
      p.x,
      p.y - (flat ? 32 : 0),
      flat ? 0 : pZ + (p.sittingChairId ? 36 : 33)
    );
    const statusMeta = STATUS_META[p.status];
    const isMe = p.userId === localUserId;

    ctx.save();
    if (!isMe && otherFloor && localFloor === 0 && upperAlpha < 0.45) {
      ctx.globalAlpha = 0.35;
    }

    ctx.font = 'bold 11px ui-sans-serif, system-ui, sans-serif';
    const floorTag = otherFloor ? ` · ${pFloor === 1 ? '2F' : '1F'}` : '';
    const nameText = p.displayName + (isMe ? ' (You)' : '') + floorTag;
    const nameW = ctx.measureText(nameText).width;
    const pillW = nameW + 20;
    let pillX = Math.round(headScreen.sx - pillW / 2);
    let pillY = Math.round(headScreen.sy - (showCombat ? 26 : 18));

    pillX = Math.max(8, Math.min(width - pillW - 8, pillX));
    pillY = Math.max(8, Math.min(height - (showCombat ? 34 : 26), pillY));

    for (const prev of placedTags) {
      const overlapsX = pillX < prev.x + prev.w + 4 && pillX + pillW + 4 > prev.x;
      const overlapsY = Math.abs(pillY - prev.y) < prev.h + (showCombat ? 10 : 2);
      if (overlapsX && overlapsY) {
        pillY = Math.max(8, prev.y - (showCombat ? 28 : 20));
      }
    }
    placedTags.push({ x: pillX, y: pillY, w: pillW, h: 18 });

    ctx.fillStyle = 'rgba(13, 20, 34, 0.90)';
    ctx.fillRect(pillX, pillY, pillW, 18);
    ctx.strokeStyle = p.avatar.nameplateColor || '#60a5fa';
    ctx.lineWidth = 1;
    ctx.strokeRect(pillX + 0.5, pillY + 0.5, pillW - 1, 17);

    ctx.fillStyle = statusMeta.dotColor;
    ctx.beginPath();
    ctx.arc(pillX + 8, pillY + 9, 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#f3f6fb';
    ctx.fillText(nameText, pillX + 14, pillY + 9.5);

    const anchorX = pillX + pillW / 2;

    if (showCombat) {
      // HP Bar directly under nameplate pill
      const maxHp = Math.max(1, p.maxHp || 100);
      const hpRatio = Math.max(0, Math.min(1, p.hp / maxHp));
      const ghostRatio = Math.max(hpRatio, Math.min(1, p.displayHp / maxHp));
      const barW = 54;
      const barH = 6;
      const barX = Math.round(anchorX - barW / 2);
      const barY = pillY + 20;

      ctx.fillStyle = 'rgba(11, 16, 27, 0.94)';
      ctx.fillRect(barX, barY, barW, barH);
      if (ghostRatio > hpRatio) {
        ctx.fillStyle = 'rgba(254, 240, 138, 0.85)';
        ctx.fillRect(barX + 1, barY + 1, Math.round((barW - 2) * ghostRatio), barH - 2);
      }
      const lowPulse = hpRatio <= 0.3 ? 0.72 + 0.28 * Math.sin(now * 0.015) : 1;
      ctx.fillStyle =
        hpRatio > 0.6
          ? '#22c55e'
          : hpRatio > 0.3
          ? '#f59e0b'
          : `rgba(239, 68, 68, ${lowPulse})`;
      ctx.fillRect(barX + 1, barY + 1, Math.round((barW - 2) * hpRatio), barH - 2);

      ctx.strokeStyle = p.isRegenerating
        ? 'rgba(74, 222, 128, 0.9)'
        : 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = 1;
      ctx.strokeRect(barX + 0.5, barY + 0.5, barW - 1, barH - 1);
    }

    if (p.customStatus) {
      ctx.font = '10px ui-sans-serif, system-ui, sans-serif';
      const subText = p.customStatus.slice(0, 26);
      const subW = ctx.measureText(subText).width + 10;
      const sx = Math.max(8, Math.min(width - subW - 8, Math.round(anchorX - subW / 2)));
      const sy = Math.max(8, pillY - 15);
      ctx.fillStyle = 'rgba(27, 38, 56, 0.90)';
      ctx.fillRect(sx, sy, subW, 14);
      ctx.textAlign = 'center';
      ctx.fillStyle = statusMeta.textColor;
      ctx.fillText(subText, sx + subW / 2, sy + 7.5);
    }

    if (p.activeEmote) {
      const emote = EMOTE_META[p.activeEmote];
      if (emote) {
        const ey = Math.max(
          16,
          pillY - (p.customStatus ? 30 : 16) + Math.sin(now * 0.01) * 2
        );
        ctx.font = '16px ui-sans-serif, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(emote.icon, anchorX, ey);
      }
    }

    if (p.sfxText && p.sfxExpiresAt && p.sfxExpiresAt > now) {
      ctx.save();
      const remaining = Math.max(0, p.sfxExpiresAt - now);
      const t = Math.min(1, remaining / 2400);
      const age = 2400 - remaining;
      const popScale =
        age < 170
          ? 0.65 + Math.sin((age / 170) * (Math.PI * 0.62)) * 0.45
          : 1;
      const fadeAlpha = Math.max(0, Math.min(1, remaining / 420));
      const floatOffset = (1 - t) * 20;
      const color = p.sfxColor || '#f5c84c';

      ctx.font = 'bold 11px Silkscreen, ui-monospace, monospace';
      const tw = ctx.measureText(p.sfxText).width;
      const bw = Math.ceil(tw + 18);
      const bh = 22;
      const cx = Math.max(bw / 2 + 8, Math.min(width - bw / 2 - 8, anchorX));
      const cy = Math.max(24, pillY - (p.customStatus ? 46 : 32) - floatOffset);

      ctx.translate(cx, cy);
      ctx.scale(popScale, popScale);
      ctx.globalAlpha = fadeAlpha;

      const rx = -bw / 2;
      const ry = -bh / 2;
      const rad = 11;
      ctx.beginPath();
      ctx.roundRect(rx, ry, bw, bh, rad);
      ctx.fillStyle = 'rgba(11, 16, 27, 0.94)';
      ctx.fill();
      ctx.lineWidth = 1.75;
      ctx.strokeStyle = color;
      ctx.stroke();

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = color;
      ctx.fillText(p.sfxText, 0, 1);
      ctx.restore();
    }

    if (p.speechText) {
      ctx.save();
      ctx.font = '600 11.5px ui-sans-serif, system-ui, sans-serif';
      const lines = wrapSpeechLines(ctx, p.speechText, 184);
      const maxLineW = Math.max(...lines.map((ln) => ctx.measureText(ln).width));
      const padLeft = 20;
      const padRight = 11;
      const bw = Math.max(54, Math.min(224, Math.ceil(maxLineW + padLeft + padRight)));
      const lineH = 14;
      const bh = lines.length === 1 ? 26 : 40;

      const remaining = p.speechExpiresAt ? Math.max(0, p.speechExpiresAt - now) : 4000;
      const age = 6000 - remaining;
      const popScale =
        age < 180
          ? 0.72 + Math.sin((age / 180) * (Math.PI * 0.65)) * 0.35
          : 1;
      const fadeAlpha = Math.max(0, Math.min(1, remaining / 450));
      const bob = Math.sin(now * 0.005) * 1.4;

      const bx = Math.max(8, Math.min(width - bw - 8, Math.round(anchorX - bw / 2)));
      const by = Math.max(8, Math.round(pillY - (p.customStatus ? 20 : 6) - bh - 6 + bob));
      const accent = p.avatar.nameplateColor || '#f59e0b';
      const originX = Math.max(bx + 10, Math.min(bx + bw - 10, anchorX));
      const originY = by + bh + 6;

      ctx.globalAlpha = fadeAlpha;
      ctx.translate(originX, originY);
      ctx.scale(popScale, popScale);
      ctx.translate(-originX, -originY);

      ctx.shadowColor = 'rgba(15, 23, 42, 0.30)';
      ctx.shadowBlur = 7;
      ctx.shadowOffsetY = 3;
      drawRoundedBubble(ctx, bx, by, bw, bh, 11, anchorX);
      ctx.fillStyle = '#fffdf7';
      ctx.fill();

      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.75;
      ctx.stroke();

      // Subtle inner top highlight
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(bx + 11, by + 2);
      ctx.lineTo(bx + bw - 11, by + 2);
      ctx.stroke();

      // Cute colored accent dot on left
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(bx + 11, by + bh / 2, 2.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#1e293b';
      const startY = by + bh / 2 - ((lines.length - 1) * lineH) / 2;
      for (let li = 0; li < lines.length; li++) {
        ctx.fillText(lines[li], bx + padLeft, startY + li * lineH);
      }
      ctx.restore();
    }

    ctx.restore();
  }

  // Floating combat damage & heal numbers
  if (showCombat && floatingTexts && floatingTexts.length > 0) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const ft of floatingTexts) {
      const alpha = Math.max(0, Math.min(1, ft.life / ft.maxLife));
      const pos = toScreen(ft.x, ft.y - (flat ? 34 : 0), flat ? 0 : 34);
      ctx.globalAlpha = alpha;
      ctx.font = ft.isCrit
        ? '900 15px ui-sans-serif, system-ui, sans-serif'
        : '800 12px ui-sans-serif, system-ui, sans-serif';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(9, 13, 22, 0.92)';
      ctx.strokeText(ft.text, pos.sx, pos.sy);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, pos.sx, pos.sy);
    }
    ctx.restore();
  }

  // [E] Interact prompt
  if (nearestPrompt && !editorPreview?.active) {
    const { item, label } = nearestPrompt;
    const pos = toScreen(
      (item.x + item.w / 2) * TILE_SIZE,
      item.y * TILE_SIZE - 8,
      flat ? 0 : getFloorElevation(layout, localFloor) + 28
    );
    const text = `[E] ${label}`;
    ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    const w = ctx.measureText(text).width + 14;
    const px = Math.max(8, Math.min(width - w - 8, pos.sx - w / 2));
    const py = Math.max(12, Math.min(height - 24, pos.sy - 10));
    ctx.fillStyle = 'rgba(13, 20, 34, 0.94)';
    ctx.fillRect(px, py, w, 20);
    ctx.strokeStyle = '#f5c84c';
    ctx.lineWidth = 1;
    ctx.strokeRect(px + 0.5, py + 0.5, w - 1, 19);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fde68a';
    ctx.fillText(text, px + w / 2, py + 10);
  }

  ctx.restore();
}

function renderClassic2D(
  input: RenderSceneInput & {
    zoom: number;
    assignmentByDesk: Map<string, DeskAssignment>;
    deskOccupied: Map<string, boolean>;
  }
): void {
  const {
    ctx,
    width,
    height,
    dpr,
    now,
    layout,
    camera,
    lighting,
    players,
    deskCustomizations,
    floorLampStates,
    walkMarker,
    hoveredItem,
    jukeboxPlaying,
    particles,
    editorPreview,
    zoom,
    assignmentByDesk,
    deskOccupied,
  } = input;

  const atlas = getOfficeSpriteAtlas();
  const camLeft = Math.round(camera.x - width / (2 * zoom));
  const camTop = Math.round(camera.y - height / (2 * zoom));

  ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, -camLeft * dpr * zoom, -camTop * dpr * zoom);
  ctx.imageSmoothingEnabled = false;

  const minTx = Math.max(0, Math.floor(camLeft / TILE_SIZE) - 1);
  const maxTx = Math.min(layout.width - 1, Math.ceil((camLeft + width / zoom) / TILE_SIZE) + 1);
  const minTy = Math.max(0, Math.floor(camTop / TILE_SIZE) - 1);
  const maxTy = Math.min(layout.height - 1, Math.ceil((camTop + height / zoom) / TILE_SIZE) + 1);

  const localPlayer2D = players.find((p) => p.userId === input.localUserId);
  const activeFloor2D: FloorLevel = editorPreview?.active
    ? editorPreview.editorFloor ?? 1
    : localPlayer2D?.floor ?? 1;
  const activeTiles2D = getFloorTiles(layout, activeFloor2D);
  const activeFurniture2D = getFloorFurniture(layout, activeFloor2D);
  const wallLayoutView =
    activeFloor2D === 0 ? { ...layout, tiles: activeTiles2D } : layout;

  for (let ty = minTy; ty <= maxTy; ty++) {
    const row = activeTiles2D[ty];
    if (!row) continue;
    for (let tx = minTx; tx <= maxTx; tx++) {
      const tile = row[tx];
      if (tile === 'empty') {
        if (editorPreview?.active) {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
          ctx.fillRect(tx * TILE_SIZE, ty * TILE_SIZE, TILE_SIZE, TILE_SIZE);
        }
        continue;
      }
      if (activeFloor2D === 1 && tile === 'void' && layout.lowerFloor) {
        const lowerTile = layout.lowerFloor.tiles[ty]?.[tx] ?? 'floor_wood';
        if (lowerTile === 'empty' || lowerTile === 'void') continue;
        const lowerSpr = atlas.tiles[lowerTile] ?? atlas.tiles.floor_wood;
        ctx.drawImage(lowerSpr as CanvasImageSource, tx * TILE_SIZE, ty * TILE_SIZE);
        ctx.fillStyle = 'rgba(8, 12, 22, 0.28)';
        ctx.fillRect(tx * TILE_SIZE, ty * TILE_SIZE, TILE_SIZE, TILE_SIZE);
        continue;
      }
      const autoFam = getAutoWallFamily(tile);
      const sprite = autoFam
        ? getAutoWallSprite(autoFam, getAutoWallMask(wallLayoutView, tx, ty, tile))
        : atlas.tiles[tile] ?? atlas.tiles.floor_check;
      ctx.drawImage(sprite as CanvasImageSource, tx * TILE_SIZE, ty * TILE_SIZE);
    }
  }

  // Draw top-down grand staircase treads in classic 2D mode
  if (layout.lowerFloor) {
    for (const stair of layout.lowerFloor.stairs) {
      const sx = stair.x * TILE_SIZE;
      const sy = stair.y * TILE_SIZE;
      const sw = stair.w * TILE_SIZE;
      const sh = stair.h * TILE_SIZE;
      const steps = 6;
      for (let i = 0; i < steps; i++) {
        const t = i / steps;
        ctx.fillStyle = i % 2 === 0 ? '#9f7b58' : '#856444';
        if (stair.downDir === 'up' || stair.downDir === 'down') {
          ctx.fillRect(sx, sy + t * sh, sw, sh / steps);
          ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
          ctx.fillRect(sx, sy + t * sh, sw, 1.5);
        } else {
          ctx.fillRect(sx + t * sw, sy, sw / steps, sh);
          ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
          ctx.fillRect(sx + t * sw, sy, 1.5, sh);
        }
      }
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(sx + 0.5, sy + 0.5, sw - 1, sh - 1);
    }
  }

  // When editing 1F in 2D, draw a faint skylight footprint showing the 2F atrium cutout
  if (editorPreview?.active && activeFloor2D === 0) {
    ctx.save();
    for (let ty = minTy; ty <= maxTy; ty++) {
      const upperRow = layout.tiles[ty];
      if (!upperRow) continue;
      for (let tx = minTx; tx <= maxTx; tx++) {
        if (upperRow[tx] !== 'void') continue;
        const ox = tx * TILE_SIZE;
        const oy = ty * TILE_SIZE;
        ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
        ctx.fillRect(ox, oy, TILE_SIZE, TILE_SIZE);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.6)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 3]);
        if (layout.tiles[ty - 1]?.[tx] !== 'void') {
          ctx.beginPath();
          ctx.moveTo(ox, oy + 0.75);
          ctx.lineTo(ox + TILE_SIZE, oy + 0.75);
          ctx.stroke();
        }
        if (layout.tiles[ty + 1]?.[tx] !== 'void') {
          ctx.beginPath();
          ctx.moveTo(ox, oy + TILE_SIZE - 0.75);
          ctx.lineTo(ox + TILE_SIZE, oy + TILE_SIZE - 0.75);
          ctx.stroke();
        }
        if (layout.tiles[ty]?.[tx - 1] !== 'void') {
          ctx.beginPath();
          ctx.moveTo(ox + 0.75, oy);
          ctx.lineTo(ox + 0.75, oy + TILE_SIZE);
          ctx.stroke();
        }
        if (layout.tiles[ty]?.[tx + 1] !== 'void') {
          ctx.beginPath();
          ctx.moveTo(ox + TILE_SIZE - 0.75, oy);
          ctx.lineTo(ox + TILE_SIZE - 0.75, oy + TILE_SIZE);
          ctx.stroke();
        }
      }
    }
    ctx.setLineDash([]);
    ctx.restore();
  }

  // Cross-type wall face bridges (drawn after base tiles so they sit flush on neighbor wall faces)
  for (let ty = minTy; ty <= maxTy; ty++) {
    const row = activeTiles2D[ty];
    if (!row) continue;
    for (let tx = minTx; tx <= maxTx; tx++) {
      const tile = row[tx];
      const fam = getAutoWallFamily(tile);
      if (fam !== 'glass' && fam !== 'divider_blue' && fam !== 'divider_amber') continue;
      const bMask = getWallFaceBridgeMask(wallLayoutView, tx, ty, tile);
      if (bMask === 0) continue;

      const ox = tx * TILE_SIZE;
      const oy = ty * TILE_SIZE;
      const cOuter =
        fam === 'glass' ? '#334155' : fam === 'divider_blue' ? '#1e40af' : '#b45309';
      const cMid =
        fam === 'glass' ? '#7dd3fc' : fam === 'divider_blue' ? '#3b82f6' : '#f59e0b';
      const cHi =
        fam === 'glass' ? '#bae6fd' : fam === 'divider_blue' ? '#60a5fa' : '#fcd34d';
      const hiThick = fam === 'glass' ? 3 : 2;
      const hiOff = fam === 'glass' ? 13 : 15;

      const drawStub = (bx: number, by: number, bw: number, bh: number, vert: boolean) => {
        ctx.fillStyle = cOuter;
        ctx.fillRect(bx, by, bw, bh);
        if (vert) {
          ctx.fillStyle = cMid;
          ctx.fillRect(bx + 2, by, 6, bh);
          ctx.fillStyle = cHi;
          ctx.fillRect(ox + hiOff, by, hiThick, bh);
        } else {
          ctx.fillStyle = cMid;
          ctx.fillRect(bx, by + 2, bw, 6);
          ctx.fillStyle = cHi;
          ctx.fillRect(bx, oy + hiOff, bw, hiThick);
        }
      };

      if (bMask & 1) drawStub(ox + 11, oy - 12, 10, 12, true); // N
      if (bMask & 4) drawStub(ox + 11, oy + 32, 10, 12, true); // S
      if (bMask & 8) drawStub(ox - 12, oy + 11, 12, 10, false); // W
      if (bMask & 2) drawStub(ox + 32, oy + 11, 12, 10, false); // E
    }
  }

  for (const item of activeFurniture2D) {
    if (item.type === 'rug_lounge' || item.type === 'rug_entry') {
      const spr = atlas.furniture[item.type];
      if (spr) {
        const dir = item.dir ?? 'down';
        if (dir === 'down') {
          ctx.drawImage(spr as CanvasImageSource, item.x * TILE_SIZE, item.y * TILE_SIZE);
        } else {
          const spec = FURNITURE_SPECS[item.type];
          const cw = spec.w * TILE_SIZE;
          const ch = spec.h * TILE_SIZE;
          ctx.save();
          ctx.translate((item.x + item.w / 2) * TILE_SIZE, (item.y + item.h / 2) * TILE_SIZE);
          ctx.rotate(dirToTurnRad(dir));
          ctx.drawImage(spr as CanvasImageSource, -cw / 2, -ch / 2);
          ctx.restore();
        }
      }
    }
    if (item.type === 'desk_slot') {
      const custom = deskCustomizations[item.id];
      if (custom && custom.rugColor && custom.rugColor !== 'none') {
        ctx.fillStyle = custom.rugColor;
        ctx.globalAlpha = 0.48;
        ctx.fillRect(
          item.x * TILE_SIZE - 4,
          item.y * TILE_SIZE - 4,
          item.w * TILE_SIZE + 8,
          item.h * TILE_SIZE + 26
        );
        ctx.globalAlpha = 1;
      }
    }
  }

  if (walkMarker && now < walkMarker.until) {
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.015);
    ctx.strokeStyle = `rgba(96, 165, 250, ${0.45 + pulse * 0.4})`;
    ctx.lineWidth = 2;
    ctx.strokeRect(
      walkMarker.x * TILE_SIZE + 4,
      walkMarker.y * TILE_SIZE + 4,
      TILE_SIZE - 8,
      TILE_SIZE - 8
    );
  }

  if (hoveredItem && !editorPreview?.active) {
    ctx.strokeStyle = 'rgba(245, 200, 76, 0.75)';
    ctx.lineWidth = 1;
    ctx.strokeRect(
      hoveredItem.x * TILE_SIZE + 0.5,
      hoveredItem.y * TILE_SIZE + 0.5,
      hoveredItem.w * TILE_SIZE - 1,
      hoveredItem.h * TILE_SIZE - 1
    );
  }

  if (editorPreview?.active) {
    if (editorPreview.showGrid !== false) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
      ctx.lineWidth = 1;
      for (let tx = minTx; tx <= maxTx; tx++) {
        for (let ty = minTy; ty <= maxTy; ty++) {
          ctx.strokeRect(tx * TILE_SIZE + 0.5, ty * TILE_SIZE + 0.5, TILE_SIZE, TILE_SIZE);
        }
      }
    }

    if (editorPreview.rectPreview) {
      const rp = editorPreview.rectPreview;
      const rMinX = Math.max(0, Math.min(rp.x0, rp.x1));
      const rMaxX = Math.min(layout.width - 1, Math.max(rp.x0, rp.x1));
      const rMinY = Math.max(0, Math.min(rp.y0, rp.y1));
      const rMaxY = Math.min(layout.height - 1, Math.max(rp.y0, rp.y1));
      const rx = rMinX * TILE_SIZE;
      const ry = rMinY * TILE_SIZE;
      const rw = (rMaxX - rMinX + 1) * TILE_SIZE;
      const rh = (rMaxY - rMinY + 1) * TILE_SIZE;

      ctx.save();
      if (rp.kind === 'fill') {
        ctx.fillStyle = 'rgba(245, 200, 76, 0.26)';
        ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeStyle = '#f5c84c';
        ctx.lineWidth = 2;
        ctx.strokeRect(rx + 1, ry + 1, rw - 2, rh - 2);
      } else {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.34)';
        for (let ty = rMinY; ty <= rMaxY; ty++) {
          for (let tx = rMinX; tx <= rMaxX; tx++) {
            if (ty === rMinY || ty === rMaxY || tx === rMinX || tx === rMaxX) {
              ctx.fillRect(tx * TILE_SIZE, ty * TILE_SIZE, TILE_SIZE, TILE_SIZE);
            }
          }
        }
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 2;
        ctx.strokeRect(rx + 1, ry + 1, rw - 2, rh - 2);
      }
      const countLabel = `${rMaxX - rMinX + 1}×${rMaxY - rMinY + 1}`;
      ctx.font = 'bold 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      const lw = ctx.measureText(countLabel).width + 10;
      const lx = rx + rw / 2 - lw / 2;
      const ly = ry + rh / 2 - 8;
      ctx.fillStyle = 'rgba(11, 16, 27, 0.9)';
      ctx.fillRect(lx, ly, lw, 16);
      ctx.strokeStyle = rp.kind === 'fill' ? '#f5c84c' : '#38bdf8';
      ctx.lineWidth = 1;
      ctx.strokeRect(lx + 0.5, ly + 0.5, lw - 1, 15);
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(countLabel, rx + rw / 2, ry + rh / 2);
      ctx.restore();
    }

    if (editorPreview.showSpawn && activeFloor2D === 1) {
      const spx = layout.spawn.x * TILE_SIZE;
      const spy = layout.spawn.y * TILE_SIZE;
      ctx.save();
      ctx.fillStyle = 'rgba(16, 185, 129, 0.25)';
      ctx.fillRect(spx, spy, TILE_SIZE, TILE_SIZE);
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 2;
      ctx.strokeRect(spx + 1, spy + 1, TILE_SIZE - 2, TILE_SIZE - 2);
      ctx.fillStyle = '#10b981';
      ctx.fillRect(spx + 1, spy - 11, 30, 11);
      ctx.fillStyle = '#052e16';
      ctx.font = 'bold 7px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('SPAWN', spx + 16, spy - 5.5);
      ctx.restore();
    }

    const pw = (editorPreview.w ?? 1) * TILE_SIZE;
    const ph = (editorPreview.h ?? 1) * TILE_SIZE;
    const px = Math.round(editorPreview.hoverTileX * TILE_SIZE);
    const py = Math.round(editorPreview.hoverTileY * TILE_SIZE);
    ctx.fillStyle =
      editorPreview.valid === false ? 'rgba(239,68,68,0.3)' : 'rgba(96,165,250,0.22)';
    ctx.fillRect(px, py, pw, ph);

    if (editorPreview.placeType) {
      const pType = editorPreview.placeType;
      const pDir = editorPreview.dir ?? (pType === 'chair' ? 'up' : 'down');
      ctx.save();
      ctx.globalAlpha = 0.72;
      if (pType === 'chair') {
        const { seat, back } = getChairSpritePair(atlas, DEFAULT_CHAIR_COLOR, pDir);
        ctx.drawImage(seat as CanvasImageSource, px, py);
        ctx.drawImage(back as CanvasImageSource, px, py);
      } else if (pType === 'signboard') {
        drawSignboard2D(
          ctx,
          {
            id: '__preview_signboard__',
            type: 'signboard',
            x: editorPreview.hoverTileX,
            y: editorPreview.hoverTileY,
            w: editorPreview.w ?? 3,
            h: editorPreview.h ?? 1,
            dir: pDir,
            meta: { signboard: DEFAULT_SIGNBOARD_CONFIG },
          },
          now
        );
      } else {
        const spr = atlas.furniture[pType];
        if (spr) {
          const spec = FURNITURE_SPECS[pType];
          const cw = spec.w * TILE_SIZE;
          const ch = spec.h * TILE_SIZE;
          const topOff = getCanonicalTopOffset(pType);
          ctx.translate(Math.round(px + pw / 2), Math.round(py + ph / 2));
          if (pType !== 'atrium_tree') ctx.rotate(dirToTurnRad(pDir));
          const ox = Math.round(-cw / 2);
          const oy = Math.round(-ch / 2 + topOff);
          ctx.drawImage(spr as CanvasImageSource, ox, oy);
        }
      }
      ctx.restore();
    }

    ctx.strokeStyle = editorPreview.valid === false ? '#ef4444' : '#60a5fa';
    ctx.strokeRect(px + 0.5, py + 0.5, pw - 1, ph - 1);
    if (editorPreview.dir) {
      const cx = px + pw / 2;
      const cy = py + ph / 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(dirToTurnRad(editorPreview.dir));
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(0, 7);
      ctx.lineTo(-5, -3);
      ctx.lineTo(5, -3);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  const entities: RenderableEntity[] = [];

  for (const item of activeFurniture2D) {
    if (item.type === 'rug_lounge' || item.type === 'rug_entry') continue;

    if (item.type === 'signboard') {
      const footY = Math.round((item.y + item.h) * TILE_SIZE);
      entities.push({
        sortY: footY,
        subLayer: 2,
        draw: (c) => drawSignboard2D(c, item, now),
      });
      continue;
    }

    if (item.type === 'chair') {
      const chairDir: Direction = item.dir ?? 'up';
      const pairedDeskId = item.meta?.pairedDeskId;
      const custom = pairedDeskId ? deskCustomizations[pairedDeskId] : undefined;
      const chairColor = custom?.chairColor ?? DEFAULT_CHAIR_COLOR;
      const { seat, back } = getChairSpritePair(atlas, chairColor, chairDir);
      const anchor = getChairSeatAnchor(item, layout);
      const cx = Math.round(anchor.x - 16);
      const cy = Math.round(anchor.y - 16);
      const baseFootY = Math.round(anchor.y + 16);

      entities.push({
        sortY: baseFootY,
        subLayer: 0,
        draw: (c) => c.drawImage(seat as CanvasImageSource, cx, cy),
      });
      entities.push({
        sortY: baseFootY,
        subLayer: chairDir === 'up' ? 3 : 1,
        draw: (c) => c.drawImage(back as CanvasImageSource, cx, cy),
      });
      continue;
    }

    const { dx, dy, sortY } = getFurnitureDrawAnchor(item);
    const sprite = atlas.furniture[item.type];
    if (!sprite) continue;
    const itemDir: Direction = item.dir ?? 'down';

    entities.push({
      sortY,
      subLayer: 2,
      draw: (c) => {
        const rotated = itemDir !== 'down' && item.type !== 'atrium_tree';
        let drawOriginX = dx;
        let drawOriginY = dy;
        if (rotated) {
          const spec = FURNITURE_SPECS[item.type];
          const canonW = spec.w * TILE_SIZE;
          const canonH = spec.h * TILE_SIZE;
          c.save();
          c.translate(
            Math.round((item.x + item.w / 2) * TILE_SIZE),
            Math.round((item.y + item.h / 2) * TILE_SIZE)
          );
          c.rotate(dirToTurnRad(itemDir));
          drawOriginX = Math.round(-canonW / 2);
          drawOriginY = Math.round(-canonH / 2 + getCanonicalTopOffset(item.type));
        }

        c.drawImage(sprite as CanvasImageSource, drawOriginX, drawOriginY);

        if (item.type === 'floor_lamp' && floorLampStates[item.id] === false) {
          c.fillStyle = 'rgba(15, 23, 42, 0.45)';
          c.fillRect(drawOriginX + 8, drawOriginY + 4, 16, 12);
        }

        if (item.type === 'desk_slot') {
          const assignment = assignmentByDesk.get(item.id);
          const custom = deskCustomizations[item.id];
          const isOccupied = Boolean(deskOccupied.get(item.id));
          const monitorStyle = custom?.monitorStyle ?? 'none';
          if (monitorStyle !== 'none') {
            // Desk mat + keyboard + mouse (only when a monitor setup is selected)
            c.fillStyle = '#1e293b';
            c.fillRect(drawOriginX + 18, drawOriginY + 13, 24, 6);
            c.fillStyle = '#94a3b8';
            c.fillRect(drawOriginX + 21, drawOriginY + 14, 14, 3);
            c.fillStyle = '#cbd5e1';
            c.fillRect(drawOriginX + 37, drawOriginY + 14, 3, 3);

            const monitorLit = isOccupied || Boolean(assignment);
            const monSpr = atlas.monitors[`${monitorStyle}_${monitorLit ? 'on' : 'off'}`];
            if (monSpr) c.drawImage(monSpr as CanvasImageSource, drawOriginX + 8, drawOriginY - 12);
          }

          if (custom?.lampStyle && custom.lampStyle !== 'none') {
            const lampSpr = atlas.lamps[custom.lampStyle];
            if (lampSpr) c.drawImage(lampSpr as CanvasImageSource, drawOriginX + 4, drawOriginY + 2);
          }
          if (custom?.plantStyle && custom.plantStyle !== 'none') {
            const plantSpr = atlas.deskPlants[custom.plantStyle];
            if (plantSpr) c.drawImage(plantSpr as CanvasImageSource, drawOriginX + 51, drawOriginY + 3);
          }
          if (custom?.mugStyle && custom.mugStyle !== 'none') {
            const mugSpr = atlas.mugs[custom.mugStyle];
            if (mugSpr) c.drawImage(mugSpr as CanvasImageSource, drawOriginX + 44, drawOriginY + 11);
          }
          if (custom?.plushieStyle && custom.plushieStyle !== 'none') {
            const plushSpr = atlas.plushies[custom.plushieStyle];
            if (plushSpr) c.drawImage(plushSpr as CanvasImageSource, drawOriginX + 5, drawOriginY + 12);
          }
          if (custom?.stickyText) {
            c.fillStyle = custom.stickyColor || '#fef08a';
            c.fillRect(drawOriginX + 50, drawOriginY + 14, 7, 6);
          }
        }

        if (item.type === 'jukebox' && jukeboxPlaying) {
          const phase = Math.floor(now / 180) % 3;
          c.fillStyle = phase === 0 ? '#38bdf8' : phase === 1 ? '#f472b6' : '#facc15';
          c.fillRect(drawOriginX + 10, drawOriginY + 12, 12, 4);
        }

        if (rotated) {
          c.restore();
        }
      },
    });
  }

  for (const p of players) {
    if (p.isDead) continue;
    const spriteSet = getAvatarSpriteSet(p.avatar);
    const pose = resolveAvatarPose(p, now);
    const sprite = spriteSet.frames[`${p.dir}_${pose}`];
    const isSit = Boolean(p.sittingChairId);
    const lunge = now < p.attackAnimUntil ? 5 : 0;
    const lx = lunge ? Math.round(Math.cos(p.attackAngle) * lunge) : 0;
    const ly = lunge ? Math.round(Math.sin(p.attackAngle) * lunge) : 0;
    const drawX = Math.round(p.x - 12 + lx);
    const drawY = Math.round(p.y - (isSit ? 26 : 28) + ly);
    const hitFlash = Boolean(input.showCombat && now < p.hitFlashUntil);
    const spawnProtected = Boolean(input.showCombat && now < p.spawnProtectedUntil);

    let sortY = p.y;
    if (p.sittingChairId) {
      const chair = layout.furniture.find((f) => f.id === p.sittingChairId);
      if (chair) {
        const anchor = getChairSeatAnchor(chair, layout);
        sortY = Math.round(anchor.y + 16);
      }
    }

    entities.push({
      sortY,
      subLayer: 2,
      draw: (c) => {
        if (spawnProtected) {
          c.save();
          c.strokeStyle = `rgba(56, 189, 248, ${0.45 + 0.35 * Math.sin(now * 0.015)})`;
          c.lineWidth = 1.5;
          c.beginPath();
          c.ellipse(Math.round(p.x), Math.round(p.y - 2), 11, 5, 0, 0, Math.PI * 2);
          c.stroke();
          c.restore();
        }
        c.drawImage(sprite as CanvasImageSource, drawX, drawY);
        if (hitFlash) {
          c.save();
          c.globalCompositeOperation = 'lighter';
          c.fillStyle = 'rgba(255, 120, 120, 0.55)';
          c.fillRect(drawX + 4, drawY + 3, 16, 27);
          c.restore();
        }
        if (p.heldItem !== 'none') {
          const heldSpr = atlas.heldItems[p.heldItem];
          if (heldSpr) {
            const hx = p.dir === 'left' ? drawX + 1 : drawX + 18;
            c.drawImage(heldSpr as CanvasImageSource, hx, drawY + 17);
          }
        }
      },
    });
  }

  if (input.companionPets && input.companionPets.length > 0) {
    for (const pet of input.companionPets) {
      const owner = players.find((pl) => pl.userId === pet.userId);
      const sprite = getCompanionPetSpriteSet(pet.species, owner?.avatar.pet?.tint).frames[
        `${pet.dir}_${pet.pose}`
      ];
      entities.push({
        sortY: pet.y,
        subLayer: 2,
        draw: (c) => {
          c.save();
          c.fillStyle = 'rgba(0, 0, 0, 0.28)';
          c.beginPath();
          c.ellipse(Math.round(pet.x), Math.round(pet.y - 1), 7, 3, 0, 0, Math.PI * 2);
          c.fill();
          c.imageSmoothingEnabled = false;
          c.drawImage(sprite as CanvasImageSource, Math.round(pet.x - 10), Math.round(pet.y - 19 + pet.bob), 20, 20);
          c.restore();
        },
      });
    }
  }

  entities.sort((a, b) => a.sortY - b.sortY || a.subLayer - b.subLayer);
  for (let i = 0; i < entities.length; i++) {
    entities[i].draw(ctx);
  }

  if (editorPreview?.active) {
    const selIds = editorPreview.selectedIds?.length
      ? editorPreview.selectedIds
      : editorPreview.selectedId
      ? [editorPreview.selectedId]
      : [];
    if (selIds.length > 0) {
      const selSet = new Set(selIds);
      const selItems = activeFurniture2D.filter((f) => selSet.has(f.id));
      if (selItems.length > 0) {
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        ctx.save();
        for (const sel of selItems) {
          const sx = Math.round(sel.x * TILE_SIZE);
          const sy = Math.round(sel.y * TILE_SIZE);
          const sw = Math.round(sel.w * TILE_SIZE);
          const sh = Math.round(sel.h * TILE_SIZE);
          minX = Math.min(minX, sx);
          minY = Math.min(minY, sy);
          maxX = Math.max(maxX, sx + sw);
          maxY = Math.max(maxY, sy + sh);
          ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
          ctx.fillRect(sx, sy, sw, sh);
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 2;
          ctx.strokeRect(sx + 0.5, sy + 0.5, sw - 1, sh - 1);
          // Corner grab handles
          ctx.fillStyle = '#ffffff';
          const hs = 4;
          ctx.fillRect(sx - 1, sy - 1, hs, hs);
          ctx.fillRect(sx + sw - hs + 1, sy - 1, hs, hs);
          ctx.fillRect(sx - 1, sy + sh - hs + 1, hs, hs);
          ctx.fillRect(sx + sw - hs + 1, sy + sh - hs + 1, hs, hs);
        }
        if (selItems.length > 1) {
          ctx.strokeStyle = '#7dd3fc';
          ctx.lineWidth = 1.5;
          ctx.setLineDash([4, 3]);
          ctx.strokeRect(
            minX - 3 + 0.5,
            minY - 3 + 0.5,
            maxX - minX + 5,
            maxY - minY + 5
          );
          ctx.setLineDash([]);
        }
        ctx.restore();
      }
    }
  }

  if (editorPreview?.active && editorPreview.dangerHoverId) {
    const target = activeFurniture2D.find((f) => f.id === editorPreview.dangerHoverId);
    if (target) {
      const dx = Math.round(target.x * TILE_SIZE);
      const dy = Math.round(target.y * TILE_SIZE);
      const dw = Math.round(target.w * TILE_SIZE);
      const dh = Math.round(target.h * TILE_SIZE);
      ctx.save();
      ctx.fillStyle = 'rgba(239, 68, 68, 0.28)';
      ctx.fillRect(dx, dy, dw, dh);
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2;
      ctx.strokeRect(dx + 0.5, dy + 0.5, dw - 1, dh - 1);
      ctx.strokeStyle = 'rgba(254, 202, 202, 0.75)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(dx + 3, dy + 3);
      ctx.lineTo(dx + dw - 3, dy + dh - 3);
      ctx.moveTo(dx + dw - 3, dy + 3);
      ctx.lineTo(dx + 3, dy + dh - 3);
      ctx.stroke();
      ctx.restore();
    }
  }

  if (editorPreview?.active && editorPreview.marqueeRect) {
    const mr = editorPreview.marqueeRect;
    const mx = Math.min(mr.x0, mr.x1) * TILE_SIZE;
    const my = Math.min(mr.y0, mr.y1) * TILE_SIZE;
    const mw = Math.abs(mr.x1 - mr.x0) * TILE_SIZE;
    const mh = Math.abs(mr.y1 - mr.y0) * TILE_SIZE;
    ctx.save();
    ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
    ctx.fillRect(mx, my, mw, mh);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 3]);
    ctx.strokeRect(mx + 0.5, my + 0.5, Math.max(0, mw - 1), Math.max(0, mh - 1));
    ctx.setLineDash([]);
    ctx.restore();
  }

  for (const pt of particles) {
    const alpha = Math.max(0, pt.life / pt.maxLife);
    ctx.globalAlpha = alpha;
    if ((pt.kind === 'note' || pt.kind === 'heal' || pt.kind === 'spark') && pt.label) {
      ctx.fillStyle = pt.color;
      ctx.font = 'bold 11px ui-sans-serif, system-ui, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(pt.label, Math.round(pt.x), Math.round(pt.y));
    } else {
      ctx.fillStyle = pt.color;
      const sz = pt.kind === 'spark' || pt.kind === 'web' ? 3 : 2;
      ctx.fillRect(Math.round(pt.x), Math.round(pt.y), sz, sz);
    }
    ctx.globalAlpha = 1;
  }

  for (const slash of input.slashes ?? []) {
    if ((slash.floor ?? 1) !== activeFloor2D) continue;
    drawCombatSlashAtScreen(ctx, slash, slash.x, slash.y - 10, 1, now, 0, 1);
  }
  for (const proj of input.projectiles ?? []) {
    if ((proj.floor ?? 1) !== activeFloor2D) continue;
    drawCombatProjectileAtScreen(ctx, proj, proj.x, proj.y - 12, 1, 0);
  }

  if (lighting === 'day') {
    ctx.save();
    ctx.fillStyle = 'rgba(254, 249, 195, 0.08)';
    for (let tx = 0; tx < layout.width; tx++) {
      if (layout.tiles[1]?.[tx] === 'window') {
        const wx = tx * TILE_SIZE;
        const wy = 2 * TILE_SIZE;
        ctx.beginPath();
        ctx.moveTo(wx + 2, wy);
        ctx.lineTo(wx + 30, wy);
        ctx.lineTo(wx + 48, wy + 74);
        ctx.lineTo(wx + 12, wy + 74);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  } else {
    ctx.save();
    ctx.fillStyle =
      lighting === 'evening' ? 'rgba(46, 24, 18, 0.24)' : 'rgba(10, 14, 34, 0.56)';
    ctx.fillRect(camLeft - 32, camTop - 32, width / zoom + 64, height / zoom + 64);

    ctx.globalCompositeOperation = 'lighter';
    const drawGlow = (gx: number, gy: number, r: number, color: string) => {
      const grad = ctx.createRadialGradient(gx, gy, 2, gx, gy, r);
      grad.addColorStop(0, color);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(gx - r, gy - r, r * 2, r * 2);
    };
    const intensity = lighting === 'night' ? 0.34 : 0.16;

    for (const item of activeFurniture2D) {
      if (item.type === 'desk_slot') {
        const custom = deskCustomizations[item.id];
        const isLit = deskOccupied.get(item.id) || assignmentByDesk.has(item.id);
        const monStyle = custom?.monitorStyle ?? 'none';
        if (isLit && monStyle !== 'none') {
          const isBattlestation =
            monStyle === 'triple' ||
            monStyle === 'quad' ||
            monStyle === 'quad_wing' ||
            monStyle === 'hexa';
          drawGlow(
            (item.x + item.w / 2) * TILE_SIZE,
            (item.y + item.h / 2) * TILE_SIZE - 4,
            isBattlestation ? 68 : 48,
            `rgba(56, 189, 248, ${isBattlestation ? intensity * 1.35 : intensity})`
          );
        }
        if (custom?.lampStyle && custom.lampStyle !== 'none') {
          const lc =
            custom.lampStyle === 'green'
              ? `rgba(74, 222, 128, ${intensity * 1.15})`
              : custom.lampStyle === 'neon'
              ? `rgba(244, 114, 182, ${intensity * 1.15})`
              : `rgba(251, 191, 36, ${intensity * 1.25})`;
          drawGlow(item.x * TILE_SIZE + 8, item.y * TILE_SIZE + 4, 44, lc);
        }
      } else if (item.type === 'floor_lamp' && floorLampStates[item.id] !== false) {
        drawGlow(
          item.x * TILE_SIZE + 16,
          item.y * TILE_SIZE + 6,
          64,
          `rgba(251, 191, 36, ${intensity * 1.35})`
        );
      } else if (item.type === 'jukebox') {
        drawGlow(
          item.x * TILE_SIZE + 16,
          item.y * TILE_SIZE + 14,
          jukeboxPlaying ? 56 : 36,
          `rgba(244, 114, 182, ${intensity * 1.1})`
        );
      } else if (item.type === 'vending_machine') {
        drawGlow(item.x * TILE_SIZE + 16, item.y * TILE_SIZE + 14, 44, `rgba(186, 230, 253, ${intensity * 0.9})`);
      } else if (item.type === 'coffee_machine') {
        drawGlow(item.x * TILE_SIZE + 16, item.y * TILE_SIZE + 14, 30, `rgba(251, 191, 36, ${intensity * 0.7})`);
      } else if (item.type === 'atrium_tree') {
        drawGlow(
          (item.x + item.w / 2) * TILE_SIZE,
          (item.y + item.h * 0.25) * TILE_SIZE,
          76,
          `rgba(235, 245, 255, ${intensity * 0.95})`
        );
      } else if (item.type === 'signboard') {
        const sc = normalizeSignboardConfig(item.meta?.signboard);
        if (sc.boardStyle === 'neon' || sc.boardStyle === 'marquee' || sc.glow) {
          drawGlow(
            (item.x + item.w / 2) * TILE_SIZE,
            (item.y + item.h / 2) * TILE_SIZE - sc.standHeight * 0.45 - sc.heightPx * 0.35,
            Math.max(48, sc.widthTiles * 22),
            hexToRgba(sc.borderColor, intensity * 1.15)
          );
        }
      }
    }
    ctx.restore();
  }
}

function renderDiorama25D(
  input: RenderSceneInput & {
    zoom: number;
    assignmentByDesk: Map<string, DeskAssignment>;
    deskOccupied: Map<string, boolean>;
  }
): void {
  const {
    ctx,
    width,
    height,
    dpr,
    now,
    layout,
    camera,
    lighting,
    players,
    deskCustomizations,
    floorLampStates,
    walkMarker,
    hoveredItem,
    jukeboxPlaying,
    particles,
    zoom,
    assignmentByDesk,
    deskOccupied,
  } = input;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;

  const worldW = layout.width * TILE_SIZE;
  const worldH = layout.height * TILE_SIZE;
  const lower = layout.lowerFloor;
  const hasLower = Boolean(lower);
  const elev = lower?.elevationPx ?? 0;
  const upperAlpha = hasLower ? Math.max(0.12, Math.min(1, input.upperFloorAlpha ?? 1)) : 1;

  const drawFloorQuadAtZ = (
    x0: number,
    y0: number,
    w: number,
    h: number,
    wz: number,
    stroke: string,
    fill?: string
  ) => {
    const a = projectWorld(x0, y0, wz, camera, width, height);
    const b = projectWorld(x0 + w, y0, wz, camera, width, height);
    const c = projectWorld(x0 + w, y0 + h, wz, camera, width, height);
    const d = projectWorld(x0, y0 + h, wz, camera, width, height);
    ctx.beginPath();
    ctx.moveTo(a.sx, a.sy);
    ctx.lineTo(b.sx, b.sy);
    ctx.lineTo(c.sx, c.sy);
    ctx.lineTo(d.sx, d.sy);
    ctx.closePath();
    if (fill) {
      ctx.fillStyle = fill;
      ctx.fill();
    }
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 2;
    ctx.stroke();
  };

  interface StackedDrawItem {
    depth: number;
    subLayer: number;
    draw: () => void;
  }

  const cs = Math.cos(camera.yaw);
  const sn = Math.sin(camera.yaw);
  const floorDepth = (wx: number, wy: number) =>
    (wx - camera.x) * sn + (wy - camera.y) * cs;

  const backCutMaxZ = cs < -0.15 ? 16 : undefined;
  const atlas = getOfficeSpriteAtlas();

  const pushLayerFurniture = (
    target: StackedDrawItem[],
    items: FurnitureItem[],
    baseZ: number,
    isUpper: boolean
  ) => {
    for (const item of items) {
      if (item.type === 'rug_lounge' || item.type === 'rug_entry') continue;

      const wx = (item.x + item.w / 2) * TILE_SIZE;
      const wy = (item.y + item.h / 2) * TILE_SIZE;

      if (item.type === 'chair') {
        const dir = item.dir ?? 'up';
        const pairedDeskId = item.meta?.pairedDeskId;
        const custom = pairedDeskId ? deskCustomizations[pairedDeskId] : undefined;
        const chairColor = custom?.chairColor ?? DEFAULT_CHAIR_COLOR;
        const stack = getChairStack(chairColor, dir);
        const anchor = getChairSeatAnchor(item, layout, isUpper ? 1 : 0);
        target.push({
          depth: floorDepth(anchor.x, anchor.y) - 2,
          subLayer: 0,
          draw: () => drawSpriteStack(ctx, stack, anchor.x, anchor.y, baseZ, 0, camera, width, height),
        });
        continue;
      }

      if (item.type === 'desk_slot') {
        const custom = deskCustomizations[item.id];
        const lit = Boolean(deskOccupied.get(item.id) || assignmentByDesk.has(item.id));
        const stack = getDeskStack(custom, lit);
        const turn = dirToTurnRad(item.dir ?? 'down');
        target.push({
          depth: floorDepth(wx, wy),
          subLayer: 2,
          draw: () => drawSpriteStack(ctx, stack, wx, wy, baseZ, turn, camera, width, height),
        });
        continue;
      }

      if (item.type === 'signboard') {
        target.push({
          depth: floorDepth(wx, wy),
          subLayer: 2,
          draw: () =>
            drawSignboard25D(ctx, item, baseZ, now, camera, width, height, zoom),
        });
        continue;
      }

      const lampLit = item.type === 'floor_lamp' ? floorLampStates[item.id] !== false : true;
      const stack = getFurnitureStack(item, { lampLit });
      if (!stack) continue;
      const furnTurn = dirToTurnRad(item.dir ?? 'down');
      target.push({
        depth: floorDepth(wx, wy),
        subLayer: 2,
        draw: () => drawSpriteStack(ctx, stack, wx, wy, baseZ, furnTurn, camera, width, height),
      });
    }
  };

  const pushLayerPlayers = (
    target: StackedDrawItem[],
    layerPlayers: SimPlayer[],
    furnitureList: FurnitureItem[],
    floorNum: 0 | 1
  ) => {
    for (const p of layerPlayers) {
      if (p.isDead) continue;
      const pZ = p.z ?? getFloorElevation(layout, floorNum);
      const spriteSet = getAvatarSpriteSet(p.avatar);
      const pose = resolveAvatarPose(p, now);
      const heldSpr = p.heldItem !== 'none' ? atlas.heldItems[p.heldItem] ?? null : null;
      const hitFlash = Boolean(input.showCombat && now < p.hitFlashUntil);
      const spawnProtected = Boolean(input.showCombat && now < p.spawnProtectedUntil);
      const lunge = now < p.attackAnimUntil ? 5 : 0;
      const lx = lunge ? Math.cos(p.attackAngle) * lunge : 0;
      const ly = lunge ? Math.sin(p.attackAngle) * lunge : 0;

      if (p.sittingChairId) {
        const chair = furnitureList.find((f) => f.id === p.sittingChairId);
        if (chair) {
          const chairDir = chair.dir ?? 'up';
          const anchor = getChairSeatAnchor(chair, layout, floorNum);
          const screenDir = projectDirToScreen(chairDir, camera.yaw);
          const sitPose: 'sit1' | 'sit2' = pose === 'sit2' ? 'sit2' : 'sit1';
          const sprite = spriteSet.frames[`${screenDir}_${sitPose}`];
          target.push({
            depth: floorDepth(anchor.x, anchor.y) + 1,
            subLayer: 2,
            draw: () =>
              drawAvatarBillboard(
                ctx,
                sprite,
                heldSpr,
                screenDir,
                anchor.x + lx,
                anchor.y + ly,
                pZ + 5,
                true,
                hitFlash,
                spawnProtected,
                now,
                camera,
                width,
                height
              ),
          });
          continue;
        }
      }
      const screenDir = projectDirToScreen(p.dir, camera.yaw);
      const sprite = spriteSet.frames[`${screenDir}_${pose}`];
      target.push({
        depth: floorDepth(p.x, p.y) + 1,
        subLayer: 3,
        draw: () =>
          drawAvatarBillboard(
            ctx,
            sprite,
            heldSpr,
            screenDir,
            p.x + lx,
            p.y + ly,
            pZ,
            false,
            hitFlash,
            spawnProtected,
            now,
            camera,
            width,
            height
          ),
      });
    }
  };

  // ========================================================================
  // PASS 1: 1ST FLOOR GROUND LEVEL (wz = 0) — Visible beneath the 2F atrium!
  // ========================================================================
  for (const s of [12, 7, 3]) {
    const p = projectWorld(worldW / 2, worldH / 2, -s, camera, width, height);
    ctx.save();
    ctx.translate(Math.round(p.sx), Math.round(p.sy));
    ctx.scale(zoom, zoom * camera.squash);
    ctx.rotate(camera.yaw);
    const slabSurface = getCachedSlabSurface(layout, s > 6 ? '#1b2130' : '#2b3448');
    ctx.drawImage(slabSurface as CanvasImageSource, -worldW / 2, -worldH / 2);
    ctx.restore();
  }

  if (hasLower && lower) {
    const lowerFloorSurface = getCachedLowerFloorSurface(layout);
    if (lowerFloorSurface) {
      const f0Center = projectWorld(worldW / 2, worldH / 2, 0, camera, width, height);
      ctx.save();
      ctx.translate(Math.round(f0Center.sx), Math.round(f0Center.sy));
      ctx.scale(zoom, zoom * camera.squash);
      ctx.rotate(camera.yaw);
      ctx.drawImage(lowerFloorSurface as CanvasImageSource, -worldW / 2, -worldH / 2);
      ctx.restore();
    }

    const visMask = upperAlpha >= 0.99 ? getLowerVisibilityMask(layout) : null;
    const lowerItems: StackedDrawItem[] = [];
    for (let ty = 0; ty < layout.height; ty++) {
      const row = lower.tiles[ty];
      if (!row) continue;
      for (let tx = 0; tx < layout.width; tx++) {
        if (visMask && visMask[ty * layout.width + tx] === 0) continue;
        const tile = row[tx];
        if (tile === 'empty' || tile === 'void') continue;
        const st = getTileStack(tile);
        if (!st) continue;
        const wx = tx * TILE_SIZE + TILE_SIZE / 2;
        const wy =
          tile === 'wall_front' || tile === 'window'
            ? ty * TILE_SIZE + 12
            : ty * TILE_SIZE + TILE_SIZE / 2;
        const isBackWall = ty <= 1 && (tile === 'wall_top' || tile === 'wall_front' || tile === 'window');
        lowerItems.push({
          depth: floorDepth(wx, wy),
          subLayer: 1,
          draw: () =>
            drawSpriteStack(ctx, st, wx, wy, 0, 0, camera, width, height, {
              maxZ: isBackWall ? backCutMaxZ : undefined,
              shadow: tile !== 'wall_top',
            }),
        });
      }
    }

    const visibleLowerFurniture = visMask
      ? lower.furniture.filter((f) => {
          const x0 = Math.max(0, Math.floor(f.x));
          const x1 = Math.min(layout.width - 1, Math.ceil(f.x + f.w) - 1);
          const y0 = Math.max(0, Math.floor(f.y));
          const y1 = Math.min(layout.height - 1, Math.ceil(f.y + f.h) - 1);
          for (let y = y0; y <= y1; y++) {
            const base = y * layout.width;
            for (let x = x0; x <= x1; x++) {
              if (visMask[base + x] === 1) return true;
            }
          }
          return false;
        })
      : lower.furniture;

    pushLayerFurniture(lowerItems, visibleLowerFurniture, 0, false);
    const f0Players = players.filter((p) => (p.z ?? getFloorElevation(layout, p.floor ?? 1)) < elev * 0.5);
    pushLayerPlayers(lowerItems, f0Players, lower.furniture, 0);

    lowerItems.sort((a, b) => a.depth - b.depth || a.subLayer - b.subLayer);
    for (let i = 0; i < lowerItems.length; i++) lowerItems[i].draw();

    // Draw walk marker on 1F if local player is targeting downstairs
    const localPlayer = players.find((p) => p.userId === input.localUserId);
    if (walkMarker && now < walkMarker.until && localPlayer?.floor === 0) {
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.015);
      drawFloorQuadAtZ(
        walkMarker.x * TILE_SIZE + 4,
        walkMarker.y * TILE_SIZE + 4,
        TILE_SIZE - 8,
        TILE_SIZE - 8,
        0,
        `rgba(56, 189, 248, ${0.5 + pulse * 0.45})`
      );
    }

    // ========================================================================
    // PASS 2: GRAND 3D STEPPED STAIRCASE (wz = 0 → elev)
    // ========================================================================
    const stepCount = 8;
    for (const stair of lower.stairs) {
      const sx0 = stair.x * TILE_SIZE;
      const sy0 = stair.y * TILE_SIZE;
      const sw = stair.w * TILE_SIZE;
      const sh = stair.h * TILE_SIZE;

      for (let i = 0; i < stepCount; i++) {
        const t0 = i / stepCount;
        const t1 = (i + 1) / stepCount;
        const stepZ = ((i + 1) / stepCount) * elev;
        let rx = sx0;
        let ry = sy0;
        let rw = sw;
        let rh = sh;
        if (stair.downDir === 'up') {
          ry = sy0 + t0 * sh;
          rh = (t1 - t0) * sh;
        } else if (stair.downDir === 'down') {
          ry = sy0 + (1 - t1) * sh;
          rh = (t1 - t0) * sh;
        } else if (stair.downDir === 'left') {
          rx = sx0 + t0 * sw;
          rw = (t1 - t0) * sw;
        } else {
          rx = sx0 + (1 - t1) * sw;
          rw = (t1 - t0) * sw;
        }
        drawFloorQuadAtZ(rx, ry, rw, rh, stepZ, 'rgba(30,20,12,0.5)', i % 2 === 0 ? '#a9815a' : '#8f6b47');
        // Vertical riser lip underneath each step
        const rA = projectWorld(rx, ry + rh, stepZ, camera, width, height);
        const rB = projectWorld(rx + rw, ry + rh, stepZ, camera, width, height);
        const rC = projectWorld(rx + rw, ry + rh, Math.max(0, stepZ - elev / stepCount), camera, width, height);
        const rD = projectWorld(rx, ry + rh, Math.max(0, stepZ - elev / stepCount), camera, width, height);
        ctx.beginPath();
        ctx.moveTo(rA.sx, rA.sy);
        ctx.lineTo(rB.sx, rB.sy);
        ctx.lineTo(rC.sx, rC.sy);
        ctx.lineTo(rD.sx, rD.sy);
        ctx.closePath();
        ctx.fillStyle = '#5a4028';
        ctx.fill();
      }
      // Subtle amber-gold top rail line along staircase sides
      const railL0 = projectWorld(sx0, sy0, 8, camera, width, height);
      const railL1 = projectWorld(sx0, sy0 + sh, elev + 12, camera, width, height);
      const railR0 = projectWorld(sx0 + sw, sy0, 8, camera, width, height);
      const railR1 = projectWorld(sx0 + sw, sy0 + sh, elev + 12, camera, width, height);
      ctx.save();
      ctx.strokeStyle = 'rgba(245, 200, 76, 0.8)';
      ctx.lineWidth = Math.max(1.5, 2 * zoom);
      ctx.beginPath();
      ctx.moveTo(railL0.sx, railL0.sy);
      ctx.lineTo(railL1.sx, railL1.sy);
      ctx.moveTo(railR0.sx, railR0.sy);
      ctx.lineTo(railR1.sx, railR1.sy);
      ctx.stroke();
      ctx.restore();
    }
  }

  // ========================================================================
  // PASS 3: 2ND FLOOR MEZZANINE (wz = elev) WITH OPEN ATRIUM 'void' CUTOUT
  // ========================================================================
  ctx.save();
  if (hasLower) ctx.globalAlpha = upperAlpha;

  const upperFloorSurface = getCachedFloorSurface(layout, deskCustomizations);

  // Extruded 2F slab rim around the open atrium cutout so the mezzanine reads with real thickness!
  if (hasLower) {
    const rimSurface = getCachedUpperRimSurface(layout);
    for (const offsetZ of [-6, -2]) {
      const rp = projectWorld(worldW / 2, worldH / 2, elev + offsetZ, camera, width, height);
      ctx.save();
      ctx.translate(Math.round(rp.sx), Math.round(rp.sy));
      ctx.scale(zoom, zoom * camera.squash);
      ctx.rotate(camera.yaw);
      ctx.drawImage(rimSurface as CanvasImageSource, -worldW / 2, -worldH / 2);
      ctx.restore();
    }
  }

  const floorCenter = projectWorld(worldW / 2, worldH / 2, elev, camera, width, height);
  ctx.save();
  ctx.translate(Math.round(floorCenter.sx), Math.round(floorCenter.sy));
  ctx.scale(zoom, zoom * camera.squash);
  ctx.rotate(camera.yaw);
  ctx.drawImage(upperFloorSurface as CanvasImageSource, -worldW / 2, -worldH / 2);
  ctx.restore();

  // Auto-drawn Glass & Wood Balcony Railings around every 2F edge bordering 'void'
  if (hasLower) {
    const drawRailing = (x0: number, y0: number, x1: number, y1: number) => {
      const b0 = projectWorld(x0, y0, elev, camera, width, height);
      const b1 = projectWorld(x1, y1, elev, camera, width, height);
      const t0 = projectWorld(x0, y0, elev + 13, camera, width, height);
      const t1 = projectWorld(x1, y1, elev + 13, camera, width, height);
      ctx.beginPath();
      ctx.moveTo(b0.sx, b0.sy);
      ctx.lineTo(b1.sx, b1.sy);
      ctx.lineTo(t1.sx, t1.sy);
      ctx.lineTo(t0.sx, t0.sy);
      ctx.closePath();
      ctx.fillStyle = 'rgba(125, 211, 252, 0.24)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.5)';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(t0.sx, t0.sy);
      ctx.lineTo(t1.sx, t1.sy);
      ctx.strokeStyle = '#c8a276';
      ctx.lineWidth = Math.max(1.5, 2.1 * zoom);
      ctx.stroke();
    };

    const isSolidUpper = (t?: OfficeLayout['tiles'][number][number]): boolean =>
      Boolean(t && t !== 'void' && t !== 'empty');

    for (let ty = 1; ty < layout.height - 1; ty++) {
      for (let tx = 1; tx < layout.width - 1; tx++) {
        if (layout.tiles[ty]?.[tx] !== 'void') continue;
        if (findStairAtTile(layout, tx, ty)) continue;
        // Draw railing along each solid neighbor edge bordering this 'void' tile
        if (isSolidUpper(layout.tiles[ty - 1]?.[tx]) && !findStairAtTile(layout, tx, ty - 1)) {
          drawRailing(tx * TILE_SIZE, ty * TILE_SIZE, (tx + 1) * TILE_SIZE, ty * TILE_SIZE);
        }
        if (isSolidUpper(layout.tiles[ty + 1]?.[tx]) && !findStairAtTile(layout, tx, ty + 1)) {
          drawRailing(tx * TILE_SIZE, (ty + 1) * TILE_SIZE, (tx + 1) * TILE_SIZE, (ty + 1) * TILE_SIZE);
        }
        if (isSolidUpper(layout.tiles[ty]?.[tx - 1]) && !findStairAtTile(layout, tx - 1, ty)) {
          drawRailing(tx * TILE_SIZE, ty * TILE_SIZE, tx * TILE_SIZE, (ty + 1) * TILE_SIZE);
        }
        if (isSolidUpper(layout.tiles[ty]?.[tx + 1]) && !findStairAtTile(layout, tx + 1, ty)) {
          drawRailing((tx + 1) * TILE_SIZE, ty * TILE_SIZE, (tx + 1) * TILE_SIZE, (ty + 1) * TILE_SIZE);
        }
      }
    }
  }

  const localP = players.find((p) => p.userId === input.localUserId);
  if (walkMarker && now < walkMarker.until && (!hasLower || (localP?.floor ?? 1) === 1)) {
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.015);
    drawFloorQuadAtZ(
      walkMarker.x * TILE_SIZE + 4,
      walkMarker.y * TILE_SIZE + 4,
      TILE_SIZE - 8,
      TILE_SIZE - 8,
      elev,
      `rgba(96, 165, 250, ${0.5 + pulse * 0.45})`
    );
  }

  if (hoveredItem) {
    drawFloorQuadAtZ(
      hoveredItem.x * TILE_SIZE,
      hoveredItem.y * TILE_SIZE,
      hoveredItem.w * TILE_SIZE,
      hoveredItem.h * TILE_SIZE,
      elev,
      'rgba(245, 200, 76, 0.85)',
      'rgba(245, 200, 76, 0.14)'
    );
  }

  const stackItems: StackedDrawItem[] = [];

  for (let ty = 0; ty < layout.height; ty++) {
    const row = layout.tiles[ty];
    if (!row) continue;
    for (let tx = 0; tx < layout.width; tx++) {
      const tile = row[tx];
      if (tile === 'void' || tile === 'empty') continue;
      const autoFam = getAutoWallFamily(tile);
      const st = autoFam
        ? getAutoWallStack(autoFam, getAutoWallMask(layout, tx, ty, tile))
        : getTileStack(tile);
      if (!st) continue;
      const wx = tx * TILE_SIZE + TILE_SIZE / 2;
      const wy =
        tile === 'wall_front' || tile === 'window'
          ? ty * TILE_SIZE + 12
          : ty * TILE_SIZE + TILE_SIZE / 2;
      const isBackWall = ty <= 1 && (tile === 'wall_top' || tile === 'wall_front' || tile === 'window');
      stackItems.push({
        depth: floorDepth(wx, wy),
        subLayer: 1,
        draw: () =>
          drawSpriteStack(ctx, st, wx, wy, elev, 0, camera, width, height, {
            maxZ: isBackWall ? backCutMaxZ : undefined,
            shadow: tile !== 'wall_top',
          }),
      });

      if (autoFam === 'glass' || autoFam === 'divider_blue' || autoFam === 'divider_amber') {
        const bMask = getWallFaceBridgeMask(layout, tx, ty, tile);
        if (bMask !== 0) {
          const bridgeDirs: Array<{ bit: number; dir: 'n' | 'e' | 's' | 'w'; bx: number; by: number }> = [
            { bit: 1, dir: 'n', bx: wx, by: ty * TILE_SIZE - 6 },
            { bit: 2, dir: 'e', bx: (tx + 1) * TILE_SIZE + 6, by: wy },
            { bit: 4, dir: 's', bx: wx, by: (ty + 1) * TILE_SIZE + 6 },
            { bit: 8, dir: 'w', bx: tx * TILE_SIZE - 6, by: wy },
          ];
          for (const br of bridgeDirs) {
            if ((bMask & br.bit) === 0) continue;
            const bridgeStack = getWallBridgeStack(autoFam, br.dir);
            stackItems.push({
              depth: floorDepth(br.bx, br.by),
              subLayer: 1,
              draw: () =>
                drawSpriteStack(ctx, bridgeStack, br.bx, br.by, elev, 0, camera, width, height, {
                  shadow: false,
                }),
            });
          }
        }
      }
    }
  }

  pushLayerFurniture(stackItems, layout.furniture, elev, true);
  const f1Players = hasLower
    ? players.filter((p) => (p.z ?? getFloorElevation(layout, p.floor ?? 1)) >= elev * 0.5)
    : players;
  pushLayerPlayers(stackItems, f1Players, layout.furniture, 1);

  if (input.companionPets && input.companionPets.length > 0) {
    for (const pet of input.companionPets) {
      const owner = players.find((pl) => pl.userId === pet.userId);
      const screenDir = projectDirToScreen(pet.dir, camera.yaw);
      const sprite = getCompanionPetSpriteSet(pet.species, owner?.avatar.pet?.tint).frames[
        `${screenDir}_${pet.pose}`
      ];
      stackItems.push({
        depth: floorDepth(pet.x, pet.y) + 0.5,
        subLayer: 3,
        draw: () => {
          const pos = projectWorld(pet.x, pet.y, Math.max(0, -pet.bob), camera, width, height);
          const sc = getZoomScale(camera) * 1.05;
          const dw = Math.round(20 * sc);
          const dh = Math.round(20 * sc);
          ctx.save();
          const gpos = projectWorld(pet.x, pet.y, 0, camera, width, height);
          ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
          ctx.beginPath();
          ctx.ellipse(gpos.sx, gpos.sy, 7 * sc, 3.2 * sc, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(sprite as CanvasImageSource, Math.round(pos.sx - dw / 2), Math.round(pos.sy - dh + 2 * sc), dw, dh);
          ctx.restore();
        },
      });
    }
  }

  stackItems.sort((a, b) => a.depth - b.depth || a.subLayer - b.subLayer);
  for (let i = 0; i < stackItems.length; i++) {
    stackItems[i].draw();
  }

  ctx.restore();

  for (const slash of input.slashes ?? []) {
    const pos = projectWorld(
      slash.x,
      slash.y,
      (slash.z ?? 0) + (slash.kind === 'shockwave' ? 2 : 14),
      camera,
      width,
      height
    );
    drawCombatSlashAtScreen(ctx, slash, pos.sx, pos.sy, zoom, now, camera.yaw, camera.squash);
  }
  for (const proj of input.projectiles ?? []) {
    const pos = projectWorld(proj.x, proj.y, (proj.z ?? 0) + 16, camera, width, height);
    drawCombatProjectileAtScreen(ctx, proj, pos.sx, pos.sy, zoom, camera.yaw);
  }

  for (const pt of particles) {
    const alpha = Math.max(0, pt.life / pt.maxLife);
    const pos = projectWorld(pt.x, pt.y, (pt.z ?? elev) + 26, camera, width, height);
    ctx.globalAlpha = alpha;
    if ((pt.kind === 'note' || pt.kind === 'heal' || pt.kind === 'spark') && pt.label) {
      ctx.fillStyle = pt.color;
      ctx.font = `bold ${Math.round(11 * Math.max(0.9, zoom))}px ui-sans-serif, system-ui, monospace`;
      ctx.textAlign = 'center';
      ctx.fillText(pt.label, Math.round(pos.sx), Math.round(pos.sy));
    } else {
      ctx.fillStyle = pt.color;
      const baseSz = pt.kind === 'spark' || pt.kind === 'web' ? 3 : 2;
      const sz = Math.max(2, Math.round(baseSz * zoom));
      ctx.fillRect(Math.round(pos.sx), Math.round(pos.sy), sz, sz);
    }
    ctx.globalAlpha = 1;
  }

  if (lighting === 'evening' || lighting === 'night') {
    ctx.save();
    ctx.fillStyle =
      lighting === 'evening' ? 'rgba(46, 24, 18, 0.22)' : 'rgba(10, 14, 34, 0.52)';
    ctx.fillRect(0, 0, width, height);

    ctx.globalCompositeOperation = 'lighter';
    const intensity = lighting === 'night' ? 0.36 : 0.18;
    const drawGlow3D = (wx: number, wy: number, wz: number, radius: number, color: string) => {
      const pos = projectWorld(wx, wy, wz, camera, width, height);
      const r = radius * zoom;
      const grad = ctx.createRadialGradient(pos.sx, pos.sy, 2, pos.sx, pos.sy, r);
      grad.addColorStop(0, color);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(pos.sx - r, pos.sy - r, r * 2, r * 2);
    };

    for (const item of layout.furniture) {
      if (item.type === 'desk_slot') {
        const custom = deskCustomizations[item.id];
        const isLit = deskOccupied.get(item.id) || assignmentByDesk.has(item.id);
        const monStyle = custom?.monitorStyle ?? 'none';
        if (isLit && monStyle !== 'none') {
          const isBattlestation =
            monStyle === 'triple' ||
            monStyle === 'quad' ||
            monStyle === 'quad_wing' ||
            monStyle === 'hexa';
          drawGlow3D(
            (item.x + item.w / 2) * TILE_SIZE,
            (item.y + item.h / 2) * TILE_SIZE - 4,
            elev + 24,
            isBattlestation ? 66 : 46,
            `rgba(56, 189, 248, ${isBattlestation ? intensity * 1.35 : intensity})`
          );
        }
        if (custom?.lampStyle && custom.lampStyle !== 'none') {
          const lc =
            custom.lampStyle === 'green'
              ? `rgba(74, 222, 128, ${intensity * 1.15})`
              : custom.lampStyle === 'neon'
              ? `rgba(244, 114, 182, ${intensity * 1.15})`
              : `rgba(251, 191, 36, ${intensity * 1.25})`;
          drawGlow3D(item.x * TILE_SIZE + 8, item.y * TILE_SIZE + 8, elev + 26, 40, lc);
        }
      } else if (item.type === 'floor_lamp' && floorLampStates[item.id] !== false) {
        drawGlow3D(
          item.x * TILE_SIZE + 16,
          item.y * TILE_SIZE + 16,
          elev + 32,
          68,
          `rgba(251, 191, 36, ${intensity * 1.35})`
        );
      } else if (item.type === 'jukebox') {
        drawGlow3D(
          item.x * TILE_SIZE + 16,
          item.y * TILE_SIZE + 16,
          elev + 24,
          jukeboxPlaying ? 56 : 36,
          `rgba(244, 114, 182, ${intensity * 1.1})`
        );
      } else if (item.type === 'vending_machine') {
        drawGlow3D(
          item.x * TILE_SIZE + 16,
          item.y * TILE_SIZE + 16,
          elev + 24,
          44,
          `rgba(186, 230, 253, ${intensity * 0.9})`
        );
      } else if (item.type === 'atrium_tree') {
        drawGlow3D(
          (item.x + item.w / 2) * TILE_SIZE,
          (item.y + item.h / 2) * TILE_SIZE,
          elev + 48,
          76,
          `rgba(235, 245, 255, ${intensity * 0.95})`
        );
      } else if (item.type === 'signboard') {
        const sc = normalizeSignboardConfig(item.meta?.signboard);
        if (sc.boardStyle === 'neon' || sc.boardStyle === 'marquee' || sc.glow) {
          drawGlow3D(
            (item.x + item.w / 2) * TILE_SIZE,
            (item.y + item.h / 2) * TILE_SIZE,
            elev + sc.standHeight + sc.heightPx * 0.45,
            Math.max(54, sc.widthTiles * 24),
            hexToRgba(sc.borderColor, intensity * 1.2)
          );
        }
      }
    }

    // Also cast warm evening/night glows from 1st-floor lamps, jukebox & sunlit atrium tree!
    if (lower) {
      for (const item of lower.furniture) {
        if (item.type === 'floor_lamp' && floorLampStates[item.id] !== false) {
          drawGlow3D(
            item.x * TILE_SIZE + 16,
            item.y * TILE_SIZE + 16,
            32,
            78,
            `rgba(251, 191, 36, ${intensity * 1.45})`
          );
        } else if (item.type === 'jukebox') {
          drawGlow3D(
            item.x * TILE_SIZE + 16,
            item.y * TILE_SIZE + 16,
            24,
            52,
            `rgba(244, 114, 182, ${intensity * 1.1})`
          );
        } else if (item.type === 'atrium_tree') {
          drawGlow3D(
            (item.x + item.w / 2) * TILE_SIZE,
            (item.y + item.h / 2) * TILE_SIZE,
            48,
            92,
            `rgba(254, 243, 199, ${intensity * 1.25})`
          );
        } else if (item.type === 'signboard') {
          const sc = normalizeSignboardConfig(item.meta?.signboard);
          if (sc.boardStyle === 'neon' || sc.boardStyle === 'marquee' || sc.glow) {
            drawGlow3D(
              (item.x + item.w / 2) * TILE_SIZE,
              (item.y + item.h / 2) * TILE_SIZE,
              sc.standHeight + sc.heightPx * 0.45,
              Math.max(54, sc.widthTiles * 24),
              hexToRgba(sc.borderColor, intensity * 1.2)
            );
          }
        }
      }
    }
    ctx.restore();
  }
}
