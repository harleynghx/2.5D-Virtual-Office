import {
  compilePixelGrid,
  createSurface,
  get2DContext,
  type SpriteSurface,
} from './spriteCompiler';
import type { CompanionPetSpecies, Direction } from '../types/avatar';

export type CompanionPetPose =
  | 'idle'
  | 'walk1'
  | 'walk2'
  | 'walk3'
  | 'walk4'
  | 'sleep'
  | 'hop'
  | 'cheer';

export interface CompanionPetSpriteSet {
  frames: Record<`${Direction}_${CompanionPetPose}`, SpriteSurface>;
}

type PetSpecies = Exclude<CompanionPetSpecies, 'none'>;

type RowDiff = Partial<Record<number, string>>;

interface PetSpeciesArt {
  palette: Record<string, string>;
  front: string[];
  rear: string[];
  side: string[];
  /** Shift sprite vertically by N pixels (negative = up) before applying pose diffs */
  poseShift?: Partial<Record<CompanionPetPose, number>>;
  frontDiffs: Partial<Record<CompanionPetPose, RowDiff>>;
  rearDiffs?: Partial<Record<CompanionPetPose, RowDiff>>;
  sideDiffs: Partial<Record<CompanionPetPose, RowDiff>>;
}

const DIRS: readonly Direction[] = ['down', 'up', 'left', 'right'];
const POSES: readonly CompanionPetPose[] = [
  'idle',
  'walk1',
  'walk2',
  'walk3',
  'walk4',
  'sleep',
  'hop',
  'cheer',
];

