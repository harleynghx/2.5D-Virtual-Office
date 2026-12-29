export type GymActivityKey =
  | 'treadmill'
  | 'bench_press'
  | 'dumbbell_rack'
  | 'punching_bag'
  | 'pullup_rig'
  | 'yoga_mat';

export type DailyRitualId =
  | 'focus_sprint'
  | 'gym_workout'
  | 'hydrate'
  | 'social_ping';

export interface DailyGymStats {
  treadmill: number;
  bench_press: number;
  dumbbell_rack: number;
  punching_bag: number;
  pullup_rig: number;
  yoga_mat: number;
  totalReps: number;
}

export interface DailyRitualSnapshot {
  date: string;
  focusSessions: number;
  hydrations: number;
  socialPings: number;
  gym: DailyGymStats;
  streakDays: number;
  lastCompletedDate: string | null;
}

export interface DailyRitualItem {
  id: DailyRitualId;
  label: string;
  current: number;
  target: number;
  done: boolean;
}

const DAILY_RITUALS_KEY = 'vo:daily_rituals:v1';
const LEGACY_POMODORO_STREAK_KEY = 'vo:pomodoro_streak:v1';

const GYM_ACTIVITY_KEYS: readonly GymActivityKey[] = [
  'treadmill',
  'bench_press',
  'dumbbell_rack',
  'punching_bag',
  'pullup_rig',
  'yoga_mat',
];

export const DAILY_RITUAL_TARGETS: Readonly<Record<DailyRitualId, number>> = {
  focus_sprint: 1,
  gym_workout: 1,
  hydrate: 2,
  social_ping: 1,
};

function toNonNegInt(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) return 0;
  return Math.floor(raw);
}

function isValidDateKey(raw: unknown): raw is string {
  if (typeof raw !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return false;
  const [year, month, day] = raw.split('-').map(Number);
  if (month < 1 || month > 12 || day < 1) return false;
  const dt = new Date(year, month - 1, day);
  return (
    dt.getFullYear() === year &&
    dt.getMonth() === month - 1 &&
    dt.getDate() === day
  );
}

function getPreviousDateKey(dateKey: string): string {
  const parts = dateKey.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) {
    return '';
  }
  const prev = new Date(parts[0], parts[1] - 1, parts[2] - 1);
  return getTodayDateKey(prev);
}

