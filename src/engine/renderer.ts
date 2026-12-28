import { FURNITURE_SPECS } from '../data/defaultOffice';
import {
  COMPANION_PET_META,
  EMOTE_META,
  STATUS_META,
  type Direction,
  type HeldItem,
} from '../types/avatar';
import {
  DEFAULT_CHAIR_COLOR,
  TILE_SIZE,
  type DeskAssignment,
  type DeskCustomization,
  type FurnitureItem,
  type LightingMode,
  type OfficeLayout,
} from '../types/office';
import type {
  ActiveProjectile,
  ActiveSlashEffect,
  FloatingCombatText,
} from './combat';
import { getAvatarSpriteSet, type AvatarPose } from './avatarSprites';
import {
  getZoomScale,
  isCameraFlat,
  projectWorld,
  ZOOM_STEPS,
  type CameraState,
  type ViewMode,
} from './camera';
import type { CompanionPetRenderItem } from './companionPet';
import { getCompanionPetSpriteSet } from './companionPetSprites';
import {
  getAutoWallFamily,
  getAutoWallMask,
  getWallFaceBridgeMask,
  type EditorLayerVisibility,
} from './mapEditorUtils';
import { getAutoWallSprite, getChairSpritePair, getOfficeSpriteAtlas } from './officeSprites';
import { getOfficePetSpriteSet } from './officePetSprite';
import { isBaseTileBlocking } from './pathfinding';
import { getRoamingPetPose } from './roamingPet';
import {
  getChairSeatAnchor,
  getFurnitureByIdMap,
  type Particle,
  type SimPlayer,
} from './simulation';
import { createSurface, get2DContext, type SpriteSurface } from './spriteCompiler';
import {
  drawSpriteStack,
  getAutoWallStack,
  getChairStack,
  getDeskStack,
  getFurnitureStack,
  getTileStack,
  getWallBridgeStack,
  type SpriteStack,
} from './voxelStacks';

export { getZoomScale, ZOOM_STEPS, type CameraState, type ViewMode };

export interface EditorPreview {
  active: boolean;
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
  stampLabel?: string;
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
  showCombat?: boolean;
  slashes?: ActiveSlashEffect[];
  projectiles?: ActiveProjectile[];
  floatingTexts?: FloatingCombatText[];
  shakeOffset?: { x: number; y: number };
  editorPreview?: EditorPreview;
  editorLayers?: EditorLayerVisibility;
  companionPets?: CompanionPetRenderItem[];
  hoveredPetUserId?: string | null;
  rainIntensity?: number;
  propImpulses?: Record<string, { startedAt: number; power: number }>;
}

interface RenderableEntity {
  sortY: number;
  subLayer: number;
  draw: (ctx: CanvasRenderingContext2D) => void;
}

function resolveLayerFlags(editorLayers?: EditorLayerVisibility): EditorLayerVisibility {
  if (!editorLayers) {
    return {
      floor: true,
      walls: true,
      rugs: true,
      furniture: true,
      zones: true,
      collision: false,
      chairLinks: false,
    };
  }
  return editorLayers;
}

function isWallLayerTile(tile: OfficeLayout['tiles'][number][number]): boolean {
  return (
    tile === 'wall_top' ||
    tile === 'wall_front' ||
    tile === 'wall_side' ||
    tile === 'wall_arcade' ||
    tile === 'window' ||
    tile === 'window_side' ||
    tile === 'divider_blue' ||
    tile === 'divider_blue_v' ||
    tile === 'divider_amber' ||
    tile === 'divider_amber_v' ||
    tile === 'glass_wall' ||
    tile === 'glass_wall_v' ||
    tile === 'railing' ||
    tile === 'railing_v'
  );
}

const autoRailingSprite2DCache = new Map<number, SpriteSurface>();

function getAutoRailingSprite2D(mask: number): SpriteSurface {
  const hit = autoRailingSprite2DCache.get(mask);
  if (hit) return hit;

  const s = createSurface(TILE_SIZE, TILE_SIZE);
  const c = get2DContext(s);
  const N = (mask & 1) !== 0;
  const E = (mask & 2) !== 0;
  const S = (mask & 4) !== 0;
  const W = (mask & 8) !== 0;

  // Soft floor shadow
  c.fillStyle = 'rgba(15, 23, 42, 0.2)';
  c.fillRect(12, 19, 10, 8);
  if (W) c.fillRect(0, 21, 16, 4);
  if (E) c.fillRect(16, 21, 16, 4);
  if (N) c.fillRect(21, 0, 4, 16);
  if (S) c.fillRect(21, 16, 4, 16);

  const drawHGlass = (x0: number, w: number) => {
    c.fillStyle = '#334155';
    c.fillRect(x0, 20, w, 3);
    c.fillStyle = 'rgba(125, 211, 252, 0.45)';
    c.fillRect(x0, 10, w, 10);
    c.fillStyle = 'rgba(240, 249, 255, 0.65)';
    if (w >= 8) c.fillRect(x0 + 3, 12, 3, 2);
    c.fillStyle = '#64748b';
    c.fillRect(x0, 8, w, 3);
    c.fillStyle = '#e2e8f0';
    c.fillRect(x0, 8, w, 1);
  };

  const drawVGlass = (y0: number, h: number) => {
    c.fillStyle = '#334155';
    c.fillRect(12, y0, 8, h);
    c.clearRect(13, y0, 6, h);
    c.fillStyle = 'rgba(125, 211, 252, 0.45)';
    c.fillRect(13, y0, 6, h);
    c.fillStyle = 'rgba(240, 249, 255, 0.62)';
    if (h >= 8) c.fillRect(14, y0 + 3, 2, 3);
    c.fillStyle = '#64748b';
    c.fillRect(12, y0, 3, h);
    c.fillStyle = '#e2e8f0';
    c.fillRect(12, y0, 1, h);
  };

  if (W) drawHGlass(0, 16);
  if (E) drawHGlass(16, 16);
  if (N) drawVGlass(0, 16);
  if (S) drawVGlass(16, 16);

  // Center brushed aluminum post on junctions, ends, and mid-span
  const isStraightH = !N && !S && E && W;
  const isStraightV = N && S && !E && !W;
  c.fillStyle = '#475569';
  if (isStraightH) {
    c.fillRect(15, 8, 2, 15);
    c.fillStyle = '#94a3b8';
    c.fillRect(15, 8, 1, 14);
  } else if (isStraightV) {
    c.fillRect(12, 15, 8, 2);
    c.fillStyle = '#e2e8f0';
    c.fillRect(12, 15, 8, 1);
  } else {
    c.fillRect(12, 8, 8, 15);
    c.fillStyle = '#94a3b8';
    c.fillRect(13, 9, 6, 13);
    c.fillStyle = '#e2e8f0';
    c.fillRect(12, 8, 8, 2);
  }

  autoRailingSprite2DCache.set(mask, s);
  return s;
}

const autoRailingStack25DCache = new Map<number, SpriteStack>();

function getAutoRailingStack25D(mask: number): SpriteStack {
  const hit = autoRailingStack25DCache.get(mask);
  if (hit) return hit;

  const N = (mask & 1) !== 0;
  const E = (mask & 2) !== 0;
  const S = (mask & 4) !== 0;
  const W = (mask & 8) !== 0;
  const isStraightH = !N && !S && E && W;
  const isStraightV = N && S && !E && !W;
  const height = 22;
  const slices: SpriteSurface[] = [];

  for (let z = 0; z < height; z++) {
    const s = createSurface(TILE_SIZE, TILE_SIZE);
    const c = get2DContext(s);
    const curb = z < 3;
    const handrail = z >= 19;
    const col = z === 21 ? '#e2e8f0' : handrail ? '#64748b' : curb ? '#334155' : z >= 11 ? '#bae6fd' : '#7dd3fc';
    const postCol = z === 21 ? '#e2e8f0' : handrail ? '#64748b' : curb ? '#334155' : '#475569';

    // Arms
    c.fillStyle = col;
    if (W) c.fillRect(0, curb || handrail ? 13 : 14, 16, curb || handrail ? 6 : 4);
    if (E) c.fillRect(16, curb || handrail ? 13 : 14, 16, curb || handrail ? 6 : 4);
    if (N) c.fillRect(curb || handrail ? 13 : 14, 0, curb || handrail ? 6 : 4, 16);
    if (S) c.fillRect(curb || handrail ? 13 : 14, 16, curb || handrail ? 6 : 4, 16);

    // Center post
    c.fillStyle = postCol;
    if (isStraightH) {
      c.fillRect(15, 13, 2, 6);
    } else if (isStraightV) {
      c.fillRect(13, 15, 6, 2);
    } else {
      c.fillRect(13, 13, 6, 6);
    }

    slices.push(s);
  }

  const stack: SpriteStack = { w: TILE_SIZE, d: TILE_SIZE, height, slices };
  autoRailingStack25DCache.set(mask, stack);
  return stack;
}

const autoRailingBridgeStackCache = new Map<string, SpriteStack>();

function getAutoRailingBridgeStack25D(dir: 'n' | 'e' | 's' | 'w'): SpriteStack {
  const hit = autoRailingBridgeStackCache.get(dir);
  if (hit) return hit;

  const isNS = dir === 'n' || dir === 's';
  const w = isNS ? 6 : 12;
  const d = isNS ? 12 : 6;
  const height = 22;
  const slices: SpriteSurface[] = [];
  for (let z = 0; z < height; z++) {
    const s = createSurface(w, d);
    const c = get2DContext(s);
    c.fillStyle =
      z === 21 ? '#e2e8f0' : z >= 19 ? '#64748b' : z < 3 ? '#334155' : z >= 11 ? '#bae6fd' : '#7dd3fc';
    c.fillRect(0, 0, w, d);
    slices.push(s);
  }
  const stack: SpriteStack = { w, d, height, slices };
  autoRailingBridgeStackCache.set(dir, stack);
  return stack;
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

function drawHeldDrinkFx(
  ctx: CanvasRenderingContext2D,
  heldItem: HeldItem,
  hx: number,
  hy: number,
  scale: number,
  seed: number,
  now: number
): void {
  if (heldItem === 'none') return;
  const cx = hx + 4 * scale;
  const topY = hy + 1 * scale;
  if (heldItem === 'coffee') {
    for (let i = 0; i < 2; i++) {
      const rawPhase = (now * 0.0007 + seed * 0.001 + i * 0.5) % 1;
      const phase = rawPhase < 0 ? rawPhase + 1 : rawPhase;
      const rise = phase * 9 * scale;
      const sway = Math.sin(now * 0.004 + seed + i * 2.4) * (1.2 + phase * 1.4) * scale;
      const alpha = Math.sin(phase * Math.PI) * 0.52;
      if (alpha <= 0.06) continue;
      const sz = Math.max(1, Math.round((phase < 0.5 ? 1.5 : 2) * scale));
      ctx.fillStyle = `rgba(248, 250, 252, ${alpha})`;
      ctx.fillRect(Math.round(cx + sway - sz * 0.5), Math.round(topY - rise), sz, sz);
    }
  } else if (heldItem === 'soda') {
    for (let i = 0; i < 3; i++) {
      const rawPhase = (now * 0.0013 + seed * 0.001 + i * 0.33) % 1;
      const phase = rawPhase < 0 ? rawPhase + 1 : rawPhase;
      const rise = phase * 8 * scale;
      const spread = (i - 1) * 2 * scale + Math.sin(now * 0.006 + seed + i * 1.9) * 0.8 * scale;
      const alpha = Math.sin(phase * Math.PI) * 0.78;
      if (alpha <= 0.08) continue;
      const sz = Math.max(1, Math.round((i === 1 ? 1.5 : 1) * scale));
      ctx.fillStyle = i === 1 ? `rgba(254, 249, 195, ${alpha})` : `rgba(255, 255, 255, ${alpha})`;
      ctx.fillRect(Math.round(cx + spread - sz * 0.5), Math.round(topY - rise), sz, sz);
    }
  } else if (heldItem === 'water') {
    const wave = Math.sin(now * 0.0045 + seed * 1.7);
    if (wave > 0.25) {
      const alpha = ((wave - 0.25) / 0.75) * 0.85;
      const sx = Math.round(cx + Math.sin(seed * 3.1) * 2.5 * scale);
      const sy = Math.round(topY - 2 * scale);
      const bar = Math.max(1, Math.round(scale));
      ctx.fillStyle = `rgba(186, 230, 253, ${alpha})`;
      ctx.fillRect(sx - bar, sy, bar * 3, bar);
      ctx.fillRect(sx, sy - bar, bar, bar * 3);
      ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
      ctx.fillRect(sx, sy, bar, bar);
    }
  }
}

function drawAvatarBillboard(
  ctx: CanvasRenderingContext2D,
  sprite: SpriteSurface,
  heldSpr: SpriteSurface | null,
  heldItem: HeldItem,
  fxSeed: number,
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
    drawHeldDrinkFx(ctx, heldItem, hx, hy, spriteScale, fxSeed, now);
  }
}