const PET_ART: Record<PetSpecies, PetSpeciesArt> = {
  // ---------------------------------------------------------------------------
  // 1. VOLT MOUSE — perky electric yellow mouse with black-tipped ears & bolt tail
  // ---------------------------------------------------------------------------
  volt_mouse: {
    palette: {
      D: '#24293d', // dark outline
      K: '#2f3548', // ear tips / pupils
      Y: '#fbe047', // bright electric yellow
      S: '#e59d24', // warm amber shading
      R: '#ef5366', // rosy cheek pouches
      B: '#85583a', // brown back stripes
      E: '#ffffff', // eye specular highlight
    },
    front: [
      '..DD..........DD....', // 0
      '.DKKD........DKKD...', // 1
      '.DKYD........DYKD...', // 2
      '..DYYD......DYYD..DD', // 3
      '..DYYDDDDDDDDYYD.DYD', // 4
      '...DYYYYYYYYYYD.DYSD', // 5
      '..DYYYYYYYYYYYYDYYD.', // 6
      '..DYYEKYDDYEKYYDD...', // 7
      '..DYYKKYDDYKKYYD....', // 8
      '.DRRYYYYDDYYYYRRD...', // 9
      '..DYYYYYYYYYYYYD.DD.', // 10
      '..DYSYYYYYYYYSYDDYD.', // 11
      '...DYYYYYYYYYYDYSD..', // 12
      '..DYSYYYYYYYYSSYD...', // 13
      '..DYSDYYYYYYDSYD....', // 14
      '..DDYYYYYYYYYYDD....', // 15
      '...DSYYYYYYYYSB.....', // 16
      '...DDYYDDDDYYDD.....', // 17
      '...DYYD....DYYD.....', // 18
      '....DD......DD......', // 19
    ],
    rear: [
      '..DD..........DD....', // 0
      '.DKKD........DKKD...', // 1
      '.DKYD........DYKD...', // 2
      '..DYYD......DYYD..DD', // 3
      '..DYYDDDDDDDDYYD.DYD', // 4
      '...DYYYYYYYYYYD.DYSD', // 5
      '..DYYYYYYYYYYYYDYYD.', // 6
      '..DYYYYYYYYYYYYDD...', // 7
      '..DYYYYYYYYYYYYD....', // 8
      '..DYSYYYYYYYYSYD....', // 9
      '..DYYYYYYYYYYYYD.DD.', // 10
      '..DYBBBBBBBBBBYDDYD.', // 11
      '...DYYYYYYYYYYDYSD..', // 12
      '..DYBBBBBBBBBBYYD...', // 13
      '..DYSDYYYYYYDSYD....', // 14
      '..DDYYYYYYYYYYDD....', // 15
      '...DSYYBBBBYYSB.....', // 16
      '...DDYYDDDDYYDD.....', // 17
      '...DYYD....DYYD.....', // 18
      '....DD......DD......', // 19
    ],
    side: [
      '.....DD.............', // 0
      '....DKKD........DDD.', // 1
      '....DKYD.......DYSD.', // 2
      '....DYYD......DYSSD.', // 3
      '...DYYDDDD...DYSSD..', // 4
      '..DYYYYYYYD.DYSSD...', // 5
      '.DYYYYYYYYYDDSSD....', // 6
      '.DYEKYYYYYSDDYSD....', // 7
      '.DYKKYYYYYYD.DDD....', // 8
      'DYYYRYYYYYYSD.......', // 9
      '.DYYYYYYYYYYSB......', // 10
      '..DSYBBBYYYYBBD.....', // 11
      '..DYYYYYYBYYYSB.....', // 12
      '..DYYYYYYYYYYSD.....', // 13
      '..DSYDSYYYYYSBD.....', // 14
      '...DDYYYYYYYSSD.....', // 15
      '...DSYSSSSSSYSD.....', // 16
      '...DDYYDDDDYYDD.....', // 17
      '...DYYD....DYYD.....', // 18
      '....DD......DD......', // 19
    ],
    poseShift: { hop: -2, cheer: -1, sleep: 1 },
    frontDiffs: {
      walk1: {
        17: '...DDYYDDDDYYSD.....',
        18: '..DYYD......DYYD....',
        19: '...DD........DD.....',
      },
      walk2: {
        17: '...DDYYDDDDYYDD.....',
        18: '....DYYD...DYYD.....',
        19: '.....DD.....DD......',
      },
      walk3: {
        17: '...DSYYDDDDYYDD.....',
        18: '...DYYD...DYYD......',
        19: '....DD.....DD.......',
      },
      walk4: {
        17: '...DDYYDDDDYYDD.....',
        18: '...DYYD....DYYD.....',
        19: '....DD......DD......',
      },
      sleep: {
        0: '....................',
        1: '....................',
        2: '..DD..........DD....',
        3: '.DKKD........DKKD...',
        4: '.DYYDDDDDDDDDDYYD...',
        7: '..DYYDDYYYYDDYYDD...',
        8: '..DYYYYYYYYYYYYD....',
        17: '...DYYYYYYYYYYD.....',
        18: '....DDDDDDDDDD......',
        19: '....................',
      },
      hop: {
        0: '.DD............DD...',
        1: 'DKKD..........DKKD..',
        2: 'DKYD..........DYKD..',
        17: '...DDYYD..DYYDD.....',
        18: '....DDD....DDD......',
        19: '....................',
      },
      cheer: {
        0: '.DD............DD...',
        1: 'DKKD..........DKKD..',
        2: 'DKYD..........DYKD..',
        7: '..DYEKYDDYEKYYDD....',
        8: '..DYYKKDDKKYYDD.....',
        9: 'DRRYYYYDDYYYYRRDD...',
        10: 'DYYDYYYYYYYYDYYD.DD.',
        11: '.DDYYYYYYYYYYDD.DYD.',
        17: '...DDYYDDDDYYDD.....',
        18: '..DYYD......DYYD....',
        19: '...DD........DD.....',
      },
    },
    rearDiffs: {
      walk1: {
        17: '...DDYYDDDDYYSD.....',
        18: '..DYYD......DYYD....',
        19: '...DD........DD.....',
      },
      walk3: {
        17: '...DSYYDDDDYYDD.....',
        18: '...DYYD...DYYD......',
        19: '....DD.....DD.......',
      },
      sleep: {
        0: '....................',
        1: '....................',
        2: '..DD..........DD....',
        3: '.DKKD........DKKD...',
        4: '.DYYDDDDDDDDDDYYD...',
        17: '...DYYYYYYYYYYD.....',
        18: '....DDDDDDDDDD......',
        19: '....................',
      },
      hop: {
        0: '.DD............DD...',
        1: 'DKKD..........DKKD..',
        2: 'DKYD..........DYKD..',
        17: '...DDYYD..DYYDD.....',
        18: '....DDD....DDD......',
        19: '....................',
      },
      cheer: {
        0: '.DD............DD...',
        1: 'DKKD..........DKKD..',
        2: 'DKYD..........DYKD..',
        10: 'DYYDYYYYYYYYDYYD.DD.',
        11: '.DDYYYYYYYYYYDD.DYD.',
      },
    },
    sideDiffs: {
      walk1: {
        17: '..DDDYYDDDDYYDDD....',
        18: '..DYYD......DYYD....',
        19: '...DD........DD.....',
      },
      walk2: {
        17: '...DDYYDDDDYYDD.....',
        18: '....DYYD..DYYD......',
        19: '.....DD....DD.......',
      },
      walk3: {
        17: '...DDYYDDDDYYDD.....',
        18: '...DYYD..DYYD.......',
        19: '....DD....DD........',
      },
      walk4: {
        18: '...DYYD....DYYD.....',
        19: '....DD......DD......',
      },
      sleep: {
        0: '....................',
        1: '....DDD.............',
        2: '...DKKD.........DD..',
        3: '...DYYD........DYSD.',
        7: '.DYYYDDYYYYSDDYSD...',
        8: '.DYYYYYYYYYD.DDD....',
        17: '...DYYYYYYYYYSD.....',
        18: '....DDDDDDDDDD......',
        19: '....................',
      },
      hop: {
        0: '....DD..........DD..',
        1: '...DKKD........DYSD.',
        2: '...DKYD.......DYSSD.',
        17: '...DDYYD..DYYDD.....',
        18: '....DDD....DDD......',
        19: '....................',
      },
      cheer: {
        0: '....DD..........DD..',
        1: '...DKKD........DYSD.',
        10: 'DYYYYYYYYYYYSB......',
        11: 'DYYDYYBBBYYYYBBD....',
        17: '...DDYYDDDDYYDD.....',
        18: '..DYYD......DYYD....',
        19: '...DD........DD.....',
      },
    },
  },

  // ---------------------------------------------------------------------------
  // 2. EMBER LIZARD — warm orange fire lizard with cream belly & glowing flame tail
  // ---------------------------------------------------------------------------
  ember_lizard: {
    palette: {
      D: '#2c202a', // warm dark outline
      O: '#fb923c', // bright flame orange
      S: '#d95d1e', // deep ember orange shade
      C: '#fde68a', // cream belly & chin
      K: '#1f2937', // eyes
      E: '#ffffff', // eye specular highlight
      R: '#ef4444', // outer flame red
      Y: '#fef08a', // inner flame gold
    },
    front: [
      '....................', // 0
      '.......DDDDDD.......', // 1
      '.....DDOOOOOODD.....', // 2
      '....DOOOOOOOOOOD....', // 3
      '...DOOOOOOOOOOOOD...', // 4
      '...DOOEKOOOKEOOOD...', // 5
      '...DOOKKOOOOKKOOD...', // 6
      '...DOOOSSOOSSOOOD...', // 7
      '....DOOOOOOOOOOD..DD', // 8
      '.....DDCCCCCCDD..DRD', // 9
      '...DDOOCCCCCCOOODRYD', // 10
      '..DOODOOCCCCOODODROD', // 11
      '..DDSDOOCCCCOODSDRD.', // 12
      '...DDDOOCCCCOODD.DD.', // 13
      '....DOOOCCCCOOODSD..', // 14
      '....DSOOCCCCOOSOD...', // 15
      '....DDOOSSSSOODD....', // 16
      '...DOOODDDDDDOOOD...', // 17
      '...DOOOD....DOOOD...', // 18
      '....DDD......DDD....', // 19
    ],
    rear: [
      '....................', // 0
      '.......DDDDDD.......', // 1
      '.....DDOOOOOODD.....', // 2
      '....DOOOOOOOOOOD....', // 3
      '...DOOOOOOOOOOOOD...', // 4
      '...DOOOOOOOOOOOOD...', // 5
      '...DOOSSSSSSSOOOD...', // 6
      '...DOOOOOOOOOOOOD...', // 7
      '....DOOOOOOOOOOD..DD', // 8
      '.....DDOOOOOODD..DRD', // 9
      '...DDOOSSSSSSOOODRYD', // 10
      '..DOODOOOOOOODODROD.', // 11
      '..DDSDOSSSSOSDSDRD..', // 12
      '...DDDOOOOOOODD.DD..', // 13
      '....DOOSSSSOOODSD...', // 14
      '....DSOOOOOOOSOD....', // 15
      '....DDOOSSSSOODD....', // 16
      '...DOOODDDDDDOOOD...', // 17
      '...DOOOD....DOOOD...', // 18
      '....DDD......DDD....', // 19
    ],
    side: [
      '....................', // 0
      '.....DDDDDD.........', // 1
      '...DDOOOOOODD.......', // 2
      '..DOOOOOOOOOOD......', // 3
      '.DOOOOOOOOOOOOD..DD.', // 4
      '.DOEKOOOOOOOOOD.DRD.', // 5
      '.DOKKOOOOOOOOOD.RYRD', // 6
      'DOOOSOOOOOOOOOD.RYOD', // 7
      '.DOOOOOOOSSSOOD.DROD', // 8
      '..DDCCCOOOOODD...DD.', // 9
      '...DDCCOOSOOOD..DSD.', // 10
      '...DOOCCOOOOOD..DSD.', // 11
      '..DDOOCCOOOOSD..DSD.', // 12
      '...DSOCCOOOOOD.DSOD.', // 13
      '....DOOCCOOOODDSOD..', // 14
      '....DOOOCOOOSOOOD...', // 15
      '....DDSSSSSSSOOD....', // 16
      '...DOOODDDDDDOOOD...', // 17
      '...DOOOD....DOOOD...', // 18
      '....DDD......DDD....', // 19
    ],
    poseShift: { hop: -2, cheer: -1, sleep: 1 },
    frontDiffs: {
      walk1: {
        17: '..DOOOODDDDDDOOOD...',
        18: '..DOOOD......DOOOD..',
        19: '...DDD........DDD...',
      },
      walk2: {
        18: '....DOOOD..DOOOD....',
        19: '.....DDD....DDD.....',
      },
      walk3: {
        17: '...DOOODDDDDDOOOOD..',
        18: '...DOOOD....DOOOD...',
        19: '....DDD......DDD....',
      },
      walk4: {
        18: '...DOOOD....DOOOD...',
        19: '....DDD......DDD....',
      },
      sleep: {
        5: '...DOODDOOODDOOOD...',
        6: '...DOOOOOOOOOOOOD...',
        8: '....DOOOOOOOOOOD...D',
        9: '.....DDCCCCCCDD..DRD',
        10: '...DDOOCCCCCCOOODRYD',
        17: '....DOOOOOOOOOOD....',
        18: '.....DDDDDDDDDD.....',
        19: '....................',
      },
      hop: {
        8: '....DOOOOOOOOOOD.DRD',
        9: '.....DDCCCCCCDD.DRYD',
        10: '...DDOOCCCCCCOOOROYD',
        17: '....DOOD....DOOD....',
        18: '.....DD......DD.....',
        19: '....................',
      },
      cheer: {
        7: '...DOOOEKOEKOEOOD...',
        8: '..DDOOOOOOOOOOOD..RD',
        9: '.DOODDDCCCCCCDD..RYD',
        10: '.DDSDOOCCCCCCOOODRYD',
        11: '..DDDOOCCCCCCOOODROD',
        17: '...DOOODDDDDDOOOD...',
        18: '..DOOOD......DOOOD..',
        19: '...DDD........DDD...',
      },
    },
    rearDiffs: {
      walk1: {
        17: '..DOOOODDDDDDOOOD...',
        18: '..DOOOD......DOOOD..',
        19: '...DDD........DDD...',
      },
      sleep: {
        17: '....DOOOOOOOOOOD....',
        18: '.....DDDDDDDDDD.....',
        19: '....................',
      },
      hop: {
        17: '....DOOD....DOOD....',
        18: '.....DD......DD.....',
        19: '....................',
      },
      cheer: {
        8: '..DDOOOOOOOOOOOD..RD',
        9: '.DOODDDSSSSSSDD..RYD',
      },
    },
    sideDiffs: {
      walk1: {
        17: '..DOOOODDDDDDOOOD...',
        18: '..DOOOD......DOOOD..',
        19: '...DDD........DDD...',
      },
      walk2: {
        18: '....DOOOD..DOOOD....',
        19: '.....DDD....DDD.....',
      },
      walk3: {
        17: '...DOOODDDDDDOOOOD..',
        18: '...DOOOD....DOOOD...',
        19: '....DDD......DDD....',
      },
      sleep: {
        4: '.DOOOOOOOOOOOOD.....',
        5: '.DOODDOOOOOOOOD..DD.',
        6: '.DOOOOOOOOOOOOD.DRD.',
        7: 'DOOOSOOOOOOOOOD.RYOD',
        17: '....DOOOOOOOOOOD....',
        18: '.....DDDDDDDDDD.....',
        19: '....................',
      },
      hop: {
        3: '..DOOOOOOOOOOD...DD.',
        4: '.DOOOOOOOOOOOOD.DRD.',
        5: '.DOEKOOOOOOOOOD.RYRD',
        17: '....DOOD....DOOD....',
        18: '.....DD......DD.....',
        19: '....................',
      },
      cheer: {
        3: '..DOOOOOOOOOOD...RD.',
        4: '.DOOOOOOOOOOOOD.RYRD',
        10: '..DDOCCOOSOOOD..DSD.',
        11: '.DOODCCOOOOOOD..DSD.',
        17: '...DOOODDDDDDOOOD...',
        18: '..DOOOD......DOOOD..',
        19: '...DDD........DDD...',
      },
    },
  },

  // ---------------------------------------------------------------------------
  // 3. AQUA TURTLE — sky-blue turtle with domed brown shell & curly tail
  // ---------------------------------------------------------------------------
  aqua_turtle: {
    palette: {
      D: '#1e293b', // dark slate outline
      B: '#56c2f6', // bright sky blue skin
      S: '#2589bd', // deep aqua shade
      H: '#a66a42', // warm brown shell
      N: '#6e4023', // shell ridge shade
      C: '#fef3c7', // cream plastron & shell rim
      K: '#1e293b', // eyes
      E: '#ffffff', // specular glint
      P: '#f472b6', // tiny smile accent
    },
    front: [
      '....................', // 0
      '......DDDDDDDD......', // 1
      '....DDBBBBBBBBDD....', // 2
      '...DBBBBBBBBBBBBD...', // 3
      '...DBBBBBBBBBBBBD...', // 4
      '...DBBEKBBBBKEBBD...', // 5
      '...DBBKKBBBBKKBBD...', // 6
      '...DBBBBBPPBBBBBD...', // 7
      '....DBBBBBBBBBBD....', // 8
      '....DDCCCCCCCCDD....', // 9
      '..DDBBCHHHHHHCCBBD..', // 10
      '.DBBBDCCCCCCCCDBBBD.', // 11
      '.DBBSDCCCCCCCCDSBBD.', // 12
      '..DDDDCNNNNNNCDDDD..', // 13
      '....DDCCCCCCCCDD.DD.', // 14
      '....DBBCCCCCCBBDDBBD', // 15
      '....DDSCCCCCCSSDDBSD', // 16
      '...DBBBDDDDDDBBBD...', // 17
      '...DBBBD....DBBBD...', // 18
      '....DDD......DDD....', // 19
    ],
    rear: [
      '....................', // 0
      '......DDDDDDDD......', // 1
      '....DDBBBBBBBBDD....', // 2
      '...DBBBBBBBBBBBBD...', // 3
      '...DBBBSSSSSSBBBD...', // 4
      '...DBBBBBBBBBBBBD...', // 5
      '...DBBBBBBBBBBBBD...', // 6
      '....DHHHHHHHHHHD....', // 7
      '...DHHHNHHHHNHHHD...', // 8
      '..DHNNNNHHHHNNNNHD..', // 9
      '.DBBHHHHHHHHHHHHBBD.', // 10
      '.DBBHHHNHHHHNHHHBBD.', // 11
      '.DBSNNNNHHHHNNNNSBD.', // 12
      '..DDHHHHHHHHHHHHDD..', // 13
      '...DDCCCCCCCCCCDD.DD', // 14
      '...DBBDDDDDDDDBBDDBD', // 15
      '...DDSD......DSDDBSD', // 16
      '...DBBBD....DBBBD...', // 17
      '...DBBBD....DBBBD...', // 18
      '....DDD......DDD....', // 19
    ],
    side: [
      '....................', // 0
      '.....DDDDDDD........', // 1
      '...DDBBBBBBBDD......', // 2
      '..DBBBBBBBBBBBD.....', // 3
      '.DBBBBBBBBBBBBBD....', // 4
      '.DBEKBBBBBBBBBBD....', // 5
      '.DBKKBBBBBBBBBBD....', // 6
      '.DBBBBBBBBBBBBDD....', // 7
      '..DBBBBBBBBBDHHHDD..', // 8
      '...DDCCCCCDHHHHHHHD.', // 9
      '..DBBCCCHHNHHHHNNHHD', // 10
      '.DBBDCCCHHHHHHNHHHHD', // 11
      '.DBSCCCCHHNHHHHNNHHD', // 12
      '..DDCCCCDCCCCCCCCDD.', // 13
      '...DBBCCCCDDDDDBBD..', // 14
      '...DDSCCCCB..DBSBBD.', // 15
      '...DBBDDDDD..DBBDBD.', // 16
      '...DBBBD....DBBBD.D.', // 17
      '...DBBBD....DBBBD...', // 18
      '....DDD......DDD....', // 19
    ],
    poseShift: { hop: -2, cheer: -1, sleep: 1 },
    frontDiffs: {
      walk1: {
        17: '..DBBBBDDDDDDBBBD...',
        18: '..DBBBD......DBBBD..',
        19: '...DDD........DDD...',
      },
      walk2: {
        18: '....DBBBD..DBBBD....',
        19: '.....DDD....DDD.....',
      },
      walk3: {
        17: '...DBBBDDDDDDBBBBD..',
        18: '...DBBBD....DBBBD...',
        19: '....DDD......DDD....',
      },
      sleep: {
        5: '...DBBDDBBBBDDBBD...',
        6: '...DBBBBBBBBBBBBD...',
        7: '...DBBBBBBBBBBBBD...',
        17: '....DBBBBBBBBBBD....',
        18: '.....DDDDDDDDDD.....',
        19: '....................',
      },
      hop: {
        17: '....DBBD....DBBD....',
        18: '.....DD......DD.....',
        19: '....................',
      },
      cheer: {
        9: '.D..DDCCCCCCCCDD..D.',
        10: 'DBBDDCHHHHHHHCCDBBBD',
        11: 'DBBBDCCCCCCCCCCDBBBD',
        12: '.DDDCCCCCCCCCCCCDDD.',
        17: '...DBBBDDDDDDBBBD...',
        18: '..DBBBD......DBBBD..',
        19: '...DDD........DDD...',
      },
    },
    rearDiffs: {
      walk1: {
        17: '..DBBBD......DBBBD..',
        18: '..DBBBD......DBBBD..',
        19: '...DDD........DDD...',
      },
      sleep: {
        17: '....DCCCCCCCCCCD....',
        18: '.....DDDDDDDDDD.....',
        19: '....................',
      },
      hop: {
        17: '....DBBD....DBBD....',
        18: '.....DD......DD.....',
        19: '....................',
      },
      cheer: {
        9: 'DDHNNNNHHHHNNNNHHD..',
        10: 'DBBHHHHHHHHHHHHHHBBD',
      },
    },
    sideDiffs: {
      walk1: {
        17: '..DBBBD......DBBBD..',
        18: '..DBBBD......DBBBD..',
        19: '...DDD........DDD...',
      },
      walk2: {
        18: '....DBBBD..DBBBD....',
        19: '.....DDD....DDD.....',
      },
      walk3: {
        17: '...DBBBD....DBBBBD..',
        18: '...DBBBD....DBBBD...',
        19: '....DDD......DDD....',
      },
      sleep: {
        5: '.DBBDDBBBBBBBBBD....',
        6: '.DBBBBBBBBBBBBBD....',
        17: '....DCCCCCCCCCCD....',
        18: '.....DDDDDDDDDD.....',
        19: '....................',
      },
      hop: {
        17: '....DBBD....DBBD....',
        18: '.....DD......DD.....',
        19: '....................',
      },
      cheer: {
        10: 'DDBBCCCHHNHHHHNNHHDD',
        11: 'DBBDCCCHHHHHHNHHHHHD',
        17: '...DBBBDDDDDDBBBD...',
        18: '..DBBBD......DBBBD..',
        19: '...DDD........DDD...',
      },
    },
  },

  // ---------------------------------------------------------------------------
  // 4. SPROUT FROG — mint-teal buddy carrying a lush emerald leaf bulb
  // ---------------------------------------------------------------------------
  sprout_frog: {
    palette: {
      D: '#1a2e2c', // deep forest outline
      M: '#5ad1a8', // bright mint body
      S: '#2e9c7a', // mint shade
      G: '#22c55e', // vibrant leaf bulb
      L: '#86efac', // leaf highlight
      T: '#15803d', // dark emerald spots / bulb base
      R: '#e11d48', // cute ruby eyes
      E: '#ffffff', // eye highlight
    },
    front: [
      '.........DD.........', // 0
      '........DGGD........', // 1
      '......DDGLGGDD......', // 2
      '.....DGGLLGGGGD.....', // 3
      '....DGGLGGGGTGGD....', // 4
      '....DGGGGGGGGGGD....', // 5
      '....DTTGGTTGGTTD....', // 6
      '...DDMMMMMMMMMMDD...', // 7
      '..DMMTMMMMMMMMTMMD..', // 8
      '..DMERMMMMMMMMREMD..', // 9
      '..DMRRMMMMMMMMRRMD..', // 10
      '..DMMMMMMMMMMMMMMD..', // 11
      '..DMMMSDDDDDDSSMMD..', // 12
      '..DMMMMTMMMMTMMMMD..', // 13
      '..DMMMSMMMMMMMSMMD..', // 14
      '..DSMMMMMMMMMMMMMD..', // 15
      '..DDMMMMDDDDMMMMDD..', // 16
      '..DMMMMD....DMMMMD..', // 17
      '..DMMMMD....DMMMMD..', // 18
      '...DDDD......DDDD...', // 19
    ],
    rear: [
      '.........DD.........', // 0
      '........DGGD........', // 1
      '......DDGLGGDD......', // 2
      '.....DGGLLGGGGD.....', // 3
      '....DGGLGGGGTGGD....', // 4
      '...DGGGGGLGGGGGGD...', // 5
      '...DGGTGGGLGGGTGD...', // 6
      '..DGGGGGGTTTGGGGGD..', // 7
      '..DGGTTGGGGGGTTGGD..', // 8
      '..DGGGGGGGGGGGGGGD..', // 9
      '..DTTGGGGGGGGGGTTD..', // 10
      '...DDTTTTTTTTTTDD...', // 11
      '..DMMTMMMMMMMMTMMD..', // 12
      '..DMMMMMMMMMMMMMMD..', // 13
      '..DMMMSMMMMMMMSMMD..', // 14
      '..DSMMMMMMMMMMMMMD..', // 15
      '..DDMMMMDDDDMMMMDD..', // 16
      '..DMMMMD....DMMMMD..', // 17
      '..DMMMMD....DMMMMD..', // 18
      '...DDDD......DDDD...', // 19
    ],
    side: [
      '............DD......', // 0
      '...........DGGD.....', // 1
      '.........DDGLGGDD...', // 2
      '........DGGLLGGGGD..', // 3
      '........DGGLGGGGGGD.', // 4
      '.......DGGGGGTGGGGD.', // 5
      '.......DGGTTGGGGGGD.', // 6
      '..DDDDDDTTGGGGGGTTD.', // 7
      '.DMMMMMMMDTTTTTTDDD.', // 8
      'DMERMMMMMTMMMMMMMD..', // 9
      'DMRRMMMMMMMMMMTMMD..', // 10
      'DMMMMMMMMMMMMMMMMD..', // 11
      'DMMSSSMMMMTMMMMMMD..', // 12
      '.DMMMMMMMMMMMMMSMD..', // 13
      '.DSMMMMMMMMMMMMMMD..', // 14
      '..DDMMMMDDDDMMMMDD..', // 15
      '..DMMMMD....DMMMMD..', // 16
      '..DMMMMD....DMMMMD..', // 17
      '..DMMMMD....DMMMMD..', // 18
      '...DDDD......DDDD...', // 19
    ],
    poseShift: { hop: -2, cheer: -1, sleep: 1 },
    frontDiffs: {
      walk1: {
        17: '.DMMMMD......DMMMD..',
        18: '.DMMMMD......DMMMD..',
        19: '..DDDD........DDD...',
      },
      walk2: {
        17: '..DMMMMD....DMMMD...',
        18: '...DMMMD...DMMMD....',
        19: '....DDD.....DDD.....',
      },
      walk3: {
        17: '..DMMMD......DMMMMD.',
        18: '..DMMMD......DMMMMD.',
        19: '...DDD........DDDD..',
      },
      sleep: {
        9: '..DMMDDMMMMMMDDMMD..',
        10: '..DMMMMMMMMMMMMMMD..',
        16: '...DMMMMMMMMMMMMD...',
        17: '....DDDDDDDDDDDD....',
        18: '....................',
        19: '....................',
      },
      hop: {
        16: '...DMMMD....DMMMD...',
        17: '....DDD......DDD....',
        18: '....................',
        19: '....................',
      },
      cheer: {
        0: '.........DD.........',
        1: '.......DDGLDD.......',
        2: '......DGGLGGGD......',
        9: '.DMDERMMMMMMMMREMDMD',
        10: 'DMMDMRMMMMMMMMRRDMMD',
        11: '.DDMMMMMMMMMMMMMMDD.',
        17: '.DMMMMD......DMMMMD.',
        18: '..DDDD........DDDD..',
        19: '....................',
      },
    },
    rearDiffs: {
      walk1: {
        17: '.DMMMMD......DMMMD..',
        18: '.DMMMMD......DMMMD..',
        19: '..DDDD........DDD...',
      },
      sleep: {
        16: '...DMMMMMMMMMMMMD...',
        17: '....DDDDDDDDDDDD....',
        18: '....................',
        19: '....................',
      },
      hop: {
        16: '...DMMMD....DMMMD...',
        17: '....DDD......DDD....',
        18: '....................',
        19: '....................',
      },
    },
    sideDiffs: {
      walk1: {
        17: '.DMMMMD......DMMMD..',
        18: '.DMMMMD......DMMMD..',
        19: '..DDDD........DDD...',
      },
      walk2: {
        17: '..DMMMMD....DMMMD...',
        18: '...DMMMD...DMMMD....',
        19: '....DDD.....DDD.....',
      },
      walk3: {
        17: '..DMMMD......DMMMMD.',
        18: '..DMMMD......DMMMMD.',
        19: '...DDD........DDDD..',
      },
      sleep: {
        9: '.DMMDMMMMMMMMMMMMD..',
        10: '.DMMMMMMMMMMMMTMMD..',
        16: '...DMMMMMMMMMMMMD...',
        17: '....DDDDDDDDDDDD....',
        18: '....................',
        19: '....................',
      },
      hop: {
        16: '...DMMMD....DMMMD...',
        17: '....DDD......DDD....',
        18: '....................',
        19: '....................',
      },
      cheer: {
        1: '..........DGGD......',
        2: '........DDGLGGDD....',
        11: 'DMMDMMMMMMMMMMMMMD..',
        12: '.DDSSSMMMMTMMMMMMD..',
      },
    },
  },

  // ---------------------------------------------------------------------------
  // 5. FLUFF FOX — cozy cinnamon fox with fluffy cream collar & big tipped tail
  // ---------------------------------------------------------------------------
  fluff_fox: {
    palette: {
      D: '#2b201c', // warm dark outline
      F: '#b97745', // cinnamon brown fur
      S: '#8a522a', // deeper brown shading
      C: '#f7ebd4', // fluffy cream collar & tail tip
      P: '#4a2e22', // chocolate paws / inner ear
      R: '#e58ca0', // soft pink ear accent
      E: '#ffffff', // eye specular glint
    },
    front: [
      '..DD..........DD....', // 0
      '.DFPD........DPFD...', // 1
      '.DFRFD......DFRFD...', // 2
      '..DFFDD....DDFFD..DD', // 3
      '..DFFFFDDDDFFFFD.DCD', // 4
      '...DFFFFFFFFFFD.DCCD', // 5
      '..DFFFFFFFFFFFFDFCD.', // 6
      '..DFFEDFFFFDEFFDFD..', // 7
      '..DFFDDFFFFDDFFDD...', // 8
      '..DFFFFFDDFFFFFD.DD.', // 9
      '..DCCCCCCCCCCCCDDCD.', // 10
      '.DCCCCCCCCCCCCCCFCD.', // 11
      '.DCCSCCCCCCCCCCSFD..', // 12
      '..DDCCCCCCCCCCCDDD..', // 13
      '...DFFFFFFFFFFFFD...', // 14
      '...DSFFFFFFFFFFSD...', // 15
      '...DDFFFDDDDFFFDD...', // 16
      '...DPPPD....DPPPD...', // 17
      '...DPPPD....DPPPD...', // 18
      '....DDD......DDD....', // 19
    ],
    rear: [
      '..DD..........DD....', // 0
      '.DFPD........DPFD...', // 1
      '.DFFD........DFFD...', // 2
      '..DFFDD....DDFFD..DD', // 3
      '..DFFFFDDDDFFFFD.DCD', // 4
      '...DFFFFFFFFFFD.DCCD', // 5
      '..DFFFFFFFFFFFFDFCD.', // 6
      '..DFFFFFFFFFFFFDFD..', // 7
      '..DFFSFFFFFFSFFDD...', // 8
      '...DFFFFFFFFFFD..DD.', // 9
      '...DCCCCCCCCCCDDCCD.', // 10
      '..DCCCFFFFFFFCCCFCD.', // 11
      '..DCSFFFFFFFFFSFFDD.', // 12
      '...DDFFFFFFFFFCDDD..', // 13
      '...DFFFFFFFFFFFD....', // 14
      '...DSFFFFFFFFFSD....', // 15
      '...DDFFFDDDDFFFDD...', // 16
      '...DPPPD....DPPPD...', // 17
      '...DPPPD....DPPPD...', // 18
      '....DDD......DDD....', // 19
    ],
    side: [
      '....DD..............', // 0
      '...DFPD..........DD.', // 1
      '...DFRFD........DCCD', // 2
      '...DFFFD.......DCCCD', // 3
      '..DFFFFDDDD...DFFCCD', // 4
      '.DFFFFFFFFFD.DFFFFCD', // 5
      '.DFFEFFFFFFDDFFFFFD.', // 6
      '.DFFDDFFFFFDFFFFSD..', // 7
      'DFFFFFFFFFFDFFFFD...', // 8
      '.DCCCCCCCCCCFFSD....', // 9
      '..DCCCCCCCCCCFFD....', // 10
      '..DCCSFFFFFFFSD.....', // 11
      '...DFFFFFFFFFSD.....', // 12
      '...DFFFFFFFFFSD.....', // 13
      '...DSFFFFFFFFSD.....', // 14
      '...DDFFFDDDDFFFDD...', // 15
      '...DPPPD....DPPPD...', // 16
      '...DPPPD....DPPPD...', // 17
      '...DPPPD....DPPPD...', // 18
      '....DDD......DDD....', // 19
    ],
    poseShift: { hop: -2, cheer: -1, sleep: 1 },
    frontDiffs: {
      walk1: {
        17: '..DPPPD......DPPPD..',
        18: '..DPPPD......DPPPD..',
        19: '...DDD........DDD...',
      },
      walk2: {
        17: '...DPPPD...DPPPD....',
        18: '....DDD.....DDD.....',
        19: '....................',
      },
      walk3: {
        17: '...DPPPD...DPPPD....',
        18: '...DPPPD...DPPPD....',
        19: '....DDD.....DDD.....',
      },
      sleep: {
        7: '..DFFDDFFFFDDFFDFD..',
        8: '..DFFFFFFFFFFFFDD...',
        16: '...DCCCCCCCCCCCD....',
        17: '....DDDDDDDDDDD.....',
        18: '....................',
        19: '....................',
      },
      hop: {
        0: '.DD............DD...',
        1: 'DFPD..........DPFD..',
        2: 'DFRFD........DFRFD..',
        17: '....DPPD....DPPD....',
        18: '.....DD......DD.....',
        19: '....................',
      },
      cheer: {
        0: '.DD............DD...',
        1: 'DFPD..........DPFD..',
        10: 'DCCCCCCCCCCCCCCCDDCD',
        11: 'DPPDCCCCCCCCCCCDPPCD',
        12: '.DDCCCCCCCCCCCCDDD..',
        17: '..DPPPD......DPPPD..',
        18: '...DDD........DDD...',
        19: '....................',
      },
    },
    rearDiffs: {
      walk1: {
        17: '..DPPPD......DPPPD..',
        18: '..DPPPD......DPPPD..',
        19: '...DDD........DDD...',
      },
      sleep: {
        16: '...DCCCCCCCCCCCD....',
        17: '....DDDDDDDDDDD.....',
        18: '....................',
        19: '....................',
      },
      hop: {
        0: '.DD............DD...',
        1: 'DFPD..........DPFD..',
        17: '....DPPD....DPPD....',
        18: '.....DD......DD.....',
        19: '....................',
      },
    },
    sideDiffs: {
      walk1: {
        17: '..DPPPD......DPPPD..',
        18: '..DPPPD......DPPPD..',
        19: '...DDD........DDD...',
      },
      walk2: {
        17: '...DPPPD...DPPPD....',
        18: '....DDD.....DDD.....',
        19: '....................',
      },
      walk3: {
        17: '...DPPPD...DPPPD....',
        18: '...DPPPD...DPPPD....',
        19: '....DDD.....DDD.....',
      },
      sleep: {
        6: '.DFFDFFFFFFDDFFFFFD.',
        7: '.DFFFFFFFFFDFFFFSD..',
        16: '...DCCCCCCCCCCCD....',
        17: '....DDDDDDDDDDD.....',
        18: '....................',
        19: '....................',
      },
      hop: {
        0: '...DD............DD.',
        1: '..DFPD..........DCCD',
        17: '....DPPD....DPPD....',
        18: '.....DD......DD.....',
        19: '....................',
      },
      cheer: {
        0: '...DD............DD.',
        1: '..DFPD..........DCCD',
        10: '.DPPDCCCCCCCCFFD....',
        11: '..DDCSFFFFFFFSD.....',
      },
    },
  },

  // ---------------------------------------------------------------------------
  // 6. GHOST IMP — floating violet shade with cheeky grin & wispy tendrils
  // ---------------------------------------------------------------------------
  ghost_imp: {
    palette: {
      D: '#211536', // deep obsidian violet outline
      V: '#634199', // main royal violet body
      S: '#3d2266', // deep plum shadow
      L: '#9872d0', // soft lavender highlight
      M: '#f43f5e', // glowing cheeky magenta eyes
      W: '#f8fafc', // mischievous toothy grin / sparkle
      G: '#e9d5ff', // floating aura glint
    },
    front: [
      '....................', // 0
      '...DD..........DD...', // 1
      '..DVLD........DLVD..', // 2
      '..DVVDDDDDDDDDDVVD..', // 3
      '..DVVVVLLLLLLVVVVD..', // 4
      '.DVVVVVVVVVVVVVVVVD.', // 5
      '.DVVMWVVVVVVVVWMVVD.', // 6
      '.DVVMMVVVVVVVVMMVVD.', // 7
      '.DVVVVVVVVVVVVVVVVD.', // 8
      '.DVVVVDWWWWWWVVVVVD.', // 9
      '.DVVVVWDDDDDDWVVVVD.', // 10
      '.DSVVVVWWWWWWVVVVSD.', // 11
      '.DSVVVVVVVVVVVVVVSD.', // 12
      '..DSVVVVVVVVVVVVSD..', // 13
      '..DSSVVVVVVVVVVSSD..', // 14
      '...DSVSDSSVSDSSVD...', // 15
      '...DDVD..DVD..DVDD..', // 16
      '....DD...DD....DD...', // 17
      '....................', // 18
      '....................', // 19
    ],
    rear: [
      '....................', // 0
      '...DD..........DD...', // 1
      '..DVLD........DLVD..', // 2
      '..DVVDDDDDDDDDDVVD..', // 3
      '..DVVVVLLLLLLVVVVD..', // 4
      '.DVVVVVLLVVLLVVVVVD.', // 5
      '.DVVVVVVVVVVVVVVVVD.', // 6
      '.DVVVVVVSSVVVVVVVVD.', // 7
      '.DVVVVSSVVSSVVVVVVD.', // 8
      '.DVVVVVVSSVVVVVVVVD.', // 9
      '.DVVVVVVVVVVVVVVVVD.', // 10
      '.DSVVVVVVVVVVVVVVSD.', // 11
      '.DSVVVVVSSVVVVVVVSD.', // 12
      '..DSVVVVVVVVVVVVSD..', // 13
      '..DSSVVVVVVVVVVSSD..', // 14
      '...DSVSDSSVSDSSVD...', // 15
      '...DDVD..DVD..DVDD..', // 16
      '....DD...DD....DD...', // 17
      '....................', // 18
      '....................', // 19
    ],
    side: [
      '....................', // 0
      '....DD..............', // 1
      '...DVLD........DD...', // 2
      '...DVVDDDDDDDDDVSD..', // 3
      '..DVVVVLLLLLLVVVSD..', // 4
      '.DVVVVVVVVVVVVVVSD..', // 5
      '.DVMWVVVVVVVVVVVSD..', // 6
      '.DVMMVVVVVVVVVVVSDD.', // 7
      '.DVVVVVVVVVVVVVVSVDD', // 8
      '.DVWWWVVVVVVVVVVSGGD', // 9
      '.DVVDDVVVVVVVVVVSSD.', // 10
      '.DSVWWVVVVVVVVVVSD..', // 11
      '..DSVVVVVVVVVVVVSD..', // 12
      '..DSSVVVVVVVVVVSD...', // 13
      '...DSSSVSSVSDSSD....', // 14
      '....DDVDDDVD..DD....', // 15
      '.....DD...DD........', // 16
      '....................', // 17
      '....................', // 18
      '....................', // 19
    ],
    poseShift: { hop: -2, cheer: -1, sleep: 1 },
    frontDiffs: {
      walk1: {
        15: '...DVSD.DSVSD.SVDD..',
        16: '..DDVD...DVD...DD...',
        17: '...DD.....DD........',
      },
      walk2: {
        15: '...DSVVSDSSVSDSSD...',
        16: '....DDVD..DVD..DD...',
        17: '.....DD...DD........',
      },
      walk3: {
        15: '..DDSVSDSSVSDSSVD...',
        16: '...DDVD...DVD..DVD..',
        17: '....DD.....DD...DD..',
      },
      walk4: {
        15: '...DSVSDSSVSDSSVD...',
        16: '...DDVD..DVD..DVDD..',
        17: '....DD...DD....DD...',
      },
      sleep: {
        6: '.DVVDDVVVVVVVVDDVVD.',
        7: '.DVVVVVVVVVVVVVVVVD.',
        9: '.DVVVVVVVVVVVVVVVVD.',
        10: '.DVVVVVVDDDDVVVVVVD.',
        11: '.DSVVVVVVVVVVVVVVSD.',
      },
      hop: {
        5: 'DVVVVVVVVVVVVVVVVVVD',
        6: 'DVVVMWVVVVVVVVWMVVVD',
        7: 'DDVVMMVVVVVVVVMMVVDD',
        8: '.DVVVVVVVVVVVVVVVVD.',
      },
      cheer: {
        1: 'G..DD..........DD..G',
        5: 'DDVVVVVVVVVVVVVVVVDD',
        6: 'DVVVMWVVVVVVVVWMVVVD',
        7: 'DVVVMMVVVVVVVVMMVVVD',
        8: '.DDVVVVVVVVVVVVVVDD.',
        9: '.DVVVVDWWWWWWVVVVVD.',
        10: '.DVVVVWWWWWWWWVVVVD.',
        11: '.DSVVVVDWWWWVVVVVSD.',
      },
    },
    rearDiffs: {
      walk1: {
        15: '...DVSD.DSVSD.SVDD..',
        16: '..DDVD...DVD...DD...',
        17: '...DD.....DD........',
      },
      walk3: {
        15: '..DDSVSDSSVSDSSVD...',
        16: '...DDVD...DVD..DVD..',
        17: '....DD.....DD...DD..',
      },
      hop: {
        5: 'DVVVVVLLVVLLVVVVVVVD',
        6: 'DVVVVVVVVVVVVVVVVVVD',
        7: 'DDVVVVVVSSVVVVVVVVDD',
      },
      cheer: {
        1: 'G..DD..........DD..G',
        5: 'DDVVVVLLVVLLVVVVVVDD',
      },
    },
    sideDiffs: {
      walk1: {
        14: '...DSVSD.DSVSDSSD...',
        15: '...DDVD...DVD..DD...',
        16: '....DD.....DD.......',
      },
      walk2: {
        14: '...DSSSVSSVSDSSVD...',
        15: '....DDVD.DVD..DD....',
        16: '.....DD..DD.........',
      },
      walk3: {
        14: '..DDSSVSSVSDSSD.....',
        15: '...DDVD..DVD..DD....',
        16: '....DD...DD.........',
      },
      sleep: {
        6: '.DVDDVVVVVVVVVVVSD..',
        7: '.DVVVVVVVVVVVVVVSDD.',
        9: '.DVVVVVVVVVVVVVVSGGD',
        10: '.DVVVVVVVVVVVVVVSSD.',
        11: '.DSVVVVVVVVVVVVVSD..',
      },
      hop: {
        8: 'DDVVVVVVVVVVVVVVSVDD',
        9: '.DVWWWVVVVVVVVVVSGGD',
      },
      cheer: {
        1: 'G...DD..............',
        7: 'DDVMMVVVVVVVVVVVSDD.',
        8: '.DVVVVVVVVVVVVVVSVDD',
        9: '.DVWWWWVVVVVVVVVSGGD',
      },
    },
  },
};

