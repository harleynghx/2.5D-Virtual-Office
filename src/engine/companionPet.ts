import {
  COMPANION_PET_META,
  type CompanionPetConfig,
  type CompanionPetSpecies,
  type Direction,
  type EmoteId,
  type UserStatus,
} from '../types/avatar';
import { TILE_SIZE, type OfficeLayout } from '../types/office';
import type { CompanionPetPose } from './companionPetSprites';
import { isBaseTileBlocking, isWorldPointBlockedByFurniture } from './pathfinding';

export interface CompanionPetSim {
  userId: string;
  species: Exclude<CompanionPetSpecies, 'none'>;
  name: string;
  x: number;
  y: number;
  dir: Direction;
  pose: CompanionPetPose;
  walkAnimTime: number;
  bob: number;
  mode: 'follow' | 'sit' | 'sleep' | 'react';
  idleSince: number;
  reactUntil: number;
  reactKind: 'hop' | 'cheer' | null;
  zzzTimer: number;
  lastOwnerX: number;
  lastOwnerY: number;
  trail: Array<{ x: number; y: number }>;
}

export interface CompanionPetRenderItem {
  userId: string;
  species: Exclude<CompanionPetSpecies, 'none'>;
  name: string;
  x: number;
  y: number;
  dir: Direction;
  pose: CompanionPetPose;
  bob: number;
  isSleeping: boolean;
  isHopping: boolean;
  isCheering: boolean;
  sleepPhase: number;
}

export interface CompanionPetOwnerInput {
  userId: string;
  x: number;
  y: number;
  dir: Direction;
  sittingChairId: string | null;
  status: UserStatus;
  activeEmote?: EmoteId | null;
  pet?: CompanionPetConfig;
}

const FOLLOW_OFFSET_PX = 26;
const FOLLOW_START_DIST = 34;
const FOLLOW_SETTLE_OWNER_DIST = 22;
const FOLLOW_SETTLE_TARGET_DIST = 5;
const TELEPORT_DIST = 180;
const MAX_SPEED_PX_S = 148;
const SEAT_LATERAL_OFFSET_PX = 24;
const WAKE_HOP_MS = 450;
const SLEEP_STANDING_MS = 10_000;
const SLEEP_SEATED_MS = 12_000;
const SLEEP_AWAY_STATUS_MS = 3_000;
const OWNER_MOVE_EPS = 1.5;
const BREADCRUMB_SPACING_PX = 18;
const BREADCRUMB_MAX_LEN = 4;
const BREADCRUMB_REACH_DIST = 8;

const WALK_POSES: readonly CompanionPetPose[] = ['walk1', 'walk2', 'walk3', 'walk4'];

function resolvePetName(
  species: Exclude<CompanionPetSpecies, 'none'>,
  rawName?: string
): string {
  const trimmed = rawName?.trim();
  if (trimmed && trimmed.length > 0) {
    return trimmed.slice(0, 16);
  }
  return COMPANION_PET_META[species].defaultName;
}

function getBehindOffset(dir: Direction): { dx: number; dy: number } {
  switch (dir) {
    case 'up':
      return { dx: 0, dy: FOLLOW_OFFSET_PX };
    case 'left':
      return { dx: FOLLOW_OFFSET_PX, dy: 0 };
    case 'right':
      return { dx: -FOLLOW_OFFSET_PX, dy: 0 };
    case 'down':
    default:
      return { dx: 0, dy: -FOLLOW_OFFSET_PX };
  }
}

function getSeatedOffset(dir: Direction): { dx: number; dy: number } {
  if (dir === 'right') {
    return { dx: -SEAT_LATERAL_OFFSET_PX, dy: 4 };
  }
  return { dx: SEAT_LATERAL_OFFSET_PX, dy: 4 };
}

function clampPetPos(
  x: number,
  y: number,
  layout?: OfficeLayout
): { x: number; y: number } {
  if (!layout) return { x, y };
  const minX = TILE_SIZE;
  const maxX = Math.max(minX, (layout.width - 1) * TILE_SIZE);
  const minY = TILE_SIZE * 2;
  const maxY = Math.max(minY, (layout.height - 1) * TILE_SIZE);
  return {
    x: Math.max(minX, Math.min(maxX, x)),
    y: Math.max(minY, Math.min(maxY, y)),
  };
}

