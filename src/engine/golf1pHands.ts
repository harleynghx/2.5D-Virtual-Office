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
  ctx.roundRect(-22 * scale, -18 * scale, 44 * scale, 62 * scale, 10 * scale);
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

  if (inspecting) {
    // Relaxed side carry while walking around inspecting the course
    swingAngle = crouching ? 0.34 : 0.22;
    followLiftY = (crouching ? 88 : 58) * scale;
  } else if (chargePct > 0.01) {
    swingAngle = chargePct * (isPutter ? 0.34 : 0.88);
    followLiftY = chargePct * (isPutter ? -8 : -44) * scale;
  } else if (swingAgeSec < 0.72) {
    const t = swingAgeSec / 0.72;
    if (t < 0.2) {
      // Crisp downswing through impact
      const p = t / 0.2;
      swingAngle = (isPutter ? -0.32 : -0.95) * Math.sin(p * Math.PI * 0.5);
      followLiftY = (isPutter ? -12 : -52) * scale * p;
    } else {
      // Smooth hold & return to address
      const p = (t - 0.2) / 0.8;
      const ease = 1 - Math.pow(1 - p, 2);
      swingAngle = (isPutter ? -0.32 : -0.95) * (1 - ease);
      followLiftY = (isPutter ? -12 : -52) * scale * (1 - ease);
    }
  } else if (crouching) {
    swingAngle = 0.12;
    followLiftY = 26 * scale;
  }

  const skinColor = getSkinTone(avatar.skin, avatar.skinColor);
  const sleeveColor =
    avatar.skin === 'pikachu'
      ? '#eab308'
      : avatar.skin && avatar.skin !== 'none'
      ? skinColor
      : avatar.outfitColor || '#1e40af';

  const pivotX = w * (inspecting ? 0.72 : 0.62) + moveSwayX;
  const pivotY = h * 0.87 + idleSway + moveBob;

  ctx.save();
  ctx.translate(pivotX, pivotY + followLiftY);
  ctx.rotate(swingAngle);

  // Club shaft (graphite for woods, brushed steel for irons/wedges/putter)
  const shaftLength = isPutter ? 195 * scale : club.kind === 'wood' ? 245 * scale : 225 * scale;
  ctx.save();
  ctx.rotate(-0.34);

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
