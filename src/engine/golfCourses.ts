export const YARDS_PER_UNIT = 2.5;
export const GOLF_GRAVITY = 10.5;
export const GOLF_BALL_RADIUS = 0.09;
export const GOLF_CUP_RADIUS = 0.36;

export const GOLF_BALL_COLORS = [
  '#f8fafc', // crisp pearl white
  '#fde047', // tour yellow
  '#fb7185', // coral
  '#38bdf8', // sky
  '#a78bfa', // violet
  '#4ade80', // mint
  '#fb923c', // orange
  '#f472b6', // pink
];

export type GolfClubId =
  | 'driver'
  | 'wood3'
  | 'iron5'
  | 'iron7'
  | 'pw'
  | 'sw'
  | 'putter';

export type GolfClubKind = 'wood' | 'iron' | 'wedge' | 'putter';

export type GolfSurface =
  | 'tee'
  | 'fairway'
  | 'fringe'
  | 'green'
  | 'rough'
  | 'sand'
  | 'water';

export interface GolfClubSpec {
  id: GolfClubId;
  name: string;
  shortLabel: string;
  keyNum: number;
  kind: GolfClubKind;
  maxYards: number;
  launchSpeed: number;
  loftDeg: number;
  backspin: number;
  roughEff: number;
  sandEff: number;
  rollBounce: number;
  color: string;
}

export const GOLF_CLUB_ORDER: GolfClubId[] = [
  'driver',
  'wood3',
  'iron5',
  'iron7',
  'pw',
  'sw',
  'putter',
];

export const GOLF_CLUBS: Record<GolfClubId, GolfClubSpec> = {
  driver: {
    id: 'driver',
    name: 'Driver (1W)',
    shortLabel: 'DR',
    keyNum: 1,
    kind: 'wood',
    maxYards: 255,
    launchSpeed: 42.5,
    loftDeg: 16,
    backspin: 0.06,
    roughEff: 0.72,
    sandEff: 0.48,
    rollBounce: 0.46,
    color: '#38bdf8',
  },
  wood3: {
    id: 'wood3',
    name: '3-Wood',
    shortLabel: '3W',
    keyNum: 2,
    kind: 'wood',
    maxYards: 215,
    launchSpeed: 36.2,
    loftDeg: 19,
    backspin: 0.12,
    roughEff: 0.8,
    sandEff: 0.56,
    rollBounce: 0.4,
    color: '#60a5fa',
  },
  iron5: {
    id: 'iron5',
    name: '5-Iron',
    shortLabel: '5I',
    keyNum: 3,
    kind: 'iron',
    maxYards: 180,
    launchSpeed: 30.6,
    loftDeg: 25,
    backspin: 0.24,
    roughEff: 0.88,
    sandEff: 0.64,
    rollBounce: 0.34,
    color: '#a78bfa',
  },
  iron7: {
    id: 'iron7',
    name: '7-Iron',
    shortLabel: '7I',
    keyNum: 4,
    kind: 'iron',
    maxYards: 150,
    launchSpeed: 26.2,
    loftDeg: 32,
    backspin: 0.38,
    roughEff: 0.92,
    sandEff: 0.7,
    rollBounce: 0.26,
    color: '#c084fc',
  },
  pw: {
    id: 'pw',
    name: 'Pitching Wedge',
    shortLabel: 'PW',
    keyNum: 5,
    kind: 'wedge',
    maxYards: 115,
    launchSpeed: 22.0,
    loftDeg: 42,
    backspin: 0.56,
    roughEff: 0.95,
    sandEff: 0.8,
    rollBounce: 0.18,
    color: '#fbbf24',
  },
  sw: {
    id: 'sw',
    name: 'Sand Wedge',
    shortLabel: 'SW',
    keyNum: 6,
    kind: 'wedge',
    maxYards: 75,
    launchSpeed: 18.2,
    loftDeg: 54,
    backspin: 0.74,
    roughEff: 0.96,
    sandEff: 0.96,
    rollBounce: 0.11,
    color: '#fb923c',
  },
  putter: {
    id: 'putter',
    name: 'Putter',
    shortLabel: 'PT',
    keyNum: 7,
    kind: 'putter',
    maxYards: 38,
    launchSpeed: 6.4,
    loftDeg: 0,
    backspin: 0,
    roughEff: 0.55,
    sandEff: 0.32,
    rollBounce: 0,
    color: '#4ade80',
  },
};

