import * as THREE from 'three';
import type { GolfHoleDef } from './golfCourses';
import { getTerrainHeight, sampleSurface } from './golfPhysics';

export const CART_ENTER_DIST = 4.2;
export const CART_MAX_SPEED = 21.5;
export const CART_BOOST_SPEED = 27.5;
export const CART_MAX_REVERSE = 8.5;
export const CART_RADIUS = 1.18;

export interface GolfCartState {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  steer: number;
  pitch: number;
  roll: number;
  wheelSpin: number;
  braking: boolean;
  drifting: boolean;
  driftDir: -1 | 0 | 1;
  driftCharge: number;
  driftBoostTimer: number;
  driftBoostLevel: 0 | 1 | 2;
  slipAngle: number;
  driverId: string | null;
  passengerId: string | null;
  // Smooth interpolation targets for remote-driven carts
  targetX: number;
  targetZ: number;
  targetYaw: number;
  targetSpeed: number;
  targetSteer: number;
  lastRemoteSyncMs: number;
}

export interface GolfCartVisual {
  group: THREE.Group;
  frontLeftPivot: THREE.Group;
  frontRightPivot: THREE.Group;
  wheels: THREE.Mesh[];
  steeringWheel: THREE.Group;
  tailLightMat: THREE.MeshBasicMaterial;
}

export interface GolfCartInput {
  throttle: number; // -1..+1 (W/Up = +1, S/Down = -1)
  steerInput: number; // -1..+1 (A/Left = +1, D/Right = -1)
  boost: boolean;
  handbrake: boolean;
}

export interface GolfCartStepEvents {
  hitTree?: boolean;
  hitWaterEdge?: boolean;
  onGreen?: boolean;
  drifting?: boolean;
  driftTier?: 0 | 1 | 2;
  driftBoostTriggered?: 1 | 2;
}

function makeWheelMesh(tireMat: THREE.Material, rimMat: THREE.Material): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(0.33, 0.33, 0.24, 16);
  geo.rotateZ(Math.PI * 0.5);
  const wheel = new THREE.Mesh(geo, tireMat);
  wheel.castShadow = true;
  wheel.receiveShadow = true;

  const rimGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.255, 10);
  rimGeo.rotateZ(Math.PI * 0.5);
  const rim = new THREE.Mesh(rimGeo, rimMat);
  wheel.add(rim);

  // Subtle spoke bar so spinning wheels are clearly visible
  const spoke = new THREE.Mesh(
    new THREE.BoxGeometry(0.265, 0.06, 0.29),
    new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.4, metalness: 0.7 })
  );
  wheel.add(spoke);

  return wheel;
}

function makeBagMesh(bagColor: number): THREE.Group {
  const g = new THREE.Group();
  const bag = new THREE.Mesh(
    new THREE.CylinderGeometry(0.17, 0.15, 0.88, 12),
    new THREE.MeshStandardMaterial({ color: bagColor, roughness: 0.65 })
  );
  bag.castShadow = true;
  g.add(bag);

  const collar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.18, 0.09, 12),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.8 })
  );
  collar.position.y = 0.41;
  g.add(collar);

  const shaftMat = new THREE.MeshStandardMaterial({
    color: 0xcbd5e1,
    roughness: 0.25,
    metalness: 0.8,
  });
  const headColors = [0x1e293b, 0x94a3b8, 0xfbbf24];
  for (let i = 0; i < 3; i++) {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 6), shaftMat);
    shaft.position.set(-0.07 + i * 0.07, 0.58, (i % 2 === 0 ? 0.04 : -0.04));
    shaft.rotation.z = (i - 1) * 0.18;
    g.add(shaft);
    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.09, 0.05, 0.07),
      new THREE.MeshStandardMaterial({ color: headColors[i], roughness: 0.35, metalness: 0.6 })
    );
    head.position.set(-0.07 + i * 0.07, 0.78, (i % 2 === 0 ? 0.04 : -0.04));
    g.add(head);
  }
  return g;
}

