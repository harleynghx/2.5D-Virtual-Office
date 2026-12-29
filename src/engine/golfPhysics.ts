import {
  GOLF_CLUBS,
  GOLF_CUP_RADIUS,
  GOLF_GRAVITY,
  YARDS_PER_UNIT,
  type GolfClubId,
  type GolfEllipseZone,
  type GolfHoleDef,
  type GolfSurface,
} from './golfCourses';

export interface GolfBallSimState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  airborne: boolean;
  backspin: number;
  lastClubId: GolfClubId;
  lastSafeX: number;
  lastSafeZ: number;
  shotStartX: number;
  shotStartZ: number;
  shotDistanceYards: number;
  carryDistanceYards: number;
  hasLanded: boolean;
  moving: boolean;
  sunk: boolean;
  strokes: number;
  waterPenaltyCount: number;
}

export interface GolfStepEvents {
  landed?: boolean;
  landSurface?: GolfSurface;
  treeHit?: boolean;
  foliageHit?: boolean;
  waterSplash?: boolean;
  outOfBounds?: boolean;
  sunk?: boolean;
  stopped?: boolean;
  stopSurface?: GolfSurface;
  carryYards?: number;
  totalYards?: number;
}

export interface GolfTrajectoryPoint {
  x: number;
  y: number;
  z: number;
}

export interface GolfTrajectoryPreview {
  points: GolfTrajectoryPoint[];
  flightEndIndex: number;
  landing: { x: number; y: number; z: number; surface: GolfSurface } | null;
  carryYards: number;
  totalYards: number;
}

function pointInRotatedEllipseNorm(
  px: number,
  pz: number,
  e: Pick<GolfEllipseZone, 'x' | 'z' | 'rx' | 'rz' | 'rot'>,
  expand = 0
): number {
  const rot = e.rot ?? 0;
  const cos = Math.cos(-rot);
  const sin = Math.sin(-rot);
  const dx = px - e.x;
  const dz = pz - e.z;
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  const rx = Math.max(0.1, e.rx + expand);
  const rz = Math.max(0.1, e.rz + expand);
  return (lx * lx) / (rx * rx) + (lz * lz) / (rz * rz);
}

function distToTaperedCapsule(
  px: number,
  pz: number,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  r1: number,
  r2: number
): number {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const lenSq = dx * dx + dz * dz;
  const t =
    lenSq < 1e-6
      ? 0
      : Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / lenSq));
  const dist = Math.hypot(px - (x1 + dx * t), pz - (z1 + dz * t));
  const radius = r1 + (r2 - r1) * t;
  return dist - radius;
}

export function sampleSurface(
  hole: GolfHoleDef,
  x: number,
  z: number
): { surface: GolfSurface; slopeX: number; slopeZ: number } {
  // 1. Putting greens have top priority
  for (const g of hole.greens) {
    if (pointInRotatedEllipseNorm(x, z, g, 0) <= 1) {
      return {
        surface: 'green',
        slopeX: g.slopeX ?? 0,
        slopeZ: g.slopeZ ?? 0,
      };
    }
  }
  // 2. Fringe collar around every green
  for (const g of hole.greens) {
    if (pointInRotatedEllipseNorm(x, z, g, 1.45) <= 1) {
      return {
        surface: 'fringe',
        slopeX: (g.slopeX ?? 0) * 0.5,
        slopeZ: (g.slopeZ ?? 0) * 0.5,
      };
    }
  }
  // 3. Water hazards
  for (const w of hole.waters) {
    if (pointInRotatedEllipseNorm(x, z, w, 0) <= 1) {
      return { surface: 'water', slopeX: 0, slopeZ: 0 };
    }
  }
  // 4. Sculpted sand bunkers
  for (const b of hole.bunkers) {
    if (pointInRotatedEllipseNorm(x, z, b, 0) <= 1) {
      return { surface: 'sand', slopeX: 0, slopeZ: 0 };
    }
  }
  // 5. Tee box
  const tb = hole.teeBox;
  if (Math.abs(x - tb.x) <= tb.w * 0.5 && Math.abs(z - tb.z) <= tb.d * 0.5) {
    return { surface: 'tee', slopeX: 0, slopeZ: 0 };
  }
  // 6. Mowed fairways
  for (const f of hole.fairways) {
    if (distToTaperedCapsule(x, z, f.x1, f.z1, f.x2, f.z2, f.r1, f.r2) <= 0) {
      return { surface: 'fairway', slopeX: 0, slopeZ: 0 };
    }
  }
  // 7. Parkland rough
  return { surface: 'rough', slopeX: 0, slopeZ: 0 };
}

