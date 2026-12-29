import React, { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { soundEngine } from '../audio/soundEngine';
import { useHudStore } from '../store/hudStore';
import {
  drawFirstPersonGolfHands,
} from '../engine/golf1pHands';
import {
  createRemoteGolferRig,
  disposeRemoteGolferRig,
  updateRemoteGolferRig,
  type RemoteGolferRig,
} from '../engine/golfAvatarRig';
import {
  buildGolfCartMesh,
  CART_ENTER_DIST,
  createGolfCartState,
  disposeGolfCartVisual,
  findSafeCartSpotNear,
  getCartExitWorldPos,
  getCartSeatWorldPos,
  spawnHoleCarts,
  stepGolfCartPhysics,
  syncGolfCartVisual,
  type GolfCartState,
  type GolfCartVisual,
} from '../engine/golfCart';
import {
  getCourseParTotal,
  GOLF_BALL_COLORS,
  GOLF_CLUB_ORDER,
  GOLF_CLUBS,
  GOLF_HOLES,
  recommendClub,
  YARDS_PER_UNIT,
  type GolfClubId,
  type GolfHoleDef,
  type GolfSurface,
} from '../engine/golfCourses';
import {
  computeTrajectoryPreview,
  createInitialBallState,
  getTerrainHeight,
  launchGolfShot,
  sampleSurface,
  stepGolfBall,
  type GolfBallSimState,
} from '../engine/golfPhysics';
import type { AvatarConfig } from '../types/avatar';
import type {
  GolfBumpPayload,
  GolfChaosPayload,
  GolfHoleAdvancePayload,
  GolfLobbyPlayer,
  GolfStatePayload,
} from '../types/realtime';

const BALL_SPAWN_OFFSET = 2.1;
const SWING_REACH = 3.2;
const ADDRESS_EYE_HEIGHT = 1.56;
const PUTT_EYE_HEIGHT = 1.48;
const WALK_EYE_HEIGHT = 1.72;
const CROUCH_EYE_HEIGHT = 0.68;
const SCOUT_WALK_SPEED = 10.5;
const SCOUT_SPRINT_MULT = 1.8;
const SCOUT_CROUCH_MULT = 0.48;
const SCOUT_JUMP_VEL = 6.6;
const SCOUT_GRAVITY = 18;
const MAX_STROKES_PER_HOLE = 10;
const POST_SINK_TIMER_SEC = 35;
const INTERMISSION_MS = 4200;
const CART_MPH_FACTOR = 1.15;

export interface GolfArenaHandle {
  applyRemoteState: (payload: GolfStatePayload) => void;
  applyRemoteBump: (payload: GolfBumpPayload) => void;
  applyRemoteChaos: (payload: GolfChaosPayload) => void;
  applyHoleAdvance: (payload: GolfHoleAdvancePayload) => void;
  applyPlayerLeft: (userId: string) => void;
}

export interface GolfScoreSubmission {
  playerName: string;
  totalStrokes: number;
  parTotal: number;
  holesPlayed: 3 | 9;
  holeInOnes: number;
  chaosMode: boolean;
  multiplayer: boolean;
}

interface GolfArenaProps {
  roomId: string;
  hostId: string;
  isSolo: boolean;
  chaosMode: boolean;
  totalHoles: 3 | 9;
  localPlayer: { userId: string; displayName: string; avatar: AvatarConfig };
  players: GolfLobbyPlayer[];
  onBroadcastState: (payload: GolfStatePayload) => void;
  onBroadcastBump: (payload: GolfBumpPayload) => void;
  onBroadcastChaos: (payload: GolfChaosPayload) => void;
  onBroadcastHoleAdvance: (payload: GolfHoleAdvancePayload) => void;
  onSubmitScore: (entry: GolfScoreSubmission) => Promise<void>;
  onPlayAgain: () => void;
  onExit: () => void;
  handleRef: React.MutableRefObject<GolfArenaHandle | null>;
}

interface RemotePlayerState {
  player: GolfLobbyPlayer;
  holeIndex: number;
  bx: number;
  by: number;
  bz: number;
  targetBx: number;
  targetBy: number;
  targetBz: number;
  px: number;
  pz: number;
  prevPx: number;
  prevPz: number;
  speed: number;
  targetPx: number;
  targetPz: number;
  yaw: number;
  clubId: GolfClubId;
  targetChargePct: number;
  displayChargePct: number;
  lastPeakCharge: number;
  swingSeq: number;
  localSwingAtMs: number;
  swingPower: number;
  crouching: boolean;
  cartId: string | null;
  cartSeat: 'driver' | 'passenger' | null;
  hornSeq: number;
  strokes: number;
  sunk: boolean;
  totalStrokes: number;
  lastSeenAt: number;
  ballMesh: THREE.Mesh;
  shadowMesh: THREE.Mesh;
  rig: RemoteGolferRig;
  namePlateEl: HTMLDivElement | null;
  namePlateClubEl: HTMLSpanElement | null;
  namePlateBarWrapEl: HTMLDivElement | null;
  namePlateBarFillEl: HTMLDivElement | null;
  namePlateBarTextEl: HTMLSpanElement | null;
}

interface ParticleBurst {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
}

function disposeObject3D(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    if (child instanceof THREE.Mesh || child instanceof THREE.Line || child instanceof THREE.Points) {
      child.geometry.dispose();
      const mat = child.material;
      if (Array.isArray(mat)) {
        mat.forEach((m) => m.dispose());
      } else if (mat) {
        mat.dispose();
      }
    }
  });
}

function scoreLabel(strokes: number, par: number): { text: string; color: string } {
  if (strokes === 1) return { text: 'HOLE IN ONE!', color: '#fde047' };
  const d = strokes - par;
  if (d <= -3) return { text: 'ALBATROSS!', color: '#facc15' };
  if (d === -2) return { text: 'EAGLE!', color: '#fbbf24' };
  if (d === -1) return { text: 'BIRDIE!', color: '#4ade80' };
  if (d === 0) return { text: 'PAR', color: '#38bdf8' };
  if (d === 1) return { text: 'BOGEY', color: '#fb923c' };
  if (d === 2) return { text: 'DOUBLE BOGEY', color: '#f87171' };
  return { text: `+${d}`, color: '#ef4444' };
}

function surfaceLabel(surface: GolfSurface): { text: string; color: string } {
  switch (surface) {
    case 'tee':
      return { text: 'TEE BOX', color: '#7dd3fc' };
    case 'fairway':
      return { text: 'FAIRWAY', color: '#4ade80' };
    case 'fringe':
      return { text: 'FRINGE', color: '#86efac' };
    case 'green':
      return { text: 'GREEN', color: '#22c55e' };
    case 'sand':
      return { text: 'BUNKER', color: '#fcd34d' };
    case 'water':
      return { text: 'WATER', color: '#38bdf8' };
    default:
      return { text: 'ROUGH', color: '#a3e635' };
  }
}

// ── Procedural High-Detail Golf Textures ─────────────────────────────────────

function makeRoughTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#336b2f';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const g = 90 + Math.floor(Math.random() * 45);
    const r = 38 + Math.floor(Math.random() * 28);
    ctx.fillStyle = `rgba(${r}, ${g}, 38, 0.35)`;
    ctx.fillRect(x, y, 2 + Math.random() * 2, 4 + Math.random() * 4);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 36);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFairwayTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  // Crisp mowed golf stripes
  for (let y = 0; y < 256; y += 32) {
    ctx.fillStyle = (y / 32) % 2 === 0 ? '#4f9e3e' : '#5db047';
    ctx.fillRect(0, y, 256, 32);
  }
  // Subtle blade grain
  for (let i = 0; i < 2400; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,220,0.06)' : 'rgba(20,60,20,0.07)';
    ctx.fillRect(x, y, 2, 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.08, 0.08);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeGreenTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  for (let x = 0; x < 256; x += 24) {
    ctx.fillStyle = (x / 24) % 2 === 0 ? '#32a852' : '#3aba5c';
    ctx.fillRect(x, 0, 24, 256);
  }
  for (let i = 0; i < 1800; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,40,15,0.05)';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 1.5, 1.5);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.14, 0.14);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSandTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#e7d5a8';
  ctx.fillRect(0, 0, 256, 256);
  // Subtle rake lines
  ctx.strokeStyle = 'rgba(182,155,100,0.28)';
  ctx.lineWidth = 2;
  for (let y = 0; y < 256; y += 8) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= 256; x += 32) {
      ctx.lineTo(x, y + Math.sin(x * 0.08 + y * 0.05) * 1.5);
    }
    ctx.stroke();
  }
  // Fine sand speckles
  for (let i = 0; i < 2000; i++) {
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(255,250,235,0.28)' : 'rgba(155,128,80,0.18)';
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.22, 0.22);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeWaterTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 256, 256);
  grad.addColorStop(0, '#0ea5c6');
  grad.addColorStop(0.5, '#0284c7');
  grad.addColorStop(1, '#0369a1');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(224,242,254,0.26)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 26; i++) {
    const y = (i / 26) * 256;
    ctx.beginPath();
    ctx.moveTo(0, y);
    for (let x = 0; x <= 256; x += 16) {
      ctx.lineTo(x, y + Math.sin(x * 0.07 + i) * 3);
    }
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(0.18, 0.18);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFlagTexture(holeNum: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 0, 256, 160);
  ctx.fillStyle = '#b91c1c';
  ctx.fillRect(0, 128, 256, 32);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 88px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(holeNum), 118, 76);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeSkyDome(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(420, 32, 20);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const top = new THREE.Color('#1d4ed8');
  const mid = new THREE.Color('#60a5fa');
  const horizon = new THREE.Color('#e0f2fe');
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const h = Math.max(0, Math.min(1, pos.getY(i) / 360));
    if (h < 0.25) {
      tmp.copy(horizon).lerp(mid, h / 0.25);
    } else {
      tmp.copy(mid).lerp(top, (h - 0.25) / 0.75);
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  return new THREE.Mesh(geo, mat);
}

function createTaperedCapsuleShape(
  x1: number,
  z1: number,
  x2: number,
  z2: number,
  r1: number,
  r2: number
): THREE.Shape {
  // Note: when ShapeGeometry is rotated -PI/2 around X, local (x, y) maps to world (x, -y)
  const y1 = -z1;
  const y2 = -z2;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const angle = Math.atan2(dy, dx);
  const shape = new THREE.Shape();
  const segs = 18;
  for (let i = 0; i <= segs; i++) {
    const a = angle + Math.PI * 0.5 + (i / segs) * Math.PI;
    const px = x1 + Math.cos(a) * r1;
    const py = y1 + Math.sin(a) * r1;
    if (i === 0) shape.moveTo(px, py);
    else shape.lineTo(px, py);
  }
  for (let i = 0; i <= segs; i++) {
    const a = angle - Math.PI * 0.5 + (i / segs) * Math.PI;
    const px = x2 + Math.cos(a) * r2;
    const py = y2 + Math.sin(a) * r2;
    shape.lineTo(px, py);
  }
  shape.closePath();
  return shape;
}

function buildEllipseMesh(
  rx: number,
  rz: number,
  rot: number,
  x: number,
  y: number,
  z: number,
  mat: THREE.Material
): THREE.Mesh {
  const shape = new THREE.Shape();
  shape.absellipse(0, 0, rx, rz, 0, Math.PI * 2, false, 0);
  const geo = new THREE.ShapeGeometry(shape, 36);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.rotation.z = rot;
  mesh.position.set(x, y, z);
  mesh.receiveShadow = true;
  return mesh;
}

function buildTreeObject(kind: 'oak' | 'pine', scale: number): THREE.Group {
  const g = new THREE.Group();
  const trunkMat = new THREE.MeshStandardMaterial({
    color: kind === 'pine' ? 0x5c3d28 : 0x6b4a31,
    roughness: 0.95,
  });

  if (kind === 'pine') {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * scale, 0.36 * scale, 2.8 * scale, 7), trunkMat);
    trunk.position.y = 1.4 * scale;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    g.add(trunk);

    const greens = [0x1c4a2b, 0x225c35, 0x2a6e3f, 0x327d48];
    for (let i = 0; i < 4; i++) {
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry((2.1 - i * 0.38) * scale, (2.6 - i * 0.25) * scale, 8),
        new THREE.MeshStandardMaterial({ color: greens[i], roughness: 0.9 })
      );
      cone.position.y = (2.7 + i * 1.35) * scale;
      cone.rotation.y = i * 0.7;
      cone.castShadow = true;
      cone.receiveShadow = true;
      g.add(cone);
    }
  } else {
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28 * scale, 0.44 * scale, 3.1 * scale, 8), trunkMat);
    trunk.position.y = 1.55 * scale;
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    g.add(trunk);

    const foliageColors = [0x2d6a2f, 0x387d36, 0x458e3d, 0x285e2b];
    const puffs: [number, number, number, number][] = [
      [0, 4.3, 0, 1.95],
      [1.15, 3.85, 0.65, 1.35],
      [-1.1, 3.9, -0.55, 1.4],
      [0.45, 3.7, -1.15, 1.25],
      [-0.55, 4.85, 0.45, 1.25],
    ];
    puffs.forEach(([ox, oy, oz, r], idx) => {
      const puff = new THREE.Mesh(
        new THREE.DodecahedronGeometry(r * scale, 1),
        new THREE.MeshStandardMaterial({ color: foliageColors[idx % foliageColors.length], roughness: 0.88 })
      );
      puff.position.set(ox * scale, oy * scale, oz * scale);
      puff.castShadow = true;
      puff.receiveShadow = true;
      g.add(puff);
    });
  }
  return g;
}

function buildSoftCloud(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.78,
    fog: false,
  });
  const spheres: [number, number, number, number][] = [
    [0, 0, 0, 6.5],
    [-6, -0.8, 1.2, 4.8],
    [6.2, -0.6, -0.8, 5.2],
    [2.5, 2.2, 0.5, 4.4],
    [-3.2, 1.8, -0.4, 3.9],
  ];
  for (const [x, y, z, r] of spheres) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), mat);
    m.position.set(x, y, z);
    m.scale.set(1.25, 0.62, 0.9);
    g.add(m);
  }
  return g;
}

