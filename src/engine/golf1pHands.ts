import type { AvatarConfig } from '../types/avatar';
import { GOLF_CLUBS, type GolfClubId, type GolfClubKind } from './golfCourses';

export interface GolfHandsOptions {
  avatar: AvatarConfig;
  clubId: GolfClubId;
  chargePct: number; // 0..1 backswing pullback
  swingAgeSec: number; // seconds since swing release (>0.85 = idle)
  isMoving: boolean;
  bobPhase: number;
  nowSec: number;
  crouching?: boolean;
  inspecting?: boolean;
  inRange?: boolean;
}

export interface GolfCartOverlayOptions {
  avatar: AvatarConfig;
  seat: 'driver' | 'passenger';
  steer: number; // -1..+1
  speedUnits: number;
  boosting: boolean;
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

function drawSleeveAndGlove(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  side: -1 | 1,
  sleeveColor: string,
  skinColor: string,
  scale: number
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(side * -0.18);

  // Forearm sleeve
  ctx.fillStyle = sleeveColor;
  ctx.strokeStyle = 'rgba(15,23,42,0.75)';
  ctx.lineWidth = Math.max(2, 2.5 * scale);
  ctx.beginPath();
  ctx.roundRect(-22 * scale, -18 * scale, 44 * scale, 110 * scale, 10 * scale);
  ctx.fill();
  ctx.stroke();

  // Cuff band
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(-20 * scale, -14 * scale, 40 * scale, 7 * scale);

  // Golf glove / hand
  ctx.fillStyle = side === -1 ? '#f8fafc' : skinColor;
  ctx.beginPath();
  ctx.roundRect(-19 * scale, -40 * scale, 38 * scale, 30 * scale, 12 * scale);
  ctx.fill();
  ctx.stroke();

  // Wrapped knuckles highlight
  ctx.fillStyle = 'rgba(255,255,255,0.28)';
  ctx.fillRect(-13 * scale, -36 * scale, 26 * scale, 6 * scale);

  ctx.restore();
}

function drawClubHead(
  ctx: CanvasRenderingContext2D,
  kind: GolfClubKind,
  scale: number,
  clubColor: string
) {
  ctx.save();
  ctx.strokeStyle = 'rgba(15,23,42,0.85)';
  ctx.lineWidth = Math.max(1.5, 2.2 * scale);

  if (kind === 'wood') {
    // Oversized titanium driver / 3-wood head
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.ellipse(-20 * scale, 6 * scale, 34 * scale, 17 * scale, -0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Brushed metallic crown stripe
    ctx.fillStyle = clubColor;
    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.ellipse(-20 * scale, 1 * scale, 26 * scale, 6 * scale, -0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    // Club face highlight
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(-48 * scale, 4 * scale, 44 * scale, 5 * scale);
  } else if (kind === 'iron') {
    // Brushed steel iron blade
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    ctx.moveTo(4 * scale, -2 * scale);
    ctx.lineTo(-42 * scale, -6 * scale);
    ctx.lineTo(-48 * scale, 12 * scale);
    ctx.lineTo(2 * scale, 12 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Groove lines
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = Math.max(1, 1.3 * scale);
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.moveTo(-8 * scale, (1 + i * 2.6) * scale);
      ctx.lineTo(-39 * scale, (0 + i * 2.6) * scale);
      ctx.stroke();
    }
    ctx.strokeStyle = clubColor;
    ctx.lineWidth = 2 * scale;
    ctx.beginPath();
    ctx.moveTo(-6 * scale, -3 * scale);
    ctx.lineTo(-38 * scale, -5 * scale);
    ctx.stroke();
  } else if (kind === 'wedge') {
    // Satin high-lofted wedge
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(4 * scale, -6 * scale);
    ctx.lineTo(-38 * scale, -14 * scale);
    ctx.lineTo(-44 * scale, 11 * scale);
    ctx.lineTo(2 * scale, 12 * scale);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Copper/amber bounce accent
    ctx.fillStyle = clubColor;
    ctx.fillRect(-38 * scale, 7 * scale, 36 * scale, 4 * scale);
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = Math.max(1, 1.2 * scale);
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.moveTo(-6 * scale, (-5 + i * 3) * scale);
      ctx.lineTo(-36 * scale, (-10 + i * 3.4) * scale);
      ctx.stroke();
    }
  } else {
    // Flat mallet/blade putter with white alignment line
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.roundRect(-42 * scale, -6 * scale, 46 * scale, 16 * scale, 4 * scale);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(-24 * scale, -5 * scale, 4 * scale, 14 * scale);
    ctx.fillStyle = clubColor;
    ctx.fillRect(-40 * scale, 6 * scale, 42 * scale, 3 * scale);
  }

  ctx.restore();
}

export function drawFirstPersonGolfHands(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  opts: GolfHandsOptions
): void {
  const {
    avatar,
    clubId,
    chargePct,
    swingAgeSec,
    isMoving,
    bobPhase,
    nowSec,
    crouching = false,
    inspecting = false,
    inRange = !inspecting,
  } = opts;
  const club = GOLF_CLUBS[clubId];
  const scale = Math.max(0.75, Math.min(1.28, Math.min(w, h) / 760));
  const isPutter = club.kind === 'putter';

  const idleSway = Math.sin(nowSec * 1.9) * 3 * scale;
  const moveBob = isMoving ? Math.abs(Math.sin(bobPhase)) * 11 * scale : 0;
  const moveSwayX = isMoving ? Math.cos(bobPhase * 0.5) * 8 * scale : 0;

  // Swing angle kinematics: full coil for woods/irons/wedges, compact pendulum for putter
  let swingAngle = 0;
  let followLiftY = 0;
  let wristCock = 0;

  const isCasualCarry = inspecting || !inRange;

  if (chargePct > 0.01) {
    const tremor = chargePct > 0.88 ? Math.sin(nowSec * 48) * 0.014 * ((chargePct - 0.88) / 0.12) : 0;
    swingAngle = chargePct * (isPutter ? 0.36 : 0.98) + tremor;
    followLiftY = chargePct * (isPutter ? -10 : -54) * scale;
    wristCock = chargePct * (isPutter ? 0.04 : 0.24);
  } else if (swingAgeSec < 0.72) {
    const t = swingAgeSec / 0.72;
    if (t < 0.2) {
      // Crisp downswing through impact
      const p = t / 0.2;
      swingAngle = (isPutter ? -0.34 : -1.04) * Math.sin(p * Math.PI * 0.5);
      followLiftY = (isPutter ? -14 : -58) * scale * p;
      wristCock = isPutter ? 0 : -0.18 * p;
    } else {
      // Smooth hold & return to address
      const p = (t - 0.2) / 0.8;
      const ease = 1 - Math.pow(1 - p, 2);
      swingAngle = (isPutter ? -0.34 : -1.04) * (1 - ease);
      followLiftY = (isPutter ? -14 : -58) * scale * (1 - ease);
      wristCock = isPutter ? 0 : -0.18 * (1 - ease);
    }
  } else if (isCasualCarry) {
    // Relaxed side carry while walking around
    swingAngle = crouching ? 0.34 : 0.22;
    followLiftY = (crouching ? 88 : 58) * scale;
  } else if (crouching) {
    swingAngle = 0.12;
    followLiftY = 26 * scale;
  }

  // Translucent motion-blur swoosh arcs during downswing
  if (swingAgeSec >= 0 && swingAgeSec < 0.24 && !isPutter) {
    const swooshT = swingAgeSec / 0.24;
    const alpha = Math.sin(swooshT * Math.PI) * 0.42;
    ctx.save();
    ctx.translate(w * 0.56, h * 0.86);
    for (let i = 0; i < 3; i++) {
      ctx.strokeStyle = i === 0 ? `rgba(254, 249, 195, ${alpha})` : `rgba(255, 255, 255, ${alpha * (0.65 - i * 0.18)})`;
      ctx.lineWidth = (18 - i * 5) * scale;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, (240 + i * 26) * scale, Math.PI * 0.72 - swooshT * 0.35, Math.PI * 1.18 - swooshT * 0.9, false);
      ctx.stroke();
    }
    ctx.restore();
  }

  const skinColor = getSkinTone(avatar.skin, avatar.skinColor);
  const sleeveColor =
    avatar.skin === 'dr_doom'
      ? '#15803d'
      : avatar.skin === 'pikachu'
      ? '#eab308'
      : avatar.skin && avatar.skin !== 'none'
      ? skinColor
      : avatar.outfitColor || '#1e40af';

  const pivotX = w * (isCasualCarry ? 0.84 : 0.78) + moveSwayX;
  const pivotY = h * 0.83 + idleSway + moveBob;

  ctx.save();
  ctx.translate(pivotX, pivotY + followLiftY);
  ctx.rotate(swingAngle);

  // Subtle power-tension rim glow at near-max charge
  if (chargePct > 0.88) {
    ctx.shadowColor = '#facc15';
    ctx.shadowBlur = 16 * ((chargePct - 0.88) / 0.12);
  }

  // Club shaft (graphite for woods, brushed steel for irons/wedges/putter)
  const shaftLength = isPutter ? 195 * scale : club.kind === 'wood' ? 245 * scale : 225 * scale;
  ctx.save();
  ctx.rotate(-0.52 + wristCock);

  // Grip
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.roundRect(-7 * scale, -34 * scale, 14 * scale, 64 * scale, 6 * scale);
  ctx.fill();
  // Grip ring accent
  ctx.fillStyle = club.color;
  ctx.fillRect(-6 * scale, -22 * scale, 12 * scale, 5 * scale);

  // Shaft
  ctx.fillStyle = club.kind === 'wood' ? '#1e293b' : '#cbd5e1';
  ctx.strokeStyle = 'rgba(15,23,42,0.7)';
  ctx.lineWidth = 1.5 * scale;
  ctx.beginPath();
  ctx.roundRect(-4 * scale, 26 * scale, 8 * scale, shaftLength, 3 * scale);
  ctx.fill();
  ctx.stroke();

  // Hosel + club head
  ctx.translate(0, 26 * scale + shaftLength);
  drawClubHead(ctx, club.kind, scale, club.color);
  ctx.restore();

  // Hands gripping the club
  drawSleeveAndGlove(ctx, -18 * scale, 12 * scale, -1, sleeveColor, skinColor, scale);
  drawSleeveAndGlove(ctx, 20 * scale, 24 * scale, 1, sleeveColor, skinColor, scale);

  ctx.restore();
}

export function drawFirstPersonGolfCartOverlay(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  opts: GolfCartOverlayOptions
): void {
  const { avatar, seat, steer, speedUnits, boosting, nowSec } = opts;
  const scale = Math.max(0.75, Math.min(1.25, Math.min(w, h) / 760));
  const mph = Math.round(Math.abs(speedUnits) * 1.15);
  const vibY = mph > 1 ? Math.sin(nowSec * (26 + mph * 0.6)) * Math.min(2.6, mph * 0.1) * scale : 0;

  // Windshield A-pillar corner struts framing the cart cabin
  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(42 * scale, 0);
  ctx.lineTo(14 * scale, h * 0.78);
  ctx.lineTo(0, h * 0.78);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(w, 0);
  ctx.lineTo(w - 42 * scale, 0);
  ctx.lineTo(w - 14 * scale, h * 0.78);
  ctx.lineTo(w, h * 0.78);
  ctx.closePath();
  ctx.fill();

  // Subtle top canopy edge bar
  ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.fillRect(0, 0, w, 14 * scale);
  ctx.restore();

  const skinColor = getSkinTone(avatar.skin, avatar.skinColor);
  const sleeveColor =
    avatar.skin === 'dr_doom'
      ? '#15803d'
      : avatar.skin === 'pikachu'
      ? '#eab308'
      : avatar.skin && avatar.skin !== 'none'
      ? skinColor
      : avatar.outfitColor || '#1e40af';

  if (seat === 'driver') {
    // Bottom dashboard console strip
    ctx.save();
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, h * 0.91 + vibY);
    ctx.quadraticCurveTo(w * 0.5, h * 0.84 + vibY, w, h * 0.91 + vibY);
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Digital MPH gauge centered on dash
    const gx = w * 0.5;
    const gy = h * 0.905 + vibY;
    ctx.fillStyle = '#020617';
    ctx.strokeStyle = boosting ? '#facc15' : 'rgba(56,189,248,0.45)';
    ctx.lineWidth = 2 * scale;
    ctx.beginPath();
    ctx.roundRect(gx - 58 * scale, gy - 20 * scale, 116 * scale, 38 * scale, 8 * scale);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = boosting ? '#fde047' : '#38bdf8';
    ctx.font = `bold ${Math.round(18 * scale)}px monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${mph} MPH`, gx, gy - (boosting ? 3 : 0) * scale);
    if (boosting) {
      ctx.fillStyle = '#facc15';
      ctx.font = `bold ${Math.round(8.5 * scale)}px sans-serif`;
      ctx.fillText('TURBO', gx, gy + 11 * scale);
    }

