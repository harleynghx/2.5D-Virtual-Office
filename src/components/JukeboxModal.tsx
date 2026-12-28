import React, { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { JUKEBOX_TRACKS, soundEngine } from '../audio/soundEngine';
import { IconClose, IconMusic } from './PixelIcons';

interface JukeboxModalProps {
  playing: boolean;
  trackIndex: number;
  onTogglePlay: (playing: boolean, trackIndex: number) => void;
  onClose: () => void;
}

export const JukeboxModal: React.FC<JukeboxModalProps> = ({
  playing,
  trackIndex,
  onTogglePlay,
  onClose,
}) => {
  const [volume, setVolume] = useState(soundEngine.getJukeboxVolume());

  return (
    <Dialog.Root open onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[3px]" />
        <Dialog.Content
          data-hud-modal="true"
          className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-[min(28rem,calc(100vw-2rem))] max-h-[90vh] hud-glass-strong rounded-3xl overflow-hidden flex flex-col focus:outline-none text-slate-100 border-pink-400/30"
        >
          {/* Header */}
          <div className="px-6 py-4 bg-white/[0.03] border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-2xl bg-pink-500/18 border border-pink-400/40 flex items-center justify-center text-pink-300 shrink-0">
                {playing ? (
                  <span className="flex items-end gap-[2px] h-3.5" aria-hidden="true">
                    <span className="hud-eq-bar" />
                    <span className="hud-eq-bar" />
                    <span className="hud-eq-bar" />
                  </span>
                ) : (
                  <IconMusic className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0">
                <Dialog.Title className="font-pixel text-sm font-bold text-pink-300 truncate">
                  LO-FI JUKEBOX
                </Dialog.Title>
                <Dialog.Description className="text-xs text-slate-400 mt-0.5 truncate">
                  Procedural Web Audio chill beats (opt-in)
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close jukebox"
                className="hud-focus-ring w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer transition shrink-0"
              >
                <IconClose className="w-4 h-4" />
              </button>
            </Dialog.Close>
          </div>

          <div className="p-6 space-y-4 overflow-y-auto">
            <div className="space-y-2.5">
              {JUKEBOX_TRACKS.map((tr) => {
                const active = tr.id === trackIndex;
                return (
                  <button
                    key={tr.id}
                    type="button"
                    onClick={() => onTogglePlay(true, tr.id)}
                    className={`hud-focus-ring w-full text-left px-4 py-3 rounded-2xl border flex items-center justify-between gap-3 cursor-pointer transition ${
                      active && playing
                        ? 'bg-pink-500/18 border-pink-400/60 text-pink-100 shadow-[0_0_20px_rgba(244,114,182,0.18)]'
                        : active
                        ? 'bg-white/[0.08] border-white/20 text-white'
                        : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.09]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold truncate">{tr.title}</div>
                      <div className="text-[10px] font-pixel text-slate-400 mt-0.5">
                        {tr.bpm} BPM · SYNTH CHORDS
                      </div>
                    </div>
                    <span className="text-[10px] font-pixel px-2.5 py-1 rounded-full bg-black/30 border border-white/10 shrink-0">
                      {active && playing ? 'PLAYING' : 'PLAY'}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="rounded-2xl bg-white/[0.04] border border-white/10 px-4 py-3 flex items-center gap-3">
              <span className="text-[10px] font-pixel text-slate-400 shrink-0">VOL</span>
              <input
                type="range"
                min={0}
                max={0.6}
                step={0.02}
                value={volume}
                onChange={(e) => {
                  const v = parseFloat(e.target.value);
                  setVolume(v);
                  soundEngine.setJukeboxVolume(v);
                }}
                aria-label="Jukebox volume"
                className="flex-1 accent-pink-400 cursor-pointer"
              />
              <button
                type="button"
                onClick={() => onTogglePlay(!playing, trackIndex)}
                className={`hud-focus-ring rounded-full px-5 py-2 text-[11px] font-pixel font-bold cursor-pointer transition shrink-0 ${
                  playing
                    ? 'bg-white/15 hover:bg-white/25 border border-white/20 text-white'
                    : 'bg-pink-500 hover:bg-pink-400 text-slate-950'
                }`}
              >
                {playing ? 'STOP' : 'PLAY'}
              </button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