export function getTerrainHeight(hole: GolfHoleDef, x: number, z: number): number {
  for (const g of hole.greens) {
    const n = pointInRotatedEllipseNorm(x, z, g, 0);
    if (n <= 1) {
      return 0.06 + (1 - n) * 0.05;
    }
  }
  for (const g of hole.greens) {
    const n = pointInRotatedEllipseNorm(x, z, g, 1.45);
    if (n <= 1) {
      return 0.04;
    }
  }
  for (const b of hole.bunkers) {
    const n = pointInRotatedEllipseNorm(x, z, b, 0);
    if (n <= 1) {
      return -0.14 * (1 - n);
    }
  }
  for (const w of hole.waters) {
    const n = pointInRotatedEllipseNorm(x, z, w, 0);
    if (n <= 1) {
      return -0.18;
    }
  }
  const tb = hole.teeBox;
  if (Math.abs(x - tb.x) <= tb.w * 0.5 && Math.abs(z - tb.z) <= tb.d * 0.5) {
    return 0.04;
  }
  for (const f of hole.fairways) {
    if (distToTaperedCapsule(x, z, f.x1, f.z1, f.x2, f.z2, f.r1, f.r2) <= 0) {
      return 0.025;
    }
  }
  return 0;
}

export function createInitialBallState(hole: GolfHoleDef): GolfBallSimState {
  const startY = getTerrainHeight(hole, hole.tee.x, hole.tee.z);
  return {
    x: hole.tee.x,
    y: startY,
    z: hole.tee.z,
    vx: 0,
    vy: 0,
    vz: 0,
    airborne: false,
    backspin: 0,
    lastClubId: 'driver',
    lastSafeX: hole.tee.x,
    lastSafeZ: hole.tee.z,
    shotStartX: hole.tee.x,
    shotStartZ: hole.tee.z,
    shotDistanceYards: 0,
    carryDistanceYards: 0,
    hasLanded: false,
    moving: false,
    sunk: false,
    strokes: 0,
    waterPenaltyCount: 0,
  };
}

const AIR_DRAG = 0.022;
const WIND_ACCEL_SCALE = 0.075;

function getSurfaceRollDrag(surface: GolfSurface): number {
  switch (surface) {
    case 'green':
      return 1.35;
    case 'fringe':
      return 2.05;
    case 'tee':
    case 'fairway':
      return 2.55;
    case 'rough':
      return 5.6;
    case 'sand':
      return 8.8;
    case 'water':
      return 10;
  }
}

export function getLieEfficiency(surface: GolfSurface, clubId: GolfClubId): number {
  const club = GOLF_CLUBS[clubId];
  if (surface === 'rough') return club.roughEff;
  if (surface === 'sand') return club.sandEff;
  return 1.0;
}

export function launchGolfShot(
  ball: GolfBallSimState,
  hole: GolfHoleDef,
  yaw: number,
  power: number,
  clubId: GolfClubId
): void {
  const clampedPower = Math.max(0.06, Math.min(1.06, power));
  const club = GOLF_CLUBS[clubId];
  const { surface } = sampleSurface(hole, ball.x, ball.z);
  const lieEff = getLieEfficiency(surface, clubId);

  ball.lastSafeX = ball.x;
  ball.lastSafeZ = ball.z;
  ball.shotStartX = ball.x;
  ball.shotStartZ = ball.z;
  ball.shotDistanceYards = 0;
  ball.carryDistanceYards = 0;
  ball.hasLanded = false;
  ball.lastClubId = clubId;

  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);

  if (club.loftDeg <= 0) {
    // Ground roll (Putter)
    const speed = (0.65 + clampedPower * club.launchSpeed) * lieEff;
    ball.vx = fx * speed;
    ball.vz = fz * speed;
    ball.vy = 0;
    ball.airborne = false;
    ball.backspin = 0;
    ball.hasLanded = true;
  } else {
    // Lofted 3D ball flight
    const speed = (1.8 + clampedPower * club.launchSpeed) * lieEff;
    const loftRad = (club.loftDeg * Math.PI) / 180;
    const horiz = speed * Math.cos(loftRad);
    ball.vx = fx * horiz;
    ball.vz = fz * horiz;
    ball.vy = speed * Math.sin(loftRad);
    ball.airborne = true;
    ball.backspin = club.backspin * clampedPower;
  }

  ball.moving = true;
  ball.strokes += 1;
}

