import React from 'react';
import {
  AMBIENT_PRESETS,
  type AmbientChannel,
  type AmbientLevels,
} from '../audio/ambientEngine';

export interface AmbientMixerPopoverProps {
  levels: AmbientLevels;
  muted: boolean;
  playInBackground?: boolean;
  onTogglePlayInBackground?: (next: boolean) => void;
  onChangeLevels: (next: AmbientLevels) => void;
  onToggleMute: () => void;
  onClose: () => void;
}

const CHANNEL_META: ReadonlyArray<{
  key: AmbientChannel;
  label: string;
  icon: string;
  accent: string;
}> = [
  { key: 'rain', label: 'Rain on Window', icon: '🌧', accent: 'accent-sky-400' },
  { key: 'cafe', label: 'Cozy Café Hum', icon: '☕', accent: 'accent-amber-400' },
  { key: 'fireplace', label: 'Fireplace Crackle', icon: '🔥', accent: 'accent-orange-400' },
  { key: 'keyboard', label: 'Soft Keyboard', icon: '⌨', accent: 'accent-emerald-400' },
  { key: 'rooftop', label: 'Rooftop Wind & Crickets', icon: '🌙', accent: 'accent-indigo-400' },
];

function levelsMatch(a: AmbientLevels, b: AmbientLevels): boolean {
  return (
    a.rain === b.rain &&
    a.cafe === b.cafe &&
    a.fireplace === b.fireplace &&
    a.keyboard === b.keyboard &&
    a.rooftop === b.rooftop
  );
}

export const AmbientMixerPopover: React.FC<AmbientMixerPopoverProps> = ({
  levels,
  muted,
  playInBackground = false,
  onTogglePlayInBackground,
  onChangeLevels,
  onToggleMute,
  onClose,
}) => {
  const activeCount = CHANNEL_META.filter((c) => levels[c.key] > 0).length;

  return (
    <div
      className="fixed bottom-[118px] left-3 z-40 w-72 bg-[#0b1220]/95 backdrop-blur-md border border-white/15 rounded-xl shadow-2xl overflow-hidden"
      role="dialog"
      aria-label="Ambient Sound Mixer"
    >
      {/* Header */}
      <div className="px-3 py-2 bg-white/[0.04] border-b border-white/10 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-pixel text-[11px] font-bold text-sky-300">
            AMBIENT MIXER
          </span>
          <span
            className={`px-1.5 py-0.5 rounded text-[9px] font-pixel border ${
              activeCount > 0 && !muted
                ? 'bg-sky-500/15 border-sky-400/50 text-sky-300'
                : 'bg-white/[0.04] border-white/10 text-slate-400'
            }`}
          >
            {activeCount > 0 ? `${activeCount} ON` : 'OFF'}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-xs font-pixel text-slate-400 hover:text-white px-1 rounded transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/60"
          aria-label="Close ambient mixer"
        >
          ×
        </button>
      </div>

      <div className="p-3 space-y-3">
        {/* Global mute notice */}
        {muted && (
          <div className="px-2.5 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 flex items-center justify-between gap-2">
            <span className="text-[10px] font-pixel text-amber-200">
              GLOBAL MUTE ACTIVE
            </span>
            <button
              type="button"
              onClick={onToggleMute}
              className="px-1.5 py-0.5 rounded bg-amber-400 hover:bg-amber-300 text-[#1a1405] text-[9px] font-pixel font-bold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70"
            >
              UNMUTE
            </button>
          </div>
        )}

        {/* Preset chips */}
        <div className="grid grid-cols-2 gap-1.5">
          {AMBIENT_PRESETS.map((preset) => {
            const selected = levelsMatch(levels, preset.levels);
            const isOff = preset.id === 'off';
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={selected}
                onClick={() => onChangeLevels({ ...preset.levels })}
                title={preset.desc}
                className={`px-2 py-1 rounded-md border text-[10px] font-pixel truncate cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/60 ${
                  selected
                    ? isOff
                      ? 'bg-white/[0.1] border-white/25 text-slate-100 font-bold'
                      : 'bg-sky-500/15 border-sky-400/60 text-sky-200 font-bold'
                    : 'bg-white/[0.04] hover:bg-white/[0.09] border-white/10 text-slate-300'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {/* 5 Channel sliders */}
        <div className="space-y-2.5 pt-2 border-t border-white/10">
          {CHANNEL_META.map((ch) => {
            const val = Math.max(0, Math.min(100, Math.round(levels[ch.key])));
            return (
              <div key={ch.key} className="space-y-1">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-200 flex items-center gap-1.5 truncate">
                    <span className="text-xs leading-none" aria-hidden="true">
                      {ch.icon}
                    </span>
                    <span className="truncate">{ch.label}</span>
                  </span>
                  <span
                    className={`font-pixel text-[10px] tabular-nums ${
                      val > 0 && !muted ? 'text-sky-300' : 'text-slate-400'
                    }`}
                  >
                    {val}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={val}
                  aria-label={ch.label}
                  onChange={(e) => {
                    const nextVal = parseInt(e.target.value, 10);
                    onChangeLevels({
                      ...levels,
                      [ch.key]: Number.isFinite(nextVal) ? nextVal : 0,
                    });
                  }}
                  className={`w-full h-1.5 bg-white/10 rounded-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/60 ${ch.accent}`}
                />
              </div>
            );
          })}
        </div>

        {onTogglePlayInBackground && (
          <label className="flex items-center justify-between gap-2 pt-2 border-t border-white/10 cursor-pointer select-none">
            <span className="text-[10px] font-pixel text-slate-300">PLAY IN BACKGROUND</span>
            <input
              type="checkbox"
              checked={playInBackground}
              onChange={(e) => onTogglePlayInBackground(e.target.checked)}
              className="accent-sky-400 cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300/60"
            />
          </label>
        )}

        <div className="text-[9px] font-pixel text-slate-400 flex items-center justify-between pt-1.5 border-t border-white/10">
          <span>PROCEDURAL WEB AUDIO</span>
          <span>OPT-IN</span>
        </div>
      </div>
    </div>
  );
};
