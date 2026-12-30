import type {
  AvatarConfig,
  Direction,
  EmoteId,
  HeldItem,
  UserStatus,
} from '../types/avatar';
import type { UserRole } from '../types/backend';
import {
  TILE_SIZE,
  type FloorLevel,
  type FurnitureItem,
  type OfficeLayout,
} from '../types/office';
import {
  findStairAtWorld,
  getFloorElevation,
  getFloorFurniture,
  getStairProgress,
} from './lowerFloor';
import type {
  PresenceState,
  VelocityPayload,
  WalkTargetPayload,
} from '../types/realtime';
import {
  findPath,
  getChairAtTile,
  isBaseTileBlocking,
  isWorldPointBlockedByFurniture,
  type TilePoint,
} from './pathfinding';

export interface SimPlayer {
  userId: string;
  displayName: string;
  roleTitle: string;
  role: UserRole;
  avatar: AvatarConfig;
  status: UserStatus;
  customStatus: string;
  heldItem: HeldItem;
  x: number; // world px (center of foot anchor)
  y: number; // world px (foot anchor)
  z: number; // world px elevation (0 = 1F, elevationPx = 2F)
  floor: FloorLevel; // 0 = 1st floor downstairs, 1 = 2nd floor mezzanine
  vx: number;
  vy: number;
  dir: Direction;
  sittingChairId: string | null;
  activeEmote: EmoteId | null;
  emoteExpiresAt: number | null;
  walkAnimTime: number;
  isMoving: boolean;
  path: TilePoint[];
  targetX: number | null;
  targetY: number | null;
  lastSeq: number;
  lastVelAt: number;
  speechText: string | null;
  speechExpiresAt: number;
  sfxText?: string | null;
  sfxColor?: string;
  sfxExpiresAt?: number;
  hp: number;
  maxHp: number;
  displayHp: number;
  isDead: boolean;
  lastDamagedAt: number;
  isRegenerating: boolean;
  hitFlashUntil: number;
  spawnProtectedUntil: number;
  attackAnimUntil: number;
  attackAngle: number;
  slowedUntil: number;
  knockbackVx: number;
  knockbackVy: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  life: number;
  maxLife: number;
  kind: 'confetti' | 'steam' | 'note' | 'spark' | 'heal' | 'web';
  label?: string;
  z?: number;
}

export const PLAYER_SPEED = 128; // px / sec (4 tiles/sec)

export function tileCenterPx(tx: number, ty: number): { x: number; y: number } {
  return {
    x: tx * TILE_SIZE + TILE_SIZE / 2,
    y: ty * TILE_SIZE + TILE_SIZE * 0.72,
  };
}

/**
 * Exact anchor for rendering a chair and a player seated in it.
 * Desk-paired chairs center dead-on their 2-tile desk and tuck slightly north.
 */
export function getChairSeatAnchor(
  chair: FurnitureItem,
  layout: OfficeLayout,
  floor: FloorLevel = 1
): { x: number; y: number } {
  if (chair.meta?.pairedDeskId) {
    const furniture = getFloorFurniture(layout, floor);
    const desk = furniture.find((f) => f.id === chair.meta?.pairedDeskId);
    if (desk) {
      return {
        x: (desk.x + desk.w / 2) * TILE_SIZE,
        y: chair.y * TILE_SIZE + TILE_SIZE * 0.44,
      };
    }
  }
  return {
    x: (chair.x + 0.5) * TILE_SIZE,
    y: (chair.y + 0.5) * TILE_SIZE,
  };
}

export function pxToTile(x: number, y: number): { tx: number; ty: number } {
  return {
    tx: Math.floor(x / TILE_SIZE),
    ty: Math.floor(y / TILE_SIZE),
  };
}

