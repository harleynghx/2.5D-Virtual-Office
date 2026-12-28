import React, { useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { soundEngine } from '../audio/soundEngine';
import { getAvatarSpriteSet } from '../engine/avatarSprites';
import { drawFirstPersonGolfHands } from '../engine/golf1pHands';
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

const ADDRESS_CAM_DIST = 2.05;
const PUTT_CAM_DIST = 1.72;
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
  targetPx: number;
  targetPz: number;
  yaw: number;
  strokes: number;
  sunk: boolean;
  totalStrokes: number;
  lastSeenAt: number;
  ballMesh: THREE.Mesh;
  shadowMesh: THREE.Mesh;
  avatarSprite: THREE.Sprite;
  avatarMat: THREE.SpriteMaterial;
  avatarTextures: Record<string, THREE.CanvasTexture>;
  namePlateEl: HTMLDivElement | null;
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
  walkerPos?: { x: number; z: number; yaw: number } | null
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

  // Ball marker
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(tx(ball.x), tz(ball.z), 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Live golfer chevron when walking around inspecting the course
  if (walkerPos) {
    const wx = tx(walkerPos.x);
    const wz = tz(walkerPos.z);
    const ang = Math.atan2(Math.sin(walkerPos.yaw), Math.cos(walkerPos.yaw));
    ctx.save();
    ctx.translate(wx, wz);
    ctx.rotate(-ang + Math.PI);
    ctx.fillStyle = '#38bdf8';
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
    predictedCarryYards: 215,
    scoutMode: false,
    crouching: false,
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
  const eyeHeightRef = useRef(ADDRESS_EYE_HEIGHT);
  const crouchToggleRef = useRef(false);
  const stancePosRef = useRef({ x: holes[0].tee.x, y: ADDRESS_EYE_HEIGHT, z: holes[0].tee.z + ADDRESS_CAM_DIST });
  const walkTransitionRef = useRef<{
    active: boolean;
    fromX: number;
    fromY: number;
    fromZ: number;
    toX: number;
    toY: number;
    toZ: number;
    startMs: number;
    durationMs: number;
  }>({ active: false, fromX: 0, fromY: 1.5, fromZ: 0, toX: 0, toY: 1.5, toZ: 0, startMs: 0, durationMs: 650 });
  const scoutModeRef = useRef(false);
  const scoutPosRef = useRef({ x: holes[0].tee.x, y: 0, z: holes[0].tee.z + 3 });
  const scoutVelYRef = useRef(0);
  const scoutJumpOffsetRef = useRef(0);
  const scoutMovingRef = useRef(false);
  const chargingRef = useRef(false);
  const chargeStartMsRef = useRef(0);
  const chargePowerRef = useRef(0);
  const swingAtRef = useRef(0);
  const keysRef = useRef<Record<string, boolean>>({});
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
  const remotesRef = useRef<Map<string, RemotePlayerState>>(new Map());
  const sceneRef = useRef<THREE.Scene | null>(null);
  const courseGroupRef = useRef<THREE.Group | null>(null);
  const particlesRef = useRef<ParticleBurst[]>([]);
  const holeRebuildFnRef = useRef<((idx: number) => void) | null>(null);
  const lastMinimapDrawRef = useRef(0);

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
  };

  const cycleClub = (dir: -1 | 1) => {
    const idx = GOLF_CLUB_ORDER.indexOf(clubIdRef.current);
    const nextIdx = (idx + dir + GOLF_CLUB_ORDER.length) % GOLF_CLUB_ORDER.length;
    selectClub(GOLF_CLUB_ORDER[nextIdx]);
  };

  const toggleCameraMode = () => {
    const next = cameraModeRef.current === 'stance' ? 'follow' : 'stance';
    cameraModeRef.current = next;
    setCameraMode(next);
    showBanner(next === 'stance' ? 'STANCE CAMERA' : 'FOLLOW CAMERA', '#7dd3fc', 1600);
  };

  const computeAddressStance = (b: GolfBallSimState, hole: GolfHoleDef, yaw: number, useClub: GolfClubId) => {
    const dist = useClub === 'putter' ? PUTT_CAM_DIST : ADDRESS_CAM_DIST;
    const eyeH = useClub === 'putter' ? PUTT_EYE_HEIGHT : ADDRESS_EYE_HEIGHT;
    const gx = b.x - Math.sin(yaw) * dist;
    const gz = b.z - Math.cos(yaw) * dist;
    const gy = getTerrainHeight(hole, gx, gz) + eyeH;
    return { x: gx, y: gy, z: gz };
  };

  const autoPickClubAndAlign = (b: GolfBallSimState, hole: GolfHoleDef, isNewHole: boolean) => {
    const distYards = Math.round(Math.hypot(hole.cup.x - b.x, hole.cup.z - b.z) * YARDS_PER_UNIT);
    const surf = sampleSurface(hole, b.x, b.z).surface;
    const rec = recommendClub(distYards, surf, isNewHole || surf === 'tee');
    clubIdRef.current = rec;
    setClubId(rec);
    setRecommendedClub(rec);
    const targetYaw = isNewHole
      ? hole.initialYaw
      : Math.atan2(hole.cup.x - b.x, hole.cup.z - b.z);
    yawRef.current = targetYaw;
    aimYawRef.current = targetYaw;
    pitchRef.current = rec === 'putter' ? -0.22 : -0.09;
    return { rec, targetYaw };
  };

  const enterInspectMode = () => {
    if (ballRef.current.moving || ballRef.current.sunk || matchDoneRef.current) return;
    if (scoutModeRef.current) return;
    chargingRef.current = false;
    chargePowerRef.current = 0;
    aimYawRef.current = yawRef.current;
    walkTransitionRef.current.active = false;
    scoutModeRef.current = true;
    scoutPosRef.current = {
      x: stancePosRef.current.x,
      y: getTerrainHeight(holes[holeIndexRef.current], stancePosRef.current.x, stancePosRef.current.z),
      z: stancePosRef.current.z,
    };
    scoutVelYRef.current = 0;
    scoutJumpOffsetRef.current = 0;
    showBanner('INSPECT MODE · WASD WALK · C CROUCH · F BACK', '#7dd3fc', 2000);
  };

  const returnToAddressMode = () => {
    if (!scoutModeRef.current) return;
    const hole = holes[holeIndexRef.current];
    const b = ballRef.current;
    const nextStance = computeAddressStance(b, hole, aimYawRef.current, clubIdRef.current);
    const curGround = getTerrainHeight(hole, scoutPosRef.current.x, scoutPosRef.current.z);
    walkTransitionRef.current = {
      active: true,
      fromX: scoutPosRef.current.x,
      fromY: curGround + eyeHeightRef.current + scoutJumpOffsetRef.current,
      fromZ: scoutPosRef.current.z,
      toX: nextStance.x,
      toY: nextStance.y,
      toZ: nextStance.z,
      startMs: performance.now(),
      durationMs: 420,
    };
    stancePosRef.current = nextStance;
    yawRef.current = aimYawRef.current;
    scoutModeRef.current = false;
    scoutVelYRef.current = 0;
    scoutJumpOffsetRef.current = 0;
    scoutMovingRef.current = false;
    broadcastNow(true);
  };

  const toggleInspectMode = () => {
    if (scoutModeRef.current) returnToAddressMode();
    else enterInspectMode();
  };

  const broadcastNow = (force = false) => {
    if (isSolo) return;
    const now = performance.now();
    if (!force && now - lastBroadcastMsRef.current < 80) return;
    lastBroadcastMsRef.current = now;
    const b = ballRef.current;
    const px = scoutModeRef.current ? scoutPosRef.current.x : stancePosRef.current.x;
    const pz = scoutModeRef.current ? scoutPosRef.current.z : stancePosRef.current.z;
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
      yaw: scoutModeRef.current ? aimYawRef.current : yawRef.current,
      clubId: clubIdRef.current,
      strokes: b.strokes,
      sunk: b.sunk,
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
    holeIndexRef.current = nextIdx;
    setHoleIndex(nextIdx);
    const hole = holes[nextIdx];
    const initBall = createInitialBallState(hole);
    ballRef.current = initBall;
    const { rec, targetYaw } = autoPickClubAndAlign(initBall, hole, true);
    stancePosRef.current = computeAddressStance(initBall, hole, targetYaw, rec);
    walkTransitionRef.current.active = false;
    scoutModeRef.current = false;
    scoutVelYRef.current = 0;
    scoutJumpOffsetRef.current = 0;
    scoutMovingRef.current = false;
    crouchToggleRef.current = false;
    tracerPointsRef.current = [];
    holeRebuildFnRef.current?.(nextIdx);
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
      window.setTimeout(() => {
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
      if (sceneRef.current) {
        sceneRef.current.remove(r.ballMesh, r.shadowMesh, r.avatarSprite);
      }
      disposeObject3D(r.ballMesh);
      disposeObject3D(r.shadowMesh);
      r.avatarMat.dispose();
      Object.values(r.avatarTextures).forEach((t) => t.dispose());
      r.namePlateEl?.remove();
      remotesRef.current.delete(userId);
    },
  }));

  // Main Three.js setup & game loop
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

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

    // Initial stance setup for Hole 1
    const firstHole = holes[0];
    const { rec: firstClub, targetYaw: firstYaw } = autoPickClubAndAlign(ballRef.current, firstHole, true);
    stancePosRef.current = computeAddressStance(ballRef.current, firstHole, firstYaw, firstClub);

    // Local golf ball + contact shadow disc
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

    // 3D Ballistic Aim Arc + Landing Zone Ring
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

    const landingRing = new THREE.Mesh(
      new THREE.RingGeometry(0.55, 0.92, 32),
      new THREE.MeshBasicMaterial({
        color: 0x4ade80,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    landingRing.rotation.x = -Math.PI / 2;
    scene.add(landingRing);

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

    // Multiplayer remote balls & avatar sprites
    const remotesMap = remotesRef.current;
    players.forEach((p, idx) => {
      if (p.userId === localPlayer.userId) return;
      const sprites = getAvatarSpriteSet(p.avatar);
      const texMap: Record<string, THREE.CanvasTexture> = {};
      (['down', 'up', 'left', 'right'] as const).forEach((d) => {
        const src = sprites.frames[`${d}_idle`];
        const tmpCanvas = document.createElement('canvas');
        tmpCanvas.width = src.width;
        tmpCanvas.height = src.height;
        const tctx = tmpCanvas.getContext('2d');
        if (tctx) tctx.drawImage(src as CanvasImageSource, 0, 0);
        const tex = new THREE.CanvasTexture(tmpCanvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.magFilter = THREE.NearestFilter;
        texMap[d] = tex;
      });
      const mat = new THREE.SpriteMaterial({ map: texMap.down, transparent: true });
      const sp = new THREE.Sprite(mat);
      sp.scale.set(1.3, 1.75, 1);
      scene.add(sp);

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
      if (namePlatesLayerRef.current) {
        plate = document.createElement('div');
        plate.className =
          'fixed pointer-events-none px-1.5 py-0.5 rounded bg-slate-950/70 text-[10px] font-semibold text-white border border-white/15 whitespace-nowrap -translate-x-1/2 -translate-y-full';
        plate.textContent = p.displayName;
        namePlatesLayerRef.current.appendChild(plate);
      }

      remotesMap.set(p.userId, {
        player: p,
        holeIndex: 0,
        bx: firstHole.tee.x,
        by: 0,
        bz: firstHole.tee.z,
        targetBx: firstHole.tee.x,
        targetBy: 0,
        targetBz: firstHole.tee.z,
        px: firstHole.tee.x,
        pz: firstHole.tee.z + 2,
        targetPx: firstHole.tee.x,
        targetPz: firstHole.tee.z + 2,
        yaw: firstHole.initialYaw,
        strokes: 0,
        sunk: false,
        totalStrokes: 0,
        lastSeenAt: performance.now(),
        ballMesh: rb,
        shadowMesh: rs,
        avatarSprite: sp,
        avatarMat: mat,
        avatarTextures: texMap,
        namePlateEl: plate,
      });
    });

    const spawnBurst = (wx: number, wy: number, wz: number, color: number, count: number, speed = 4.5) => {
      const geo = new THREE.SphereGeometry(0.08, 6, 6);
      const mat = new THREE.MeshBasicMaterial({ color });
      for (let i = 0; i < count; i++) {
        const m = new THREE.Mesh(geo, mat.clone());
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
      if (b.moving || b.sunk || intermissionRef.current || matchDoneRef.current) return;
      const activeClub = clubIdRef.current;

      // Anchor golfer stance strictly where they swung from!
      aimYawRef.current = yawRef.current;
      stancePosRef.current = computeAddressStance(b, hole, yawRef.current, activeClub);
      walkTransitionRef.current.active = false;
      userMovedMouseInFlightRef.current = false;

      tracerPointsRef.current = [new THREE.Vector3(b.x, b.y + 0.08, b.z)];
      tracerFadeTimerRef.current = 0;
      tracerMat.opacity = 0.92;

      launchGolfShot(b, hole, yawRef.current, power, activeClub);
      swingAtRef.current = performance.now();
      scoutModeRef.current = false;
      scoutVelYRef.current = 0;
      scoutJumpOffsetRef.current = 0;
      scoutMovingRef.current = false;
      soundEngine.playSfx(GOLF_CLUBS[activeClub].kind === 'putter' ? 'golfPutt' : 'pingPongHit');

      const turfColor =
        sampleSurface(hole, b.x, b.z).surface === 'sand' ? 0xe7d5a8 : 0x65a30d;
      if (GOLF_CLUBS[activeClub].kind !== 'putter') {
        spawnBurst(b.x, b.y + 0.08, b.z, turfColor, 8, 3.0);
      }
      broadcastNow(true);
    };

    // Input handlers
    const onKeyDown = (e: KeyboardEvent) => {
      if (matchDoneRef.current) return;
      const k = e.key.toLowerCase();
      keysRef.current[k] = true;

      if (e.key === 'Tab') {
        e.preventDefault();
        setScorecardOpen(true);
        return;
      }
      if (k === 'c' && !e.repeat && !e.metaKey && !e.altKey) {
        crouchToggleRef.current = !crouchToggleRef.current;
        return;
      }
      if (k === 'f' && !e.repeat && !ballRef.current.moving && !ballRef.current.sunk) {
        toggleInspectMode();
        return;
      }
      if (k === 'r' && scoutModeRef.current) {
        returnToAddressMode();
        return;
      }
      // Pressing W/S/Up/Down seamlessly steps off the ball to walk & inspect the course
      if (
        !scoutModeRef.current &&
        !ballRef.current.moving &&
        !ballRef.current.sunk &&
        (k === 'w' || k === 's' || k === 'arrowup' || k === 'arrowdown')
      ) {
        enterInspectMode();
        return;
      }
      if (k === 'v') {
        toggleCameraMode();
        return;
      }
      if (k === 'q') {
        cycleClub(-1);
        return;
      }
      if (k === 'e') {
        cycleClub(1);
        return;
      }
      if (k >= '1' && k <= '7') {
        const idx = Number(k) - 1;
        if (GOLF_CLUB_ORDER[idx]) selectClub(GOLF_CLUB_ORDER[idx]);
        return;
      }
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        if (scoutModeRef.current) {
          if (scoutJumpOffsetRef.current <= 0.01) {
            scoutVelYRef.current = SCOUT_JUMP_VEL;
          }
          return;
        }
        if (!ballRef.current.moving && !ballRef.current.sunk) {
          chargingRef.current = true;
          chargeStartMsRef.current = performance.now();
          chargePowerRef.current = 0.05;
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      keysRef.current[k] = false;
      if (e.key === 'Tab') {
        setScorecardOpen(false);
        return;
      }
      if (e.code === 'Space' && chargingRef.current) {
        chargingRef.current = false;
        executeShot(chargePowerRef.current);
        chargePowerRef.current = 0;
      }
    };

    const onMouseDown = (e: MouseEvent) => {
      if ((e.target as HTMLElement)?.closest('[data-golf-ui="true"]')) return;
      if (matchDoneRef.current) return;
      if (e.button === 2) {
        if (chargingRef.current) {
          chargingRef.current = false;
          chargePowerRef.current = 0;
        }
        return;
      }
      if (e.button === 0) {
        const wasLocked = document.pointerLockElement === renderer.domElement;
        if (!wasLocked && renderer.domElement.requestPointerLock) {
          try {
            renderer.domElement.requestPointerLock();
          } catch {
            /* ignore */
          }
        }
        if (scoutModeRef.current) {
          const dBall = Math.hypot(
            scoutPosRef.current.x - ballRef.current.x,
            scoutPosRef.current.z - ballRef.current.z
          );
          if (wasLocked && dBall < 3.0) {
            returnToAddressMode();
          }
          return;
        }
        if (!ballRef.current.moving && !ballRef.current.sunk) {
          chargingRef.current = true;
          chargeStartMsRef.current = performance.now();
          chargePowerRef.current = 0.05;
        }
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0 && chargingRef.current) {
        chargingRef.current = false;
        executeShot(chargePowerRef.current);
        chargePowerRef.current = 0;
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      if (document.pointerLockElement !== renderer.domElement && e.buttons !== 1) return;
      const sens = 0.0024;
      yawRef.current -= e.movementX * sens;
      pitchRef.current = Math.max(-0.55, Math.min(0.45, pitchRef.current - e.movementY * sens));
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

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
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

      // Aim keys (A/D or Left/Right) when addressing the shot
      const aimSpeed = 1.15;
      if (!scoutModeRef.current) {
        if (keysRef.current['a'] || keysRef.current['arrowleft']) yawRef.current += aimSpeed * dt;
        if (keysRef.current['d'] || keysRef.current['arrowright']) yawRef.current -= aimSpeed * dt;
        aimYawRef.current = yawRef.current;
      }

      const isCrouching = crouchToggleRef.current || Boolean(keysRef.current['control']);
      const targetEye = isCrouching
        ? CROUCH_EYE_HEIGHT
        : scoutModeRef.current
        ? WALK_EYE_HEIGHT
        : clubIdRef.current === 'putter'
        ? PUTT_EYE_HEIGHT
        : ADDRESS_EYE_HEIGHT;
      eyeHeightRef.current += (targetEye - eyeHeightRef.current) * (1 - Math.exp(-12 * dt));

      // Power charging oscillation (smooth ramp up & down)
      if (chargingRef.current) {
        const elapsed = (nowMs - chargeStartMsRef.current) / 1000;
        const wave = 0.5 - 0.5 * Math.cos(Math.min(elapsed * 1.45, Math.PI * 4));
        chargePowerRef.current = Math.max(0.06, Math.min(1, wave));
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
          const { rec, targetYaw } = autoPickClubAndAlign(b, hole, false);
          const nextStance = computeAddressStance(b, hole, targetYaw, rec);
          walkTransitionRef.current = {
            active: true,
            fromX: camera.position.x,
            fromY: camera.position.y,
            fromZ: camera.position.z,
            toX: nextStance.x,
            toY: nextStance.y,
            toZ: nextStance.z,
            startMs: nowMs,
            durationMs: 550,
          };
          stancePosRef.current = nextStance;
          broadcastNow(true);
        } else if (ev.outOfBounds) {
          showBanner('OUT OF BOUNDS · +1 PENALTY', '#f87171', 2600);
          const { rec, targetYaw } = autoPickClubAndAlign(b, hole, false);
          stancePosRef.current = computeAddressStance(b, hole, targetYaw, rec);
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
            if (totalY >= 20) {
              showBanner(`${totalY} YD · ${sLabel.text}`, sLabel.color, 2200);
            }
            const { rec, targetYaw } = autoPickClubAndAlign(b, hole, false);
            const nextStance = computeAddressStance(b, hole, targetYaw, rec);
            const moveDist = Math.hypot(nextStance.x - stancePosRef.current.x, nextStance.z - stancePosRef.current.z);
            walkTransitionRef.current = {
              active: true,
              fromX: camera.position.x,
              fromY: camera.position.y,
              fromZ: camera.position.z,
              toX: nextStance.x,
              toY: nextStance.y,
              toZ: nextStance.z,
              startMs: nowMs,
              durationMs: moveDist > 4 ? 680 : 240,
            };
            stancePosRef.current = nextStance;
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

      // Update ball mesh + altitude-scaled ground contact shadow
      ballMesh.position.set(b.x, b.y + 0.12, b.z);
      const groundUnderBall = getTerrainHeight(hole, b.x, b.z);
      const altitude = Math.max(0, b.y - groundUnderBall);
      ballShadow.position.set(b.x, groundUnderBall + 0.025, b.z);
      const shadowScale = Math.max(0.35, 1 - altitude * 0.045);
      ballShadow.scale.setScalar(shadowScale);
      (ballShadow.material as THREE.MeshBasicMaterial).opacity = Math.max(0.08, 0.44 - altitude * 0.022);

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

      // Update 3D Aim Arc & Landing Ring (locked to aimYawRef so it stays visible while inspecting!)
      let previewLanding: { x: number; z: number; surface: GolfSurface } | null = null;
      let predictedCarry = 0;
      if (!b.moving && !b.sunk && !matchDoneRef.current) {
        const previewPower = chargingRef.current ? chargePowerRef.current : 0.78;
        const preview = computeTrajectoryPreview(b, hole, aimYawRef.current, previewPower, clubIdRef.current);
        predictedCarry = preview.carryYards;
        const count = Math.min(arcMaxPts, preview.points.length);
        const pAttr = arcGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < count; i++) {
          const pt = preview.points[i];
          pAttr.setXYZ(i, pt.x, pt.y, pt.z);
        }
        arcGeo.setDrawRange(0, count);
        pAttr.needsUpdate = true;
        arcLine.computeLineDistances();
        arcLine.visible = count >= 2;
        arcMat.color.set(chargingRef.current ? 0xfde047 : GOLF_CLUBS[clubIdRef.current].color);

        if (preview.landing) {
          previewLanding = {
            x: preview.landing.x,
            z: preview.landing.z,
            surface: preview.landing.surface,
          };
          landingRing.visible = true;
          landingRing.position.set(preview.landing.x, preview.landing.y + 0.04, preview.landing.z);
          const ringColor =
            preview.landing.surface === 'water'
              ? 0xef4444
              : preview.landing.surface === 'sand'
              ? 0xfbbf24
              : preview.landing.surface === 'green' || preview.landing.surface === 'fairway'
              ? 0x4ade80
              : 0xa3e635;
          (landingRing.material as THREE.MeshBasicMaterial).color.setHex(ringColor);
        } else {
          landingRing.visible = false;
        }
      } else {
        arcLine.visible = false;
        landingRing.visible = false;
      }

      // ── Camera Logic: Free-Roam Walk/Crouch OR Stationary Golfer Stance ────
      if (scoutModeRef.current) {
        const fwdX = Math.sin(yawRef.current);
        const fwdZ = Math.cos(yawRef.current);
        // True right-hand vector perpendicular to (sin(yaw), cos(yaw))
        const rightX = -Math.cos(yawRef.current);
        const rightZ = Math.sin(yawRef.current);
        const speedMult = isCrouching
          ? SCOUT_CROUCH_MULT
          : keysRef.current['shift']
          ? SCOUT_SPRINT_MULT
          : 1;
        const speed = SCOUT_WALK_SPEED * speedMult;
        let moveX = 0;
        let moveZ = 0;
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
        const mLen = Math.hypot(moveX, moveZ);
        scoutMovingRef.current = mLen > 0.01;
        if (scoutMovingRef.current) {
          scoutPosRef.current.x += (moveX / mLen) * speed * dt;
          scoutPosRef.current.z += (moveZ / mLen) * speed * dt;
          scoutPosRef.current.x = Math.max(
            hole.bounds.minX - 6,
            Math.min(hole.bounds.maxX + 6, scoutPosRef.current.x)
          );
          scoutPosRef.current.z = Math.max(
            hole.bounds.minZ - 6,
            Math.min(hole.bounds.maxZ + 6, scoutPosRef.current.z)
          );
          bobPhase += dt * (isCrouching ? 5.5 : keysRef.current['shift'] ? 12.5 : 8.5);
          broadcastNow(false);
        }
        // Jump physics in free-roam inspect mode
        if (scoutJumpOffsetRef.current > 0 || scoutVelYRef.current > 0) {
          scoutVelYRef.current -= SCOUT_GRAVITY * dt;
          scoutJumpOffsetRef.current += scoutVelYRef.current * dt;
          if (scoutJumpOffsetRef.current <= 0) {
            scoutJumpOffsetRef.current = 0;
            scoutVelYRef.current = 0;
          }
        }
        const groundY = getTerrainHeight(hole, scoutPosRef.current.x, scoutPosRef.current.z);
        scoutPosRef.current.y = groundY;
        const camY = groundY + eyeHeightRef.current + scoutJumpOffsetRef.current;
        camera.position.set(scoutPosRef.current.x, camY, scoutPosRef.current.z);
        camera.lookAt(
          scoutPosRef.current.x + Math.sin(yawRef.current) * 14,
          camY + Math.sin(pitchRef.current) * 14,
          scoutPosRef.current.z + Math.cos(yawRef.current) * 14
        );
      } else if (walkTransitionRef.current.active) {
        const wt = walkTransitionRef.current;
        const t = Math.min(1, (nowMs - wt.startMs) / wt.durationMs);
        const ease = 1 - Math.pow(1 - t, 3);
        camera.position.set(
          wt.fromX + (wt.toX - wt.fromX) * ease,
          wt.fromY + (wt.toY - wt.fromY) * ease,
          wt.fromZ + (wt.toZ - wt.fromZ) * ease
        );
        camera.lookAt(
          b.x + Math.sin(yawRef.current) * 10,
          b.y + 0.6 + Math.sin(pitchRef.current) * 6,
          b.z + Math.cos(yawRef.current) * 10
        );
        if (t >= 1) walkTransitionRef.current.active = false;
      } else if (b.moving) {
        if (cameraModeRef.current === 'stance') {
          // STAY AT GOLFER'S STANCE & WATCH THE BALL FLY/ROLL!
          camera.position.set(stancePosRef.current.x, stancePosRef.current.y, stancePosRef.current.z);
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
          // Optional Follow Cam (toggled via V)
          const fLen = Math.hypot(b.vx, b.vz);
          const dirX = fLen > 0.2 ? b.vx / fLen : Math.sin(yawRef.current);
          const dirZ = fLen > 0.2 ? b.vz / fLen : Math.cos(yawRef.current);
          const targetCam = new THREE.Vector3(b.x - dirX * 5.2, Math.max(b.y + 2.6, 2.6), b.z - dirZ * 5.2);
          camera.position.lerp(targetCam, 1 - Math.exp(-6.5 * dt));
          camera.lookAt(b.x, b.y + 0.2, b.z);
        }
      } else {
        // Addressing the ball (with smooth crouch height!)
        const baseStance = computeAddressStance(b, hole, yawRef.current, clubIdRef.current);
        const stanceGround = getTerrainHeight(hole, baseStance.x, baseStance.z);
        stancePosRef.current = { x: baseStance.x, y: stanceGround + eyeHeightRef.current, z: baseStance.z };
        camera.position.set(stancePosRef.current.x, stancePosRef.current.y, stancePosRef.current.z);
        camera.lookAt(
          b.x + Math.sin(yawRef.current) * 18,
          b.y + (isCrouching ? 0.22 : 0.55) + Math.sin(pitchRef.current) * 14,
          b.z + Math.cos(yawRef.current) * 18
        );
      }

      // Dynamic sun shadow frustum tracks walker when inspecting or ball otherwise
      const shadowFocusX = scoutModeRef.current ? scoutPosRef.current.x : b.x;
      const shadowFocusZ = scoutModeRef.current ? scoutPosRef.current.z : b.z;
      sun.target.position.set(shadowFocusX, 0, shadowFocusZ);
      sun.position.set(shadowFocusX + 56, 78, shadowFocusZ - 52);

      // Update particles
      for (let i = particlesRef.current.length - 1; i >= 0; i--) {
        const pt = particlesRef.current[i];
        pt.life += dt;
        if (pt.life >= pt.maxLife) {
          scene.remove(pt.mesh);
          disposeObject3D(pt.mesh);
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

      // Update remote multiplayer players
      remotesMap.forEach((r) => {
        const sameHole = r.holeIndex === holeIndexRef.current;
        r.ballMesh.visible = sameHole && !r.sunk;
        r.shadowMesh.visible = sameHole && !r.sunk;
        r.avatarSprite.visible = sameHole;
        if (!sameHole) {
          if (r.namePlateEl) r.namePlateEl.style.display = 'none';
          return;
        }
        const lerpK = 1 - Math.exp(-10 * dt);
        r.bx += (r.targetBx - r.bx) * lerpK;
        r.by += (r.targetBy - r.by) * lerpK;
        r.bz += (r.targetBz - r.bz) * lerpK;
        r.px += (r.targetPx - r.px) * lerpK;
        r.pz += (r.targetPz - r.pz) * lerpK;
        r.ballMesh.position.set(r.bx, r.by + 0.12, r.bz);
        r.shadowMesh.position.set(r.bx, getTerrainHeight(hole, r.bx, r.bz) + 0.025, r.bz);
        r.avatarSprite.position.set(r.px, getTerrainHeight(hole, r.px, r.pz) + 0.9, r.pz);
        if (r.namePlateEl) {
          const proj = r.avatarSprite.position.clone().add(new THREE.Vector3(0, 1.05, 0)).project(camera);
          if (proj.z < 1 && proj.z > -1) {
            r.namePlateEl.style.display = 'block';
            r.namePlateEl.style.left = `${(proj.x * 0.5 + 0.5) * container.clientWidth}px`;
            r.namePlateEl.style.top = `${(-proj.y * 0.5 + 0.5) * container.clientHeight}px`;
          } else {
            r.namePlateEl.style.display = 'none';
          }
        }
      });

      renderer.render(scene, camera);

      // Draw 1st-person hands + active golf club viewmodel
      const hc = handsCanvasRef.current;
      if (hc) {
        if (hc.width !== container.clientWidth || hc.height !== container.clientHeight) {
          hc.width = container.clientWidth;
          hc.height = container.clientHeight;
        }
        const hctx = hc.getContext('2d');
        if (hctx) {
          hctx.clearRect(0, 0, hc.width, hc.height);
          if (!b.sunk && !matchDoneRef.current) {
            drawFirstPersonGolfHands(hctx, hc.width, hc.height, {
              avatar: localPlayer.avatar,
              clubId: clubIdRef.current,
              chargePct: chargingRef.current ? chargePowerRef.current : 0,
              swingAgeSec: (nowMs - swingAtRef.current) / 1000,
              isMoving: scoutModeRef.current && scoutMovingRef.current,
              bobPhase,
              nowSec,
              crouching: isCrouching,
              inspecting: scoutModeRef.current,
            });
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
          aimYawRef.current,
          previewLanding,
          scoutModeRef.current
            ? { x: scoutPosRef.current.x, z: scoutPosRef.current.z, yaw: yawRef.current }
            : null
        );
      }

      // Push React HUD at ~15 fps
      if (nowMs - lastHudPush > 66) {
        lastHudPush = nowMs;
        const distYards = Math.round(Math.hypot(hole.cup.x - b.x, hole.cup.z - b.z) * YARDS_PER_UNIT);
        const lie = sampleSurface(hole, b.x, b.z).surface;
        const distFromBallYards = scoutModeRef.current
          ? Math.round(Math.hypot(scoutPosRef.current.x - b.x, scoutPosRef.current.z - b.z) * YARDS_PER_UNIT)
          : 0;
        const underfootSurface = scoutModeRef.current
          ? sampleSurface(hole, scoutPosRef.current.x, scoutPosRef.current.z).surface
          : lie;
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
          predictedCarryYards: predictedCarry,
          scoutMode: scoutModeRef.current,
          crouching: isCrouching,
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
      cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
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
        Object.values(r.avatarTextures).forEach((t) => t.dispose());
      });
      remotesMap.clear();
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
                {currentHole.wind.mph} mph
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
            <button
              type="button"
              onClick={toggleInspectMode}
              className={`font-pixel text-[9px] px-1.5 py-0.5 rounded cursor-pointer transition ${
                hud.scoutMode
                  ? 'bg-emerald-400 text-emerald-950 font-bold'
                  : 'bg-sky-500/25 hover:bg-sky-500/40 text-sky-200 border border-sky-400/35'
              }`}
            >
              {hud.scoutMode ? 'BACK (F)' : 'WALK (F)'}
            </button>
            <button
              type="button"
              onClick={toggleCameraMode}
              className="font-pixel text-[9px] px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-slate-200 cursor-pointer"
            >
              {cameraMode === 'stance' ? 'STANCE' : 'FOLLOW'}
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
            onClick={() => setScorecardOpen((v) => !v)}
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

      {/* Inspect / Free-Roam Walking Banner */}
      {hud.scoutMode && !hud.sunk && !matchDone && (
        <div
          data-golf-ui="true"
          className="fixed top-4 left-1/2 -translate-x-1/2 z-30 hud-glass-strong rounded-xl border border-sky-400/45 px-4 py-2 flex items-center gap-3 shadow-2xl"
        >
          <div className="text-left leading-tight">
            <div className="font-pixel text-[10px] text-sky-300 flex items-center gap-1.5">
              <span>INSPECTING COURSE</span>
              <span
                className="px-1.5 py-0.5 rounded text-[8px] bg-black/35"
                style={{ color: surfaceLabel(hud.underfootSurface).color }}
              >
                {surfaceLabel(hud.underfootSurface).text}
              </span>
              {hud.crouching && (
                <span className="px-1.5 py-0.5 rounded text-[8px] bg-amber-500/25 text-amber-200">
                  CROUCH
                </span>
              )}
            </div>
            <div className="text-[10px] font-mono text-slate-200 mt-0.5">
              {hud.distFromBallYards} yd from ball · WASD Walk · Shift Sprint · C/Ctrl Crouch · Space Jump
            </div>
          </div>
          <button
            type="button"
            onClick={returnToAddressMode}
            className="font-pixel text-[10px] font-bold px-3 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-emerald-950 cursor-pointer transition shrink-0"
          >
            BACK TO BALL (F)
          </button>
        </div>
      )}

      {/* Subtle click-to-aim hint when not pointer-locked */}
      {!pointerLocked && !hud.scoutMode && !hud.sunk && !matchDone && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-20 pointer-events-none">
          <div className="hud-glass rounded-lg border border-white/15 px-3 py-1 text-[10px] font-mono text-slate-200">
            Click to look · W/S/F Walk &amp; inspect · C Crouch · Hold LMB/Space to swing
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
                onClick={() => selectClub(id)}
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

      {/* Bottom-Center Swing Power Bar */}
      <div
        data-golf-ui="true"
        className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 hud-glass-strong rounded-xl border border-white/15 px-4 py-2.5 min-w-[230px] shadow-xl pointer-events-none"
      >
        <div className="flex items-center justify-between text-[10px] font-pixel mb-1.5">
          <span className="text-slate-300">
            {hud.chargePct > 0 ? `POWER ${Math.round(hud.chargePct * 100)}%` : 'SWING POWER'}
          </span>
          <span className="text-amber-300 font-mono">~{hud.predictedCarryYards} yd</span>
        </div>
        <div className="h-3 rounded-md bg-slate-950/80 border border-white/15 overflow-hidden">
          <div
            className="h-full transition-[width] duration-75"
            style={{
              width: `${Math.round((hud.chargePct > 0 ? hud.chargePct : 0) * 100)}%`,
              backgroundColor:
                hud.chargePct < 0.45
                  ? '#4ade80'
                  : hud.chargePct < 0.78
                  ? '#facc15'
                  : '#ef4444',
            }}
          />
        </div>
      </div>

      {/* Bottom-Right Controls Legend */}
      <div className="fixed bottom-4 right-4 z-30 pointer-events-none hidden xl:flex items-center gap-2 hud-glass rounded-xl px-3 py-2 text-[10px] font-mono text-slate-200 border border-white/15">
        <span>Mouse Aim</span>
        <span className="text-slate-500">·</span>
        <span>W/S/F Walk</span>
        <span className="text-slate-500">·</span>
        <span>C/Ctrl Crouch</span>
        <span className="text-slate-500">·</span>
        <span>Hold LMB/Space Swing</span>
        <span className="text-slate-500">·</span>
        <span>1–7 Club</span>
        <span className="text-slate-500">·</span>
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
