import type { LightingMode } from '../types/office';

/** Full Day → Evening → Night cycle spans 30 real-world minutes, synced globally via UTC time. */
export const GLOBAL_CYCLE_MS = 30 * 60 * 1000;

export const DAY_START_MIN = 6 * 60; // 06:00 (360)
export const EVENING_START_MIN = 17 * 60 + 30; // 17:30 (1050)
export const NIGHT_START_MIN = 20 * 60 + 30; // 20:30 (1230)

const MINUTES_PER_DAY = 24 * 60; // 1440
const DAY_DURATION_MIN = EVENING_START_MIN - DAY_START_MIN; // 690
const EVENING_DURATION_MIN = NIGHT_START_MIN - EVENING_START_MIN; // 180
const NIGHT_DURATION_MIN = MINUTES_PER_DAY - DAY_DURATION_MIN - EVENING_DURATION_MIN; // 570

export interface GlobalOfficeTime {
  lighting: LightingMode;
  phaseLabel: 'Day' | 'Evening' | 'Night';
  nextPhase: LightingMode;
  nextPhaseLabel: 'Day' | 'Evening' | 'Night';
  formattedTime: string;
  inGameMinutes: number;
  secondsUntilNext: number;
  phaseProgress: number; // 0..1 within current lighting phase
  cycleProgress: number; // 0..1 within 24h cycle starting at 00:00
}

function formatRealLocalTime(nowMs: number): string {
  const d = new Date(nowMs);
  const h24 = d.getHours();
  const mins = d.getMinutes();
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(mins).padStart(2, '0')} ${period}`;
}

export function formatCountdown(seconds: number): string {
  const clamped = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  if (mins <= 0) return `${secs}s`;
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

export function getGlobalOfficeTime(nowMs: number = Date.now()): GlobalOfficeTime {
  const cycleMs = ((nowMs % GLOBAL_CYCLE_MS) + GLOBAL_CYCLE_MS) % GLOBAL_CYCLE_MS;
  const cycleProgress = cycleMs / GLOBAL_CYCLE_MS;
  const exactInGameMin = cycleProgress * MINUTES_PER_DAY;
  const inGameMinutes = Math.floor(exactInGameMin);
  const realSecPerGameMin = GLOBAL_CYCLE_MS / 1000 / MINUTES_PER_DAY;

  let lighting: LightingMode;
  let phaseLabel: 'Day' | 'Evening' | 'Night';
  let nextPhase: LightingMode;
  let nextPhaseLabel: 'Day' | 'Evening' | 'Night';
  let minsUntilNext: number;
  let phaseProgress: number;

  if (exactInGameMin >= DAY_START_MIN && exactInGameMin < EVENING_START_MIN) {
    lighting = 'day';
    phaseLabel = 'Day';
    nextPhase = 'evening';
    nextPhaseLabel = 'Evening';
    minsUntilNext = EVENING_START_MIN - exactInGameMin;
    phaseProgress = (exactInGameMin - DAY_START_MIN) / DAY_DURATION_MIN;
  } else if (exactInGameMin >= EVENING_START_MIN && exactInGameMin < NIGHT_START_MIN) {
    lighting = 'evening';
    phaseLabel = 'Evening';
    nextPhase = 'night';
    nextPhaseLabel = 'Night';
    minsUntilNext = NIGHT_START_MIN - exactInGameMin;
    phaseProgress = (exactInGameMin - EVENING_START_MIN) / EVENING_DURATION_MIN;
  } else {
    lighting = 'night';
    phaseLabel = 'Night';
    nextPhase = 'day';
    nextPhaseLabel = 'Day';
    const elapsedNight =
      exactInGameMin >= NIGHT_START_MIN
        ? exactInGameMin - NIGHT_START_MIN
        : MINUTES_PER_DAY - NIGHT_START_MIN + exactInGameMin;
    minsUntilNext = NIGHT_DURATION_MIN - elapsedNight;
    phaseProgress = elapsedNight / NIGHT_DURATION_MIN;
  }

  return {
    lighting,
    phaseLabel,
    nextPhase,
    nextPhaseLabel,
    formattedTime: formatRealLocalTime(nowMs),
    inGameMinutes,
    secondsUntilNext: Math.max(0, Math.round(minsUntilNext * realSecPerGameMin)),
    phaseProgress: Math.max(0, Math.min(1, phaseProgress)),
    cycleProgress,
  };
}