const SPRITE_CACHE = new Map<PetSpecies, CompanionPetSpriteSet>();
const TINTED_SPRITE_CACHE = new Map<string, CompanionPetSpriteSet>();
const PREVIEW_CACHE = new Map<string, string>();
const GRID_SIZE = 20;
const EMPTY_ROW = '.'.repeat(GRID_SIZE);
const TINT_HEX_RE = /^#[0-9a-fA-F]{6}$/;
const TINT_WASH_ALPHA = 0.34;
const MAX_TINTED_SPRITE_CACHE = 48;
const MAX_PREVIEW_CACHE = 96;
const PROTECTED_PALETTE_KEYS = ['D', 'K', 'E', 'W'] as const;

function normalizeTintHex(tint?: string): string | null {
  if (!tint) return null;
  return TINT_HEX_RE.test(tint) ? tint.toLowerCase() : null;
}

function getProtectedColors(art: PetSpeciesArt): Set<number> {
  const protectedRgb = new Set<number>();
  for (const key of PROTECTED_PALETTE_KEYS) {
    const hex = art.palette[key];
    if (!hex || !TINT_HEX_RE.test(hex)) continue;
    protectedRgb.add(parseInt(hex.slice(1), 16));
  }
  return protectedRgb;
}

function lruGet<K, V>(cache: Map<K, V>, key: K): V | undefined {
  const val = cache.get(key);
  if (val === undefined) return undefined;
  cache.delete(key);
  cache.set(key, val);
  return val;
}

