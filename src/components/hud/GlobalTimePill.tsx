import React, { useEffect, useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import {
  DAY_START_MIN,
  EVENING_START_MIN,
  formatCountdown,
  getGlobalOfficeTime,
  NIGHT_START_MIN,
  type GlobalOfficeTime,
} from '../../engine/globalTime';
import type { LightingMode } from '../../types/office';
import { IconMoon, IconSun, IconSunset } from '../PixelIcons';

interface GlobalTimePillProps {
  lightingOverride: LightingMode | null;
  onSetLightingOverride: (mode: LightingMode | null) => void;
}

const MINUTES_PER_DAY = 24 * 60;
const DAY_START_PCT = (DAY_START_MIN / MINUTES_PER_DAY) * 100;
const EVENING_START_PCT = (EVENING_START_MIN / MINUTES_PER_DAY) * 100;
const NIGHT_START_PCT = (NIGHT_START_MIN / MINUTES_PER_DAY) * 100;

export const GlobalTimePill: React.FC<GlobalTimePillProps> = ({
  lightingOverride,
  onSetLightingOverride,
}) => {
  const [open, setOpen] = useState(false);
  const [clock, setClock] = useState<GlobalOfficeTime>(() => getGlobalOfficeTime());

  useEffect(() => {
    const id = window.setInterval(() => {
      setClock(getGlobalOfficeTime());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const effectiveLighting = lightingOverride ?? clock.lighting;
  const isSynced = lightingOverride === null;

  const PhaseIcon =
    effectiveLighting === 'day'
      ? IconSun
      : effectiveLighting === 'evening'
      ? IconSunset
      : IconMoon;

  const phaseIconColor =
    effectiveLighting === 'day'
      ? 'text-amber-300'
      : effectiveLighting === 'evening'
      ? 'text-orange-400'
      : 'text-sky-300';

  const markerPct = clock.cycleProgress * 100;

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          className="relative hud-glass hud-focus-ring h-12 rounded-xl pl-3 pr-3.5 flex items-center gap-2.5 overflow-hidden cursor-pointer hover:border-[var(--hud-border-strong)] transition"
          aria-label={`Global office time ${clock.formattedTime}, ${clock.phaseLabel} phase${
            isSynced ? ', synced globally' : `, previewing ${effectiveLighting}`
          }`}
        >
          <PhaseIcon className={`w-[18px] h-[18px] shrink-0 ${phaseIconColor}`} />
          <div className="leading-tight text-left">
            <div className="flex items-center gap-1.5">
              <span className="text-[13px] font-bold text-white tabular-nums whitespace-nowrap">
                {clock.formattedTime}
              </span>
              <span className="font-pixel text-[8px] px-1.5 py-0.5 rounded-md bg-white/10 text-[var(--hud-accent)] uppercase">
                {effectiveLighting}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-[10px] text-slate-300 whitespace-nowrap">
              <span
                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                  isSynced ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
                aria-hidden="true"
              />
              <span>
                {isSynced
                  ? `${clock.nextPhaseLabel} in ${formatCountdown(clock.secondsUntilNext)}`
                  : 'Local preview'}
              </span>
            </div>
          </div>

          {/* Thin phase progress underline */}
          <span
            className="absolute bottom-0 left-0 right-0 h-[2px] bg-white/10 pointer-events-none"
            aria-hidden="true"
          >
            <span
              className="block h-full transition-all duration-1000 linear"
              style={{
                width: `${Math.round(clock.phaseProgress * 100)}%`,
                backgroundColor: 'var(--hud-accent)',
              }}
            />
          </span>
        </button>
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          side="bottom"
          align="start"
          sideOffset={10}
          collisionPadding={12}
          className="hud-glass-strong z-50 w-80 rounded-xl p-4 text-slate-100 focus:outline-none"
        >
          <div className="flex items-center justify-between mb-3">
            <div>
              <div className="font-pixel text-[10px] text-[var(--hud-accent)] tracking-wide">
                GLOBAL OFFICE CLOCK
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                30-min cycle · Synced for everyone
              </div>
            </div>
            <div className="text-right">
              <div className="text-sm font-bold text-white tabular-nums">
                {clock.formattedTime}
              </div>
              <div className="text-[10px] text-emerald-300">
                {clock.phaseLabel}
              </div>
            </div>
          </div>

          {/* 24h cycle timeline bar */}
          <div className="mb-3">
            <div className="relative h-3 rounded-md overflow-hidden bg-slate-900/90 border border-white/12 flex">
              <div
                className="h-full bg-indigo-500/55"
                style={{ width: `${DAY_START_PCT}%` }}
              />
              <div
                className="h-full bg-amber-300/75"
                style={{ width: `${EVENING_START_PCT - DAY_START_PCT}%` }}
              />
              <div
                className="h-full bg-orange-400/80"
                style={{ width: `${NIGHT_START_PCT - EVENING_START_PCT}%` }}
              />
              <div
                className="h-full bg-indigo-500/55 flex-1"
              />
              <span
                className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_8px_#fff]"
                style={{ left: `${markerPct}%` }}
                aria-hidden="true"
              />
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400">
              <span>Night</span>
              <span>Day (~14m)</span>
              <span>Eve (~4m)</span>
              <span className="text-slate-200 font-medium">
                {clock.nextPhaseLabel}: {formatCountdown(clock.secondsUntilNext)}
              </span>
            </div>
          </div>

          {/* Sync vs temporary local preview */}
          <div className="pt-3 border-t border-white/10 space-y-2">
            <button
              type="button"
              onClick={() => onSetLightingOverride(null)}
              aria-pressed={isSynced}
              className={`hud-focus-ring w-full py-2 px-3 rounded-xl text-xs font-medium border flex items-center justify-between cursor-pointer transition ${
                isSynced
                  ? 'bg-[var(--hud-accent-soft)] border-[var(--hud-accent)] text-white'
                  : 'bg-white/[0.05] border-white/10 text-slate-300 hover:bg-white/[0.1]'
              }`}
            >
              <span className="flex items-center gap-2">
                <span
                  className={`w-2 h-2 rounded-full ${
                    isSynced ? 'bg-emerald-400' : 'bg-slate-500'
                  }`}
                />
                <span>Global Sync (Auto)</span>
              </span>
              <span className="font-pixel text-[9px] text-[var(--hud-accent)]">
                {isSynced ? 'ACTIVE' : 'RESET'}
              </span>
            </button>

            <div className="text-[10px] font-pixel text-slate-400 pt-1">
              LOCAL PREVIEW ONLY
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(['day', 'evening', 'night'] as LightingMode[]).map((mode) => {
                const active = lightingOverride === mode;
                const Icon = mode === 'day' ? IconSun : mode === 'evening' ? IconSunset : IconMoon;
                return (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onSetLightingOverride(mode)}
                    className={`hud-focus-ring py-2 rounded-xl border text-xs flex flex-col items-center gap-1 capitalize cursor-pointer transition ${
                      active
                        ? 'bg-[var(--hud-accent-soft)] border-[var(--hud-accent)] text-white font-semibold'
                        : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.09]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{mode}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
};
