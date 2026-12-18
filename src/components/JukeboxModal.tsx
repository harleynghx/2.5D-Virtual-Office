import React, { useState } from 'react';
import { JUKEBOX_TRACKS, soundEngine } from '../audio/soundEngine';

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
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-[#161b26] border-2 border-pink-500/50 rounded-lg shadow-2xl overflow-hidden">
        <div className="px-5 py-3 bg-[#1d2434] border-b border-slate-700 flex items-center justify-between">
          <div>
            <h2 className="font-pixel text-sm font-bold text-pink-300">
              LOUNGE LO-FI JUKEBOX
            </h2>
            <p className="text-[11px] text-slate-400">
              Procedural Web Audio chill beats (opt-in)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-xs font-pixel text-slate-400 hover:text-white cursor-pointer"
          >
            CLOSE
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="space-y-2">
            {JUKEBOX_TRACKS.map((tr) => {
              const active = tr.id === trackIndex;
              return (
                <button
                  key={tr.id}
                  type="button"
                  onClick={() => onTogglePlay(true, tr.id)}
                  className={`w-full text-left px-3.5 py-2.5 rounded border flex items-center justify-between cursor-pointer ${
                    active && playing
                      ? 'bg-pink-500/15 border-pink-400 text-pink-200'
                      : active
                      ? 'bg-[#1e2638] border-slate-600 text-white'
                      : 'bg-[#11151f] border-slate-800 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <div>
                    <div className="text-xs font-bold">{tr.title}</div>
                    <div className="text-[10px] font-pixel text-slate-400">
                      {tr.bpm} BPM • SYNTH CHORDS
                    </div>
                  </div>
                  <span className="text-xs font-pixel">
                    {active && playing ? '♫ PLAYING' : '▶ PLAY'}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3 pt-2 border-t border-slate-800">
            <span className="text-[10px] font-pixel text-slate-400">VOL</span>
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
              className="flex-1 accent-pink-400 cursor-pointer"
            />
            <button
              type="button"
              onClick={() => onTogglePlay(!playing, trackIndex)}
              className={`px-4 py-1.5 rounded text-xs font-pixel font-bold cursor-pointer ${
                playing
                  ? 'bg-slate-700 hover:bg-slate-600 text-white'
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
