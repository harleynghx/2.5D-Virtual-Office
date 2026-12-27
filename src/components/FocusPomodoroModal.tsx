import React from 'react';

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

export interface FocusPomodoroModalProps {
  phase: PomodoroPhase;
  running: boolean;
  remainingSec: number;
  totalSec: number;
  presetId: string;
  completedSessions: number;
  autoStatus: boolean;
  focusStatus: 'working' | 'dnd';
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
  onToggleRun,
  onReset,
  onSkipPhase,
  onSelectPreset,
  onToggleAutoStatus,
  onChangeFocusStatus,
  onClose,
}) => {
  const safeTotal = Math.max(1, totalSec);
  const clampedRemaining = Math.max(0, Math.min(safeTotal, remainingSec));
  const progress = Math.max(0, Math.min(1, (safeTotal - clampedRemaining) / safeTotal));
  const isFocus = phase === 'focus';

  const ringRadius = 46;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - progress);

  return (
    <div
      className="fixed bottom-[118px] left-3 z-40 w-72 bg-[#0b1220]/95 backdrop-blur-md border border-white/15 rounded-xl shadow-2xl overflow-hidden"
      role="dialog"
      aria-label="Focus Pomodoro Timer"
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
    </div>
  );
};