export function createSimPlayerFromPresence(p: PresenceState): SimPlayer {
  return {
    userId: p.userId,
    displayName: p.displayName,
    roleTitle: p.roleTitle,
    role: p.role,
    avatar: p.avatar,
    status: p.status,
    customStatus: p.customStatus,
    heldItem: p.heldItem,
    x: p.x,
    y: p.y,
    z: 0,
    floor: p.floor === 0 ? 0 : 1,
    vx: 0,
    vy: 0,
    dir: p.dir,
    sittingChairId: p.sittingChairId,
    activeEmote: p.activeEmote,
    emoteExpiresAt: null,
    walkAnimTime: 0,
    isMoving: false,
    path: [],
    targetX: null,
    targetY: null,
    lastSeq: 0,
    lastVelAt: 0,
    speechText: null,
    speechExpiresAt: 0,
    sfxText: null,
    sfxColor: '#f5c84c',
    sfxExpiresAt: 0,
    hp: p.hp ?? 100,
    maxHp: p.maxHp ?? 100,
    displayHp: p.hp ?? 100,
    isDead: p.isDead ?? false,
    lastDamagedAt: 0,
    isRegenerating: false,
    hitFlashUntil: 0,
    spawnProtectedUntil: 0,
    attackAnimUntil: 0,
    attackAngle: 0,
    slowedUntil: 0,
    knockbackVx: 0,
    knockbackVy: 0,
  };
}

export function syncPlayerStairElevation(player: SimPlayer, layout: OfficeLayout): void {
  if (!layout.lowerFloor) {
    player.floor = 1;
    player.z = 0;
    return;
  }
  const elev = layout.lowerFloor.elevationPx;
  const stair = findStairAtWorld(layout, player.x, player.y);
  if (stair) {
    const t = getStairProgress(stair, player.x, player.y);
    player.z = t * elev;
    player.floor = t >= 0.5 ? 1 : 0;
  } else {
    player.z = getFloorElevation(layout, player.floor);
  }
}

export function canOccupyPoint(
  layout: OfficeLayout,
  px: number,
  py: number,
  floor: FloorLevel = 1
): boolean {
  const halfW = 7;
  const footTop = -6;
  const footBottom = 2;
  const corners = [
    [px - halfW, py + footTop],
    [px + halfW, py + footTop],
    [px - halfW, py + footBottom],
    [px + halfW, py + footBottom],
  ];
  for (const [cx, cy] of corners) {
    const tx = Math.floor(cx / TILE_SIZE);
    const ty = Math.floor(cy / TILE_SIZE);
    if (
      isBaseTileBlocking(layout, tx, ty, floor) ||
      isWorldPointBlockedByFurniture(layout, cx, cy, { allowChairTiles: true, floor })
    ) {
      return false;
    }
  }
  return true;
}