export function buildGolfCartMesh(accentHex = 0x10b981): GolfCartVisual {
  // Local frame: +Z = forward, +X = driver left, -X = passenger right
  const group = new THREE.Group();

  const bodyWhite = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.32,
    metalness: 0.1,
  });
  const darkTrim = new THREE.MeshStandardMaterial({
    color: 0x1f2937,
    roughness: 0.72,
    metalness: 0.2,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: accentHex,
    roughness: 0.4,
    metalness: 0.18,
  });
  const seatMat = new THREE.MeshStandardMaterial({
    color: 0xeadbc4,
    roughness: 0.75,
  });
  const tireMat = new THREE.MeshStandardMaterial({
    color: 0x111827,
    roughness: 0.92,
  });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0xe2e8f0,
    roughness: 0.25,
    metalness: 0.85,
  });

  // Ground contact shadow
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.9, 3.1),
    new THREE.MeshBasicMaterial({
      color: 0x071207,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  group.add(shadow);

  // Lower chassis / floorboard
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.18, 2.55), darkTrim);
  chassis.position.set(0, 0.38, 0.02);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  group.add(chassis);

  // Front & rear bumpers
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.16, 0.22), darkTrim);
  frontBumper.position.set(0, 0.44, 1.32);
  frontBumper.castShadow = true;
  group.add(frontBumper);

  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.16, 0.2), darkTrim);
  rearBumper.position.set(0, 0.44, -1.29);
  rearBumper.castShadow = true;
  group.add(rearBumper);

  // Sleek front hood cowl
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.52, 0.78), bodyWhite);
  hood.position.set(0, 0.7, 0.88);
  hood.castShadow = true;
  hood.receiveShadow = true;
  group.add(hood);

  const hoodAccent = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.08, 0.79), accentMat);
  hoodAccent.position.set(0, 0.78, 0.88);
  group.add(hoodAccent);

  // Rear cargo / motor deck
  const rearDeck = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.54, 1.1), bodyWhite);
  rearDeck.position.set(0, 0.68, -0.68);
  rearDeck.castShadow = true;
  rearDeck.receiveShadow = true;
  group.add(rearDeck);

  const rearStripe = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.08, 1.12), accentMat);
  rearStripe.position.set(0, 0.78, -0.68);
  group.add(rearStripe);

  // Side step rocker panels
  for (const side of [-1, 1]) {
    const rocker = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.86), darkTrim);
    rocker.position.set(side * 0.64, 0.42, 0.14);
    group.add(rocker);
  }

  // 2-person cream bench seat + backrest
  const seatCushion = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.18, 0.62), seatMat);
  seatCushion.position.set(0, 0.94, -0.14);
  seatCushion.castShadow = true;
  group.add(seatCushion);

  const backrest = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.34, 0.14), seatMat);
  backrest.position.set(0, 1.24, -0.44);
  backrest.rotation.x = -0.12;
  backrest.castShadow = true;
  group.add(backrest);

  // Side armrests
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.48), darkTrim);
    arm.position.set(side * 0.67, 1.12, -0.16);
    group.add(arm);
  }

  // Dashboard console + angled steering column on driver side (+X = left)
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.24, 0.28), darkTrim);
  dash.position.set(0, 1.0, 0.6);
  group.add(dash);

  const column = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.56, 8), darkTrim);
  column.position.set(0.36, 1.14, 0.45);
  column.rotation.x = 0.82;
  group.add(column);

  // Rotating 3-spoke steering wheel
  const steeringWheel = new THREE.Group();
  steeringWheel.position.set(0.36, 1.28, 0.28);
  steeringWheel.rotation.x = 0.72;
  const wheelRim = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.024, 8, 18), darkTrim);
  steeringWheel.add(wheelRim);
  const wheelHub = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.04, 10), accentMat);
  wheelHub.rotation.x = Math.PI * 0.5;
  steeringWheel.add(wheelHub);
  for (let i = 0; i < 3; i++) {
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.16, 0.022), darkTrim);
    const a = (i * Math.PI * 2) / 3;
    spoke.position.set(Math.sin(a) * 0.09, Math.cos(a) * 0.09, 0);
    spoke.rotation.z = -a;
    steeringWheel.add(spoke);
  }
  group.add(steeringWheel);

  // Slanted tinted windshield
  const windshield = new THREE.Mesh(
    new THREE.BoxGeometry(1.28, 0.76, 0.03),
    new THREE.MeshStandardMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.34,
      roughness: 0.12,
      metalness: 0.2,
    })
  );
  windshield.position.set(0, 1.48, 0.66);
  windshield.rotation.x = -0.22;
  group.add(windshield);

  // 4 tubular steel canopy struts
  const strutGeo = new THREE.CylinderGeometry(0.028, 0.028, 1.02, 7);
  for (const side of [-1, 1]) {
    const frontStrut = new THREE.Mesh(strutGeo, darkTrim);
    frontStrut.position.set(side * 0.64, 1.46, 0.64);
    frontStrut.rotation.x = -0.22;
    frontStrut.castShadow = true;
    group.add(frontStrut);

    const rearStrut = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1.06, 7), darkTrim);
    rearStrut.position.set(side * 0.64, 1.45, -0.84);
    rearStrut.castShadow = true;
    group.add(rearStrut);
  }

  // Canopy roof
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.44, 0.09, 2.02), bodyWhite);
  roof.position.set(0, 1.98, -0.14);
  roof.castShadow = true;
  roof.receiveShadow = true;
  group.add(roof);

  const roofRim = new THREE.Mesh(new THREE.BoxGeometry(1.46, 0.035, 2.04), accentMat);
  roofRim.position.set(0, 1.95, -0.14);
  group.add(roofRim);

  // Rear golf bags rack (2 upright bags)
  const bag1 = makeBagMesh(0x047857);
  bag1.position.set(0.28, 1.15, -1.04);
  bag1.rotation.x = -0.12;
  group.add(bag1);

  const bag2 = makeBagMesh(0x1d4ed8);
  bag2.position.set(-0.28, 1.15, -1.04);
  bag2.rotation.x = -0.12;
  group.add(bag2);

  // Headlights
  const headLightMat = new THREE.MeshBasicMaterial({ color: 0xfef9c3 });
  for (const side of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.12, 0.04), headLightMat);
    hl.position.set(side * 0.44, 0.72, 1.28);
    group.add(hl);
  }

  // Tail / brake lights
  const tailLightMat = new THREE.MeshBasicMaterial({ color: 0x7f1d1d });
  for (const side of [-1, 1]) {
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.1, 0.04), tailLightMat);
    tl.position.set(side * 0.44, 0.72, -1.24);
    group.add(tl);
  }

  // 4 Wheels (front two inside steering pivots)
  const wheels: THREE.Mesh[] = [];
  const frontLeftPivot = new THREE.Group();
  frontLeftPivot.position.set(0.72, 0.33, 0.86);
  const wFL = makeWheelMesh(tireMat, rimMat);
  frontLeftPivot.add(wFL);
  wheels.push(wFL);
  group.add(frontLeftPivot);

  const frontRightPivot = new THREE.Group();
  frontRightPivot.position.set(-0.72, 0.33, 0.86);
  const wFR = makeWheelMesh(tireMat, rimMat);
  frontRightPivot.add(wFR);
  wheels.push(wFR);
  group.add(frontRightPivot);

  const wRL = makeWheelMesh(tireMat, rimMat);
  wRL.position.set(0.72, 0.33, -0.82);
  group.add(wRL);
  wheels.push(wRL);

  const wRR = makeWheelMesh(tireMat, rimMat);
  wRR.position.set(-0.72, 0.33, -0.82);
  group.add(wRR);
  wheels.push(wRR);

  return {
    group,
    frontLeftPivot,
    frontRightPivot,
    wheels,
    steeringWheel,
    tailLightMat,
  };
}