export function getTodayDateKey(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate()
  ).padStart(2, '0')}`;
}

function createEmptyGymStats(): DailyGymStats {
  return {
    treadmill: 0,
    bench_press: 0,
    dumbbell_rack: 0,
    punching_bag: 0,
    pullup_rig: 0,
    yoga_mat: 0,
    totalReps: 0,
  };
}

function sanitizeGymStats(raw: unknown): DailyGymStats {
  const src = raw && typeof raw === 'object' ? (raw as Partial<Record<GymActivityKey, unknown>>) : {};
  const gym = createEmptyGymStats();
  let sum = 0;
  for (const key of GYM_ACTIVITY_KEYS) {
    const val = toNonNegInt(src[key]);
    gym[key] = val;
    sum += val;
  }
  gym.totalReps = sum;
  return gym;
}

function readLegacyTodayPomodoroCount(today: string): number {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 0;
    const raw = window.localStorage.getItem(LEGACY_POMODORO_STREAK_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as { date?: unknown; count?: unknown };
    if (parsed.date === today) {
      return toNonNegInt(parsed.count);
    }
    return 0;
  } catch {
    return 0;
  }
}

function createFreshSnapshot(
  today: string,
  streakDays = 0,
  lastCompletedDate: string | null = null,
  seedFocusSessions = 0
): DailyRitualSnapshot {
  return {
    date: today,
    focusSessions: toNonNegInt(seedFocusSessions),
    hydrations: 0,
    socialPings: 0,
    gym: createEmptyGymStats(),
    streakDays: toNonNegInt(streakDays),
    lastCompletedDate,
  };
}

export function computeRitualChecklist(snap: DailyRitualSnapshot): DailyRitualItem[] {
  const focusCount = toNonNegInt(snap.focusSessions);
  const gymCount = toNonNegInt(snap.gym?.totalReps);
  const hydrationCount = toNonNegInt(snap.hydrations);
  const socialCount = toNonNegInt(snap.socialPings);

  return [
    {
      id: 'focus_sprint',
      label: 'Focus Sprint',
      current: Math.min(focusCount, DAILY_RITUAL_TARGETS.focus_sprint),
      target: DAILY_RITUAL_TARGETS.focus_sprint,
      done: focusCount >= DAILY_RITUAL_TARGETS.focus_sprint,
    },
    {
      id: 'gym_workout',
      label: 'Gym / Yoga',
      current: Math.min(gymCount, DAILY_RITUAL_TARGETS.gym_workout),
      target: DAILY_RITUAL_TARGETS.gym_workout,
      done: gymCount >= DAILY_RITUAL_TARGETS.gym_workout,
    },
    {
      id: 'hydrate',
      label: 'Hydrate',
      current: Math.min(hydrationCount, DAILY_RITUAL_TARGETS.hydrate),
      target: DAILY_RITUAL_TARGETS.hydrate,
      done: hydrationCount >= DAILY_RITUAL_TARGETS.hydrate,
    },
    {
      id: 'social_ping',
      label: 'Emote / Chat',
      current: Math.min(socialCount, DAILY_RITUAL_TARGETS.social_ping),
      target: DAILY_RITUAL_TARGETS.social_ping,
      done: socialCount >= DAILY_RITUAL_TARGETS.social_ping,
    },
  ];
}

function applyStreakUpdate(snap: DailyRitualSnapshot): DailyRitualSnapshot {
  const today = isValidDateKey(snap.date) ? snap.date : getTodayDateKey();
  const prevDate = getPreviousDateKey(today);
  const normalizedLastCompleted = isValidDateKey(snap.lastCompletedDate)
    ? snap.lastCompletedDate
    : null;
  let streakDays = toNonNegInt(snap.streakDays);
  let lastCompletedDate = normalizedLastCompleted;

  const allDone = computeRitualChecklist(snap).every((item) => item.done);
  if (allDone && lastCompletedDate !== today) {
    streakDays = lastCompletedDate === prevDate ? streakDays + 1 : 1;
    lastCompletedDate = today;
  }

  return {
    date: today,
    focusSessions: toNonNegInt(snap.focusSessions),
    hydrations: toNonNegInt(snap.hydrations),
    socialPings: toNonNegInt(snap.socialPings),
    gym: sanitizeGymStats(snap.gym),
    streakDays,
    lastCompletedDate,
  };
}

export function loadDailyRituals(): DailyRitualSnapshot {
  const today = getTodayDateKey();
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return createFreshSnapshot(today);
    }
    const raw = window.localStorage.getItem(DAILY_RITUALS_KEY);
    if (!raw) {
      return createFreshSnapshot(today, 0, null, readLegacyTodayPomodoroCount(today));
    }
    const parsed = JSON.parse(raw) as Partial<DailyRitualSnapshot> | null;
    if (!parsed || typeof parsed !== 'object') {
      return createFreshSnapshot(today, 0, null, readLegacyTodayPomodoroCount(today));
    }

    const storedStreak = toNonNegInt(parsed.streakDays);
    const storedLastCompleted = isValidDateKey(parsed.lastCompletedDate)
      ? parsed.lastCompletedDate
      : null;

    if (parsed.date === today) {
      return applyStreakUpdate({
        date: today,
        focusSessions: toNonNegInt(parsed.focusSessions),
        hydrations: toNonNegInt(parsed.hydrations),
        socialPings: toNonNegInt(parsed.socialPings),
        gym: sanitizeGymStats(parsed.gym),
        streakDays: storedStreak,
        lastCompletedDate: storedLastCompleted,
      });
    }

    const yesterday = getPreviousDateKey(today);
    const streakAlive =
      storedStreak > 0 && (storedLastCompleted === yesterday || storedLastCompleted === today);

    return createFreshSnapshot(
      today,
      streakAlive ? storedStreak : 0,
      streakAlive ? storedLastCompleted : null,
      readLegacyTodayPomodoroCount(today)
    );
  } catch {
    return createFreshSnapshot(today, 0, null, readLegacyTodayPomodoroCount(today));
  }
}

export function saveDailyRituals(snap: DailyRitualSnapshot): void {
  const normalized = applyStreakUpdate(snap);
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(DAILY_RITUALS_KEY, JSON.stringify(normalized));
  } catch {
    // ignore storage failure
  }
}

export function recordGymActivity(kind: GymActivityKey): DailyRitualSnapshot {
  const current = loadDailyRituals();
  const nextGym: DailyGymStats = {
    ...current.gym,
    [kind]: toNonNegInt(current.gym[kind]) + 1,
  };
  nextGym.totalReps = GYM_ACTIVITY_KEYS.reduce((acc, key) => acc + nextGym[key], 0);
  const next = applyStreakUpdate({
    ...current,
    gym: nextGym,
  });
  saveDailyRituals(next);
  return next;
}

export function recordHydration(): DailyRitualSnapshot {
  const current = loadDailyRituals();
  const next = applyStreakUpdate({
    ...current,
    hydrations: toNonNegInt(current.hydrations) + 1,
  });
  saveDailyRituals(next);
  return next;
}

export function recordFocusSession(): DailyRitualSnapshot {
  const current = loadDailyRituals();
  const next = applyStreakUpdate({
    ...current,
    focusSessions: toNonNegInt(current.focusSessions) + 1,
  });
  saveDailyRituals(next);
  return next;
}

export function recordSocialPing(): DailyRitualSnapshot {
  const current = loadDailyRituals();
  const next = applyStreakUpdate({
    ...current,
    socialPings: toNonNegInt(current.socialPings) + 1,
  });
  saveDailyRituals(next);
  return next;
}