function drawPetBillboard(
  ctx: CanvasRenderingContext2D,
  sprite: SpriteSurface,
  footX: number,
  footY: number,
  scale: number,
  bob: number
): void {
  ctx.save();
  ctx.translate(Math.round(footX), Math.round(footY));
  ctx.fillStyle = 'rgba(15,23,42,0.24)';
  ctx.beginPath();
  ctx.ellipse(0, 0, 11 * scale, 4 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.imageSmoothingEnabled = false;
  const size = Math.round(30 * scale);
  ctx.drawImage(sprite as CanvasImageSource, -Math.floor(size / 2), -size - Math.round(bob * scale), size, size);
  ctx.restore();
}

function drawCompanionPetBillboard(
  ctx: CanvasRenderingContext2D,
  pet: CompanionPetRenderItem,
  sprite: SpriteSurface,
  footX: number,
  footY: number,
  scale: number,
  now: number
): void {
  const fx = Math.round(footX);
  const fy = Math.round(footY);
  const size = Math.round(24 * scale);
  // companionPet.ts encodes upward lift (hop, cheer, ghost_imp hover) as negative bob.
  const liftPx = Math.round(pet.bob * scale);

  ctx.save();
  ctx.translate(fx, fy);

  // Soft ground shadow anchored to floor; subtly shrinks as the pet lifts/hovers.
  const liftRatio = Math.min(0.35, Math.max(0, -pet.bob / 24));
  ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
  ctx.beginPath();
  ctx.ellipse(
    0,
    0,
    Math.max(4, (9.5 - liftRatio * 8) * scale),
    Math.max(2, (3.4 - liftRatio * 2.5) * scale),
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();

  // Warm subtle glow right around ember_lizard even before the night light pass.
  if (pet.species === 'ember_lizard') {
    const flicker = 0.85 + 0.15 * Math.sin(now * 0.011 + pet.x * 0.1);
    ctx.fillStyle = `rgba(251, 146, 60, ${0.14 * flicker})`;
    ctx.beginPath();
    ctx.ellipse(0, -Math.round(4 * scale) + liftPx * 0.4, 10 * scale, 5 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    sprite as CanvasImageSource,
    -Math.floor(size / 2),
    -size + liftPx,
    size,
    size
  );

  // Floating pixel Zzz when sleeping
  if (pet.isSleeping) {
    const drawPixelZ = (ox: number, oy: number, sz: number, alpha: number) => {
      if (alpha <= 0.06) return;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(ox + 1, oy + 1, sz, sz);
      ctx.fillStyle = '#e0f2fe';
      const u = Math.max(1, Math.round(sz / 4));
      ctx.fillRect(ox, oy, sz, u);
      ctx.fillRect(ox + Math.max(0, sz - u * 2), oy + u, u, u);
      ctx.fillRect(ox + u, oy + u * 2, u, u);
      ctx.fillRect(ox, oy + sz - u, sz, u);
      ctx.restore();
    };
    const p1 = pet.sleepPhase % 1;
    const p2 = (pet.sleepPhase + 0.4) % 1;
    const s1 = Math.max(4, Math.round(5 * scale));
    const s2 = Math.max(3, Math.round(4 * scale));
    drawPixelZ(
      Math.round(5 * scale + Math.sin(p1 * Math.PI * 2) * 2 * scale),
      Math.round(-size - 3 * scale - p1 * 12 * scale + liftPx),
      s1,
      Math.sin(p1 * Math.PI)
    );
    drawPixelZ(
      Math.round(10 * scale + Math.cos(p2 * Math.PI * 2) * 2 * scale),
      Math.round(-size - 8 * scale - p2 * 10 * scale + liftPx),
      s2,
      Math.sin(p2 * Math.PI) * 0.85
    );
  }

  // Tiny pixel heart when hopping (emote or petted reaction)
  if (pet.isHopping) {
    const hs = Math.max(1, Math.round(1.4 * scale));
    const hx = Math.round(-2.5 * hs);
    const hy = Math.round(-size - 7 * scale + liftPx - Math.abs(Math.sin(now * 0.014)) * 2.5 * scale);
    ctx.fillStyle = '#fb7185';
    ctx.fillRect(hx + hs, hy, hs, hs);
    ctx.fillRect(hx + hs * 3, hy, hs, hs);
    ctx.fillRect(hx, hy + hs, hs * 5, hs);
    ctx.fillRect(hx + hs, hy + hs * 2, hs * 3, hs);
    ctx.fillRect(hx + hs * 2, hy + hs * 3, hs, hs);
  }

  // Tiny pixel sparkles when cheering
  if (pet.isCheering) {
    const accent = COMPANION_PET_META[pet.species].accentColor;
    const ps = Math.max(1, Math.round(2 * scale));
    const t = now * 0.014;
    for (let i = 0; i < 3; i++) {
      const ang = t + i * 2.1;
      const rx = Math.round(Math.cos(ang) * 11 * scale);
      const ry = Math.round(-size * 0.7 + liftPx + Math.sin(ang * 1.4) * 5 * scale);
      ctx.fillStyle = i % 2 === 0 ? accent : '#fef08a';
      ctx.fillRect(rx - Math.floor(ps / 2), ry - Math.floor(ps / 2), ps, ps);
    }
  }

  ctx.restore();
}

function buildPetTintMap(players: SimPlayer[]): Map<string, string> | null {
  let map: Map<string, string> | null = null;
  for (let i = 0; i < players.length; i++) {
    const tint = players[i].avatar.pet?.tint;
    if (!tint) continue;
    if (!map) map = new Map<string, string>();
    map.set(players[i].userId, tint);
  }
  return map;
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
    case 'treadmill':
      return -4;
    case 'dumbbell_rack':
      return -6;
    case 'bookshelf':
    case 'pullup_rig':
      return -16;
    case 'whiteboard':
    case 'planter_box':
      return -10;
    case 'filing_cabinet':
    case 'bench_press':
      return -8;
    case 'floor_lamp':
    case 'shelf':
    case 'punching_bag':
      return -12;
    case 'patio_umbrella':
      return -14;
    case 'elevator':
    case 'arcade_cabinet':
      return -18;
    case 'atrium_tree':
      return -48;
    case 'conf_table':
    case 'ping_pong':
    case 'stairs_up':
    case 'stairs_down':
    case 'yoga_mat':
      return 0;
    default:
      return -2;
  }
}

function isFloorMatItem(type: FurnitureItem['type']): boolean {
  return type === 'rug_lounge' || type === 'rug_entry' || type === 'yoga_mat';
}

function getFloorMatSprite(
  atlas: ReturnType<typeof getOfficeSpriteAtlas>,
  item: FurnitureItem
): SpriteSurface | undefined {
  if (item.type === 'yoga_mat' && item.meta?.variant === 'lavender') {
    return atlas.furniture.yoga_mat_lavender ?? atlas.furniture.yoga_mat;
  }
  return atlas.furniture[item.type];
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

function getDeskRugRect(item: FurnitureItem): {
  x: number;
  y: number;
  w: number;
  h: number;
} {
  const dir = item.dir ?? 'down';
  const bx = item.x * TILE_SIZE;
  const by = item.y * TILE_SIZE;
  const bw = item.w * TILE_SIZE;
  const bh = item.h * TILE_SIZE;
  if (dir === 'up') {
    return { x: bx - 4, y: by - 22, w: bw + 8, h: bh + 26 };
  }
  if (dir === 'left') {
    return { x: bx - 22, y: by - 4, w: bw + 26, h: bh + 8 };
  }
  if (dir === 'right') {
    return { x: bx - 4, y: by - 4, w: bw + 26, h: bh + 8 };
  }
  return { x: bx - 4, y: by - 4, w: bw + 8, h: bh + 26 };
}

const chairBackOnlyCache = new WeakMap<SpriteStack, SpriteStack>();

function getChairBackOnlyStack(stack: SpriteStack): SpriteStack {
  let cached = chairBackOnlyCache.get(stack);
  if (!cached) {
    const slices = stack.slices.slice(10);
    cached = {
      w: stack.w,
      d: stack.d,
      height: slices.length,
      slices,
    };
    chairBackOnlyCache.set(stack, cached);
  }
  return cached;
}

interface FloorSurfaceCacheEntry {
  lastCustomsRef: Record<string, DeskCustomization>;
  rugSig: string;
  surface: SpriteSurface;
  hasVoid: boolean;
  slabDark?: SpriteSurface;
  slabLight?: SpriteSurface;
}

const floorSurfaceCache = new WeakMap<OfficeLayout, FloorSurfaceCacheEntry>();

const hasVoidCache = new WeakMap<OfficeLayout, boolean>();

function layoutHasFloorVoid(layout: OfficeLayout): boolean {
  const cached = hasVoidCache.get(layout);
  if (cached !== undefined) return cached;
  let found = false;
  for (let ty = 0; ty < layout.height && !found; ty++) {
    const row = layout.tiles[ty];
    if (!row) continue;
    for (let tx = 0; tx < layout.width; tx++) {
      if (row[tx] === 'floor_void') {
        found = true;
        break;
      }
    }
  }
  hasVoidCache.set(layout, found);
  return found;
}

const ADJACENT_FLOOR_DIRS: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [0, -1],
  [1, 0],
  [-1, 0],
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
];

function sampleAdjacentFloorTile(
  layout: OfficeLayout,
  tx: number,
  ty: number,
  fallback: OfficeLayout['tiles'][number][number]
): OfficeLayout['tiles'][number][number] {
  for (const [dx, dy] of ADJACENT_FLOOR_DIRS) {
    const nt = layout.tiles[ty + dy]?.[tx + dx];
    if (nt && nt.startsWith('floor_') && nt !== 'floor_void') {
      return nt;
    }
  }
  return fallback;
}

function drawSkyBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  lighting: LightingMode,
  now: number,
  showSkyLife = false
): void {
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  if (lighting === 'day') {
    grad.addColorStop(0, '#38bdf8');
    grad.addColorStop(0.55, '#7dd3fc');
    grad.addColorStop(1, '#e0f2fe');
  } else if (lighting === 'evening') {
    grad.addColorStop(0, '#1e1b4b');
    grad.addColorStop(0.45, '#6b21a8');
    grad.addColorStop(0.78, '#ea580c');
    grad.addColorStop(1, '#fdba74');
  } else {
    grad.addColorStop(0, '#050816');
    grad.addColorStop(0.6, '#0f172a');
    grad.addColorStop(1, '#1e2948');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  if (lighting === 'night') {
    // Crisp deterministic twinkling starfield
    const count = 48;
    for (let i = 0; i < count; i++) {
      const sx = ((i * 197 + 41) % 997) / 997 * width;
      const sy = ((i * 131 + 29) % 577) / 577 * height;
      const twinkle = 0.45 + 0.55 * Math.sin(now * 0.002 + i * 1.7);
      const sz = i % 7 === 0 ? 2 : 1;
      ctx.fillStyle =
        i % 11 === 0
          ? `rgba(186, 230, 253, ${twinkle})`
          : `rgba(248, 250, 252, ${twinkle * 0.85})`;
      ctx.fillRect(Math.round(sx), Math.round(sy), sz, sz);
    }

    // Periodic shooting star streaking across the clear night sky every ~11.8s
    if (showSkyLife) {
      const cycleMs = 11800;
      const streakMs = 950;
      const cycleIdx = Math.floor(now / cycleMs);
      const localMs = now - cycleIdx * cycleMs;
      if (localMs >= 0 && localMs < streakMs) {
        const t = localMs / streakMs;
        const seedA = ((cycleIdx * 73 + 19) % 100) / 100;
        const seedB = ((cycleIdx * 41 + 11) % 100) / 100;
        const fromLeft = cycleIdx % 2 === 0;
        const startX = fromLeft ? width * (0.08 + seedA * 0.42) : width * (0.5 + seedA * 0.42);
        const startY = height * (0.05 + seedB * 0.18);
        const travelX = (fromLeft ? 1 : -1) * Math.min(300, width * 0.32);
        const travelY = Math.min(130, height * 0.22);
        const headX = startX + travelX * t;
        const headY = startY + travelY * t;
        const env = Math.sin(t * Math.PI);
        for (let s = 6; s >= 1; s--) {
          const lag = s * 0.022;
          const pt = Math.max(0, t - lag);
          const tx = Math.round(startX + travelX * pt);
          const ty = Math.round(startY + travelY * pt);
          const segAlpha = env * (1 - s / 7) * 0.65;
          const sz = s <= 2 ? 2 : 1;
          ctx.fillStyle = `rgba(186, 230, 253, ${segAlpha})`;
          ctx.fillRect(tx, ty, sz, sz);
        }
        const hx = Math.round(headX);
        const hy = Math.round(headY);
        ctx.fillStyle = `rgba(248, 250, 252, ${env * 0.95})`;
        ctx.fillRect(hx - 1, hy - 1, 2, 2);
        if (env > 0.65) {
          ctx.fillStyle = `rgba(224, 242, 254, ${(env - 0.65) * 2.2})`;
          ctx.fillRect(hx - 3, hy, 6, 1);
          ctx.fillRect(hx, hy - 3, 1, 6);
        }
      }
    }
  } else {
    // Soft drifting pixel-style cumulus clouds
    const cloudAlpha = lighting === 'day' ? 0.42 : 0.24;
    const cloudColor =
      lighting === 'day'
        ? `rgba(255, 255, 255, ${cloudAlpha})`
        : `rgba(253, 186, 116, ${cloudAlpha})`;
    const span = width + 240;
    const drift = (now * 0.008) % span;
    const clouds = [
      { bx: 0.08, by: 0.14, w: 112, h: 24 },
      { bx: 0.44, by: 0.22, w: 140, h: 28 },
      { bx: 0.78, by: 0.12, w: 96, h: 20 },
      { bx: 0.24, by: 0.62, w: 124, h: 22 },
      { bx: 0.68, by: 0.66, w: 132, h: 24 },
    ];
    ctx.fillStyle = cloudColor;
    for (const cl of clouds) {
      const cx = ((cl.bx * span + drift) % span) - 120;
      const cy = Math.round(cl.by * height);
      ctx.fillRect(Math.round(cx), cy, cl.w, cl.h);
      ctx.fillRect(Math.round(cx + cl.w * 0.16), cy - Math.round(cl.h * 0.48), Math.round(cl.w * 0.42), Math.round(cl.h * 0.52));
      ctx.fillRect(Math.round(cx + cl.w * 0.5), cy - Math.round(cl.h * 0.3), Math.round(cl.w * 0.32), Math.round(cl.h * 0.36));
    }

    // 5 gentle deterministic gliding pixel birds across day/evening sky
    if (showSkyLife) {
      ctx.fillStyle =
        lighting === 'day' ? 'rgba(30, 58, 95, 0.70)' : 'rgba(46, 16, 62, 0.76)';
      const birdSpan = width + 96;
      for (let i = 0; i < 5; i++) {
        const speed = 0.018 + (i % 3) * 0.007;
        const phaseOffset = ((i * 211 + 57) % 100) / 100;
        const rawX = (phaseOffset * birdSpan + now * speed) % birdSpan;
        const bx = Math.round(i % 2 === 0 ? rawX - 48 : birdSpan - rawX - 48);
        const baseY = height * (0.09 + (i * 0.065));
        const by = Math.round(baseY + Math.sin(now * 0.0017 + i * 2.1) * 5);
        const flap = Math.sin(now * (0.0052 + (i % 3) * 0.001) + i * 1.9);
        const wy1 = flap > 0.25 ? -1 : flap < -0.25 ? 1 : 0;
        const wy2 = flap > 0.25 ? -2 : flap < -0.25 ? 2 : -1;
        ctx.fillRect(bx, by, 2, 1);
        ctx.fillRect(bx - 2, by + wy1, 2, 1);
        ctx.fillRect(bx + 2, by + wy1, 2, 1);
        ctx.fillRect(bx - 4, by + wy2, 2, 1);
        ctx.fillRect(bx + 4, by + wy2, 2, 1);
      }
    }
  }

  // Gentle distant city-skyline silhouette for rooftop depth
  const drawSkylineLayer = (
    fill: string,
    seed: number,
    minW: number,
    maxW: number,
    minH: number,
    maxH: number,
    drawWindows: boolean,
    isNight: boolean
  ) => {
    ctx.fillStyle = fill;
    let x = -8;
    let idx = 0;
    while (x < width + 16) {
      const h1 = ((idx * 73 + seed * 19 + 17) % 97) / 97;
      const h2 = ((idx * 41 + seed * 31 + 7) % 89) / 89;
      const bw = Math.round(minW + h1 * (maxW - minW));
      const bh = Math.round(minH + h2 * (maxH - minH));
      const by = height - bh;
      ctx.fillStyle = fill;
      ctx.fillRect(x, by, bw, bh);

      // Occasional stepped crown or spire antenna
      if (idx % 3 === 0 && bw >= 36) {
        const cw = Math.round(bw * 0.54);
        const ch = Math.round(6 + (idx % 4) * 4);
        ctx.fillRect(x + Math.round((bw - cw) / 2), by - ch, cw, ch);
      } else if (idx % 5 === 2) {
        const ax = x + Math.round(bw * 0.5);
        ctx.fillRect(ax, by - 14, 2, 14);
        if (drawWindows) {
          const blink = Math.sin(now * 0.003 + idx * 1.9) > 0.15;
          if (blink) {
            ctx.fillStyle = isNight ? 'rgba(248, 113, 113, 0.85)' : 'rgba(251, 146, 60, 0.7)';
            ctx.fillRect(ax, by - 16, 2, 2);
          }
        }
      }

      if (drawWindows) {
        for (let wy = by + 8; wy < height - 10; wy += 9) {
          for (let wx = x + 6; wx < x + bw - 8; wx += 8) {
            const hash = (wx * 13 + wy * 29 + idx * 7 + seed * 11) % 19;
            if (hash < (isNight ? 5 : 4)) {
              const alpha = isNight
                ? 0.45 + 0.35 * ((hash % 3) / 2)
                : 0.35 + 0.3 * ((hash % 3) / 2);
              ctx.fillStyle =
                hash === 0
                  ? `rgba(125, 211, 252, ${alpha * 0.85})`
                  : isNight
                  ? `rgba(254, 240, 138, ${alpha})`
                  : `rgba(253, 186, 116, ${alpha})`;
              ctx.fillRect(wx, wy, 3, 4);
            }
          }
        }
      }

      x += bw - (idx % 2 === 0 ? 2 : 0);
      idx += 1;
    }
  };

  if (lighting === 'day') {
    drawSkylineLayer('rgba(51, 88, 130, 0.26)', 1, 34, 70, 56, 132, false, false);
    drawSkylineLayer('rgba(30, 58, 95, 0.38)', 2, 28, 62, 34, 88, false, false);
  } else if (lighting === 'evening') {
    drawSkylineLayer('rgba(46, 22, 68, 0.56)', 1, 34, 70, 58, 136, false, false);
    drawSkylineLayer('rgba(19, 14, 38, 0.82)', 2, 28, 62, 36, 94, true, false);
  } else {
    drawSkylineLayer('rgba(10, 18, 38, 0.72)', 1, 34, 70, 58, 136, false, true);
    drawSkylineLayer('rgba(4, 8, 20, 0.92)', 2, 28, 62, 36, 94, true, true);
  }
}

function computeDeskRugSig(
  layout: OfficeLayout,
  deskCustomizations: Record<string, DeskCustomization>
): string {
  let sig = '';
  for (const f of layout.furniture) {
    if (f.type === 'yoga_mat') {
      sig += `ym:${f.id}:${f.x}:${f.y}:${f.w}:${f.h}:${f.dir ?? 'down'}:${f.meta?.variant ?? 'teal'}|`;
      continue;
    }
    if (f.type !== 'desk_slot') continue;
    const rugColor = deskCustomizations[f.id]?.rugColor;
    if (rugColor && rugColor !== 'none') {
      sig += `${f.id}:${rugColor}:${f.dir ?? 'down'}|`;
    }
  }
  return sig;
}

function getCachedFloorEntry(
  layout: OfficeLayout,
  deskCustomizations: Record<string, DeskCustomization>
): FloorSurfaceCacheEntry {
  const cached = floorSurfaceCache.get(layout);
  const rugSig = computeDeskRugSig(layout, deskCustomizations);
  if (cached && cached.rugSig === rugSig) {
    cached.lastCustomsRef = deskCustomizations;
    return cached;
  }

  const atlas = getOfficeSpriteAtlas();
  const hasVoid = layoutHasFloorVoid(layout);
  const s = createSurface(layout.width * TILE_SIZE, layout.height * TILE_SIZE);
  const c = get2DContext(s);
  const slabDark = hasVoid
    ? createSurface(layout.width * TILE_SIZE, layout.height * TILE_SIZE)
    : undefined;
  const slabLight = hasVoid
    ? createSurface(layout.width * TILE_SIZE, layout.height * TILE_SIZE)
    : undefined;
  const sdCtx = slabDark ? get2DContext(slabDark) : null;
  const slCtx = slabLight ? get2DContext(slabLight) : null;
  if (sdCtx) sdCtx.fillStyle = '#1b2130';
  if (slCtx) slCtx.fillStyle = '#2b3448';

  for (let ty = 0; ty < layout.height; ty++) {
    const row = layout.tiles[ty];
    if (!row) continue;
    for (let tx = 0; tx < layout.width; tx++) {
      const tile = row[tx];
      if (tile === 'floor_void') continue;
      if (sdCtx) sdCtx.fillRect(tx * TILE_SIZE, ty * TILE_SIZE, TILE_SIZE, TILE_SIZE);
      if (slCtx) slCtx.fillRect(tx * TILE_SIZE, ty * TILE_SIZE, TILE_SIZE, TILE_SIZE);
      const baseTile =
        tile === 'railing' || tile === 'railing_v'
          ? atlas.tiles[sampleAdjacentFloorTile(layout, tx, ty, 'floor_rooftop_deck')] ??
            atlas.tiles.floor_rooftop_deck
          : tile === 'wall_arcade'
          ? null
          : tile === 'wall_front' ||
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
          : tile === 'wall_top'
          ? null
          : atlas.tiles[tile] ?? atlas.tiles.floor_check;
      if (baseTile) {
        c.drawImage(baseTile as CanvasImageSource, tx * TILE_SIZE, ty * TILE_SIZE);
      }
    }
  }

  for (const item of layout.furniture) {
    if (isFloorMatItem(item.type)) {
      const spr = getFloorMatSprite(atlas, item);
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
        const rug = getDeskRugRect(item);
        c.fillStyle = custom.rugColor;
        c.globalAlpha = 0.48;
        c.fillRect(rug.x, rug.y, rug.w, rug.h);
        c.globalAlpha = 1;
      }
    }
  }

  const entry: FloorSurfaceCacheEntry = {
    lastCustomsRef: deskCustomizations,
    rugSig,
    surface: s,
    hasVoid,
    slabDark,
    slabLight,
  };
  floorSurfaceCache.set(layout, entry);
  return entry;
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

function drawWallClockOverlay(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  zoom: number
): void {
  const r = Math.max(7, Math.round(7 * Math.min(2, zoom * 0.75)));
  const d = new Date();
  const minAng = (d.getMinutes() / 60) * Math.PI * 2 - Math.PI / 2;
  const hrAng = (((d.getHours() % 12) + d.getMinutes() / 60) / 12) * Math.PI * 2 - Math.PI / 2;

  ctx.save();
  ctx.fillStyle = '#f8fafc';
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(sx, sy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(sx + Math.cos(hrAng) * (r * 0.55), sy + Math.sin(hrAng) * (r * 0.55));
  ctx.moveTo(sx, sy);
  ctx.lineTo(sx + Math.cos(minAng) * (r * 0.78), sy + Math.sin(minAng) * (r * 0.78));
  ctx.stroke();
  ctx.restore();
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
    hoveredItem,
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
  const layers = resolveLayerFlags(input.editorLayers);

  const assignmentByDesk = new Map<string, DeskAssignment>();
  for (const a of deskAssignments) {
    assignmentByDesk.set(a.deskId, a);
  }
  const furnitureById = getFurnitureByIdMap(layout);
  const deskOccupied = new Map<string, boolean>();
  const seatedChairIds = new Set<string>();
  for (const p of players) {
    if (p.isDead) continue;
    if (p.sittingChairId) {
      seatedChairIds.add(p.sittingChairId);
      const chair = furnitureById.get(p.sittingChairId);
      if (chair?.meta?.pairedDeskId) {
        deskOccupied.set(chair.meta.pairedDeskId, true);
      }
    }
  }

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;
  const hasVoid = flat ? layoutHasFloorVoid(layout) : false;
  const floorEntry = flat ? null : getCachedFloorEntry(layout, input.deskCustomizations);
  const sceneHasVoid = floorEntry ? floorEntry.hasVoid : hasVoid;
  const rain = input.rainIntensity ?? 0;
  const showSkyLife = sceneHasVoid && !editorPreview?.active && rain < 0.2;
  if (sceneHasVoid) {
    drawSkyBackdrop(ctx, width, height, input.lighting, now, showSkyLife);
  } else {
    ctx.fillStyle = '#070b13';
    ctx.fillRect(0, 0, width, height);
  }

  if (flat) {
    renderClassic2D({
      ...input,
      camera,
      zoom,
      layers,
      assignmentByDesk,
      deskOccupied,
      furnitureById,
      hasVoid: sceneHasVoid,
    });
  } else {
    renderDiorama25D({
      ...input,
      camera,
      zoom,
      layers,
      assignmentByDesk,
      deskOccupied,
      furnitureById,
      seatedChairIds,
      floorEntry: floorEntry!,
    });
  }

  // ============================================================================
  // PASS 5: NATIVE-DPR OVERLAY (SHARED BY 2D & 2.5D — PROJECTED & CLAMPED)
  // ============================================================================
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (!editorPreview?.active) {
    if (rain > 0.01) {
      drawRainOverlay(ctx, width, height, sceneHasVoid, rain, now);
    }
    if (showSkyLife) {
      if (input.lighting === 'night') {
        drawNightFirefliesOverlay(ctx, width, height, now);
      } else {
        drawBreezeButterfliesOverlay(ctx, width, height, input.lighting, now);
      }
    }
  }
  ctx.imageSmoothingEnabled = true;

  const toScreen = (wx: number, wy: number, wz = 0) => {
    const p = projectWorld(wx, wy, wz, camera, width, height);
    return { sx: Math.round(p.sx), sy: Math.round(p.sy) };
  };

  // Real-time analog wall clock centered on north wall (skip on open-air railings / void)
  if (layers.walls) {
    const clockTileX = layout.width >= 38 ? 14 : layout.width / 2;
    const clockWallTile = layout.tiles[1]?.[Math.floor(clockTileX)];
    if (
      clockWallTile === 'wall_front' ||
      clockWallTile === 'wall_top' ||
      clockWallTile === 'wall_arcade'
    ) {
      const clockPos = toScreen(clockTileX * TILE_SIZE, 1.45 * TILE_SIZE, flat ? 0 : 28);
      if (clockPos.sx > -30 && clockPos.sx < width + 30 && clockPos.sy > -30 && clockPos.sy < height + 30) {
        drawWallClockOverlay(ctx, clockPos.sx, clockPos.sy, zoom);
      }
    }
  }

  // Chair-to-desk pairing links overlay (native DPR, works in both 2D & 2.5D)
  if (layers.chairLinks && layers.furniture !== false) {
    ctx.save();
    for (const item of layout.furniture) {
      if (item.type !== 'chair') continue;
      const pairedDeskId = item.meta?.pairedDeskId;
      if (!pairedDeskId) continue;
      const desk = furnitureById.get(pairedDeskId);
      const chairAnchor = getChairSeatAnchor(item, layout);
      const cPos = toScreen(chairAnchor.x, chairAnchor.y, flat ? 0 : 12);

      if (!desk || desk.type !== 'desk_slot') {
        // Broken / orphaned desk link indicator
        ctx.fillStyle = '#ef4444';
        ctx.strokeStyle = 'rgba(11, 16, 27, 0.9)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(cPos.sx, cPos.sy, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        continue;
      }

      const dPos = toScreen(
        (desk.x + desk.w / 2) * TILE_SIZE,
        (desk.y + desk.h / 2) * TILE_SIZE,
        flat ? 0 : 16
      );

      // Contrast halo + dashed cyan connector
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = 'rgba(7, 11, 19, 0.72)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(dPos.sx, dPos.sy);
      ctx.lineTo(cPos.sx, cPos.sy);
      ctx.stroke();

      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 1.75;
      ctx.beginPath();
      ctx.moveTo(dPos.sx, dPos.sy);
      ctx.lineTo(cPos.sx, cPos.sy);
      ctx.stroke();
      ctx.setLineDash([]);

      // Amber dot at desk end, cyan dot at chair end
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = 'rgba(7, 11, 19, 0.9)';
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(dPos.sx, dPos.sy, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#22d3ee';
      ctx.beginPath();
      ctx.arc(cPos.sx, cPos.sy, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // Zone headers (pulsing ● LIVE · N for 2+ seated, steady IN USE for 1 seated)
  if (layers.zones) {
    meetingZoneCounts.clear();
    if (layout.zones.length > 0 && players.length > 0) {
      meetingZoneCandidates.length = 0;
      for (let i = 0; i < layout.zones.length; i++) {
        const z = layout.zones[i];
        if (isMeetingZoneLabel(z.label)) {
          meetingZoneCandidates.push(z);
        }
      }
      if (meetingZoneCandidates.length > 0) {
        for (let pi = 0; pi < players.length; pi++) {
          const p = players[pi];
          if (p.isDead || !p.sittingChairId) continue;
          const chair = furnitureById.get(p.sittingChairId);
          if (!chair || chair.meta?.seatKind !== 'meeting') continue;
          const cxTile = chair.x + 0.5;
          const cyTile = chair.y + 0.5;
          let bestId: string | null = null;
          let bestDistSq = 25; // up to ~5 tiles to cover far row across conf_table
          for (let i = 0; i < meetingZoneCandidates.length; i++) {
            const mz = meetingZoneCandidates[i];
            const zx = mz.x + 0.5;
            const zy = mz.y + 0.5;
            const dx = cxTile - zx;
            const dy = cyTile - zy;
            const dSq = dx * dx + dy * dy;
            if (dSq > bestDistSq) continue;
            if (hasBlockingWallBetween(layout, cxTile, cyTile, zx, zy)) continue;
            bestDistSq = dSq;
            bestId = mz.id;
          }
          if (bestId) {
            meetingZoneCounts.set(bestId, (meetingZoneCounts.get(bestId) ?? 0) + 1);
          }
        }
      }
    }

    const livePulse = 0.5 + 0.5 * Math.sin(now * 0.0065);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let zi = 0; zi < layout.zones.length; zi++) {
      const z = layout.zones[zi];
      const pos = toScreen(z.x * TILE_SIZE + 16, z.y * TILE_SIZE - 8, flat ? 0 : 12);
      if (pos.sx < -120 || pos.sx > width + 120 || pos.sy < -40 || pos.sy > height + 40) continue;
      const meetingCount = meetingZoneCounts.get(z.id) ?? 0;
      const isLive = meetingCount >= 2;
      const isInUse = meetingCount === 1;
      const hasBadge = meetingCount > 0;
      const badgeText = isLive ? `LIVE · ${meetingCount}` : isInUse ? 'IN USE' : '';

      ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      const labelW = ctx.measureText(z.label).width;
      let badgeTextW = 0;
      let badgeGap = 0;
      if (hasBadge) {
        ctx.font = 'bold 9px ui-monospace, SFMono-Regular, Menlo, monospace';
        badgeTextW = ctx.measureText(badgeText).width;
        badgeGap = 15; // dot + horizontal padding
      }
      const textW = labelW + 14 + badgeGap + badgeTextW;
      const cx = Math.max(textW / 2 + 6, Math.min(width - textW / 2 - 6, pos.sx));
      const cy = Math.max(14, Math.min(height - 14, pos.sy));
      const left = cx - textW / 2;

      ctx.fillStyle = isLive
        ? 'rgba(24, 14, 28, 0.88)'
        : isInUse
        ? 'rgba(24, 20, 18, 0.86)'
        : 'rgba(13, 20, 34, 0.82)';
      ctx.fillRect(left, cy - 9, textW, 18);
      ctx.strokeStyle = isLive
        ? `rgba(251, 113, 133, ${0.65 + 0.35 * livePulse})`
        : isInUse
        ? 'rgba(251, 191, 36, 0.55)'
        : z.color;
      ctx.lineWidth = 1;
      ctx.strokeRect(left + 0.5, cy - 8.5, textW - 1, 17);

      if (hasBadge) {
        ctx.textAlign = 'left';
        ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillStyle = z.color;
        ctx.fillText(z.label, left + 7, cy + 0.5);

        const dotX = left + 7 + labelW + 9;
        if (isLive) {
          ctx.fillStyle = `rgba(244, 63, 94, ${0.24 + 0.28 * livePulse})`;
          ctx.beginPath();
          ctx.arc(dotX, cy, 4.4, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = livePulse > 0.35 ? '#fb7185' : '#f43f5e';
          ctx.beginPath();
          ctx.arc(dotX, cy, 2.5, 0, Math.PI * 2);
          ctx.fill();

          ctx.font = 'bold 9px ui-monospace, SFMono-Regular, Menlo, monospace';
          ctx.fillStyle = '#fda4af';
        } else {
          ctx.fillStyle = 'rgba(251, 191, 36, 0.14)';
          ctx.beginPath();
          ctx.arc(dotX, cy, 3.8, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = 'rgba(251, 191, 36, 0.78)';
          ctx.beginPath();
          ctx.arc(dotX, cy, 2.4, 0, Math.PI * 2);
          ctx.fill();

          ctx.font = 'bold 9px ui-monospace, SFMono-Regular, Menlo, monospace';
          ctx.fillStyle = 'rgba(253, 230, 138, 0.88)';
        }
        ctx.fillText(badgeText, dotX + 6, cy + 0.5);
        ctx.textAlign = 'center';
      } else {
        ctx.fillStyle = z.color;
        ctx.fillText(z.label, cx, cy + 0.5);
      }
    }
  }

  // Desk owner plaques (anchored away from paired chair on the desk's back/top edge)
  if (layers.furniture) {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 10px ui-sans-serif, system-ui, sans-serif';
    for (const item of layout.furniture) {
      if (item.type !== 'desk_slot') continue;
      const assign = assignmentByDesk.get(item.id);
      const label = assign ? assign.ownerName : item.meta?.deskLabel ?? 'Open Desk';
      const dir = item.dir ?? 'down';
      let px = (item.x + item.w / 2) * TILE_SIZE;
      let py = item.y * TILE_SIZE + (flat ? -2 : 4);
      if (dir === 'up') {
        py = (item.y + item.h) * TILE_SIZE + (flat ? 2 : -4);
      } else if (dir === 'left') {
        px = (item.x + item.w) * TILE_SIZE + (flat ? 2 : -4);
        py = (item.y + item.h / 2) * TILE_SIZE;
      } else if (dir === 'right') {
        px = item.x * TILE_SIZE + (flat ? -2 : 4);
        py = (item.y + item.h / 2) * TILE_SIZE;
      }
      const pos = toScreen(px, py, flat ? 0 : 12);
      if (pos.sx < -80 || pos.sx > width + 80 || pos.sy < -30 || pos.sy > height + 30) continue;
      const w = ctx.measureText(label).width + 10;
      ctx.fillStyle = assign ? 'rgba(13, 20, 34, 0.90)' : 'rgba(20, 29, 45, 0.80)';
      ctx.fillRect(pos.sx - w / 2, pos.sy - 7, w, 14);
      ctx.strokeStyle = assign ? 'rgba(245, 200, 76, 0.55)' : 'rgba(148, 163, 184, 0.30)';
      ctx.lineWidth = 1;
      ctx.strokeRect(pos.sx - w / 2 + 0.5, pos.sy - 6.5, w - 1, 13);
      ctx.fillStyle = assign ? '#f5c84c' : '#cbd5e1';
      ctx.fillText(label, pos.sx, pos.sy + 0.5);
    }
  }

  // Players: nameplates (with overlap separation), HP bars, status dots, custom status, emotes, speech bubbles
  const placedTags: { x: number; y: number; w: number; h: number }[] = [];

  for (const p of players) {
    if (p.isDead) continue;
    const headScreen = toScreen(
      p.x,
      p.y - (flat ? 32 : 0),
      flat ? 0 : p.sittingChairId ? 36 : 33
    );
    const statusMeta = STATUS_META[p.status];
    const isMe = p.userId === localUserId;

    ctx.font = 'bold 11px ui-sans-serif, system-ui, sans-serif';
    const nameText = p.displayName + (isMe ? ' (You)' : '');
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
      placedTags.push({ x: sx, y: sy, w: subW, h: 14 });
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
  }

  // Hovered companion pet nickname pill (shared 2D & 2.5D native-DPR overlay)
  if (input.hoveredPetUserId && input.companionPets && input.companionPets.length > 0) {
    const hoveredPet = input.companionPets.find((pt) => pt.userId === input.hoveredPetUserId);
    if (hoveredPet) {
      const meta = COMPANION_PET_META[hoveredPet.species];
      const petPos = toScreen(
        hoveredPet.x,
        flat ? hoveredPet.y - 28 + hoveredPet.bob : hoveredPet.y,
        flat ? 0 : Math.max(24, 28 - hoveredPet.bob)
      );
      const label = hoveredPet.name || meta.defaultName || meta.label;
      ctx.save();
      ctx.font = 'bold 10px ui-sans-serif, system-ui, sans-serif';
      const tw = ctx.measureText(label).width + 16;
      const ph = 16;
      const bx = Math.max(8, Math.min(width - tw - 8, Math.round(petPos.sx - tw / 2)));
      const by = Math.max(8, Math.min(height - ph - 8, Math.round(petPos.sy - 14)));
      ctx.fillStyle = 'rgba(13, 20, 34, 0.92)';
      ctx.fillRect(bx, by, tw, ph);
      ctx.strokeStyle = meta.accentColor;
      ctx.lineWidth = 1;
      ctx.strokeRect(bx + 0.5, by + 0.5, tw - 1, ph - 1);
      ctx.fillStyle = meta.accentColor;
      ctx.beginPath();
      ctx.arc(bx + 7, by + ph / 2, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(label, bx + 12, by + ph / 2 + 0.5);
      ctx.restore();
    }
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

  // [E] Interact prompt (lifted clear of avatar nametag & separated from placed nameplates)
  let promptRect: { x: number; y: number; w: number; h: number } | null = null;
  if (nearestPrompt && !editorPreview?.active) {
    const { item, label } = nearestPrompt;
    const promptPos =
      item.type === 'chair'
        ? (() => {
            const anchor = getChairSeatAnchor(item, layout);
            return toScreen(anchor.x, anchor.y - 24, flat ? 0 : 28);
          })()
        : toScreen((item.x + item.w / 2) * TILE_SIZE, item.y * TILE_SIZE - 8, flat ? 0 : 28);
    const text = `[E] ${label}`;
    ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    const w = ctx.measureText(text).width + 14;
    const pillH = 20;
    const px = Math.max(8, Math.min(width - w - 8, promptPos.sx - w / 2));
    let py = Math.max(12, Math.min(height - 24, promptPos.sy - 22));
    for (let attempt = 0; attempt < 4; attempt++) {
      let moved = false;
      for (const tag of placedTags) {
        const overlapsX = px < tag.x + tag.w + 4 && px + w + 4 > tag.x;
        const overlapsY = py < tag.y + tag.h + 4 && py + pillH + 4 > tag.y;
        if (overlapsX && overlapsY) {
          const nextPy = Math.max(8, tag.y - pillH - 4);
          if (nextPy !== py) {
            py = nextPy;
            moved = true;
          }
        }
      }
      if (!moved) break;
    }
    promptRect = { x: px, y: py, w, h: pillH };
    ctx.fillStyle = 'rgba(13, 20, 34, 0.94)';
    ctx.fillRect(px, py, w, pillH);
    ctx.strokeStyle = '#f5c84c';
    ctx.lineWidth = 1;
    ctx.strokeRect(px + 0.5, py + 0.5, w - 1, pillH - 1);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fde68a';
    ctx.fillText(text, px + w / 2, py + pillH / 2);
  }

  // Hoverable / nearby desk sticky note bubble (shared 2D & 2.5D native-DPR overlay)
  if (layers.furniture && !editorPreview?.active) {
    const hoveredSticky =
      hoveredItem?.type === 'desk_slot' && input.deskCustomizations[hoveredItem.id]?.stickyText?.trim()
        ? hoveredItem
        : null;
    const promptSticky =
      nearestPrompt?.item?.type === 'desk_slot' &&
      input.deskCustomizations[nearestPrompt.item.id]?.stickyText?.trim()
        ? nearestPrompt.item
        : null;
    const stickyDesk = hoveredSticky ?? promptSticky;
    if (stickyDesk) {
      const stickyCustom = input.deskCustomizations[stickyDesk.id];
      const noteText = stickyCustom?.stickyText?.trim().slice(0, 28) ?? '';
      if (noteText) {
        const bg = stickyCustom?.stickyColor || '#fef08a';
        const { ink, border, pin } = getStickyNotePalette(bg);
        const dir = stickyDesk.dir ?? 'down';
        let px = (stickyDesk.x + stickyDesk.w / 2) * TILE_SIZE;
        let py = stickyDesk.y * TILE_SIZE + (flat ? -2 : 4);
        if (dir === 'up') {
          py = (stickyDesk.y + stickyDesk.h) * TILE_SIZE + (flat ? 2 : -4);
        } else if (dir === 'left') {
          px = (stickyDesk.x + stickyDesk.w) * TILE_SIZE + (flat ? 2 : -4);
          py = (stickyDesk.y + stickyDesk.h / 2) * TILE_SIZE;
        } else if (dir === 'right') {
          px = stickyDesk.x * TILE_SIZE + (flat ? -2 : 4);
          py = (stickyDesk.y + stickyDesk.h / 2) * TILE_SIZE;
        }
        const plaquePos = toScreen(px, py, flat ? 0 : 12);
        ctx.font = '600 10px ui-sans-serif, system-ui, sans-serif';
        const cardW = Math.max(52, Math.min(200, Math.ceil(ctx.measureText(noteText).width + 18)));
        const cardH = 22;
        const cardX = Math.max(8, Math.min(width - cardW - 8, Math.round(plaquePos.sx - cardW / 2)));
        let cardY = Math.max(8, Math.min(height - cardH - 8, Math.round(plaquePos.sy - 7 - cardH - 6)));
        if (
          promptRect &&
          cardX < promptRect.x + promptRect.w + 4 &&
          cardX + cardW + 4 > promptRect.x &&
          cardY < promptRect.y + promptRect.h + 4 &&
          cardY + cardH + 4 > promptRect.y
        ) {
          cardY = Math.max(8, Math.min(height - cardH - 8, Math.round(promptRect.y - cardH - 5)));
        }

        // Crisp zero-alloc offset shadow + tinted note body
        ctx.fillStyle = 'rgba(15, 23, 42, 0.30)';
        ctx.fillRect(cardX + 2, cardY + 2, cardW, cardH);
        ctx.fillStyle = bg;
        ctx.fillRect(cardX, cardY, cardW, cardH);
        ctx.strokeStyle = border;
        ctx.lineWidth = 1;
        ctx.strokeRect(cardX + 0.5, cardY + 0.5, cardW - 1, cardH - 1);

        // Pin dot centered near top edge
        ctx.fillStyle = pin;
        ctx.beginPath();
        ctx.arc(cardX + cardW / 2, cardY + 3.5, 2, 0, Math.PI * 2);
        ctx.fill();

        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = ink;
        ctx.fillText(noteText, cardX + cardW / 2, cardY + cardH / 2 + 2, cardW - 14);
      }
    }
  }

  ctx.restore();
}

function drawPullupRigSide2D(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  dir: Direction
): void {
  const mirror = dir === 'right';
  const bx = Math.round(px);
  const by = Math.round(py);
  ctx.save();
  if (mirror) {
    ctx.translate(bx + 16, by);
    ctx.scale(-1, 1);
    ctx.translate(-(bx + 16), -by);
  }
  // Ground shadows under north/south bolted steel plates (1×2 = 32×64 footprint)
  ctx.fillStyle = 'rgba(15, 23, 42, 0.30)';
  ctx.fillRect(bx + 9, by + 11, 14, 6);
  ctx.fillRect(bx + 9, by + 56, 14, 6);

  // North & south bolted steel floor plates
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(bx + 10, by + 8, 12, 7);
  ctx.fillRect(bx + 10, by + 52, 12, 8);
  ctx.fillStyle = '#334155';
  ctx.fillRect(bx + 11, by + 9, 10, 4);
  ctx.fillRect(bx + 11, by + 53, 10, 4);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(bx + 12, by + 10, 1, 1);
  ctx.fillRect(bx + 19, by + 10, 1, 1);
  ctx.fillRect(bx + 12, by + 54, 1, 1);
  ctx.fillRect(bx + 19, by + 54, 1, 1);

  // Rear upright column
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(bx + 13, by - 14, 6, 26);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(bx + 14, by - 13, 4, 24);
  ctx.fillStyle = '#475569';
  ctx.fillRect(bx + 14, by - 13, 1, 24);

  // Upper side structural beam spanning north-south 2-tile footprint
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(bx + 12, by - 15, 8, 36);
  ctx.fillStyle = '#334155';
  ctx.fillRect(bx + 13, by - 14, 6, 34);

  // Main knurled steel crossbar along the 1×2 depth + bright yellow outer grip sleeves
  ctx.fillStyle = '#475569';
  ctx.fillRect(bx + 15, by - 8, 3, 28);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(bx + 15, by - 8, 1, 28);
  ctx.fillStyle = '#eab308';
  ctx.fillRect(bx + 14, by - 4, 5, 7);
  ctx.fillRect(bx + 14, by + 10, 5, 7);

  // Front upright column (in front of rear beam for upright depth read)
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(bx + 13, by + 17, 6, 40);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(bx + 14, by + 18, 4, 38);
  ctx.fillStyle = '#475569';
  ctx.fillRect(bx + 14, by + 18, 1, 38);
  for (let hy = by + 24; hy <= by + 48; hy += 4) {
    ctx.fillStyle = '#0b0f18';
    ctx.fillRect(bx + 16, hy, 1, 1);
  }
  ctx.restore();
}

function drawStairsChevronPulse(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  isUp: boolean,
  scale: number,
  now: number
): void {
  const pulse = 0.5 + 0.5 * Math.sin(now * 0.0055 + (isUp ? 0 : Math.PI));
  const bob = Math.sin(now * 0.0055 + (isUp ? 0 : Math.PI)) * 2.5 * scale * (isUp ? -1 : 1);
  const w = 9 * scale;
  const h = 6 * scale;
  const y = cy + bob;
  ctx.save();
  ctx.globalAlpha = 0.34 + 0.32 * pulse;
  ctx.strokeStyle = isUp ? '#facc15' : '#38bdf8';
  ctx.lineWidth = Math.max(1.8, 2.6 * scale);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  if (isUp) {
    ctx.moveTo(cx - w, y + h * 0.5);
    ctx.lineTo(cx, y - h * 0.5);
    ctx.lineTo(cx + w, y + h * 0.5);
  } else {
    ctx.moveTo(cx - w, y - h * 0.5);
    ctx.lineTo(cx, y + h * 0.5);
    ctx.lineTo(cx + w, y - h * 0.5);
  }
  ctx.stroke();

  ctx.globalAlpha = 0.16 + 0.18 * pulse;
  ctx.fillStyle = isUp ? '#fde047' : '#7dd3fc';
  ctx.beginPath();
  if (isUp) {
    ctx.moveTo(cx - w * 0.72, y + h * 0.5);
    ctx.lineTo(cx, y - h * 0.28);
    ctx.lineTo(cx + w * 0.72, y + h * 0.5);
  } else {
    ctx.moveTo(cx - w * 0.72, y - h * 0.5);
    ctx.lineTo(cx, y + h * 0.28);
    ctx.lineTo(cx + w * 0.72, y - h * 0.5);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

const MEETING_ZONE_LABEL_RE = /\b(MEETING|BOARDROOM|HUDDLE)\b/i;
const meetingZoneCounts = new Map<string, number>();
const meetingZoneCandidates: OfficeLayout['zones'] = [];

function isMeetingZoneLabel(label: string): boolean {
  return MEETING_ZONE_LABEL_RE.test(label);
}

function hashItemId(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function hasBlockingWallBetween(
  layout: OfficeLayout,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): boolean {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) * 3));
  const startTx = Math.floor(x0);
  const startTy = Math.floor(y0);
  const endTx = Math.floor(x1);
  const endTy = Math.floor(y1);
  for (let s = 1; s < steps; s++) {
    const t = s / steps;
    const tx = Math.floor(x0 + dx * t);
    const ty = Math.floor(y0 + dy * t);
    if ((tx === startTx && ty === startTy) || (tx === endTx && ty === endTy)) continue;
    const tile = layout.tiles[ty]?.[tx];
    if (tile && isWallLayerTile(tile)) return true;
  }
  return false;
}

function drawLayeredFairyBulb(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  warmAlt: boolean,
  twinkle: number,
  isNight: boolean
): void {
  const outerAlpha = (isNight ? 0.15 : 0.11) * twinkle;
  const midAlpha = (isNight ? 0.36 : 0.28) * twinkle;
  const coreAlpha = 0.92 * twinkle;

  ctx.fillStyle = warmAlt
    ? `rgba(251, 146, 60, ${outerAlpha})`
    : `rgba(251, 191, 36, ${outerAlpha})`;
  ctx.beginPath();
  ctx.arc(x, y, radius * 2.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = warmAlt
    ? `rgba(253, 186, 116, ${midAlpha})`
    : `rgba(253, 224, 71, ${midAlpha})`;
  ctx.beginPath();
  ctx.arc(x, y, radius * 1.15, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = `rgba(255, 251, 235, ${coreAlpha})`;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(1, radius * 0.45), 0, Math.PI * 2);
  ctx.fill();
}

function drawWindowSunbeams2D(
  ctx: CanvasRenderingContext2D,
  layout: OfficeLayout,
  lighting: 'day' | 'evening',
  now: number,
  minTx: number,
  maxTx: number,
  minTy: number,
  maxTy: number
): void {
  const isEvening = lighting === 'evening';
  const shaftLen = isEvening ? 104 : 82;
  const slant = isEvening ? 30 : 20;
  const shaftColor = isEvening
    ? 'rgba(253, 186, 116, 0.09)'
    : 'rgba(254, 249, 195, 0.06)';
  const moteRgb = isEvening ? '254, 215, 170' : '255, 251, 235';
  const moteBaseAlpha = isEvening ? 0.55 : 0.42;

  const ty0 = Math.max(0, minTy - 4);
  const ty1 = Math.min(layout.height - 1, maxTy);
  const tx0 = Math.max(0, minTx - 2);
  const tx1 = Math.min(layout.width - 1, maxTx + 1);

  ctx.save();
  for (let ty = ty0; ty <= ty1; ty++) {
    const row = layout.tiles[ty];
    if (!row) continue;
    for (let tx = tx0; tx <= tx1; tx++) {
      if (row[tx] !== 'window') continue;
      const wx = tx * TILE_SIZE;
      const wy = (ty + 1) * TILE_SIZE;
      const topL = wx + 2;
      const topR = wx + 30;
      const botL = wx + 2 + slant * 0.55;
      const botR = wx + 30 + slant;

      ctx.fillStyle = shaftColor;
      ctx.beginPath();
      ctx.moveTo(topL, wy);
      ctx.lineTo(topR, wy);
      ctx.lineTo(botR, wy + shaftLen);
      ctx.lineTo(botL, wy + shaftLen);
      ctx.closePath();
      ctx.fill();

      // Deterministic drifting dust motes inside the shaft (0 allocations)
      for (let i = 0; i < 3; i++) {
        const seed = tx * 0.37 + ty * 0.19 + i * 0.33;
        const rawT = (now * 0.00016 + seed) % 1;
        const t = rawT < 0 ? rawT + 1 : rawT;
        const u = 0.2 + 0.6 * (0.5 + 0.5 * Math.sin(now * 0.00085 + tx * 2.1 + i * 1.9));
        const rowL = topL + (botL - topL) * t;
        const rowR = topR + (botR - topR) * t;
        const mx = rowL + (rowR - rowL) * u;
        const my = wy + shaftLen * t;
        const twinkle = 0.55 + 0.45 * Math.sin(now * 0.0022 + tx * 1.7 + i * 2.9);
        const alpha = moteBaseAlpha * Math.sin(t * Math.PI) * twinkle;
        if (alpha <= 0.05) continue;
        ctx.fillStyle = `rgba(${moteRgb}, ${alpha})`;
        const sz = i === 0 ? 2 : 1.5;
        ctx.fillRect(Math.round(mx), Math.round(my), sz, sz);
      }
    }
  }
  ctx.restore();
}

function drawWindowSunbeams25D(
  ctx: CanvasRenderingContext2D,
  layout: OfficeLayout,
  lighting: 'day' | 'evening',
  now: number,
  camera: CameraState,
  width: number,
  height: number,
  zoom: number
): void {
  const isEvening = lighting === 'evening';
  const shaftLen = isEvening ? 104 : 82;
  const slant = isEvening ? 30 : 20;
  const shaftColor = isEvening
    ? 'rgba(253, 186, 116, 0.09)'
    : 'rgba(254, 249, 195, 0.06)';
  const moteRgb = isEvening ? '254, 215, 170' : '255, 251, 235';
  const moteBaseAlpha = isEvening ? 0.55 : 0.42;

  ctx.save();
  for (let ty = 0; ty < layout.height; ty++) {
    const row = layout.tiles[ty];
    if (!row) continue;
    for (let tx = 0; tx < layout.width; tx++) {
      if (row[tx] !== 'window') continue;
      const wx = tx * TILE_SIZE;
      const wy = ty * TILE_SIZE + 14;
      const topL = wx + 2;
      const topR = wx + 30;
      const botL = wx + 2 + slant * 0.55;
      const botR = wx + 30 + slant;

      const p0 = projectWorld(topL, wy, 18, camera, width, height);
      const p1 = projectWorld(topR, wy, 18, camera, width, height);
      const p2 = projectWorld(botR, wy + shaftLen, 1, camera, width, height);
      const p3 = projectWorld(botL, wy + shaftLen, 1, camera, width, height);

      if (
        Math.max(p0.sx, p1.sx, p2.sx, p3.sx) < -40 ||
        Math.min(p0.sx, p1.sx, p2.sx, p3.sx) > width + 40 ||
        Math.max(p0.sy, p1.sy, p2.sy, p3.sy) < -40 ||
        Math.min(p0.sy, p1.sy, p2.sy, p3.sy) > height + 40
      ) {
        continue;
      }

      ctx.fillStyle = shaftColor;
      ctx.beginPath();
      ctx.moveTo(p0.sx, p0.sy);
      ctx.lineTo(p1.sx, p1.sy);
      ctx.lineTo(p2.sx, p2.sy);
      ctx.lineTo(p3.sx, p3.sy);
      ctx.closePath();
      ctx.fill();

      const sz = Math.max(1.5, Math.round(1.6 * zoom));
      for (let i = 0; i < 3; i++) {
        const seed = tx * 0.37 + ty * 0.19 + i * 0.33;
        const rawT = (now * 0.00016 + seed) % 1;
        const t = rawT < 0 ? rawT + 1 : rawT;
        const u = 0.2 + 0.6 * (0.5 + 0.5 * Math.sin(now * 0.00085 + tx * 2.1 + i * 1.9));
        const rowL = topL + (botL - topL) * t;
        const rowR = topR + (botR - topR) * t;
        const mwx = rowL + (rowR - rowL) * u;
        const mwy = wy + shaftLen * t;
        const mwz = 18 - 17 * t;
        const mp = projectWorld(mwx, mwy, mwz, camera, width, height);
        const twinkle = 0.55 + 0.45 * Math.sin(now * 0.0022 + tx * 1.7 + i * 2.9);
        const alpha = moteBaseAlpha * Math.sin(t * Math.PI) * twinkle;
        if (alpha <= 0.05) continue;
        ctx.fillStyle = `rgba(${moteRgb}, ${alpha})`;
        ctx.fillRect(Math.round(mp.sx), Math.round(mp.sy), sz, sz);
      }
    }
  }
  ctx.restore();
}

function drawCoffeeSteam2D(
  ctx: CanvasRenderingContext2D,
  furniture: FurnitureItem[],
  now: number,
  minTx: number,
  maxTx: number,
  minTy: number,
  maxTy: number
): void {
  for (let fi = 0; fi < furniture.length; fi++) {
    const item = furniture[fi];
    if (item.type !== 'coffee_machine') continue;
    if (item.x < minTx || item.x > maxTx || item.y < minTy || item.y > maxTy) continue;
    const seed = hashItemId(item.id) % 1000;
    const ax = (item.x + 0.5) * TILE_SIZE;
    const ay = item.y * TILE_SIZE + 2;
    for (let i = 0; i < 3; i++) {
      const rawPhase = (now * 0.00052 + seed * 0.001 + i / 3) % 1;
      const phase = rawPhase < 0 ? rawPhase + 1 : rawPhase;
      const rise = phase * 18;
      const sway = Math.sin(now * 0.0026 + seed + i * 2.1) * (1.8 + phase * 2.4);
      const alpha = Math.sin(phase * Math.PI) * 0.42;
      if (alpha <= 0.04) continue;
      const sz = phase < 0.45 ? 2 : 3;
      ctx.fillStyle = `rgba(241, 245, 249, ${alpha})`;
      ctx.fillRect(Math.round(ax + sway - sz * 0.5), Math.round(ay - rise), sz, sz);
    }
  }
}

function drawCoffeeSteam25D(
  ctx: CanvasRenderingContext2D,
  furniture: FurnitureItem[],
  now: number,
  camera: CameraState,
  width: number,
  height: number,
  zoom: number
): void {
  for (let fi = 0; fi < furniture.length; fi++) {
    const item = furniture[fi];
    if (item.type !== 'coffee_machine') continue;
    const seed = hashItemId(item.id) % 1000;
    const wx = (item.x + 0.5) * TILE_SIZE;
    const wy = (item.y + 0.5) * TILE_SIZE;
    for (let i = 0; i < 3; i++) {
      const rawPhase = (now * 0.00052 + seed * 0.001 + i / 3) % 1;
      const phase = rawPhase < 0 ? rawPhase + 1 : rawPhase;
      const rise = phase * 18;
      const sway = Math.sin(now * 0.0026 + seed + i * 2.1) * (1.8 + phase * 2.4) * zoom;
      const alpha = Math.sin(phase * Math.PI) * 0.44;
      if (alpha <= 0.04) continue;
      const pos = projectWorld(wx, wy, 33 + rise, camera, width, height);
      if (pos.sx < -20 || pos.sx > width + 20 || pos.sy < -20 || pos.sy > height + 20) continue;
      const sz = Math.max(2, Math.round((phase < 0.45 ? 2 : 3) * zoom));
      ctx.fillStyle = `rgba(241, 245, 249, ${alpha})`;
      ctx.fillRect(Math.round(pos.sx + sway - sz * 0.5), Math.round(pos.sy), sz, sz);
    }
  }
}

function drawDeskMugSteam25D(
  ctx: CanvasRenderingContext2D,
  furniture: FurnitureItem[],
  deskCustomizations: Record<string, DeskCustomization>,
  deskOccupied: Map<string, boolean>,
  now: number,
  camera: CameraState,
  width: number,
  height: number,
  zoom: number
): void {
  for (let fi = 0; fi < furniture.length; fi++) {
    const item = furniture[fi];
    if (item.type !== 'desk_slot') continue;
    if (!deskOccupied.get(item.id)) continue;
    const mug = deskCustomizations[item.id]?.mugStyle;
    if (!mug || mug === 'none') continue;
    const seed = hashItemId(item.id) % 1000;
    const rawPhase = (now * 0.00048 + seed * 0.001) % 1;
    const phase = rawPhase < 0 ? rawPhase + 1 : rawPhase;
    const alpha = Math.sin(phase * Math.PI) * 0.42;
    if (alpha <= 0.04) continue;
    const turn = dirToTurnRad(item.dir ?? 'down');
    const cos = Math.cos(turn);
    const sin = Math.sin(turn);
    // Voxel mug sits at (47, 18, 22) inside 60x30 desk stack -> local offset (+17, +3)
    const wx = (item.x + item.w / 2) * TILE_SIZE + 17 * cos - 3 * sin;
    const wy = (item.y + item.h / 2) * TILE_SIZE + 17 * sin + 3 * cos;
    const rise = phase * 11;
    const sway = Math.sin(now * 0.0028 + seed) * (1.2 + phase * 1.4) * zoom;
    const pos = projectWorld(wx, wy, 23 + rise, camera, width, height);
    if (pos.sx < -20 || pos.sx > width + 20 || pos.sy < -20 || pos.sy > height + 20) continue;
    const sz = Math.max(1, Math.round((phase < 0.5 ? 1.5 : 2) * zoom));
    ctx.fillStyle = `rgba(248, 250, 252, ${alpha})`;
    ctx.fillRect(Math.round(pos.sx + sway - sz * 0.5), Math.round(pos.sy), sz, sz);
  }
}

function drawRailingStringLights2D(
  ctx: CanvasRenderingContext2D,
  layout: OfficeLayout,
  isNight: boolean,
  now: number,
  minTx: number,
  maxTx: number,
  minTy: number,
  maxTy: number
): void {
  for (let ty = minTy; ty <= maxTy; ty++) {
    const row = layout.tiles[ty];
    if (!row) continue;
    for (let tx = minTx; tx <= maxTx; tx++) {
      const tile = row[tx];
      if (tile !== 'railing' && tile !== 'railing_v') continue;
      const mask = getAutoWallMask(layout, tx, ty, tile);
      const hasH = (mask & 2) !== 0 || (mask & 8) !== 0;
      const hasV = (mask & 1) !== 0 || (mask & 4) !== 0;
      const ox = tx * TILE_SIZE;
      const oy = ty * TILE_SIZE;

      if (hasH && hasV) {
        const twinkle = 0.8 + 0.2 * Math.sin(now * 0.0024 + tx * 3.1 + ty * 2.3);
        drawLayeredFairyBulb(ctx, ox + 15, oy + 9, 2.5, (tx + ty) % 3 === 0, twinkle, isNight);
      } else if (hasV) {
        const tw0 = 0.8 + 0.2 * Math.sin(now * 0.0024 + tx * 3.1 + ty * 2.3);
        const tw1 = 0.8 + 0.2 * Math.sin(now * 0.0024 + tx * 3.1 + ty * 2.3 + 1.7);
        drawLayeredFairyBulb(ctx, ox + 14, oy + 8, 2.4, (tx + ty * 2) % 3 === 0, tw0, isNight);
        drawLayeredFairyBulb(ctx, ox + 14, oy + 24, 2.4, (tx + ty * 2 + 1) % 3 === 0, tw1, isNight);
      } else {
        const tw0 = 0.8 + 0.2 * Math.sin(now * 0.0024 + tx * 3.1 + ty * 2.3);
        const tw1 = 0.8 + 0.2 * Math.sin(now * 0.0024 + tx * 3.1 + ty * 2.3 + 1.7);
        drawLayeredFairyBulb(ctx, ox + 8, oy + 9, 2.4, (tx * 2 + ty) % 3 === 0, tw0, isNight);
        drawLayeredFairyBulb(ctx, ox + 24, oy + 9, 2.4, (tx * 2 + ty + 1) % 3 === 0, tw1, isNight);
      }
    }
  }
}

function drawRailingStringLights25D(
  ctx: CanvasRenderingContext2D,
  layout: OfficeLayout,
  isNight: boolean,
  now: number,
  camera: CameraState,
  width: number,
  height: number,
  zoom: number
): void {
  const r = 2.4 * zoom;
  for (let ty = 0; ty < layout.height; ty++) {
    const row = layout.tiles[ty];
    if (!row) continue;
    for (let tx = 0; tx < layout.width; tx++) {
      const tile = row[tx];
      if (tile !== 'railing' && tile !== 'railing_v') continue;
      const mask = getAutoWallMask(layout, tx, ty, tile);
      const hasH = (mask & 2) !== 0 || (mask & 8) !== 0;
      const hasV = (mask & 1) !== 0 || (mask & 4) !== 0;
      const ox = tx * TILE_SIZE;
      const oy = ty * TILE_SIZE;

      if (hasH && hasV) {
        const p = projectWorld(ox + 16, oy + 16, 22, camera, width, height);
        if (p.sx >= -16 && p.sx <= width + 16 && p.sy >= -16 && p.sy <= height + 16) {
          const twinkle = 0.8 + 0.2 * Math.sin(now * 0.0024 + tx * 3.1 + ty * 2.3);
          drawLayeredFairyBulb(ctx, p.sx, p.sy, r, (tx + ty) % 3 === 0, twinkle, isNight);
        }
      } else if (hasV) {
        const p0 = projectWorld(ox + 16, oy + 8, 22, camera, width, height);
        if (p0.sx >= -16 && p0.sx <= width + 16 && p0.sy >= -16 && p0.sy <= height + 16) {
          const tw0 = 0.8 + 0.2 * Math.sin(now * 0.0024 + tx * 3.1 + ty * 2.3);
          drawLayeredFairyBulb(ctx, p0.sx, p0.sy, r, (tx + ty * 2) % 3 === 0, tw0, isNight);
        }
        const p1 = projectWorld(ox + 16, oy + 24, 22, camera, width, height);
        if (p1.sx >= -16 && p1.sx <= width + 16 && p1.sy >= -16 && p1.sy <= height + 16) {
          const tw1 = 0.8 + 0.2 * Math.sin(now * 0.0024 + tx * 3.1 + ty * 2.3 + 1.7);
          drawLayeredFairyBulb(ctx, p1.sx, p1.sy, r, (tx + ty * 2 + 1) % 3 === 0, tw1, isNight);
        }
      } else {
        const p0 = projectWorld(ox + 8, oy + 16, 22, camera, width, height);
        if (p0.sx >= -16 && p0.sx <= width + 16 && p0.sy >= -16 && p0.sy <= height + 16) {
          const tw0 = 0.8 + 0.2 * Math.sin(now * 0.0024 + tx * 3.1 + ty * 2.3);
          drawLayeredFairyBulb(ctx, p0.sx, p0.sy, r, (tx * 2 + ty) % 3 === 0, tw0, isNight);
        }
        const p1 = projectWorld(ox + 24, oy + 16, 22, camera, width, height);
        if (p1.sx >= -16 && p1.sx <= width + 16 && p1.sy >= -16 && p1.sy <= height + 16) {
          const tw1 = 0.8 + 0.2 * Math.sin(now * 0.0024 + tx * 3.1 + ty * 2.3 + 1.7);
          drawLayeredFairyBulb(ctx, p1.sx, p1.sy, r, (tx * 2 + ty + 1) % 3 === 0, tw1, isNight);
        }
      }
    }
  }
}

function getPropSwingAngle(
  propImpulses: Record<string, { startedAt: number; power: number }> | undefined,
  itemId: string,
  now: number
): number {
  const impulse = propImpulses?.[itemId];
  if (!impulse) return 0;
  const t = now - impulse.startedAt;
  if (t < 0 || t >= 1800) return 0;
  return Math.sin(t * 0.015) * Math.exp(-t * 0.0028) * 0.24 * impulse.power;
}

function drawRainOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  hasVoid: boolean,
  rainIntensity: number,
  now: number
): void {
  const intensity = rainIntensity > 1 ? 1 : rainIntensity < 0 ? 0 : rainIntensity;
  if (intensity <= 0.01) return;

  const maxCount = hasVoid ? 90 : 60;
  const count = Math.max(1, Math.round(maxCount * intensity));
  const spanW = width + 120;
  const spanH = height + 80;

  ctx.save();
  ctx.lineCap = 'square';

  // Far subtle rain layer
  ctx.strokeStyle = hasVoid
    ? `rgba(186, 230, 253, ${0.14 + intensity * 0.22})`
    : `rgba(186, 230, 253, ${0.10 + intensity * 0.16})`;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let i = 0; i < count; i += 2) {
    const h1 = ((i * 73 + 19) * 2654435761) >>> 0;
    const h2 = ((i * 41 + 97) * 2246822519) >>> 0;
    const speed = hasVoid ? 0.34 + (h1 % 100) * 0.0012 : 0.24 + (h1 % 100) * 0.0009;
    const len = hasVoid ? 12 + (h2 % 8) : 9 + (h2 % 6);
    const slant = len * 0.32;
    const baseX = (h1 % spanW) - 60;
    const baseY = h2 % spanH;
    const travel = (now * speed) % spanH;
    const y = ((baseY + travel) % spanH) - 40;
    const x = (((baseX + (now * speed * 0.32) % spanW) % spanW) + spanW) % spanW - 60;
    ctx.moveTo(x, y);
    ctx.lineTo(x + slant, y + len);
  }
  ctx.stroke();

  // Near crisp rain layer
  ctx.strokeStyle = hasVoid
    ? `rgba(224, 242, 254, ${0.22 + intensity * 0.32})`
    : `rgba(224, 242, 254, ${0.15 + intensity * 0.20})`;
  ctx.lineWidth = hasVoid ? 1.25 : 1;
  ctx.beginPath();
  for (let i = 1; i < count; i += 2) {
    const h1 = ((i * 113 + 31) * 2654435761) >>> 0;
    const h2 = ((i * 59 + 17) * 2246822519) >>> 0;
    const speed = hasVoid ? 0.46 + (h1 % 100) * 0.0016 : 0.31 + (h1 % 100) * 0.0011;
    const len = hasVoid ? 16 + (h2 % 10) : 11 + (h2 % 7);
    const slant = len * 0.34;
    const baseX = (h1 % spanW) - 60;
    const baseY = h2 % spanH;
    const travel = (now * speed) % spanH;
    const y = ((baseY + travel) % spanH) - 40;
    const x = (((baseX + (now * speed * 0.34) % spanW) % spanW) + spanW) % spanW - 60;
    ctx.moveTo(x, y);
    ctx.lineTo(x + slant, y + len);
  }
  ctx.stroke();

  // Subtle splash ticks on open-air rooftop floors
  if (hasVoid) {
    const splashCount = Math.max(4, Math.round(14 * intensity));
    ctx.fillStyle = `rgba(224, 242, 254, ${0.26 + intensity * 0.28})`;
    for (let i = 0; i < splashCount; i++) {
      const cycle = ((now * 0.0018 + i * 0.37) % 1 + 1) % 1;
      if (cycle > 0.34) continue;
      const life = 1 - cycle / 0.34;
      const seed = Math.floor(now * 0.0018 + i * 0.37);
      const sx = Math.abs((seed * 197 + i * 313 + 71) * 2654435761) % Math.max(1, width - 40) + 20;
      const sy = Math.abs((seed * 251 + i * 167 + 43) * 2246822519) % Math.max(1, height - 40) + 20;
      const spread = (1 - life) * 5 + 1;
      ctx.globalAlpha = life * 0.65;
      ctx.fillRect(Math.round(sx - spread), Math.round(sy), 2, 1);
      ctx.fillRect(Math.round(sx + spread - 1), Math.round(sy), 2, 1);
      ctx.fillRect(Math.round(sx), Math.round(sy - spread * 0.6), 1, 1);
    }
    ctx.globalAlpha = 1;
  }

  ctx.restore();
}

function drawNightFirefliesOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  now: number
): void {
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  for (let i = 0; i < 18; i++) {
    const h1 = ((i * 89 + 23) * 2654435761) >>> 0;
    const h2 = ((i * 53 + 71) * 2246822519) >>> 0;
    let bx = (h1 % 1000) / 1000;
    let by = (h2 % 1000) / 1000;

    // Bias ~12 fireflies toward the rooftop void/skyline perimeter
    if (i < 12) {
      const band = i % 4;
      if (band === 0) {
        by = 0.08 + by * 0.22;
      } else if (band === 1) {
        bx = 0.03 + bx * 0.21;
      } else if (band === 2) {
        bx = 0.76 + bx * 0.21;
      } else {
        by = 0.74 + by * 0.2;
      }
    }

    const driftX = Math.sin(now * (0.00045 + (i % 5) * 0.00009) + i * 2.13) * (18 + (i % 4) * 6);
    const driftY = Math.cos(now * (0.00062 + (i % 4) * 0.00011) + i * 1.71) * (12 + (i % 3) * 5);
    const fx = Math.round(bx * width + driftX);
    const fy = Math.round(by * height + driftY);
    if (fx < -12 || fx > width + 12 || fy < -12 || fy > height + 12) continue;

    const wave = 0.5 + 0.5 * Math.sin(now * (0.0016 + (i % 6) * 0.0003) + i * 2.7);
    const pulse = 0.18 + 0.82 * wave * wave;
    const isLime = i % 2 === 1;

    ctx.globalAlpha = pulse * 0.28;
    ctx.fillStyle = isLime ? '#bef264' : '#fde68a';
    ctx.fillRect(fx - 3, fy - 3, 8, 8);

    ctx.globalAlpha = pulse * 0.95;
    ctx.fillStyle = isLime ? '#bef264' : '#fde68a';
    ctx.fillRect(fx, fy, 2, 2);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

const STICKY_LIGHT_PALETTE = {
  ink: '#1e293b',
  border: 'rgba(15, 23, 42, 0.28)',
  pin: '#e11d48',
};
const STICKY_DARK_PALETTE = {
  ink: '#f8fafc',
  border: 'rgba(255, 255, 255, 0.34)',
  pin: '#fde047',
};

function getStickyNotePalette(hex: string): { ink: string; border: string; pin: string } {
  const raw = hex.trim();
  let r = 254;
  let g = 240;
  let b = 138;
  if (raw.startsWith('#')) {
    const body = raw.slice(1);
    if (body.length === 3) {
      r = parseInt(body[0] + body[0], 16);
      g = parseInt(body[1] + body[1], 16);
      b = parseInt(body[2] + body[2], 16);
    } else if (body.length >= 6) {
      r = parseInt(body.slice(0, 2), 16);
      g = parseInt(body.slice(2, 4), 16);
      b = parseInt(body.slice(4, 6), 16);
    }
  }
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    return STICKY_LIGHT_PALETTE;
  }
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.58 ? STICKY_LIGHT_PALETTE : STICKY_DARK_PALETTE;
}

function drawBreezeButterfliesOverlay(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  lighting: LightingMode,
  now: number
): void {
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  const isEvening = lighting === 'evening';
  for (let i = 0; i < 6; i++) {
    const h1 = ((i * 101 + 37) * 2654435761) >>> 0;
    const h2 = ((i * 67 + 19) * 2246822519) >>> 0;
    let bx = (h1 % 1000) / 1000;
    let by = (h2 % 1000) / 1000;

    // Bias butterflies around the open rooftop void/skyline perimeter
    const band = i % 4;
    if (band === 0) {
      by = 0.08 + by * 0.18;
    } else if (band === 1) {
      bx = 0.04 + bx * 0.16;
    } else if (band === 2) {
      bx = 0.80 + bx * 0.16;
    } else {
      by = 0.74 + by * 0.18;
    }

    const driftX =
      Math.sin(now * (0.00055 + (i % 3) * 0.00014) + i * 2.4) * (24 + (i % 3) * 8);
    const driftY =
      Math.cos(now * (0.00085 + (i % 4) * 0.00012) + i * 1.9) * (12 + (i % 2) * 6) +
      Math.sin(now * 0.0028 + i * 1.3) * 3;
    const fx = Math.round(bx * width + driftX);
    const fy = Math.round(by * height + driftY);
    if (fx < -12 || fx > width + 12 || fy < -12 || fy > height + 12) continue;

    const wingOpen = Math.abs(Math.sin(now * (0.0095 + (i % 3) * 0.0018) + i * 1.7)) > 0.36;
    const wingCol = isEvening
      ? i % 3 === 0
        ? '#fde68a'
        : i % 3 === 1
        ? '#e9d5ff'
        : '#fecaca'
      : i % 3 === 0
      ? '#fef3c7'
      : i % 3 === 1
      ? '#bae6fd'
      : '#fed7aa';

    ctx.globalAlpha = isEvening ? 0.82 : 0.9;
    ctx.fillStyle = wingCol;
    if (wingOpen) {
      ctx.fillRect(fx - 2, fy - 1, 2, 2);
      ctx.fillRect(fx + 1, fy - 1, 2, 2);
    } else {
      ctx.fillRect(fx - 1, fy - 2, 1, 2);
      ctx.fillRect(fx + 1, fy - 2, 1, 2);
    }
    ctx.fillStyle = isEvening ? '#4c1d95' : '#334155';
    ctx.fillRect(fx, fy - 1, 1, 3);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
}

function drawJukeboxEq2D(
  ctx: CanvasRenderingContext2D,
  drawOriginX: number,
  drawOriginY: number,
  itemSeed: number,
  playing: boolean,
  now: number
): void {
  // Inner dark screen recess inside jukebox sprite (x: 10..22, y: 8..16)
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(drawOriginX + 10, drawOriginY + 8, 12, 8);

  for (let b = 0; b < 5; b++) {
    const bx = drawOriginX + 11 + b * 2;
    if (!playing) {
      ctx.fillStyle = '#475569';
      ctx.fillRect(bx, drawOriginY + 14, 1, 1);
      continue;
    }
    const hNorm =
      0.22 +
      0.78 *
        (0.5 +
          0.5 *
            Math.sin(now * (0.0085 + b * 0.0018) + b * 1.45 + itemSeed * 0.7) *
            (0.65 + 0.35 * Math.cos(now * 0.0052 + b * 0.9)));
    const rows = Math.max(1, Math.min(7, Math.round(hNorm * 7)));
    for (let r = 0; r < rows; r++) {
      ctx.fillStyle = r < 2 ? '#38bdf8' : r < 5 ? '#f472b6' : '#facc15';
      ctx.fillRect(bx, drawOriginY + 14 - r, 1, 1);
    }
  }
}

function drawJukeboxEq25D(
  ctx: CanvasRenderingContext2D,
  wx: number,
  wy: number,
  furnTurn: number,
  itemSeed: number,
  playing: boolean,
  now: number,
  camera: CameraState,
  width: number,
  height: number,
  zoom: number
): void {
  // Front panel faces local +Y; cull when edge-on or rotated away from camera
  if (Math.cos(camera.yaw + furnTurn) <= 0.1) return;

  const cosT = Math.cos(furnTurn);
  const sinT = Math.sin(furnTurn);
  const toPanelWorld = (lx: number, ly: number) => ({
    x: wx + lx * cosT - ly * sinT,
    y: wy + lx * sinT + ly * cosT,
  });

  const pL = toPanelWorld(-6, 12.6);
  const pR = toPanelWorld(6, 12.6);
  const bl = projectWorld(pL.x, pL.y, 19, camera, width, height);
  const br = projectWorld(pR.x, pR.y, 19, camera, width, height);
  const tr = projectWorld(pR.x, pR.y, 27, camera, width, height);
  const tl = projectWorld(pL.x, pL.y, 27, camera, width, height);

  ctx.save();
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.moveTo(bl.sx, bl.sy);
  ctx.lineTo(br.sx, br.sy);
  ctx.lineTo(tr.sx, tr.sy);
  ctx.lineTo(tl.sx, tl.sy);
  ctx.closePath();
  ctx.fill();

  const barW = Math.max(1.5, Math.round(1.45 * zoom));
  for (let b = 0; b < 5; b++) {
    const lx = -4.2 + b * 2.1;
    const bp = toPanelWorld(lx, 12.8);
    if (!playing) {
      const dot = projectWorld(bp.x, bp.y, 20.5, camera, width, height);
      ctx.fillStyle = '#475569';
      ctx.fillRect(Math.round(dot.sx - barW / 2), Math.round(dot.sy), barW, Math.max(1.5, Math.round(zoom)));
      continue;
    }
    const hNorm =
      0.22 +
      0.78 *
        (0.5 +
          0.5 *
            Math.sin(now * (0.0085 + b * 0.0018) + b * 1.45 + itemSeed * 0.7) *
            (0.65 + 0.35 * Math.cos(now * 0.0052 + b * 0.9)));
    const segs = Math.max(1, Math.min(5, Math.round(hNorm * 5)));
    for (let s = 0; s < segs; s++) {
      const pt = projectWorld(bp.x, bp.y, 20.1 + s * 1.45, camera, width, height);
      ctx.fillStyle = s < 2 ? '#38bdf8' : s < 4 ? '#f472b6' : '#facc15';
      ctx.fillRect(
        Math.round(pt.sx - barW / 2),
        Math.round(pt.sy - Math.max(1, Math.round(zoom))),
        barW,
        Math.max(1.5, Math.round(1.15 * zoom))
      );
    }
  }
  ctx.restore();
}

function drawSwingingPunchingBag25D(
  ctx: CanvasRenderingContext2D,
  stack: SpriteStack,
  wx: number,
  wy: number,
  turnRad: number,
  swingAngle: number,
  cam: CameraState,
  viewW: number,
  viewH: number
): void {
  const scale = getZoomScale(cam);
  const basePos = projectWorld(wx, wy, 0, cam, viewW, viewH);
  const angle = cam.yaw + turnRad;
  const hw = stack.w / 2;
  const hd = stack.d / 2;
  const mastSplitX = 19; // Bag & chain occupy x: 0..18, rear mast occupies x: 19..25

  // Soft grounded shadow ellipse
  ctx.save();
  ctx.translate(basePos.sx, basePos.sy);
  ctx.scale(1, cam.squash);
  ctx.rotate(angle);
  ctx.fillStyle = 'rgba(10, 15, 28, 0.24)';
  ctx.beginPath();
  ctx.ellipse(0, 0, stack.w * 0.52 * scale, stack.d * 0.52 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const cosT = Math.cos(turnRad);
  const sinT = Math.sin(turnRad);
  const maxSlice = stack.slices.length;
  const pivotZ = 38;
  const bagSin = Math.sin(swingAngle);
  const bagCos = Math.cos(swingAngle);

  for (let iz = 0; iz < maxSlice; iz++) {
    const slice = stack.slices[iz] as CanvasImageSource;
    if (iz < 10 || iz >= pivotZ) {
      // Stationary base, lower mast, and overhead hanger arm
      const liftPx = Math.round(iz * cam.spacing * scale);
      ctx.save();
      ctx.translate(Math.round(basePos.sx), Math.round(basePos.sy - liftPx));
      ctx.scale(scale, scale * cam.squash);
      ctx.rotate(angle);
      ctx.drawImage(slice, -hw, -hd);
      ctx.restore();
      continue;
    }

    const arm = pivotZ - iz;
    const swayLocalX = bagSin * arm * 0.95;
    const liftZ = (1 - bagCos) * arm;
    const bagWx = wx + swayLocalX * cosT;
    const bagWy = wy + swayLocalX * sinT;
    const mastWx = wx + 8 * cosT;
    const mastWy = wy + 8 * sinT;
    const bagPos = projectWorld(bagWx, bagWy, iz + liftZ, cam, viewW, viewH);
    const mastDepth = projectWorld(mastWx, mastWy, iz, cam, viewW, viewH).depth;
    const mastLiftPx = Math.round(iz * cam.spacing * scale);

    const drawMastSlice = () => {
      ctx.save();
      ctx.translate(Math.round(basePos.sx), Math.round(basePos.sy - mastLiftPx));
      ctx.scale(scale, scale * cam.squash);
      ctx.rotate(angle);
      ctx.drawImage(slice, mastSplitX, 0, stack.w - mastSplitX, stack.d, mastSplitX - hw, -hd, stack.w - mastSplitX, stack.d);
      ctx.restore();
    };
    const drawBagSlice = () => {
      ctx.save();
      ctx.translate(Math.round(bagPos.sx), Math.round(bagPos.sy));
      ctx.scale(scale, scale * cam.squash);
      ctx.rotate(angle);
      ctx.drawImage(slice, 0, 0, mastSplitX, stack.d, -hw, -hd, mastSplitX, stack.d);
      ctx.restore();
    };

    if (mastDepth <= bagPos.depth) {
      drawMastSlice();
      drawBagSlice();
    } else {
      drawBagSlice();
      drawMastSlice();
    }
  }
}

function renderClassic2D(
  input: RenderSceneInput & {
    zoom: number;
    layers: EditorLayerVisibility;
    assignmentByDesk: Map<string, DeskAssignment>;
    deskOccupied: Map<string, boolean>;
    furnitureById: Map<string, FurnitureItem>;
    hasVoid: boolean;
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
    layers,
    assignmentByDesk,
    deskOccupied,
    furnitureById,
    hasVoid,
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

  for (let ty = minTy; ty <= maxTy; ty++) {
    const row = layout.tiles[ty];
    if (!row) continue;
    for (let tx = minTx; tx <= maxTx; tx++) {
      const tile = row[tx];
      if (tile === 'floor_void') continue;
      const isWall = isWallLayerTile(tile);
      if (isWall) {
        if (layers.floor && (tile === 'railing' || tile === 'railing_v')) {
          const baseKey = sampleAdjacentFloorTile(layout, tx, ty, 'floor_rooftop_deck');
          const baseSpr = atlas.tiles[baseKey] ?? atlas.tiles.floor_rooftop_deck;
          ctx.drawImage(baseSpr as CanvasImageSource, tx * TILE_SIZE, ty * TILE_SIZE);
        } else if (
          layers.floor &&
          tile !== 'wall_top' &&
          tile !== 'wall_arcade'
        ) {
          ctx.drawImage(atlas.tiles.floor_check as CanvasImageSource, tx * TILE_SIZE, ty * TILE_SIZE);
        }
        if (!layers.walls) continue;
      } else if (!layers.floor) {
        continue;
      }
      const autoFam = getAutoWallFamily(tile);
      const sprite =
        autoFam === 'railing'
          ? getAutoRailingSprite2D(getAutoWallMask(layout, tx, ty, tile))
          : autoFam
          ? getAutoWallSprite(autoFam, getAutoWallMask(layout, tx, ty, tile))
          : atlas.tiles[tile] ?? atlas.tiles.floor_check;
      ctx.drawImage(sprite as CanvasImageSource, tx * TILE_SIZE, ty * TILE_SIZE);
    }
  }

  // Cross-type wall face bridges (drawn after base tiles so they sit flush on neighbor wall faces)
  if (layers.walls) {
    for (let ty = minTy; ty <= maxTy; ty++) {
      const row = layout.tiles[ty];
      if (!row) continue;
      for (let tx = minTx; tx <= maxTx; tx++) {
        const tile = row[tx];
        const fam = getAutoWallFamily(tile);
        if (
          fam !== 'glass' &&
          fam !== 'divider_blue' &&
          fam !== 'divider_amber' &&
          fam !== 'railing'
        ) {
          continue;
        }
        const bMask = getWallFaceBridgeMask(layout, tx, ty, tile);
        if (bMask === 0) continue;

        const ox = tx * TILE_SIZE;
        const oy = ty * TILE_SIZE;
        const cOuter =
          fam === 'glass' || fam === 'railing'
            ? '#334155'
            : fam === 'divider_blue'
            ? '#1e40af'
            : '#b45309';
        const cMid =
          fam === 'glass' || fam === 'railing'
            ? '#7dd3fc'
            : fam === 'divider_blue'
            ? '#3b82f6'
            : '#f59e0b';
        const cHi =
          fam === 'glass'
            ? '#bae6fd'
            : fam === 'railing'
            ? '#e2e8f0'
            : fam === 'divider_blue'
            ? '#60a5fa'
            : '#fcd34d';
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
  }

  if (layers.rugs) {
    for (const item of layout.furniture) {
      if (isFloorMatItem(item.type)) {
        const spr = getFloorMatSprite(atlas, item);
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
          const rug = getDeskRugRect(item);
          ctx.fillStyle = custom.rugColor;
          ctx.globalAlpha = 0.48;
          ctx.fillRect(rug.x, rug.y, rug.w, rug.h);
          ctx.globalAlpha = 1;
        }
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
    if (hoveredItem.type === 'chair') {
      const anchor = getChairSeatAnchor(hoveredItem, layout);
      ctx.strokeRect(
        Math.round(anchor.x - TILE_SIZE / 2) + 0.5,
        Math.round(anchor.y - TILE_SIZE / 2) + 0.5,
        TILE_SIZE - 1,
        TILE_SIZE - 1
      );
    } else {
      ctx.strokeRect(
        hoveredItem.x * TILE_SIZE + 0.5,
        hoveredItem.y * TILE_SIZE + 0.5,
        hoveredItem.w * TILE_SIZE - 1,
        hoveredItem.h * TILE_SIZE - 1
      );
    }
  }

  if (editorPreview?.active) {
    if (editorPreview.showGrid !== false) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
      ctx.lineWidth = 1;
      const startX = minTx * TILE_SIZE;
      const endX = (maxTx + 1) * TILE_SIZE;
      const startY = minTy * TILE_SIZE;
      const endY = (maxTy + 1) * TILE_SIZE;
      ctx.beginPath();
      for (let tx = minTx; tx <= maxTx + 1; tx++) {
        const x = tx * TILE_SIZE + 0.5;
        ctx.moveTo(x, startY);
        ctx.lineTo(x, endY);
      }
      for (let ty = minTy; ty <= maxTy + 1; ty++) {
        const y = ty * TILE_SIZE + 0.5;
        ctx.moveTo(startX, y);
        ctx.lineTo(endX, y);
      }
      ctx.stroke();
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

    if (editorPreview.showSpawn) {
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
      } else if (pType === 'spark_pet') {
        drawPetBillboard(ctx, getOfficePetSpriteSet().frames[`${pDir}_idle`], px + pw / 2, py + ph / 2, 1, 0);
      } else if (pType === 'pullup_rig' && (pDir === 'left' || pDir === 'right')) {
        drawPullupRigSide2D(ctx, px, py, pDir);
      } else {
        const spr = atlas.furniture[pType];
        if (spr) {
          const spec = FURNITURE_SPECS[pType];
          const cw = spec.w * TILE_SIZE;
          const ch = spec.h * TILE_SIZE;
          const topOff = getCanonicalTopOffset(pType);
          ctx.translate(Math.round(px + pw / 2), Math.round(py + ph / 2));
          if (pType === 'punching_bag' && pDir === 'right') {
            ctx.scale(-1, 1);
          } else if (
            pType !== 'atrium_tree' &&
            pType !== 'stairs_up' &&
            pType !== 'stairs_down' &&
            pType !== 'elevator' &&
            pType !== 'patio_umbrella' &&
            pType !== 'punching_bag' &&
            pType !== 'pullup_rig'
          ) {
            ctx.rotate(dirToTurnRad(pDir));
          }
          const ox = Math.round(-cw / 2);
          const oy = Math.round(-ch / 2 + topOff);
          ctx.drawImage(spr as CanvasImageSource, ox, oy);
        }
      }
      ctx.restore();
    }

    ctx.strokeStyle = editorPreview.valid === false ? '#ef4444' : '#60a5fa';
    ctx.lineWidth = editorPreview.stampLabel ? 2 : 1;
    ctx.strokeRect(px + 0.5, py + 0.5, pw - 1, ph - 1);
    ctx.lineWidth = 1;
    if (editorPreview.stampLabel) {
      ctx.save();
      ctx.font = 'bold 9px ui-monospace, SFMono-Regular, Menlo, monospace';
      const labelText = editorPreview.stampLabel;
      const lw = Math.min(Math.max(pw - 8, 90), ctx.measureText(labelText).width + 12);
      const lx = px + pw / 2 - lw / 2;
      const ly = py + ph / 2 - 9;
      ctx.fillStyle =
        editorPreview.valid === false
          ? 'rgba(69, 10, 10, 0.92)'
          : 'rgba(11, 16, 27, 0.9)';
      ctx.fillRect(lx, ly, lw, 18);
      ctx.strokeStyle = editorPreview.valid === false ? '#ef4444' : '#60a5fa';
      ctx.strokeRect(lx + 0.5, ly + 0.5, lw - 1, 17);
      ctx.fillStyle = editorPreview.valid === false ? '#fecaca' : '#e0f2fe';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(labelText, px + pw / 2, py + ph / 2);
      ctx.restore();
    }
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

  for (const item of layers.furniture ? layout.furniture : []) {
    if (isFloorMatItem(item.type)) continue;

    if (item.type === 'spark_pet') {
      const pose = editorPreview?.active ? { item, bob: 0, pose: 'idle' as const } : getRoamingPetPose(layout, item, Date.now());
      const petX = (pose.item.x + 0.5) * TILE_SIZE;
      const petY = (pose.item.y + 0.5) * TILE_SIZE;
      const sprite = getOfficePetSpriteSet().frames[`${pose.item.dir ?? 'down'}_${pose.pose}`];
      entities.push({
        sortY: petY,
        subLayer: 2,
        draw: (c) => drawPetBillboard(c, sprite, petX, petY, 1, pose.bob),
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
        if (item.type === 'pullup_rig' && (itemDir === 'left' || itemDir === 'right')) {
          drawPullupRigSide2D(c, item.x * TILE_SIZE, item.y * TILE_SIZE, itemDir);
          return;
        }
        const mirrorBag = item.type === 'punching_bag' && itemDir === 'right';
        const rotated =
          itemDir !== 'down' &&
          item.type !== 'atrium_tree' &&
          item.type !== 'stairs_up' &&
          item.type !== 'stairs_down' &&
          item.type !== 'elevator' &&
          item.type !== 'patio_umbrella' &&
          item.type !== 'punching_bag' &&
          item.type !== 'pullup_rig';
        let drawOriginX = dx;
        let drawOriginY = dy;
        if (mirrorBag) {
          const spec = FURNITURE_SPECS[item.type];
          const canonW = spec.w * TILE_SIZE;
          const canonH = spec.h * TILE_SIZE;
          c.save();
          c.translate(
            Math.round((item.x + item.w / 2) * TILE_SIZE),
            Math.round((item.y + item.h / 2) * TILE_SIZE)
          );
          c.scale(-1, 1);
          drawOriginX = Math.round(-canonW / 2);
          drawOriginY = Math.round(-canonH / 2 + getCanonicalTopOffset(item.type));
        } else if (rotated) {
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

        const bagSwing =
          item.type === 'punching_bag'
            ? getPropSwingAngle(input.propImpulses, item.id, now)
            : 0;
        if (item.type === 'punching_bag' && Math.abs(bagSwing) > 0.001) {
          const bagImg = sprite as CanvasImageSource;
          // Stationary overhead arm, rear mast, and floor base stand
          c.drawImage(bagImg, 0, 0, 32, 6, drawOriginX, drawOriginY, 32, 6);
          c.drawImage(bagImg, 22, 6, 10, 30, drawOriginX + 22, drawOriginY + 6, 10, 30);
          c.drawImage(bagImg, 0, 35, 32, 9, drawOriginX, drawOriginY + 35, 32, 9);
          // Pendulum-swung chain & leather heavy bag pivoted from top hanger bracket
          c.save();
          c.translate(drawOriginX + 15, drawOriginY + 6);
          c.rotate(bagSwing);
          c.drawImage(bagImg, 0, 6, 22, 29, -15, 0, 22, 29);
          c.restore();
        } else {
          c.drawImage(sprite as CanvasImageSource, drawOriginX, drawOriginY);
        }

        if (item.type === 'stairs_up' || item.type === 'stairs_down') {
          drawStairsChevronPulse(
            c,
            (item.x + item.w / 2) * TILE_SIZE,
            (item.y + item.h / 2) * TILE_SIZE,
            item.type === 'stairs_up',
            1,
            now
          );
        }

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
            if (isOccupied) {
              const seed = hashItemId(item.id) % 1000;
              const rawPhase = (now * 0.00048 + seed * 0.001) % 1;
              const phase = rawPhase < 0 ? rawPhase + 1 : rawPhase;
              const alpha = Math.sin(phase * Math.PI) * 0.38;
              if (alpha > 0.04) {
                const rise = phase * 10;
                const sway = Math.sin(now * 0.0028 + seed) * (1.2 + phase * 1.4);
                const sz = phase < 0.5 ? 1.5 : 2;
                c.fillStyle = `rgba(248, 250, 252, ${alpha})`;
                c.fillRect(
                  Math.round(drawOriginX + 47.5 + sway - sz * 0.5),
                  Math.round(drawOriginY + 10 - rise),
                  sz,
                  sz
                );
              }
            }
          }
          if (custom?.plushieStyle && custom.plushieStyle !== 'none') {
            const plushSpr = atlas.plushies[custom.plushieStyle];
            if (plushSpr) c.drawImage(plushSpr as CanvasImageSource, drawOriginX + 5, drawOriginY + 12);
          }
          if (custom?.stickyText?.trim()) {
            c.fillStyle = custom.stickyColor || '#fef08a';
            c.fillRect(drawOriginX + 50, drawOriginY + 14, 7, 6);
          }
        }

        if (item.type === 'jukebox') {
          drawJukeboxEq2D(
            c,
            drawOriginX,
            drawOriginY,
            hashItemId(item.id) % 100,
            jukeboxPlaying,
            now
          );
        }

        if (item.type === 'treadmill') {
          const beltScroll = (now * 0.022) % 8;
          for (let i = 0; i < 5; i++) {
            const by = drawOriginY + 23 + ((i * 8 + beltScroll) % 38);
            if (by >= drawOriginY + 22 && by <= drawOriginY + 59) {
              c.fillStyle =
                i % 2 === 0 ? 'rgba(226, 232, 240, 0.24)' : 'rgba(148, 163, 184, 0.18)';
              c.fillRect(drawOriginX + 10, Math.round(by), 12, 1.5);
            }
          }
          const ledPulse =
            0.22 + 0.34 * (0.5 + 0.5 * Math.sin(now * 0.006 + item.x * 1.3 + item.y * 0.7));
          c.fillStyle = `rgba(56, 189, 248, ${ledPulse})`;
          c.fillRect(drawOriginX + 7, drawOriginY + 6, 8, 2);
          c.fillStyle = `rgba(74, 222, 128, ${ledPulse * 1.1})`;
          c.fillRect(drawOriginX + 16, drawOriginY + 6, 4, 2);
          c.fillRect(drawOriginX + 21, drawOriginY + 7, 3, 4);
        }

        if (rotated || mirrorBag) {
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
    const lunge = input.showCombat && now < p.attackAnimUntil ? 4 : 0;
    const lx = lunge ? Math.round(Math.cos(p.attackAngle) * lunge) : 0;
    const ly = lunge ? Math.round(Math.sin(p.attackAngle) * lunge) : 0;
    const drawX = Math.round(p.x - 12 + lx);
    const drawY = Math.round(p.y - (isSit ? 26 : 28) + ly);
    const hitFlash = Boolean(input.showCombat && now < p.hitFlashUntil);
    const spawnProtected = Boolean(input.showCombat && now < p.spawnProtectedUntil);

    let sortY = p.y;
    if (p.sittingChairId) {
      const chair = furnitureById.get(p.sittingChairId);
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
            drawHeldDrinkFx(c, p.heldItem, hx, drawY + 17, 1, hashItemId(p.userId), now);
          }
        }
      },
    });
  }

  if (input.companionPets && input.companionPets.length > 0) {
    const petTintByUser = buildPetTintMap(input.players);
    for (const pet of input.companionPets) {
      const sprite = getCompanionPetSpriteSet(
        pet.species,
        petTintByUser?.get(pet.userId)
      ).frames[`${pet.dir}_${pet.pose}`];
      if (!sprite) continue;
      entities.push({
        sortY: pet.y,
        subLayer: 2,
        draw: (c) => drawCompanionPetBillboard(c, pet, sprite, pet.x, pet.y, 1, now),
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
      const selItems = layout.furniture.filter((f) => selSet.has(f.id));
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
    const target = furnitureById.get(editorPreview.dangerHoverId);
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

  if (layers.collision) {
    ctx.save();
    const drawHatchedCell = (x: number, y: number, w: number, h: number, fill: string, stroke: string) => {
      ctx.fillStyle = fill;
      ctx.fillRect(x, y, w, h);
      ctx.beginPath();
      const step = 8;
      for (let d = -h; d < w + h; d += step) {
        const x1 = Math.max(x, x + d);
        const y1 = y + Math.max(0, -d);
        const x2 = Math.min(x + w, x + d + h);
        const y2 = y + Math.min(h, w - d);
        if (x1 < x2 && y1 < y2) {
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
        }
      }
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    };

    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        if (isBaseTileBlocking(layout, tx, ty)) {
          drawHatchedCell(
            tx * TILE_SIZE,
            ty * TILE_SIZE,
            TILE_SIZE,
            TILE_SIZE,
            'rgba(239, 68, 68, 0.22)',
            'rgba(248, 113, 113, 0.65)'
          );
        }
      }
    }

    for (const item of layout.furniture) {
      const spec = FURNITURE_SPECS[item.type];
      if (!spec || spec.walkable) continue;
      drawHatchedCell(
        item.x * TILE_SIZE,
        item.y * TILE_SIZE,
        item.w * TILE_SIZE,
        item.h * TILE_SIZE,
        'rgba(220, 38, 38, 0.28)',
        'rgba(254, 202, 202, 0.72)'
      );
    }
    ctx.restore();
  }

  for (const pt of particles) {
    const alpha = Math.max(0, pt.life / pt.maxLife);
    ctx.globalAlpha = alpha;
    if ((pt.kind === 'note' || pt.kind === 'heal') && pt.label) {
      ctx.fillStyle = pt.color;
      ctx.font = 'bold 9px monospace';
      ctx.fillText(pt.label, Math.round(pt.x), Math.round(pt.y));
    } else {
      ctx.fillStyle = pt.color;
      const sz = pt.kind === 'spark' || pt.kind === 'web' ? 3 : 2;
      ctx.fillRect(Math.round(pt.x), Math.round(pt.y), sz, sz);
    }
    ctx.globalAlpha = 1;
  }

  for (const slash of input.slashes ?? []) {
    drawCombatSlashAtScreen(ctx, slash, slash.x, slash.y - 10, 1, now, 0, 1);
  }
  for (const proj of input.projectiles ?? []) {
    drawCombatProjectileAtScreen(ctx, proj, proj.x, proj.y - 12, 1, 0);
  }

  if (layers.furniture) {
    drawCoffeeSteam2D(ctx, layout.furniture, now, minTx, maxTx, minTy, maxTy);
  }

  if (lighting === 'day') {
    if (layers.walls) {
      drawWindowSunbeams2D(ctx, layout, 'day', now, minTx, maxTx, minTy, maxTy);
    }
  } else {
    ctx.save();
    ctx.fillStyle = hasVoid
      ? lighting === 'evening'
        ? 'rgba(46, 20, 14, 0.14)'
        : 'rgba(8, 12, 30, 0.34)'
      : lighting === 'evening'
      ? 'rgba(46, 24, 18, 0.24)'
      : 'rgba(10, 14, 34, 0.56)';
    ctx.fillRect(camLeft - 32, camTop - 32, width / zoom + 64, height / zoom + 64);

    if (lighting === 'evening' && layers.walls) {
      drawWindowSunbeams2D(ctx, layout, 'evening', now, minTx, maxTx, minTy, maxTy);
    }

    ctx.globalCompositeOperation = 'lighter';
    if (layers.walls) {
      drawRailingStringLights2D(
        ctx,
        layout,
        lighting === 'night',
        now,
        minTx,
        maxTx,
        minTy,
        maxTy
      );
    }
    const drawGlow = (gx: number, gy: number, r: number, color: string) => {
      const grad = ctx.createRadialGradient(gx, gy, 2, gx, gy, r);
      grad.addColorStop(0, color);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(gx - r, gy - r, r * 2, r * 2);
    };
    const intensity = lighting === 'night' ? 0.34 : 0.16;

    // Subtle neon ambient wash on exposed arcade walls (sparse for smooth FPS)
    for (let ty = minTy; ty <= maxTy; ty++) {
      const row = layout.tiles[ty];
      if (!row) continue;
      for (let tx = minTx; tx <= maxTx; tx++) {
        if (row[tx] !== 'wall_arcade') continue;
        if ((tx + ty) % 3 !== 0) continue;
        const isExposed =
          layout.tiles[ty + 1]?.[tx] !== 'wall_arcade' ||
          layout.tiles[ty]?.[tx + 1] !== 'wall_arcade' ||
          layout.tiles[ty]?.[tx - 1] !== 'wall_arcade';
        if (!isExposed) continue;
        const col =
          (tx + ty) % 2 === 0
            ? `rgba(34, 211, 238, ${intensity * 0.42})`
            : `rgba(232, 121, 249, ${intensity * 0.42})`;
        drawGlow(tx * TILE_SIZE + 16, ty * TILE_SIZE + 20, 48, col);
      }
    }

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
      } else if (item.type === 'arcade_cabinet') {
        const v = item.meta?.variant ?? 'cyber';
        const rgb =
          v === 'retro'
            ? '251, 146, 60'
            : v === 'synth'
            ? '34, 211, 238'
            : v === 'emerald'
            ? '74, 222, 128'
            : '232, 121, 249';
        const pulse = 1 + 0.12 * Math.sin(now * 0.0042 + hashItemId(item.id) * 0.73);
        drawGlow(
          item.x * TILE_SIZE + 16,
          item.y * TILE_SIZE + 12,
          56,
          `rgba(${rgb}, ${intensity * 1.35 * pulse})`
        );
      } else if (item.type === 'elevator') {
        drawGlow(
          (item.x + item.w / 2) * TILE_SIZE,
          item.y * TILE_SIZE + 4,
          52,
          `rgba(56, 189, 248, ${intensity * 0.95})`
        );
      } else if (item.type === 'stairs_up') {
        drawGlow(
          (item.x + item.w / 2) * TILE_SIZE,
          (item.y + item.h / 2) * TILE_SIZE,
          44,
          `rgba(250, 204, 21, ${intensity * 0.55})`
        );
      } else if (item.type === 'stairs_down') {
        drawGlow(
          (item.x + item.w / 2) * TILE_SIZE,
          (item.y + item.h / 2) * TILE_SIZE,
          44,
          `rgba(56, 189, 248, ${intensity * 0.55})`
        );
      } else if (item.type === 'patio_umbrella') {
        drawGlow(
          (item.x + item.w / 2) * TILE_SIZE,
          (item.y + item.h / 2) * TILE_SIZE,
          54,
          `rgba(251, 191, 36, ${intensity * 0.55})`
        );
      } else if (item.type === 'vending_machine') {
        drawGlow(item.x * TILE_SIZE + 16, item.y * TILE_SIZE + 14, 44, `rgba(186, 230, 253, ${intensity * 0.9})`);
        const cx = (item.x + 0.5) * TILE_SIZE;
        const cy = (item.y + 0.5) * TILE_SIZE;
        const turn = dirToTurnRad(item.dir ?? 'down');
        const cos = Math.cos(turn);
        const sin = Math.sin(turn);
        const blink = 0.25 + 0.75 * (Math.sin(now * 0.0042 + hashItemId(item.id) * 0.9) > -0.15 ? 1 : 0);
        // Keypad LED sits at local (+7, -6) and status pixel at (+7, -2)
        ctx.fillStyle = `rgba(74, 222, 128, ${blink})`;
        ctx.fillRect(Math.round(cx + 7 * cos - -6 * sin), Math.round(cy + 7 * sin + -6 * cos), 2, 2);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.85)';
        ctx.fillRect(Math.round(cx + 7 * cos - -2 * sin), Math.round(cy + 7 * sin + -2 * cos), 2, 1);
      } else if (item.type === 'coffee_machine') {
        drawGlow(item.x * TILE_SIZE + 16, item.y * TILE_SIZE + 14, 30, `rgba(251, 191, 36, ${intensity * 0.7})`);
        const cx = (item.x + 0.5) * TILE_SIZE;
        const cy = (item.y + 0.5) * TILE_SIZE;
        const turn = dirToTurnRad(item.dir ?? 'down');
        const cos = Math.cos(turn);
        const sin = Math.sin(turn);
        const blink = 0.25 + 0.75 * (Math.sin(now * 0.0038 + hashItemId(item.id) * 1.1) > -0.2 ? 1 : 0);
        // Red power LED at local (-10, +2), green ready LED at local (+8, +2)
        ctx.fillStyle = `rgba(248, 113, 113, ${blink})`;
        ctx.fillRect(Math.round(cx + -10 * cos - 2 * sin), Math.round(cy + -10 * sin + 2 * cos), 2, 2);
        ctx.fillStyle = `rgba(74, 222, 128, ${blink * 0.95})`;
        ctx.fillRect(Math.round(cx + 8 * cos - 2 * sin), Math.round(cy + 8 * sin + 2 * cos), 2, 2);
      } else if (item.type === 'atrium_tree') {
        drawGlow(
          (item.x + item.w / 2) * TILE_SIZE,
          (item.y + item.h * 0.25) * TILE_SIZE,
          76,
          `rgba(235, 245, 255, ${intensity * 0.95})`
        );
      } else if (item.type === 'treadmill') {
        const d = item.dir ?? 'down';
        const gx =
          d === 'left'
            ? (item.x + item.w - 0.22) * TILE_SIZE
            : d === 'right'
            ? (item.x + 0.22) * TILE_SIZE
            : (item.x + item.w / 2) * TILE_SIZE;
        const gy =
          d === 'up'
            ? (item.y + item.h - 0.22) * TILE_SIZE
            : d === 'down'
            ? (item.y + 0.22) * TILE_SIZE
            : (item.y + item.h / 2) * TILE_SIZE;
        drawGlow(gx, gy, 32, `rgba(56, 189, 248, ${intensity * 0.72})`);
      }
    }

    if (input.companionPets && input.companionPets.length > 0) {
      for (const pet of input.companionPets) {
        if (pet.species !== 'ember_lizard') continue;
        const flicker = 0.88 + 0.12 * Math.sin(now * 0.011 + pet.x * 0.1);
        drawGlow(
          pet.x,
          pet.y - 8 + pet.bob,
          38,
          `rgba(251, 146, 60, ${intensity * 1.15 * flicker})`
        );
        drawGlow(
          pet.x,
          pet.y - 10 + pet.bob,
          18,
          `rgba(253, 224, 71, ${intensity * 0.9 * flicker})`
        );
      }
    }
    ctx.restore();
  }
}

function renderDiorama25D(
  input: RenderSceneInput & {
    zoom: number;
    layers: EditorLayerVisibility;
    assignmentByDesk: Map<string, DeskAssignment>;
    deskOccupied: Map<string, boolean>;
    furnitureById: Map<string, FurnitureItem>;
    seatedChairIds: Set<string>;
    floorEntry: FloorSurfaceCacheEntry;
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
    layers,
    assignmentByDesk,
    deskOccupied,
    furnitureById,
    seatedChairIds,
    floorEntry,
  } = input;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;

  const atlas = getOfficeSpriteAtlas();
  const worldW = layout.width * TILE_SIZE;
  const worldH = layout.height * TILE_SIZE;
  const floorSurface = floorEntry.surface;

  if (layers.floor) {
    const slabDepth = 12;
    for (let s = slabDepth; s >= 1; s -= 2) {
      const p = projectWorld(worldW / 2, worldH / 2, -s, camera, width, height);
      ctx.save();
      ctx.translate(Math.round(p.sx), Math.round(p.sy));
      ctx.scale(zoom, zoom * camera.squash);
      ctx.rotate(camera.yaw);
      if (floorEntry.hasVoid && floorEntry.slabDark && floorEntry.slabLight) {
        const slabImg = s > 6 ? floorEntry.slabDark : floorEntry.slabLight;
        ctx.drawImage(slabImg as CanvasImageSource, -worldW / 2, -worldH / 2);
      } else {
        ctx.fillStyle = s > 6 ? '#1b2130' : '#2b3448';
        ctx.fillRect(-worldW / 2, -worldH / 2, worldW, worldH);
      }
      ctx.restore();
    }
  }

  if (layers.floor || layers.rugs) {
    const floorCenter = projectWorld(worldW / 2, worldH / 2, 0, camera, width, height);
    ctx.save();
    ctx.translate(Math.round(floorCenter.sx), Math.round(floorCenter.sy));
    ctx.scale(zoom, zoom * camera.squash);
    ctx.rotate(camera.yaw);
    if (layers.floor && layers.rugs) {
      ctx.drawImage(floorSurface as CanvasImageSource, -worldW / 2, -worldH / 2);
    } else {
      const ox = -worldW / 2;
      const oy = -worldH / 2;
      if (layers.floor) {
        for (let ty = 0; ty < layout.height; ty++) {
          const row = layout.tiles[ty];
          if (!row) continue;
          for (let tx = 0; tx < layout.width; tx++) {
            const tile = row[tx];
            if (tile === 'floor_void' || tile === 'wall_top' || tile === 'wall_arcade') continue;
            const baseTile =
              tile === 'railing' || tile === 'railing_v'
                ? atlas.tiles[sampleAdjacentFloorTile(layout, tx, ty, 'floor_rooftop_deck')] ??
                  atlas.tiles.floor_rooftop_deck
                : isWallLayerTile(tile)
                ? atlas.tiles.floor_check
                : atlas.tiles[tile] ?? atlas.tiles.floor_check;
            if (baseTile) {
              ctx.drawImage(
                baseTile as CanvasImageSource,
                ox + tx * TILE_SIZE,
                oy + ty * TILE_SIZE
              );
            }
          }
        }
      }
      if (layers.rugs) {
        for (const item of layout.furniture) {
          if (isFloorMatItem(item.type)) {
            const spr = getFloorMatSprite(atlas, item);
            if (!spr) continue;
            const dir = item.dir ?? 'down';
            if (dir === 'down') {
              ctx.drawImage(
                spr as CanvasImageSource,
                ox + item.x * TILE_SIZE,
                oy + item.y * TILE_SIZE
              );
            } else {
              const spec = FURNITURE_SPECS[item.type];
              const cw = spec.w * TILE_SIZE;
              const ch = spec.h * TILE_SIZE;
              ctx.save();
              ctx.translate(
                ox + (item.x + item.w / 2) * TILE_SIZE,
                oy + (item.y + item.h / 2) * TILE_SIZE
              );
              ctx.rotate(dirToTurnRad(dir));
              ctx.drawImage(spr as CanvasImageSource, -cw / 2, -ch / 2);
              ctx.restore();
            }
          }
          if (item.type === 'desk_slot') {
            const custom = deskCustomizations[item.id];
            if (custom && custom.rugColor && custom.rugColor !== 'none') {
              const rug = getDeskRugRect(item);
              ctx.fillStyle = custom.rugColor;
              ctx.globalAlpha = 0.48;
              ctx.fillRect(ox + rug.x, oy + rug.y, rug.w, rug.h);
              ctx.globalAlpha = 1;
            }
          }
        }
      }
    }
    ctx.restore();
  }

  const drawFloorQuad = (
    x0: number,
    y0: number,
    w: number,
    h: number,
    stroke: string,
    fill?: string
  ) => {
    const a = projectWorld(x0, y0, 0, camera, width, height);
    const b = projectWorld(x0 + w, y0, 0, camera, width, height);
    const c = projectWorld(x0 + w, y0 + h, 0, camera, width, height);
    const d = projectWorld(x0, y0 + h, 0, camera, width, height);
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

  if (walkMarker && now < walkMarker.until) {
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.015);
    drawFloorQuad(
      walkMarker.x * TILE_SIZE + 4,
      walkMarker.y * TILE_SIZE + 4,
      TILE_SIZE - 8,
      TILE_SIZE - 8,
      `rgba(96, 165, 250, ${0.5 + pulse * 0.45})`
    );
  }

  if (hoveredItem) {
    if (hoveredItem.type === 'chair') {
      const anchor = getChairSeatAnchor(hoveredItem, layout);
      drawFloorQuad(
        anchor.x - TILE_SIZE / 2,
        anchor.y - TILE_SIZE / 2,
        TILE_SIZE,
        TILE_SIZE,
        'rgba(245, 200, 76, 0.85)',
        'rgba(245, 200, 76, 0.14)'
      );
    } else {
      drawFloorQuad(
        hoveredItem.x * TILE_SIZE,
        hoveredItem.y * TILE_SIZE,
        hoveredItem.w * TILE_SIZE,
        hoveredItem.h * TILE_SIZE,
        'rgba(245, 200, 76, 0.85)',
        'rgba(245, 200, 76, 0.14)'
      );
    }
  }

  interface StackedDrawItem {
    depth: number;
    subLayer: number;
    draw: () => void;
  }

  const stackItems: StackedDrawItem[] = [];
  const cs = Math.cos(camera.yaw);
  const sn = Math.sin(camera.yaw);
  const floorDepth = (wx: number, wy: number) =>
    (wx - camera.x) * sn + (wy - camera.y) * cs;

  const backCutMaxZ = cs < -0.15 ? 16 : undefined;

  if (layers.walls) {
    for (let ty = 0; ty < layout.height; ty++) {
      const row = layout.tiles[ty];
      if (!row) continue;
      for (let tx = 0; tx < layout.width; tx++) {
        const tile = row[tx];
        const autoFam = getAutoWallFamily(tile);
        const st =
          autoFam === 'railing'
            ? getAutoRailingStack25D(getAutoWallMask(layout, tx, ty, tile))
            : autoFam
            ? getAutoWallStack(autoFam, getAutoWallMask(layout, tx, ty, tile))
            : getTileStack(tile);
        if (!st) continue;
        const wx = tx * TILE_SIZE + TILE_SIZE / 2;
        const wy =
          tile === 'wall_front' || tile === 'window'
            ? ty * TILE_SIZE + 12
            : ty * TILE_SIZE + TILE_SIZE / 2;
        const isBackWall =
          ty <= 1 &&
          (tile === 'wall_top' ||
            tile === 'wall_front' ||
            tile === 'window' ||
            tile === 'wall_arcade');
        stackItems.push({
          depth: floorDepth(wx, wy),
          subLayer: 1,
          draw: () =>
            drawSpriteStack(ctx, st, wx, wy, 0, 0, camera, width, height, {
              maxZ: isBackWall ? backCutMaxZ : undefined,
              shadow: tile !== 'wall_top' && tile !== 'wall_arcade',
            }),
        });

        if (
          autoFam === 'glass' ||
          autoFam === 'divider_blue' ||
          autoFam === 'divider_amber' ||
          autoFam === 'railing'
        ) {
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
              const bridgeStack =
                autoFam === 'railing'
                  ? getAutoRailingBridgeStack25D(br.dir)
                  : getWallBridgeStack(autoFam, br.dir);
              stackItems.push({
                depth: floorDepth(br.bx, br.by),
                subLayer: 1,
                draw: () =>
                  drawSpriteStack(ctx, bridgeStack, br.bx, br.by, 0, 0, camera, width, height, {
                    shadow: false,
                  }),
              });
            }
          }
        }
      }
    }
  }

  for (const item of layers.furniture ? layout.furniture : []) {
    if (isFloorMatItem(item.type)) continue;

    if (item.type === 'spark_pet') {
      const pose = input.editorPreview?.active ? { item, bob: 0, pose: 'idle' as const } : getRoamingPetPose(layout, item, Date.now());
      const petX = (pose.item.x + 0.5) * TILE_SIZE;
      const petY = (pose.item.y + 0.5) * TILE_SIZE;
      const screen = projectWorld(petX, petY, 0, camera, width, height);
      const screenDir = projectDirToScreen(pose.item.dir ?? 'down', camera.yaw);
      const sprite = getOfficePetSpriteSet().frames[`${screenDir}_${pose.pose}`];
      stackItems.push({
        depth: floorDepth(petX, petY),
        subLayer: 2,
        draw: () => drawPetBillboard(ctx, sprite, screen.sx, screen.sy, zoom, pose.bob),
      });
      continue;
    }

    const wx = (item.x + item.w / 2) * TILE_SIZE;
    const wy = (item.y + item.h / 2) * TILE_SIZE;

    if (item.type === 'chair') {
      const dir = item.dir ?? 'up';
      const pairedDeskId = item.meta?.pairedDeskId;
      const custom = pairedDeskId ? deskCustomizations[pairedDeskId] : undefined;
      const chairColor = custom?.chairColor ?? DEFAULT_CHAIR_COLOR;
      const stack = getChairStack(chairColor, dir);
      const anchor = getChairSeatAnchor(item, layout);
      const chairDepth = floorDepth(anchor.x, anchor.y);
      const screenDir = projectDirToScreen(dir, camera.yaw);

      if (seatedChairIds.has(item.id) && screenDir === 'up') {
        const backStack = getChairBackOnlyStack(stack);
        stackItems.push({
          depth: chairDepth - 2,
          subLayer: 0,
          draw: () =>
            drawSpriteStack(ctx, stack, anchor.x, anchor.y, 0, 0, camera, width, height, {
              maxZ: 10,
            }),
        });
        stackItems.push({
          depth: chairDepth + 1,
          subLayer: 3,
          draw: () =>
            drawSpriteStack(ctx, backStack, anchor.x, anchor.y, 10, 0, camera, width, height, {
              shadow: false,
            }),
        });
      } else {
        stackItems.push({
          depth: chairDepth - 2,
          subLayer: 0,
          draw: () => drawSpriteStack(ctx, stack, anchor.x, anchor.y, 0, 0, camera, width, height),
        });
      }
      continue;
    }

    if (item.type === 'desk_slot') {
      const custom = deskCustomizations[item.id];
      const lit = Boolean(deskOccupied.get(item.id) || assignmentByDesk.has(item.id));
      const stickyCol = custom?.stickyText?.trim() ? custom.stickyColor || '#fef08a' : undefined;
      const stack = getDeskStack(custom, lit, stickyCol);
      const turn = dirToTurnRad(item.dir ?? 'down');
      stackItems.push({
        depth: floorDepth(wx, wy),
        subLayer: 2,
        draw: () => drawSpriteStack(ctx, stack, wx, wy, 0, turn, camera, width, height),
      });
      continue;
    }

    const lampLit = item.type === 'floor_lamp' ? floorLampStates[item.id] !== false : true;
    const stack = getFurnitureStack(item, { lampLit });
    if (!stack) continue;
    const furnTurn = dirToTurnRad(item.dir ?? 'down');
    stackItems.push({
      depth: floorDepth(wx, wy),
      subLayer: 2,
      draw: () => {
        const bagSwing =
          item.type === 'punching_bag'
            ? getPropSwingAngle(input.propImpulses, item.id, now)
            : 0;
        if (item.type === 'punching_bag' && Math.abs(bagSwing) > 0.001) {
          drawSwingingPunchingBag25D(ctx, stack, wx, wy, furnTurn, bagSwing, camera, width, height);
        } else {
          drawSpriteStack(ctx, stack, wx, wy, 0, furnTurn, camera, width, height);
        }
        if (item.type === 'jukebox') {
          drawJukeboxEq25D(
            ctx,
            wx,
            wy,
            furnTurn,
            hashItemId(item.id) % 100,
            jukeboxPlaying,
            now,
            camera,
            width,
            height,
            zoom
          );
        }
        if (item.type === 'treadmill') {
          const pos = projectWorld(wx, wy, 0, camera, width, height);
          const beltScroll = (now * 0.022) % 8;
          const beltLift = Math.round(7 * camera.spacing * zoom);
          ctx.save();
          ctx.translate(Math.round(pos.sx), Math.round(pos.sy - beltLift));
          ctx.scale(zoom, zoom * camera.squash);
          ctx.rotate(camera.yaw + furnTurn);
          for (let i = 0; i < 5; i++) {
            const ly = -15 + ((i * 8 + beltScroll) % 40);
            ctx.fillStyle =
              i % 2 === 0 ? 'rgba(226, 232, 240, 0.28)' : 'rgba(148, 163, 184, 0.20)';
            ctx.fillRect(-6, ly, 12, 1.4);
          }
          ctx.restore();

          const ledLift = Math.round(29 * camera.spacing * zoom);
          const ledPulse =
            0.26 + 0.36 * (0.5 + 0.5 * Math.sin(now * 0.006 + item.x * 1.3 + item.y * 0.7));
          ctx.save();
          ctx.translate(Math.round(pos.sx), Math.round(pos.sy - ledLift));
          ctx.scale(zoom, zoom * camera.squash);
          ctx.rotate(camera.yaw + furnTurn);
          ctx.fillStyle = `rgba(56, 189, 248, ${ledPulse})`;
          ctx.fillRect(-8, -18, 7, 2);
          ctx.fillStyle = `rgba(74, 222, 128, ${ledPulse * 1.1})`;
          ctx.fillRect(1, -18, 6, 2);
          ctx.restore();
        }
      },
    });
    if (item.type === 'stairs_up' || item.type === 'stairs_down') {
      const isUp = item.type === 'stairs_up';
      const arrowPos = projectWorld(wx, wy, isUp ? 22 : 12, camera, width, height);
      stackItems.push({
        depth: floorDepth(wx, wy),
        subLayer: 3,
        draw: () => drawStairsChevronPulse(ctx, arrowPos.sx, arrowPos.sy, isUp, zoom, now),
      });
    }
  }

  for (const p of players) {
    if (p.isDead) continue;
    const spriteSet = getAvatarSpriteSet(p.avatar);
    const pose = resolveAvatarPose(p, now);
    const heldSpr = p.heldItem !== 'none' ? atlas.heldItems[p.heldItem] ?? null : null;
    const hitFlash = Boolean(input.showCombat && now < p.hitFlashUntil);
    const spawnProtected = Boolean(input.showCombat && now < p.spawnProtectedUntil);
    const lunge = input.showCombat && now < p.attackAnimUntil ? 4 : 0;
    const lx = lunge ? Math.cos(p.attackAngle) * lunge : 0;
    const ly = lunge ? Math.sin(p.attackAngle) * lunge : 0;

    if (p.sittingChairId) {
      const chair = furnitureById.get(p.sittingChairId);
      if (chair) {
        const chairDir = chair.dir ?? 'up';
        const anchor = getChairSeatAnchor(chair, layout);
        const screenDir = projectDirToScreen(chairDir, camera.yaw);
        const sitPose: 'sit1' | 'sit2' = pose === 'sit2' ? 'sit2' : 'sit1';
        const sprite = spriteSet.frames[`${screenDir}_${sitPose}`];
        stackItems.push({
          depth: floorDepth(anchor.x, anchor.y) + 1,
          subLayer: 2,
          draw: () =>
            drawAvatarBillboard(
              ctx,
              sprite,
              heldSpr,
              p.heldItem,
              hashItemId(p.userId),
              screenDir,
              anchor.x + lx,
              anchor.y + ly,
              5,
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
    stackItems.push({
      depth: floorDepth(p.x, p.y) + 1,
      subLayer: 3,
      draw: () =>
        drawAvatarBillboard(
          ctx,
          sprite,
          heldSpr,
          p.heldItem,
          hashItemId(p.userId),
          screenDir,
          p.x + lx,
          p.y + ly,
          0,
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

  if (input.companionPets && input.companionPets.length > 0) {
    const petTintByUser = buildPetTintMap(input.players);
    for (const pet of input.companionPets) {
      const screenDir = projectDirToScreen(pet.dir, camera.yaw);
      const sprite = getCompanionPetSpriteSet(
        pet.species,
        petTintByUser?.get(pet.userId)
      ).frames[`${screenDir}_${pet.pose}`];
      if (!sprite) continue;
      const screen = projectWorld(pet.x, pet.y, 0, camera, width, height);
      stackItems.push({
        depth: floorDepth(pet.x, pet.y) + 1,
        subLayer: 2,
        draw: () =>
          drawCompanionPetBillboard(
            ctx,
            pet,
            sprite,
            screen.sx,
            screen.sy,
            zoom * 1.05,
            now
          ),
      });
    }
  }

  stackItems.sort((a, b) => a.depth - b.depth || a.subLayer - b.subLayer);
  for (let i = 0; i < stackItems.length; i++) {
    stackItems[i].draw();
  }

  if (layers.collision) {
    ctx.save();
    const drawHatchedQuad = (
      x0: number,
      y0: number,
      w: number,
      h: number,
      fill: string,
      stroke: string
    ) => {
      const pA = projectWorld(x0, y0, 1, camera, width, height);
      const pB = projectWorld(x0 + w, y0, 1, camera, width, height);
      const pC = projectWorld(x0 + w, y0 + h, 1, camera, width, height);
      const pD = projectWorld(x0, y0 + h, 1, camera, width, height);

      const minSx = Math.min(pA.sx, pB.sx, pC.sx, pD.sx);
      const maxSx = Math.max(pA.sx, pB.sx, pC.sx, pD.sx);
      const minSy = Math.min(pA.sy, pB.sy, pC.sy, pD.sy);
      const maxSy = Math.max(pA.sy, pB.sy, pC.sy, pD.sy);
      const cullPad = 48;
      if (maxSx < -cullPad || minSx > width + cullPad || maxSy < -cullPad || minSy > height + cullPad) {
        return;
      }

      ctx.beginPath();
      ctx.moveTo(pA.sx, pA.sy);
      ctx.lineTo(pB.sx, pB.sy);
      ctx.lineTo(pC.sx, pC.sy);
      ctx.lineTo(pD.sx, pD.sy);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();

      // Diagonal world-space hatch lines clipped to quad
      ctx.beginPath();
      const step = 10;
      for (let d = -h; d < w + h; d += step) {
        const lx1 = Math.max(0, d);
        const ly1 = Math.max(0, -d);
        const lx2 = Math.min(w, d + h);
        const ly2 = Math.min(h, w - d);
        if (lx1 < lx2 && ly1 < ly2) {
          const s1 = projectWorld(x0 + lx1, y0 + ly1, 1, camera, width, height);
          const s2 = projectWorld(x0 + lx2, y0 + ly2, 1, camera, width, height);
          ctx.moveTo(s1.sx, s1.sy);
          ctx.lineTo(s2.sx, s2.sy);
        }
      }
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(pA.sx, pA.sy);
      ctx.lineTo(pB.sx, pB.sy);
      ctx.lineTo(pC.sx, pC.sy);
      ctx.lineTo(pD.sx, pD.sy);
      ctx.closePath();
      ctx.stroke();
    };

    for (let ty = 0; ty < layout.height; ty++) {
      for (let tx = 0; tx < layout.width; tx++) {
        if (isBaseTileBlocking(layout, tx, ty)) {
          drawHatchedQuad(
            tx * TILE_SIZE,
            ty * TILE_SIZE,
            TILE_SIZE,
            TILE_SIZE,
            'rgba(239, 68, 68, 0.22)',
            'rgba(248, 113, 113, 0.65)'
          );
        }
      }
    }

    for (const item of layout.furniture) {
      const spec = FURNITURE_SPECS[item.type];
      if (!spec || spec.walkable) continue;
      drawHatchedQuad(
        item.x * TILE_SIZE,
        item.y * TILE_SIZE,
        item.w * TILE_SIZE,
        item.h * TILE_SIZE,
        'rgba(220, 38, 38, 0.28)',
        'rgba(254, 202, 202, 0.72)'
      );
    }
    ctx.restore();
  }

  for (const slash of input.slashes ?? []) {
    const pos = projectWorld(
      slash.x,
      slash.y,
      slash.kind === 'shockwave' ? 2 : 14,
      camera,
      width,
      height
    );
    drawCombatSlashAtScreen(ctx, slash, pos.sx, pos.sy, zoom, now, camera.yaw, camera.squash);
  }
  for (const proj of input.projectiles ?? []) {
    const pos = projectWorld(proj.x, proj.y, 16, camera, width, height);
    drawCombatProjectileAtScreen(ctx, proj, pos.sx, pos.sy, zoom, camera.yaw);
  }

  for (const pt of particles) {
    const alpha = Math.max(0, pt.life / pt.maxLife);
    const pos = projectWorld(pt.x, pt.y, 26, camera, width, height);
    ctx.globalAlpha = alpha;
    if ((pt.kind === 'note' || pt.kind === 'heal') && pt.label) {
      ctx.fillStyle = pt.color;
      ctx.font = `bold ${Math.round(10 * zoom)}px monospace`;
      ctx.fillText(pt.label, Math.round(pos.sx), Math.round(pos.sy));
    } else {
      ctx.fillStyle = pt.color;
      const baseSz = pt.kind === 'spark' || pt.kind === 'web' ? 3 : 2;
      const sz = Math.max(2, Math.round(baseSz * zoom));
      ctx.fillRect(Math.round(pos.sx), Math.round(pos.sy), sz, sz);
    }
    ctx.globalAlpha = 1;
  }

  if (layers.furniture) {
    drawCoffeeSteam25D(ctx, layout.furniture, now, camera, width, height, zoom);
    drawDeskMugSteam25D(ctx, layout.furniture, deskCustomizations, deskOccupied, now, camera, width, height, zoom);
  }

  if (lighting === 'day') {
    if (layers.walls) {
      drawWindowSunbeams25D(ctx, layout, 'day', now, camera, width, height, zoom);
    }
  } else {
    ctx.save();
    ctx.fillStyle = floorEntry.hasVoid
      ? lighting === 'evening'
        ? 'rgba(46, 20, 14, 0.14)'
        : 'rgba(8, 12, 30, 0.34)'
      : lighting === 'evening'
      ? 'rgba(46, 24, 18, 0.22)'
      : 'rgba(10, 14, 34, 0.52)';
    ctx.fillRect(0, 0, width, height);

    if (lighting === 'evening' && layers.walls) {
      drawWindowSunbeams25D(ctx, layout, 'evening', now, camera, width, height, zoom);
    }

    ctx.globalCompositeOperation = 'lighter';
    if (layers.walls) {
      drawRailingStringLights25D(
        ctx,
        layout,
        lighting === 'night',
        now,
        camera,
        width,
        height,
        zoom
      );
    }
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

    // Subtle neon ambient wash on exposed arcade walls (sparse for smooth FPS)
    for (let ty = 0; ty < layout.height; ty++) {
      const row = layout.tiles[ty];
      if (!row) continue;
      for (let tx = 0; tx < layout.width; tx++) {
        if (row[tx] !== 'wall_arcade') continue;
        if ((tx + ty) % 3 !== 0) continue;
        const isExposed =
          layout.tiles[ty + 1]?.[tx] !== 'wall_arcade' ||
          layout.tiles[ty]?.[tx + 1] !== 'wall_arcade' ||
          layout.tiles[ty]?.[tx - 1] !== 'wall_arcade';
        if (!isExposed) continue;
        const col =
          (tx + ty) % 2 === 0
            ? `rgba(34, 211, 238, ${intensity * 0.4})`
            : `rgba(232, 121, 249, ${intensity * 0.4})`;
        drawGlow3D(tx * TILE_SIZE + 16, ty * TILE_SIZE + 16, 22, 48, col);
      }
    }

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
            24,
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
          drawGlow3D(item.x * TILE_SIZE + 8, item.y * TILE_SIZE + 8, 26, 40, lc);
        }
      } else if (item.type === 'floor_lamp' && floorLampStates[item.id] !== false) {
        drawGlow3D(
          item.x * TILE_SIZE + 16,
          item.y * TILE_SIZE + 16,
          32,
          68,
          `rgba(251, 191, 36, ${intensity * 1.35})`
        );
      } else if (item.type === 'jukebox') {
        drawGlow3D(
          item.x * TILE_SIZE + 16,
          item.y * TILE_SIZE + 16,
          24,
          jukeboxPlaying ? 56 : 36,
          `rgba(244, 114, 182, ${intensity * 1.1})`
        );
      } else if (item.type === 'arcade_cabinet') {
        const v = item.meta?.variant ?? 'cyber';
        const rgb =
          v === 'retro'
            ? '251, 146, 60'
            : v === 'synth'
            ? '34, 211, 238'
            : v === 'emerald'
            ? '74, 222, 128'
            : '232, 121, 249';
        const pulse = 1 + 0.12 * Math.sin(now * 0.0042 + hashItemId(item.id) * 0.73);
        drawGlow3D(
          item.x * TILE_SIZE + 16,
          item.y * TILE_SIZE + 16,
          26,
          58,
          `rgba(${rgb}, ${intensity * 1.35 * pulse})`
        );
      } else if (item.type === 'elevator') {
        drawGlow3D(
          (item.x + item.w / 2) * TILE_SIZE,
          (item.y + item.h / 2) * TILE_SIZE,
          36,
          52,
          `rgba(56, 189, 248, ${intensity * 0.95})`
        );
      } else if (item.type === 'stairs_up') {
        drawGlow3D(
          (item.x + item.w / 2) * TILE_SIZE,
          (item.y + item.h / 2) * TILE_SIZE,
          14,
          44,
          `rgba(250, 204, 21, ${intensity * 0.55})`
        );
      } else if (item.type === 'stairs_down') {
        drawGlow3D(
          (item.x + item.w / 2) * TILE_SIZE,
          (item.y + item.h / 2) * TILE_SIZE,
          8,
          44,
          `rgba(56, 189, 248, ${intensity * 0.55})`
        );
      } else if (item.type === 'patio_umbrella') {
        drawGlow3D(
          (item.x + item.w / 2) * TILE_SIZE,
          (item.y + item.h / 2) * TILE_SIZE,
          22,
          56,
          `rgba(251, 191, 36, ${intensity * 0.55})`
        );
      } else if (item.type === 'vending_machine') {
        const cx = item.x * TILE_SIZE + 16;
        const cy = item.y * TILE_SIZE + 16;
        drawGlow3D(cx, cy, 24, 44, `rgba(186, 230, 253, ${intensity * 0.9})`);
        const turn = dirToTurnRad(item.dir ?? 'down');
        const cos = Math.cos(turn);
        const sin = Math.sin(turn);
        const ledPos = projectWorld(cx + 7 * cos - 13 * sin, cy + 7 * sin + 13 * cos, 30, camera, width, height);
        const sz = Math.max(2, Math.round(2 * zoom));
        const blink = 0.25 + 0.75 * (Math.sin(now * 0.0042 + hashItemId(item.id) * 0.9) > -0.15 ? 1 : 0);
        ctx.fillStyle = `rgba(74, 222, 128, ${blink})`;
        ctx.fillRect(Math.round(ledPos.sx - sz * 0.5), Math.round(ledPos.sy - sz * 0.5), sz, sz);
      } else if (item.type === 'coffee_machine') {
        const cx = item.x * TILE_SIZE + 16;
        const cy = item.y * TILE_SIZE + 16;
        drawGlow3D(cx, cy, 20, 30, `rgba(251, 191, 36, ${intensity * 0.7})`);
        const turn = dirToTurnRad(item.dir ?? 'down');
        const cos = Math.cos(turn);
        const sin = Math.sin(turn);
        const sz = Math.max(2, Math.round(2 * zoom));
        const blink = 0.25 + 0.75 * (Math.sin(now * 0.0038 + hashItemId(item.id) * 1.1) > -0.2 ? 1 : 0);
        const redPos = projectWorld(cx + -6 * cos - 10 * sin, cy + -6 * sin + 10 * cos, 22, camera, width, height);
        const greenPos = projectWorld(cx + 6 * cos - 10 * sin, cy + 6 * sin + 10 * cos, 22, camera, width, height);
        ctx.fillStyle = `rgba(248, 113, 113, ${blink})`;
        ctx.fillRect(Math.round(redPos.sx - sz * 0.5), Math.round(redPos.sy - sz * 0.5), sz, sz);
        ctx.fillStyle = `rgba(74, 222, 128, ${blink * 0.95})`;
        ctx.fillRect(Math.round(greenPos.sx - sz * 0.5), Math.round(greenPos.sy - sz * 0.5), sz, sz);
      } else if (item.type === 'atrium_tree') {
        drawGlow3D(
          (item.x + item.w / 2) * TILE_SIZE,
          (item.y + item.h / 2) * TILE_SIZE,
          48,
          76,
          `rgba(235, 245, 255, ${intensity * 0.95})`
        );
      } else if (item.type === 'treadmill') {
        const d = item.dir ?? 'down';
        const gx =
          d === 'left'
            ? (item.x + item.w - 0.25) * TILE_SIZE
            : d === 'right'
            ? (item.x + 0.25) * TILE_SIZE
            : (item.x + item.w / 2) * TILE_SIZE;
        const gy =
          d === 'up'
            ? (item.y + item.h - 0.25) * TILE_SIZE
            : d === 'down'
            ? (item.y + 0.25) * TILE_SIZE
            : (item.y + item.h / 2) * TILE_SIZE;
        drawGlow3D(gx, gy, 28, 34, `rgba(56, 189, 248, ${intensity * 0.72})`);
      }
    }

    if (input.companionPets && input.companionPets.length > 0) {
      for (const pet of input.companionPets) {
        if (pet.species !== 'ember_lizard') continue;
        const flicker = 0.88 + 0.12 * Math.sin(now * 0.011 + pet.x * 0.1);
        drawGlow3D(
          pet.x,
          pet.y,
          Math.max(4, 10 - pet.bob * 0.6),
          40,
          `rgba(251, 146, 60, ${intensity * 1.15 * flicker})`
        );
        drawGlow3D(
          pet.x,
          pet.y,
          Math.max(5, 11 - pet.bob * 0.6),
          18,
          `rgba(253, 224, 71, ${intensity * 0.9 * flicker})`
        );
      }
    }
    ctx.restore();
  }
}