function isPetPointBlocked(layout: OfficeLayout, x: number, y: number): boolean {
  const minX = TILE_SIZE;
  const maxX = Math.max(minX, (layout.width - 1) * TILE_SIZE);
  const minY = TILE_SIZE * 2;
  const maxY = Math.max(minY, (layout.height - 1) * TILE_SIZE);
  if (x < minX || x > maxX || y < minY || y > maxY) return true;
  const tx = Math.floor(x / TILE_SIZE);
  const ty = Math.floor(y / TILE_SIZE);
  if (isBaseTileBlocking(layout, tx, ty)) return true;
  return isWorldPointBlockedByFurniture(layout, x, y, { allowChairTiles: false });
}

function resolveWalkableTarget(
  owner: CompanionPetOwnerInput,
  preferred: { x: number; y: number },
  layout?: OfficeLayout
): { x: number; y: number } {
  if (!layout) return preferred;
  const clampedPreferred = clampPetPos(preferred.x, preferred.y, layout);
  if (!isPetPointBlocked(layout, clampedPreferred.x, clampedPreferred.y)) {
    return clampedPreferred;
  }

  const isSeated = owner.sittingChairId !== null;
  const candidates: Array<{ dx: number; dy: number }> = isSeated
    ? [
        { dx: SEAT_LATERAL_OFFSET_PX, dy: 4 },
        { dx: -SEAT_LATERAL_OFFSET_PX, dy: 4 },
        { dx: 0, dy: FOLLOW_OFFSET_PX },
        { dx: 0, dy: -FOLLOW_OFFSET_PX },
        { dx: 22, dy: 22 },
        { dx: -22, dy: 22 },
        { dx: 22, dy: -18 },
        { dx: -22, dy: -18 },
        { dx: 34, dy: 0 },
        { dx: -34, dy: 0 },
        { dx: 0, dy: 34 },
        { dx: 0, dy: -34 },
      ]
    : [
        getBehindOffset(owner.dir),
        { dx: SEAT_LATERAL_OFFSET_PX, dy: 0 },
        { dx: -SEAT_LATERAL_OFFSET_PX, dy: 0 },
        { dx: 0, dy: FOLLOW_OFFSET_PX },
        { dx: 0, dy: -FOLLOW_OFFSET_PX },
        { dx: 20, dy: 20 },
        { dx: -20, dy: 20 },
        { dx: 20, dy: -20 },
        { dx: -20, dy: -20 },
        { dx: 14, dy: 0 },
        { dx: -14, dy: 0 },
        { dx: 0, dy: 14 },
        { dx: 0, dy: -14 },
      ];

  let best: { x: number; y: number } | null = null;
  let bestDist = Infinity;
  for (const off of candidates) {
    const pt = clampPetPos(owner.x + off.dx, owner.y + off.dy, layout);
    if (isPetPointBlocked(layout, pt.x, pt.y)) continue;
    const d = Math.hypot(pt.x - clampedPreferred.x, pt.y - clampedPreferred.y);
    if (d < bestDist) {
      bestDist = d;
      best = pt;
    }
  }
  if (best) return best;

  return clampPetPos(owner.x, owner.y, layout);
}

function getTargetSpot(
  owner: CompanionPetOwnerInput,
  layout?: OfficeLayout
): { x: number; y: number } {
  const offset =
    owner.sittingChairId !== null
      ? getSeatedOffset(owner.dir)
      : getBehindOffset(owner.dir);
  return resolveWalkableTarget(
    owner,
    { x: owner.x + offset.dx, y: owner.y + offset.dy },
    layout
  );
}

function directionFromDelta(dx: number, dy: number, fallback: Direction): Direction {
  if (Math.abs(dx) < 0.25 && Math.abs(dy) < 0.25) return fallback;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx < 0 ? 'left' : 'right';
  }
  return dy < 0 ? 'up' : 'down';
}

function hashPhase(userId: string): number {
  let h = 0;
  for (let i = 0; i < userId.length; i++) {
    h = (h * 31 + userId.charCodeAt(i)) | 0;
  }
  return Math.abs(h % 100) * 0.0628;
}

function isAwayStatus(status: UserStatus): boolean {
  return status === 'idle' || status === 'break' || status === 'dnd';
}

/**
 * Steps all active companion pet simulations deterministically on the client.
 * Generates zero network traffic and evicts departed owners or unequipped pets.
 */
