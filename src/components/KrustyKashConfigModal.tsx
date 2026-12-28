import React, { useEffect, useMemo, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  BASE_AMOUNT_PRESETS,
  clampBaseAmount,
  clampMultiplier,
  computeEffectiveKrustyKash,
  DEFAULT_KRUSTY_KASH_CONFIG,
  formatMultiplier,
  KRUSTY_KASH_SOURCES,
  MULTIPLIER_PRESETS,
  normalizeKrustyKashConfig,
  type KrustyKashConfig,
  type KrustyKashSourceId,
} from '../types/krustyKash';
import { KrustyKashIcon } from './KrustyKashIcon';
import { IconClose, IconSword } from './PixelIcons';

interface KrustyKashConfigModalProps {
  config: KrustyKashConfig;
  onSave: (next: KrustyKashConfig) => Promise<void>;
  onClose: () => void;
}

const EVENT_LABEL_CHIPS = ['Normal', '2x Weekend', 'Happy Hour', 'Finals'] as const;

export const KrustyKashConfigModal: React.FC<KrustyKashConfigModalProps> = ({
  config,
  onSave,
  onClose,
}) => {
  const [draft, setDraft] = useState<KrustyKashConfig>(() =>
    normalizeKrustyKashConfig(config)
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const normalizedIncoming = useMemo(
    () => normalizeKrustyKashConfig(config),
    [config]
  );

  const serializeDraft = (c: KrustyKashConfig) =>
    JSON.stringify({
      globalMultiplier: c.globalMultiplier,
      eventLabel: c.eventLabel.trim(),
      sources: c.sources,
    });

  const dirty = serializeDraft(draft) !== serializeDraft(normalizedIncoming);

  useEffect(() => {
    if (!dirty) {
      setDraft(normalizedIncoming);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [normalizedIncoming]);

  const updateSource = (
    sourceId: KrustyKashSourceId,
    patch: Partial<KrustyKashConfig['sources'][KrustyKashSourceId]>
  ) => {
    setDraft((prev) => ({
      ...prev,
      sources: {
        ...prev.sources,
        [sourceId]: {
          ...prev.sources[sourceId],
          ...patch,
        },
      },
    }));
  };

  const handleSave = async () => {
    setError(null);
    setSaving(true);
    try {
      await onSave(normalizeKrustyKashConfig(draft));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save configuration');
    } finally {
      setSaving(false);
    }
  };

  const handleResetDefaults = () => {
    setError(null);
    setDraft(normalizeKrustyKashConfig(DEFAULT_KRUSTY_KASH_CONFIG));
  };

  return (
    <Dialog.Root open onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[3px]" />
        <Dialog.Content
          data-hud-modal="true"
          className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-[min(46rem,calc(100vw-2rem))] max-h-[90vh] hud-glass-strong rounded-xl border border-emerald-400/30 overflow-hidden flex flex-col focus:outline-none text-slate-100"
        >
          {/* Header */}
          <div className="px-6 py-4 bg-white/[0.03] border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-12 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center shrink-0">
                <KrustyKashIcon className="w-10 h-7 drop-shadow-[0_2px_8px_rgba(74,222,128,0.45)]" />
              </div>
              <div className="min-w-0">
                <Dialog.Title className="font-pixel text-sm font-bold text-emerald-300 tracking-wide truncate">
                  KRUSTY KASH CONFIG
                </Dialog.Title>
                <Dialog.Description className="text-xs text-slate-400 mt-0.5 truncate">
                  Configure all earning ways, base rewards &amp; multipliers — synced live to everyone
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close Krusty Kash config"
                className="hud-focus-ring w-9 h-9 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer transition shrink-0"
              >
                <IconClose className="w-4 h-4" />
              </button>
            </Dialog.Close>
          </div>

          {/* Body */}
          <div className="p-6 space-y-5 overflow-y-auto">
            {error && (
              <div className="rounded-xl bg-rose-500/15 border border-rose-400/40 text-rose-200 text-xs px-4 py-2.5">
                {error}
              </div>
            )}

            {/* Section 1: Global Multiplier & Event Boost */}
            <section className="rounded-xl bg-white/[0.04] border border-emerald-400/25 p-4 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-pixel text-[11px] text-emerald-200 tracking-wide">
                    GLOBAL MULTIPLIER &amp; EVENT BOOST
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Applies on top of every earning method&apos;s base reward and source multiplier.
                  </p>
                </div>
                <span
                  className={`font-pixel text-xs font-bold px-2.5 py-1 rounded-lg border tabular-nums ${
                    draft.globalMultiplier > 1
                      ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                      : 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                  }`}
                >
                  {formatMultiplier(draft.globalMultiplier)}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {MULTIPLIER_PRESETS.map((preset) => {
                  const active = draft.globalMultiplier === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({ ...prev, globalMultiplier: preset }))
                      }
                      className={`hud-focus-ring h-9 px-3.5 rounded-lg border text-xs font-bold tabular-nums cursor-pointer transition ${
                        active
                          ? 'bg-emerald-500/25 border-emerald-400 text-emerald-100'
                          : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.09]'
                      }`}
                    >
                      {formatMultiplier(preset)}
                    </button>
                  );
                })}
                <div className="flex items-center gap-1.5 ml-auto">
                  <label
                    htmlFor="kk-global-mult"
                    className="text-[11px] text-slate-400 whitespace-nowrap"
                  >
                    Custom
                  </label>
                  <input
                    id="kk-global-mult"
                    type="number"
                    min={0.5}
                    max={10}
                    step={0.5}
                    value={draft.globalMultiplier}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        globalMultiplier: clampMultiplier(e.target.value),
                      }))
                    }
                    className="w-20 h-9 rounded-lg bg-black/35 border border-white/15 px-2.5 text-xs font-bold text-white tabular-nums text-right focus:outline-none focus:border-emerald-400"
                  />
                  <span className="text-xs text-slate-400">×</span>
                </div>
              </div>

              <div className="pt-2 border-t border-white/10 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <label
                    htmlFor="kk-event-label"
                    className="text-[11px] font-medium text-slate-300 whitespace-nowrap"
                  >
                    Event Label
                  </label>
                  <input
                    id="kk-event-label"
                    type="text"
                    maxLength={32}
                    value={draft.eventLabel}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, eventLabel: e.target.value }))
                    }
                    placeholder="e.g. Double Kash Hour"
                    className="flex-1 min-w-[180px] h-9 rounded-lg bg-black/30 border border-white/15 px-3 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-emerald-400"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {EVENT_LABEL_CHIPS.map((chip) => {
                    const value = chip === 'Normal' ? '' : chip;
                    const active = draft.eventLabel.trim() === value;
                    return (
                      <button
                        key={chip}
                        type="button"
                        onClick={() =>
                          setDraft((prev) => ({ ...prev, eventLabel: value }))
                        }
                        className={`px-2.5 py-1 rounded-md border text-[11px] cursor-pointer transition ${
                          active
                            ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-100'
                            : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.09]'
                        }`}
                      >
                        {chip}
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Section 2: All Earning Ways */}
            <section className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <h3 className="font-pixel text-[11px] text-slate-200 tracking-wide">
                  ALL EARNING WAYS ({KRUSTY_KASH_SOURCES.length})
                </h3>
                <span className="text-[11px] text-slate-400">
                  Formula: round(Base × Source × Global)
                </span>
              </div>

              {KRUSTY_KASH_SOURCES.map((source) => {
                const rule = draft.sources[source.id];
                const effective = computeEffectiveKrustyKash(draft, source.id);
                const paused = !rule.enabled || effective === 0;

                return (
                  <div
                    key={source.id}
                    className={`rounded-xl border p-4 space-y-4 transition ${
                      rule.enabled
                        ? 'bg-white/[0.04] border-white/12'
                        : 'bg-white/[0.02] border-white/8 opacity-80'
                    }`}
                  >
                    {/* Source header row */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-lg bg-rose-500/15 border border-rose-400/35 flex items-center justify-center text-rose-300 shrink-0">
                          <IconSword className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-white">
                              {source.title}
                            </span>
                            <span className="font-pixel text-[8px] px-1.5 py-0.5 rounded-md bg-white/10 border border-white/10 text-slate-300 uppercase">
                              {source.category}
                            </span>
                          </div>
                          <p className="text-xs text-slate-400 mt-0.5">
                            {source.subtitle}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        aria-pressed={rule.enabled}
                        onClick={() =>
                          updateSource(source.id, { enabled: !rule.enabled })
                        }
                        className={`hud-focus-ring h-8 px-3 rounded-lg border font-pixel text-[9px] font-bold cursor-pointer transition shrink-0 ${
                          rule.enabled
                            ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200 hover:bg-emerald-500/30'
                            : 'bg-slate-800/80 border-white/15 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {rule.enabled ? 'ENABLED' : 'PAUSED'}
                      </button>
                    </div>

                    {/* Two-column controls grid */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Base Reward */}
                      <div className="rounded-lg bg-black/25 border border-white/10 p-3 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <label
                            htmlFor={`kk-base-${source.id}`}
                            className="font-pixel text-[9px] text-slate-300 uppercase"
                          >
                            Base Reward
                          </label>
                          <span className="text-[11px] text-slate-400">0–100</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            aria-label="Decrease base reward"
                            onClick={() =>
                              updateSource(source.id, {
                                baseAmount: clampBaseAmount(rule.baseAmount - 1),
                              })
                            }
                            className="w-9 h-9 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-white font-bold cursor-pointer"
                          >
                            −
                          </button>
                          <input
                            id={`kk-base-${source.id}`}
                            type="number"
                            min={0}
                            max={100}
                            step={1}
                            value={rule.baseAmount}
                            onChange={(e) =>
                              updateSource(source.id, {
                                baseAmount: clampBaseAmount(e.target.value),
                              })
                            }
                            className="flex-1 h-9 rounded-lg bg-black/40 border border-white/15 px-3 text-sm font-black text-white text-center tabular-nums focus:outline-none focus:border-emerald-400"
                          />
                          <button
                            type="button"
                            aria-label="Increase base reward"
                            onClick={() =>
                              updateSource(source.id, {
                                baseAmount: clampBaseAmount(rule.baseAmount + 1),
                              })
                            }
                            className="w-9 h-9 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-white font-bold cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {BASE_AMOUNT_PRESETS.map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() =>
                                updateSource(source.id, { baseAmount: preset })
                              }
                              className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold tabular-nums cursor-pointer transition ${
                                rule.baseAmount === preset
                                  ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-100'
                                  : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.09]'
                              }`}
                            >
                              {preset}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Source Multiplier */}
                      <div className="rounded-lg bg-black/25 border border-white/10 p-3 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <label
                            htmlFor={`kk-mult-${source.id}`}
                            className="font-pixel text-[9px] text-slate-300 uppercase"
                          >
                            Source Multiplier
                          </label>
                          <span className="text-[11px] text-slate-400">0.5×–10×</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            id={`kk-mult-${source.id}`}
                            type="number"
                            min={0.5}
                            max={10}
                            step={0.5}
                            value={rule.multiplier}
                            onChange={(e) =>
                              updateSource(source.id, {
                                multiplier: clampMultiplier(e.target.value),
                              })
                            }
                            className="flex-1 h-9 rounded-lg bg-black/40 border border-white/15 px-3 text-sm font-black text-white text-center tabular-nums focus:outline-none focus:border-emerald-400"
                          />
                          <span className="text-xs font-bold text-slate-400 px-1">×</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {MULTIPLIER_PRESETS.map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              onClick={() =>
                                updateSource(source.id, { multiplier: preset })
                              }
                              className={`px-2 py-1 rounded-md border text-[11px] font-semibold tabular-nums cursor-pointer transition ${
                                rule.multiplier === preset
                                  ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-100'
                                  : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.09]'
                              }`}
                            >
                              {formatMultiplier(preset)}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Live Reward Preview Bar */}
                    <div
                      className={`rounded-lg border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 ${
                        paused
                          ? 'bg-slate-900/60 border-white/10 text-slate-400'
                          : 'bg-emerald-500/12 border-emerald-400/35 text-emerald-100'
                      }`}
                    >
                      <span className="text-[11px] font-mono">
                        Base {rule.baseAmount} × Source {formatMultiplier(rule.multiplier)} × Global {formatMultiplier(draft.globalMultiplier)}
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-pixel text-xs font-black tabular-nums">
                        <KrustyKashIcon className="w-5 h-4 shrink-0" />
                        {paused ? (
                          <span>PAUSED · 0</span>
                        ) : (
                          <span className="text-emerald-300">+{effective} Krusty Kash</span>
                        )}
                      </span>
                    </div>
                  </div>
                );
              })}

              <p className="text-[11px] text-slate-400 px-1">
                New earning methods added to the office will appear here automatically.
              </p>
            </section>
          </div>

          {/* Footer */}
          <div className="px-6 py-3.5 bg-white/[0.03] border-t border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <button
              type="button"
              onClick={handleResetDefaults}
              className="hud-focus-ring rounded-lg px-3.5 py-2 bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-xs font-semibold text-slate-200 cursor-pointer transition"
            >
              Reset Defaults
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="hud-focus-ring rounded-lg px-4 py-2 bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-semibold text-slate-300 cursor-pointer transition"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving || !dirty}
                onClick={handleSave}
                className="hud-focus-ring rounded-lg px-5 py-2 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-45 disabled:hover:bg-emerald-400 text-emerald-950 font-pixel text-[11px] font-bold cursor-pointer transition"
              >
                {saving ? 'SAVING...' : 'SAVE & APPLY LIVE'}
              </button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