function resetToLastSafeLie(ball: GolfBallSimState, hole: GolfHoleDef): void {
  ball.x = ball.lastSafeX;
  ball.z = ball.lastSafeZ;
  ball.y = getTerrainHeight(hole, ball.x, ball.z);
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.airborne = false;
  ball.backspin = 0;
  ball.moving = false;
  ball.strokes += 1;
}

export function stepGolfBall(
  ball: GolfBallSimState,
  hole: GolfHoleDef,
  dt: number
): GolfStepEvents {
  const events: GolfStepEvents = {};
  if (!ball.moving || ball.sunk) return events;

  const clampedDt = Math.min(dt, 0.05);
  const substeps = 4;
  const subDt = clampedDt / substeps;
  const club = GOLF_CLUBS[ball.lastClubId];

  for (let s = 0; s < substeps; s++) {
    const groundY = getTerrainHeight(hole, ball.x, ball.z);

    if (ball.airborne || ball.y > groundY + 0.015 || ball.vy > 0.05) {
      ball.airborne = true;
      ball.vy -= GOLF_GRAVITY * subDt;

      // Mild aerodynamic drag + wind drift
      const dragFactor = Math.max(0, 1 - AIR_DRAG * subDt);
      ball.vx *= dragFactor;
      ball.vz *= dragFactor;
      ball.vx += hole.wind.x * WIND_ACCEL_SCALE * subDt;
      ball.vz += hole.wind.z * WIND_ACCEL_SCALE * subDt;

      ball.x += ball.vx * subDt;
      ball.y += ball.vy * subDt;
      ball.z += ball.vz * subDt;

      // Tree trunk & foliage collision in flight
      for (const tree of hole.trees) {
        const dx = ball.x - tree.x;
        const dz = ball.z - tree.z;
        const dist = Math.hypot(dx, dz);
        const trunkR = 0.38 * tree.scale;
        const canopyR = tree.kind === 'pine' ? 1.85 * tree.scale : 2.35 * tree.scale;
        const canopyMinY = tree.kind === 'pine' ? 1.5 * tree.scale : 2.6 * tree.scale;
        const canopyMaxY = tree.kind === 'pine' ? 6.8 * tree.scale : 6.4 * tree.scale;

        if (dist < trunkR && ball.y < 3.4 * tree.scale) {
          const nx = dist > 1e-4 ? dx / dist : 1;
          const nz = dist > 1e-4 ? dz / dist : 0;
          ball.x = tree.x + nx * (trunkR + 0.06);
          ball.z = tree.z + nz * (trunkR + 0.06);
          const vn = ball.vx * nx + ball.vz * nz;
          if (vn < 0) {
            ball.vx -= 1.62 * vn * nx;
            ball.vz -= 1.62 * vn * nz;
            ball.vx *= 0.72;
            ball.vz *= 0.72;
          }
          events.treeHit = true;
        } else if (dist < canopyR && ball.y >= canopyMinY && ball.y <= canopyMaxY) {
          const damp = Math.pow(0.28, subDt * 6);
          ball.vx *= damp;
          ball.vz *= damp;
          if (ball.vy > 0) ball.vy *= 0.78;
          events.foliageHit = true;
        }
      }

      // Ground impact check
      const nextGroundY = getTerrainHeight(hole, ball.x, ball.z);
      if (ball.y <= nextGroundY) {
        ball.y = nextGroundY;
        const hit = sampleSurface(hole, ball.x, ball.z);

        if (!ball.hasLanded) {
          ball.hasLanded = true;
          ball.carryDistanceYards = Math.round(
            Math.hypot(ball.x - ball.shotStartX, ball.z - ball.shotStartZ) * YARDS_PER_UNIT
          );
          events.landed = true;
          events.landSurface = hit.surface;
          events.carryYards = ball.carryDistanceYards;
        }

        if (hit.surface === 'water') {
          ball.waterPenaltyCount += 1;
          events.waterSplash = true;
          resetToLastSafeLie(ball, hole);
          return events;
        }

        // Bounce & spin response by landing surface
        let restitution = club.rollBounce;
        let horizKeep = 0.78 - ball.backspin * 0.42;

        if (hit.surface === 'sand') {
          restitution = 0.08;
          horizKeep = 0.24;
        } else if (hit.surface === 'green' || hit.surface === 'fringe') {
          restitution = club.rollBounce * 0.72;
          horizKeep = Math.max(0.26, 0.72 - ball.backspin * 0.56);
        } else if (hit.surface === 'rough') {
          restitution = club.rollBounce * 0.42;
          horizKeep = 0.58;
        }

        const impactVy = Math.abs(ball.vy);
        ball.vx *= horizKeep;
        ball.vz *= horizKeep;
        ball.backspin *= 0.35;

        if (impactVy * restitution < 1.15) {
          ball.vy = 0;
          ball.airborne = false;
        } else {
          ball.vy = impactVy * restitution;
        }
      }
    } else {
      // Rolling on turf
      const surf = sampleSurface(hole, ball.x, ball.z);
      if (surf.surface === 'water') {
        ball.waterPenaltyCount += 1;
        events.waterSplash = true;
        resetToLastSafeLie(ball, hole);
        return events;
      }

      // Apply subtle green slope acceleration
      ball.vx += surf.slopeX * subDt;
      ball.vz += surf.slopeZ * subDt;

      // Apply realistic rolling friction
      const speed = Math.hypot(ball.vx, ball.vz);
      const drag = getSurfaceRollDrag(surf.surface);
      if (speed > 0.001) {
        const nextSpeed = Math.max(0, speed - drag * subDt);
        const scale = nextSpeed / speed;
        ball.vx *= scale;
        ball.vz *= scale;
      }

      ball.x += ball.vx * subDt;
      ball.z += ball.vz * subDt;
      ball.y = getTerrainHeight(hole, ball.x, ball.z);

      // Ground tree trunk collisions
      for (const tree of hole.trees) {
        const dx = ball.x - tree.x;
        const dz = ball.z - tree.z;
        const dist = Math.hypot(dx, dz);
        const trunkR = 0.38 * tree.scale;
        if (dist < trunkR) {
          const nx = dist > 1e-4 ? dx / dist : 1;
          const nz = dist > 1e-4 ? dz / dist : 0;
          ball.x = tree.x + nx * (trunkR + 0.05);
          ball.z = tree.z + nz * (trunkR + 0.05);
          const vn = ball.vx * nx + ball.vz * nz;
          if (vn < 0) {
            ball.vx -= 1.55 * vn * nx;
            ball.vz -= 1.55 * vn * nz;
          }
          events.treeHit = true;
        }
      }
    }

    // Cup capture check (only on ground or very low hop)
    const groundAtBall = getTerrainHeight(hole, ball.x, ball.z);
    const cupDist = Math.hypot(ball.x - hole.cup.x, ball.z - hole.cup.z);
    const hSpeed = Math.hypot(ball.vx, ball.vz);
    if (cupDist <= GOLF_CUP_RADIUS && ball.y - groundAtBall < 0.28 && hSpeed < 6.8) {
      ball.x = hole.cup.x;
      ball.z = hole.cup.z;
      ball.y = groundAtBall - 0.14;
      ball.vx = 0;
      ball.vy = 0;
      ball.vz = 0;
      ball.airborne = false;
      ball.moving = false;
      ball.sunk = true;
      ball.shotDistanceYards = Math.round(
        Math.hypot(ball.x - ball.shotStartX, ball.z - ball.shotStartZ) * YARDS_PER_UNIT
      );
      events.sunk = true;
      events.totalYards = ball.shotDistanceYards;
      return events;
    }

    // Out-of-bounds parkland fence check
    if (
      ball.x < hole.bounds.minX ||
      ball.x > hole.bounds.maxX ||
      ball.z < hole.bounds.minZ ||
      ball.z > hole.bounds.maxZ
    ) {
      events.outOfBounds = true;
      resetToLastSafeLie(ball, hole);
      return events;
    }
  }

  // Stop check
  const finalSpeed = Math.hypot(ball.vx, ball.vz);
  if (!ball.airborne && finalSpeed < 0.14) {
    const finalSurf = sampleSurface(hole, ball.x, ball.z);
    if (finalSurf.surface === 'water') {
      ball.waterPenaltyCount += 1;
      events.waterSplash = true;
      resetToLastSafeLie(ball, hole);
      return events;
    }
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    ball.moving = false;
    ball.shotDistanceYards = Math.round(
      Math.hypot(ball.x - ball.shotStartX, ball.z - ball.shotStartZ) * YARDS_PER_UNIT
    );
    events.stopped = true;
    events.stopSurface = finalSurf.surface;
    events.totalYards = ball.shotDistanceYards;
  }

  return events;
}