function lruSet<K, V>(cache: Map<K, V>, key: K, value: V, maxSize: number): void {
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= maxSize) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
}

function tintSpriteSurface(
  base: SpriteSurface,
  tintHex: string,
  protectedRgb: Set<number>
): SpriteSurface {
  const surface = createSurface(GRID_SIZE, GRID_SIZE);
  const ctx = get2DContext(surface);
  ctx.drawImage(base as CanvasImageSource, 0, 0);

  const canRestorePixels =
    protectedRgb.size > 0 &&
    typeof ctx.getImageData === 'function' &&
    typeof ctx.putImageData === 'function';
  const basePixels = canRestorePixels
    ? ctx.getImageData(0, 0, GRID_SIZE, GRID_SIZE).data
    : null;

  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.globalAlpha = TINT_WASH_ALPHA;
  ctx.fillStyle = tintHex;
  ctx.fillRect(0, 0, GRID_SIZE, GRID_SIZE);
  ctx.restore();

  if (basePixels) {
    const tinted = ctx.getImageData(0, 0, GRID_SIZE, GRID_SIZE);
    const out = tinted.data;
    for (let i = 0; i < basePixels.length; i += 4) {
      if (basePixels[i + 3] === 0) continue;
      const rgb = (basePixels[i] << 16) | (basePixels[i + 1] << 8) | basePixels[i + 2];
      if (protectedRgb.has(rgb)) {
        out[i] = basePixels[i];
        out[i + 1] = basePixels[i + 1];
        out[i + 2] = basePixels[i + 2];
        out[i + 3] = basePixels[i + 3];
      }
    }
    ctx.putImageData(tinted, 0, 0);
  }

  return surface;
}

