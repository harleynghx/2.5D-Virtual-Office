import React, { useEffect, useMemo, useState } from 'react';
import {
  computeRitualChecklist,
  loadDailyRituals,
  type DailyRitualSnapshot,
  type GymActivityKey,
} from '../data/dailyRituals';
import { computeAchievements } from '../data/achievements';

export type PomodoroPhase = 'focus' | 'break';

export type PomodoroPreset = {
  id: string;
  label: string;
  focusMin: number;
  breakMin: number;
};

export const POMODORO_PRESETS: readonly PomodoroPreset[] = [
  { id: 'classic', label: '25/5', focusMin: 25, breakMin: 5 },
  { id: 'deep', label: '50/10', focusMin: 50, breakMin: 10 },
  { id: 'sprint', label: '15/3', focusMin: 15, breakMin: 3 },
];

const GYM_STAT_ITEMS: readonly { key: GymActivityKey; label: string }[] = [
  { key: 'treadmill', label: 'Treadmill' },
  { key: 'bench_press', label: 'Bench' },
  { key: 'dumbbell_rack', label: 'Dumbbells' },
  { key: 'punching_bag', label: 'Bag' },
  { key: 'pullup_rig', label: 'Pull-ups' },
  { key: 'yoga_mat', label: 'Yoga' },
];

export interface FocusPomodoroModalProps {
  phase: PomodoroPhase;
  running: boolean;
  remainingSec: number;
  totalSec: number;
  presetId: string;
  completedSessions: number;
  autoStatus: boolean;
  focusStatus: 'working' | 'dnd';
  rituals?: DailyRitualSnapshot;
  onToggleRun: () => void;
  onReset: () => void;
  onSkipPhase: () => void;
  onSelectPreset: (preset: PomodoroPreset) => void;
  onToggleAutoStatus: (enabled: boolean) => void;
  onChangeFocusStatus: (st: 'working' | 'dnd') => void;
  onClose: () => void;
}

