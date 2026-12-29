import * as THREE from 'three';
import { getAvatarSpriteSet } from './avatarSprites';
import { GOLF_CLUBS, type GolfClubId } from './golfCourses';
import type { AvatarConfig } from '../types/avatar';

export interface RemoteGolferRig {
  root: THREE.Group;
  avatarSprite: THREE.Sprite;
  avatarMat: THREE.SpriteMaterial;
  avatarTextures: Record<'down' | 'up' | 'left' | 'right', THREE.CanvasTexture>;
  swingPivot: THREE.Group;
  clubHolder: THREE.Group;
  currentClubId: GolfClubId;
  swooshMesh: THREE.Mesh;
  swooshMat: THREE.MeshBasicMaterial;
  shadowMesh: THREE.Mesh;
}

export interface UpdateRemoteGolferRigOpts {
  px: number;
  pz: number;
  groundY: number;
  yaw: number;
  cameraPos: THREE.Vector3;
  clubId: GolfClubId;
  chargePct: number;
  swingAgeSec: number;
  swingPower: number;
  lastPeakCharge: number;
  isMoving: boolean;
  crouching: boolean;
  inCart: boolean;
  cartSeatWorldPos?: { x: number; y: number; z: number } | null;
  cartYaw?: number;
  nowSec: number;
}

function getSkinTone(skin: string | undefined, fallback: string): string {
  switch (skin) {
    case 'pikachu':
      return '#facc15';
    case 'hulk':
      return '#4d9b3b';
    case 'batman':
      return '#27272a';
    case 'captain_america':
      return '#1d4ed8';
    case 'spider_man':
      return '#dc2626';
    case 'darth_vader':
      return '#18181b';
    case 'yoda':
      return '#65a30d';
    case 'stormtrooper':
      return '#e4e4e7';
    case 'spongebob':
      return '#fde047';
    case 'patrick_star':
      return '#fb7185';
    case 'dr_doom':
      return '#94a3b8';
    default:
      return fallback || '#f3c6a5';
  }
}

function disposeGroupChildren(group: THREE.Group): void {
  while (group.children.length > 0) {
    const child = group.children[0];
    group.remove(child);
    child.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
        obj.geometry.dispose();
        const mat = obj.material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat?.dispose();
      }
    });
  }
}