export function stepLocalPlayer(
  player: SimPlayer,
  layout: OfficeLayout,
  inputVx: number,
  inputVy: number,
  dt: number,
  now: number
): {
  moved: boolean;
  stoodUp: boolean;
  arrivedTile: TilePoint | null;
} {
  let stoodUp = false;
  let arrivedTile: TilePoint | null = null;

  if (player.displayHp > player.hp) {
    player.displayHp = Math.max(player.hp, player.displayHp - 42 * dt);
  } else {
    player.displayHp = player.hp;
  }

  if (player.isDead) {
    player.vx = 0;
    player.vy = 0;
    player.path = [];
    player.isMoving = false;
    player.knockbackVx = 0;
    player.knockbackVy = 0;
    if (player.speechText && now >= player.speechExpiresAt) {
      player.speechText = null;
    }
    return { moved: false, stoodUp: false, arrivedTile: null };
  }

  if (player.emoteExpiresAt && now >= player.emoteExpiresAt) {
    player.activeEmote = null;
    player.emoteExpiresAt = null;
  }

  const moveSpeed = now < player.slowedUntil ? PLAYER_SPEED * 0.55 : PLAYER_SPEED;
  let vx = inputVx;
  let vy = inputVy;

  // Keyboard overrides click-to-walk path
  if (vx !== 0 || vy !== 0) {
    player.path = [];
    if (player.sittingChairId) {
      player.sittingChairId = null;
      stoodUp = true;
    }
    if (player.activeEmote === 'dance') {
      player.activeEmote = null;
      player.emoteExpiresAt = null;
    }
    const len = Math.hypot(vx, vy);
    vx = (vx / len) * moveSpeed;
    vy = (vy / len) * moveSpeed;
  } else if (player.path.length > 0) {
    if (player.sittingChairId) {
      player.sittingChairId = null;
      stoodUp = true;
    }
    if (player.activeEmote === 'dance') {
      player.activeEmote = null;
      player.emoteExpiresAt = null;
    }
    const next = player.path[0];
    const dest = tileCenterPx(next.x, next.y);
    const dx = dest.x - player.x;
    const dy = dest.y - player.y;
    const dist = Math.hypot(dx, dy);
    const stepDist = moveSpeed * dt;

    if (dist <= stepDist) {
      player.x = dest.x;
      player.y = dest.y;
      if (next.floor !== undefined) player.floor = next.floor;
      player.path.shift();
      if (player.path.length === 0) {
        arrivedTile = next;
      }
      vx = 0;
      vy = 0;
    } else {
      vx = (dx / dist) * moveSpeed;
      vy = (dy / dist) * moveSpeed;
    }
  }

  player.vx = vx;
  player.vy = vy;

  const isMoving = vx !== 0 || vy !== 0 || player.path.length > 0;
  player.isMoving = isMoving;

  if (vx !== 0 || vy !== 0) {
    if (Math.abs(vx) > Math.abs(vy)) {
      player.dir = vx < 0 ? 'left' : 'right';
    } else {
      player.dir = vy < 0 ? 'up' : 'down';
    }

    const nextX = player.x + vx * dt;
    if (canOccupyPoint(layout, nextX, player.y, player.floor)) {
      player.x = nextX;
    }
    const nextY = player.y + vy * dt;
    if (canOccupyPoint(layout, player.x, nextY, player.floor)) {
      player.y = nextY;
    }
    player.walkAnimTime += dt;
  }

  if (Math.abs(player.knockbackVx) > 0.5 || Math.abs(player.knockbackVy) > 0.5) {
    const kbx = player.x + player.knockbackVx * dt;
    if (canOccupyPoint(layout, kbx, player.y, player.floor)) {
      player.x = kbx;
    }
    const kby = player.y + player.knockbackVy * dt;
    if (canOccupyPoint(layout, player.x, kby, player.floor)) {
      player.y = kby;
    }
    const damp = Math.exp(-12 * dt);
    player.knockbackVx *= damp;
    player.knockbackVy *= damp;
  } else {
    player.knockbackVx = 0;
    player.knockbackVy = 0;
  }

  syncPlayerStairElevation(player, layout);

  if (player.speechText && now >= player.speechExpiresAt) {
    player.speechText = null;
  }

  return { moved: isMoving, stoodUp, arrivedTile };
}

export function applyRemoteWalkTarget(
  remote: SimPlayer,
  layout: OfficeLayout,
  payload: WalkTargetPayload
): void {
  remote.x = payload.fromX;
  remote.y = payload.fromY;
  remote.vx = 0;
  remote.vy = 0;
  remote.targetX = null;
  remote.targetY = null;
  remote.sittingChairId = null;
  if (remote.activeEmote === 'dance') {
    remote.activeEmote = null;
  }
  const start = pxToTile(payload.fromX, payload.fromY);
  const startFloor: FloorLevel = payload.floor ?? remote.floor;
  const targetFloor: FloorLevel = payload.toFloor ?? startFloor;
  remote.floor = startFloor;
  remote.path = findPath(
    layout,
    start.tx,
    start.ty,
    payload.toTileX,
    payload.toTileY,
    startFloor,
    targetFloor
  );
}

export function applyRemoteVelocity(
  remote: SimPlayer,
  payload: VelocityPayload
): void {
  if (payload.seq < remote.lastSeq && remote.lastSeq - payload.seq <= 50) return;
  remote.lastSeq = payload.seq;
  remote.lastVelAt = performance.now();
  remote.path = [];
  remote.vx = payload.vx;
  remote.vy = payload.vy;
  remote.dir = payload.dir;
  if (payload.floor === 0 || payload.floor === 1) {
    remote.floor = payload.floor;
  }
  remote.sittingChairId = payload.sittingChairId;
  remote.targetX = payload.x;
  remote.targetY = payload.y;
  if (payload.vx !== 0 || payload.vy !== 0) {
    if (remote.activeEmote === 'dance') remote.activeEmote = null;
  }
}