function buildCourseGeometry(
  hole: GolfHoleDef,
  shared: {
    roughTex: THREE.CanvasTexture;
    fairwayTex: THREE.CanvasTexture;
    greenTex: THREE.CanvasTexture;
    sandTex: THREE.CanvasTexture;
    waterTex: THREE.CanvasTexture;
  }
): {
  group: THREE.Group;
  flagGroup: THREE.Group;
  flagBanner: THREE.Mesh;
} {
  const group = new THREE.Group();

  // Rolling parkland base landscape
  const groundGeo = new THREE.PlaneGeometry(520, 520, 48, 48);
  const pos = groundGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const gx = pos.getX(i);
    const gz = -pos.getY(i); // rotated -PI/2 around X
    const edgeDist = Math.max(
      Math.max(0, hole.bounds.minX - gx, gx - hole.bounds.maxX),
      Math.max(0, hole.bounds.minZ - gz, gz - hole.bounds.maxZ)
    );
    if (edgeDist > 2) {
      const hill =
        Math.min(1, edgeDist / 50) *
        (4.5 + Math.sin(gx * 0.045) * 3.8 + Math.cos(gz * 0.04) * 3.4 + Math.sin((gx + gz) * 0.03) * 2.5);
      pos.setZ(i, Math.max(0, hill));
    }
  }
  groundGeo.computeVertexNormals();
  const ground = new THREE.Mesh(
    groundGeo,
    new THREE.MeshStandardMaterial({ map: shared.roughTex, roughness: 0.96, metalness: 0.02 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  // Subtle OB boundary white stakes along hole bounds
  const obMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });
  const obGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.95, 6);
  const addStake = (x: number, z: number) => {
    const s = new THREE.Mesh(obGeo, obMat);
    s.position.set(x, 0.48, z);
    s.castShadow = true;
    group.add(s);
  };
  for (let x = hole.bounds.minX; x <= hole.bounds.maxX; x += 22) {
    addStake(x, hole.bounds.minZ + 1);
    addStake(x, hole.bounds.maxZ - 1);
  }
  for (let z = hole.bounds.minZ; z <= hole.bounds.maxZ; z += 22) {
    addStake(hole.bounds.minX + 1, z);
    addStake(hole.bounds.maxX - 1, z);
  }

  // Fairway capsules (mowed stripes!)
  const fairwayMat = new THREE.MeshStandardMaterial({
    map: shared.fairwayTex,
    roughness: 0.88,
    metalness: 0.02,
  });
  for (const f of hole.fairways) {
    const shape = createTaperedCapsuleShape(f.x1, f.z1, f.x2, f.z2, f.r1, f.r2);
    const geo = new THREE.ShapeGeometry(shape, 24);
    const mesh = new THREE.Mesh(geo, fairwayMat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.028;
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // Tee box deck + tee markers
  const tb = hole.teeBox;
  const teeDeck = new THREE.Mesh(
    new THREE.BoxGeometry(tb.w, 0.08, tb.d),
    new THREE.MeshStandardMaterial({ map: shared.greenTex, color: 0xdff5dc, roughness: 0.82 })
  );
  teeDeck.position.set(tb.x, 0.015, tb.z);
  teeDeck.receiveShadow = true;
  group.add(teeDeck);

  const markerMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
  const perpX = Math.cos(hole.initialYaw);
  const perpZ = -Math.sin(hole.initialYaw);
  for (const side of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), markerMat);
    m.position.set(hole.tee.x + perpX * side * 2.2, 0.22, hole.tee.z + perpZ * side * 2.2);
    m.castShadow = true;
    group.add(m);
  }

  // Fringe collars & contoured putting greens
  const fringeMat = new THREE.MeshStandardMaterial({
    color: 0x43a849,
    roughness: 0.86,
  });
  const greenMat = new THREE.MeshStandardMaterial({
    map: shared.greenTex,
    roughness: 0.78,
  });
  for (const g of hole.greens) {
    group.add(buildEllipseMesh(g.rx + 1.5, g.rz + 1.5, g.rot ?? 0, g.x, 0.042, g.z, fringeMat));
    group.add(buildEllipseMesh(g.rx, g.rz, g.rot ?? 0, g.x, 0.068, g.z, greenMat));
  }

  // Recessed sand bunkers with turf lip rim
  const lipMat = new THREE.MeshStandardMaterial({ color: 0x3b7a33, roughness: 0.94 });
  const sandMat = new THREE.MeshStandardMaterial({
    map: shared.sandTex,
    roughness: 0.95,
  });
  for (const b of hole.bunkers) {
    group.add(buildEllipseMesh(b.rx + 0.65, b.rz + 0.65, b.rot ?? 0, b.x, 0.018, b.z, lipMat));
    group.add(buildEllipseMesh(b.rx, b.rz, b.rot ?? 0, b.x, 0.036, b.z, sandMat));
  }

  // Natural ponds / creeks with pebbled shoreline bank
  const bankMat = new THREE.MeshStandardMaterial({ color: 0x9c8b68, roughness: 0.95 });
  const waterMat = new THREE.MeshPhysicalMaterial({
    map: shared.waterTex,
    color: 0x38bdf8,
    roughness: 0.14,
    metalness: 0.08,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
  });
  for (const w of hole.waters) {
    group.add(buildEllipseMesh(w.rx + 0.95, w.rz + 0.95, w.rot ?? 0, w.x, 0.012, w.z, bankMat));
    group.add(buildEllipseMesh(w.rx, w.rz, w.rot ?? 0, w.x, 0.03, w.z, waterMat));
  }

  // Cup hole + white liner ring
  const cupY = getTerrainHeight(hole, hole.cup.x, hole.cup.z);
  const cupDark = new THREE.Mesh(
    new THREE.CircleGeometry(0.28, 24),
    new THREE.MeshBasicMaterial({ color: 0x090d0a })
  );
  cupDark.rotation.x = -Math.PI / 2;
  cupDark.position.set(hole.cup.x, cupY + 0.008, hole.cup.z);
  group.add(cupDark);

  const cupRim = new THREE.Mesh(
    new THREE.RingGeometry(0.27, 0.34, 24),
    new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide })
  );
  cupRim.rotation.x = -Math.PI / 2;
  cupRim.position.set(hole.cup.x, cupY + 0.012, hole.cup.z);
  group.add(cupRim);

  // Flagstick with wind-animated number pennant
  const flagGroup = new THREE.Group();
  flagGroup.position.set(hole.cup.x, cupY, hole.cup.z);
  const pole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.038, 0.052, 5.2, 10),
    new THREE.MeshStandardMaterial({ color: 0xfef9c3, roughness: 0.4 })
  );
  pole.position.y = 2.6;
  pole.castShadow = true;
  flagGroup.add(pole);

  const flagTex = makeFlagTexture(hole.id);
  const flagBanner = new THREE.Mesh(
    new THREE.PlaneGeometry(1.85, 1.15, 6, 1),
    new THREE.MeshStandardMaterial({
      map: flagTex,
      side: THREE.DoubleSide,
      roughness: 0.65,
    })
  );
  flagBanner.position.set(0.92, 4.58, 0);
  flagBanner.castShadow = true;
  flagGroup.add(flagBanner);
  group.add(flagGroup);

  // Yardage distance marker posts (100 red / 150 white / 200 blue)
  for (const ym of hole.yardageMarkers) {
    const postColor = ym.yards === 100 ? 0xef4444 : ym.yards === 150 ? 0xf8fafc : 0x3b82f6;
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.11, 1.45, 8),
      new THREE.MeshStandardMaterial({ color: postColor, roughness: 0.45 })
    );
    post.position.set(ym.x, 0.72, ym.z);
    post.castShadow = true;
    group.add(post);
  }

  // Realistic layered oak & pine trees
  for (const t of hole.trees) {
    const treeObj = buildTreeObject(t.kind, t.scale);
    treeObj.position.set(t.x, 0, t.z);
    group.add(treeObj);
  }

  return { group, flagGroup, flagBanner };
}

