import type { EmoteId } from '../types/avatar';
import type { MemeSoundId } from '../types/soundboard';

export type SfxName =
  | 'footstep'
  | 'chatPop'
  | 'sit'
  | 'stand'
  | 'coffeePour'
  | 'emoteChime'
  | 'pingPongHit'
  | 'dartThud'
  | 'uiClick'
  | 'punch'
  | 'lightsaber'
  | 'blaster'
  | 'shieldThrow'
  | 'batarang'
  | 'webShot'
  | 'hulkSmash'
  | 'hitImpact'
  | 'headshot'
  | 'ko'
  | 'respawn'
  | 'golfPutt'
  | 'golfBounce'
  | 'golfBumper'
  | 'golfCup'
  | 'golfLipOut'
  | 'golfSplash'
  | 'golfPortal'
  | 'golfBoost'
  | 'golfBonk'
  | 'golfChaos'
  | 'golfSwing'
  | 'golfCartHorn'
  | 'doomBolt'
  | 'gymBell'
  | 'gymThud'
  | 'arcadeBlip'
  | 'arcadeOver'
  | 'rouletteTick'
  | 'rouletteWin'
  | 'rouletteJackpot'
  | 'rouletteLose';

export interface JukeboxTrack {
  id: number;
  title: string;
  bpm: number;
  chords: number[][];
}

export const JUKEBOX_TRACKS: JukeboxTrack[] = [
  {
    id: 0,
    title: 'Midnight Desk Rain',
    bpm: 74,
    chords: [
      [261.63, 329.63, 392.0, 493.88], // Cmaj7
      [220.0, 261.63, 329.63, 392.0], // Am7
      [174.61, 220.0, 261.63, 329.63], // Fmaj7
      [196.0, 246.94, 293.66, 349.23], // G7
    ],
  },
  {
    id: 1,
    title: 'Matcha Break',
    bpm: 82,
    chords: [
      [293.66, 349.23, 440.0, 523.25], // Dm7
      [196.0, 246.94, 293.66, 349.23], // G7
      [261.63, 329.63, 392.0, 493.88], // Cmaj7
      [220.0, 261.63, 329.63, 440.0], // Am7
    ],
  },
  {
    id: 2,
    title: 'Neon Overtime',
    bpm: 68,
    chords: [
      [246.94, 293.66, 369.99, 440.0], // Bm7
      [329.63, 392.0, 493.88, 587.33], // Em7
      [220.0, 277.18, 329.63, 392.0], // A7
      [293.66, 369.99, 440.0, 554.37], // Dmaj7
    ],
  },
];