export function recommendClub(
  distYards: number,
  surface: GolfSurface,
  onTee: boolean
): GolfClubId {
  if ((surface === 'green' || surface === 'fringe') && distYards <= 36) {
    return 'putter';
  }
  if (surface === 'sand') {
    return distYards > 82 ? 'pw' : 'sw';
  }
  if (distYards <= 24 && (surface === 'fairway' || surface === 'fringe')) {
    return 'putter';
  }
  if (distYards <= 72) return 'sw';
  if (distYards <= 112) return 'pw';
  if (distYards <= 148) return 'iron7';
  if (distYards <= 178) return 'iron5';
  if (distYards <= 215) return 'wood3';
  return onTee ? 'driver' : 'wood3';
}

export interface GolfCapsuleZone {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  r1: number;
  r2: number;
}

export interface GolfEllipseZone {
  x: number;
  z: number;
  rx: number;
  rz: number;
  rot?: number;
  surface: 'green' | 'sand' | 'water' | 'tee' | 'fairway';
  slopeX?: number;
  slopeZ?: number;
}

export interface GolfTeeBox {
  x: number;
  z: number;
  w: number;
  d: number;
  rot?: number;
}

export interface GolfTree {
  x: number;
  z: number;
  kind: 'oak' | 'pine';
  scale: number;
}

export interface GolfYardageMarker {
  x: number;
  z: number;
  yards: 100 | 150 | 200;
}

export interface GolfHoleDef {
  id: number;
  name: string;
  subtitle: string;
  par: 3 | 4 | 5;
  yards: number;
  tee: { x: number; z: number };
  cup: { x: number; z: number };
  initialYaw: number;
  wind: { x: number; z: number; mph: number };
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  teeBox: GolfTeeBox;
  fairways: GolfCapsuleZone[];
  greens: GolfEllipseZone[];
  bunkers: GolfEllipseZone[];
  waters: GolfEllipseZone[];
  trees: GolfTree[];
  yardageMarkers: GolfYardageMarker[];
}

function yawToward(fromX: number, fromZ: number, toX: number, toZ: number): number {
  return Math.atan2(toX - fromX, toZ - fromZ);
}

function makeWind(angleDeg: number, mph: number): { x: number; z: number; mph: number } {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: Number((Math.sin(rad) * mph).toFixed(2)),
    z: Number((Math.cos(rad) * mph).toFixed(2)),
    mph,
  };
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function distToSegment(
  px: number,
  pz: number,
  x1: number,
  z1: number,
  x2: number,
  z2: number
): { dist: number; t: number } {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) return { dist: Math.hypot(px - x1, pz - z1), t: 0 };
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / lenSq));
  return {
    dist: Math.hypot(px - (x1 + dx * t), pz - (z1 + dz * t)),
    t,
  };
}

function pointNearEllipse(
  px: number,
  pz: number,
  e: { x: number; z: number; rx: number; rz: number; rot?: number },
  pad: number
): boolean {
  const rot = e.rot ?? 0;
  const cos = Math.cos(-rot);
  const sin = Math.sin(-rot);
  const dx = px - e.x;
  const dz = pz - e.z;
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  const rx = e.rx + pad;
  const rz = e.rz + pad;
  return (lx * lx) / (rx * rx) + (lz * lz) / (rz * rz) <= 1;
}