export function stepRemotePlayer(
  remote: SimPlayer,
  layout: OfficeLayout,
  dt: number,
  now: number
): void {
  if (remote.displayHp > remote.hp) {
    remote.displayHp = Math.max(remote.hp, remote.displayHp - 42 * dt);
  } else {
    remote.displayHp = remote.hp;
  }

  if (remote.emoteExpiresAt && now >= remote.emoteExpiresAt) {
    remote.activeEmote = null;
    remote.emoteExpiresAt = null;
  }
  if (remote.speechText && now >= remote.speechExpiresAt) {
    remote.speechText = null;
  }

  if (remote.isDead) {
    remote.isMoving = false;
    remote.path = [];
    remote.vx = 0;
    remote.vy = 0;
    remote.knockbackVx = 0;
    remote.knockbackVy = 0;
    return;
  }

  if (Math.abs(remote.knockbackVx) > 0.5 || Math.abs(remote.knockbackVy) > 0.5) {
    const kbx = remote.x + remote.knockbackVx * dt;
    if (canOccupyPoint(layout, kbx, remote.y)) {
      remote.x = kbx;
    }
    const kby = remote.y + remote.knockbackVy * dt;
    if (canOccupyPoint(layout, remote.x, kby)) {
      remote.y = kby;
    }
    const damp = Math.exp(-12 * dt);
    remote.knockbackVx *= damp;
    remote.knockbackVy *= damp;
  } else {
    remote.knockbackVx = 0;
    remote.knockbackVy = 0;
  }

  if (remote.path.length > 0) {
    const next = remote.path[0];
    const dest = tileCenterPx(next.x, next.y);
    const dx = dest.x - remote.x;
    const dy = dest.y - remote.y;
    const dist = Math.hypot(dx, dy);
    const stepDist = PLAYER_SPEED * dt;

    if (Math.abs(dx) > Math.abs(dy)) {
      remote.dir = dx < 0 ? 'left' : 'right';
    } else if (dy !== 0) {
      remote.dir = dy < 0 ? 'up' : 'down';
    }

    if (dist <= stepDist) {
      remote.x = dest.x;
      remote.y = dest.y;
      remote.path.shift();
      if (remote.path.length === 0) {
        const chair = getChairAtTile(layout, next.x, next.y);
        if (chair) {
          const anchor = getChairSeatAnchor(chair, layout);
          remote.x = anchor.x;
          remote.y = anchor.y;
          remote.sittingChairId = chair.id;
          remote.dir = chair.dir ?? 'up';
        }
      }
    } else {
      remote.x += (dx / dist) * stepDist;
      remote.y += (dy / dist) * stepDist;
    }
    remote.isMoving = true;
    remote.walkAnimTime += dt;
    return;
  }

  let movingByVel = remote.vx !== 0 || remote.vy !== 0;
  if (movingByVel && remote.lastVelAt > 0 && now - remote.lastVelAt > 1400) {
    remote.vx = 0;
    remote.vy = 0;
    movingByVel = false;
  }
  if (movingByVel) {
    const nx = remote.x + remote.vx * dt;
    if (canOccupyPoint(layout, nx, remote.y, remote.floor)) remote.x = nx;
    const ny = remote.y + remote.vy * dt;
    if (canOccupyPoint(layout, remote.x, ny, remote.floor)) remote.y = ny;
    remote.walkAnimTime += dt;
  }

  // Smooth exponential correction toward 2Hz heartbeat position
  if (remote.targetX !== null && remote.targetY !== null) {
    const dx = remote.targetX - remote.x;
    const dy = remote.targetY - remote.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 96) {
      remote.x = remote.targetX;
      remote.y = remote.targetY;
      remote.targetX = null;
      remote.targetY = null;
    } else if (dist > 1) {
      const alpha = 1 - Math.exp(-10 * dt);
      remote.x += dx * alpha;
      remote.y += dy * alpha;
    } else {
      remote.x = remote.targetX;
      remote.y = remote.targetY;
      remote.targetX = null;
      remote.targetY = null;
    }
  }

  syncPlayerStairElevation(remote, layout);
  remote.isMoving = movingByVel;
}