function formatMMSS(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const mm = Math.floor(safe / 60);
  const ss = safe % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

export const FocusPomodoroModal: React.FC<FocusPomodoroModalProps> = ({
  phase,
  running,
  remainingSec,
  totalSec,
  presetId,
  completedSessions,
  autoStatus,
  focusStatus,
  rituals,
  onToggleRun,
  onReset,
  onSkipPhase,
  onSelectPreset,
  onToggleAutoStatus,
  onChangeFocusStatus,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'timer' | 'rituals'>('timer');
  const [visibilityTick, setVisibilityTick] = useState(0);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        setVisibilityTick((t) => t + 1);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, []);

  const safeTotal = Math.max(1, totalSec);
  const clampedRemaining = Math.max(0, Math.min(safeTotal, remainingSec));
  const progress = Math.max(0, Math.min(1, (safeTotal - clampedRemaining) / safeTotal));
  const isFocus = phase === 'focus';

  const ringRadius = 46;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - progress);

  const effectiveRituals = useMemo(
    () => rituals ?? loadDailyRituals(),
    [rituals, activeTab, visibilityTick]
  );
  const checklist = useMemo(
    () => computeRitualChecklist(effectiveRituals),
    [effectiveRituals]
  );
  const doneCount = checklist.reduce((acc, item) => acc + (item.done ? 1 : 0), 0);
  const totalRituals = checklist.length;
  const ritualPct = totalRituals > 0 ? Math.round((doneCount / totalRituals) * 100) : 0;
  const allRitualsDone = doneCount === totalRituals && totalRituals > 0;
  const totalGymSessions = effectiveRituals.gym.totalReps;
  const badges = useMemo(
    () => computeAchievements(effectiveRituals),
    [effectiveRituals, activeTab, visibilityTick]
  );
  const unlockedBadgeCount = badges.reduce((acc, b) => acc + (b.unlocked ? 1 : 0), 0);
  const totalBadges = badges.length;
  const allBadgesUnlocked = totalBadges > 0 && unlockedBadgeCount === totalBadges;

  return (
    <div
      className="fixed bottom-[118px] left-3 z-40 w-72 max-h-[calc(100vh-134px)] overflow-y-auto overflow-x-hidden bg-[#0b1220]/95 backdrop-blur-md border border-white/15 rounded-xl shadow-2xl"
      role="dialog"
      aria-label={activeTab === 'timer' ? 'Focus Pomodoro Timer' : 'Daily Cozy Rituals'}
    >
      {/* Header */}
      <div className="px-3 py-2 bg-white/[0.04] border-b border-white/10 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] font-pixel font-bold border ${
              isFocus
                ? 'bg-amber-500/15 border-amber-400/60 text-[#f5c84c]'
                : 'bg-emerald-500/15 border-emerald-400/60 text-emerald-300'
            }`}
          >
            {isFocus ? 'FOCUS' : 'BREAK'}
          </span>
          <span
            className="text-[10px] font-pixel text-slate-300 tabular-nums"
            title="Completed focus sessions today"
          >
            🍅 {completedSessions}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-xs font-pixel text-slate-400 hover:text-white px-1 rounded transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
          aria-label="Close Pomodoro timer"
        >
          ×
        </button>
      </div>

      {/* Compact 2-tab pill switcher */}
      <div className="px-3 pt-2.5">
        <div className="grid grid-cols-2 gap-1 p-0.5 bg-white/[0.04] border border-white/10 rounded-lg">
          <button
            type="button"
            aria-pressed={activeTab === 'timer'}
            onClick={() => setActiveTab('timer')}
            className={`py-1 rounded-md text-[10px] font-pixel font-bold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60 ${
              activeTab === 'timer'
                ? isFocus
                  ? 'bg-amber-500/20 text-[#f5c84c] border border-amber-400/50'
                  : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/50'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            TIMER
          </button>
          <button
            type="button"
            aria-pressed={activeTab === 'rituals'}
            onClick={() => setActiveTab('rituals')}
            className={`py-1 rounded-md text-[10px] font-pixel font-bold transition-colors cursor-pointer flex items-center justify-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60 ${
              activeTab === 'rituals'
                ? allRitualsDone
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/50'
                  : 'bg-amber-500/20 text-[#f5c84c] border border-amber-400/50'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            <span>RITUALS</span>
            <span className="tabular-nums opacity-85">{doneCount}/{totalRituals}</span>
          </button>
        </div>
      </div>

      {activeTab === 'rituals' ? (
        <div className="p-3 space-y-2.5">
          {/* Summary header + streak badge */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-pixel text-slate-300">DAILY CHECKLIST</span>
                <span
                  className={`px-1.5 py-0.5 rounded border text-[9px] font-pixel font-bold tabular-nums ${
                    allRitualsDone
                      ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300'
                      : 'bg-amber-500/15 border-amber-400/50 text-[#f5c84c]'
                  }`}
                >
                  {doneCount}/{totalRituals}
                </span>
              </div>
              {effectiveRituals.streakDays > 0 && (
                <span
                  className="px-1.5 py-0.5 rounded border bg-amber-500/15 border-amber-400/50 text-[#f5c84c] text-[9px] font-pixel font-bold tabular-nums"
                  title={`${effectiveRituals.streakDays}-day consecutive ritual streak`}
                >
                  🔥 {effectiveRituals.streakDays}d
                </span>
              )}
            </div>

            {/* Slim overall progress bar */}
            <div
              className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden"
              aria-hidden="true"
            >
              <div
                className={`h-full transition-[width] duration-300 ease-out ${
                  allRitualsDone ? 'bg-emerald-400' : 'bg-[#f5c84c]'
                }`}
                style={{ width: `${ritualPct}%` }}
              />
            </div>
          </div>

          {/* 4 concise checklist rows */}
          <ul className="space-y-1" aria-label="Daily cozy ritual goals">
            {checklist.map((item) => (
              <li
                key={item.id}
                className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded-md border text-[10px] transition-colors ${
                  item.done
                    ? 'bg-emerald-500/10 border-emerald-400/35 text-emerald-100'
                    : 'bg-white/[0.03] border-white/10 text-slate-300'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-3.5 h-3.5 shrink-0 rounded-[3px] border flex items-center justify-center text-[9px] leading-none font-bold ${
                      item.done
                        ? 'bg-emerald-400/20 border-emerald-400/70 text-emerald-300'
                        : 'border-white/20 bg-white/[0.02] text-transparent'
                    }`}
                    aria-hidden="true"
                  >
                    ✓
                  </span>
                  <span className="truncate font-pixel">{item.label}</span>
                </div>
                <span
                  className={`font-pixel font-bold tabular-nums shrink-0 ${
                    item.done ? 'text-emerald-300' : 'text-slate-400'
                  }`}
                >
                  {item.current}/{item.target}
                </span>
              </li>
            ))}
          </ul>

          {/* 4F Gym Stats 2×3 grid */}
          <div className="pt-2 border-t border-white/10 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-pixel text-slate-300">4F GYM STATS</span>
              <span
                className={`px-1.5 py-0.5 rounded border text-[9px] font-pixel font-bold tabular-nums ${
                  totalGymSessions > 0
                    ? 'bg-sky-500/15 border-sky-400/50 text-sky-200'
                    : 'bg-white/[0.04] border-white/10 text-slate-400'
                }`}
              >
                {totalGymSessions} {totalGymSessions === 1 ? 'session' : 'sessions'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1">
              {GYM_STAT_ITEMS.map(({ key, label }) => {
                const count = effectiveRituals.gym[key];
                const active = count > 0;
                return (
                  <div
                    key={key}
                    className={`flex items-center justify-between gap-1.5 px-2 py-1 rounded-md border text-[10px] ${
                      active
                        ? 'bg-sky-500/10 border-sky-400/35 text-slate-100'
                        : 'bg-white/[0.03] border-white/10 text-slate-400'
                    }`}
                  >
                    <span className="truncate">{label}</span>
                    <span
                      className={`font-pixel font-bold tabular-nums ${
                        active ? 'text-sky-200' : 'text-slate-500'
                      }`}
                    >
                      {count}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Personal Badges 4×2 shelf */}
          <div className="pt-2 border-t border-white/10 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-pixel text-slate-300">BADGES</span>
              <span
                className={`px-1.5 py-0.5 rounded border text-[9px] font-pixel font-bold tabular-nums ${
                  allBadgesUnlocked
                    ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300'
                    : unlockedBadgeCount > 0
                    ? 'bg-amber-500/15 border-amber-400/50 text-[#f5c84c]'
                    : 'bg-white/[0.04] border-white/10 text-slate-400'
                }`}
              >
                {unlockedBadgeCount}/{totalBadges}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1" role="list" aria-label="Personal badges">
              {badges.map((badge) => {
                const statusLabel = badge.unlocked ? 'Unlocked' : 'Locked';
                const tooltip = `${badge.label} — ${statusLabel}: ${badge.hint}${
                  badge.progress ? ` (${badge.progress})` : ''
                }`;
                const chipClass = badge.unlocked
                  ? badge.id === 'all_rounder' || allBadgesUnlocked
                    ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                    : 'bg-amber-500/15 border-amber-400/50 text-[#f5c84c]'
                  : 'bg-white/[0.02] border-white/10 text-slate-500';
                return (
                  <div
                    key={badge.id}
                    role="listitem"
                    title={tooltip}
                    aria-label={tooltip}
                    className={`flex flex-col items-center justify-center gap-0.5 px-0.5 py-1 rounded-md border min-w-0 transition-colors ${chipClass}`}
                  >
                    <span
                      className={`text-xs leading-none ${badge.unlocked ? '' : 'grayscale opacity-45'}`}
                      aria-hidden="true"
                    >
                      {badge.glyph}
                    </span>
                    <span className="font-pixel text-[8px] leading-tight tracking-tight w-full text-center truncate">
                      {badge.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
      <div className="p-3 space-y-3">
        {/* Circular progress + crisp MM:SS readout */}
        <div className="flex flex-col items-center">
          <div className="relative w-28 h-28 flex items-center justify-center">
            <svg
              className="w-28 h-28 -rotate-90"
              viewBox="0 0 112 112"
              aria-hidden="true"
            >
              <circle
                cx="56"
                cy="56"
                r={ringRadius}
                fill="none"
                stroke="rgba(255,255,255,0.08)"
                strokeWidth="7"
              />
              <circle
                cx="56"
                cy="56"
                r={ringRadius}
                fill="none"
                stroke={isFocus ? '#f5c84c' : '#34d399'}
                strokeWidth="7"
                strokeLinecap="square"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                className="transition-[stroke-dashoffset] duration-300 ease-linear"
              />
            </svg>
            <div
              role="timer"
              aria-live="off"
              aria-label={`${isFocus ? 'Focus' : 'Break'} timer ${formatMMSS(clampedRemaining)} remaining, ${running ? 'running' : 'paused'}`}
              className="absolute inset-0 flex flex-col items-center justify-center"
            >
              <div
                className={`font-pixel text-2xl font-bold tabular-nums leading-none ${
                  isFocus ? 'text-slate-50' : 'text-emerald-200'
                }`}
              >
                {formatMMSS(clampedRemaining)}
              </div>
              <div className="text-[9px] font-pixel text-slate-400 mt-1">
                {running ? (isFocus ? 'DEEP WORK' : 'RECHARGE') : 'PAUSED'}
              </div>
            </div>
          </div>

          {/* Subtle linear progress strip */}
          <div className="w-full h-1 bg-white/10 rounded-full overflow-hidden mt-1.5">
            <div
              className={`h-full transition-[width] duration-300 ease-linear ${
                isFocus ? 'bg-[#f5c84c]' : 'bg-emerald-400'
              }`}
              style={{ width: `${Math.round(progress * 100)}%` }}
            />
          </div>
        </div>

        {/* Transport controls */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleRun}
            className={`flex-1 py-1.5 rounded-md text-xs font-pixel font-bold cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60 ${
              running
                ? 'bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-slate-100'
                : isFocus
                ? 'bg-[#f5c84c] hover:bg-amber-300 text-[#1a1405]'
                : 'bg-emerald-400 hover:bg-emerald-300 text-[#052e16]'
            }`}
          >
            {running ? 'PAUSE' : 'START'}
          </button>
          <button
            type="button"
            onClick={onReset}
            className="px-2.5 py-1.5 rounded-md text-[10px] font-pixel bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 text-slate-300 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
            title="Reset current phase"
          >
            RESET
          </button>
          <button
            type="button"
            onClick={onSkipPhase}
            className="px-2.5 py-1.5 rounded-md text-[10px] font-pixel bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 text-slate-300 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
            title={isFocus ? 'Skip to break' : 'Skip to focus'}
          >
            SKIP
          </button>
        </div>

        {/* Preset pills */}
        <div className="grid grid-cols-3 gap-1">
          {POMODORO_PRESETS.map((preset) => {
            const active = preset.id === presetId;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectPreset(preset)}
                className={`py-1 rounded-md border text-[10px] font-pixel transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60 ${
                  active
                    ? isFocus
                      ? 'bg-amber-500/15 border-amber-400/70 text-[#f5c84c] font-bold'
                      : 'bg-emerald-500/15 border-emerald-400/70 text-emerald-300 font-bold'
                    : 'bg-white/[0.04] hover:bg-white/[0.09] border-white/10 text-slate-400 hover:text-slate-200'
                }`}
                title={`${preset.focusMin}m focus / ${preset.breakMin}m break`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {/* Optional Auto-Status */}
        <div className="pt-2 border-t border-white/10 space-y-1.5">
          <label className="flex items-center justify-between gap-2 cursor-pointer select-none">
            <span className="text-[10px] font-pixel text-slate-300">AUTO-STATUS</span>
            <input
              type="checkbox"
              checked={autoStatus}
              onChange={(e) => onToggleAutoStatus(e.target.checked)}
              className="accent-[#f5c84c] cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
            />
          </label>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] text-slate-400">
              {autoStatus
                ? `Focus → ${focusStatus === 'dnd' ? 'DND' : 'Working'} · Break → Break`
                : 'Keep current office status'}
            </span>
            {autoStatus && (
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  aria-pressed={focusStatus === 'working'}
                  onClick={() => onChangeFocusStatus('working')}
                  className={`px-1.5 py-0.5 rounded border text-[9px] font-pixel transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60 ${
                    focusStatus === 'working'
                      ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-300'
                      : 'bg-white/[0.04] border-white/10 text-slate-400 hover:text-slate-200 hover:bg-white/[0.08]'
                  }`}
                >
                  WRK
                </button>
                <button
                  type="button"
                  aria-pressed={focusStatus === 'dnd'}
                  onClick={() => onChangeFocusStatus('dnd')}
                  className={`px-1.5 py-0.5 rounded border text-[9px] font-pixel transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60 ${
                    focusStatus === 'dnd'
                      ? 'bg-rose-500/20 border-rose-400/60 text-rose-300'
                      : 'bg-white/[0.04] border-white/10 text-slate-400 hover:text-slate-200 hover:bg-white/[0.08]'
                  }`}
                >
                  DND
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
      )}
    </div>
  );
};
