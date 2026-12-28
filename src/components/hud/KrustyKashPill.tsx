import React, { useEffect, useRef, useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import { AnimatePresence, m } from 'motion/react';
import {
  computeCombinedMultiplier,
  computeEffectiveKrustyKash,
  formatMultiplier,
  KRUSTY_KASH_SOURCES,
  type KrustyKashConfig,
} from '../../types/krustyKash';
import { KrustyKashIcon } from '../KrustyKashIcon';
import { IconSword } from '../PixelIcons';

interface KrustyKashPillProps {
  balance: number;
  config: KrustyKashConfig;
  canConfigure: boolean;
  onOpenConfig: () => void;
}

export const KrustyKashPill: React.FC<KrustyKashPillProps> = ({
  balance,
  config,
  canConfigure,
  onOpenConfig,
}) => {
  const [open, setOpen] = useState(false);
  const [deltaPop, setDeltaPop] = useState<number | null>(null);
  const prevBalanceRef = useRef(balance);
  const popTimerRef = useRef<number | null>(null);

  const duelCombinedMult = computeCombinedMultiplier(config, 'duel_win');
  const activeBoostMult = Math.max(config.globalMultiplier, duelCombinedMult);
  const hasBoost = activeBoostMult > 1;

  useEffect(() => {
    const prev = prevBalanceRef.current;
    prevBalanceRef.current = balance;
    if (balance > prev) {
      setDeltaPop(balance - prev);
      if (popTimerRef.current !== null) window.clearTimeout(popTimerRef.current);
      popTimerRef.current = window.setTimeout(() => {
        setDeltaPop(null);
        popTimerRef.current = null;
      }, 2200);
    }
  }, [balance]);

  useEffect(() => {
    return () => {
      if (popTimerRef.current !== null) window.clearTimeout(popTimerRef.current);
    };
  }, []);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          title="Krusty Kash — Ultra-rare currency · Click for earning rates"
          aria-label={`Krusty Kash balance: ${balance}`}
          className={`relative hud-glass hud-focus-ring h-12 rounded-xl pl-2.5 pr-3 flex items-center gap-2 cursor-pointer border transition ${
            hasBoost
              ? 'border-amber-400/50 hover:border-amber-300/80 shadow-[0_0_18px_rgba(251,191,36,0.2)]'
              : balance > 0
              ? 'border-emerald-400/45 hover:border-emerald-300/75 shadow-[0_0_16px_rgba(74,222,128,0.16)]'
              : 'border-emerald-400/30 hover:border-emerald-300/60'
          }`}
        >
          <KrustyKashIcon className="w-8 h-6 shrink-0 drop-shadow-[0_2px_6px_rgba(74,222,128,0.45)]" />
          <div className="leading-tight text-left">
            <div className="flex items-center gap-1.5">
              <span className="text-[15px] font-black text-emerald-300 tabular-nums leading-none">
                {balance}
              </span>
              {hasBoost ? (
                <span className="font-pixel text-[8px] px-1.5 py-0.5 rounded-md bg-amber-500/22 border border-amber-400/45 text-amber-200 uppercase leading-none tabular-nums">
                  {formatMultiplier(activeBoostMult)}
                </span>
              ) : (
                <span className="font-pixel text-[8px] px-1.5 py-0.5 rounded-md bg-emerald-500/18 border border-emerald-400/35 text-emerald-200 uppercase leading-none">
                  RARE
                </span>
              )}
            </div>
            <div className="text-[10px] font-medium text-emerald-100/80 whitespace-nowrap mt-0.5">
              Krusty Kash
            </div>
          </div>

          <AnimatePresence>
            {deltaPop !== null && (
              <m.span
                key={`kk-pop-${balance}`}
                initial={{ opacity: 0, y: 6, scale: 0.85 }}
                animate={{ opacity: 1, y: -18, scale: 1 }}
                exit={{ opacity: 0, y: -30, scale: 0.9 }}
                transition={{ duration: 0.35 }}
                className="pointer-events-none absolute -top-2 right-2 px-1.5 py-0.5 rounded-md bg-emerald-400 text-emerald-950 font-pixel text-[9px] font-black shadow-[0_4px_12px_rgba(74,222,128,0.6)]"
              >
                +{deltaPop}
              </m.span>
            )}
          </AnimatePresence>
        </button>
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          side="bottom"
          align="start"
          sideOffset={10}
          collisionPadding={12}
          className="hud-glass-strong z-50 w-76 rounded-xl p-4 text-slate-100 border border-emerald-400/30 focus:outline-none"
        >
          <div className="flex items-center gap-3 pb-3 border-b border-white/10">
            <div className="w-14 h-12 rounded-xl bg-emerald-500/12 border border-emerald-400/35 flex items-center justify-center shrink-0">
              <KrustyKashIcon className="w-12 h-9 drop-shadow-[0_3px_8px_rgba(74,222,128,0.5)]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-pixel text-[10px] text-emerald-300 tracking-wide">
                  KRUSTY KASH
                </span>
                <span className="font-pixel text-[8px] px-1.5 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/35 text-emerald-200">
                  ULTRA RARE
                </span>
              </div>
              <div className="text-xl font-black text-white tabular-nums mt-0.5 leading-tight">
                {balance}{' '}
                <span className="text-xs font-semibold text-emerald-200/80">
                  Krusty Kash
                </span>
              </div>
            </div>
          </div>

          {config.globalMultiplier > 1 && (
            <div className="mt-3 rounded-lg bg-amber-500/15 border border-amber-400/40 px-3 py-2 flex items-center justify-between gap-2">
              <span className="font-pixel text-[9px] font-bold text-amber-200">
                {formatMultiplier(config.globalMultiplier)} GLOBAL BOOST
              </span>
              {config.eventLabel && (
                <span className="text-[11px] font-semibold text-amber-100 truncate">
                  {config.eventLabel}
                </span>
              )}
            </div>
          )}

          <p className="mt-3 text-xs text-slate-300 leading-relaxed">
            Ultra-rare office currency. Most teammates only ever hold a handful.
          </p>

          <div className="mt-3 pt-3 border-t border-white/10 space-y-2">
            <div className="font-pixel text-[9px] text-slate-400 tracking-wide">
              HOW TO EARN
            </div>
            {KRUSTY_KASH_SOURCES.map((source) => {
              const eff = computeEffectiveKrustyKash(config, source.id);
              const mult = computeCombinedMultiplier(config, source.id);
              return (
                <div
                  key={source.id}
                  className="rounded-xl bg-emerald-500/10 border border-emerald-400/25 px-3 py-2.5 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <IconSword className="w-4 h-4 text-rose-300 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-100 truncate">
                        {source.title}
                      </div>
                      {mult > 1 && eff > 0 && (
                        <div className="text-[10px] text-amber-200 font-semibold tabular-nums">
                          {formatMultiplier(mult)} multiplier active
                        </div>
                      )}
                    </div>
                  </div>
                  {eff > 0 ? (
                    <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/35 text-[11px] font-black text-emerald-200 tabular-nums shrink-0">
                      <KrustyKashIcon className="w-4 h-3" />
                      <span>+{eff}</span>
                    </span>
                  ) : (
                    <span className="px-2 py-1 rounded-lg bg-slate-800/80 border border-white/15 text-[10px] font-pixel text-slate-400 shrink-0">
                      PAUSED
                    </span>
                  )}
                </div>
              );
            })}
          </div>

          {canConfigure && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenConfig();
              }}
              className="mt-3 w-full hud-focus-ring rounded-xl bg-emerald-400/20 hover:bg-emerald-400/30 border border-emerald-400/45 py-2 px-3 flex items-center justify-center gap-2 text-xs font-bold text-emerald-200 cursor-pointer transition"
            >
              <KrustyKashIcon className="w-4 h-3 shrink-0" />
              <span>Configure Rewards &amp; Multipliers</span>
            </button>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
};