export function stepCompanionPets(
  map: Map<string, CompanionPetSim>,
  owners: ReadonlyArray<CompanionPetOwnerInput>,
  dt: number,
  now: number,
  layout?: OfficeLayout
): CompanionPetRenderItem[] {
  const safeDt = Math.min(Math.max(dt, 0), 0.1);
  const activeIds = new Set<string>();
  const renderItems: CompanionPetRenderItem[] = [];

  for (const owner of owners) {
    const petCfg = owner.pet;
    if (!petCfg || petCfg.species === 'none') continue;
    const species = petCfg.species;
    const name = resolvePetName(species, petCfg.name);
    activeIds.add(owner.userId);

    const isSeated = owner.sittingChairId !== null;
    const target = getTargetSpot(owner, layout);
    let sim = map.get(owner.userId);

    if (!sim) {
      sim = {
        userId: owner.userId,
        species,
        name,
        x: target.x,
        y: target.y,
        dir: owner.dir,
        pose: 'idle',
        walkAnimTime: 0,
        bob: 0,
        mode: 'sit',
        idleSince: now,
        reactUntil: 0,
        reactKind: null,
        zzzTimer: 0,
        lastOwnerX: owner.x,
        lastOwnerY: owner.y,
        trail: [],
      };
      map.set(owner.userId, sim);
    } else {
      if (sim.species !== species) {
        sim.species = species;
        sim.walkAnimTime = 0;
        sim.pose = 'idle';
        sim.bob = 0;
        sim.idleSince = now;
        sim.mode = 'sit';
        sim.reactKind = null;
        sim.reactUntil = 0;
      }
      sim.name = name;
    }

    let ownerMoved =
      Math.hypot(owner.x - sim.lastOwnerX, owner.y - sim.lastOwnerY) > OWNER_MOVE_EPS;
    let ownerDist = Math.hypot(owner.x - sim.x, owner.y - sim.y);

    // Clean teleport across floors or large respawns
    if (ownerDist > TELEPORT_DIST) {
      sim.x = target.x;
      sim.y = target.y;
      sim.dir = owner.dir;
      sim.mode = 'sit';
      sim.pose = 'idle';
      sim.bob = 0;
      sim.idleSince = now;
      sim.reactKind = null;
      sim.reactUntil = 0;
      sim.zzzTimer = 0;
      sim.lastOwnerX = owner.x;
      sim.lastOwnerY = owner.y;
      sim.trail = [];
      ownerMoved = false;
      ownerDist = Math.hypot(owner.x - sim.x, owner.y - sim.y);
    }

    // Clamp existing position strictly within map bounds when layout is supplied
    if (layout) {
      const clamped = clampPetPos(sim.x, sim.y, layout);
      sim.x = clamped.x;
      sim.y = clamped.y;
    }

    // Pokémon HGSS-style breadcrumb recording (sampled every ~18px of owner movement)
    if (isSeated) {
      sim.trail.length = 0;
    } else if (ownerMoved) {
      const lastCrumb = sim.trail[sim.trail.length - 1];
      const refX = lastCrumb ? lastCrumb.x : sim.x;
      const refY = lastCrumb ? lastCrumb.y : sim.y;
      if (Math.hypot(sim.lastOwnerX - refX, sim.lastOwnerY - refY) >= BREADCRUMB_SPACING_PX) {
        const crumb = layout
          ? clampPetPos(sim.lastOwnerX, sim.lastOwnerY, layout)
          : { x: sim.lastOwnerX, y: sim.lastOwnerY };
        if (!layout || !isPetPointBlocked(layout, crumb.x, crumb.y)) {
          sim.trail.push(crumb);
          if (sim.trail.length > BREADCRUMB_MAX_LEN) {
            sim.trail.shift();
          }
        }
      }
    }

    if (ownerMoved) {
      sim.idleSince = now;
      if (sim.mode === 'sleep') {
        sim.mode = 'react';
        sim.reactKind = 'hop';
        sim.reactUntil = now + WAKE_HOP_MS;
        sim.zzzTimer = 0;
      }
    }

    // Context-smart emote sync: keep pet grooving while owner dances
    if (owner.activeEmote === 'dance') {
      sim.mode = 'react';
      sim.reactKind = 'cheer';
      sim.reactUntil = Math.max(sim.reactUntil, now + 450);
      sim.idleSince = now;
      sim.zzzTimer = 0;
    }

    if (sim.mode === 'react' && now >= sim.reactUntil) {
      sim.reactKind = null;
      sim.mode =
        !isSeated && (sim.trail.length > 0 || ownerDist > FOLLOW_START_DIST)
          ? 'follow'
          : 'sit';
    }

    // Advance consumed breadcrumbs
    while (!isSeated && sim.trail.length > 0) {
      const head = sim.trail[0];
      if (Math.hypot(head.x - sim.x, head.y - sim.y) <= BREADCRUMB_REACH_DIST) {
        sim.trail.shift();
      } else {
        break;
      }
    }

    // Choose follow destination: seated spot, breadcrumb trail head, or behind-owner fallback
    const activeGoal = isSeated
      ? target
      : sim.trail.length > 0
        ? sim.trail[0]
        : target;
    const dxTarget = activeGoal.x - sim.x;
    const dyTarget = activeGoal.y - sim.y;
    const distToGoal = Math.hypot(dxTarget, dyTarget);
    const hasTrail = !isSeated && sim.trail.length > 0;
    let movedThisFrame = false;

    if (sim.mode !== 'sleep') {
      const shouldStartFollow = isSeated
        ? distToGoal > FOLLOW_SETTLE_TARGET_DIST
        : hasTrail
          ? ownerDist > FOLLOW_SETTLE_OWNER_DIST
          : ownerDist > FOLLOW_START_DIST;
      const shouldContinueFollow = isSeated
        ? distToGoal > FOLLOW_SETTLE_TARGET_DIST
        : ownerDist > FOLLOW_SETTLE_OWNER_DIST &&
          (hasTrail || distToGoal > FOLLOW_SETTLE_TARGET_DIST);

      if (
        (sim.mode === 'follow' && shouldContinueFollow) ||
        (sim.mode === 'sit' && shouldStartFollow) ||
        (sim.mode === 'react' &&
          (isSeated
            ? distToGoal > FOLLOW_SETTLE_TARGET_DIST
            : ownerDist > FOLLOW_START_DIST))
      ) {
        if (sim.mode !== 'react') {
          sim.mode = 'follow';
        }
        const desiredSpeed = Math.min(MAX_SPEED_PX_S, Math.max(46, distToGoal * 5.2));
        const step = Math.min(distToGoal, desiredSpeed * safeDt);
        if (distToGoal > 0.001 && step > 0) {
          const vx = (dxTarget / distToGoal) * step;
          const vy = (dyTarget / distToGoal) * step;
          if (!layout) {
            sim.x += vx;
            sim.y += vy;
            sim.dir = directionFromDelta(dxTarget, dyTarget, sim.dir);
            movedThisFrame = true;
          } else {
            const nextPt = clampPetPos(sim.x + vx, sim.y + vy, layout);
            const curBlocked = isPetPointBlocked(layout, sim.x, sim.y);
            if (!isPetPointBlocked(layout, nextPt.x, nextPt.y)) {
              sim.x = nextPt.x;
              sim.y = nextPt.y;
              sim.dir = directionFromDelta(vx, vy, sim.dir);
              movedThisFrame = true;
            } else {
              const slideX = clampPetPos(sim.x + vx, sim.y, layout);
              const slideY = clampPetPos(sim.x, sim.y + vy, layout);
              if (
                Math.abs(slideX.x - sim.x) > 0.05 &&
                !isPetPointBlocked(layout, slideX.x, slideX.y)
              ) {
                const movedDx = slideX.x - sim.x;
                sim.x = slideX.x;
                sim.dir = directionFromDelta(movedDx, 0, sim.dir);
                movedThisFrame = true;
              } else if (
                Math.abs(slideY.y - sim.y) > 0.05 &&
                !isPetPointBlocked(layout, slideY.x, slideY.y)
              ) {
                const movedDy = slideY.y - sim.y;
                sim.y = slideY.y;
                sim.dir = directionFromDelta(0, movedDy, sim.dir);
                movedThisFrame = true;
              } else if (curBlocked) {
                // Smoothly escape if owner pushed or furniture moved onto pet tile
                const escDx = target.x - sim.x;
                const escDy = target.y - sim.y;
                const escDist = Math.hypot(escDx, escDy);
                if (escDist > 0.5) {
                  const escStep = Math.min(escDist, desiredSpeed * safeDt);
                  const escPt = clampPetPos(
                    sim.x + (escDx / escDist) * escStep,
                    sim.y + (escDy / escDist) * escStep,
                    layout
                  );
                  sim.x = escPt.x;
                  sim.y = escPt.y;
                  sim.dir = directionFromDelta(escDx, escDy, sim.dir);
                  movedThisFrame = true;
                }
              } else if (hasTrail) {
                // Drop unreachable breadcrumb blocked by furniture/wall
                sim.trail.shift();
              }
            }
          }
        }
      } else if (sim.mode === 'follow') {
        sim.mode = 'sit';
        sim.dir = owner.dir;
        sim.idleSince = now;
      } else if (sim.mode === 'sit') {
        sim.dir = owner.dir;
      }
    }

    // Idle -> Sleep transition
    if (sim.mode === 'sit') {
      const away = isAwayStatus(owner.status);
      const sleepThreshold = away
        ? SLEEP_AWAY_STATUS_MS
        : isSeated
          ? SLEEP_SEATED_MS
          : SLEEP_STANDING_MS;
      const sitElapsed = now - sim.idleSince;
      if (sitElapsed >= sleepThreshold) {
        sim.mode = 'sleep';
        sim.zzzTimer = 0;
        sim.dir = owner.dir === 'up' ? 'up' : owner.dir === 'left' || owner.dir === 'right' ? owner.dir : 'down';
      } else if (!away) {
        const CURIOUS_PERIOD_MS = 12_000;
        const CURIOUS_WINDOW_MS = 1_600;
        const firstGlanceAt = Math.max(2_500, sleepThreshold - 3_200);
        const mod = sitElapsed % CURIOUS_PERIOD_MS;
        if (mod >= firstGlanceAt && mod < firstGlanceAt + CURIOUS_WINDOW_MS) {
          const cycleIdx = Math.floor(sitElapsed / CURIOUS_PERIOD_MS);
          const turnRight = ((cycleIdx + Math.round(hashPhase(sim.userId) * 10)) & 1) === 0;
          if (owner.dir === 'up' || owner.dir === 'down') {
            sim.dir = turnRight ? 'right' : 'left';
          } else {
            sim.dir = turnRight ? 'down' : 'up';
          }
        }
      }
    }

    // Pose & vertical bob
    let bob = 0;
    const isSleeping = sim.mode === 'sleep';
    const isReacting = sim.mode === 'react' && sim.reactKind !== null;
    const isHopping = isReacting && sim.reactKind === 'hop';
    const isCheering = isReacting && sim.reactKind === 'cheer';

    if (isSleeping) {
      sim.pose = 'sleep';
      sim.zzzTimer = (sim.zzzTimer + safeDt) % 2.4;
      bob = Math.sin(now * 0.0024 + hashPhase(sim.userId)) * 0.45;
    } else if (isHopping) {
      sim.pose = 'hop';
      const remaining = Math.max(0, sim.reactUntil - now);
      const t = (remaining % 350) / 350;
      bob = -Math.sin(t * Math.PI) * 7;
    } else if (isCheering) {
      sim.pose = 'cheer';
      bob = -Math.abs(Math.sin(now * 0.012 + hashPhase(sim.userId))) * 5.5;
    } else if (movedThisFrame) {
      sim.walkAnimTime += safeDt * 10;
      const frameIdx = Math.floor(sim.walkAnimTime) % WALK_POSES.length;
      sim.pose = WALK_POSES[frameIdx];
      bob = -Math.abs(Math.sin(sim.walkAnimTime * Math.PI * 0.5)) * 1.8;
    } else {
      sim.pose = 'idle';
      bob = Math.sin(now * 0.0035 + hashPhase(sim.userId)) * 0.4;
    }

    // Smooth hover bob for ghost_imp so it floats gently above its ground shadow
    if (sim.species === 'ghost_imp') {
      const hoverWave = Math.sin(now * 0.0046 + hashPhase(sim.userId)) * 2.2;
      bob += hoverWave - 2.8;
    }

    sim.bob = bob;
    sim.lastOwnerX = owner.x;
    sim.lastOwnerY = owner.y;

    renderItems.push({
      userId: sim.userId,
      species: sim.species,
      name: sim.name,
      x: sim.x,
      y: sim.y,
      dir: sim.dir,
      pose: sim.pose,
      bob: sim.bob,
      isSleeping,
      isHopping,
      isCheering,
      sleepPhase: sim.zzzTimer / 2.4,
    });
  }

  // Evict departed owners and unequipped pets to prevent leaks
  for (const id of map.keys()) {
    if (!activeIds.has(id)) {
      map.delete(id);
    }
  }

  return renderItems;
}

/**
 * Triggers a local hop or cheer reaction on a companion pet.
 * Returns true if the pet was found and triggered.
 */
export function triggerPetReaction(
  map: Map<string, CompanionPetSim>,
  userId: string,
  kind: 'hop' | 'cheer',
  now: number,
  durationMs = 650
): boolean {
  const sim = map.get(userId);
  if (!sim) return false;
  sim.mode = 'react';
  sim.reactKind = kind;
  sim.reactUntil = now + Math.max(120, durationMs);
  sim.idleSince = now;
  sim.zzzTimer = 0;
  return true;
}