function isSpotClear(hole: GolfHoleDef, x: number, z: number, pad = 1.2): boolean {
  if (
    x < hole.bounds.minX + 3 ||
    x > hole.bounds.maxX - 3 ||
    z < hole.bounds.minZ + 3 ||
    z > hole.bounds.maxZ - 3
  ) {
    return false;
  }
  if (sampleSurface(hole, x, z).surface === 'water') return false;
  for (const t of hole.trees) {
    if (Math.hypot(x - t.x, z - t.z) < pad + 0.55 * t.scale) return false;
  }
  return true;
}

export function findSafeCartSpotNear(
  hole: GolfHoleDef,
  px: number,
  pz: number,
  yaw: number
): { x: number; z: number } {
  const rightX = -Math.cos(yaw);
  const rightZ = Math.sin(yaw);
  const fwdX = Math.sin(yaw);
  const fwdZ = Math.cos(yaw);

  const candidates = [
    [rightX * 3.8 + fwdX * 1.2, rightZ * 3.8 + fwdZ * 1.2],
    [-rightX * 3.8 + fwdX * 1.2, -rightZ * 3.8 + fwdZ * 1.2],
    [fwdX * 4.2, fwdZ * 4.2],
    [-fwdX * 4.2, -fwdZ * 4.2],
    [rightX * 6.0, rightZ * 6.0],
  ];

  for (const [ox, oz] of candidates) {
    const cx = Math.max(hole.bounds.minX + 3.5, Math.min(hole.bounds.maxX - 3.5, px + ox));
    const cz = Math.max(hole.bounds.minZ + 3.5, Math.min(hole.bounds.maxZ - 3.5, pz + oz));
    if (isSpotClear(hole, cx, cz, CART_RADIUS + 0.35)) {
      return { x: cx, z: cz };
    }
  }
  return {
    x: Math.max(hole.bounds.minX + 3.5, Math.min(hole.bounds.maxX - 3.5, px)),
    z: Math.max(hole.bounds.minZ + 3.5, Math.min(hole.bounds.maxZ - 3.5, pz)),
  };
}

