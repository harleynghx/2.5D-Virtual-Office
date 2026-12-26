import type { Direction } from '../types/avatar';
import type { WeaponId } from '../types/realtime';
import { WEAPON_SPECS } from './combat';
import { compilePixelGrid, type PixelGridSpec, type SpriteSurface } from './spriteCompiler';

interface WeaponSpriteDef {
  spec: PixelGridSpec;
  pivotX: number;
  pivotY: number;
  tipDist: number;
  muzzleColor?: string;
}

// All 16 procedural 16×16 held-weapon sprites point toward +X (right) with grip near pivot.
const WEAPON_GRID_DEFS: Record<WeaponId, WeaponSpriteDef> = {
  fists: {
    pivotX: 4,
    pivotY: 8,
    tipDist: 10,
    spec: {
      palette: {
        o: '#0f172a',
        w: '#f8fafc',
        s: '#cbd5e1',
        g: '#f59e0b',
        k: '#fde047',
        r: '#ef4444',
      },
      grid: [
        '................',
        '................',
        '................',
        '................',
        '......ooooo.....',
        '.....oggggko....',
        '....owrgggkko...',
        '...owwrgggkko...',
        '...owwrggggko...',
        '...owwrgggsso...',
        '....owrggggo....',
        '.....oooooo.....',
        '................',
        '................',
        '................',
        '................',
      ],
    },
  },
  saber_red: {
    pivotX: 3,
    pivotY: 8,
    tipDist: 13,
    muzzleColor: '#fca5a5',
    spec: {
      palette: {
        d: '#1e293b',
        s: '#94a3b8',
        k: '#0f172a',
        r: '#ef4444',
        g: '#fca5a5',
        w: '#ffffff',
      },
      grid: [
        '................',
        '................',
        '................',
        '................',
        '................',
        '................',
        '.....gggggggggg.',
        '.kdsdrrrrrrrrrrg',
        '.kdsdwwwwwwwwwwg',
        '.kdsdrrrrrrrrrrg',
        '.....gggggggggg.',
        '................',
        '................',
        '................',
        '................',
        '................',
      ],
    },
  },
  saber_blue: {
    pivotX: 3,
    pivotY: 8,
    tipDist: 13,
    muzzleColor: '#bae6fd',
    spec: {
      palette: {
        d: '#334155',
        s: '#e2e8f0',
        k: '#0f172a',
        b: '#0ea5e9',
        g: '#bae6fd',
        w: '#ffffff',
      },
      grid: [
        '................',
        '................',
        '................',
        '................',
        '................',
        '................',
        '.....gggggggggg.',
        '.kdsdbbbbbbbbbbg',
        '.kdsdwwwwwwwwwwg',
        '.kdsdbbbbbbbbbbg',
        '.....gggggggggg.',
        '................',
        '................',
        '................',
        '................',
        '................',
      ],
    },
  },
  saber_green: {
    pivotX: 3,
    pivotY: 8,
    tipDist: 12,
    muzzleColor: '#bbf7d0',
    spec: {
      palette: {
        d: '#334155',
        s: '#cbd5e1',
        k: '#0f172a',
        e: '#22c55e',
        g: '#bbf7d0',
        w: '#ffffff',
      },
      grid: [
        '................',
        '................',
        '................',
        '................',
        '................',
        '................',
        '.....ggggggggg..',
        '.kdsdeeeeeeeeeg.',
        '.kdsdwwwwwwwwwg.',
        '.kdsdeeeeeeeeeg.',
        '.....ggggggggg..',
        '................',
        '................',
        '................',
        '................',
        '................',
      ],
    },
  },
  hulk_smash: {
    pivotX: 4,
    pivotY: 8,
    tipDist: 12,
    spec: {
      palette: {
        o: '#052e16',
        d: '#15803d',
        g: '#22c55e',
        h: '#4ade80',
        l: '#86efac',
      },
      grid: [
        '................',
        '................',
        '......ooooo.....',
        '....oohhhhhoo...',
        '...ohgglglggo...',
        '..odggglglgggo..',
        '..odgggggggggo..',
        '..odgggggggglo..',
        '..odgggggggglo..',
        '..odgggdgdgggo..',
        '..odgggdgdggo...',
        '...odddddddo....',
        '....ooooooo.....',
        '................',
        '................',
        '................',
      ],
    },
  },
  blaster: {
    pivotX: 4,
    pivotY: 9,
    tipDist: 12,
    muzzleColor: '#ef4444',
    spec: {
      palette: {
        k: '#0f172a',
        d: '#1e293b',
        s: '#64748b',
        l: '#cbd5e1',
        r: '#ef4444',
      },
      grid: [
        '................',
        '................',
        '................',
        '................',
        '......sssss.....',
        '....kddddddddk..',
        '..kkdsssssslldk.',
        '..kdddddddddddr.',
        '..kkdkdkdkdkddk.',
        '...kdk..kkk.....',
        '...kdk..........',
        '...kkk..........',
        '................',
        '................',
        '................',
        '................',
      ],
    },
  },
  cap_shield: {
    pivotX: 8,
    pivotY: 8,
    tipDist: 8,
    spec: {
      palette: {
        o: '#0f172a',
        r: '#dc2626',
        w: '#f8fafc',
        b: '#2563eb',
        s: '#93c5fd',
      },
      grid: [
        '................',
        '................',
        '.....oooooo.....',
        '...oorrrrrroo...',
        '..orrrwwwwrrro..',
        '..orwwrrrrwwro..',
        '.orwrrbbbbwrwro.',
        '.orwrrbwwbrwwro.',
        '.orwrrbsbbrwwro.',
        '.orwrrbbbbwrwro.',
        '..orwwrrrrwwro..',
        '..orrrwwwwrrro..',
        '...oorrrrrroo...',
        '.....oooooo.....',
        '................',
        '................',
      ],
    },
  },
  batarang: {
    pivotX: 5,
    pivotY: 8,
    tipDist: 10,
    muzzleColor: '#fde047',
    spec: {
      palette: {
        o: '#020617',
        d: '#0f172a',
        s: '#334155',
        g: '#facc15',
        l: '#fef08a',
      },
      grid: [
        '................',
        '................',
        '................',
        '..........gg....',
        '........ggdg....',
        '......ggdsdg....',
        '....ggddssdg....',
        '...gllddddgg....',
        '...gllddddgg....',
        '....ggddssdg....',
        '......ggdsdg....',
        '........ggdg....',
        '..........gg....',
        '................',
        '................',
        '................',
      ],
    },
  },
  web_shooter: {
    pivotX: 4,
    pivotY: 8,
    tipDist: 10,
    muzzleColor: '#f8fafc',
    spec: {
      palette: {
        o: '#0f172a',
        r: '#dc2626',
        s: '#94a3b8',
        w: '#f8fafc',
        c: '#cbd5e1',
      },
      grid: [
        '................',
        '................',
        '................',
        '................',
        '................',
        '....oooosooo....',
        '...orrssscwwo...',
        '...orrssscwww...',
        '...orrssscwww...',
        '...orrssscwwo...',
        '....oooosooo....',
        '................',
        '................',
        '................',
        '................',
        '................',
      ],
    },
  },
  bubble_wand: {
    pivotX: 3,
    pivotY: 8,
    tipDist: 12,
    muzzleColor: '#67e8f9',
    spec: {
      palette: {
        t: '#0891b2',
        c: '#22d3ee',
        p: '#ec4899',
        m: '#f9a8d4',
        b: '#cffafe',
        w: '#ffffff',
      },
      grid: [
        '................',
        '................',
        '................',
        '................',
        '..........pppp..',
        '.........pmbbmp.',
        '.........pbwwbp.',
        '..ttttttcpbbbbp.',
        '..tccccccpmbbmp.',
        '..........pppp..',
        '................',
        '................',
        '................',
        '................',
        '................',
        '................',
      ],
    },
  },
  star_smash: {
    pivotX: 3,
    pivotY: 8,
    tipDist: 12,
    muzzleColor: '#f9a8d4',
    spec: {
      palette: {
        o: '#500724',
        w: '#78350f',
        h: '#a16207',
        p: '#f472b6',
        l: '#fbcfe8',
        y: '#fde047',
      },
      grid: [
        '................',
        '................',
        '................',
        '..........oo....',
        '.........oppo...',
        '........opyppo..',
        '...oo...oplppo..',
        '..owwoooopypppo.',
        '..ohhhhhhpyllpo.',
        '..owwoooopypppo.',
        '...oo...oplppo..',
        '........opyppo..',
        '.........oppo...',
        '..........oo....',
        '................',
        '................',
      ],
    },
  },
  pixel_sword: {
    pivotX: 3,
    pivotY: 8,
    tipDist: 13,
    muzzleColor: '#38bdf8',
    spec: {
      palette: {
        o: '#0f172a',
        h: '#78350f',
        g: '#facc15',
        y: '#fef08a',
        s: '#94a3b8',
        l: '#e2e8f0',
        c: '#38bdf8',
        w: '#ffffff',
      },
      grid: [
        '................',
        '................',
        '................',
        '................',
        '.....gg.........',
        '.....gy.........',
        '.....gooooooooo.',
        '.ghhhgllllllllw.',
        '.gyhhgwwwwwcwwo.',
        '.ghhhgssssssss..',
        '.....goooooooo..',
        '.....gy.........',
        '.....gg.........',
        '................',
        '................',
        '................',
      ],
    },
  },
  shuriken: {
    pivotX: 8,
    pivotY: 8,
    tipDist: 8,
    muzzleColor: '#22d3ee',
    spec: {
      palette: {
        o: '#0f172a',
        d: '#1e293b',
        s: '#64748b',
        c: '#22d3ee',
        l: '#a5f3fc',
        w: '#ffffff',
      },
      grid: [
        '................',
        '................',
        '.......oc.......',
        '......oslo......',
        '......oswo......',
        '.....odsldo.....',
        '..ooooddddoooo..',
        '.clssddwwddsslc.',
        '.owwdddwwdddwwl.',
        '..oooosddssooo..',
        '.....odsldo.....',
        '......oswo......',
        '......oslo......',
        '.......oc.......',
        '................',
        '................',
      ],
    },
  },
  arcane_staff: {
    pivotX: 3,
    pivotY: 8,
    tipDist: 13,
    muzzleColor: '#e9d5ff',
    spec: {
      palette: {
        h: '#451a03',
        b: '#78350f',
        g: '#f59e0b',
        v: '#7e22ce',
        p: '#a855f7',
        l: '#e9d5ff',
        w: '#ffffff',
      },
      grid: [
        '................',
        '................',
        '................',
        '................',
        '..........gg....',
        '.........gllg...',
        '........gvpwvg..',
        '.hbhbhbggpwwpg..',
        '.bhbhbhggpvplg..',
        '........gvpwvg..',
        '.........gllg...',
        '..........gg....',
        '................',
        '................',
        '................',
        '................',
      ],
    },
  },
  pixel_bow: {
    pivotX: 6,
    pivotY: 8,
    tipDist: 11,
    muzzleColor: '#4ade80',
    spec: {
      palette: {
        h: '#78350f',
        b: '#a16207',
        e: '#22c55e',
        l: '#bbf7d0',
        s: '#e2e8f0',
        w: '#ffffff',
      },
      grid: [
        '................',
        '................',
        '.....bh.........',
        '....s.bh........',
        '....s..eh.......',
        '....s...bh......',
        '....s...eh......',
        '..lsssbbbbbblew.',
        '..lsssbbbbbbllw.',
        '....s...eh......',
        '....s...bh......',
        '....s..eh.......',
        '....s.bh........',
        '.....bh.........',
        '................',
        '................',
      ],
    },
  },
  plasma_hammer: {
    pivotX: 3,
    pivotY: 8,
    tipDist: 12,
    muzzleColor: '#fde047',
    spec: {
      palette: {
        o: '#0f172a',
        d: '#1e293b',
        s: '#64748b',
        l: '#cbd5e1',
        c: '#38bdf8',
        y: '#fde047',
        w: '#ffffff',
      },
      grid: [
        '................',
        '................',
        '........oooooo..',
        '.......oscllcso.',
        '.......odcyyydo.',
        '.......oscywyso.',
        '.......odcllcdo.',
        '.osdsdsosdsdsso.',
        '.osdsdsosdsdsso.',
        '.......odcllcdo.',
        '.......oscywyso.',
        '.......odcyyydo.',
        '.......oscllcso.',
        '........oooooo..',
        '................',
        '................',
      ],
    },
  },
};