function shiftGrid(grid: string[], dy: number): string[] {
  if (dy === 0) return grid;
  const out: string[] = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    const srcY = y - dy;
    out.push(srcY >= 0 && srcY < grid.length ? grid[srcY] : EMPTY_ROW);
  }
  return out;
}

function normalizeRow(row: string): string {
  if (row.length === GRID_SIZE) return row;
  if (row.length > GRID_SIZE) return row.slice(0, GRID_SIZE);
  return row + '.'.repeat(GRID_SIZE - row.length);
}

function renderPetFrame(
  art: PetSpeciesArt,
  dir: Direction,
  pose: CompanionPetPose
): SpriteSurface {
  const isSide = dir === 'left' || dir === 'right';
  const baseGrid = isSide ? art.side : dir === 'up' ? art.rear : art.front;
  const diffs = isSide
    ? art.sideDiffs[pose]
    : dir === 'up'
      ? art.rearDiffs?.[pose]
      : art.frontDiffs[pose];
  const shift = art.poseShift?.[pose] ?? 0;
  const shifted = shiftGrid(baseGrid, shift);
  const mirror = dir === 'right';

  const finalGrid: string[] = [];
  for (let y = 0; y < GRID_SIZE; y++) {
    const raw = normalizeRow(diffs?.[y] ?? shifted[y] ?? EMPTY_ROW);
    finalGrid.push(mirror ? raw.split('').reverse().join('') : raw);
  }

  return compilePixelGrid({
    palette: art.palette,
    grid: finalGrid,
  });
}