export function createGolfCartState(
  id: string,
  hole: GolfHoleDef,
  x: number,
  z: number,
  yaw: number
): GolfCartState {
  const y = getTerrainHeight(hole, x, z);
  return {
    id,
    x,
    y,
    z,
    yaw,
    speed: 0,
    steer: 0,
    pitch: 0,
    roll: 0,
    wheelSpin: 0,
    braking: false,
    drifting: false,
    driftDir: 0,
    driftCharge: 0,
    driftBoostTimer: 0,
    driftBoostLevel: 0,
    slipAngle: 0,
    driverId: null,
    passengerId: null,
    targetX: x,
    targetZ: z,
    targetYaw: yaw,
    targetSpeed: 0,
    targetSteer: 0,
    lastRemoteSyncMs: 0,
  };
}

export function spawnHoleCarts(hole: GolfHoleDef, playerCount: number): GolfCartState[] {
  const count = Math.max(4, Math.min(8, playerCount + 2));
  const rightX = -Math.cos(hole.initialYaw);
  const rightZ = Math.sin(hole.initialYaw);
  const fwdX = Math.sin(hole.initialYaw);
  const fwdZ = Math.cos(hole.initialYaw);

  const carts: GolfCartState[] = [];
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / 4);
    const col = i % 4;
    let cx = hole.tee.x + rightX * (5.6 + col * 3.2) - fwdX * (1.4 + row * 4.2);
    let cz = hole.tee.z + rightZ * (5.6 + col * 3.2) - fwdZ * (1.4 + row * 4.2);
    cx = Math.max(hole.bounds.minX + 3.5, Math.min(hole.bounds.maxX - 3.5, cx));
    cz = Math.max(hole.bounds.minZ + 3.5, Math.min(hole.bounds.maxZ - 3.5, cz));
    if (!isSpotClear(hole, cx, cz, CART_RADIUS + 0.2)) {
      const safe = findSafeCartSpotNear(hole, hole.tee.x, hole.tee.z, hole.initialYaw);
      cx = safe.x;
      cz = safe.z;
    }
    carts.push(createGolfCartState(`cart-${i}`, hole, cx, cz, hole.initialYaw));
  }
  return carts;
}