    // Steering wheel rotating with live steering angle
    const wx = w * 0.5;
    const wy = h * 0.89 + vibY;
    const wr = 112 * scale;
    ctx.translate(wx, wy);
    ctx.rotate(-steer * 1.25);

    // 3 spokes
    ctx.strokeStyle = '#1f2937';
    ctx.lineWidth = 14 * scale;
    ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const a = -Math.PI * 0.5 + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * wr, Math.sin(a) * wr);
      ctx.stroke();
    }

    // Outer wheel rim
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 24 * scale;
    ctx.beginPath();
    ctx.arc(0, 0, wr, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 4 * scale;
    ctx.beginPath();
    ctx.arc(0, 0, wr - 7 * scale, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();

    // Center horn cap
    ctx.fillStyle = '#10b981';
    ctx.beginPath();
    ctx.arc(0, 0, 26 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3 * scale;
    ctx.stroke();

    // Both sleeved hands gripping the wheel rim
    drawSleeveAndGlove(ctx, -wr * 0.92, -8 * scale, -1, sleeveColor, skinColor, scale * 0.92);
    drawSleeveAndGlove(ctx, wr * 0.92, -8 * scale, 1, sleeveColor, skinColor, scale * 0.92);
    ctx.restore();
  } else {
    // Shotgun passenger grab handle + speed badge
    ctx.save();
    ctx.strokeStyle = '#1f2937';
    ctx.lineWidth = 14 * scale;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(w * 0.62, h * 0.9 + vibY);
    ctx.lineTo(w * 0.66, h * 0.8 + vibY);
    ctx.lineTo(w * 0.86, h * 0.8 + vibY);
    ctx.lineTo(w * 0.9, h * 0.9 + vibY);
    ctx.stroke();

    ctx.fillStyle = 'rgba(2, 6, 23, 0.78)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = 1.5 * scale;
    ctx.beginPath();
    ctx.roundRect(w * 0.5 - 92 * scale, h * 0.89 - 18 * scale + vibY, 184 * scale, 34 * scale, 8 * scale);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#7dd3fc';
    ctx.font = `bold ${Math.round(12 * scale)}px monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`SHOTGUN · ${mph} MPH`, w * 0.5, h * 0.89 + vibY);
    ctx.restore();
  }
}