function getBasePetSpriteSet(species: PetSpecies): CompanionPetSpriteSet {
  const cached = SPRITE_CACHE.get(species);
  if (cached) return cached;

  const art = PET_ART[species];
  const frames = {} as CompanionPetSpriteSet['frames'];
  for (const dir of DIRS) {
    for (const pose of POSES) {
      frames[`${dir}_${pose}`] = renderPetFrame(art, dir, pose);
    }
  }

  const spriteSet: CompanionPetSpriteSet = { frames };
  SPRITE_CACHE.set(species, spriteSet);
  return spriteSet;
}

/**
 * Returns the lazily baked 20x20 sprite set for a companion pet species
 * across all 4 directions and all 8 animation poses.
 * When `tint` is a valid `#rrggbb` hex, returns a cached tinted copy with
 * crisp dark outlines and eye highlights preserved.
 */
export function getCompanionPetSpriteSet(
  species: PetSpecies,
  tint?: string
): CompanionPetSpriteSet {
  const baseSet = getBasePetSpriteSet(species);
  const normalizedTint = normalizeTintHex(tint);
  if (!normalizedTint) return baseSet;

  const cacheKey = `${species}|${normalizedTint}`;
  const cached = lruGet(TINTED_SPRITE_CACHE, cacheKey);
  if (cached) return cached;

  const protectedRgb = getProtectedColors(PET_ART[species]);
  const frames = {} as CompanionPetSpriteSet['frames'];
  for (const dir of DIRS) {
    for (const pose of POSES) {
      const frameKey = `${dir}_${pose}` as const;
      frames[frameKey] = tintSpriteSurface(baseSet.frames[frameKey], normalizedTint, protectedRgb);
    }
  }

  const tintedSet: CompanionPetSpriteSet = { frames };
  lruSet(TINTED_SPRITE_CACHE, cacheKey, tintedSet, MAX_TINTED_SPRITE_CACHE);
  return tintedSet;
}

/**
 * Returns a cached crisp PNG data URL preview for the given companion pet frame.
 * Upscaled 2x via nearest-neighbor so previews stay sharp in any UI container.
 */
export function getCompanionPetPreviewUrl(
  species: PetSpecies,
  dir: Direction = 'down',
  pose: CompanionPetPose = 'idle',
  tint?: string
): string {
  const normalizedTint = normalizeTintHex(tint);
  const key = normalizedTint
    ? `${species}|${normalizedTint}_${dir}_${pose}`
    : `${species}_${dir}_${pose}`;
  const cached = lruGet(PREVIEW_CACHE, key);
  if (cached) return cached;

  if (typeof document === 'undefined') return '';
  const sprite = getCompanionPetSpriteSet(species, normalizedTint ?? undefined).frames[
    `${dir}_${pose}`
  ];
  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = GRID_SIZE * scale;
  canvas.height = GRID_SIZE * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(sprite as CanvasImageSource, 0, 0, canvas.width, canvas.height);
  const url = canvas.toDataURL('image/png');
  lruSet(PREVIEW_CACHE, key, url, MAX_PREVIEW_CACHE);
  return url;
}