function build3DClubMesh(clubId: GolfClubId): THREE.Group {
  const spec = GOLF_CLUBS[clubId];
  const group = new THREE.Group();
  const accent = new THREE.Color(spec.color);

  const shaftLen =
    spec.kind === 'wood' ? 1.08 : spec.kind === 'iron' ? 0.98 : 0.9;

  // Rubber grip at top (local y = 0..-0.22)
  const gripMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.85,
  });
  const grip = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.019, 0.24, 8),
    gripMat
  );
  grip.position.y = -0.06;
  group.add(grip);

  // Colored collar band on grip
  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0235, 0.0235, 0.032, 8),
    new THREE.MeshStandardMaterial({ color: accent, roughness: 0.45 })
  );
  band.position.y = -0.15;
  group.add(band);

  // Tapered shaft
  const shaftMat = new THREE.MeshStandardMaterial({
    color: spec.kind === 'wood' ? 0x1e293b : 0xcbd5e1,
    roughness: spec.kind === 'wood' ? 0.45 : 0.26,
    metalness: spec.kind === 'wood' ? 0.35 : 0.8,
  });
  const shaft = new THREE.Mesh(
    new THREE.CylinderGeometry(0.012, 0.0085, shaftLen, 7),
    shaftMat
  );
  shaft.position.y = -0.17 - shaftLen * 0.5;
  shaft.castShadow = true;
  group.add(shaft);

  // Clubhead at bottom tip
  const headY = -0.17 - shaftLen;
  const headGroup = new THREE.Group();
  headGroup.position.set(0, headY, 0);

  if (spec.kind === 'wood') {
    const body = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 14, 10),
      new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.28,
        metalness: 0.65,
      })
    );
    body.scale.set(0.85, 0.52, 1.38);
    body.position.set(-0.04, -0.02, 0.06);
    body.castShadow = true;
    headGroup.add(body);

    const crown = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.016, 0.2),
      new THREE.MeshStandardMaterial({
        color: accent,
        roughness: 0.35,
        metalness: 0.3,
      })
    );
    crown.position.set(-0.04, 0.036, 0.05);
    headGroup.add(crown);

    const face = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.07, 0.02),
      new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        roughness: 0.22,
        metalness: 0.85,
      })
    );
    face.position.set(-0.04, -0.02, 0.2);
    headGroup.add(face);
  } else if (spec.kind === 'iron') {
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.085, 0.21),
      new THREE.MeshStandardMaterial({
        color: 0xdbe4ee,
        roughness: 0.24,
        metalness: 0.85,
      })
    );
    blade.position.set(-0.02, -0.02, 0.08);
    blade.rotation.x = -0.3;
    blade.castShadow = true;
    headGroup.add(blade);

    const topLine = new THREE.Mesh(
      new THREE.BoxGeometry(0.054, 0.016, 0.2),
      new THREE.MeshStandardMaterial({ color: accent, roughness: 0.35 })
    );
    topLine.position.set(-0.02, 0.024, 0.07);
    topLine.rotation.x = -0.3;
    headGroup.add(topLine);
  } else if (spec.kind === 'wedge') {
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.092, 0.19),
      new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        roughness: 0.28,
        metalness: 0.78,
      })
    );
    blade.position.set(-0.02, -0.02, 0.075);
    blade.rotation.x = -0.58;
    blade.castShadow = true;
    headGroup.add(blade);

    const sole = new THREE.Mesh(
      new THREE.BoxGeometry(0.062, 0.02, 0.18),
      new THREE.MeshStandardMaterial({
        color: accent,
        roughness: 0.35,
        metalness: 0.55,
      })
    );
    sole.position.set(-0.02, -0.055, 0.08);
    sole.rotation.x = -0.58;
    headGroup.add(sole);
  } else {
    // Putter: flat dark T-mallet with crisp white alignment line
    const mallet = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.048, 0.24),
      new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.35,
        metalness: 0.65,
      })
    );
    mallet.position.set(-0.02, -0.02, 0.06);
    mallet.castShadow = true;
    headGroup.add(mallet);

    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.008, 0.024),
      new THREE.MeshBasicMaterial({ color: 0xf8fafc })
    );
    stripe.position.set(-0.02, 0.008, 0.06);
    headGroup.add(stripe);

    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(0.146, 0.014, 0.246),
      new THREE.MeshStandardMaterial({ color: accent, roughness: 0.4 })
    );
    trim.position.set(-0.02, -0.038, 0.06);
    headGroup.add(trim);
  }

  group.add(headGroup);
  return group;
}