function isClearForTree(
  x: number,
  z: number,
  hole: Pick<GolfHoleDef, 'tee' | 'cup' | 'teeBox' | 'fairways' | 'greens' | 'bunkers' | 'waters'>,
  fairwayPad: number
): boolean {
  if (Math.hypot(x - hole.tee.x, z - hole.tee.z) < 8.5) return false;
  if (Math.hypot(x - hole.cup.x, z - hole.cup.z) < 12) return false;
  // Clear direct sightline cone immediately in front of the tee
  const fwdX = Math.sin(yawToward(hole.tee.x, hole.tee.z, hole.cup.x, hole.cup.z));
  const fwdZ = Math.cos(yawToward(hole.tee.x, hole.tee.z, hole.cup.x, hole.cup.z));
  const relX = x - hole.tee.x;
  const relZ = z - hole.tee.z;
  const along = relX * fwdX + relZ * fwdZ;
  const perp = Math.abs(relX * fwdZ - relZ * fwdX);
  if (along > -2 && along < 18 && perp < 7.5) return false;

  for (const f of hole.fairways) {
    const { dist, t } = distToSegment(x, z, f.x1, f.z1, f.x2, f.z2);
    const r = f.r1 + (f.r2 - f.r1) * t;
    if (dist < r + fairwayPad) return false;
  }
  for (const g of hole.greens) {
    if (pointNearEllipse(x, z, g, fairwayPad + 3.2)) return false;
  }
  for (const b of hole.bunkers) {
    if (pointNearEllipse(x, z, b, 3.6)) return false;
  }
  for (const w of hole.waters) {
    if (pointNearEllipse(x, z, w, 4.2)) return false;
  }
  return true;
}