const weaponSpriteCache = new Map<WeaponId, SpriteSurface>();

export function getWeaponSprite(weaponId: WeaponId): SpriteSurface {
  const cached = weaponSpriteCache.get(weaponId);
  if (cached) return cached;
  const def = WEAPON_GRID_DEFS[weaponId] ?? WEAPON_GRID_DEFS.fists;
  const surface = compilePixelGrid(def.spec);
  weaponSpriteCache.set(weaponId, surface);
  return surface;
}

export interface DrawHeldWeaponOptions {
  weaponId: WeaponId;
  x: number;
  y: number;
  aimAngle: number;
  dir: Direction;
  now: number;
  attackStartedAt: number;
  attackAngle: number;
  attackCombo: 0 | 1;
  capShieldAirborne?: boolean;
  scale?: number;
}

function easeOutCubic(t: number): number {
  const inv = 1 - Math.max(0, Math.min(1, t));
  return 1 - inv * inv * inv;
}

export function drawHeldWeapon(
  ctx: CanvasRenderingContext2D,
  opts: DrawHeldWeaponOptions
): void {
  const {
    weaponId,
    x,
    y,
    aimAngle,
    now,
    attackStartedAt,
    attackAngle,
    attackCombo,
    capShieldAirborne = false,
    scale = 1.55,
  } = opts;

  if (weaponId === 'cap_shield' && capShieldAirborne) return;

  const weapon = WEAPON_SPECS[weaponId] ?? WEAPON_SPECS.fists;
  const def = WEAPON_GRID_DEFS[weaponId] ?? WEAPON_GRID_DEFS.fists;
  const sprite = getWeaponSprite(weaponId);

  const isRanged = weapon.kind === 'projectile' || weapon.kind === 'boomerang';
  const comboSign = attackCombo === 1 ? -1 : 1;
  const totalMs = weapon.windupMs + weapon.activeMs + weapon.recoverMs;
  const elapsed = attackStartedAt > 0 ? now - attackStartedAt : Infinity;
  const inAnim = elapsed >= 0 && elapsed < totalMs;

  let drawAngle = aimAngle;
  let offsetX = 0;
  let offsetY = 0;
  let showMuzzle = false;
  let muzzleAlpha = 0;
  let showCharge = false;
  let chargeAlpha = 0;

  if (inAnim) {
    drawAngle = attackAngle;
    const cosA = Math.cos(attackAngle);
    const sinA = Math.sin(attackAngle);
    const halfSweep = Math.min(1.35, (weapon.arcRad ?? Math.PI * 0.8) * 0.52);

    if (elapsed < weapon.windupMs) {
      const p = weapon.windupMs > 0 ? easeOutCubic(elapsed / weapon.windupMs) : 1;
      if (isRanged) {
        offsetX = -cosA * 3.5 * p;
        offsetY = -sinA * 3.5 * p;
        showCharge =
          weaponId === 'arcane_staff' ||
          weaponId === 'pixel_bow' ||
          weaponId === 'bubble_wand';
        chargeAlpha = 0.35 + 0.55 * p;
      } else {
        drawAngle = attackAngle - comboSign * 0.95 * p;
        offsetX = -cosA * 3 * p;
        offsetY = -sinA * 3 * p;
        showCharge = weaponId === 'plasma_hammer' || weaponId === 'star_smash';
        chargeAlpha = 0.3 + 0.5 * p;
      }
    } else if (elapsed < weapon.windupMs + weapon.activeMs) {
      const p =
        weapon.activeMs > 0
          ? Math.max(0, Math.min(1, (elapsed - weapon.windupMs) / weapon.activeMs))
          : 1;
      if (isRanged) {
        const kick = (1 - p) * 4;
        offsetX = -cosA * kick;
        offsetY = -sinA * kick;
        showMuzzle = true;
        muzzleAlpha = 1 - p;
      } else if (weapon.kind === 'melee_aoe') {
        drawAngle = attackAngle - comboSign * (0.95 - easeOutCubic(p) * 2.1);
        offsetX = cosA * 6 * easeOutCubic(p);
        offsetY = sinA * 6 * easeOutCubic(p);
      } else {
        const swing = easeOutCubic(p);
        drawAngle = attackAngle + comboSign * (-0.95 + (0.95 + halfSweep) * swing);
        offsetX = cosA * 5.5 * swing;
        offsetY = sinA * 5.5 * swing;
      }
    } else {
      const p =
        weapon.recoverMs > 0
          ? easeOutCubic((elapsed - weapon.windupMs - weapon.activeMs) / weapon.recoverMs)
          : 1;
      if (isRanged) {
        drawAngle = attackAngle;
      } else if (weapon.kind === 'melee_aoe') {
        drawAngle = attackAngle + comboSign * 1.15 * (1 - p);
        offsetX = cosA * 6 * (1 - p);
        offsetY = sinA * 6 * (1 - p);
      } else {
        drawAngle = attackAngle + comboSign * halfSweep * (1 - p);
        offsetX = cosA * 5.5 * (1 - p);
        offsetY = sinA * 5.5 * (1 - p);
      }
    }
  } else {
    // Gentle ready bob when idle
    offsetY = Math.sin(now * 0.0055) * 1.2;
  }

  // Anchor at torso/hand pivot orbiting slightly toward the active aim angle
  const anchorAngle = inAnim ? attackAngle : aimAngle;
  const handRadius = weaponId === 'cap_shield' ? 9 : 11;
  const handX = x + Math.cos(anchorAngle) * handRadius + offsetX;
  const handY = y - 14 + Math.sin(anchorAngle) * 6 + offsetY;

  const facingLeft = Math.cos(drawAngle) < 0;

  ctx.save();
  ctx.translate(handX, handY);
  ctx.rotate(drawAngle);
  if (facingLeft && weaponId !== 'cap_shield' && weaponId !== 'shuriken') {
    ctx.scale(1, -1);
  }
  ctx.imageSmoothingEnabled = false;
  const drawW = 16 * scale;
  const drawH = 16 * scale;
  ctx.drawImage(
    sprite as CanvasImageSource,
    -def.pivotX * scale,
    -def.pivotY * scale,
    drawW,
    drawH
  );

  // Tip charge glint during windup
  if (showCharge) {
    const tipX = (def.tipDist - def.pivotX) * scale;
    const tipY = (8 - def.pivotY) * scale;
    ctx.globalAlpha = chargeAlpha;
    ctx.fillStyle = def.muzzleColor ?? weapon.glow;
    ctx.beginPath();
    ctx.arc(tipX, tipY, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(tipX, tipY, 2.1, 0, Math.PI * 2);
    ctx.fill();
  }

  // Ranged muzzle glow burst on active release
  if (showMuzzle) {
    const tipX = (def.tipDist - def.pivotX) * scale + 2;
    const tipY = (8 - def.pivotY) * scale;
    ctx.globalAlpha = muzzleAlpha * 0.72;
    ctx.fillStyle = def.muzzleColor ?? weapon.glow;
    ctx.beginPath();
    ctx.arc(tipX, tipY, 6 + (1 - muzzleAlpha) * 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = muzzleAlpha;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(tipX, tipY, 2.8, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}