export function computeTrajectoryPreview(
  ball: GolfBallSimState,
  hole: GolfHoleDef,
  yaw: number,
  power: number,
  clubId: GolfClubId
): GolfTrajectoryPreview {
  const club = GOLF_CLUBS[clubId];
  const sim: GolfBallSimState = {
    ...ball,
    moving: false,
    sunk: false,
    strokes: 0,
    waterPenaltyCount: 0,
  };
  launchGolfShot(sim, hole, yaw, power, clubId);

  const points: GolfTrajectoryPoint[] = [{ x: sim.x, y: sim.y + 0.08, z: sim.z }];
  let landing: GolfTrajectoryPreview['landing'] = null;
  let flightEndIndex = -1;
  const maxSteps = club.kind === 'putter' ? 75 : 160;
  const dt = 0.04;

  for (let i = 0; i < maxSteps; i++) {
    const ev = stepGolfBall(sim, hole, dt);
    if (ev.waterSplash || ev.outOfBounds) {
      if (club.kind !== 'putter' && !landing) {
        landing = {
          x: points[points.length - 1].x,
          y: points[points.length - 1].y,
          z: points[points.length - 1].z,
          surface: 'water',
        };
        flightEndIndex = points.length - 1;
      }
      break;
    }
    points.push({ x: sim.x, y: Math.max(getTerrainHeight(hole, sim.x, sim.z) + 0.07, sim.y + 0.05), z: sim.z });
    if (ev.landed && !landing && club.kind !== 'putter') {
      landing = {
        x: sim.x,
        y: getTerrainHeight(hole, sim.x, sim.z) + 0.08,
        z: sim.z,
        surface: ev.landSurface ?? 'fairway',
      };
      flightEndIndex = points.length - 1;
      // Show a brief roll preview after landing then stop so the arc stays clean
      for (let r = 0; r < 14; r++) {
        const rev = stepGolfBall(sim, hole, dt);
        points.push({ x: sim.x, y: getTerrainHeight(hole, sim.x, sim.z) + 0.07, z: sim.z });
        if (rev.stopped || rev.sunk || rev.waterSplash) break;
      }
      break;
    }
    if (ev.stopped || ev.sunk) break;
  }

  const endPt = points[points.length - 1];
  if (flightEndIndex < 0) {
    flightEndIndex = points.length - 1;
  }
  if (!landing && club.kind === 'putter') {
    landing = {
      x: endPt.x,
      y: getTerrainHeight(hole, endPt.x, endPt.z) + 0.08,
      z: endPt.z,
      surface: sampleSurface(hole, endPt.x, endPt.z).surface,
    };
  }

  const carryYards = landing
    ? Math.round(Math.hypot(landing.x - ball.x, landing.z - ball.z) * YARDS_PER_UNIT)
    : Math.round(Math.hypot(endPt.x - ball.x, endPt.z - ball.z) * YARDS_PER_UNIT);
  const totalYards = Math.round(Math.hypot(endPt.x - ball.x, endPt.z - ball.z) * YARDS_PER_UNIT);

  return { points, flightEndIndex, landing, carryYards, totalYards };
}