const MUTE_KEY = 'virtual-office:muted:v1';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean = localStorage.getItem(MUTE_KEY) === 'true';
  private unlockBound = false;

  // Jukebox state
  private jukeboxTimer: number | null = null;
  private jukeboxPlaying = false;
  private jukeboxTrack = 0;
  private jukeboxStep = 0;
  private jukeboxGain: GainNode | null = null;
  private jukeboxVolume = 0.25;

  constructor() {
    this.bindGestureUnlock();
  }

  private bindGestureUnlock(): void {
    if (this.unlockBound || typeof window === 'undefined') return;
    this.unlockBound = true;
    const unlock = () => {
      const ctx = this.ensureContext();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock, { once: true, passive: true });
    window.addEventListener('keydown', unlock, { once: true, passive: true });
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  getContext(): AudioContext | null {
    return this.ensureContext();
  }

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(mute: boolean): void {
    this.muted = mute;
    localStorage.setItem(MUTE_KEY, String(mute));
    if (this.jukeboxGain && this.ctx) {
      this.jukeboxGain.gain.setTargetAtTime(
        mute ? 0 : this.jukeboxVolume,
        this.ctx.currentTime,
        0.05
      );
    }
  }

  playSfx(name: SfxName): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;

    switch (name) {
      case 'footstep': {
        this.tone(ctx, now, 110 + Math.random() * 25, 65, 0.045, 'triangle', 0.04);
        break;
      }
      case 'chatPop': {
        this.tone(ctx, now, 520, 760, 0.08, 'sine', 0.07);
        break;
      }
      case 'sit': {
        this.tone(ctx, now, 280, 190, 0.09, 'triangle', 0.07);
        break;
      }
      case 'stand': {
        this.tone(ctx, now, 210, 330, 0.08, 'triangle', 0.06);
        break;
      }
      case 'coffeePour': {
        // Gentle percolate/pour
        for (let i = 0; i < 4; i++) {
          this.tone(ctx, now + i * 0.07, 420 + i * 90, 480 + i * 90, 0.06, 'sine', 0.05);
        }
        break;
      }
      case 'gymBell': {
        this.tone(ctx, now, 880, 1320, 0.14, 'triangle', 0.08);
        this.tone(ctx, now + 0.06, 1760, 1320, 0.16, 'sine', 0.05);
        break;
      }
      case 'gymThud': {
        this.tone(ctx, now, 120, 48, 0.12, 'triangle', 0.11);
        this.tone(ctx, now + 0.015, 540, 420, 0.05, 'sine', 0.05);
        break;
      }
      case 'arcadeBlip': {
        this.tone(ctx, now, 660, 880, 0.05, 'square', 0.04);
        break;
      }
      case 'arcadeOver': {
        this.tone(ctx, now, 320, 240, 0.12, 'sawtooth', 0.06);
        this.tone(ctx, now + 0.1, 220, 120, 0.22, 'sawtooth', 0.06);
        break;
      }
      case 'rouletteTick': {
        this.tone(ctx, now, 1150, 720, 0.022, 'triangle', 0.045);
        break;
      }
      case 'rouletteWin': {
        [523.25, 659.25, 783.99].forEach((f, i) => {
          this.tone(ctx, now + i * 0.075, f, f * 1.01, 0.14, 'triangle', 0.085);
        });
        break;
      }
      case 'rouletteJackpot': {
        [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => {
          this.tone(ctx, now + i * 0.08, f, f * 1.02, 0.22, 'triangle', 0.1);
        });
        break;
      }
      case 'rouletteLose': {
        this.tone(ctx, now, 260, 180, 0.12, 'triangle', 0.07);
        this.tone(ctx, now + 0.11, 190, 130, 0.18, 'triangle', 0.065);
        break;
      }
      case 'emoteChime': {
        this.tone(ctx, now, 523.25, 523.25, 0.09, 'triangle', 0.06);
        this.tone(ctx, now + 0.07, 659.25, 659.25, 0.12, 'triangle', 0.06);
        break;
      }
      case 'pingPongHit': {
        this.tone(ctx, now, 720, 440, 0.05, 'square', 0.05);
        break;
      }
      case 'dartThud': {
        this.tone(ctx, now, 180, 70, 0.07, 'triangle', 0.09);
        break;
      }
      case 'uiClick': {
        this.tone(ctx, now, 620, 520, 0.035, 'sine', 0.04);
        break;
      }
      case 'punch': {
        this.tone(ctx, now, 190, 60, 0.08, 'triangle', 0.11);
        const master = ctx.destination;
        this.playNoiseBurst(ctx, master, now, 0.045, 0.05, 900);
        break;
      }
      case 'lightsaber': {
        this.tone(ctx, now, 140, 260, 0.09, 'sawtooth', 0.055);
        this.tone(ctx, now + 0.06, 260, 110, 0.12, 'triangle', 0.065);
        break;
      }
      case 'blaster': {
        this.tone(ctx, now, 1100, 240, 0.11, 'sawtooth', 0.065);
        this.tone(ctx, now, 900, 180, 0.09, 'square', 0.03);
        break;
      }
      case 'shieldThrow': {
        this.tone(ctx, now, 680, 920, 0.12, 'triangle', 0.075);
        this.tone(ctx, now + 0.02, 1360, 1120, 0.1, 'sine', 0.04);
        break;
      }
      case 'batarang': {
        this.tone(ctx, now, 540, 320, 0.09, 'triangle', 0.06);
        this.playNoiseBurst(ctx, ctx.destination, now, 0.06, 0.04, 2200);
        break;
      }
      case 'webShot': {
        this.playNoiseBurst(ctx, ctx.destination, now, 0.05, 0.06, 3200);
        this.tone(ctx, now, 420, 780, 0.06, 'sine', 0.055);
        break;
      }
      case 'hulkSmash': {
        this.tone(ctx, now, 110, 32, 0.28, 'sine', 0.14);
        this.tone(ctx, now, 95, 38, 0.24, 'triangle', 0.1);
        this.playNoiseBurst(ctx, ctx.destination, now, 0.18, 0.08, 350);
        break;
      }
      case 'hitImpact': {
        this.tone(ctx, now, 240, 90, 0.06, 'square', 0.07);
        this.tone(ctx, now, 170, 65, 0.07, 'triangle', 0.09);
        break;
      }
      case 'headshot': {
        this.tone(ctx, now, 1520, 1180, 0.055, 'triangle', 0.1);
        this.tone(ctx, now, 2450, 2100, 0.045, 'sine', 0.075);
        this.tone(ctx, now + 0.03, 1850, 1400, 0.06, 'sine', 0.06);
        break;
      }
      case 'ko': {
        this.tone(ctx, now, 330, 290, 0.14, 'triangle', 0.09);
        this.tone(ctx, now + 0.12, 260, 210, 0.16, 'triangle', 0.09);
        this.tone(ctx, now + 0.25, 190, 95, 0.28, 'sawtooth', 0.075);
        break;
      }
      case 'respawn': {
        this.tone(ctx, now, 440, 440, 0.09, 'triangle', 0.07);
        this.tone(ctx, now + 0.08, 659.25, 659.25, 0.11, 'triangle', 0.075);
        this.tone(ctx, now + 0.17, 880, 880, 0.16, 'sine', 0.08);
        break;
      }
      case 'golfPutt': {
        this.tone(ctx, now, 320, 140, 0.07, 'triangle', 0.12);
        this.playNoiseBurst(ctx, ctx.destination, now, 0.03, 0.05, 1600);
        break;
      }
      case 'golfBounce': {
        this.tone(ctx, now, 260, 160, 0.045, 'triangle', 0.075);
        break;
      }
      case 'golfBumper': {
        this.tone(ctx, now, 520, 880, 0.08, 'sine', 0.1);
        this.tone(ctx, now, 280, 620, 0.1, 'triangle', 0.08);
        break;
      }
      case 'golfCup': {
        // Satisfying cup rattle + celebratory chime
        this.playNoiseBurst(ctx, ctx.destination, now, 0.045, 0.07, 1100);
        this.tone(ctx, now + 0.02, 220, 140, 0.09, 'triangle', 0.1);
        this.tone(ctx, now + 0.08, 523.25, 523.25, 0.12, 'triangle', 0.08);
        this.tone(ctx, now + 0.16, 659.25, 659.25, 0.12, 'triangle', 0.085);
        this.tone(ctx, now + 0.24, 783.99, 783.99, 0.18, 'sine', 0.095);
        this.tone(ctx, now + 0.34, 1046.5, 1046.5, 0.28, 'sine', 0.08);
        break;
      }
      case 'golfLipOut': {
        this.tone(ctx, now, 980, 620, 0.09, 'triangle', 0.08);
        this.tone(ctx, now + 0.07, 740, 420, 0.12, 'sine', 0.06);
        break;
      }
      case 'golfSplash': {
        this.playNoiseBurst(ctx, ctx.destination, now, 0.24, 0.12, 950);
        this.tone(ctx, now, 420, 130, 0.2, 'sine', 0.09);
        break;
      }
      case 'golfPortal': {
        this.tone(ctx, now, 320, 1180, 0.16, 'sine', 0.085);
        this.tone(ctx, now + 0.06, 640, 1520, 0.18, 'triangle', 0.06);
        break;
      }
      case 'golfBoost': {
        this.tone(ctx, now, 360, 980, 0.2, 'sawtooth', 0.055);
        this.tone(ctx, now + 0.04, 540, 1320, 0.16, 'triangle', 0.055);
        break;
      }
      case 'golfBonk': {
        this.tone(ctx, now, 380, 110, 0.11, 'square', 0.085);
        this.tone(ctx, now, 620, 260, 0.08, 'triangle', 0.09);
        break;
      }
      case 'golfChaos': {
        [440, 587.33, 880, 1174.66].forEach((f, i) => {
          this.tone(ctx, now + i * 0.045, f, f * 1.08, 0.14, 'triangle', 0.075);
        });
        break;
      }
      case 'golfSwing': {
        this.playNoiseBurst(ctx, ctx.destination, now, 0.12, 0.085, 900);
        this.tone(ctx, now + 0.03, 760, 210, 0.065, 'triangle', 0.14);
        this.tone(ctx, now + 0.03, 1650, 920, 0.04, 'sine', 0.07);
        break;
      }
      case 'golfCartHorn': {
        // Cheerful classic two-tone "beep-beep!"
        this.tone(ctx, now, 520, 520, 0.09, 'triangle', 0.07);
        this.tone(ctx, now, 655, 655, 0.09, 'triangle', 0.07);
        this.tone(ctx, now + 0.13, 520, 520, 0.13, 'triangle', 0.07);
        this.tone(ctx, now + 0.13, 655, 655, 0.13, 'triangle', 0.07);
        break;
      }
      case 'doomBolt': {
        // Crackling Latverian emerald arcane energy blast
        this.playNoiseBurst(ctx, ctx.destination, now, 0.08, 0.06, 2200);
        this.tone(ctx, now, 540, 170, 0.14, 'sawtooth', 0.09);
        this.tone(ctx, now, 1180, 420, 0.11, 'triangle', 0.08);
        break;
      }
    }
  }

  private tone(
    ctx: AudioContext,
    startTime: number,
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume: number
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, startTime);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), startTime + duration);
    }
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);
  }

  playEmoteSfx(emote: EmoteId): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    switch (emote) {
      case 'wave': {
        this.tone(ctx, now, 523.25, 554.37, 0.08, 'triangle', 0.065);
        this.tone(ctx, now + 0.07, 659.25, 659.25, 0.09, 'triangle', 0.07);
        this.tone(ctx, now + 0.14, 783.99, 783.99, 0.14, 'sine', 0.07);
        break;
      }
      case 'dance': {
        const notes = [261.63, 311.13, 349.23, 392.0];
        notes.forEach((f, i) => {
          this.tone(ctx, now + i * 0.085, f, f * 1.02, 0.075, 'triangle', 0.07);
        });
        break;
      }
      case 'coffee': {
        this.playSfx('coffeePour');
        break;
      }
      case 'heart': {
        const notes = [523.25, 659.25, 783.99, 987.77];
        notes.forEach((f, i) => {
          this.tone(ctx, now + i * 0.055, f, f * 1.03, 0.11, 'sine', 0.06);
        });
        break;
      }
      case 'sweat': {
        this.tone(ctx, now, 680, 210, 0.28, 'sine', 0.075);
        this.tone(ctx, now + 0.05, 520, 190, 0.22, 'triangle', 0.035);
        break;
      }
      case 'party': {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
          this.tone(ctx, now + i * 0.05, f, f, 0.16, 'triangle', 0.065);
        });
        this.playNoiseBurst(ctx, ctx.destination, now + 0.06, 0.12, 0.05, 3400);
        break;
      }
      case 'focus': {
        this.tone(ctx, now, 220, 880, 0.24, 'sawtooth', 0.045);
        this.tone(ctx, now, 330, 1320, 0.24, 'triangle', 0.05);
        this.tone(ctx, now + 0.22, 1046.5, 1046.5, 0.14, 'sine', 0.065);
        break;
      }
    }
  }

  playMemeSound(soundId: MemeSoundId): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    switch (soundId) {
      case 'vine_boom': {
        // Deep resonant sub-bass drop + warm low punch
        this.tone(ctx, now, 105, 24, 0.78, 'sine', 0.34);
        this.tone(ctx, now, 90, 30, 0.56, 'triangle', 0.2);
        const bufLen = Math.floor(ctx.sampleRate * 0.16);
        const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < bufLen; i++) data[i] = Math.random() * 2 - 1;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(280, now);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.18, now);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
        src.connect(lp);
        lp.connect(g);
        g.connect(ctx.destination);
        src.start(now);
        break;
      }
      case 'airhorn': {
        // Classic MLG triple staccato + held finale
        const hits: Array<[number, number]> = [
          [0.0, 0.095],
          [0.13, 0.095],
          [0.26, 0.095],
          [0.4, 0.55],
        ];
        const freqs = [466.16, 472.0, 932.33];
        for (const [offset, dur] of hits) {
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(1200, now + offset);
          bp.Q.setValueAtTime(1.8, now + offset);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, now + offset);
          g.gain.linearRampToValueAtTime(0.085, now + offset + 0.01);
          g.gain.setValueAtTime(0.075, now + offset + dur * 0.72);
          g.gain.exponentialRampToValueAtTime(0.0001, now + offset + dur);
          bp.connect(g);
          g.connect(ctx.destination);
          for (const f of freqs) {
            const osc = ctx.createOscillator();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(f, now + offset);
            osc.connect(bp);
            osc.start(now + offset);
            osc.stop(now + offset + dur + 0.02);
          }
        }
        break;
      }
      case 'bruh': {
        // Low vocal-formant downward glide through parallel formant filters
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(160, now);
        osc.frequency.exponentialRampToValueAtTime(102, now + 0.42);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.18, now + 0.03);
        g.gain.setValueAtTime(0.15, now + 0.25);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.46);
        const f1 = ctx.createBiquadFilter();
        f1.type = 'bandpass';
        f1.frequency.setValueAtTime(580, now);
        f1.Q.setValueAtTime(4.2, now);
        const f2 = ctx.createBiquadFilter();
        f2.type = 'bandpass';
        f2.frequency.setValueAtTime(1150, now);
        f2.Q.setValueAtTime(4.5, now);
        osc.connect(f1);
        osc.connect(f2);
        f1.connect(g);
        f2.connect(g);
        g.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.48);
        break;
      }
      case 'sad_trombone': {
        const notes: Array<[number, number, number, boolean]> = [
          [0.0, 0.24, 293.66, false],
          [0.27, 0.24, 277.18, false],
          [0.54, 0.24, 261.63, false],
          [0.81, 0.72, 246.94, true],
        ];
        for (const [offset, dur, freq, droop] of notes) {
          const osc = ctx.createOscillator();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(freq, now + offset);
          if (droop) {
            osc.frequency.exponentialRampToValueAtTime(freq * 0.9, now + offset + dur);
            const lfo = ctx.createOscillator();
            const lfoGain = ctx.createGain();
            lfo.frequency.setValueAtTime(6.2, now + offset);
            lfoGain.gain.setValueAtTime(4.5, now + offset);
            lfo.connect(lfoGain);
            lfoGain.connect(osc.frequency);
            lfo.start(now + offset);
            lfo.stop(now + offset + dur + 0.02);
          }
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.setValueAtTime(950, now + offset);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, now + offset);
          g.gain.linearRampToValueAtTime(0.11, now + offset + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, now + offset + dur);
          osc.connect(lp);
          lp.connect(g);
          g.connect(ctx.destination);
          osc.start(now + offset);
          osc.stop(now + offset + dur + 0.03);
        }
        break;
      }
      case 'ba_dum_tss': {
        this.tone(ctx, now, 175, 88, 0.12, 'triangle', 0.2);
        this.tone(ctx, now + 0.14, 135, 68, 0.14, 'triangle', 0.22);
        this.playNoiseBurst(ctx, ctx.destination, now + 0.28, 0.45, 0.11, 4200);
        break;
      }
      case 'alert': {
        // Sharp iconic stealth alert chord stab
        const stabFreqs: Array<[number, OscillatorType, number]> = [
          [880, 'sawtooth', 0.09],
          [1318.5, 'sawtooth', 0.08],
          [1975.5, 'square', 0.055],
        ];
        for (const [f, type, vol] of stabFreqs) {
          const osc = ctx.createOscillator();
          osc.type = type;
          osc.frequency.setValueAtTime(f, now);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, now);
          g.gain.linearRampToValueAtTime(vol, now + 0.01);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
          osc.connect(g);
          g.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.36);
        }
        break;
      }
      case 'anime_wow': {
        const cascade = [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98];
        cascade.forEach((f, i) => {
          const t = now + i * 0.045;
          this.tone(ctx, t, f, f * 1.015, 0.28, 'sine', 0.075);
          this.tone(ctx, t, f * 2, f * 2, 0.18, 'triangle', 0.028);
        });
        break;
      }
      case 'windows_bye': {
        const notes = [830.61, 622.25, 415.3, 466.16];
        notes.forEach((f, i) => {
          const t = now + i * 0.16;
          this.tone(ctx, t, f, f, 0.38, 'sine', 0.095);
          this.tone(ctx, t, f * 0.5, f * 0.5, 0.32, 'triangle', 0.04);
        });
        break;
      }
    }
  }

  startJukebox(trackIndex: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.stopJukebox();
    this.jukeboxTrack = ((trackIndex % JUKEBOX_TRACKS.length) + JUKEBOX_TRACKS.length) % JUKEBOX_TRACKS.length;
    this.jukeboxPlaying = true;
    this.jukeboxStep = 0;

    if (!this.jukeboxGain) {
      this.jukeboxGain = ctx.createGain();
      this.jukeboxGain.connect(ctx.destination);
    }
    this.jukeboxGain.gain.setValueAtTime(this.muted ? 0 : this.jukeboxVolume, ctx.currentTime);

    const track = JUKEBOX_TRACKS[this.jukeboxTrack];
    const stepMs = (60 / track.bpm / 2) * 1000; // eighth-note steps

    const tick = () => {
      if (!this.jukeboxPlaying || !this.ctx || !this.jukeboxGain) return;
      const now = this.ctx.currentTime;
      const stepInBar = this.jukeboxStep % 8;
      const chordIdx = Math.floor(this.jukeboxStep / 8) % track.chords.length;
      const chord = track.chords[chordIdx];

      // Warm electric piano chord on beat 0
      if (stepInBar === 0) {
        for (const freq of chord) {
          const osc = this.ctx.createOscillator();
          const filter = this.ctx.createBiquadFilter();
          const g = this.ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, now);
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(900, now);
          g.gain.setValueAtTime(0.0001, now);
          g.gain.linearRampToValueAtTime(0.08, now + 0.04);
          g.gain.exponentialRampToValueAtTime(0.0001, now + (stepMs * 7.5) / 1000);
          osc.connect(filter);
          filter.connect(g);
          g.connect(this.jukeboxGain);
          osc.start(now);
          osc.stop(now + (stepMs * 8) / 1000);
        }
      }

      // Soft lo-fi kick on 0, 3, 4
      if (stepInBar === 0 || stepInBar === 3 || stepInBar === 4) {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(115, now);
        osc.frequency.exponentialRampToValueAtTime(42, now + 0.11);
        g.gain.setValueAtTime(0.16, now);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
        osc.connect(g);
        g.connect(this.jukeboxGain);
        osc.start(now);
        osc.stop(now + 0.14);
      }

      // Gentle snare/brush on 2 and 6
      if (stepInBar === 2 || stepInBar === 6) {
        this.playNoiseBurst(this.ctx, this.jukeboxGain, now, 0.06, 0.05, 1800);
      }

      // Soft hi-hat on odd steps
      if (stepInBar % 2 === 1) {
        this.playNoiseBurst(this.ctx, this.jukeboxGain, now, 0.025, 0.025, 5200);
      }

      this.jukeboxStep++;
    };

    tick();
    this.jukeboxTimer = window.setInterval(tick, stepMs);
  }

  private playNoiseBurst(
    ctx: AudioContext,
    dest: AudioNode,
    startTime: number,
    duration: number,
    volume: number,
    cutoffHz: number
  ): void {
    const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(cutoffHz, startTime);

    const g = ctx.createGain();
    g.gain.setValueAtTime(volume, startTime);
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(dest);
    src.start(startTime);
  }

  stopJukebox(): void {
    this.jukeboxPlaying = false;
    if (this.jukeboxTimer !== null) {
      window.clearInterval(this.jukeboxTimer);
      this.jukeboxTimer = null;
    }
  }

  setJukeboxVolume(v: number): void {
    this.jukeboxVolume = Math.max(0, Math.min(1, v));
    if (this.jukeboxGain && this.ctx && !this.muted) {
      this.jukeboxGain.gain.setTargetAtTime(this.jukeboxVolume, this.ctx.currentTime, 0.04);
    }
  }

  getJukeboxVolume(): number {
    return this.jukeboxVolume;
  }

  isJukeboxPlaying(): boolean {
    return this.jukeboxPlaying;
  }

  getJukeboxTrack(): number {
    return this.jukeboxTrack;
  }
}

export const soundEngine = new SoundEngine();
