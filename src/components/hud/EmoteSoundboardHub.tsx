import React, { useEffect, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { useHudStore } from '../../store/hudStore';
import { EMOTE_META, type EmoteId } from '../../types/avatar';
import {
  MEME_SOUND_LIST,
  SOUNDBOARD_COOLDOWN_MS,
  type MemeSoundId,
} from '../../types/soundboard';
import { IconClose, IconSmile, IconSoundOn } from '../PixelIcons';

interface EmoteSoundboardHubProps {
  open: boolean;
  onSelectEmote: (emote: EmoteId) => void;
  onTriggerSoundboard: (soundId: MemeSoundId) => void;
  onClose: () => void;
}

const EMOTE_DETAILS: Record<EmoteId, { hint: string; accent: string }> = {
  wave: { hint: 'Stars', accent: '#fde047' },
  dance: { hint: 'Groove', accent: '#f472b6' },
  coffee: { hint: 'Steam', accent: '#fb923c' },
  heart: { hint: 'Hearts', accent: '#fb7185' },
  sweat: { hint: 'Slide', accent: '#60a5fa' },
  party: { hint: 'Confetti', accent: '#4ade80' },
  focus: { hint: 'Charge', accent: '#38bdf8' },
};

const EMOTE_IDS: EmoteId[] = ['wave', 'dance', 'coffee', 'heart', 'sweat', 'party', 'focus'];

export const EmoteSoundboardHub: React.FC<EmoteSoundboardHubProps> = ({
  open,
  onSelectEmote,
  onTriggerSoundboard,
  onClose,
}) => {
  const emoteTab = useHudStore((s) => s.emoteTab);
  const setEmoteTab = useHudStore((s) => s.setEmoteTab);
  const cooldownUntil = useHudStore((s) => s.soundboardCooldownUntil);

  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!open || cooldownUntil <= Date.now()) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      const cur = Date.now();
      setNowMs(cur);
      if (cur >= cooldownUntil) window.clearInterval(id);
    }, 60);
    return () => window.clearInterval(id);
  }, [open, cooldownUntil]);

  const remainingMs = Math.max(0, cooldownUntil - nowMs);
  const onCooldown = remainingMs > 0;
  const cooldownPct = Math.min(100, (remainingMs / SOUNDBOARD_COOLDOWN_MS) * 100);

  return (
    <AnimatePresence>
      {open && (
        <>
          <m.div
            key="emote-hub-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            onClick={onClose}
            className="fixed inset-0 z-30 bg-black/20"
            aria-hidden="true"
          />

          <m.div
            key="emote-hub-panel"
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 440, damping: 30 }}
            role="dialog"
            aria-label="Emotes and meme soundboard"
            className="fixed bottom-20 left-1/2 -translate-x-1/2 z-40 w-[min(30rem,calc(100vw-1.5rem))] hud-glass-strong rounded-xl p-3.5"
          >
            {/* Header tabs */}
            <div className="flex items-center gap-2 mb-3">
              <div className="flex-1 bg-black/30 border border-white/10 rounded-lg p-1 flex items-center gap-1">
                <button
                  type="button"
                  aria-pressed={emoteTab === 'emotes'}
                  onClick={() => setEmoteTab('emotes')}
                  className={`flex-1 h-8 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                    emoteTab === 'emotes'
                      ? 'bg-[var(--hud-accent)] text-[var(--hud-accent-ink)]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <IconSmile className="w-4 h-4" />
                  <span>Emotes</span>
                  <span className={`font-pixel text-[8px] px-1 rounded ${emoteTab === 'emotes' ? 'bg-black/15' : 'bg-white/10 text-slate-300'}`}>
                    1-7
                  </span>
                </button>
                <button
                  type="button"
                  aria-pressed={emoteTab === 'soundboard'}
                  onClick={() => setEmoteTab('soundboard')}
                  className={`flex-1 h-8 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                    emoteTab === 'soundboard'
                      ? 'bg-[var(--hud-accent)] text-[var(--hud-accent-ink)]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  <IconSoundOn className="w-4 h-4" />
                  <span>Meme SFX</span>
                  <span className={`font-pixel text-[8px] px-1 rounded ${emoteTab === 'soundboard' ? 'bg-black/15' : 'bg-white/10 text-slate-300'}`}>
                    LIVE
                  </span>
                </button>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close emotes and soundboard"
                className="hud-focus-ring w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer shrink-0"
              >
                <IconClose className="w-4 h-4" />
              </button>
            </div>

            {emoteTab === 'emotes' ? (
              <div className="grid grid-cols-4 gap-2">
                {EMOTE_IDS.map((id, idx) => {
                  const em = EMOTE_META[id];
                  const detail = EMOTE_DETAILS[id];
                  return (
                    <m.button
                      key={id}
                      type="button"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: idx * 0.02 }}
                      whileHover={{ scale: 1.05, y: -2 }}
                      whileTap={{ scale: 0.95 }}
                      onClick={() => {
                        onSelectEmote(id);
                        onClose();
                      }}
                      className="hud-focus-ring relative flex flex-col items-center gap-1 py-2.5 px-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.11] border border-white/10 cursor-pointer transition-colors"
                      style={{
                        boxShadow: `inset 0 0 0 0 ${detail.accent}`,
                      }}
                    >
                      <span className="absolute top-1.5 right-1.5 hud-kbd min-w-[16px] h-[16px] text-[8px] px-1">
                        {em.key}
                      </span>
                      <span className="text-2xl leading-none" aria-hidden="true">
                        {em.icon}
                      </span>
                      <span className="text-xs font-semibold text-white leading-tight">
                        {em.label}
                      </span>
                      <span
                        className="text-[10px] font-medium leading-none"
                        style={{ color: detail.accent }}
                      >
                        {detail.hint}
                      </span>
                    </m.button>
                  );
                })}

                {/* Shortcut pad jumping to Meme SFX */}
                <button
                  type="button"
                  onClick={() => setEmoteTab('soundboard')}
                  className="hud-focus-ring flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-xl bg-[var(--hud-accent-soft)] hover:bg-white/[0.14] border border-[var(--hud-border-strong)] cursor-pointer transition"
                >
                  <span className="text-xl leading-none" aria-hidden="true">
                    🔊
                  </span>
                  <span className="text-xs font-semibold text-[var(--hud-accent)] leading-tight">
                    SFX Board
                  </span>
                  <span className="text-[10px] text-slate-300 leading-none">
                    8 memes →
                  </span>
                </button>
              </div>
            ) : (
              <div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {MEME_SOUND_LIST.map((s) => (
                    <m.button
                      key={s.id}
                      type="button"
                      disabled={onCooldown}
                      whileHover={onCooldown ? undefined : { scale: 1.04, y: -2 }}
                      whileTap={onCooldown ? undefined : { scale: 0.94 }}
                      onClick={() => {
                        if (onCooldown) return;
                        onTriggerSoundboard(s.id);
                      }}
                      className={`hud-focus-ring relative flex flex-col items-center gap-1 py-2.5 px-2 rounded-xl border text-center transition ${
                        onCooldown
                          ? 'bg-white/[0.03] border-white/[0.07] opacity-55 cursor-not-allowed'
                          : 'bg-white/[0.05] hover:bg-white/[0.12] border-white/12 cursor-pointer'
                      }`}
                      style={
                        onCooldown
                          ? undefined
                          : { borderColor: `${s.accent}55` }
                      }
                    >
                      <span className="text-2xl leading-none" aria-hidden="true">
                        {s.icon}
                      </span>
                      <span className="text-xs font-semibold text-white leading-tight">
                        {s.label}
                      </span>
                      <span
                        className="font-pixel text-[8px] leading-tight truncate max-w-full"
                        style={{ color: s.accent }}
                      >
                        {s.caption}
                      </span>
                    </m.button>
                  ))}
                </div>

                {/* Cooldown bar + live broadcast caption */}
                <div className="mt-3 pt-2.5 border-t border-white/10">
                  {onCooldown ? (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[10px] text-amber-200 font-pixel">
                        <span>COOLDOWN</span>
                        <span>{(remainingMs / 1000).toFixed(1)}s</span>
                      </div>
                      <div className="h-1.5 rounded-sm bg-white/10 overflow-hidden">
                        <div
                          className="h-full bg-[var(--hud-accent)] transition-all duration-75"
                          style={{ width: `${cooldownPct}%` }}
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between text-[11px] text-slate-300">
                      <span className="flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-400" aria-hidden="true" />
                        <span>Plays live for everyone in the office</span>
                      </span>
                      <span className="font-pixel text-[8px] text-slate-400">2.5S CD</span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </m.div>
        </>
      )}
    </AnimatePresence>
  );
};
