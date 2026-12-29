export const SOUNDBOARD_COOLDOWN_MS = 2500;

export type MemeSoundId =
  | 'vine_boom'
  | 'airhorn'
  | 'bruh'
  | 'sad_trombone'
  | 'ba_dum_tss'
  | 'alert'
  | 'anime_wow'
  | 'windows_bye';

export interface MemeSoundMeta {
  id: MemeSoundId;
  label: string;
  caption: string;
  icon: string;
  accent: string;
}

export const MEME_SOUNDS: Record<MemeSoundId, MemeSoundMeta> = {
  vine_boom: {
    id: 'vine_boom',
    label: 'Vine Boom',
    caption: 'BOOM!',
    icon: '💥',
    accent: '#f97316',
  },
  airhorn: {
    id: 'airhorn',
    label: 'Airhorn',
    caption: 'BWA-BWA-BWAAA!',
    icon: '📯',
    accent: '#ef4444',
  },
  bruh: {
    id: 'bruh',
    label: 'Bruh',
    caption: 'BRUH...',
    icon: '🗿',
    accent: '#94a3b8',
  },
  sad_trombone: {
    id: 'sad_trombone',
    label: 'Wah-Wah',
    caption: 'WAH WAH WAAAH',
    icon: '🎺',
    accent: '#f59e0b',
  },
  ba_dum_tss: {
    id: 'ba_dum_tss',
    label: 'Ba Dum Tss',
    caption: 'BA DUM TSS!',
    icon: '🥁',
    accent: '#10b981',
  },
  alert: {
    id: 'alert',
    label: 'Alert !',
    caption: '! ! !',
    icon: '❗',
    accent: '#f43f5e',
  },
  anime_wow: {
    id: 'anime_wow',
    label: 'Sparkle Wow',
    caption: 'WOOOW!',
    icon: '✨',
    accent: '#38bdf8',
  },
  windows_bye: {
    id: 'windows_bye',
    label: 'Shutdown',
    caption: 'LOGGING OFF...',
    icon: '💻',
    accent: '#a78bfa',
  },
};

export const MEME_SOUND_LIST: MemeSoundMeta[] = Object.values(MEME_SOUNDS);
