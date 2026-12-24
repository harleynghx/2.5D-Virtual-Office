import { compilePixelGrid, type SpriteSurface } from './spriteCompiler';
import type { Direction } from '../types/avatar';

export type OfficePetPose = 'idle' | 'walk1' | 'walk2' | 'walk3' | 'walk4';
interface OfficePetSpriteSet {
  frames: Record<`${Direction}_${OfficePetPose}`, SpriteSurface>;
}
let spriteSet: OfficePetSpriteSet | null = null;

const sideGrid = [
  '.....DD.........D..',
  '....DBD........DYD.',
  '....DYD.......DYSSD',
  '...DYYD....DDDYSSSD',
  '...DYSD..DDBBDSSSD.',
  '..DYYYYDDYYBDSSSD..',
  '.DYYYYYYYYYDDSSD...',
  'DEYYYYYYYYSD.DSSD..',
  'DDYYYYYYYYYD.DSSD..',
  'DYYYYEDYYYYYDDSD...',
  '.DYYYDDYYYYSDDD....',
  '..DSYYYRRYSSSD.....',
  '..DSYYYRSSSBBD.....',
  '.DYSSSSSSYSSSD.....',
  '..DDYYYYYDSSBD.....',
  '...DSYYYDYSSSD.....',
  '..DSDSSSSDSSSD.....',
  '..DDDDDYYYSSD......',
  '.......DDDSDD......',
  '........DYYSD......',
  '.........DDD.......',
];

// Alter only the ear tips, tail and feet so the supplied side-view silhouette
// and the office's original pixel palette are consistent across the cycle.
const sideFrameChanges: Record<OfficePetPose, Partial<Record<number, string>>> = {
  idle: {},
  walk1: {
    0: '....DD...........D.',
    1: '...DBD..........DYD',
    2: '...DYD.........DYSD',
    3: '...DYYD....DDDYSSSD',
    15: '..DDSYYYDYSSSD.....',
    16: '.DSDDSSSSDSSSD.....',
    17: '.DDDDDDYYYSSD......',
    19: '.........DYYSD.....',
    20: '..........DDD......',
  },
  walk2: {
    0: '...................',
    1: '.....DD.........D..',
    2: '....DBD........DYD.',
    3: '...DYYD....DDDYSSSD',
    16: '...DDSSSSDSSSD.....',
    17: '...DDDDYYYSSD......',
    20: '.........DDD.......',
  },
  walk3: {
    0: '......DD.......D...',
    1: '.....DBD......DYD..',
    2: '....DYYD.....DYSSD.',
    3: '...DYYD....DDDYSSSD',
    16: '...DSDSSSDSSSD.....',
    17: '...DDDDYYYSSD......',
    19: '.......DYYSD.......',
    20: '........DDD........',
  },
  walk4: {
    0: '.....DD.........D..',
    1: '....DBD.......DDYD.',
    2: '....DYD......DYSSSD',
    16: '..DSDSSSSDSSSD.....',
    17: '..DDDDDYYYSSD......',
    19: '........DYYSD......',
  },
};

// Front-facing reference supplied by the user, reduced to the same grid as the profile.
const frontGrid = [
  'D..................',
  'DD.................',
  'DYD...........DDD..',
  '.SYD......DDYYDD...',
  '.DYYDDDDDDYYYSD....',
  '..DYYYYYYYSDD.....D',
  '..DYYYYYYYYS......D',
  '.DYEYYYEDYYSD...DYD',
  '.DYDYYYDDYYYB...YYD',
  '.RRYYYYYYRRYSDDYYYD',
  '.SSYDDYYYSYYSSYYYS.',
  '.DYYYYYYYYYYSSYYD..',
  '.BSYYYYYYYYYYSDYB..',
  '.DYYYYYYYYSYYSDSBD.',
  '.DYDYYYDYDYYYSDS...',
  '.DYDYYYDYDYYYSDD...',
  '..DYYYYYYYYYSS.....',
  '..DYYYYYBYYYSS.....',
  '..DDSSSSBYYSDD.....',
  '.DDYYDDDBYSDDD.....',
  '...DDDDDDDDD.......',
];

// Rear view shares the supplied front outline and tail, with the face hidden
// and the brown markings from the supplied profile visible on the back.
const rearGrid = [
  'D..................',
  'DD.................',
  'DYD...........DDD..',
  '.SYD......DDYYDD...',
  '.DYYDDDDDDYYYSD....',
  '..DYYYYYYYSDD.....D',
  '..DYYYYYYYYS......D',
  '.DYYYYYYYYYSD...DYD',
  '.DYYYYYYYYYYB...YYD',
  '.DYYYYYYYYYYSDDYYYD',
  '.DYYYYYYYYYYSSYYYS.',
  '.DYYYYYYYYYYSSYYD..',
  '.BSYBBBBBYYYYSDYB..',
  '.DYYYYYYYYSYYSDSBD.',
  '.DYSBBBBBYYYYSDS...',
  '.DYYYYYYYYYYSDD....',
  '..DYYYYYYYYYSS.....',
  '..DYYYYYBYYYSS.....',
  '..DDSSSSBYYSDD.....',
  '.DDYYDDDBYSDDD.....',
  '...DDDDDDDDD.......',
];

// Front and rear walk cycles alternate the left and right foot, as with the avatars.
const frontFrameChanges: Record<OfficePetPose, Partial<Record<number, string>>> = {
  idle: {},
  walk1: {
    18: '..DYYSSDBYYSDD.....',
    19: '.DDYYDDDBYSDD......',
    20: '..DDDD..DDDD.......',
  },
  walk2: {
    19: '..DDYDDDBYSDDD.....',
    20: '...DDD..DDDD.......',
  },
  walk3: {
    18: '..DDSSSSBYYSD......',
    19: '..DDYDDDBYYSDD.....',
    20: '...DDD..DDDDD......',
  },
  walk4: {
    19: '.DDYYDDDBYSDD......',
    20: '..DDDD..DDD........',
  },
};

function drawOfficePetFrame(dir: Direction, pose: OfficePetPose): SpriteSurface {
  const side = dir === 'left' || dir === 'right';
  const grid = side ? sideGrid : dir === 'up' ? rearGrid : frontGrid;
  const changes = side ? sideFrameChanges[pose] : frontFrameChanges[pose];
  const mirror = dir === 'right' || dir === 'up';

  return compilePixelGrid({
    palette: {
      D: '#253044',
      Y: '#fbe24e',
      S: '#e99422',
      R: '#ef5b68',
      B: '#916048',
      E: '#ffffff',
    },
    grid: grid.map((row, index) => {
      const pixels = changes[index] ?? row;
      return `.${mirror ? pixels.split('').reverse().join('') : pixels}.`;
    }),
  });
}

export function getOfficePetSpriteSet(): OfficePetSpriteSet {
  if (spriteSet) return spriteSet;
  const dirs: Direction[] = ['down', 'up', 'left', 'right'];
  const poses: OfficePetPose[] = ['idle', 'walk1', 'walk2', 'walk3', 'walk4'];
  const frames = {} as OfficePetSpriteSet['frames'];
  for (const dir of dirs) {
    for (const pose of poses) {
      frames[`${dir}_${pose}`] = drawOfficePetFrame(dir, pose);
    }
  }
  spriteSet = { frames };
  return spriteSet;
}
