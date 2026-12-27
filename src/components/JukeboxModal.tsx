import React, { useEffect, useState } from 'react';
import { JUKEBOX_TRACKS, soundEngine } from '../audio/soundEngine';

interface JukeboxModalProps {
  playing: boolean;
  trackIndex: number;
  onTogglePlay: (playing: boolean, trackIndex: number) => void;
  onClose: () => void;
  muted?: boolean;
  onToggleMute?: () => void;
}

export const JukeboxModal: React.FC<JukeboxModalProps> = ({
  playing,
  trackIndex,
  onTogglePlay,
  onClose,
  muted = false,
  onToggleMute,
}) => {
  const [volume, setVolume] = useState(soundEngine.getJukeboxVolume());
  const backdropPointerDownRef = React.useRef(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  return (
    <div
      onPointerDown={(e) => {
        backdropPointerDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (backdropPointerDownRef.current && e.target === e.currentTarget) onClose();
        backdropPointerDownRef.current = false;
      }}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="jukebox-modal-title"
        className="w-full max-w-md max-h-[calc(100vh-2rem)] flex flex-col bg-[#0b1220]/95 backdrop-blur-md border border-white/15 rounded-xl shadow-2xl overflow-hidden"
      >
        <div className="px-5 py-3.5 bg-white/[0.04] border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2
              id="jukebox-modal-title"
              className="font-pixel text-sm font-bold text-pink-300 tracking-wide"
            >
              LOUNGE LO-FI JUKEBOX
            </h2>
            <p className="text-[11px] text-slate-400">
              Procedural Web Audio chill beats (opt-in)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-1.5 py-0.5 rounded text-xs font-pixel text-slate-400 hover:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-300/60"
          >
            CLOSE
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto min-h-0 flex-1">
          {muted && (
            <div className="px-2.5 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 flex items-center justify-between gap-2">
              <span className="text-[10px] font-pixel text-amber-200">
                GLOBAL MUTE ACTIVE
              </span>
              {onToggleMute && (
                <button
                  type="button"
                  onClick={onToggleMute}
                  className="px-1.5 py-0.5 rounded bg-amber-400 hover:bg-amber-300 text-[#1a1405] text-[9px] font-pixel font-bold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/70"
                >
                  UNMUTE
                </button>
              )}
            </div>
          )}

          <div className="space-y-2">
            {JUKEBOX_TRACKS.map((tr) => {
              const active = tr.id === trackIndex;
              const isPlaying = active && playing;
              return (
                <button
                  key={tr.id}
                  type="button"
                  aria-pressed={isPlaying}
                  onClick={() => onTogglePlay(true, tr.id)}
                  className={`w-full text-left px-3.5 py-2.5 rounded-lg border flex items-center justify-between transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-300/60 ${
                    isPlaying
                      ? 'bg-pink-500/15 border-pink-400/60 ring-1 ring-pink-400/40 text-pink-100'
                      : active
                      ? 'bg-white/[0.07] border-white/20 text-white'
                      : 'bg-white/[0.03] border-white/10 text-slate-300 hover:bg-white/[0.07] hover:border-white/15'
                  }`}
                >
                  <div>
                    <div className="text-xs font-bold">{tr.title}</div>
                    <div className="text-[10px] font-pixel text-slate-400">
                      {tr.bpm} BPM • SYNTH CHORDS
                    </div>
                  </div>
                  <span className="text-xs font-pixel">
                    {isPlaying ? '♫ PLAYING' : '▶ PLAY'}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3 pt-3 border-t border-white/10">
            <span className="text-[10px] font-pixel text-slate-400">VOL</span>
            <input
              type="range"
              min={0}
              max={0.6}
              step={0.02}
              value={volume}
              aria-label="Jukebox volume"
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                setVolume(v);
                soundEngine.setJukeboxVolume(v);
              }}
              className="flex-1 accent-pink-400 cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-300/60"
            />
            <button
              type="button"
              onClick={() => onTogglePlay(!playing, trackIndex)}
              className={`px-4 py-1.5 rounded-lg text-xs font-pixel font-bold transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-pink-300/60 ${
                playing
                  ? 'bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 text-white'
                  : 'bg-pink-500 hover:bg-pink-400 text-slate-950'
              }`}
            >
              {playing ? 'STOP' : 'PLAY'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