function drawMinimap(
  canvas: HTMLCanvasElement,
  hole: GolfHoleDef,
  ball: GolfBallSimState,
  aimYaw: number,
  landing: { x: number; z: number; surface: GolfSurface } | null,
  walkerPos?: { x: number; z: number; yaw: number; inCart?: boolean } | null,
  carts?: GolfCartState[],
  remoteBalls?: { x: number; z: number; color: string }[]
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  // Parkland background
  ctx.fillStyle = '#1e4220';
  ctx.fillRect(0, 0, w, h);

  const b = hole.bounds;
  const pad = 6;
  const spanX = b.maxX - b.minX;
  const spanZ = b.maxZ - b.minZ;
  const scale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanZ);
  const ox = w * 0.5 - ((b.minX + b.maxX) * 0.5) * scale;
  const oz = h * 0.5 - ((b.minZ + b.maxZ) * 0.5) * scale;

  const tx = (wx: number) => ox + wx * scale;
  const tz = (wz: number) => oz + wz * scale;

  // Trees (subtle dots)
  ctx.fillStyle = 'rgba(18, 48, 22, 0.85)';
  for (const t of hole.trees) {
    ctx.beginPath();
    ctx.arc(tx(t.x), tz(t.z), Math.max(1.8, 1.9 * t.scale * scale), 0, Math.PI * 2);
    ctx.fill();
  }

  // Water hazards
  ctx.fillStyle = '#0284c7';
  for (const wat of hole.waters) {
    ctx.save();
    ctx.translate(tx(wat.x), tz(wat.z));
    ctx.rotate(-(wat.rot ?? 0));
    ctx.beginPath();
    ctx.ellipse(0, 0, wat.rx * scale, wat.rz * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Fairway capsules
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#4ea63d';
  for (const f of hole.fairways) {
    ctx.lineWidth = Math.max(4, (f.r1 + f.r2) * scale);
    ctx.beginPath();
    ctx.moveTo(tx(f.x1), tz(f.z1));
    ctx.lineTo(tx(f.x2), tz(f.z2));
    ctx.stroke();
  }

  // Bunkers
  ctx.fillStyle = '#e7d5a8';
  for (const bk of hole.bunkers) {
    ctx.save();
    ctx.translate(tx(bk.x), tz(bk.z));
    ctx.rotate(-(bk.rot ?? 0));
    ctx.beginPath();
    ctx.ellipse(0, 0, bk.rx * scale, bk.rz * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Greens
  ctx.fillStyle = '#34d399';
  for (const gr of hole.greens) {
    ctx.save();
    ctx.translate(tx(gr.x), tz(gr.z));
    ctx.rotate(-(gr.rot ?? 0));
    ctx.beginPath();
    ctx.ellipse(0, 0, gr.rx * scale, gr.rz * scale, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Aim line & predicted landing dot
  if (!ball.moving && !ball.sunk) {
    const endX = landing ? landing.x : ball.x + Math.sin(aimYaw) * 28;
    const endZ = landing ? landing.z : ball.z + Math.cos(aimYaw) * 28;
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(tx(ball.x), tz(ball.z));
    ctx.lineTo(tx(endX), tz(endZ));
    ctx.stroke();
    ctx.setLineDash([]);

    if (landing) {
      ctx.fillStyle =
        landing.surface === 'water'
          ? '#ef4444'
          : landing.surface === 'sand'
          ? '#fbbf24'
          : '#38bdf8';
      ctx.beginPath();
      ctx.arc(tx(landing.x), tz(landing.z), 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Pin flag
  ctx.fillStyle = '#ef4444';
  ctx.beginPath();
  ctx.arc(tx(hole.cup.x), tz(hole.cup.z), 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Remote player balls on same hole
  if (remoteBalls) {
    for (const rb of remoteBalls) {
      ctx.fillStyle = rb.color;
      ctx.beginPath();
      ctx.arc(tx(rb.x), tz(rb.z), 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Golf carts
  if (carts) {
    for (const cart of carts) {
      ctx.save();
      ctx.translate(tx(cart.x), tz(cart.z));
      ctx.rotate(-cart.yaw);
      ctx.fillStyle = cart.driverId || cart.passengerId ? '#34d399' : '#f8fafc';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 0.9;
      ctx.fillRect(-2.4, -3.5, 4.8, 7);
      ctx.strokeRect(-2.4, -3.5, 4.8, 7);
      ctx.restore();
    }
  }

  // Ball marker
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(tx(ball.x), tz(ball.z), 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Live golfer chevron
  if (walkerPos) {
    const wx = tx(walkerPos.x);
    const wz = tz(walkerPos.z);
    const ang = Math.atan2(Math.sin(walkerPos.yaw), Math.cos(walkerPos.yaw));
    ctx.save();
    ctx.translate(wx, wz);
    ctx.rotate(-ang + Math.PI);
    ctx.fillStyle = walkerPos.inCart ? '#10b981' : '#38bdf8';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, -5.5);
    ctx.lineTo(4, 4);
    ctx.lineTo(0, 1.8);
    ctx.lineTo(-4, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

export const GolfArena: React.FC<GolfArenaProps> = ({
  roomId,
  hostId,
  isSolo,
  totalHoles,
  localPlayer,
  players,
  onBroadcastState,
  onBroadcastHoleAdvance,
  onSubmitScore,
  onPlayAgain,
  onExit,
  handleRef,
}) => {
  const holes = useMemo(() => GOLF_HOLES.slice(0, totalHoles), [totalHoles]);
  const parTotal = useMemo(() => getCourseParTotal(totalHoles), [totalHoles]);
  const isHost = isSolo || localPlayer.userId === hostId;

  const containerRef = useRef<HTMLDivElement | null>(null);
  const handsCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const minimapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const namePlatesLayerRef = useRef<HTMLDivElement | null>(null);

  // UI HUD State
  const [holeIndex, setHoleIndex] = useState(0);
  const [clubId, setClubId] = useState<GolfClubId>('driver');
  const [recommendedClub, setRecommendedClub] = useState<GolfClubId>('driver');
  const [cameraMode, setCameraMode] = useState<'stance' | 'follow'>('stance');
  const [hud, setHud] = useState({
    strokes: 0,
    totalStrokes: 0,
    distYards: holes[0]?.yards ?? 345,
    lie: 'tee' as GolfSurface,
    chargePct: 0,
    previewPowerPct: 0.78,
    predictedCarryYards: 215,
    predictedTotalYards: 230,
    landingSurface: 'fairway' as GolfSurface,
    inReach: true,
    crouching: false,
    inCart: false,
    cartSeat: null as 'driver' | 'passenger' | null,
    cartMph: 0,
    cartCam: 'third' as 'first' | 'third',
    cartDrifting: false,
    cartDriftTier: 0 as 0 | 1 | 2,
    cartBoostActive: false,
    nearCartSeat: null as 'driver' | 'passenger' | null,
    distFromBallYards: 0,
    underfootSurface: 'tee' as GolfSurface,
    sunk: false,
    postSinkCountdown: null as number | null,
    bannerText: '',
    bannerColor: '#4ade80',
  });
  const [scorecardOpen, setScorecardOpen] = useState(false);
  const [intermission, setIntermission] = useState<{
    holeNum: number;
    holeName: string;
    myStrokes: number;
    par: number;
  } | null>(null);
  const [matchDone, setMatchDone] = useState(false);
  const [scoreSaved, setScoreSaved] = useState(false);
  const [pointerLocked, setPointerLocked] = useState(false);
  const [playerScores, setPlayerScores] = useState<Record<string, (number | null)[]>>(() => {
    const map: Record<string, (number | null)[]> = {};
    for (const p of players) map[p.userId] = Array(totalHoles).fill(null);
    return map;
  });

  // Refs synced with render loop
  const holeIndexRef = useRef(0);
  const clubIdRef = useRef<GolfClubId>('driver');
  const cameraModeRef = useRef<'stance' | 'follow'>('stance');
  const ballRef = useRef<GolfBallSimState>(createInitialBallState(holes[0]));
  const yawRef = useRef(holes[0].initialYaw);
  const aimYawRef = useRef(holes[0].initialYaw);
  const pitchRef = useRef(-0.08);
  const eyeHeightRef = useRef(WALK_EYE_HEIGHT);
  const crouchToggleRef = useRef(false);
  const playerPosRef = useRef({
    x: holes[0].tee.x - Math.sin(holes[0].initialYaw) * BALL_SPAWN_OFFSET,
    y: 0,
    z: holes[0].tee.z - Math.cos(holes[0].initialYaw) * BALL_SPAWN_OFFSET,
  });
  const playerVelYRef = useRef(0);
  const playerJumpOffsetRef = useRef(0);
  const playerMovingRef = useRef(false);
  const inReachRef = useRef(true);
  const shotAnchorCamRef = useRef({
    x: holes[0].tee.x - Math.sin(holes[0].initialYaw) * BALL_SPAWN_OFFSET,
    y: WALK_EYE_HEIGHT,
    z: holes[0].tee.z - Math.cos(holes[0].initialYaw) * BALL_SPAWN_OFFSET,
  });
  const chargingRef = useRef(false);
  const chargeStartMsRef = useRef(0);
  const chargePowerRef = useRef(0);
  const swingSeqRef = useRef(0);
  const lastSwingPowerRef = useRef(0);
  const swingAtRef = useRef(0);
  const keysRef = useRef<Record<string, boolean>>({});
  const quickChatOpen = useHudStore((s) => s.quickChatOpen);
  useEffect(() => {
    if (quickChatOpen) {
      keysRef.current = {};
    }
  }, [quickChatOpen]);
  const postSinkDeadlineRef = useRef<number | null>(null);
  const intermissionRef = useRef(false);
  const matchDoneRef = useRef(false);
  const hioCountRef = useRef(0);
  const totalStrokesRef = useRef(0);
  const scoresRef = useRef<Record<string, (number | null)[]>>(playerScores);
  const bannerTimerRef = useRef<number>(0);
  const bannerTextRef = useRef('');
  const bannerColorRef = useRef('#4ade80');
  const userMovedMouseInFlightRef = useRef(false);
  const tracerPointsRef = useRef<THREE.Vector3[]>([]);
  const tracerFadeTimerRef = useRef(0);
  const lastBroadcastMsRef = useRef(0);
  const lastBroadcastChargeRef = useRef(0);
  const remotesRef = useRef<Map<string, RemotePlayerState>>(new Map());
  const sceneRef = useRef<THREE.Scene | null>(null);
  const courseGroupRef = useRef<THREE.Group | null>(null);
  const particlesRef = useRef<ParticleBurst[]>([]);
  const particleGeoRef = useRef<THREE.SphereGeometry | null>(null);
  const landingLabelRef = useRef<HTMLDivElement | null>(null);
  const intermissionTimerRef = useRef<number | null>(null);
  const lmbDownAtRef = useRef<number>(0);
  const rmbDraggingRef = useRef<boolean>(false);
  const mouseChargeStartedRef = useRef<boolean>(false);
  const holeRebuildFnRef = useRef<((idx: number) => void) | null>(null);
  const lastMinimapDrawRef = useRef(0);

  // Golf cart state & visuals
  const cartsRef = useRef<GolfCartState[]>([]);
  const cartVisualsRef = useRef<Map<string, GolfCartVisual>>(new Map());
  const localCartIdRef = useRef<string | null>(null);
  const localCartSeatRef = useRef<'driver' | 'passenger' | null>(null);
  const cartCamModeRef = useRef<'first' | 'third'>('third');
  const cartLookYawOffsetRef = useRef(0);
  const cartLookPitchRef = useRef(0.28);
  const lastCartMouseMoveAtRef = useRef(0);
  const hornSeqRef = useRef(0);
  const warnedGreenCartRef = useRef(false);
  const nearCartSeatRef = useRef<'driver' | 'passenger' | null>(null);
  const cartRebuildFnRef = useRef<((hole: GolfHoleDef) => void) | null>(null);
  const localCartAvatarRigRef = useRef<RemoteGolferRig | null>(null);
  const lastDriftSparkRef = useRef(0);
  const driftTierHudRef = useRef<0 | 1 | 2>(0);
  const cartDriftingHudRef = useRef(false);
  const cartBoostHudRef = useRef(false);

  const showBanner = (text: string, color = '#4ade80', durationMs = 2600) => {
    bannerTextRef.current = text;
    bannerColorRef.current = color;
    bannerTimerRef.current = performance.now() + durationMs;
  };

  const selectClub = (nextClub: GolfClubId) => {
    if (ballRef.current.moving || ballRef.current.sunk) return;
    clubIdRef.current = nextClub;
    setClubId(nextClub);
    soundEngine.playSfx('uiClick');
    broadcastNow(true);
  };

  const cycleClub = (dir: -1 | 1) => {
    const idx = GOLF_CLUB_ORDER.indexOf(clubIdRef.current);
    const nextIdx = (idx + dir + GOLF_CLUB_ORDER.length) % GOLF_CLUB_ORDER.length;
    selectClub(GOLF_CLUB_ORDER[nextIdx]);
  };

  const toggleCameraMode = () => {
    if (localCartIdRef.current) {
      const next = cartCamModeRef.current === 'first' ? 'third' : 'first';
      cartCamModeRef.current = next;
      cartLookYawOffsetRef.current = 0;
      cartLookPitchRef.current = 0.28;
      showBanner(next === 'first' ? '1ST-PERSON CART VIEW' : '3RD-PERSON CHASE CAM', '#7dd3fc', 1600);
      return;
    }
    const next = cameraModeRef.current === 'stance' ? 'follow' : 'stance';
    cameraModeRef.current = next;
    setCameraMode(next);
    showBanner(next === 'stance' ? 'STANCE CAMERA' : 'FOLLOW CAMERA', '#7dd3fc', 1600);
  };

  const pickRecommendedClub = (b: GolfBallSimState, hole: GolfHoleDef, isNewHole: boolean) => {
    const distYards = Math.round(Math.hypot(hole.cup.x - b.x, hole.cup.z - b.z) * YARDS_PER_UNIT);
    const surf = sampleSurface(hole, b.x, b.z).surface;
    const rec = recommendClub(distYards, surf, isNewHole || surf === 'tee');
    clubIdRef.current = rec;
    setClubId(rec);
    setRecommendedClub(rec);
    return rec;
  };

  const placePlayerAtBall = (b: GolfBallSimState, hole: GolfHoleDef, isNewHole: boolean) => {
    const targetYaw = isNewHole
      ? hole.initialYaw
      : Math.atan2(hole.cup.x - b.x, hole.cup.z - b.z);
    const px = Math.max(hole.bounds.minX + 2, Math.min(hole.bounds.maxX - 2, b.x - Math.sin(targetYaw) * BALL_SPAWN_OFFSET));
    const pz = Math.max(hole.bounds.minZ + 2, Math.min(hole.bounds.maxZ - 2, b.z - Math.cos(targetYaw) * BALL_SPAWN_OFFSET));
    playerPosRef.current = { x: px, y: getTerrainHeight(hole, px, pz), z: pz };
    playerVelYRef.current = 0;
    playerJumpOffsetRef.current = 0;
    playerMovingRef.current = false;
    yawRef.current = targetYaw;
    aimYawRef.current = targetYaw;
    pitchRef.current = clubIdRef.current === 'putter' ? -0.22 : -0.09;
    shotAnchorCamRef.current = {
      x: px,
      y: playerPosRef.current.y + WALK_EYE_HEIGHT,
      z: pz,
    };
  };

  const releaseLocalCartSeat = () => {
    const cid = localCartIdRef.current;
    if (!cid) return;
    const cart = cartsRef.current.find((c) => c.id === cid);
    if (cart) {
      if (cart.driverId === localPlayer.userId) cart.driverId = null;
      if (cart.passengerId === localPlayer.userId) cart.passengerId = null;
    }
    localCartIdRef.current = null;
    localCartSeatRef.current = null;
  };

  const warpToBall = () => {
    if (ballRef.current.moving || ballRef.current.sunk || matchDoneRef.current) return;
    chargingRef.current = false;
    chargePowerRef.current = 0;
    releaseLocalCartSeat();
    const hole = holes[holeIndexRef.current];
    pickRecommendedClub(ballRef.current, hole, false);
    placePlayerAtBall(ballRef.current, hole, false);
    showBanner('AT YOUR BALL · ALIGN & HOLD LMB TO SWING', '#7dd3fc', 1800);
    broadcastNow(true);
  };

  const findCartSeatInfo = (cart: GolfCartState): { driverId: string | null; passengerId: string | null } => {
    let driverId: string | null = localCartIdRef.current === cart.id && localCartSeatRef.current === 'driver' ? localPlayer.userId : null;
    let passengerId: string | null = localCartIdRef.current === cart.id && localCartSeatRef.current === 'passenger' ? localPlayer.userId : null;
    remotesRef.current.forEach((r) => {
      if (r.holeIndex !== holeIndexRef.current) return;
      if (r.cartId === cart.id) {
        if (r.cartSeat === 'driver') driverId = r.player.userId;
        if (r.cartSeat === 'passenger') passengerId = r.player.userId;
      }
    });
    return { driverId, passengerId };
  };

  const toggleCartEnterExit = () => {
    if (matchDoneRef.current) return;
    const hole = holes[holeIndexRef.current];
    if (localCartIdRef.current) {
      const cart = cartsRef.current.find((c) => c.id === localCartIdRef.current);
      const seat = localCartSeatRef.current ?? 'driver';
      releaseLocalCartSeat();
      if (cart) {
        const exitPos = getCartExitWorldPos(cart, seat, hole);
        playerPosRef.current = { x: exitPos.x, y: getTerrainHeight(hole, exitPos.x, exitPos.z), z: exitPos.z };
        cart.speed *= 0.35;
        const bNow = ballRef.current;
        const distToBallYds = Math.hypot(bNow.x - exitPos.x, bNow.z - exitPos.z) * YARDS_PER_UNIT;
        if (distToBallYds <= 12) {
          yawRef.current = Math.atan2(bNow.x - exitPos.x, bNow.z - exitPos.z);
          pitchRef.current = clubIdRef.current === 'putter' ? -0.22 : -0.09;
        }
      }
      playerVelYRef.current = 0;
      playerJumpOffsetRef.current = 0;
      playerMovingRef.current = false;
      warnedGreenCartRef.current = false;
      showBanner('EXITED GOLF CART', '#e2e8f0', 1400);
      broadcastNow(true);
      return;
    }

    // Find closest cart within CART_ENTER_DIST
    let best: GolfCartState | null = null;
    let bestDist = CART_ENTER_DIST;
    for (const c of cartsRef.current) {
      const d = Math.hypot(c.x - playerPosRef.current.x, c.z - playerPosRef.current.z);
      if (d <= bestDist) {
        best = c;
        bestDist = d;
      }
    }
    if (!best) {
      showBanner('NO CART NEARBY · PRESS H TO CALL', '#fbbf24', 1800);
      return;
    }
    const { driverId, passengerId } = findCartSeatInfo(best);
    let chosenSeat: 'driver' | 'passenger' | null = null;
    if (!driverId) chosenSeat = 'driver';
    else if (!passengerId) chosenSeat = 'passenger';
    if (!chosenSeat) {
      showBanner('CART FULL', '#f87171', 1600);
      return;
    }

    chargingRef.current = false;
    chargePowerRef.current = 0;
    localCartIdRef.current = best.id;
    localCartSeatRef.current = chosenSeat;
    cartLookYawOffsetRef.current = 0;
    cartLookPitchRef.current = 0.28;
    if (chosenSeat === 'driver') {
      best.driverId = localPlayer.userId;
      yawRef.current = best.yaw;
      pitchRef.current = -0.06;
      showBanner('DRIVING GOLF CART · F HORN · G EXIT', '#4ade80', 2200);
    } else {
      best.passengerId = localPlayer.userId;
      yawRef.current = best.yaw;
      pitchRef.current = -0.04;
      showBanner('RIDING SHOTGUN · G EXIT', '#7dd3fc', 2000);
    }
    soundEngine.playSfx('uiClick');
    broadcastNow(true);
  };

  const callCartNearby = () => {
    if (localCartIdRef.current || matchDoneRef.current) return;
    const hole = holes[holeIndexRef.current];
    const freeCart = cartsRef.current.find((c) => {
      const { driverId, passengerId } = findCartSeatInfo(c);
      return !driverId && !passengerId;
    });
    if (!freeCart) {
      if (cartsRef.current.length < 8 && sceneRef.current) {
        const spot = findSafeCartSpotNear(hole, playerPosRef.current.x, playerPosRef.current.z, yawRef.current);
        const id = `cart-${cartsRef.current.length}`;
        const spawned = createGolfCartState(id, hole, spot.x, spot.z, yawRef.current);
        cartsRef.current.push(spawned);
        const accents = [0x10b981, 0x0284c7, 0xd97706, 0x7c3aed, 0xf43f5e, 0x06b6d4];
        const visual = buildGolfCartMesh(accents[cartsRef.current.length % accents.length]);
        syncGolfCartVisual(visual, spawned);
        sceneRef.current.add(visual.group);
        cartVisualsRef.current.set(id, visual);
        soundEngine.playSfx('uiClick');
        showBanner('SPAWNED NEW GO-KART! · PRESS G TO DRIVE', '#38bdf8', 2000);
        broadcastNow(true);
        return;
      }
      showBanner('ALL 8 GO-KARTS ARE IN USE', '#fbbf24', 1800);
      return;
    }
    const spot = findSafeCartSpotNear(hole, playerPosRef.current.x, playerPosRef.current.z, yawRef.current);
    freeCart.x = spot.x;
    freeCart.z = spot.z;
    freeCart.y = getTerrainHeight(hole, spot.x, spot.z);
    freeCart.yaw = yawRef.current;
    freeCart.speed = 0;
    freeCart.steer = 0;
    freeCart.targetX = spot.x;
    freeCart.targetZ = spot.z;
    freeCart.targetYaw = yawRef.current;
    freeCart.targetSpeed = 0;
    freeCart.targetSteer = 0;
    soundEngine.playSfx('uiClick');
    showBanner('GOLF CART DELIVERED · PRESS G TO DRIVE', '#4ade80', 2000);
    broadcastNow(true);
  };

  const honkCartHorn = () => {
    if (localCartIdRef.current && localCartSeatRef.current === 'driver') {
      hornSeqRef.current += 1;
      soundEngine.playSfx('golfCartHorn');
      showBanner('BEEP BEEP!', '#fde047', 1200);
      broadcastNow(true);
    }
  };

  const broadcastNow = (force = false) => {
    if (isSolo) return;
    const now = performance.now();
    if (!force && now - lastBroadcastMsRef.current < 100) return;
    lastBroadcastMsRef.current = now;
    const b = ballRef.current;
    const charge = chargingRef.current ? Number(chargePowerRef.current.toFixed(3)) : 0;
    lastBroadcastChargeRef.current = charge;
    const activeCart = localCartIdRef.current
      ? cartsRef.current.find((c) => c.id === localCartIdRef.current) ?? null
      : null;
    const px = activeCart ? activeCart.x : playerPosRef.current.x;
    const pz = activeCart ? activeCart.z : playerPosRef.current.z;
    onBroadcastState({
      roomId,
      userId: localPlayer.userId,
      displayName: localPlayer.displayName,
      holeIndex: holeIndexRef.current,
      bx: b.x,
      by: b.y,
      bz: b.z,
      bvx: b.vx,
      bvy: b.vy,
      bvz: b.vz,
      px,
      pz,
      yaw: yawRef.current,
      clubId: clubIdRef.current,
      strokes: b.strokes,
      sunk: b.sunk,
      chargePct: charge,
      swingSeq: swingSeqRef.current,
      swingPower: lastSwingPowerRef.current,
      crouching: crouchToggleRef.current || Boolean(keysRef.current['control']),
      cartId: activeCart ? activeCart.id : null,
      cartSeat: activeCart ? localCartSeatRef.current : null,
      cartX: activeCart ? activeCart.x : undefined,
      cartZ: activeCart ? activeCart.z : undefined,
      cartYaw: activeCart ? activeCart.yaw : undefined,
      cartSpeed: activeCart ? activeCart.speed : undefined,
      cartSteer: activeCart ? activeCart.steer : undefined,
      hornSeq: hornSeqRef.current,
      totalStrokes: totalStrokesRef.current,
      sentAt: Date.now(),
    });
  };

  const finishMatch = async () => {
    if (matchDoneRef.current) return;
    matchDoneRef.current = true;
    setMatchDone(true);
    try {
      document.exitPointerLock?.();
    } catch {
      /* ignore */
    }
    try {
      await onSubmitScore({
        playerName: localPlayer.displayName,
        totalStrokes: totalStrokesRef.current,
        parTotal,
        holesPlayed: totalHoles,
        holeInOnes: hioCountRef.current,
        chaosMode: false,
        multiplayer: !isSolo,
      });
      setScoreSaved(true);
    } catch {
      /* swallow non-fatal score submit error */
    }
  };

  const advanceToHole = (nextIdx: number) => {
    if (nextIdx >= totalHoles) {
      void finishMatch();
      return;
    }
    intermissionRef.current = false;
    setIntermission(null);
    postSinkDeadlineRef.current = null;
    releaseLocalCartSeat();
    warnedGreenCartRef.current = false;
    holeIndexRef.current = nextIdx;
    setHoleIndex(nextIdx);
    const hole = holes[nextIdx];
    const initBall = createInitialBallState(hole);
    ballRef.current = initBall;
    pickRecommendedClub(initBall, hole, true);
    placePlayerAtBall(initBall, hole, true);
    crouchToggleRef.current = false;
    tracerPointsRef.current = [];
    holeRebuildFnRef.current?.(nextIdx);
    cartRebuildFnRef.current?.(hole);
    showBanner(`HOLE ${hole.id} · ${hole.name.toUpperCase()} (PAR ${hole.par})`, '#38bdf8', 2800);
    broadcastNow(true);
  };

  const recordLocalHoleComplete = (strokes: number) => {
    const idx = holeIndexRef.current;
    const hole = holes[idx];
    const nextScores = { ...scoresRef.current };
    const arr = [...(nextScores[localPlayer.userId] ?? Array(totalHoles).fill(null))];
    arr[idx] = strokes;
    nextScores[localPlayer.userId] = arr;
    scoresRef.current = nextScores;
    setPlayerScores(nextScores);
    totalStrokesRef.current += strokes;
    if (strokes === 1) hioCountRef.current += 1;

    const lbl = scoreLabel(strokes, hole.par);
    showBanner(`${lbl.text} (${strokes})`, lbl.color, 3600);
    soundEngine.playSfx('golfCup');

    if (isHost) {
      const hasMore = idx + 1 < totalHoles;
      setIntermission({
        holeNum: hole.id,
        holeName: hole.name,
        myStrokes: strokes,
        par: hole.par,
      });
      intermissionRef.current = true;
      if (intermissionTimerRef.current !== null) {
        window.clearTimeout(intermissionTimerRef.current);
      }
      intermissionTimerRef.current = window.setTimeout(() => {
        intermissionTimerRef.current = null;
        if (hasMore) {
          onBroadcastHoleAdvance({
            roomId,
            nextHoleIndex: idx + 1,
            hostId: localPlayer.userId,
            sentAt: Date.now(),
          });
          advanceToHole(idx + 1);
        } else {
          onBroadcastHoleAdvance({
            roomId,
            nextHoleIndex: idx + 1,
            hostId: localPlayer.userId,
            matchFinished: true,
            sentAt: Date.now(),
          });
          void finishMatch();
        }
      }, INTERMISSION_MS);
    } else {
      postSinkDeadlineRef.current = performance.now() + POST_SINK_TIMER_SEC * 1000;
    }
    broadcastNow(true);
  };

  // Expose multiplayer callbacks to App.tsx
  useImperativeHandle(handleRef, () => ({
    applyRemoteState: (payload) => {
      if (payload.userId === localPlayer.userId) return;
      const r = remotesRef.current.get(payload.userId);
      if (!r) return;
      r.holeIndex = payload.holeIndex;
      r.targetBx = payload.bx;
      r.targetBy = payload.by ?? 0;
      r.targetBz = payload.bz;
      r.targetPx = payload.px;
      r.targetPz = payload.pz;
      r.yaw = payload.yaw;
      if (payload.clubId && payload.clubId in GOLF_CLUBS) {
        r.clubId = payload.clubId as GolfClubId;
      }
      r.targetChargePct = payload.chargePct ?? 0;
      if (r.targetChargePct > 0.04) {
        r.lastPeakCharge = Math.max(r.lastPeakCharge, r.targetChargePct);
      }
      r.crouching = Boolean(payload.crouching);

      const prevCartId = r.cartId;
      const prevCartSeat = r.cartSeat;
      r.cartId = payload.cartId ?? null;
      r.cartSeat = payload.cartSeat ?? null;

      // Clear vacated seat on old cart if remote left/changed
      if (prevCartId && (prevCartId !== r.cartId || prevCartSeat !== r.cartSeat)) {
        const oldCart = cartsRef.current.find((c) => c.id === prevCartId);
        if (oldCart) {
          if (oldCart.driverId === payload.userId) oldCart.driverId = null;
          if (oldCart.passengerId === payload.userId) oldCart.passengerId = null;
        }
      }

      // Sync remote-driven cart position & velocity
      if (r.cartId && r.cartSeat === 'driver' && payload.cartX != null && payload.cartZ != null) {
        const cart = cartsRef.current.find((c) => c.id === r.cartId);
        if (cart && !(localCartIdRef.current === cart.id && localCartSeatRef.current === 'driver')) {
          cart.driverId = payload.userId;
          cart.targetX = payload.cartX;
          cart.targetZ = payload.cartZ;
          cart.targetYaw = payload.cartYaw ?? cart.yaw;
          cart.targetSpeed = payload.cartSpeed ?? 0;
          cart.targetSteer = payload.cartSteer ?? 0;
          cart.lastRemoteSyncMs = performance.now();
        }
      } else if (r.cartId && r.cartSeat === 'passenger') {
        const cart = cartsRef.current.find((c) => c.id === r.cartId);
        if (cart) cart.passengerId = payload.userId;
      }

      // Trigger remote swing animation + SFX + divot particles on release
      if (payload.swingSeq != null && payload.swingSeq > r.swingSeq) {
        r.swingSeq = payload.swingSeq;
        r.localSwingAtMs = performance.now();
        r.swingPower = payload.swingPower ?? Math.max(0.3, r.lastPeakCharge);
        r.targetChargePct = 0;
        if (r.holeIndex === holeIndexRef.current) {
          const isPutter = GOLF_CLUBS[r.clubId].kind === 'putter';
          soundEngine.playSfx(isPutter ? 'golfPutt' : 'golfSwing');
          if (!isPutter && sceneRef.current) {
            const hole = holes[holeIndexRef.current];
            const surf = sampleSurface(hole, r.bx, r.bz).surface;
            const col = surf === 'sand' ? 0xe7d5a8 : 0x65a30d;
            const geo = particleGeoRef.current ?? new THREE.SphereGeometry(0.08, 6, 6);
            if (!particleGeoRef.current) particleGeoRef.current = geo;
            for (let i = 0; i < 8; i++) {
              const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col }));
              m.position.set(r.bx, r.by + 0.08, r.bz);
              const a = Math.random() * Math.PI * 2;
              const sp = 2.8 * (0.4 + Math.random() * 0.7);
              sceneRef.current.add(m);
              particlesRef.current.push({
                mesh: m,
                vx: Math.cos(a) * sp,
                vy: 1.5 + Math.random() * 2.5,
                vz: Math.sin(a) * sp,
                life: 0,
                maxLife: 0.45 + Math.random() * 0.3,
              });
            }
          }
        }
      }

      // Remote cart horn!
      if (payload.hornSeq != null && payload.hornSeq > r.hornSeq) {
        r.hornSeq = payload.hornSeq;
        if (r.holeIndex === holeIndexRef.current) {
          soundEngine.playSfx('golfCartHorn');
        }
      }

      r.strokes = payload.strokes;
      r.sunk = payload.sunk;
      r.totalStrokes = payload.totalStrokes;
      r.lastSeenAt = performance.now();
      if (payload.sunk) {
        const nextScores = { ...scoresRef.current };
        const arr = [...(nextScores[payload.userId] ?? Array(totalHoles).fill(null))];
        if (arr[payload.holeIndex] == null) {
          arr[payload.holeIndex] = payload.strokes;
          nextScores[payload.userId] = arr;
          scoresRef.current = nextScores;
          setPlayerScores(nextScores);
        }
      }
    },
    applyRemoteBump: () => {
      /* collisions disabled in realistic championship mode */
    },
    applyRemoteChaos: () => {
      /* power-ups removed */
    },
    applyHoleAdvance: (payload) => {
      if (payload.roomId !== roomId) return;
      if (payload.matchFinished) {
        void finishMatch();
      } else {
        advanceToHole(payload.nextHoleIndex);
      }
    },
    applyPlayerLeft: (userId) => {
      const r = remotesRef.current.get(userId);
      if (!r) return;
      // Free cart seat occupied by disconnected player
      cartsRef.current.forEach((c) => {
        if (c.driverId === userId) c.driverId = null;
        if (c.passengerId === userId) c.passengerId = null;
      });
      if (sceneRef.current) {
        sceneRef.current.remove(r.ballMesh, r.shadowMesh, r.rig.root);
      }
      disposeObject3D(r.ballMesh);
      disposeObject3D(r.shadowMesh);
      disposeRemoteGolferRig(r.rig);
      r.namePlateEl?.remove();
      remotesRef.current.delete(userId);
    },
  }));

  // Main Three.js setup & game loop
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // Clear focus left over from lobby modal buttons so Enter/Space never re-triggers them
    (document.activeElement as HTMLElement | null)?.blur?.();
    const mountBlurRaf = requestAnimationFrame(() => {
      (document.activeElement as HTMLElement | null)?.blur?.();
    });

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0xc7e2f8, 0.0021);
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      62,
      container.clientWidth / Math.max(1, container.clientHeight),
      0.15,
      650
    );

    // Sky dome + sun disc + drifting soft clouds
    scene.add(makeSkyDome());
    const sunDisc = new THREE.Mesh(
      new THREE.SphereGeometry(14, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xfff7d6, fog: false })
    );
    sunDisc.position.set(165, 195, -210);
    scene.add(sunDisc);

    const cloudGroup = new THREE.Group();
    const clouds: THREE.Group[] = [];
    for (let i = 0; i < 14; i++) {
      const c = buildSoftCloud();
      c.position.set(-220 + Math.random() * 440, 72 + Math.random() * 32, -260 + Math.random() * 480);
      c.scale.setScalar(0.85 + Math.random() * 0.9);
      cloudGroup.add(c);
      clouds.push(c);
    }
    scene.add(cloudGroup);

    // Natural daylight lighting + dynamic shadow frustum tracking ball/player
    const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x3b6e30, 0.88);
    scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfff5e0, 1.85);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -58;
    sun.shadow.camera.right = 58;
    sun.shadow.camera.top = 58;
    sun.shadow.camera.bottom = -58;
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 260;
    sun.shadow.bias = -0.0005;
    scene.add(sun);
    scene.add(sun.target);

    // Shared procedural textures
    const sharedTex = {
      roughTex: makeRoughTexture(),
      fairwayTex: makeFairwayTexture(),
      greenTex: makeGreenTexture(),
      sandTex: makeSandTexture(),
      waterTex: makeWaterTexture(),
    };

    // Active hole geometry container
    let activeFlagGroup: THREE.Group | null = null;
    let activeFlagBanner: THREE.Mesh | null = null;

    const rebuildHole = (idx: number) => {
      if (courseGroupRef.current) {
        scene.remove(courseGroupRef.current);
        disposeObject3D(courseGroupRef.current);
        courseGroupRef.current = null;
      }
      const hole = holes[idx];
      const built = buildCourseGeometry(hole, sharedTex);
      courseGroupRef.current = built.group;
      activeFlagGroup = built.flagGroup;
      activeFlagBanner = built.flagBanner;
      scene.add(built.group);
    };
    holeRebuildFnRef.current = rebuildHole;
    rebuildHole(0);

    // Golf cart spawner & 3D meshes
    const cartVisualsMap = cartVisualsRef.current;
    const CART_ACCENTS = [0x10b981, 0x0284c7, 0xd97706, 0x7c3aed, 0xf43f5e, 0x06b6d4];
    const rebuildCartsForHole = (hole: GolfHoleDef) => {
      cartVisualsMap.forEach((v) => {
        scene.remove(v.group);
        disposeGolfCartVisual(v);
      });
      cartVisualsMap.clear();
      const spawned = spawnHoleCarts(hole, players.length);
      cartsRef.current = spawned;
      spawned.forEach((cart, idx) => {
        const visual = buildGolfCartMesh(CART_ACCENTS[idx % CART_ACCENTS.length]);
        syncGolfCartVisual(visual, cart);
        scene.add(visual.group);
        cartVisualsMap.set(cart.id, visual);
      });
    };
    cartRebuildFnRef.current = rebuildCartsForHole;

    // Local seated avatar rig shown only in 3rd-person cart chase camera
    const localCartAvatarRig = createRemoteGolferRig(localPlayer.avatar, clubIdRef.current);
    localCartAvatarRig.root.visible = false;
    scene.add(localCartAvatarRig.root);
    localCartAvatarRigRef.current = localCartAvatarRig;

    // Initial stance & carts for Hole 1
    const firstHole = holes[0];
    pickRecommendedClub(ballRef.current, firstHole, true);
    placePlayerAtBall(ballRef.current, firstHole, true);
    rebuildCartsForHole(firstHole);

    // Local golf ball + contact shadow disc + strike reach ring + locator beacon
    const myPlayerColorIdx = Math.max(0, players.findIndex((p) => p.userId === localPlayer.userId));
    const ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.13, 24, 18),
      new THREE.MeshStandardMaterial({
        color: GOLF_BALL_COLORS[myPlayerColorIdx % GOLF_BALL_COLORS.length],
        roughness: 0.24,
        metalness: 0.05,
      })
    );
    ballMesh.castShadow = true;
    scene.add(ballMesh);

    const ballShadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.16, 16),
      new THREE.MeshBasicMaterial({
        color: 0x0a140a,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      })
    );
    ballShadow.rotation.x = -Math.PI / 2;
    scene.add(ballShadow);

    const ballReachRing = new THREE.Mesh(
      new THREE.RingGeometry(SWING_REACH - 0.14, SWING_REACH, 48),
      new THREE.MeshBasicMaterial({
        color: 0x4ade80,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    ballReachRing.rotation.x = -Math.PI / 2;
    scene.add(ballReachRing);

    const ballBeacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.26, 26, 10, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.26,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    ballBeacon.visible = false;
    scene.add(ballBeacon);

    // 3D Ballistic Aim Arc (airborne carry + separate ground roll) & Landing Bullseye
    const arcMaxPts = 180;
    const arcPositions = new Float32Array(arcMaxPts * 3);
    const arcGeo = new THREE.BufferGeometry();
    arcGeo.setAttribute('position', new THREE.BufferAttribute(arcPositions, 3));
    const arcMat = new THREE.LineDashedMaterial({
      color: 0xffffff,
      dashSize: 0.9,
      gapSize: 0.55,
      transparent: true,
      opacity: 0.85,
    });
    const arcLine = new THREE.Line(arcGeo, arcMat);
    scene.add(arcLine);

    const rollMaxPts = 40;
    const rollPositions = new Float32Array(rollMaxPts * 3);
    const rollGeo = new THREE.BufferGeometry();
    rollGeo.setAttribute('position', new THREE.BufferAttribute(rollPositions, 3));
    const rollMat = new THREE.LineDashedMaterial({
      color: 0xffffff,
      dashSize: 0.55,
      gapSize: 0.45,
      transparent: true,
      opacity: 0.5,
    });
    const rollLine = new THREE.Line(rollGeo, rollMat);
    rollLine.visible = false;
    scene.add(rollLine);

    const landingCenterDot = new THREE.Mesh(
      new THREE.CircleGeometry(0.32, 24),
      new THREE.MeshBasicMaterial({
        color: 0x4ade80,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    landingCenterDot.rotation.x = -Math.PI / 2;
    landingCenterDot.visible = false;
    scene.add(landingCenterDot);

    const landingRing = new THREE.Mesh(
      new THREE.RingGeometry(0.75, 1.08, 32),
      new THREE.MeshBasicMaterial({
        color: 0x4ade80,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    landingRing.rotation.x = -Math.PI / 2;
    scene.add(landingRing);

    const landingOuterRing = new THREE.Mesh(
      new THREE.RingGeometry(1.45, 1.72, 32),
      new THREE.MeshBasicMaterial({
        color: 0x4ade80,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    landingOuterRing.rotation.x = -Math.PI / 2;
    scene.add(landingOuterRing);

    const landingBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.14, 1.8, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x4ade80,
        transparent: true,
        opacity: 0.22,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    landingBeam.visible = false;
    scene.add(landingBeam);

    // 12 crisp animated 3D trajectory beads along the airborne shot arc
    const beadCount = 12;
    const arcBeads: THREE.Mesh[] = [];
    const beadGeo = new THREE.SphereGeometry(0.075, 10, 10);
    for (let bi = 0; bi < beadCount; bi++) {
      const bMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.92,
      });
      const bead = new THREE.Mesh(beadGeo, bMat);
      bead.visible = false;
      scene.add(bead);
      arcBeads.push(bead);
    }

    // Shared particle geometry (avoids disposing geometry still used by sibling bursts)
    const particleGeo = new THREE.SphereGeometry(0.08, 6, 6);
    particleGeoRef.current = particleGeo;

    // 3D Shot Flight Tracer Ribbon
    const tracerMaxPts = 260;
    const tracerPositions = new Float32Array(tracerMaxPts * 3);
    const tracerGeo = new THREE.BufferGeometry();
    tracerGeo.setAttribute('position', new THREE.BufferAttribute(tracerPositions, 3));
    const tracerMat = new THREE.LineBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.92,
    });
    const tracerLine = new THREE.Line(tracerGeo, tracerMat);
    tracerLine.visible = false;
    scene.add(tracerLine);

    // Multiplayer remote balls & 3D animated golfer rigs
    const remotesMap = remotesRef.current;
    players.forEach((p, idx) => {
      if (p.userId === localPlayer.userId) return;
      const rig = createRemoteGolferRig(p.avatar, 'driver');
      scene.add(rig.root);

      const rb = new THREE.Mesh(
        new THREE.SphereGeometry(0.13, 18, 14),
        new THREE.MeshStandardMaterial({
          color: p.color || GOLF_BALL_COLORS[idx % GOLF_BALL_COLORS.length],
          roughness: 0.25,
        })
      );
      rb.castShadow = true;
      scene.add(rb);

      const rs = new THREE.Mesh(
        new THREE.CircleGeometry(0.16, 12),
        new THREE.MeshBasicMaterial({ color: 0x0a140a, transparent: true, opacity: 0.36, depthWrite: false })
      );
      rs.rotation.x = -Math.PI / 2;
      scene.add(rs);

      let plate: HTMLDivElement | null = null;
      let clubEl: HTMLSpanElement | null = null;
      let barWrapEl: HTMLDivElement | null = null;
      let barFillEl: HTMLDivElement | null = null;
      let barTextEl: HTMLSpanElement | null = null;
      if (namePlatesLayerRef.current) {
        plate = document.createElement('div');
        plate.className =
          'fixed pointer-events-none flex flex-col items-center gap-0.5 -translate-x-1/2 -translate-y-full';

        const topRow = document.createElement('div');
        topRow.className =
          'flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-950/75 border border-white/15 whitespace-nowrap';
        const nameSpan = document.createElement('span');
        nameSpan.className = 'text-[10px] font-semibold text-white';
        nameSpan.textContent = p.displayName;
        clubEl = document.createElement('span');
        clubEl.className = 'text-[8px] font-pixel px-1 py-0.5 rounded bg-white/10 text-emerald-300';
        clubEl.textContent = 'DR';
        topRow.appendChild(nameSpan);
        topRow.appendChild(clubEl);
        plate.appendChild(topRow);

        barWrapEl = document.createElement('div');
        barWrapEl.className =
          'hidden items-center gap-1 px-1.5 py-0.5 rounded bg-slate-950/85 border border-amber-400/45 shadow-lg';
        const track = document.createElement('div');
        track.className = 'w-14 h-1.5 rounded bg-white/15 overflow-hidden';
        barFillEl = document.createElement('div');
        barFillEl.className = 'h-full bg-emerald-400';
        barFillEl.style.width = '0%';
        track.appendChild(barFillEl);
        barTextEl = document.createElement('span');
        barTextEl.className = 'text-[9px] font-mono font-bold text-amber-200 w-7 text-right';
        barTextEl.textContent = '0%';
        barWrapEl.appendChild(track);
        barWrapEl.appendChild(barTextEl);
        plate.appendChild(barWrapEl);

        namePlatesLayerRef.current.appendChild(plate);
      }

      const initPx = firstHole.tee.x - Math.sin(firstHole.initialYaw) * BALL_SPAWN_OFFSET;
      const initPz = firstHole.tee.z - Math.cos(firstHole.initialYaw) * BALL_SPAWN_OFFSET;
      remotesMap.set(p.userId, {
        player: p,
        holeIndex: 0,
        bx: firstHole.tee.x,
        by: 0,
        bz: firstHole.tee.z,
        targetBx: firstHole.tee.x,
        targetBy: 0,
        targetBz: firstHole.tee.z,
        px: initPx,
        pz: initPz,
        prevPx: initPx,
        prevPz: initPz,
        speed: 0,
        targetPx: initPx,
        targetPz: initPz,
        yaw: firstHole.initialYaw,
        clubId: 'driver',
        targetChargePct: 0,
        displayChargePct: 0,
        lastPeakCharge: 0,
        swingSeq: 0,
        localSwingAtMs: -99999,
        swingPower: 0,
        crouching: false,
        cartId: null,
        cartSeat: null,
        hornSeq: 0,
        strokes: 0,
        sunk: false,
        totalStrokes: 0,
        lastSeenAt: performance.now(),
        ballMesh: rb,
        shadowMesh: rs,
        rig,
        namePlateEl: plate,
        namePlateClubEl: clubEl,
        namePlateBarWrapEl: barWrapEl,
        namePlateBarFillEl: barFillEl,
        namePlateBarTextEl: barTextEl,
      });
    });

    const spawnBurst = (wx: number, wy: number, wz: number, color: number, count: number, speed = 4.5) => {
      const geo = particleGeoRef.current ?? particleGeo;
      for (let i = 0; i < count; i++) {
        const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color }));
        m.position.set(wx, wy, wz);
        const a = Math.random() * Math.PI * 2;
        const sp = speed * (0.4 + Math.random() * 0.7);
        scene.add(m);
        particlesRef.current.push({
          mesh: m,
          vx: Math.cos(a) * sp,
          vy: 1.5 + Math.random() * speed * 0.85,
          vz: Math.sin(a) * sp,
          life: 0,
          maxLife: 0.45 + Math.random() * 0.35,
        });
      }
    };

    const executeShot = (power: number) => {
      const b = ballRef.current;
      const hole = holes[holeIndexRef.current];
      if (b.moving || b.sunk || localCartIdRef.current || intermissionRef.current || matchDoneRef.current) return;
      const activeClub = clubIdRef.current;
      const clampedPower = Math.max(0.06, Math.min(1, power));

      // Anchor watch camera right where player actually stood!
      aimYawRef.current = yawRef.current;
      shotAnchorCamRef.current = {
        x: playerPosRef.current.x,
        y: getTerrainHeight(hole, playerPosRef.current.x, playerPosRef.current.z) + eyeHeightRef.current,
        z: playerPosRef.current.z,
      };
      userMovedMouseInFlightRef.current = false;

      tracerPointsRef.current = [new THREE.Vector3(b.x, b.y + 0.08, b.z)];
      tracerFadeTimerRef.current = 0;
      tracerMat.opacity = 0.92;

      swingSeqRef.current += 1;
      lastSwingPowerRef.current = clampedPower;
      const isPutter = GOLF_CLUBS[activeClub].kind === 'putter';
      let shotYaw = yawRef.current;
      let effectivePower = clampedPower;
      if (!isPutter && clampedPower > 0.95) {
        const excess = (clampedPower - 0.95) / 0.05;
        shotYaw += (Math.random() - 0.5) * 2 * excess * 0.095;
        effectivePower = Math.min(1.05, clampedPower * (1 + excess * 0.05));
        showBanner('OVERPOWERED! SLIGHT SCATTER', '#fb923c', 1600);
      }
      launchGolfShot(b, hole, shotYaw, effectivePower, activeClub);
      swingAtRef.current = performance.now();
      playerMovingRef.current = false;
      soundEngine.playSfx(isPutter ? 'golfPutt' : 'golfSwing');

      const turfColor =
        sampleSurface(hole, b.x, b.z).surface === 'sand' ? 0xe7d5a8 : 0x65a30d;
      if (!isPutter) {
        spawnBurst(b.x, b.y + 0.08, b.z, turfColor, 10, 3.2);
      }
      broadcastNow(true);
    };

    const startChargeIfReady = () => {
      if (
        localCartIdRef.current ||
        ballRef.current.moving ||
        ballRef.current.sunk ||
        intermissionRef.current ||
        matchDoneRef.current
      ) {
        return false;
      }
      const dist = Math.hypot(
        playerPosRef.current.x - ballRef.current.x,
        playerPosRef.current.z - ballRef.current.z
      );
      if (dist > SWING_REACH) {
        showBanner('WALK CLOSER TO BALL (OR PRESS R)', '#fbbf24', 1500);
        return false;
      }
      chargingRef.current = true;
      chargeStartMsRef.current = performance.now();
      chargePowerRef.current = 0.05;
      broadcastNow(true);
      return true;
    };

    // Input handlers
    const onKeyDown = (e: KeyboardEvent) => {
      if (matchDoneRef.current) return;
      if (
        useHudStore.getState().quickChatOpen ||
        (e.target instanceof HTMLElement &&
          (e.target.tagName === 'INPUT' ||
            e.target.tagName === 'TEXTAREA' ||
            e.target.isContentEditable))
      ) {
        return;
      }
      const k = e.key.toLowerCase();
      keysRef.current[k] = true;

      if (e.key === 'Tab') {
        e.preventDefault();
        setScorecardOpen(true);
        return;
      }
      if (k === 'c' && !e.repeat && !e.metaKey && !e.altKey && !localCartIdRef.current) {
        crouchToggleRef.current = !crouchToggleRef.current;
        broadcastNow(true);
        return;
      }
      if (k === 'g' && !e.repeat) {
        toggleCartEnterExit();
        return;
      }
      if (k === 'h' && !e.repeat && !localCartIdRef.current) {
        callCartNearby();
        return;
      }
      if (k === 'f' && !e.repeat && localCartIdRef.current) {
        honkCartHorn();
        return;
      }
      if (k === 'r' && !e.repeat && !ballRef.current.moving && !ballRef.current.sunk) {
        warpToBall();
        return;
      }
      if (k === 'v' && !e.repeat) {
        toggleCameraMode();
        return;
      }
      if (k === 'q' && !e.repeat) {
        cycleClub(-1);
        return;
      }
      if (k === 'e' && !e.repeat) {
        cycleClub(1);
        return;
      }
      if (k >= '1' && k <= '7' && !e.repeat) {
        const idx = Number(k) - 1;
        if (GOLF_CLUB_ORDER[idx]) selectClub(GOLF_CLUB_ORDER[idx]);
        return;
      }
      if (e.code === 'Enter' || e.code === 'NumpadEnter') {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) startChargeIfReady();
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat && !chargingRef.current && !localCartIdRef.current && playerJumpOffsetRef.current <= 0.01) {
          playerVelYRef.current = SCOUT_JUMP_VEL;
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (
        useHudStore.getState().quickChatOpen ||
        (e.target instanceof HTMLElement &&
          (e.target.tagName === 'INPUT' ||
            e.target.tagName === 'TEXTAREA' ||
            e.target.isContentEditable))
      ) {
        return;
      }
      const k = e.key.toLowerCase();
      keysRef.current[k] = false;
      if (e.key === 'Tab') {
        setScorecardOpen(false);
        return;
      }
      if (e.code === 'Enter' || e.code === 'NumpadEnter') {
        e.preventDefault();
        e.stopPropagation();
        if (chargingRef.current) {
          chargingRef.current = false;
          executeShot(chargePowerRef.current);
          chargePowerRef.current = 0;
        }
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const onBlur = () => {
      keysRef.current = {};
      rmbDraggingRef.current = false;
      mouseChargeStartedRef.current = false;
      if (chargingRef.current) {
        chargingRef.current = false;
        chargePowerRef.current = 0;
        broadcastNow(true);
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      if ((e.target as HTMLElement)?.closest('[data-golf-ui="true"]')) return;
      if (matchDoneRef.current) return;
      if (e.button === 2) {
        if (chargingRef.current) {
          chargingRef.current = false;
          chargePowerRef.current = 0;
          mouseChargeStartedRef.current = false;
          broadcastNow(true);
        } else {
          rmbDraggingRef.current = true;
        }
        return;
      }
      if (e.button === 0) {
        (document.activeElement as HTMLElement | null)?.blur?.();
        if (!localCartIdRef.current && inReachRef.current) {
          if (startChargeIfReady()) {
            lmbDownAtRef.current = performance.now();
            mouseChargeStartedRef.current = true;
          }
          return;
        }
        const wasLocked = document.pointerLockElement === renderer.domElement;
        if (!wasLocked && renderer.domElement.requestPointerLock) {
          try {
            renderer.domElement.requestPointerLock();
          } catch {
            /* ignore */
          }
        }
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 2) {
        rmbDraggingRef.current = false;
        return;
      }
      if (e.button === 0 && chargingRef.current) {
        const heldMs = performance.now() - lmbDownAtRef.current;
        const wasMouseUnlockedTap =
          mouseChargeStartedRef.current &&
          document.pointerLockElement !== renderer.domElement &&
          heldMs < 130;
        mouseChargeStartedRef.current = false;
        chargingRef.current = false;
        if (wasMouseUnlockedTap) {
          chargePowerRef.current = 0;
          broadcastNow(true);
          if (renderer.domElement.requestPointerLock) {
            try {
              renderer.domElement.requestPointerLock();
            } catch {
              /* ignore */
            }
          }
          return;
        }
        executeShot(chargePowerRef.current);
        chargePowerRef.current = 0;
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      if (chargingRef.current) return;
      const isLocked = document.pointerLockElement === renderer.domElement;
      const inCart = Boolean(localCartIdRef.current);
      const canDragLook =
        rmbDraggingRef.current || (e.buttons === 1 && (!inReachRef.current || inCart));
      if (!isLocked && !canDragLook) return;
      const sens = 0.0024;
      if (inCart && cartCamModeRef.current === 'third') {
        const nextOff = cartLookYawOffsetRef.current - e.movementX * sens;
        cartLookYawOffsetRef.current = Math.atan2(Math.sin(nextOff), Math.cos(nextOff));
        cartLookPitchRef.current = Math.max(0.06, Math.min(0.85, cartLookPitchRef.current + e.movementY * sens));
        lastCartMouseMoveAtRef.current = performance.now();
        return;
      }
      yawRef.current -= e.movementX * sens;
      pitchRef.current = Math.max(-0.85, Math.min(0.55, pitchRef.current - e.movementY * sens));
      if (ballRef.current.moving) {
        userMovedMouseInFlightRef.current = true;
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (ballRef.current.moving || ballRef.current.sunk) return;
      e.preventDefault();
      cycleClub(e.deltaY > 0 ? 1 : -1);
    };

    const onContextMenu = (e: MouseEvent) => e.preventDefault();
    const onPointerLockChange = () => {
      setPointerLocked(document.pointerLockElement === renderer.domElement);
    };

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', onBlur);
    window.addEventListener('resize', onResize);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('mousemove', onMouseMove);
    renderer.domElement.addEventListener('mousedown', onMouseDown);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });
    renderer.domElement.addEventListener('contextmenu', onContextMenu);
    document.addEventListener('pointerlockchange', onPointerLockChange);

    // Animation loop
    let rafId = 0;
    let lastTime = performance.now();
    let bobPhase = 0;
    let lastHudPush = 0;

    const tick = (nowMs: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, (nowMs - lastTime) / 1000);
      lastTime = nowMs;
      const nowSec = nowMs / 1000;
      const hole = holes[holeIndexRef.current];
      const b = ballRef.current;

      // Drift clouds and scroll water ripples subtly
      sharedTex.waterTex.offset.x += dt * 0.015;
      sharedTex.waterTex.offset.y += dt * 0.01;
      for (const c of clouds) {
        c.position.x += dt * (0.6 + hole.wind.mph * 0.12);
        if (c.position.x > 260) c.position.x = -260;
      }

      // Wind-rippling flag pennant + auto-lift when ball approaches cup
      if (activeFlagBanner && activeFlagGroup) {
        activeFlagGroup.rotation.y = Math.atan2(hole.wind.x, hole.wind.z) - Math.PI * 0.5;
        const fPos = activeFlagBanner.geometry.attributes.position;
        for (let i = 0; i < fPos.count; i++) {
          const lx = fPos.getX(i);
          const amp = (lx + 0.92) / 1.85;
          fPos.setZ(i, Math.sin(nowSec * (4.5 + hole.wind.mph * 0.4) - lx * 3.5) * 0.14 * amp);
        }
        fPos.needsUpdate = true;
        const cupDist = Math.hypot(b.x - hole.cup.x, b.z - hole.cup.z);
        activeFlagGroup.position.y =
          getTerrainHeight(hole, hole.cup.x, hole.cup.z) + (cupDist < 2.2 ? 0.85 : 0);
      }

      const isCrouching = !localCartIdRef.current && (crouchToggleRef.current || Boolean(keysRef.current['control']));
      const distToBall = Math.hypot(
        playerPosRef.current.x - b.x,
        playerPosRef.current.z - b.z
      );
      const inReach = !localCartIdRef.current && !b.moving && !b.sunk && distToBall <= SWING_REACH;
      inReachRef.current = inReach;

      const targetEye = isCrouching
        ? CROUCH_EYE_HEIGHT
        : inReach
        ? clubIdRef.current === 'putter'
          ? PUTT_EYE_HEIGHT
          : ADDRESS_EYE_HEIGHT
        : WALK_EYE_HEIGHT;
      eyeHeightRef.current += (targetEye - eyeHeightRef.current) * (1 - Math.exp(-12 * dt));

      // Smooth predictable linear triangle power ramp (slower for putter precision)
      if (chargingRef.current) {
        const isPutter = GOLF_CLUBS[clubIdRef.current].kind === 'putter';
        const rampRate = isPutter ? 0.62 : 0.85;
        const elapsed = (nowMs - chargeStartMsRef.current) / 1000;
        const cycle = (elapsed * rampRate) % 2;
        const tri = cycle <= 1 ? cycle : 2 - cycle;
        chargePowerRef.current = Math.max(0.08, Math.min(1, 0.08 + tri * 0.92));
        if (Math.abs(chargePowerRef.current - lastBroadcastChargeRef.current) >= 0.025) {
          broadcastNow(false);
        }
      }

      // Step 3D golf ball physics
      if (b.moving) {
        const ev = stepGolfBall(b, hole, dt);
        if (tracerPointsRef.current.length < tracerMaxPts) {
          const last = tracerPointsRef.current[tracerPointsRef.current.length - 1];
          if (!last || Math.hypot(b.x - last.x, b.y - last.y, b.z - last.z) > 0.45) {
            tracerPointsRef.current.push(new THREE.Vector3(b.x, b.y + 0.08, b.z));
          }
        }
        if (ev.treeHit) soundEngine.playSfx('golfBounce');
        if (ev.waterSplash) soundEngine.playSfx('golfSplash');
        if (ev.landed) {
          if (ev.landSurface === 'sand') {
            spawnBurst(b.x, b.y + 0.05, b.z, 0xe7d5a8, 10, 2.8);
          }
          if (ev.carryYards && ev.carryYards > 40) {
            showBanner(`CARRY ${ev.carryYards} YD · ${surfaceLabel(ev.landSurface ?? 'fairway').text}`, '#e2e8f0', 1800);
          }
        }
        if (ev.waterSplash) {
          spawnBurst(b.x, 0.25, b.z, 0x38bdf8, 18, 4.5);
          showBanner('WATER HAZARD · +1 PENALTY', '#38bdf8', 2600);
          pickRecommendedClub(b, hole, false);
          broadcastNow(true);
        } else if (ev.outOfBounds) {
          showBanner('OUT OF BOUNDS · +1 PENALTY', '#f87171', 2600);
          pickRecommendedClub(b, hole, false);
          broadcastNow(true);
        } else if (ev.sunk) {
          spawnBurst(hole.cup.x, getTerrainHeight(hole, hole.cup.x, hole.cup.z) + 0.5, hole.cup.z, 0xfde047, 22, 5.2);
          recordLocalHoleComplete(b.strokes);
        } else if (ev.stopped) {
          tracerFadeTimerRef.current = nowMs + 2200;
          if (b.strokes >= MAX_STROKES_PER_HOLE) {
            showBanner('MAX STROKES REACHED', '#fb923c', 2200);
            recordLocalHoleComplete(MAX_STROKES_PER_HOLE);
          } else {
            const totalY = ev.totalYards ?? 0;
            const sLabel = surfaceLabel(ev.stopSurface ?? 'fairway');
            pickRecommendedClub(b, hole, false);
            if (totalY >= 20) {
              showBanner(`${totalY} YD · ${sLabel.text} · WALK/DRIVE OR PRESS R`, sLabel.color, 2600);
            } else {
              showBanner(`${sLabel.text} · WALK/DRIVE OR PRESS R`, sLabel.color, 2000);
            }
            broadcastNow(true);
          }
        } else {
          broadcastNow(false);
        }
      }

      // Fade shot tracer gently after stopping
      if (!b.moving && tracerPointsRef.current.length > 1 && tracerFadeTimerRef.current > 0) {
        const rem = tracerFadeTimerRef.current - nowMs;
        if (rem <= 0) {
          tracerPointsRef.current = [];
          tracerFadeTimerRef.current = 0;
        } else {
          tracerMat.opacity = Math.min(0.92, rem / 1000);
        }
      }

      // Update ball mesh + altitude-scaled ground contact shadow + reach ring + beacon
      ballMesh.position.set(b.x, b.y + 0.12, b.z);
      const groundUnderBall = getTerrainHeight(hole, b.x, b.z);
      const altitude = Math.max(0, b.y - groundUnderBall);
      ballShadow.position.set(b.x, groundUnderBall + 0.025, b.z);
      const shadowScale = Math.max(0.35, 1 - altitude * 0.045);
      ballShadow.scale.setScalar(shadowScale);
      (ballShadow.material as THREE.MeshBasicMaterial).opacity = Math.max(0.08, 0.44 - altitude * 0.022);

      ballReachRing.visible = !b.moving && !b.sunk && !matchDoneRef.current;
      if (ballReachRing.visible) {
        ballReachRing.position.set(b.x, groundUnderBall + 0.032, b.z);
        const rMat = ballReachRing.material as THREE.MeshBasicMaterial;
        if (inReach) {
          rMat.color.setHex(chargingRef.current ? 0xfde047 : 0x4ade80);
          rMat.opacity = 0.52 + Math.sin(nowSec * 4.5) * 0.12;
        } else {
          rMat.color.setHex(0xffffff);
          rMat.opacity = 0.25;
        }
      }

      ballBeacon.visible = !b.sunk && !matchDoneRef.current && distToBall > 8;
      if (ballBeacon.visible) {
        ballBeacon.position.set(b.x, groundUnderBall + 13, b.z);
        (ballBeacon.material as THREE.MeshBasicMaterial).opacity = 0.18 + Math.sin(nowSec * 3.0) * 0.08;
      }

      // Update 3D tracer ribbon
      if (tracerPointsRef.current.length >= 2) {
        tracerLine.visible = true;
        const tAttr = tracerGeo.attributes.position as THREE.BufferAttribute;
        const count = Math.min(tracerMaxPts, tracerPointsRef.current.length);
        for (let i = 0; i < count; i++) {
          const p = tracerPointsRef.current[i];
          tAttr.setXYZ(i, p.x, p.y, p.z);
        }
        tracerGeo.setDrawRange(0, count);
        tAttr.needsUpdate = true;
      } else {
        tracerLine.visible = false;
      }

      // Update 3D Aim Arc (airborne + roll) & Landing Bullseye when on foot inside SWING_REACH
      let previewLanding: { x: number; z: number; surface: GolfSurface } | null = null;
      let predictedCarry = 0;
      let predictedTotal = 0;
      let predictedLandingSurface: GolfSurface = 'fairway';
      const distToPinYardsNow = Math.hypot(hole.cup.x - b.x, hole.cup.z - b.z) * YARDS_PER_UNIT;
      const idealPinPower = Math.max(
        0.22,
        Math.min(
          0.92,
          distToPinYardsNow / Math.max(1, GOLF_CLUBS[clubIdRef.current].maxYards)
        )
      );
      const idlePreviewPower = distToPinYardsNow > GOLF_CLUBS[clubIdRef.current].maxYards ? 0.85 : idealPinPower;

      if (inReach && !matchDoneRef.current) {
        // Teedle-style [ / ] fine-tune aim nudge (preserves Q/E club switching & C crouch)
        if (keysRef.current['[']) yawRef.current += 0.85 * dt;
        if (keysRef.current[']']) yawRef.current -= 0.85 * dt;

        aimYawRef.current = yawRef.current;
        const previewPower = chargingRef.current ? chargePowerRef.current : idlePreviewPower;
        const preview = computeTrajectoryPreview(b, hole, yawRef.current, previewPower, clubIdRef.current);
        predictedCarry = preview.carryYards;
        predictedTotal = preview.totalYards;

        const totalPts = preview.points.length;
        const flightEndIdx = Math.max(0, Math.min(totalPts - 1, preview.flightEndIndex));
        const arcCount = Math.min(arcMaxPts, flightEndIdx + 1);
        const pAttr = arcGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < arcCount; i++) {
          const pt = preview.points[i];
          pAttr.setXYZ(i, pt.x, pt.y, pt.z);
        }
        arcGeo.setDrawRange(0, arcCount);
        pAttr.needsUpdate = true;
        arcLine.computeLineDistances();
        arcLine.visible = arcCount >= 2;
        const arcColorHex = chargingRef.current
          ? previewPower > 0.95
            ? 0xef4444
            : 0xfde047
          : new THREE.Color(GOLF_CLUBS[clubIdRef.current].color).getHex();
        arcMat.color.setHex(arcColorHex);

        // Separate softer dashed roll line after landing
        const rollPtsCount = Math.min(rollMaxPts, totalPts - flightEndIdx);
        if (rollPtsCount >= 2 && GOLF_CLUBS[clubIdRef.current].kind !== 'putter') {
          const rAttr = rollGeo.attributes.position as THREE.BufferAttribute;
          for (let i = 0; i < rollPtsCount; i++) {
            const pt = preview.points[flightEndIdx + i];
            rAttr.setXYZ(i, pt.x, pt.y, pt.z);
          }
          rollGeo.setDrawRange(0, rollPtsCount);
          rAttr.needsUpdate = true;
          rollLine.computeLineDistances();
          rollMat.color.setHex(chargingRef.current && previewPower > 0.95 ? 0xf87171 : 0xffffff);
          rollLine.visible = true;
        } else {
          rollLine.visible = false;
        }

        // Animate crisp trajectory beads strictly along the airborne segment, skipping near camera
        for (let bi = 0; bi < arcBeads.length; bi++) {
          const bead = arcBeads[bi];
          if (arcCount < 4) {
            bead.visible = false;
            continue;
          }
          const rawT = ((bi / arcBeads.length) + nowSec * 0.4) % 1;
          const t = 0.12 + rawT * 0.84;
          const ptIdx = Math.min(arcCount - 1, Math.floor(t * (arcCount - 1)));
          const pt = preview.points[ptIdx];
          bead.position.set(pt.x, pt.y + 0.06, pt.z);
          const camDist = bead.position.distanceTo(camera.position);
          if (camDist < 4.5) {
            bead.visible = false;
            continue;
          }
          const distScale = Math.max(0.55, Math.min(2.1, camDist * 0.016));
          bead.scale.setScalar(distScale * (0.9 + Math.sin(nowSec * 5 + bi) * 0.12));
          (bead.material as THREE.MeshBasicMaterial).color.setHex(
            chargingRef.current && previewPower > 0.95 ? 0xf87171 : 0xffffff
          );
          bead.visible = true;
        }

        if (preview.landing) {
          predictedLandingSurface = preview.landing.surface;
          previewLanding = {
            x: preview.landing.x,
            z: preview.landing.z,
            surface: preview.landing.surface,
          };
          landingCenterDot.visible = true;
          landingRing.visible = true;
          landingOuterRing.visible = true;
          landingBeam.visible = true;
          landingCenterDot.position.set(preview.landing.x, preview.landing.y + 0.06, preview.landing.z);
          landingRing.position.set(preview.landing.x, preview.landing.y + 0.05, preview.landing.z);
          landingOuterRing.position.set(preview.landing.x, preview.landing.y + 0.04, preview.landing.z);
          const outerPulse = 1 + Math.sin(nowSec * 5) * 0.14;
          landingOuterRing.scale.setScalar(outerPulse);
          landingBeam.position.set(preview.landing.x, preview.landing.y + 0.9, preview.landing.z);
          const ringColor =
            preview.landing.surface === 'water'
              ? 0xef4444
              : preview.landing.surface === 'sand'
              ? 0xfbbf24
              : preview.landing.surface === 'green' || preview.landing.surface === 'fairway'
              ? 0x4ade80
              : 0xa3e635;
          (landingCenterDot.material as THREE.MeshBasicMaterial).color.setHex(ringColor);
          (landingRing.material as THREE.MeshBasicMaterial).color.setHex(ringColor);
          (landingOuterRing.material as THREE.MeshBasicMaterial).color.setHex(ringColor);
          (landingBeam.material as THREE.MeshBasicMaterial).color.setHex(ringColor);

          const llEl = landingLabelRef.current;
          if (llEl) {
            const lp = new THREE.Vector3(
              preview.landing.x,
              preview.landing.y + 2.25,
              preview.landing.z
            ).project(camera);
            if (lp.z < 1 && lp.z > -1) {
              const sMeta = surfaceLabel(preview.landing.surface);
              const badgeColor =
                preview.landing.surface === 'water'
                  ? '#f87171'
                  : preview.landing.surface === 'sand'
                  ? '#fcd34d'
                  : sMeta.color;
              llEl.style.display = 'flex';
              llEl.style.left = `${(lp.x * 0.5 + 0.5) * container.clientWidth}px`;
              llEl.style.top = `${(-lp.y * 0.5 + 0.5) * container.clientHeight}px`;
              llEl.style.color = badgeColor;
              llEl.textContent =
                preview.landing.surface === 'water'
                  ? `${preview.carryYards} yd · WATER!`
                  : `${preview.carryYards} yd · ${sMeta.text}`;
            } else {
              llEl.style.display = 'none';
            }
          }
        } else {
          landingCenterDot.visible = false;
          landingRing.visible = false;
          landingOuterRing.visible = false;
          landingBeam.visible = false;
          if (landingLabelRef.current) landingLabelRef.current.style.display = 'none';
        }
      } else {
        arcLine.visible = false;
        rollLine.visible = false;
        landingCenterDot.visible = false;
        landingRing.visible = false;
        landingOuterRing.visible = false;
        landingBeam.visible = false;
        if (landingLabelRef.current) landingLabelRef.current.style.display = 'none';
        for (const bead of arcBeads) bead.visible = false;
      }

      // ── Step Carts (Local Driver Physics + Remote Cart Interpolation) ─────
      const activeCartId = localCartIdRef.current;
      const activeCartSeat = localCartSeatRef.current;
      let activeCart: GolfCartState | null = null;
      let nearSeat: 'driver' | 'passenger' | null = null;

      for (const cart of cartsRef.current) {
        if (cart.id === activeCartId) activeCart = cart;
        if (cart.id === activeCartId && activeCartSeat === 'driver') {
          const throttle =
            (keysRef.current['w'] || keysRef.current['arrowup'] ? 1 : 0) -
            (keysRef.current['s'] || keysRef.current['arrowdown'] ? 1 : 0);
          const steerInput =
            (keysRef.current['a'] || keysRef.current['arrowleft'] ? 1 : 0) -
            (keysRef.current['d'] || keysRef.current['arrowright'] ? 1 : 0);
          const prevYaw = cart.yaw;
          const ce = stepGolfCartPhysics(
            cart,
            hole,
            {
              throttle,
              steerInput,
              boost: Boolean(keysRef.current['shift']),
              handbrake: Boolean(keysRef.current[' ']),
            },
            dt
          );
          if (cartCamModeRef.current === 'first') {
            yawRef.current += cart.yaw - prevYaw;
          }
          if (ce.hitTree) soundEngine.playSfx('golfBounce');
          cartDriftingHudRef.current = Boolean(ce.drifting);
          driftTierHudRef.current = ce.driftTier ?? 0;
          cartBoostHudRef.current = cart.driftBoostTimer > 0;
          if (ce.drifting && nowMs - lastDriftSparkRef.current > 70) {
            lastDriftSparkRef.current = nowMs;
            const bX = cart.x - Math.sin(cart.yaw) * 0.95;
            const bZ = cart.z - Math.cos(cart.yaw) * 0.95;
            const sparkCol =
              ce.driftTier === 2 ? 0xfde047 : ce.driftTier === 1 ? 0x38bdf8 : 0xe2e8f0;
            spawnBurst(bX, cart.y + 0.2, bZ, sparkCol, 4, 2.5);
          }
          if (ce.driftBoostTriggered) {
            soundEngine.playSfx('golfBoost');
            spawnBurst(cart.x, cart.y + 0.4, cart.z, ce.driftBoostTriggered === 2 ? 0xfde047 : 0x38bdf8, 12, 4.2);
            showBanner(
              ce.driftBoostTriggered === 2 ? 'SUPER DRIFT BOOST!' : 'MINI-TURBO!',
              ce.driftBoostTriggered === 2 ? '#fde047' : '#38bdf8',
              1200
            );
          }
          if (ce.onGreen && !warnedGreenCartRef.current) {
            warnedGreenCartRef.current = true;
            showBanner('CAREFUL ON THE GREEN!', '#fbbf24', 1800);
          } else if (!ce.onGreen && warnedGreenCartRef.current) {
            warnedGreenCartRef.current = false;
          }
          playerPosRef.current.x = cart.x;
          playerPosRef.current.z = cart.z;
          playerPosRef.current.y = cart.y;
          if (Math.abs(cart.speed) > 0.1 || Math.abs(cart.steer) > 0.05 || throttle !== 0) {
            broadcastNow(false);
          }
        } else {
          // Check if remote driver is actively controlling this cart
          const seatInfo = findCartSeatInfo(cart);
          if (seatInfo.driverId && seatInfo.driverId !== localPlayer.userId) {
            const lk = 1 - Math.exp(-12 * dt);
            cart.x += (cart.targetX - cart.x) * lk;
            cart.z += (cart.targetZ - cart.z) * lk;
            const dYaw = Math.atan2(
              Math.sin(cart.targetYaw - cart.yaw),
              Math.cos(cart.targetYaw - cart.yaw)
            );
            cart.yaw += dYaw * lk;
            cart.speed += (cart.targetSpeed - cart.speed) * lk;
            cart.steer += (cart.targetSteer - cart.steer) * lk;
            cart.wheelSpin += (cart.speed / 0.33) * dt;
            cart.y = getTerrainHeight(hole, cart.x, cart.z);
          } else {
            // Auto-promote local passenger to driver if driver exited/disconnected
            if (cart.id === activeCartId && activeCartSeat === 'passenger') {
              localCartSeatRef.current = 'driver';
              cart.driverId = localPlayer.userId;
              cart.passengerId = null;
              showBanner('YOU TOOK THE WHEEL!', '#4ade80', 1800);
              broadcastNow(true);
            }
            // Gently coast empty cart to a halt
            if (Math.abs(cart.speed) > 0.05) {
              cart.speed *= Math.max(0, 1 - 5 * dt);
              cart.wheelSpin += (cart.speed / 0.33) * dt;
            } else {
              cart.speed = 0;
            }
          }
        }
        const visual = cartVisualsMap.get(cart.id);
        if (visual) {
          syncGolfCartVisual(visual, cart);
          const isMy1pCart = cart.id === activeCartId && cartCamModeRef.current === 'first';
          visual.steeringWheel.visible = !isMy1pCart;
        }
      }

      // Detect nearest cart prompt when on foot
      if (!activeCart) {
        let bestDist = CART_ENTER_DIST;
        for (const cart of cartsRef.current) {
          const d = Math.hypot(cart.x - playerPosRef.current.x, cart.z - playerPosRef.current.z);
          if (d <= bestDist) {
            bestDist = d;
            const info = findCartSeatInfo(cart);
            if (!info.driverId) nearSeat = 'driver';
            else if (!info.passengerId) nearSeat = 'passenger';
          }
        }
      }
      nearCartSeatRef.current = nearSeat;

      // ── Camera Logic: Golf Cart / Free Walk / Shot Follow ─────────────────
      const showLocalCartAvatar = Boolean(activeCart && cartCamModeRef.current === 'third');
      localCartAvatarRig.root.visible = showLocalCartAvatar;

      if (activeCart && localCartSeatRef.current) {
        const seatPos = getCartSeatWorldPos(activeCart, localCartSeatRef.current);
        playerPosRef.current.x = activeCart.x;
        playerPosRef.current.z = activeCart.z;
        playerPosRef.current.y = activeCart.y;
        if (cartCamModeRef.current === 'first') {
          camera.position.set(seatPos.x, seatPos.y, seatPos.z);
          camera.lookAt(
            seatPos.x + Math.sin(yawRef.current) * 16,
            seatPos.y + Math.sin(pitchRef.current) * 12,
            seatPos.z + Math.cos(yawRef.current) * 16
          );
        } else {
          if (
            Math.abs(activeCart.speed) > 1.2 &&
            !rmbDraggingRef.current &&
            nowMs - lastCartMouseMoveAtRef.current > 2200
          ) {
            cartLookYawOffsetRef.current *= Math.exp(-2.2 * dt);
            if (Math.abs(cartLookYawOffsetRef.current) < 0.002) {
              cartLookYawOffsetRef.current = 0;
            }
          }
          const camYaw = activeCart.yaw + cartLookYawOffsetRef.current;
          const camPitch = cartLookPitchRef.current;
          const orbitDist = 6.8;
          const horizDist = Math.cos(camPitch) * orbitDist;
          const vertDist = Math.sin(camPitch) * orbitDist + 1.35;
          const cx = activeCart.x - Math.sin(camYaw) * horizDist;
          const cz = activeCart.z - Math.cos(camYaw) * horizDist;
          const cy = Math.max(getTerrainHeight(hole, cx, cz) + 0.65, activeCart.y + vertDist);
          const chasePos = new THREE.Vector3(cx, cy, cz);
          camera.position.lerp(chasePos, 1 - Math.exp(-12 * dt));
          camera.lookAt(
            activeCart.x + Math.sin(camYaw) * 2.2,
            activeCart.y + 1.35,
            activeCart.z + Math.cos(camYaw) * 2.2
          );
          updateRemoteGolferRig(localCartAvatarRig, {
            px: seatPos.x,
            pz: seatPos.z,
            groundY: seatPos.y,
            yaw: activeCart.yaw,
            cameraPos: camera.position,
            clubId: clubIdRef.current,
            chargePct: 0,
            swingAgeSec: 99,
            swingPower: 0,
            lastPeakCharge: 0,
            isMoving: false,
            crouching: false,
            inCart: true,
            cartSeatWorldPos: seatPos,
            cartYaw: activeCart.yaw,
            nowSec,
          });
        }
      } else if (b.moving) {
        if (cameraModeRef.current === 'stance') {
          camera.position.set(shotAnchorCamRef.current.x, shotAnchorCamRef.current.y, shotAnchorCamRef.current.z);
          if (!userMovedMouseInFlightRef.current) {
            camera.lookAt(b.x, Math.max(b.y + 0.15, 0.3), b.z);
          } else {
            camera.lookAt(
              camera.position.x + Math.sin(yawRef.current) * 20,
              camera.position.y + Math.sin(pitchRef.current) * 20,
              camera.position.z + Math.cos(yawRef.current) * 20
            );
          }
        } else {
          const fLen = Math.hypot(b.vx, b.vz);
          const dirX = fLen > 0.2 ? b.vx / fLen : Math.sin(yawRef.current);
          const dirZ = fLen > 0.2 ? b.vz / fLen : Math.cos(yawRef.current);
          const targetCam = new THREE.Vector3(b.x - dirX * 5.2, Math.max(b.y + 2.6, 2.6), b.z - dirZ * 5.2);
          camera.position.lerp(targetCam, 1 - Math.exp(-6.5 * dt));
          camera.lookAt(b.x, b.y + 0.2, b.z);
        }
      } else {
        // Unified Free Walk & Manual Self-Alignment! (Feet plant only while charging swing)
        const fwdX = Math.sin(yawRef.current);
        const fwdZ = Math.cos(yawRef.current);
        const rightX = -Math.cos(yawRef.current);
        const rightZ = Math.sin(yawRef.current);
        let moveX = 0;
        let moveZ = 0;
        if (!chargingRef.current) {
          if (keysRef.current['w'] || keysRef.current['arrowup']) {
            moveX += fwdX;
            moveZ += fwdZ;
          }
          if (keysRef.current['s'] || keysRef.current['arrowdown']) {
            moveX -= fwdX;
            moveZ -= fwdZ;
          }
          if (keysRef.current['a'] || keysRef.current['arrowleft']) {
            moveX -= rightX;
            moveZ -= rightZ;
          }
          if (keysRef.current['d'] || keysRef.current['arrowright']) {
            moveX += rightX;
            moveZ += rightZ;
          }
        }
        const mLen = Math.hypot(moveX, moveZ);
        playerMovingRef.current = mLen > 0.01;
        if (playerMovingRef.current) {
          const speedMult = isCrouching
            ? SCOUT_CROUCH_MULT
            : keysRef.current['shift']
            ? SCOUT_SPRINT_MULT
            : 1;
          const speed = SCOUT_WALK_SPEED * speedMult;
          let nx = playerPosRef.current.x + (moveX / mLen) * speed * dt;
          let nz = playerPosRef.current.z + (moveZ / mLen) * speed * dt;
          nx = Math.max(hole.bounds.minX - 6, Math.min(hole.bounds.maxX + 6, nx));
          nz = Math.max(hole.bounds.minZ - 6, Math.min(hole.bounds.maxZ + 6, nz));

          // Block walking from dry ground directly into deep water
          if (
            sampleSurface(hole, nx, nz).surface === 'water' &&
            sampleSurface(hole, playerPosRef.current.x, playerPosRef.current.z).surface !== 'water'
          ) {
            if (sampleSurface(hole, nx, playerPosRef.current.z).surface !== 'water') {
              nz = playerPosRef.current.z;
            } else if (sampleSurface(hole, playerPosRef.current.x, nz).surface !== 'water') {
              nx = playerPosRef.current.x;
            } else {
              nx = playerPosRef.current.x;
              nz = playerPosRef.current.z;
            }
          }

          // Tree trunk collision pushout
          for (const tree of hole.trees) {
            const dx = nx - tree.x;
            const dz = nz - tree.z;
            const dist = Math.hypot(dx, dz);
            const minR = 0.5 * tree.scale + 0.35;
            if (dist < minR) {
              const rx = dist > 1e-4 ? dx / dist : 1;
              const rz = dist > 1e-4 ? dz / dist : 0;
              nx = tree.x + rx * minR;
              nz = tree.z + rz * minR;
            }
          }

          playerPosRef.current.x = nx;
          playerPosRef.current.z = nz;
          bobPhase += dt * (isCrouching ? 5.5 : keysRef.current['shift'] ? 12.5 : 8.5);
          broadcastNow(false);
        }

        // Jump physics on foot
        if (playerJumpOffsetRef.current > 0 || playerVelYRef.current > 0) {
          playerVelYRef.current -= SCOUT_GRAVITY * dt;
          playerJumpOffsetRef.current += playerVelYRef.current * dt;
          if (playerJumpOffsetRef.current <= 0) {
            playerJumpOffsetRef.current = 0;
            playerVelYRef.current = 0;
          }
        }
        const groundY = getTerrainHeight(hole, playerPosRef.current.x, playerPosRef.current.z);
        playerPosRef.current.y = groundY;
        const camY = groundY + eyeHeightRef.current + playerJumpOffsetRef.current;
        camera.position.set(playerPosRef.current.x, camY, playerPosRef.current.z);
        camera.lookAt(
          playerPosRef.current.x + Math.sin(yawRef.current) * 14,
          camY + Math.sin(pitchRef.current) * 14,
          playerPosRef.current.z + Math.cos(yawRef.current) * 14
        );
      }

      // Dynamic sun shadow frustum follows player/cart when roaming or ball in flight
      const shadowFocusX = b.moving ? b.x : playerPosRef.current.x;
      const shadowFocusZ = b.moving ? b.z : playerPosRef.current.z;
      sun.target.position.set(shadowFocusX, 0, shadowFocusZ);
      sun.position.set(shadowFocusX + 56, 78, shadowFocusZ - 52);

      // Update particles
      for (let i = particlesRef.current.length - 1; i >= 0; i--) {
        const pt = particlesRef.current[i];
        pt.life += dt;
        if (pt.life >= pt.maxLife) {
          scene.remove(pt.mesh);
          const mat = pt.mesh.material;
          if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
          else mat.dispose();
          particlesRef.current.splice(i, 1);
          continue;
        }
        pt.vy -= 14 * dt;
        pt.mesh.position.x += pt.vx * dt;
        pt.mesh.position.y += pt.vy * dt;
        pt.mesh.position.z += pt.vz * dt;
        const m = pt.mesh.material as THREE.MeshBasicMaterial;
        m.transparent = true;
        m.opacity = 1 - pt.life / pt.maxLife;
      }

      // Update remote multiplayer players (3D animated golf rigs + live backswing meter)
      const remoteBallsForMap: { x: number; z: number; color: string }[] = [];
      remotesMap.forEach((r) => {
        const sameHole = r.holeIndex === holeIndexRef.current;
        r.ballMesh.visible = sameHole && !r.sunk;
        r.shadowMesh.visible = sameHole && !r.sunk;
        r.rig.root.visible = sameHole;
        if (!sameHole) {
          if (r.namePlateEl) r.namePlateEl.style.display = 'none';
          return;
        }
        const lerpK = 1 - Math.exp(-10 * dt);
        r.prevPx = r.px;
        r.prevPz = r.pz;
        r.bx += (r.targetBx - r.bx) * lerpK;
        r.by += (r.targetBy - r.by) * lerpK;
        r.bz += (r.targetBz - r.bz) * lerpK;
        r.px += (r.targetPx - r.px) * lerpK;
        r.pz += (r.targetPz - r.pz) * lerpK;
        r.speed = Math.hypot(r.px - r.prevPx, r.pz - r.prevPz) / Math.max(0.001, dt);

        // Smooth live backswing interpolation
        r.displayChargePct += (r.targetChargePct - r.displayChargePct) * (1 - Math.exp(-18 * dt));
        const swingAgeSec = (nowMs - r.localSwingAtMs) / 1000;
        if (swingAgeSec > 0.5 && r.targetChargePct < 0.02) {
          r.lastPeakCharge = 0;
        }

        r.ballMesh.position.set(r.bx, r.by + 0.12, r.bz);
        r.shadowMesh.position.set(r.bx, getTerrainHeight(hole, r.bx, r.bz) + 0.025, r.bz);
        if (!r.sunk) {
          remoteBallsForMap.push({ x: r.bx, z: r.bz, color: r.player.color });
        }

        const remoteCart = r.cartId ? cartsRef.current.find((c) => c.id === r.cartId) ?? null : null;
        const cartSeatWorldPos =
          remoteCart && r.cartSeat ? getCartSeatWorldPos(remoteCart, r.cartSeat) : null;

        updateRemoteGolferRig(r.rig, {
          px: r.px,
          pz: r.pz,
          groundY: getTerrainHeight(hole, r.px, r.pz),
          yaw: r.yaw,
          cameraPos: camera.position,
          clubId: r.clubId,
          chargePct: r.displayChargePct,
          swingAgeSec,
          swingPower: r.swingPower,
          lastPeakCharge: r.lastPeakCharge,
          isMoving: !remoteCart && r.speed > 0.6,
          crouching: r.crouching,
          inCart: Boolean(remoteCart && cartSeatWorldPos),
          cartSeatWorldPos,
          cartYaw: remoteCart?.yaw,
          nowSec,
        });

        if (r.namePlateEl) {
          const anchor = r.rig.root.position.clone().add(
            new THREE.Vector3(0, remoteCart ? 1.5 : r.crouching ? 1.4 : 1.98, 0)
          );
          const proj = anchor.project(camera);
          if (proj.z < 1 && proj.z > -1) {
            r.namePlateEl.style.display = 'flex';
            r.namePlateEl.style.left = `${(proj.x * 0.5 + 0.5) * container.clientWidth}px`;
            r.namePlateEl.style.top = `${(-proj.y * 0.5 + 0.5) * container.clientHeight}px`;
            if (r.namePlateClubEl) {
              r.namePlateClubEl.textContent = remoteCart ? 'CART' : GOLF_CLUBS[r.clubId].shortLabel;
            }
            if (r.namePlateBarWrapEl && r.namePlateBarFillEl && r.namePlateBarTextEl) {
              if (!remoteCart && r.displayChargePct > 0.02) {
                const pct = Math.min(100, Math.round(r.displayChargePct * 100));
                r.namePlateBarWrapEl.classList.remove('hidden');
                r.namePlateBarWrapEl.classList.add('flex');
                r.namePlateBarFillEl.style.width = `${pct}%`;
                r.namePlateBarFillEl.style.backgroundColor =
                  r.displayChargePct < 0.45
                    ? '#4ade80'
                    : r.displayChargePct < 0.78
                    ? '#facc15'
                    : '#ef4444';
                r.namePlateBarTextEl.textContent = `${pct}%`;
              } else {
                r.namePlateBarWrapEl.classList.add('hidden');
                r.namePlateBarWrapEl.classList.remove('flex');
              }
            }
          } else {
            r.namePlateEl.style.display = 'none';
          }
        }
      });

      renderer.render(scene, camera);

      // Draw 1st-person hands/club OR 1st-person golf cart steering wheel overlay
      const hc = handsCanvasRef.current;
      if (hc) {
        if (hc.width !== container.clientWidth || hc.height !== container.clientHeight) {
          hc.width = container.clientWidth;
          hc.height = container.clientHeight;
        }
        const hctx = hc.getContext('2d');
        if (hctx) {
          hctx.clearRect(0, 0, hc.width, hc.height);
          if (!matchDoneRef.current) {
            if (!activeCart && !b.sunk) {
              drawFirstPersonGolfHands(hctx, hc.width, hc.height, {
                avatar: localPlayer.avatar,
                clubId: clubIdRef.current,
                chargePct: chargingRef.current ? chargePowerRef.current : 0,
                swingAgeSec: (nowMs - swingAtRef.current) / 1000,
                isMoving: playerMovingRef.current,
                bobPhase,
                nowSec,
                crouching: isCrouching,
                inRange: inReach,
              });
            }
          }
        }
      }

      // Update minimap (~15 fps)
      if (minimapCanvasRef.current && nowMs - lastMinimapDrawRef.current > 65) {
        lastMinimapDrawRef.current = nowMs;
        drawMinimap(
          minimapCanvasRef.current,
          hole,
          b,
          inReach ? yawRef.current : aimYawRef.current,
          previewLanding,
          {
            x: playerPosRef.current.x,
            z: playerPosRef.current.z,
            yaw: yawRef.current,
            inCart: Boolean(activeCart),
          },
          cartsRef.current,
          remoteBallsForMap
        );
      }

      // Push React HUD at ~15 fps
      if (nowMs - lastHudPush > 66) {
        lastHudPush = nowMs;
        const distYards = Math.round(Math.hypot(hole.cup.x - b.x, hole.cup.z - b.z) * YARDS_PER_UNIT);
        const lie = sampleSurface(hole, b.x, b.z).surface;
        const distFromBallYards = Math.round(distToBall * YARDS_PER_UNIT);
        const underfootSurface = sampleSurface(hole, playerPosRef.current.x, playerPosRef.current.z).surface;
        const countdown =
          postSinkDeadlineRef.current != null
            ? Math.max(0, Math.ceil((postSinkDeadlineRef.current - nowMs) / 1000))
            : null;
        if (bannerTimerRef.current > 0 && nowMs > bannerTimerRef.current) {
          bannerTextRef.current = '';
          bannerTimerRef.current = 0;
        }
        setHud({
          strokes: b.strokes,
          totalStrokes: totalStrokesRef.current,
          distYards,
          lie,
          chargePct: chargingRef.current ? chargePowerRef.current : 0,
          previewPowerPct: idlePreviewPower,
          predictedCarryYards: predictedCarry,
          predictedTotalYards: predictedTotal,
          landingSurface: predictedLandingSurface,
          inReach,
          crouching: isCrouching,
          inCart: Boolean(activeCart),
          cartSeat: activeCart ? localCartSeatRef.current : null,
          cartMph: activeCart ? Math.round(Math.abs(activeCart.speed) * CART_MPH_FACTOR) : 0,
          cartCam: cartCamModeRef.current,
          cartDrifting: Boolean(activeCart && cartDriftingHudRef.current),
          cartDriftTier: activeCart ? driftTierHudRef.current : 0,
          cartBoostActive: Boolean(activeCart && cartBoostHudRef.current),
          nearCartSeat: nearCartSeatRef.current,
          distFromBallYards,
          underfootSurface,
          sunk: b.sunk,
          postSinkCountdown: countdown,
          bannerText: bannerTextRef.current,
          bannerColor: bannerColorRef.current,
        });
      }
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(mountBlurRaf);
      cancelAnimationFrame(rafId);
      if (intermissionTimerRef.current !== null) {
        window.clearTimeout(intermissionTimerRef.current);
        intermissionTimerRef.current = null;
      }
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('mousemove', onMouseMove);
      renderer.domElement.removeEventListener('mousedown', onMouseDown);
      renderer.domElement.removeEventListener('wheel', onWheel);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      try {
        document.exitPointerLock?.();
      } catch {
        /* ignore */
      }
      remotesMap.forEach((r) => {
        r.namePlateEl?.remove();
        disposeRemoteGolferRig(r.rig);
      });
      remotesMap.clear();
      cartVisualsMap.forEach((v) => {
        disposeGolfCartVisual(v);
      });
      cartVisualsMap.clear();
      if (localCartAvatarRigRef.current) {
        disposeRemoteGolferRig(localCartAvatarRigRef.current);
        localCartAvatarRigRef.current = null;
      }
      particleGeo.dispose();
      particleGeoRef.current = null;
      Object.values(sharedTex).forEach((t) => t.dispose());
      disposeObject3D(scene);
      renderer.dispose();
      renderer.domElement.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currentHole = holes[holeIndex] ?? holes[0];
  const windDeg = (Math.atan2(currentHole.wind.x, currentHole.wind.z) * 180) / Math.PI;
  const lieInfo = surfaceLabel(hud.lie);
  const standings = useMemo(() => {
    return players
      .map((p) => {
        const rows = playerScores[p.userId] ?? Array(totalHoles).fill(null);
        const total = rows.reduce<number>((sum, s) => sum + (s ?? 0), 0);
        const hios = rows.filter((s) => s === 1).length;
        return { player: p, rows, total, hios };
      })
      .sort((a, b) => a.total - b.total || b.hios - a.hios);
  }, [players, playerScores, totalHoles]);

  return (
    <div className="fixed inset-0 z-50 bg-sky-900 overflow-hidden select-none">
      {/* 3D WebGL Canvas */}
      <div ref={containerRef} className="absolute inset-0" />

      {/* Remote nameplates layer */}
      <div ref={namePlatesLayerRef} className="fixed inset-0 pointer-events-none z-10" />

      {/* 3D-projected floating landing badge */}
      <div
        ref={landingLabelRef}
        className="fixed hidden pointer-events-none z-20 -translate-x-1/2 -translate-y-full items-center px-2 py-0.5 rounded-md bg-slate-950/80 border border-white/20 font-mono text-[10px] font-bold whitespace-nowrap shadow-lg"
      />

      {/* 1st-Person Hands + Active Golf Club Canvas */}
      <canvas
        ref={handsCanvasRef}
        className="fixed inset-0 pointer-events-none z-20"
      />

      {/* Top-Left Hole Info, Lie, Distance & Wind */}
      <div
        data-golf-ui="true"
        className="fixed top-4 left-4 z-30 hud-glass-strong rounded-xl border border-white/15 px-4 py-3 text-white shadow-xl min-w-[240px]"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="font-pixel text-[11px] text-emerald-300 tracking-wide">
            HOLE {currentHole.id} / {totalHoles}
          </div>
          <span className="font-pixel text-[9px] px-1.5 py-0.5 rounded bg-sky-500/25 border border-sky-400/40 text-sky-200">
            PAR {currentHole.par} · {currentHole.yards} YD
          </span>
        </div>
        <div className="text-sm font-bold text-white mt-1 leading-tight">
          {currentHole.name}
        </div>
        <div className="mt-2.5 flex items-center gap-3 text-xs">
          <div>
            <div className="text-[9px] font-pixel text-slate-400">TO PIN</div>
            <div className="font-mono text-base font-black text-amber-300">
              {hud.distYards} <span className="text-[10px] font-normal">YD</span>
            </div>
          </div>
          <div className="h-7 w-px bg-white/15" />
          <div>
            <div className="text-[9px] font-pixel text-slate-400">LIE</div>
            <div className="font-pixel text-[11px] mt-0.5" style={{ color: lieInfo.color }}>
              {lieInfo.text}
            </div>
          </div>
          <div className="h-7 w-px bg-white/15" />
          <div className="flex items-center gap-1.5">
            <span
              className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-white/10 border border-white/15 text-sky-200 text-xs font-bold"
              style={{ transform: `rotate(${Math.round(windDeg)}deg)` }}
              title="Wind direction"
            >
              ↑
            </span>
            <div>
              <div className="text-[9px] font-pixel text-slate-400">WIND</div>
              <div className="font-mono text-xs font-bold text-sky-200">
                {currentHole.wind.mph} mph{' '}
                <span className="text-[9px] text-sky-300/80">
                  {(() => {
                    const aimX = Math.sin(aimYawRef.current);
                    const aimZ = Math.cos(aimYawRef.current);
                    const wLen = Math.hypot(currentHole.wind.x, currentHole.wind.z) || 1;
                    const dot = (currentHole.wind.x * aimX + currentHole.wind.z * aimZ) / wLen;
                    if (dot > 0.45) return 'TAIL';
                    if (dot < -0.45) return 'HEAD';
                    return 'CROSS';
                  })()}
                </span>
              </div>
            </div>
          </div>
        </div>
        <div className="mt-2 pt-2 border-t border-white/10 flex items-center justify-between gap-2 text-[10px] font-mono text-slate-300">
          <span>
            STROKE <strong className="text-white">{hud.strokes + (hud.sunk ? 0 : 1)}</strong> · TOT{' '}
            <strong className="text-amber-200">{hud.totalStrokes + hud.strokes}</strong>
          </span>
          <div className="flex items-center gap-1">
            {hud.crouching && (
              <span className="font-pixel text-[8px] px-1.5 py-0.5 rounded bg-amber-500/25 border border-amber-400/40 text-amber-200">
                CROUCH
              </span>
            )}
            {hud.inCart && (
              <span className="font-pixel text-[8px] px-1.5 py-0.5 rounded bg-emerald-500/25 border border-emerald-400/40 text-emerald-200">
                {hud.cartSeat === 'driver' ? `${hud.cartMph} MPH` : 'SHOTGUN'}
              </span>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                warpToBall();
              }}
              className="font-pixel text-[9px] px-1.5 py-0.5 rounded bg-sky-500/25 hover:bg-sky-500/40 text-sky-200 border border-sky-400/35 cursor-pointer transition"
            >
              TO BALL (R)
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.currentTarget.blur();
                toggleCameraMode();
              }}
              className="font-pixel text-[9px] px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-slate-200 cursor-pointer"
            >
              {hud.inCart ? (hud.cartCam === 'first' ? '1P CART' : '3P CART') : cameraMode === 'stance' ? 'STANCE' : 'FOLLOW'}
            </button>
          </div>
        </div>
      </div>

      {/* Top-Right Compact Overhead Minimap & Actions */}
      <div data-golf-ui="true" className="fixed top-4 right-4 z-30 flex flex-col items-end gap-2">
        <div className="hud-glass-strong rounded-xl border border-white/15 p-1.5 shadow-xl">
          <canvas
            ref={minimapCanvasRef}
            width={156}
            height={156}
            className="rounded-lg block border border-white/10"
          />
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              setScorecardOpen((v) => !v);
            }}
            className="hud-glass rounded-lg px-2.5 py-1.5 text-[10px] font-pixel text-slate-100 border border-white/15 hover:bg-white/15 cursor-pointer"
          >
            SCORES
          </button>
          <button
            type="button"
            onClick={onExit}
            className="rounded-lg px-2.5 py-1.5 text-[10px] font-pixel bg-rose-500/80 hover:bg-rose-400 text-white border border-rose-300/40 cursor-pointer"
          >
            EXIT
          </button>
        </div>
      </div>

      {/* Center Shot Feedback Toast */}
      {hud.bannerText && (
        <div className="fixed top-24 left-1/2 -translate-x-1/2 z-30 pointer-events-none">
          <div
            className="hud-glass-strong rounded-xl border border-white/20 px-5 py-2 font-pixel text-sm font-black shadow-2xl"
            style={{ color: hud.bannerColor }}
          >
            {hud.bannerText}
          </div>
        </div>
      )}

      {/* Subtle click-to-aim hint when not pointer-locked */}
      {!pointerLocked && !hud.sunk && !matchDone && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-20 pointer-events-none">
          <div className="hud-glass rounded-lg border border-white/15 px-3 py-1 text-[10px] font-mono text-slate-200">
            Drag RMB or click to look · Hold LMB / Enter to swing · [ / ] Fine Aim
          </div>
        </div>
      )}

      {/* Compact distance badge when roaming far from your ball */}
      {!hud.inReach && !hud.sunk && !matchDone && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-20 pointer-events-none">
          <div className="hud-glass rounded-lg border border-sky-400/35 px-3 py-1 text-[10px] font-mono text-sky-200">
            {hud.distFromBallYards} yd from ball · {surfaceLabel(hud.underfootSurface).text}
            {!hud.inCart ? ' · H Call Cart · R To Ball' : ' · G Exit'}
          </div>
        </div>
      )}

      {/* Post-sink wait timer for non-hosts */}
      {hud.postSinkCountdown !== null && !intermission && !matchDone && (
        <div className="fixed top-36 left-1/2 -translate-x-1/2 z-30 pointer-events-none hud-glass rounded-lg px-3.5 py-1.5 text-xs font-pixel text-amber-200 border border-amber-400/40">
          WAITING FOR PLAYERS… {hud.postSinkCountdown}S
        </div>
      )}

      {/* Bottom-Left 7-Club Selector Rack */}
      <div
        data-golf-ui="true"
        className="fixed bottom-4 left-4 z-30 hud-glass-strong rounded-xl border border-white/15 p-2 shadow-xl"
      >
        <div className="text-[9px] font-pixel text-slate-400 px-1 mb-1.5 flex items-center justify-between gap-4">
          <span>GOLF BAG (1–7 / WHEEL)</span>
          <span className="text-emerald-300">{GOLF_CLUBS[clubId].name}</span>
        </div>
        <div className="flex items-center gap-1">
          {GOLF_CLUB_ORDER.map((id) => {
            const c = GOLF_CLUBS[id];
            const active = id === clubId;
            const rec = id === recommendedClub;
            return (
              <button
                key={id}
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  selectClub(id);
                }}
                className={`relative rounded-lg px-2.5 py-1.5 border text-center cursor-pointer transition min-w-[44px] ${
                  active
                    ? 'bg-emerald-400 text-emerald-950 border-emerald-200 font-bold shadow-md'
                    : 'bg-white/[0.06] hover:bg-white/[0.14] text-slate-100 border-white/10'
                }`}
              >
                {rec && !active && (
                  <span
                    className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-amber-300"
                    title="Recommended club"
                  />
                )}
                <div className="font-pixel text-[10px] leading-none">{c.shortLabel}</div>
                <div className={`font-mono text-[9px] mt-0.5 leading-none ${active ? 'text-emerald-900' : 'text-slate-400'}`}>
                  {c.maxYards}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Bottom-Center Context Pill + Swing Power / Cart HUD (unified stack prevents overlap) */}
      <div
        data-golf-ui="true"
        className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-2 pointer-events-none"
      >
        {!hud.sunk && !matchDone && (
          hud.inCart ? (
            <div className="hud-glass rounded-lg border border-emerald-400/40 px-3 py-1 font-pixel text-[10px] text-emerald-200 whitespace-nowrap">
              {hud.cartSeat === 'driver'
                ? 'WASD Drive · Shift Turbo · Space Drift · F Horn · G Exit · V Cam'
                : 'SHOTGUN · G Exit · V Cam'}
            </div>
          ) : hud.nearCartSeat ? (
            <div className="hud-glass rounded-lg border border-emerald-400/45 px-3 py-1 font-pixel text-[10px] text-emerald-300 whitespace-nowrap">
              {hud.nearCartSeat === 'driver' ? 'PRESS G TO DRIVE CART' : 'PRESS G TO RIDE SHOTGUN'}
            </div>
          ) : hud.inReach ? (
            <div className="hud-glass rounded-lg border border-amber-400/45 px-3 py-1 font-pixel text-[10px] text-amber-200 whitespace-nowrap">
              {hud.chargePct > 0
                ? 'RELEASE TO SWING · RMB CANCEL'
                : 'READY · HOLD LMB OR ENTER TO SWING'}
            </div>
          ) : null
        )}

        {hud.inCart ? (
          <div className="hud-glass-strong rounded-xl border border-emerald-400/35 px-4 py-2.5 min-w-[290px] shadow-xl">
            <div className="flex items-center justify-between gap-4 text-[10px] font-pixel">
              <div className="flex items-center gap-1.5">
                <span className="text-emerald-300">
                  {hud.cartSeat === 'driver' ? 'GO-KART' : 'SHOTGUN SEAT'}
                </span>
                {hud.cartBoostActive && (
                  <span className="rounded px-1.5 py-0.5 text-[8px] bg-amber-400/25 border border-amber-300/60 text-amber-200">
                    TURBO!
                  </span>
                )}
                {hud.cartDrifting && (
                  <span
                    className={`rounded px-1.5 py-0.5 text-[8px] border ${
                      hud.cartDriftTier === 2
                        ? 'bg-amber-400/25 border-amber-300 text-amber-200'
                        : hud.cartDriftTier === 1
                        ? 'bg-sky-400/25 border-sky-300 text-sky-200'
                        : 'bg-slate-400/20 border-slate-300/50 text-slate-200'
                    }`}
                  >
                    {hud.cartDriftTier === 2 ? 'SUPER DRIFT' : hud.cartDriftTier === 1 ? 'DRIFT T1' : 'DRIFT'}
                  </span>
                )}
              </div>
              <span className="font-mono text-sm font-black text-white">
                {hud.cartMph} <span className="text-[10px] text-slate-400">MPH</span>
              </span>
            </div>
            <div className="mt-1.5 h-2 rounded-md bg-slate-950/80 border border-white/15 overflow-hidden">
              <div
                className={`h-full transition-[width] duration-75 ${
                  hud.cartBoostActive
                    ? 'bg-amber-300'
                    : hud.cartDriftTier === 2
                    ? 'bg-amber-400'
                    : hud.cartDriftTier === 1
                    ? 'bg-sky-400'
                    : 'bg-emerald-400'
                }`}
                style={{ width: `${Math.min(100, Math.round((hud.cartMph / 32) * 100))}%` }}
              />
            </div>
            <div className="mt-1.5 text-center text-[9px] font-mono text-slate-300">
              Mouse: Look · Space+A/D: Drift · V: {hud.cartCam === 'third' ? '1P' : '3P'} Cam · F: Horn · H: Spawn Kart · G: Exit
            </div>
          </div>
        ) : (
          <div className="hud-glass-strong rounded-xl border border-white/15 px-4 py-2.5 min-w-[290px] shadow-xl">
            <div className="flex items-center justify-between gap-2 text-[10px] font-pixel mb-1.5">
              <span className="text-slate-300">
                {hud.chargePct > 0
                  ? hud.chargePct > 0.95
                    ? `OVERPOWER ${Math.round(hud.chargePct * 100)}%`
                    : `POWER ${Math.round(hud.chargePct * 100)}%`
                  : `SWING POWER · ${Math.round(hud.previewPowerPct * 100)}%`}
              </span>
              {hud.inReach ? (
                <div className="flex items-center gap-1.5">
                  <span className="text-amber-300 font-mono">
                    {hud.predictedCarryYards}c · {hud.predictedTotalYards}t yd
                  </span>
                  <span
                    className="rounded px-1 py-0.5 text-[8px] font-bold border border-white/15 bg-black/40"
                    style={{ color: surfaceLabel(hud.landingSurface).color }}
                  >
                    {surfaceLabel(hud.landingSurface).text}
                  </span>
                </div>
              ) : (
                <span className="text-amber-300 font-mono">{hud.distFromBallYards} yd away</span>
              )}
            </div>
            <div className="relative h-3 rounded-md bg-slate-950/80 border border-white/15 overflow-hidden">
              {/* Teedle-style 95-100% Red Overpower Scatter Zone */}
              <div className="absolute right-0 top-0 bottom-0 w-[5%] bg-red-500/35 border-l border-red-400/60" />
              {/* Idle preview ghost fill matching the 3D arc power 1:1 */}
              {hud.inReach && hud.chargePct <= 0 && (
                <div
                  className="absolute left-0 top-0 bottom-0 bg-white/15 transition-[width] duration-100"
                  style={{ width: `${Math.round(hud.previewPowerPct * 100)}%` }}
                />
              )}
              <div
                className="relative h-full transition-[width] duration-75"
                style={{
                  width: `${Math.round((hud.chargePct > 0 ? hud.chargePct : 0) * 100)}%`,
                  backgroundColor:
                    hud.chargePct > 0.95
                      ? '#ef4444'
                      : hud.chargePct < 0.45
                      ? '#4ade80'
                      : hud.chargePct < 0.8
                      ? '#facc15'
                      : '#fb923c',
                }}
              />
              {hud.inReach && (
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_6px_#38bdf8]"
                  style={{
                    left: `${Math.round(hud.previewPowerPct * 100)}%`,
                  }}
                  title="Previewed arc power"
                />
              )}
            </div>
            {hud.inReach && (
              <div className="mt-1 text-center text-[9px] font-mono text-slate-400">
                [ / ] Fine Aim · Hold LMB Swing · Stay &le;95% for pure accuracy
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom-Right Controls Legend */}
      <div className="fixed bottom-4 right-4 z-30 pointer-events-none hidden xl:grid 2xl:flex grid-cols-2 items-center gap-x-2.5 gap-y-0.5 hud-glass rounded-xl px-3 py-2 text-[10px] font-mono text-slate-200 border border-white/15 whitespace-nowrap">
        <span>RMB/Mouse Aim</span>
        <span className="hidden 2xl:inline text-slate-500">·</span>
        <span>WASD Move</span>
        <span className="hidden 2xl:inline text-slate-500">·</span>
        <span>Hold LMB/Enter Swing</span>
        <span className="hidden 2xl:inline text-slate-500">·</span>
        <span>G Cart</span>
        <span className="hidden 2xl:inline text-slate-500">·</span>
        <span>R Ball</span>
        <span className="hidden 2xl:inline text-slate-500">·</span>
        <span>1–7 Club</span>
        <span className="hidden 2xl:inline text-slate-500">·</span>
        <span>V Cam</span>
      </div>

      {/* Hole Complete Intermission */}
      {intermission && !matchDone && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/55 backdrop-blur-sm">
          <div className="hud-glass-strong rounded-xl border border-emerald-400/40 px-8 py-6 text-center shadow-2xl min-w-[300px]">
            <div className="font-pixel text-xs text-slate-300">
              HOLE {intermission.holeNum} COMPLETE · {intermission.holeName}
            </div>
            <div
              className="font-pixel text-2xl mt-2 font-black"
              style={{ color: scoreLabel(intermission.myStrokes, intermission.par).color }}
            >
              {scoreLabel(intermission.myStrokes, intermission.par).text}
            </div>
            <div className="text-xs text-slate-300 mt-1">
              {intermission.myStrokes} stroke{intermission.myStrokes === 1 ? '' : 's'} (Par {intermission.par})
            </div>
            <div className="text-[11px] text-emerald-300 mt-4 font-pixel">
              NEXT HOLE STARTING…
            </div>
          </div>
        </div>
      )}

      {/* Scorecard Overlay */}
      {scorecardOpen && !matchDone && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/65 backdrop-blur-sm pointer-events-none p-4">
          <div className="hud-glass-strong rounded-xl border border-white/20 p-5 shadow-2xl max-w-full overflow-x-auto">
            <h3 className="font-pixel text-xs text-emerald-300 mb-3">
              SCORECARD · SUNNY LINKS CHAMPIONSHIP ({totalHoles} HOLES · PAR {parTotal})
            </h3>
            <table className="text-xs border-collapse">
              <thead>
                <tr className="border-b border-white/15 text-slate-300 font-pixel text-[10px]">
                  <th className="py-1.5 pr-4 text-left">PLAYER</th>
                  {holes.map((h) => (
                    <th key={h.id} className="py-1.5 px-2 text-center">
                      {h.id}
                      <div className="text-[8px] text-slate-400">P{h.par}</div>
                    </th>
                  ))}
                  <th className="py-1.5 pl-4 text-right">TOT</th>
                </tr>
              </thead>
              <tbody>
                {standings.map((st) => (
                  <tr key={st.player.userId} className="border-b border-white/5 last:border-b-0">
                    <td className="py-1.5 pr-4 font-semibold text-white whitespace-nowrap flex items-center gap-1.5">
                      <span
                        className="w-2.5 h-2.5 rounded-full inline-block"
                        style={{ backgroundColor: st.player.color }}
                      />
                      <span>{st.player.displayName}</span>
                    </td>
                    {holes.map((h, i) => (
                      <td key={h.id} className="py-1.5 px-2 text-center font-mono text-slate-200">
                        {st.rows[i] ?? (i === holeIndex && st.player.userId === localPlayer.userId ? `${hud.strokes}*` : '—')}
                      </td>
                    ))}
                    <td className="py-1.5 pl-4 text-right font-mono font-bold text-amber-300">
                      {st.total}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Final Standings Screen */}
      {matchDone && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4">
          <div className="hud-glass-strong rounded-xl border border-amber-400/40 p-6 w-full max-w-md shadow-2xl text-center space-y-4">
            <div className="text-4xl">🏆</div>
            <div>
              <h2 className="font-pixel text-xl text-amber-300 tracking-wider">
                FINAL STANDINGS
              </h2>
              <p className="text-xs text-slate-300 mt-1">
                Sunny Links Championship · {totalHoles} Holes (Par {parTotal})
              </p>
            </div>
            <div className="space-y-2 text-left">
              {standings.map((st, idx) => {
                const delta = st.total - parTotal;
                return (
                  <div
                    key={st.player.userId}
                    className={`rounded-lg px-3.5 py-2.5 border flex items-center justify-between ${
                      idx === 0
                        ? 'bg-amber-500/15 border-amber-400/50'
                        : 'bg-white/[0.05] border-white/10'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-pixel text-xs w-6">
                        {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`}
                      </span>
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: st.player.color }}
                      />
                      <span className="text-xs font-bold text-white truncate">
                        {st.player.displayName}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 font-mono text-xs shrink-0">
                      {st.hios > 0 && <span className="text-amber-200">🎯{st.hios}</span>}
                      <span className="font-bold text-white">{st.total}</span>
                      <span
                        className={
                          delta < 0
                            ? 'text-emerald-300'
                            : delta === 0
                            ? 'text-sky-300'
                            : 'text-rose-300'
                        }
                      >
                        ({delta === 0 ? 'E' : delta > 0 ? `+${delta}` : delta})
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
            {scoreSaved && (
              <div className="text-[11px] font-pixel text-emerald-300">
                ✓ SAVED TO LEADERBOARD
              </div>
            )}
            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={onPlayAgain}
                className="flex-1 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-emerald-950 font-pixel text-xs font-bold py-2.5 cursor-pointer transition"
              >
                PLAY AGAIN
              </button>
              <button
                type="button"
                onClick={onExit}
                className="flex-1 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-slate-100 font-pixel text-xs py-2.5 cursor-pointer transition"
              >
                RETURN TO OFFICE
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