function finalizeHole(
  spec: Omit<GolfHoleDef, 'initialYaw' | 'trees'> & { aimTarget?: { x: number; z: number } },
  treeDensity = 54,
  preferPineRatio = 0.45
): GolfHoleDef {
  const aim = spec.aimTarget ?? spec.cup;
  const initialYaw = yawToward(spec.tee.x, spec.tee.z, aim.x, aim.z);
  const rand = seededRand(spec.id * 9187 + 313);
  const trees: GolfTree[] = [];

  // Scatter natural tree-lined parkland corridors along bounds
  const spanX = spec.bounds.maxX - spec.bounds.minX;
  const spanZ = spec.bounds.maxZ - spec.bounds.minZ;
  let attempts = 0;
  while (trees.length < treeDensity && attempts < treeDensity * 16) {
    attempts++;
    const x = spec.bounds.minX + 5 + rand() * (spanX - 10);
    const z = spec.bounds.minZ + 5 + rand() * (spanZ - 10);
    if (!isClearForTree(x, z, spec, 5.8)) continue;
    let tooClose = false;
    for (const other of trees) {
      if (Math.hypot(x - other.x, z - other.z) < 6.4) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;
    trees.push({
      x: Number(x.toFixed(1)),
      z: Number(z.toFixed(1)),
      kind: rand() < preferPineRatio ? 'pine' : 'oak',
      scale: Number((0.88 + rand() * 0.48).toFixed(2)),
    });
  }

  // Also add framing backdrop pines behind the green
  const backDirX = -Math.sin(initialYaw);
  const backDirZ = -Math.cos(initialYaw);
  const perpX = -backDirZ;
  const perpZ = backDirX;
  for (let i = -3; i <= 3; i++) {
    const bx = spec.cup.x - backDirX * (16 + rand() * 5) + perpX * (i * 8.5 + (rand() - 0.5) * 3);
    const bz = spec.cup.z - backDirZ * (16 + rand() * 5) + perpZ * (i * 8.5 + (rand() - 0.5) * 3);
    if (
      bx > spec.bounds.minX + 4 &&
      bx < spec.bounds.maxX - 4 &&
      bz > spec.bounds.minZ + 4 &&
      bz < spec.bounds.maxZ - 4 &&
      isClearForTree(bx, bz, spec, 4.5)
    ) {
      trees.push({
        x: Number(bx.toFixed(1)),
        z: Number(bz.toFixed(1)),
        kind: i % 2 === 0 ? 'pine' : 'oak',
        scale: Number((1.0 + rand() * 0.38).toFixed(2)),
      });
    }
  }

  const { aimTarget: _unused, ...rest } = spec;
  void _unused;
  return {
    ...rest,
    initialYaw,
    trees,
  };
}

export const GOLF_HOLES: GolfHoleDef[] = [
  // 1. Oakridge Opening — Par 4, 345 yd (138 u)
  finalizeHole(
    {
      id: 1,
      name: 'Oakridge Opening',
      subtitle: 'Wide parkland fairway flanked by oaks & greenside sand',
      par: 4,
      yards: 345,
      tee: { x: 0, z: 68 },
      cup: { x: 0, z: -70 },
      wind: makeWind(70, 5),
      bounds: { minX: -52, maxX: 52, minZ: -96, maxZ: 88 },
      teeBox: { x: 0, z: 68, w: 10, d: 6 },
      fairways: [
        { x1: 0, z1: 58, x2: 0, z2: 8, r1: 11.5, r2: 14 },
        { x1: 0, z1: 8, x2: 0, z2: -54, r1: 14, r2: 10.5 },
      ],
      greens: [
        { x: 0, z: -69, rx: 11.5, rz: 9.5, surface: 'green', slopeX: -0.18, slopeZ: 0.1 },
      ],
      bunkers: [
        { x: -16, z: -6, rx: 5.5, rz: 8, rot: 0.15, surface: 'sand' },
        { x: 16.5, z: -18, rx: 4.8, rz: 7, rot: -0.2, surface: 'sand' },
        { x: -12.5, z: -61, rx: 6.2, rz: 4.2, rot: 0.35, surface: 'sand' },
        { x: 12, z: -74, rx: 4.8, rz: 5.5, rot: -0.3, surface: 'sand' },
      ],
      waters: [],
      yardageMarkers: [
        { x: 15, z: -30, yards: 100 },
        { x: -15, z: -10, yards: 150 },
        { x: 16, z: 10, yards: 200 },
      ],
    },
    60,
    0.35
  ),

  // 2. Lakeview Par 3 — Par 3, 155 yd (62 u)
  finalizeHole(
    {
      id: 2,
      name: 'Lakeview Par 3',
      subtitle: 'Crisp iron carry over calm parkland water to a wide green',
      par: 3,
      yards: 155,
      tee: { x: 0, z: 31 },
      cup: { x: -2, z: -31 },
      wind: makeWind(250, 7),
      bounds: { minX: -54, maxX: 54, minZ: -58, maxZ: 54 },
      teeBox: { x: 0, z: 31, w: 10, d: 6 },
      fairways: [{ x1: 0, z1: 24, x2: -1, z2: 14, r1: 8.5, r2: 8 }],
      greens: [
        { x: -1, z: -30, rx: 13.5, rz: 9.2, rot: -0.1, surface: 'green', slopeX: 0.14, slopeZ: 0.22 },
      ],
      bunkers: [
        { x: 12, z: -29, rx: 5.2, rz: 6.5, rot: -0.25, surface: 'sand' },
        { x: -6, z: -42.5, rx: 7.2, rz: 4.0, rot: 0.1, surface: 'sand' },
      ],
      waters: [
        { x: 0, z: -1, rx: 28, rz: 14.5, rot: 0.06, surface: 'water' },
      ],
      yardageMarkers: [{ x: 11, z: 16, yards: 150 }],
    },
    46,
    0.45
  ),

  // 3. Pine Bend — Par 4, 385 yd (dogleg right)
  finalizeHole(
    {
      id: 3,
      name: 'Pine Bend',
      subtitle: 'Classic dogleg right around tall pines & a corner trap',
      par: 4,
      yards: 385,
      tee: { x: -20, z: 74 },
      cup: { x: 40, z: -56 },
      aimTarget: { x: -16, z: -10 },
      wind: makeWind(115, 6),
      bounds: { minX: -66, maxX: 84, minZ: -86, maxZ: 96 },
      teeBox: { x: -20, z: 74, w: 10, d: 6 },
      fairways: [
        { x1: -20, z1: 64, x2: -16, z2: -6, r1: 11, r2: 14.5 },
        { x1: -16, z1: -6, x2: 32, z2: -44, r1: 14.5, r2: 10.5 },
      ],
      greens: [
        { x: 40, z: -55, rx: 11.5, rz: 9.5, rot: 0.65, surface: 'green', slopeX: -0.22, slopeZ: -0.1 },
      ],
      bunkers: [
        { x: 2, z: -2, rx: 6.0, rz: 8.5, rot: 0.45, surface: 'sand' },
        { x: -33, z: -12, rx: 5.0, rz: 7.5, rot: -0.15, surface: 'sand' },
        { x: 28, z: -61, rx: 5.8, rz: 4.5, rot: 0.7, surface: 'sand' },
      ],
      waters: [],
      yardageMarkers: [
        { x: 10, z: -14, yards: 150 },
        { x: 25, z: -28, yards: 100 },
        { x: -2, z: 18, yards: 200 },
      ],
    },
    68,
    0.72
  ),

  // 4. Meadow Valley — Par 5, 495 yd
  finalizeHole(
    {
      id: 4,
      name: 'Meadow Valley',
      subtitle: 'Reaching Par 5 with a right-side lake guarding the turn',
      par: 5,
      yards: 495,
      tee: { x: -10, z: 98 },
      cup: { x: 14, z: -98 },
      aimTarget: { x: -12, z: 10 },
      wind: makeWind(195, 8),
      bounds: { minX: -62, maxX: 68, minZ: -126, maxZ: 118 },
      teeBox: { x: -10, z: 98, w: 10.5, d: 6 },
      fairways: [
        { x1: -10, z1: 88, x2: -12, z2: 18, r1: 12, r2: 14.5 },
        { x1: -12, z1: 18, x2: -4, z2: -36, r1: 14.5, r2: 13.5 },
        { x1: -4, z1: -36, x2: 12, z2: -82, r1: 13.5, r2: 11 },
      ],
      greens: [
        { x: 14, z: -97, rx: 12, rz: 10, rot: 0.15, surface: 'green', slopeX: 0.18, slopeZ: 0.12 },
      ],
      bunkers: [
        { x: -27, z: 8, rx: 5.5, rz: 8.5, rot: 0.1, surface: 'sand' },
        { x: -18, z: -48, rx: 5.2, rz: 7.5, rot: 0.25, surface: 'sand' },
        { x: 1, z: -91, rx: 6.0, rz: 4.5, rot: 0.35, surface: 'sand' },
        { x: 28, z: -98, rx: 4.8, rz: 6.8, rot: -0.2, surface: 'sand' },
      ],
      waters: [
        { x: 22, z: -8, rx: 16.5, rz: 24, rot: -0.18, surface: 'water' },
      ],
      yardageMarkers: [
        { x: 10, z: -56, yards: 100 },
        { x: -18, z: -36, yards: 150 },
        { x: -24, z: -12, yards: 200 },
      ],
    },
    76,
    0.42
  ),

  // 5. Peninsula Green — Par 3, 140 yd
  finalizeHole(
    {
      id: 5,
      name: 'Peninsula Green',
      subtitle: 'Iconic island green surrounded by shimmering deep water',
      par: 3,
      yards: 140,
      tee: { x: 0, z: 28 },
      cup: { x: 0, z: -28 },
      wind: makeWind(310, 9),
      bounds: { minX: -52, maxX: 52, minZ: -56, maxZ: 50 },
      teeBox: { x: 0, z: 28, w: 10, d: 6 },
      fairways: [
        { x1: 0, z1: 21, x2: 0, z2: 14, r1: 7.5, r2: 6.5 },
        // Small narrow walkway bridge behind green visually ties to land
        { x1: 0, z1: -36, x2: 0, z2: -45, r1: 4.5, r2: 7 },
      ],
      greens: [
        { x: 0, z: -27, rx: 10.5, rz: 9.2, surface: 'green', slopeX: -0.1, slopeZ: 0.16 },
      ],
      bunkers: [
        { x: 8.5, z: -33, rx: 3.6, rz: 3.2, rot: -0.35, surface: 'sand' },
      ],
      waters: [
        { x: -19, z: -22, rx: 15, rz: 20, surface: 'water' },
        { x: 19, z: -22, rx: 15, rz: 20, surface: 'water' },
        { x: 0, z: -6, rx: 24, rz: 12.5, surface: 'water' },
      ],
      yardageMarkers: [{ x: 10, z: 16, yards: 150 }],
    },
    44,
    0.35
  ),

  // 6. Cypress Creek — Par 4, 365 yd
  finalizeHole(
    {
      id: 6,
      name: 'Cypress Creek',
      subtitle: 'Lay up short of the creek or bomb Driver across the water',
      par: 4,
      yards: 365,
      tee: { x: 0, z: 73 },
      cup: { x: -4, z: -73 },
      wind: makeWind(20, 6),
      bounds: { minX: -58, maxX: 58, minZ: -100, maxZ: 94 },
      teeBox: { x: 0, z: 73, w: 10, d: 6 },
      fairways: [
        { x1: 0, z1: 63, x2: 0, z2: 14, r1: 11.5, r2: 14 },
        { x1: 0, z1: -4, x2: -4, z2: -58, r1: 14, r2: 11 },
      ],
      greens: [
        { x: -4, z: -73, rx: 11.5, rz: 9.2, surface: 'green', slopeX: 0.2, slopeZ: -0.08 },
      ],
      bunkers: [
        { x: 17, z: 22, rx: 5.0, rz: 7.5, surface: 'sand' },
        { x: -16, z: -28, rx: 5.2, rz: 7.8, surface: 'sand' },
        { x: 10, z: -69, rx: 5.5, rz: 5.5, surface: 'sand' },
      ],
      waters: [
        { x: 0, z: 5, rx: 36, rz: 6.2, rot: -0.08, surface: 'water' },
      ],
      yardageMarkers: [
        { x: 15, z: -32, yards: 100 },
        { x: -15, z: -12, yards: 150 },
        { x: 16, z: 18, yards: 200 },
      ],
    },
    64,
    0.5
  ),

  // 7. Whispering Pines — Par 4, 390 yd (dogleg left)
  finalizeHole(
    {
      id: 7,
      name: 'Whispering Pines',
      subtitle: 'Dogleg left around towering pines to an angled green',
      par: 4,
      yards: 390,
      tee: { x: 22, z: 75 },
      cup: { x: -38, z: -56 },
      aimTarget: { x: 16, z: -8 },
      wind: makeWind(290, 7),
      bounds: { minX: -84, maxX: 66, minZ: -86, maxZ: 96 },
      teeBox: { x: 22, z: 75, w: 10, d: 6 },
      fairways: [
        { x1: 22, z1: 65, x2: 16, z2: -6, r1: 11, r2: 14.5 },
        { x1: 16, z1: -6, x2: -30, z2: -45, r1: 14.5, r2: 10.5 },
      ],
      greens: [
        { x: -38, z: -56, rx: 11.5, rz: 9.2, rot: -0.65, surface: 'green', slopeX: 0.2, slopeZ: 0.14 },
      ],
      bunkers: [
        { x: -4, z: -4, rx: 6.2, rz: 8.5, rot: -0.45, surface: 'sand' },
        { x: 32, z: -14, rx: 5.0, rz: 8.0, rot: 0.15, surface: 'sand' },
        { x: -27, z: -66, rx: 6.0, rz: 4.5, rot: -0.5, surface: 'sand' },
        { x: -50, z: -52, rx: 4.5, rz: 6.2, rot: 0.4, surface: 'sand' },
      ],
      waters: [],
      yardageMarkers: [
        { x: -24, z: -30, yards: 100 },
        { x: -8, z: -16, yards: 150 },
        { x: 30, z: 16, yards: 200 },
      ],
    },
    70,
    0.78
  ),

  // 8. Sandstone Ridge — Par 3, 175 yd
  finalizeHole(
    {
      id: 8,
      name: 'Sandstone Ridge',
      subtitle: 'Demanding long Par 3 framed by three sculpted sand traps',
      par: 3,
      yards: 175,
      tee: { x: 0, z: 35 },
      cup: { x: 3, z: -35 },
      wind: makeWind(155, 8),
      bounds: { minX: -52, maxX: 52, minZ: -64, maxZ: 56 },
      teeBox: { x: 0, z: 35, w: 10, d: 6 },
      fairways: [
        { x1: 0, z1: 27, x2: 1, z2: 8, r1: 8.5, r2: 9.5 },
        { x1: 1, z1: 8, x2: 2, z2: -22, r1: 9.5, r2: 10.5 },
      ],
      greens: [
        { x: 3, z: -35, rx: 12, rz: 9.8, rot: 0.18, surface: 'green', slopeX: -0.16, slopeZ: 0.2 },
      ],
      bunkers: [
        { x: -11, z: -28, rx: 6.0, rz: 7.5, rot: 0.25, surface: 'sand' },
        { x: 16, z: -32, rx: 5.5, rz: 7.0, rot: -0.2, surface: 'sand' },
        { x: 4, z: -48, rx: 8.0, rz: 4.5, rot: 0.08, surface: 'sand' },
      ],
      waters: [],
      yardageMarkers: [{ x: 12, z: -12, yards: 150 }],
    },
    52,
    0.55
  ),

  // 9. Clubhouse Finale — Par 5, 515 yd
  finalizeHole(
    {
      id: 9,
      name: 'Clubhouse Finale',
      subtitle: 'Grand championship finishing Par 5 along the left shoreline',
      par: 5,
      yards: 515,
      tee: { x: 10, z: 102 },
      cup: { x: -10, z: -104 },
      aimTarget: { x: 12, z: 12 },
      wind: makeWind(50, 9),
      bounds: { minX: -68, maxX: 64, minZ: -132, maxZ: 122 },
      teeBox: { x: 10, z: 102, w: 11, d: 6 },
      fairways: [
        { x1: 10, z1: 92, x2: 12, z2: 16, r1: 12, r2: 14.5 },
        { x1: 12, z1: 16, x2: 4, z2: -40, r1: 14.5, r2: 13.5 },
        { x1: 4, z1: -40, x2: -10, z2: -88, r1: 13.5, r2: 11.5 },
      ],
      greens: [
        { x: -10, z: -103, rx: 13, rz: 10.2, rot: -0.15, surface: 'green', slopeX: 0.14, slopeZ: 0.18 },
      ],
      bunkers: [
        { x: 28, z: 24, rx: 5.5, rz: 8.5, rot: -0.12, surface: 'sand' },
        { x: 21, z: -38, rx: 5.8, rz: 8.0, rot: -0.25, surface: 'sand' },
        { x: 4, z: -96, rx: 5.8, rz: 4.5, rot: -0.25, surface: 'sand' },
        { x: -25, z: -105, rx: 5.2, rz: 7.0, rot: 0.3, surface: 'sand' },
      ],
      waters: [
        { x: -24, z: -18, rx: 18, rz: 28, rot: 0.12, surface: 'water' },
        { x: -22, z: -72, rx: 12, rz: 18, rot: -0.15, surface: 'water' },
      ],
      yardageMarkers: [
        { x: 12, z: -60, yards: 100 },
        { x: 18, z: -40, yards: 150 },
        { x: 24, z: -16, yards: 200 },
      ],
    },
    80,
    0.45
  ),
];

export function getCourseParTotal(holeCount: 3 | 9): number {
  return GOLF_HOLES.slice(0, holeCount).reduce((sum, h) => sum + h.par, 0);
}
