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
  | 'ko'
  | 'respawn'
  | 'bubblePop'
  | 'starSmash'
  | 'swordSlash'
  | 'shurikenThrow'
  | 'arcaneCast'
  | 'bowShot'
  | 'plasmaHammer'
  | 'dashWhoosh'
  | 'elevatorDing'
  | 'petChirp'
  | 'gymThud'
  | 'gymBell'
  | 'arcadeBlip'
  | 'arcadeOver';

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

function readMutedStorage(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(MUTE_KEY) === 'true';
  } catch {
    return false;
  }
}

function writeMutedStorage(mute: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(MUTE_KEY, String(mute));
    }
  } catch {
    // Ignore storage access errors in restricted contexts
  }
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private muted: boolean = readMutedStorage();
  private unlockBound = false;

  // Jukebox state
  private jukeboxTimer: number | null = null;
  private jukeboxPlaying = false;
  private jukeboxTrack = 0;
  private jukeboxStep = 0;
  private jukeboxGain: GainNode | null = null;
  private jukeboxVolume = 0.25;
  private noiseBufferCache = new WeakMap<AudioContext, AudioBuffer>();

  constructor() {
    this.bindGestureUnlock();
  }

  getContext(): AudioContext | null {
    return this.ctx;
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

  isMuted(): boolean {
    return this.muted;
  }

  setMuted(mute: boolean): void {
    this.muted = mute;
    writeMutedStorage(mute);
    if (!mute && this.jukeboxPlaying) {
      this.ensureContext();
    }
    if (this.jukeboxGain && this.ctx) {
      this.jukeboxGain.gain.setTargetAtTime(
        mute ? 0 : this.jukeboxVolume,
        this.ctx.currentTime,
        0.05
      );
    }
  }

  playSfx(name: SfxName, species?: string): void {
    if (this.muted) return;
    const ctx = this.ensureContext();
    if (!ctx || ctx.state !== 'running') return;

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
      case 'bubblePop': {
        // Sine chirp 340->980Hz + delayed pop 760->1320Hz + soft fizz
        this.tone(ctx, now, 340, 980, 0.075, 'sine', 0.07);
        this.tone(ctx, now + 0.045, 760, 1320, 0.045, 'sine', 0.08);
        this.playNoiseBurst(ctx, ctx.destination, now + 0.045, 0.032, 0.035, 3600);
        break;
      }
      case 'starSmash': {
        // Bouncy triangle drop 220->48Hz + elastic sine wobble 150->260->70Hz + soft splash
        this.tone(ctx, now, 220, 48, 0.24, 'triangle', 0.13);
        const wobOsc = ctx.createOscillator();
        const wobGain = ctx.createGain();
        wobOsc.type = 'sine';
        wobOsc.frequency.setValueAtTime(150, now);
        wobOsc.frequency.exponentialRampToValueAtTime(260, now + 0.075);
        wobOsc.frequency.exponentialRampToValueAtTime(70, now + 0.22);
        wobGain.gain.setValueAtTime(0.0001, now);
        wobGain.gain.linearRampToValueAtTime(0.095, now + 0.012);
        wobGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.23);
        wobOsc.connect(wobGain);
        wobGain.connect(ctx.destination);
        wobOsc.start(now);
        wobOsc.stop(now + 0.24);
        this.playNoiseBurst(ctx, ctx.destination, now + 0.01, 0.14, 0.065, 480);
        break;
      }
      case 'swordSlash': {
        // Crisp metallic swoosh + steel ring glint
        this.playNoiseBurst(ctx, ctx.destination, now, 0.09, 0.075, 2200);
        this.tone(ctx, now, 620, 190, 0.11, 'sawtooth', 0.048);
        this.tone(ctx, now + 0.015, 1950, 1380, 0.09, 'sine', 0.032);
        break;
      }
      case 'shurikenThrow': {
        // Fast razor zip whistle + airy hiss
        this.playNoiseBurst(ctx, ctx.destination, now, 0.048, 0.055, 3800);
        const zipOsc = ctx.createOscillator();
        const zipGain = ctx.createGain();
        zipOsc.type = 'sine';
        zipOsc.frequency.setValueAtTime(920, now);
        zipOsc.frequency.exponentialRampToValueAtTime(1680, now + 0.035);
        zipOsc.frequency.exponentialRampToValueAtTime(640, now + 0.09);
        zipGain.gain.setValueAtTime(0.0001, now);
        zipGain.gain.linearRampToValueAtTime(0.055, now + 0.01);
        zipGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
        zipOsc.connect(zipGain);
        zipGain.connect(ctx.destination);
        zipOsc.start(now);
        zipOsc.stop(now + 0.1);
        break;
      }
      case 'arcaneCast': {
        // Shimmering mystic fifth sweep + crystalline sparkle
        this.tone(ctx, now, 360, 740, 0.16, 'sine', 0.065);
        this.tone(ctx, now + 0.02, 540, 1080, 0.14, 'triangle', 0.048);
        this.tone(ctx, now + 0.065, 1080, 1480, 0.11, 'sine', 0.04);
        break;
      }
      case 'bowShot': {
        // Taut bowstring twang + arrow feather release
        this.tone(ctx, now, 300, 135, 0.11, 'triangle', 0.085);
        this.tone(ctx, now, 620, 270, 0.08, 'sine', 0.04);
        this.playNoiseBurst(ctx, ctx.destination, now + 0.015, 0.06, 0.045, 3100);
        break;
      }
      case 'plasmaHammer': {
        // Thunderous EMP slam + dual crackling arcs
        this.tone(ctx, now, 125, 36, 0.3, 'sine', 0.13);
        this.tone(ctx, now, 880, 180, 0.14, 'sawtooth', 0.055);
        this.tone(ctx, now + 0.055, 1240, 320, 0.11, 'square', 0.032);
        this.playNoiseBurst(ctx, ctx.destination, now, 0.19, 0.085, 620);
        break;
      }
      case 'dashWhoosh': {
        // Kinetic air burst for tactical dash
        this.playNoiseBurst(ctx, ctx.destination, now, 0.12, 0.07, 1600);
        this.tone(ctx, now, 460, 140, 0.11, 'triangle', 0.05);
        break;
      }
      case 'hitImpact': {
        this.tone(ctx, now, 240, 90, 0.06, 'square', 0.07);
        this.tone(ctx, now, 170, 65, 0.07, 'triangle', 0.09);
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
      case 'elevatorDing': {
        if (ctx.state !== 'running') break;
        // Soft filtered pneumatic door whoosh
        this.playFilteredWhoosh(ctx, ctx.destination, now, 0.24, 0.022, 420, 880);
        // Warm two-tone elevator bell (A5 880Hz -> E6 1318.5Hz)
        this.tone(ctx, now + 0.02, 880, 880, 0.46, 'sine', 0.08);
        this.tone(ctx, now + 0.02, 880, 880, 0.4, 'triangle', 0.032);
        this.tone(ctx, now + 0.02, 1760, 1760, 0.24, 'sine', 0.015);
        this.tone(ctx, now + 0.16, 1318.5, 1318.5, 0.6, 'sine', 0.078);
        this.tone(ctx, now + 0.16, 1318.5, 1318.5, 0.5, 'triangle', 0.03);
        this.tone(ctx, now + 0.16, 2637, 2637, 0.28, 'sine', 0.012);
        break;
      }
      case 'petChirp': {
        if (ctx.state !== 'running') break;
        switch (species) {
          case 'volt_mouse': {
            // Electric zip
            this.tone(ctx, now, 880, 1480, 0.06, 'sawtooth', 0.036);
            this.tone(ctx, now + 0.045, 1174.66, 1760, 0.065, 'triangle', 0.055);
            this.playNoiseBurst(ctx, ctx.destination, now + 0.02, 0.03, 0.022, 4200);
            break;
          }
          case 'ember_lizard': {
            // Warm crackle-purr
            this.tone(ctx, now, 340, 440, 0.085, 'triangle', 0.075);
            this.tone(ctx, now + 0.055, 420, 520, 0.095, 'triangle', 0.065);
            this.playNoiseBurst(ctx, ctx.destination, now + 0.015, 0.04, 0.024, 2400);
            this.playNoiseBurst(ctx, ctx.destination, now + 0.08, 0.032, 0.02, 3100);
            break;
          }
          case 'aqua_turtle': {
            // Watery bloop
            this.tone(ctx, now, 420, 680, 0.085, 'sine', 0.08);
            this.tone(ctx, now + 0.065, 520, 880, 0.09, 'sine', 0.065);
            break;
          }
          case 'sprout_frog': {
            // Low double ribbit
            this.tone(ctx, now, 185, 265, 0.075, 'triangle', 0.09);
            this.tone(ctx, now + 0.075, 210, 315, 0.085, 'square', 0.028);
            break;
          }
          case 'fluff_fox': {
            // Soft cheerful yip
            this.tone(ctx, now, 740, 1120, 0.06, 'sine', 0.07);
            this.tone(ctx, now + 0.05, 1120, 840, 0.08, 'triangle', 0.06);
            break;
          }
          case 'ghost_imp': {
            // Eerie wispy vibrato
            const osc = ctx.createOscillator();
            const lfo = ctx.createOscillator();
            const lfoGain = ctx.createGain();
            const gain = ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(520, now);
            osc.frequency.exponentialRampToValueAtTime(640, now + 0.09);
            osc.frequency.exponentialRampToValueAtTime(480, now + 0.22);
            lfo.type = 'sine';
            lfo.frequency.setValueAtTime(22, now);
            lfoGain.gain.setValueAtTime(24, now);
            lfo.connect(lfoGain);
            lfoGain.connect(osc.frequency);
            gain.gain.setValueAtTime(0.0001, now);
            gain.gain.linearRampToValueAtTime(0.068, now + 0.02);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.23);
            osc.connect(gain);
            gain.connect(ctx.destination);
            lfo.start(now);
            osc.start(now);
            lfo.stop(now + 0.24);
            osc.stop(now + 0.24);
            break;
          }
          default: {
            // Playful ascending triangle chirp (660 -> 880 -> 1046Hz)
            this.tone(ctx, now, 660, 880, 0.075, 'triangle', 0.07);
            this.tone(ctx, now + 0.06, 880, 1046, 0.095, 'triangle', 0.075);
            this.tone(ctx, now + 0.12, 1046, 1174.66, 0.065, 'triangle', 0.045);
            break;
          }
        }
        break;
      }
      case 'gymThud': {
        if (ctx.state !== 'running') break;
        // Punchy soft low thud (140 -> 48Hz sine drop) + short muted filtered noise slap
        this.tone(ctx, now, 140, 48, 0.14, 'sine', 0.13);
        this.tone(ctx, now, 110, 42, 0.1, 'triangle', 0.055);
        this.playFilteredWhoosh(ctx, ctx.destination, now, 0.065, 0.065, 520, 260);
        break;
      }
      case 'gymBell': {
        if (ctx.state !== 'running') break;
        // Serene zen triangle harmonic chime (528Hz + 792Hz) with soft slow fade
        this.tone(ctx, now, 528, 528, 1.35, 'triangle', 0.07);
        this.tone(ctx, now, 528, 528, 1.1, 'sine', 0.045);
        this.tone(ctx, now + 0.015, 792, 792, 1.05, 'triangle', 0.04);
        this.tone(ctx, now + 0.015, 1056, 1056, 0.7, 'sine', 0.018);
        break;
      }
      case 'arcadeBlip': {
        if (ctx.state !== 'running') break;
        // Crisp retro square chirp 520->780Hz, 55ms
        this.tone(ctx, now, 520, 780, 0.055, 'square', 0.042);
        break;
      }
      case 'arcadeOver': {
        if (ctx.state !== 'running') break;
        // Classic descending saw/triangle arpeggio 360->260->170Hz
        this.tone(ctx, now, 360, 340, 0.095, 'sawtooth', 0.05);
        this.tone(ctx, now, 360, 340, 0.095, 'triangle', 0.04);
        this.tone(ctx, now + 0.09, 260, 245, 0.105, 'sawtooth', 0.052);
        this.tone(ctx, now + 0.09, 260, 245, 0.105, 'triangle', 0.042);
        this.tone(ctx, now + 0.19, 170, 145, 0.22, 'sawtooth', 0.055);
        this.tone(ctx, now + 0.19, 170, 145, 0.22, 'triangle', 0.048);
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
      if (
        this.muted ||
        this.ctx.state !== 'running' ||
        (typeof document !== 'undefined' && document.hidden)
      ) {
        this.jukeboxStep++;
        return;
      }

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
    if (ctx.state !== 'running') return;
    let buffer = this.noiseBufferCache.get(ctx);
    if (!buffer) {
      const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * 0.25));
      buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBufferCache.set(ctx, buffer);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    if (duration > buffer.duration) {
      src.loop = true;
    }

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(cutoffHz, startTime);

    const g = ctx.createGain();
    g.gain.setValueAtTime(volume, startTime);
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(dest);
    src.start(startTime, 0, duration);
  }

  private playFilteredWhoosh(
    ctx: AudioContext,
    dest: AudioNode,
    startTime: number,
    duration: number,
    volume: number,
    freqStart: number,
    freqEnd: number
  ): void {
    if (ctx.state !== 'running') return;
    const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(1.4, startTime);
    filter.frequency.setValueAtTime(Math.max(80, freqStart), startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, freqEnd), startTime + duration * 0.65);
    filter.frequency.exponentialRampToValueAtTime(Math.max(80, freqStart * 0.85), startTime + duration);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, startTime);
    g.gain.linearRampToValueAtTime(volume, startTime + duration * 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(g);
    g.connect(dest);
    src.start(startTime);
    src.stop(startTime + duration + 0.01);
  }

  stopJukebox(): void {
    this.jukeboxPlaying = false;
    if (this.jukeboxTimer !== null) {
      window.clearInterval(this.jukeboxTimer);
      this.jukeboxTimer = null;
    }
    const oldGain = this.jukeboxGain;
    this.jukeboxGain = null;
    if (oldGain) {
      const ctx = this.ctx;
      if (ctx) {
        const now = ctx.currentTime;
        try {
          oldGain.gain.cancelScheduledValues(now);
          oldGain.gain.setValueAtTime(oldGain.gain.value, now);
          oldGain.gain.setTargetAtTime(0, now, 0.015);
        } catch {
          // Ignore parameter errors on closing contexts
        }
        window.setTimeout(() => {
          try {
            oldGain.disconnect();
          } catch {
            // Already disconnected
          }
        }, 120);
      } else {
        try {
          oldGain.disconnect();
        } catch {
          // Already disconnected
        }
      }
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