export function createRemoteGolferRig(
  avatar: AvatarConfig,
  initialClubId: GolfClubId = 'driver'
): RemoteGolferRig {
  const root = new THREE.Group();

  // Directional pixel-art avatar textures
  const sprites = getAvatarSpriteSet(avatar);
  const avatarTextures = {} as Record<'down' | 'up' | 'left' | 'right', THREE.CanvasTexture>;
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
    avatarTextures[d] = tex;
  });

  const avatarMat = new THREE.SpriteMaterial({
    map: avatarTextures.down,
    transparent: true,
  });
  const avatarSprite = new THREE.Sprite(avatarMat);
  avatarSprite.scale.set(1.3, 1.75, 1);
  avatarSprite.position.set(0, 0.88, 0);
  root.add(avatarSprite);

  // Ground contact shadow
  const shadowMesh = new THREE.Mesh(
    new THREE.CircleGeometry(0.45, 18),
    new THREE.MeshBasicMaterial({
      color: 0x0a140a,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    })
  );
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.y = 0.03;
  root.add(shadowMesh);

  // Shoulder/hands swing pivot (+Z = shot target, +X = left, -X = right)
  const swingPivot = new THREE.Group();
  swingPivot.position.set(0.14, 0.96, 0.24);
  root.add(swingPivot);

  const skinColor = getSkinTone(avatar.skin, avatar.skinColor);
  const sleeveColor =
    avatar.skin === 'dr_doom'
      ? '#15803d'
      : avatar.skin === 'pikachu'
      ? '#eab308'
      : avatar.skin && avatar.skin !== 'none'
      ? skinColor
      : avatar.outfitColor || '#1e40af';
  const sleeveMat = new THREE.MeshStandardMaterial({
    color: sleeveColor,
    roughness: 0.72,
  });

  // Left arm (white golf glove)
  const leftArm = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.048, 0.34, 8), sleeveMat);
  leftArm.position.set(0.12, 0.08, -0.08);
  leftArm.rotation.set(0.45, 0, -0.62);
  swingPivot.add(leftArm);

  const leftGlove = new THREE.Mesh(
    new THREE.SphereGeometry(0.06, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65 })
  );
  leftGlove.position.set(0.01, -0.03, 0.01);
  swingPivot.add(leftGlove);

  // Right arm (skin hand)
  const rightArm = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.048, 0.34, 8), sleeveMat);
  rightArm.position.set(-0.14, 0.06, -0.06);
  rightArm.rotation.set(0.42, 0, 0.68);
  swingPivot.add(rightArm);

  const rightHand = new THREE.Mesh(
    new THREE.SphereGeometry(0.056, 10, 8),
    new THREE.MeshStandardMaterial({ color: skinColor, roughness: 0.7 })
  );
  rightHand.position.set(-0.02, -0.08, 0.01);
  swingPivot.add(rightHand);

  // Club holder attached at the grip
  const clubHolder = new THREE.Group();
  clubHolder.position.set(0, -0.05, 0);
  clubHolder.add(build3DClubMesh(initialClubId));
  swingPivot.add(clubHolder);

  // Curved swing swoosh trail arc in the swing plane
  const swooshMat = new THREE.MeshBasicMaterial({
    color: 0xfef9c3,
    transparent: true,
    opacity: 0,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const swooshMesh = new THREE.Mesh(
    new THREE.RingGeometry(0.65, 1.18, 16, 1, -Math.PI * 0.65, Math.PI * 1.1),
    swooshMat
  );
  swooshMesh.rotation.y = Math.PI * 0.5;
  swooshMesh.position.set(0, -0.1, 0);
  swingPivot.add(swooshMesh);

  return {
    root,
    avatarSprite,
    avatarMat,
    avatarTextures,
    swingPivot,
    clubHolder,
    currentClubId: initialClubId,
    swooshMesh,
    swooshMat,
    shadowMesh,
  };
}

export function setRemoteRigClub(rig: RemoteGolferRig, clubId: GolfClubId): void {
  if (rig.currentClubId === clubId) return;
  disposeGroupChildren(rig.clubHolder);
  rig.clubHolder.add(build3DClubMesh(clubId));
  rig.currentClubId = clubId;
}

export function updateRemoteGolferRig(
  rig: RemoteGolferRig,
  opts: UpdateRemoteGolferRigOpts
): void {
  const {
    px,
    pz,
    groundY,
    yaw,
    cameraPos,
    clubId,
    chargePct,
    swingAgeSec,
    swingPower,
    lastPeakCharge,
    isMoving,
    crouching,
    inCart,
    cartSeatWorldPos,
    cartYaw,
    nowSec,
  } = opts;

  setRemoteRigClub(rig, clubId);

  let activeYaw = yaw;
  if (inCart && cartSeatWorldPos) {
    activeYaw = cartYaw ?? yaw;
    rig.root.position.set(cartSeatWorldPos.x, cartSeatWorldPos.y, cartSeatWorldPos.z);
    rig.root.rotation.y = activeYaw;
    rig.avatarSprite.position.y = 0.16;
    rig.avatarSprite.scale.set(1.05, 1.35, 1);
    rig.swingPivot.visible = false;
    rig.shadowMesh.visible = false;
  } else {
    rig.root.position.set(px, groundY, pz);
    rig.root.rotation.y = yaw;
    rig.shadowMesh.visible = true;
    rig.swingPivot.visible = true;
    const bob = isMoving ? Math.abs(Math.sin(nowSec * 10)) * 0.07 : 0;
    rig.avatarSprite.position.y = (crouching ? 0.56 : 0.88) + bob;
    rig.avatarSprite.scale.set(1.3, crouching ? 1.25 : 1.75, 1);
    rig.swingPivot.position.y = (crouching ? 0.64 : 0.96) + bob * 0.7;
  }

  // Directional sprite facing relative to viewer camera
  const dx = cameraPos.x - rig.root.position.x;
  const dz = cameraPos.z - rig.root.position.z;
  const angleToCam = Math.atan2(dx, dz);
  const rel = Math.atan2(Math.sin(angleToCam - activeYaw), Math.cos(angleToCam - activeYaw));
  const absRel = Math.abs(rel);
  const dirKey: 'down' | 'up' | 'left' | 'right' =
    absRel < Math.PI * 0.25
      ? 'down'
      : absRel > Math.PI * 0.75
      ? 'up'
      : rel > 0
      ? 'right'
      : 'left';
  if (rig.avatarMat.map !== rig.avatarTextures[dirKey]) {
    rig.avatarMat.map = rig.avatarTextures[dirKey];
    rig.avatarMat.needsUpdate = true;
  }

  if (inCart) return;

  // 3D Golf Swing Kinematics:
  // In swingPivot (+Z target, +X left, -X right), rotation.x > 0 pulls -Y shaft to -Z (backswing).
  const isPutter = GOLF_CLUBS[clubId].kind === 'putter';
  let rotX = 0.14;
  let rotY = 0;
  let rotZ = isPutter ? -0.1 : -0.22;
  let swooshOpacity = 0;

  if (chargePct > 0.01) {
    const c = Math.max(0, Math.min(1, chargePct));
    if (isPutter) {
      rotX = c * 0.66;
      rotZ = -0.1;
      rotY = 0;
    } else {
      rotX = 0.15 + c * 2.35;
      rotZ = -0.26 - c * 0.42;
      rotY = -c * 0.48;
    }
  } else if (swingAgeSec >= 0 && swingAgeSec < 0.95) {
    const p = Math.max(0.15, Math.min(1, swingPower));
    const startPeak = Math.max(lastPeakCharge, p);
    const peakX = isPutter ? startPeak * 0.66 : 0.15 + startPeak * 2.35;
    const finishX = isPutter ? -(0.12 + p * 0.55) : -(0.75 + p * 1.55);
    const finishZ = isPutter ? -0.1 : 0.15 + 0.48 * p;
    const finishY = isPutter ? 0 : 0.25 + 0.42 * p;

    if (swingAgeSec < 0.14) {
      const u = swingAgeSec / 0.14;
      const ease = u * u * (3 - 2 * u);
      rotX = peakX + (finishX * 0.35 - peakX) * ease;
      rotZ = isPutter
        ? -0.1
        : (-0.26 - startPeak * 0.42) * (1 - ease) + 0.15 * ease;
      rotY = isPutter ? 0 : -startPeak * 0.48 * (1 - ease) + 0.25 * ease;
      swooshOpacity = isPutter ? 0 : Math.sin(u * Math.PI) * (0.35 + 0.5 * p);
    } else if (swingAgeSec < 0.44) {
      const u = (swingAgeSec - 0.14) / 0.3;
      const ease = 1 - Math.pow(1 - u, 3);
      rotX = finishX * 0.35 + (finishX - finishX * 0.35) * ease;
      rotZ = isPutter ? -0.1 : 0.15 + 0.48 * p * ease;
      rotY = isPutter ? 0 : 0.25 + 0.42 * p * ease;
      swooshOpacity = isPutter ? 0 : Math.max(0, (1 - u * 2.2) * 0.45 * p);
    } else {
      const u = (swingAgeSec - 0.44) / 0.51;
      const ease = u * u * (3 - 2 * u);
      rotX = finishX + (0.12 - finishX) * ease;
      rotZ = finishZ + ((isPutter ? -0.1 : -0.22) - finishZ) * ease;
      rotY = finishY * (1 - ease);
    }
  } else {
    const sway = Math.sin(nowSec * 2.2) * 0.04 + (isMoving ? Math.sin(nowSec * 10) * 0.12 : 0);
    rotX = 0.14 + sway;
    rotZ = isPutter ? -0.1 : -0.22;
    rotY = 0;
  }

  rig.swooshMat.opacity = swooshOpacity;
  rig.swingPivot.rotation.set(rotX, rotY, rotZ, 'YXZ');
}

export function disposeRemoteGolferRig(rig: RemoteGolferRig): void {
  rig.root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
      obj.geometry.dispose();
      const mat = obj.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else mat?.dispose();
    }
  });
  rig.avatarMat.dispose();
  Object.values(rig.avatarTextures).forEach((t) => t.dispose());
}