export function findNearestInteractiveFurniture(
  layout: OfficeLayout,
  px: number,
  py: number,
  maxDistTiles = 1.65,
  floor: FloorLevel = 1
): FurnitureItem | null {
  const { tx, ty } = pxToTile(px, py);
  const interactiveTypes = new Set([
    'chair',
    'desk_slot',
    'coffee_machine',
    'vending_machine',
    'water_cooler',
    'whiteboard',
    'jukebox',
    'ping_pong',
    'dartboard',
    'sofa',
    'atrium_tree',
    'floor_lamp',
    'signboard',
    'elevator',
    'stairs_up',
    'stairs_down',
    'arcade_cabinet',
    'roulette_table',
    'treadmill',
    'bench_press',
    'dumbbell_rack',
    'yoga_mat',
    'punching_bag',
    'pullup_rig',
  ]);

  let best: FurnitureItem | null = null;
  let bestDist = Infinity;

  const furniture = getFloorFurniture(layout, floor);
  for (const item of furniture) {
    if (!interactiveTypes.has(item.type)) continue;
    const cx = Math.max(item.x, Math.min(tx, item.x + item.w - 1));
    const cy = Math.max(item.y, Math.min(ty, item.y + item.h - 1));
    const dist = Math.hypot(tx - cx, ty - cy);
    if (dist <= maxDistTiles && dist < bestDist) {
      bestDist = dist;
      best = item;
    }
  }
  return best;
}

export interface SavedLocalSpot {
  x: number;
  y: number;
  dir: Direction;
  floor?: FloorLevel;
  sittingChairId: string | null;
  status: UserStatus;
  customStatus: string;
}

const VALID_DIRS: ReadonlySet<string> = new Set(['up', 'down', 'left', 'right']);
const VALID_STATUSES: ReadonlySet<string> = new Set([
  'working',
  'idle',
  'meeting',
  'break',
  'dnd',
]);

function lastSpotKey(userId: string): string {
  return `vo:last_spot:v1:${userId}`;
}

export function loadSavedLocalSpot(
  userId: string,
  layoutWidth: number,
  layoutHeight: number
): SavedLocalSpot | null {
  try {
    const raw = window.localStorage.getItem(lastSpotKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedLocalSpot> | null;
    if (!parsed || typeof parsed !== 'object') return null;

    const minX = TILE_SIZE;
    const maxX = Math.max(TILE_SIZE, (layoutWidth - 1) * TILE_SIZE);
    const minY = TILE_SIZE;
    const maxY = Math.max(TILE_SIZE, (layoutHeight - 1) * TILE_SIZE);

    if (
      typeof parsed.x !== 'number' ||
      !Number.isFinite(parsed.x) ||
      parsed.x < minX ||
      parsed.x > maxX ||
      typeof parsed.y !== 'number' ||
      !Number.isFinite(parsed.y) ||
      parsed.y < minY ||
      parsed.y > maxY ||
      typeof parsed.dir !== 'string' ||
      !VALID_DIRS.has(parsed.dir) ||
      typeof parsed.status !== 'string' ||
      !VALID_STATUSES.has(parsed.status) ||
      (parsed.sittingChairId !== null && typeof parsed.sittingChairId !== 'string') ||
      typeof parsed.customStatus !== 'string'
    ) {
      return null;
    }

    return {
      x: parsed.x,
      y: parsed.y,
      dir: parsed.dir as Direction,
      floor: parsed.floor === 0 ? 0 : 1,
      sittingChairId: parsed.sittingChairId,
      status: parsed.status as UserStatus,
      customStatus: parsed.customStatus.slice(0, 64),
    };
  } catch {
    return null;
  }
}

export function saveLocalSpot(userId: string, spot: SavedLocalSpot): void {
  try {
    window.localStorage.setItem(lastSpotKey(userId), JSON.stringify(spot));
  } catch {
    // Ignore storage quota or private browsing failures
  }
}
