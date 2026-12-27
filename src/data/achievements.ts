import { computeRitualChecklist, type DailyRitualSnapshot } from './dailyRituals';

export type AchievementBadge = {
  id: string;
  label: string;
  hint: string;
  glyph: string;
  unlocked: boolean;
  progress?: string;
};

const SNAKE_BEST_KEY = 'vo:snake-best:v1';
const DARTS_BEST_KEY = 'vo:darts-best:v1';
const PINGPONG_BEST_KEYS = [
  'vo:pingpong-best:easy:v1',
  'vo:pingpong-best:normal:v1',
  'vo:pingpong-best:pro:v1',
  'vo:pingpong-best:v1',
] as const;

function toNonNegInt(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return 0;
  return Math.floor(raw);
}

function readStoredBest(key: string): number {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 0;
    const raw = window.localStorage.getItem(key);
    if (raw === null) return 0;
    const parsed = parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
  } catch {
    return 0;
  }
}

function readPingPongBest(): number {
  let best = 0;
  for (const key of PINGPONG_BEST_KEYS) {
    const score = readStoredBest(key);
    if (score > best) best = score;
  }
  return best;
}

export function computeAchievements(rituals: DailyRitualSnapshot): AchievementBadge[] {
  const focusSessions = toNonNegInt(rituals?.focusSessions);
  const streakDays = toNonNegInt(rituals?.streakDays);
  const hydrations = toNonNegInt(rituals?.hydrations);
  const gymReps = toNonNegInt(rituals?.gym?.totalReps);

  const snakeBest = readStoredBest(SNAKE_BEST_KEY);
  const dartsBest = Math.min(180, readStoredBest(DARTS_BEST_KEY));
  const pingPongBest = readPingPongBest();

  const checklist = computeRitualChecklist(rituals);
  const doneCount = checklist.reduce((acc, item) => acc + (item.done ? 1 : 0), 0);
  const totalRituals = checklist.length;
  const allRitualsDone = totalRituals > 0 && doneCount === totalRituals;

  const firstFocusUnlocked = focusSessions >= 1 || streakDays >= 1;

  return [
    {
      id: 'first_focus',
      label: 'Focus',
      hint: 'Complete 1 focus sprint today or reach a 1d streak',
      glyph: '🍅',
      unlocked: firstFocusUnlocked,
      progress: `${firstFocusUnlocked ? 1 : 0}/1`,
    },
    {
      id: 'streak_3',
      label: '3d Streak',
      hint: 'Complete all daily rituals 3 days in a row',
      glyph: '🔥',
      unlocked: streakDays >= 3,
      progress: `${Math.min(streakDays, 3)}/3`,
    },
    {
      id: 'hydrated',
      label: 'Hydrated',
      hint: 'Grab 2 drinks today',
      glyph: '💧',
      unlocked: hydrations >= 2,
      progress: `${Math.min(hydrations, 2)}/2`,
    },
    {
      id: 'gym_rat',
      label: 'Gym Rat',
      hint: 'Log 3 reps in the 4F Gym today',
      glyph: '💪',
      unlocked: gymReps >= 3,
      progress: `${Math.min(gymReps, 3)}/3`,
    },
    {
      id: 'snake_high',
      label: 'Snake 5+',
      hint: 'Score 5 or more in Snake',
      glyph: '🐍',
      unlocked: snakeBest >= 5,
      progress: `${snakeBest}/5`,
    },
    {
      id: 'sharpshooter',
      label: 'Darts 60+',
      hint: 'Score 60 or more in Darts',
      glyph: '🎯',
      unlocked: dartsBest >= 60,
      progress: `${dartsBest}/60`,
    },
    {
      id: 'paddle_pro',
      label: 'Paddle',
      hint: 'Score at least 1 in Ping-Pong',
      glyph: '🏓',
      unlocked: pingPongBest >= 1,
      progress: `${pingPongBest}/1`,
    },
    {
      id: 'all_rounder',
      label: 'All-Rounder',
      hint: 'Complete all 4 daily rituals today',
      glyph: '⭐',
      unlocked: allRitualsDone,
      progress: `${doneCount}/${totalRituals}`,
    },
  ];
}