export function stepGolfCartPhysics(
  cart: GolfCartState,
  hole: GolfHoleDef,
  input: GolfCartInput,
  dt: number
): GolfCartStepEvents {
  const events: GolfCartStepEvents = {};
  const clampedDt = Math.min(dt, 0.05);

  // Smooth steering response (+1 = left = increases yaw)
  const steerLerp = 1 - Math.exp(-9 * clampedDt);
  cart.steer += (input.steerInput - cart.steer) * steerLerp;

  const surf = sampleSurface(hole, cart.x, cart.z).surface;
  if (surf === 'green') events.onGreen = true;

  // Decay active mini-turbo boost timer
  if (cart.driftBoostTimer > 0) {
    cart.driftBoostTimer = Math.max(0, cart.driftBoostTimer - clampedDt);
    if (cart.driftBoostTimer === 0) cart.driftBoostLevel = 0;
  }

  const boostMult =
    cart.driftBoostLevel === 2 ? 1.18 : cart.driftBoostLevel === 1 ? 1.08 : 1.0;

  // Arcade drift state machine (hold Space + steer at speed)
  const wantDrift =
    input.handbrake &&
    cart.speed >= 7.5 &&
    (cart.drifting || Math.abs(input.steerInput) > 0.1);

  if (wantDrift) {
    if (!cart.drifting) {
      cart.drifting = true;
      cart.driftDir = input.steerInput > 0 ? 1 : -1;
      cart.driftCharge = 0;
    }
    cart.driftCharge = Math.min(1.6, cart.driftCharge + clampedDt);
    events.drifting = true;
    events.driftTier = cart.driftCharge >= 1.15 ? 2 : cart.driftCharge >= 0.55 ? 1 : 0;
  } else if (cart.drifting) {
    if (cart.driftCharge >= 0.55) {
      const tier: 1 | 2 = cart.driftCharge >= 1.15 ? 2 : 1;
      cart.driftBoostLevel = tier;
      cart.driftBoostTimer = tier === 2 ? 1.35 : 0.8;
      events.driftBoostTriggered = tier;
    }
    cart.drifting = false;
    cart.driftDir = 0;
    cart.driftCharge = 0;
  }

  const surfMult =
    surf === 'sand' ? 0.55 : surf === 'rough' ? 0.8 : surf === 'green' ? 0.85 : 1.0;
  const maxFwd = (input.boost ? CART_BOOST_SPEED : CART_MAX_SPEED) * surfMult * boostMult;

  if (cart.drifting) {
    // Maintain snappy cornering speed during drift instead of slamming to a stop
    const targetDriftSpd = Math.max(cart.speed, CART_MAX_SPEED * 0.85 * surfMult);
    cart.speed += (targetDriftSpd - cart.speed) * Math.min(1, 2.2 * clampedDt);
    if (input.throttle < -0.01) {
      cart.speed = Math.max(0, cart.speed - 10 * clampedDt);
    }
  } else if (input.handbrake) {
    const decel = 26 * clampedDt;
    if (Math.abs(cart.speed) <= decel) cart.speed = 0;
    else cart.speed -= Math.sign(cart.speed) * decel;
  } else if (input.throttle > 0.01 || cart.driftBoostTimer > 0) {
    const accel = (input.boost || cart.driftBoostTimer > 0 ? 26 : 16.5) * surfMult * boostMult;
    cart.speed = Math.min(maxFwd, cart.speed + accel * clampedDt);
  } else if (input.throttle < -0.01) {
    if (cart.speed > 0.4) {
      cart.speed = Math.max(0, cart.speed - 28 * clampedDt);
    } else {
      cart.speed = Math.max(-CART_MAX_REVERSE * surfMult, cart.speed - 11.5 * clampedDt);
    }
  } else {
    const drag = (surf === 'sand' ? 14 : 6.2) * clampedDt;
    if (Math.abs(cart.speed) <= drag) cart.speed = 0;
    else cart.speed -= Math.sign(cart.speed) * drag;
  }

  cart.braking =
    (input.throttle < -0.01 && cart.speed > 0.5) ||
    (input.handbrake && !cart.drifting) ||
    cart.speed < -0.3;

  // Turn rate scales with velocity; locked drift arc with counter-steer modulation
  const speedFrac = Math.min(1, Math.abs(cart.speed) / 3.2);
  const turnDir = cart.speed >= 0 ? 1 : -1;
  if (cart.drifting && cart.driftDir !== 0) {
    cart.yaw += (cart.driftDir * 1.45 + cart.steer * 0.95) * speedFrac * clampedDt;
  } else {
    cart.yaw += cart.steer * 2.05 * speedFrac * turnDir * clampedDt;
  }

  const targetSlip = cart.drifting ? cart.driftDir * 0.28 : 0;
  cart.slipAngle += (targetSlip - cart.slipAngle) * (1 - Math.exp(-9 * clampedDt));

  const fwdX = Math.sin(cart.yaw);
  const fwdZ = Math.cos(cart.yaw);
  let nx = cart.x + fwdX * cart.speed * clampedDt;
  let nz = cart.z + fwdZ * cart.speed * clampedDt;

  // Clamp to hole bounds
  nx = Math.max(hole.bounds.minX + 3, Math.min(hole.bounds.maxX - 3, nx));
  nz = Math.max(hole.bounds.minZ + 3, Math.min(hole.bounds.maxZ - 3, nz));

  // Water shoreline prevention (check center and front bumper)
  const frontX = nx + fwdX * 1.2;
  const frontZ = nz + fwdZ * 1.2;
  if (
    sampleSurface(hole, nx, nz).surface === 'water' ||
    sampleSurface(hole, frontX, frontZ).surface === 'water'
  ) {
    // Allow backing away cleanly
    if (cart.speed > 0) {
      nx = cart.x;
      nz = cart.z;
      cart.speed *= -0.15;
      events.hitWaterEdge = true;
    }
  }

  // Tree trunk collisions
  for (const tree of hole.trees) {
    const dx = nx - tree.x;
    const dz = nz - tree.z;
    const dist = Math.hypot(dx, dz);
    const minDist = CART_RADIUS + 0.45 * tree.scale;
    if (dist < minDist) {
      const rx = dist > 1e-4 ? dx / dist : 1;
      const rz = dist > 1e-4 ? dz / dist : 0;
      nx = tree.x + rx * minDist;
      nz = tree.z + rz * minDist;
      if (Math.abs(cart.speed) > 2.0) events.hitTree = true;
      cart.speed *= 0.25;
    }
  }

  cart.x = nx;
  cart.z = nz;
  cart.y = getTerrainHeight(hole, cart.x, cart.z);

  // Subtle terrain pitch & cornering body roll
  const hFwd = getTerrainHeight(hole, cart.x + fwdX * 0.9, cart.z + fwdZ * 0.9);
  const hBack = getTerrainHeight(hole, cart.x - fwdX * 0.9, cart.z - fwdZ * 0.9);
  const targetPitch = Math.atan2(hBack - hFwd, 1.8);
  const targetRoll = THREE.MathUtils.clamp(-cart.steer * (cart.speed / CART_MAX_SPEED) * 0.085, -0.09, 0.09);
  const tiltLerp = 1 - Math.exp(-8 * clampedDt);
  cart.pitch += (targetPitch - cart.pitch) * tiltLerp;
  cart.roll += (targetRoll - cart.roll) * tiltLerp;
  cart.wheelSpin += (cart.speed / 0.33) * clampedDt;

  return events;
}

