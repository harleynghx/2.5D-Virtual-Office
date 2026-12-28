export type Direction = 'down' | 'up' | 'left' | 'right';

export type HairStyle =
  | 'short'
  | 'spiky'
  | 'bob'
  | 'long'
  | 'curly'
  | 'bun';

export type OutfitStyle =
  | 'hoodie'
  | 'tshirt'
  | 'blazer'
  | 'overalls';

export type Accessory =
  | 'none'
  | 'glasses'
  | 'headphones'
  | 'beanie'
  | 'cap'
  | 'beard';

export type AvatarSkin =
  | 'none'
  | 'captain_america'
  | 'spider_man'
  | 'hulk'
  | 'batman'
  | 'darth_vader'
  | 'luke_skywalker'
  | 'yoda'
  | 'stormtrooper'
  | 'spongebob'
  | 'patrick_star'
  | 'pikachu'
  | 'dr_doom';

export interface AvatarConfig {
  skinColor: string;
  hairStyle: HairStyle;
  hairColor: string;
  outfitStyle: OutfitStyle;
  outfitColor: string;
  pantsColor: string;
  accessory: Accessory;
  nameplateColor: string;
  skin?: AvatarSkin;
}

export type UserStatus = 'working' | 'idle' | 'meeting' | 'break' | 'dnd';

export type EmoteId =
  | 'wave'
  | 'dance'
  | 'coffee'
  | 'heart'
  | 'sweat'
  | 'party'
  | 'focus';

export type HeldItem = 'none' | 'coffee' | 'soda' | 'water';

export const DEFAULT_AVATAR_CONFIG: AvatarConfig = {
  skinColor: '#f2c19b',
  hairStyle: 'short',
  hairColor: '#3b2416',
  outfitStyle: 'hoodie',
  outfitColor: '#3b82f6',
  pantsColor: '#283548',
  accessory: 'none',
  nameplateColor: '#38bdf8',
  skin: 'none',
};

export const AVATAR_SKIN_META: Record<
  AvatarSkin,
  { label: string; shortLabel: string; badgeBg: string; textColor: string }
> = {
  none: {
    label: 'Default Avatar',
    shortLabel: 'None',
    badgeBg: 'rgba(100,116,139,0.2)',
    textColor: '#cbd5e1',
  },
  captain_america: {
    label: 'Captain America',
    shortLabel: 'Cap',
    badgeBg: 'rgba(29,78,216,0.25)',
    textColor: '#93c5fd',
  },
  spider_man: {
    label: 'Spider-Man',
    shortLabel: 'Spidey',
    badgeBg: 'rgba(220,38,38,0.25)',
    textColor: '#fca5a5',
  },
  hulk: {
    label: 'Hulk',
    shortLabel: 'Hulk',
    badgeBg: 'rgba(34,197,94,0.25)',
    textColor: '#86efac',
  },
  batman: {
    label: 'Batman',
    shortLabel: 'Batman',
    badgeBg: 'rgba(234,179,8,0.2)',
    textColor: '#fde047',
  },
  darth_vader: {
    label: 'Darth Vader',
    shortLabel: 'Vader',
    badgeBg: 'rgba(220,38,38,0.28)',
    textColor: '#f87171',
  },
  luke_skywalker: {
    label: 'Luke Skywalker',
    shortLabel: 'Luke',
    badgeBg: 'rgba(56,189,248,0.25)',
    textColor: '#7dd3fc',
  },
  yoda: {
    label: 'Yoda',
    shortLabel: 'Yoda',
    badgeBg: 'rgba(74,222,128,0.25)',
    textColor: '#86efac',
  },
  stormtrooper: {
    label: 'Stormtrooper',
    shortLabel: 'Trooper',
    badgeBg: 'rgba(226,232,240,0.22)',
    textColor: '#f1f5f9',
  },
  spongebob: {
    label: 'SpongeBob',
    shortLabel: 'SpongeBob',
    badgeBg: 'rgba(234,179,8,0.22)',
    textColor: '#fde68a',
  },
  patrick_star: {
    label: 'Patrick Star',
    shortLabel: 'Patrick',
    badgeBg: 'rgba(236,72,153,0.22)',
    textColor: '#fbcfe8',
  },
  pikachu: {
    label: 'Pikachu',
    shortLabel: 'Pikachu',
    badgeBg: 'rgba(250,204,21,0.24)',
    textColor: '#fde047',
  },
  dr_doom: {
    label: 'Doctor Doom',
    shortLabel: 'Doom',
    badgeBg: 'rgba(21,128,61,0.28)',
    textColor: '#86efac',
  },
};

export const SKIN_PALETTE = [
  '#fde0c8',
  '#f2c19b',
  '#e0a375',
  '#bd7d52',
  '#8c5332',
  '#5c341e',
];

export const HAIR_COLORS = [
  '#1f1916',
  '#3b2416',
  '#7c4a26',
  '#d49a45',
  '#e8c97a',
  '#a63a2b',
  '#38bdf8',
  '#c084fc',
  '#cbd5e1',
];

export const OUTFIT_COLORS = [
  '#3b82f6',
  '#10b981',
  '#f59e0b',
  '#ef4444',
  '#8b5cf6',
  '#ec4899',
  '#14b8a6',
  '#64748b',
  '#f97316',
];

export const PANTS_COLORS = [
  '#1e293b',
  '#283548',
  '#3b2f2f',
  '#475569',
  '#1e3a5f',
];

export const NAMEPLATE_COLORS = [
  '#38bdf8',
  '#34d399',
  '#fbbf24',
  '#f472b6',
  '#a78bfa',
  '#fb7185',
  '#2dd4bf',
];

export const STATUS_META: Record<
  UserStatus,
  { label: string; dotColor: string; badgeBg: string; textColor: string }
> = {
  working: {
    label: 'Working',
    dotColor: '#22c55e',
    badgeBg: 'rgba(34, 197, 94, 0.16)',
    textColor: '#86efac',
  },
  idle: {
    label: 'Idle',
    dotColor: '#94a3b8',
    badgeBg: 'rgba(148, 163, 184, 0.16)',
    textColor: '#cbd5e1',
  },
  meeting: {
    label: 'Meeting',
    dotColor: '#3b82f6',
    badgeBg: 'rgba(59, 130, 246, 0.16)',
    textColor: '#93c5fd',
  },
  break: {
    label: 'Break',
    dotColor: '#f59e0b',
    badgeBg: 'rgba(245, 158, 11, 0.16)',
    textColor: '#fcd34d',
  },
  dnd: {
    label: 'DND',
    dotColor: '#ef4444',
    badgeBg: 'rgba(239, 68, 68, 0.16)',
    textColor: '#fca5a5',
  },
};

export const EMOTE_META: Record<
  EmoteId,
  { label: string; key: string; icon: string; durationMs: number | null }
> = {
  wave: { label: 'Wave', key: '1', icon: '👋', durationMs: 2200 },
  dance: { label: 'Dance', key: '2', icon: '💃', durationMs: null },
  coffee: { label: 'Coffee', key: '3', icon: '☕', durationMs: 2600 },
  heart: { label: 'Heart', key: '4', icon: '💖', durationMs: 2200 },
  sweat: { label: 'Sweat', key: '5', icon: '😅', durationMs: 2200 },
  party: { label: 'Party', key: '6', icon: '🎉', durationMs: 2600 },
  focus: { label: 'Focus', key: '7', icon: '⚡', durationMs: 2600 },
};