export function syncGolfCartVisual(visual: GolfCartVisual, cart: GolfCartState): void {
  visual.group.position.set(cart.x, cart.y, cart.z);
  visual.group.rotation.set(cart.pitch, cart.yaw + cart.slipAngle, cart.roll, 'YXZ');
  visual.frontLeftPivot.rotation.y = cart.steer * 0.46;
  visual.frontRightPivot.rotation.y = cart.steer * 0.46;
  for (const w of visual.wheels) {
    w.rotation.x = cart.wheelSpin;
  }
  visual.steeringWheel.rotation.z = -cart.steer * 1.35;
  visual.tailLightMat.color.setHex(cart.braking ? 0xff2a2a : 0x7f1d1d);
}

export function getCartSeatWorldPos(
  cart: GolfCartState,
  seat: 'driver' | 'passenger'
): { x: number; y: number; z: number } {
  // +X is driver left: (cos(yaw), -sin(yaw)); +Z is forward: (sin(yaw), cos(yaw))
  const localLeft = seat === 'driver' ? 0.36 : -0.36;
  const localFwd = -0.06;
  const localUp = 1.24;
  return {
    x: cart.x + Math.cos(cart.yaw) * localLeft + Math.sin(cart.yaw) * localFwd,
    y: cart.y + localUp,
    z: cart.z - Math.sin(cart.yaw) * localLeft + Math.cos(cart.yaw) * localFwd,
  };
}

export function getCartExitWorldPos(
  cart: GolfCartState,
  seat: 'driver' | 'passenger',
  hole: GolfHoleDef
): { x: number; z: number } {
  const prefSide = seat === 'driver' ? 1 : -1;
  const leftX = Math.cos(cart.yaw);
  const leftZ = -Math.sin(cart.yaw);
  const fwdX = Math.sin(cart.yaw);
  const fwdZ = Math.cos(cart.yaw);

  const tries: [number, number][] = [
    [leftX * prefSide * 1.75, leftZ * prefSide * 1.75],
    [-leftX * prefSide * 1.75, -leftZ * prefSide * 1.75],
    [-fwdX * 2.0, -fwdZ * 2.0],
    [fwdX * 2.0, fwdZ * 2.0],
  ];

  for (const [ox, oz] of tries) {
    const tx = Math.max(hole.bounds.minX + 2, Math.min(hole.bounds.maxX - 2, cart.x + ox));
    const tz = Math.max(hole.bounds.minZ + 2, Math.min(hole.bounds.maxZ - 2, cart.z + oz));
    if (sampleSurface(hole, tx, tz).surface !== 'water') {
      return { x: tx, z: tz };
    }
  }
  return { x: cart.x, z: cart.z };
}

export function disposeGolfCartVisual(visual: GolfCartVisual): void {
  visual.group.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
      obj.geometry.dispose();
      const mat = obj.material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else mat?.dispose();
    }
  });
}
