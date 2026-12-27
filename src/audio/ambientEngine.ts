import { soundEngine } from './soundEngine';

export type AmbientChannel = 'rain' | 'cafe' | 'fireplace' | 'keyboard' | 'rooftop';

export type AmbientLevels = Record<AmbientChannel, number>;

export const DEFAULT_AMBIENT_LEVELS: AmbientLevels = {
  rain: 0,
  cafe: 0,
  fireplace: 0,
  keyboard: 0,
  rooftop: 0,
};

export const AMBIENT_PRESETS: ReadonlyArray<{
  id: string;
  label: string;
  desc: string;
  levels: AmbientLevels;
}> = [
  {
    id: 'rainy_focus',
    label: 'Rainy Focus',
    desc: 'Steady rain, quiet café & soft typing',
    levels: { rain: 65, cafe: 15, fireplace: 0, keyboard: 25, rooftop: 0 },
  },
  {
    id: 'cozy_lounge',
    label: 'Cozy Lounge',
    desc: 'Warm fireplace, gentle café & window rain',
    levels: { rain: 20, cafe: 45, fireplace: 55, keyboard: 0, rooftop: 0 },
  },
  {
    id: 'deep_sprint',
    label: 'Deep Sprint',
    desc: 'Crisp rain, low hearth & rhythmic keys',
    levels: { rain: 35, cafe: 0, fireplace: 25, keyboard: 40, rooftop: 0 },
  },
  {
    id: 'rooftop_night',
    label: 'Rooftop Night',
    desc: 'Night breeze & distant rooftop crickets',
    levels: { rain: 0, cafe: 0, fireplace: 0, keyboard: 0, rooftop: 65 },
  },
  {
    id: 'stormy_deck',
    label: 'Stormy Deck',
    desc: 'Rain showers, rooftop wind & faint hearth',
    levels: { rain: 60, cafe: 0, fireplace: 15, keyboard: 0, rooftop: 45 },
  },
  {
    id: 'off',
    label: 'Off',
    desc: 'Silence all ambient channels',
    levels: { rain: 0, cafe: 0, fireplace: 0, keyboard: 0, rooftop: 0 },
  },
];

const CHANNELS: readonly AmbientChannel[] = ['rain', 'cafe', 'fireplace', 'keyboard', 'rooftop'];

const CHANNEL_MAX_GAIN: Record<AmbientChannel, number> = {
  rain: 0.24,
  cafe: 0.26,
  fireplace: 0.30,
  keyboard: 0.22,
  rooftop: 0.22,
};

function clampLevel(raw: number): number {
  if (!Number.isFinite(raw)) return 0;
  return Math.max(0, Math.min(100, Math.round(raw)));
}

function normalizeLevels(levels: AmbientLevels): AmbientLevels {
  return {
    rain: clampLevel(levels.rain),
    cafe: clampLevel(levels.cafe),
    fireplace: clampLevel(levels.fireplace),
    keyboard: clampLevel(levels.keyboard),
    rooftop: clampLevel(levels.rooftop),
  };
}

function hasAnyLevel(levels: AmbientLevels): boolean {
  return CHANNELS.some((ch) => levels[ch] > 0);
}

function levelToGain(channel: AmbientChannel, level: number): number {
  if (level <= 0) return 0;
  // Mild perceptual curve so lower slider values remain expressive
  const norm = level / 100;
  return Math.pow(norm, 1.35) * CHANNEL_MAX_GAIN[channel];
}

function applyLoopCrossfade(data: Float32Array, fadeSamples: number): void {
  const n = Math.min(fadeSamples, Math.floor(data.length / 4));
  for (let i = 0; i < n; i++) {
    const t = i / n;
    data[i] = data[i] * t + data[data.length - n + i] * (1 - t);
  }
}

function createPinkNoiseBuffer(ctx: AudioContext, durationSec = 3): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);

  // Paul Kellet's refined pink-noise filter
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  let b3 = 0;
  let b4 = 0;
  let b5 = 0;
  let b6 = 0;
  let peak = 0;

  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    const sample = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
    b6 = white * 0.115926;
    data[i] = sample;
    const abs = Math.abs(sample);
    if (abs > peak) peak = abs;
  }

  const norm = peak > 0 ? 0.85 / peak : 1;
  for (let i = 0; i < length; i++) {
    data[i] *= norm;
  }
  applyLoopCrossfade(data, Math.floor(ctx.sampleRate * 0.08));
  return buffer;
}

function createBrownNoiseBuffer(ctx: AudioContext, durationSec = 3): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);

  let lastOut = 0;
  let peak = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    lastOut = (lastOut + 0.02 * white) / 1.02;
    data[i] = lastOut;
    const abs = Math.abs(lastOut);
    if (abs > peak) peak = abs;
  }

  const norm = peak > 0 ? 0.85 / peak : 1;
  for (let i = 0; i < length; i++) {
    data[i] *= norm;
  }
  applyLoopCrossfade(data, Math.floor(ctx.sampleRate * 0.12));
  return buffer;
}

function createBurstBuffer(ctx: AudioContext, durationSec = 0.06): AudioBuffer {
  const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    const env = Math.pow(1 - i / length, 1.8);
    data[i] = (Math.random() * 2 - 1) * env;
  }
  return buffer;
}

interface ChannelGraph {
  gain: GainNode;
  sources: Array<AudioBufferSourceNode | OscillatorNode>;
  nodes: AudioNode[];
  timer: number | null;
  activeBurstLeft?: number;
}

class AmbientEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private pinkBuffer: AudioBuffer | null = null;
  private brownBuffer: AudioBuffer | null = null;
  private burstBuffer: AudioBuffer | null = null;

  private levels: AmbientLevels = { ...DEFAULT_AMBIENT_LEVELS };
  private muted = false;
  private playInBackground = false;
  private pausedForHidden = false;
  private visibilityBound = false;

  private channels: Partial<Record<AmbientChannel, ChannelGraph>> = {};
  private pendingSuspendTimer: number | null = null;
  private pendingTeardown = false;

  private cancelPendingSuspend(): void {
    if (this.pendingSuspendTimer !== null) {
      window.clearTimeout(this.pendingSuspendTimer);
      this.pendingSuspendTimer = null;
    }
    this.pendingTeardown = false;
  }

  private scheduleSuspend(fadeTimeConstSec: number, delayMs: number, teardown: boolean): void {
    if (teardown) {
      this.pendingTeardown = true;
    }
    if (this.pendingSuspendTimer !== null) {
      window.clearTimeout(this.pendingSuspendTimer);
      this.pendingSuspendTimer = null;
    }
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(0, this.ctx.currentTime, fadeTimeConstSec);
    }
    if (!this.ctx && !this.pendingTeardown) return;
    this.pendingSuspendTimer = window.setTimeout(() => {
      this.pendingSuspendTimer = null;
      const shouldTeardown = this.pendingTeardown;
      this.pendingTeardown = false;
      if (shouldTeardown) {
        this.teardownChannels();
      }
      if (this.ctx && this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      }
    }, delayMs);
  }

  private readonly handleVisibilityChange = (): void => {
    if (typeof document === 'undefined') return;
    if (document.hidden) {
      if (this.playInBackground) return;
      this.pausedForHidden = true;
      this.clearAllTimers();
      this.scheduleSuspend(0.06, 140, false);
    } else {
      this.pausedForHidden = false;
      if (!this.getActive()) return;
      this.cancelPendingSuspend();
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.ensureMasterGain(ctx);
      this.syncChannels(ctx);
      if (this.masterGain) {
        this.masterGain.gain.setTargetAtTime(1, ctx.currentTime, 0.12);
      }
      this.ensureSchedulersRunning();
    }
  };

  private bindVisibility(): void {
    if (this.visibilityBound || typeof document === 'undefined') return;
    this.visibilityBound = true;
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
  }

  private unbindVisibility(): void {
    if (!this.visibilityBound || typeof document === 'undefined') return;
    this.visibilityBound = false;
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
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
    if (this.ctx.state === 'suspended' && !this.pausedForHidden) {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private ensureMasterGain(ctx: AudioContext): GainNode {
    if (!this.masterGain) {
      this.masterGain = ctx.createGain();
      this.masterGain.gain.value = this.muted || this.pausedForHidden ? 0 : 1;
      this.masterGain.connect(ctx.destination);
    }
    return this.masterGain;
  }

  getActive(): boolean {
    return !this.muted && hasAnyLevel(this.levels);
  }

  setPlayInBackground(enabled: boolean): void {
    this.playInBackground = enabled;
    if (typeof document === 'undefined') return;
    if (enabled && this.pausedForHidden) {
      this.pausedForHidden = false;
      if (!this.getActive()) return;
      this.cancelPendingSuspend();
      const ctx = this.ensureContext();
      if (!ctx) return;
      this.ensureMasterGain(ctx);
      this.syncChannels(ctx);
      if (this.masterGain) {
        this.masterGain.gain.setTargetAtTime(1, ctx.currentTime, 0.1);
      }
      this.ensureSchedulersRunning();
    } else if (!enabled && document.hidden && !this.pausedForHidden) {
      this.pausedForHidden = true;
      this.clearAllTimers();
      this.scheduleSuspend(0.06, 140, false);
    }
  }

  setLevels(next: AmbientLevels): void {
    this.levels = normalizeLevels(next);

    if (!hasAnyLevel(this.levels)) {
      this.unbindVisibility();
      this.clearAllTimers();
      this.scheduleSuspend(0.05, 140, true);
      return;
    }

    if (this.muted) {
      // Keep desired levels stored without creating/resuming AudioContext while muted
      if (this.ctx) {
        for (const ch of CHANNELS) {
          const graph = this.channels[ch];
          if (graph) {
            graph.gain.gain.setTargetAtTime(levelToGain(ch, this.levels[ch]), this.ctx.currentTime, 0.08);
          }
        }
      }
      return;
    }

    this.pausedForHidden =
      !this.playInBackground && typeof document !== 'undefined' ? document.hidden : false;
    this.bindVisibility();
    if (this.pausedForHidden) return;

    this.cancelPendingSuspend();
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.ensureMasterGain(ctx);
    this.syncChannels(ctx);
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(1, ctx.currentTime, 0.1);
    }
    this.ensureSchedulersRunning();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;

    if (muted) {
      this.clearAllTimers();
      this.scheduleSuspend(0.05, 140, false);
      return;
    }

    if (!hasAnyLevel(this.levels)) return;

    this.pausedForHidden =
      !this.playInBackground && typeof document !== 'undefined' ? document.hidden : false;
    this.bindVisibility();
    if (this.pausedForHidden) return;

    this.cancelPendingSuspend();
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.ensureMasterGain(ctx);
    this.syncChannels(ctx);
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(1, ctx.currentTime, 0.1);
    }
    this.ensureSchedulersRunning();
  }

  stopAll(): void {
    this.cancelPendingSuspend();
    this.levels = { ...DEFAULT_AMBIENT_LEVELS };
    this.pausedForHidden = false;
    this.unbindVisibility();
    this.teardownChannels();

    if (this.masterGain) {
      try {
        this.masterGain.disconnect();
      } catch {
        // Ignore already-disconnected node
      }
      this.masterGain = null;
    }

    this.pinkBuffer = null;
    this.brownBuffer = null;
    this.burstBuffer = null;

    if (this.ctx) {
      const ctx = this.ctx;
      this.ctx = null;
      ctx.close().catch(() => {});
    }
  }

  playFocusBell(phase: 'focus' | 'break'): void {
    if (this.muted || typeof window === 'undefined') return;
    const sharedCtx = soundEngine.getContext();
    let ctx: AudioContext | null =
      this.ctx && this.ctx.state === 'running'
        ? this.ctx
        : sharedCtx && sharedCtx.state === 'running'
        ? sharedCtx
        : this.ctx ?? sharedCtx;

    if (typeof document !== 'undefined' && document.hidden) {
      // Still allow bell only if a context is already running; otherwise skip quietly
      if (!ctx || ctx.state !== 'running') return;
    }

    if (!ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      ctx = new AudioCtx();
      this.ctx = ctx;
    }

    const triggerChime = (audioCtx: AudioContext): void => {
      if (this.muted || audioCtx.state !== 'running') return;
      const now = audioCtx.currentTime;
      // 'break' means a Focus block completed (soothing warm bowl triad).
      // 'focus' means a Break ended (gentle ascending call back to focus).
      const notes =
        phase === 'break'
          ? [
              { freq: 523.25, delay: 0.0, dur: 1.45, gain: 0.09 }, // C5
              { freq: 659.25, delay: 0.14, dur: 1.55, gain: 0.07 }, // E5
              { freq: 783.99, delay: 0.28, dur: 1.75, gain: 0.06 }, // G5
            ]
          : [
              { freq: 440.0, delay: 0.0, dur: 0.95, gain: 0.085 }, // A4
              { freq: 659.25, delay: 0.16, dur: 1.25, gain: 0.075 }, // E5
            ];

      for (const note of notes) {
        const start = now + note.delay;
        const osc = audioCtx.createOscillator();
        const harmonic = audioCtx.createOscillator();
        const env = audioCtx.createGain();
        const harmGain = audioCtx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(note.freq, start);

        harmonic.type = 'triangle';
        harmonic.frequency.setValueAtTime(note.freq * 2, start);
        harmGain.gain.setValueAtTime(0.18, start);

        env.gain.setValueAtTime(0.0001, start);
        env.gain.linearRampToValueAtTime(note.gain, start + 0.025);
        env.gain.exponentialRampToValueAtTime(0.0001, start + note.dur);

        osc.connect(env);
        harmonic.connect(harmGain);
        harmGain.connect(env);
        env.connect(audioCtx.destination);

        osc.start(start);
        harmonic.start(start);
        osc.stop(start + note.dur + 0.04);
        harmonic.stop(start + note.dur + 0.04);

        osc.onended = () => {
          try {
            osc.disconnect();
            harmonic.disconnect();
            harmGain.disconnect();
            env.disconnect();
          } catch {
            // Ignore cleanup race
          }
        };
      }
    };

    if (ctx.state === 'running') {
      triggerChime(ctx);
    } else if (ctx.state === 'suspended') {
      ctx
        .resume()
        .then(() => triggerChime(ctx))
        .catch(() => {});
    }
  }

  private syncChannels(ctx: AudioContext): void {
    for (const ch of CHANNELS) {
      const level = this.levels[ch];
      const existing = this.channels[ch];
      if (level <= 0) {
        if (existing) {
          this.destroyChannel(ch);
        }
        continue;
      }

      const graph = existing ?? this.createChannel(ctx, ch);
      if (graph) {
        graph.gain.gain.setTargetAtTime(levelToGain(ch, level), ctx.currentTime, 0.12);
      }
    }
  }

  private createChannel(ctx: AudioContext, channel: AmbientChannel): ChannelGraph | null {
    const masterGain = this.ensureMasterGain(ctx);

    if (channel === 'rain' && !this.pinkBuffer) {
      this.pinkBuffer = createPinkNoiseBuffer(ctx, 3.2);
    } else if (channel === 'cafe') {
      if (!this.brownBuffer) this.brownBuffer = createBrownNoiseBuffer(ctx, 3.6);
      if (!this.pinkBuffer) this.pinkBuffer = createPinkNoiseBuffer(ctx, 3.2);
    } else if (channel === 'fireplace') {
      if (!this.brownBuffer) this.brownBuffer = createBrownNoiseBuffer(ctx, 3.6);
      if (!this.burstBuffer) this.burstBuffer = createBurstBuffer(ctx, 0.06);
    } else if (channel === 'keyboard' && !this.burstBuffer) {
      this.burstBuffer = createBurstBuffer(ctx, 0.06);
    } else if (channel === 'rooftop' && !this.pinkBuffer) {
      this.pinkBuffer = createPinkNoiseBuffer(ctx, 3.2);
    }

    const gain = ctx.createGain();
    gain.gain.value = 0.0001;
    gain.connect(masterGain);

    const sources: Array<AudioBufferSourceNode | OscillatorNode> = [];
    const nodes: AudioNode[] = [gain];

    if (channel === 'rain' && this.pinkBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.pinkBuffer;
      src.loop = true;

      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 280;
      hp.Q.value = 0.7;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2900;
      lp.Q.value = 0.6;

      // Gentle wind drift LFO
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.14;
      const lfoDepth = ctx.createGain();
      lfoDepth.gain.value = 420;
      lfo.connect(lfoDepth);
      lfoDepth.connect(lp.frequency);

      src.connect(hp);
      hp.connect(lp);
      lp.connect(gain);

      src.start();
      lfo.start();
      sources.push(src, lfo);
      nodes.push(hp, lp, lfoDepth);
    } else if (channel === 'cafe' && this.brownBuffer && this.pinkBuffer) {
      // Warm low murmur bed
      const brownSrc = ctx.createBufferSource();
      brownSrc.buffer = this.brownBuffer;
      brownSrc.loop = true;

      const brownLp = ctx.createBiquadFilter();
      brownLp.type = 'lowpass';
      brownLp.frequency.value = 620;
      brownLp.Q.value = 0.9;

      const warmth = ctx.createBiquadFilter();
      warmth.type = 'peaking';
      warmth.frequency.value = 320;
      warmth.Q.value = 0.9;
      warmth.gain.value = 4;

      // Subtle mid-band chatter wash
      const pinkSrc = ctx.createBufferSource();
      pinkSrc.buffer = this.pinkBuffer;
      pinkSrc.loop = true;

      const chatterBp = ctx.createBiquadFilter();
      chatterBp.type = 'bandpass';
      chatterBp.frequency.value = 540;
      chatterBp.Q.value = 1.2;

      const chatterGain = ctx.createGain();
      chatterGain.gain.value = 0.2;

      // Slow breathing LFO swell
      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.085;
      const lfoFilterDepth = ctx.createGain();
      lfoFilterDepth.gain.value = 150;
      const lfoGainDepth = ctx.createGain();
      lfoGainDepth.gain.value = 0.06;

      lfo.connect(lfoFilterDepth);
      lfoFilterDepth.connect(brownLp.frequency);
      lfo.connect(lfoGainDepth);
      lfoGainDepth.connect(chatterGain.gain);

      brownSrc.connect(brownLp);
      brownLp.connect(warmth);
      warmth.connect(gain);

      pinkSrc.connect(chatterBp);
      chatterBp.connect(chatterGain);
      chatterGain.connect(gain);

      brownSrc.start();
      pinkSrc.start();
      lfo.start();

      sources.push(brownSrc, pinkSrc, lfo);
      nodes.push(brownLp, warmth, chatterBp, chatterGain, lfoFilterDepth, lfoGainDepth);
    } else if (channel === 'fireplace' && this.brownBuffer) {
      // Soft low hearth rumble
      const src = ctx.createBufferSource();
      src.buffer = this.brownBuffer;
      src.loop = true;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 180;
      lp.Q.value = 0.85;

      const rumbleGain = ctx.createGain();
      rumbleGain.gain.value = 0.92;

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.26;
      const lfoDepth = ctx.createGain();
      lfoDepth.gain.value = 45;
      lfo.connect(lfoDepth);
      lfoDepth.connect(lp.frequency);

      src.connect(lp);
      lp.connect(rumbleGain);
      rumbleGain.connect(gain);

      src.start();
      lfo.start();

      sources.push(src, lfo);
      nodes.push(lp, rumbleGain, lfoDepth);
    } else if (channel === 'rooftop' && this.pinkBuffer) {
      // Soft high-altitude wind bed
      const src = ctx.createBufferSource();
      src.buffer = this.pinkBuffer;
      src.loop = true;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 380;
      bp.Q.value = 1.4;

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 920;
      lp.Q.value = 0.7;

      // Dedicated bed gain keeps the swell LFO strictly within [0.44, 1.0]
      // without fighting slider automation on the channel's outer `gain` node.
      const windGain = ctx.createGain();
      windGain.gain.value = 0.72;

      // Slow bandpass sweep (380Hz ± 210Hz => [170Hz, 590Hz])
      const freqLfo = ctx.createOscillator();
      freqLfo.type = 'sine';
      freqLfo.frequency.value = 0.09;
      const freqLfoDepth = ctx.createGain();
      freqLfoDepth.gain.value = 210;
      freqLfo.connect(freqLfoDepth);
      freqLfoDepth.connect(bp.frequency);

      // Slow gust swell (0.72 ± 0.28 => [0.44, 1.0])
      const gainLfo = ctx.createOscillator();
      gainLfo.type = 'sine';
      gainLfo.frequency.value = 0.055;
      const gainLfoDepth = ctx.createGain();
      gainLfoDepth.gain.value = 0.28;
      gainLfo.connect(gainLfoDepth);
      gainLfoDepth.connect(windGain.gain);

      src.connect(bp);
      bp.connect(lp);
      lp.connect(windGain);
      windGain.connect(gain);

      src.start();
      freqLfo.start();
      gainLfo.start();

      sources.push(src, freqLfo, gainLfo);
      nodes.push(bp, lp, windGain, freqLfoDepth, gainLfoDepth);
    }
    // Note: 'keyboard' is purely scheduled soft filtered key-clicks into `gain`.

    const graph: ChannelGraph = {
      gain,
      sources,
      nodes,
      timer: null,
      activeBurstLeft: channel === 'keyboard' ? 4 : 0,
    };
    this.channels[channel] = graph;
    return graph;
  }

  private ensureSchedulersRunning(): void {
    if (this.muted || this.pausedForHidden || !this.ctx) return;

    if (this.channels.rain && this.channels.rain.timer === null && this.levels.rain > 0) {
      this.scheduleRainDroplet();
    }
    if (
      this.channels.fireplace &&
      this.channels.fireplace.timer === null &&
      this.levels.fireplace > 0
    ) {
      this.scheduleFireplaceCrackle();
    }
    if (
      this.channels.keyboard &&
      this.channels.keyboard.timer === null &&
      this.levels.keyboard > 0
    ) {
      this.scheduleKeyboardClick();
    }
    if (
      this.channels.rooftop &&
      this.channels.rooftop.timer === null &&
      this.levels.rooftop > 0
    ) {
      this.scheduleRooftopCrickets();
    }
  }

  private scheduleRainDroplet(): void {
    const graph = this.channels.rain;
    if (!graph || this.muted || this.pausedForHidden || this.levels.rain <= 0) return;

    const density = 0.45 + (this.levels.rain / 100) * 0.9;
    const delayMs = Math.round((240 + Math.random() * 780) / density);

    graph.timer = window.setTimeout(() => {
      graph.timer = null;
      if (!this.ctx || !this.channels.rain || this.muted || this.pausedForHidden) return;
      if (this.ctx.state === 'running') {
        this.playRainDroplet(this.ctx, this.channels.rain.gain);
      }
      this.scheduleRainDroplet();
    }, delayMs);
  }

  private playRainDroplet(ctx: AudioContext, target: GainNode): void {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    const startFreq = 1350 + Math.random() * 1450;
    const dur = 0.045 + Math.random() * 0.045;

    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(startFreq * 0.62, now + dur);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.06 + Math.random() * 0.05, now + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(env);
    env.connect(target);
    osc.start(now);
    osc.stop(now + dur + 0.01);
    osc.onended = () => {
      try {
        osc.disconnect();
        env.disconnect();
      } catch {
        // Ignore cleanup race
      }
    };
  }

  private scheduleFireplaceCrackle(): void {
    const graph = this.channels.fireplace;
    if (!graph || this.muted || this.pausedForHidden || this.levels.fireplace <= 0) return;

    const delayMs = Math.round(170 + Math.random() * 820);
    graph.timer = window.setTimeout(() => {
      graph.timer = null;
      if (!this.ctx || !this.channels.fireplace || this.muted || this.pausedForHidden) return;
      if (this.ctx.state === 'running') {
        this.playCracklePop(this.ctx, this.channels.fireplace.gain);
        // Occasional subtle double-pop
        if (Math.random() < 0.28) {
          this.playCracklePop(this.ctx, this.channels.fireplace.gain, 0.045 + Math.random() * 0.055);
        }
      }
      this.scheduleFireplaceCrackle();
    }, delayMs);
  }

  private playCracklePop(ctx: AudioContext, target: GainNode, offsetSec = 0): void {
    if (!this.burstBuffer) return;
    const now = ctx.currentTime + offsetSec;
    const src = ctx.createBufferSource();
    src.buffer = this.burstBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1600 + Math.random() * 2400, now);
    bp.Q.setValueAtTime(1.8 + Math.random() * 2.2, now);

    const env = ctx.createGain();
    const dur = 0.012 + Math.random() * 0.022;
    const peak = 0.22 + Math.random() * 0.3;
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peak, now + 0.002);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(bp);
    bp.connect(env);
    env.connect(target);
    src.start(now);
    src.stop(now + dur + 0.008);
    src.onended = () => {
      try {
        src.disconnect();
        bp.disconnect();
        env.disconnect();
      } catch {
        // Ignore cleanup race
      }
    };
  }

  private scheduleKeyboardClick(): void {
    const graph = this.channels.keyboard;
    if (!graph || this.muted || this.pausedForHidden || this.levels.keyboard <= 0) return;

    const remaining = graph.activeBurstLeft ?? 0;
    let delayMs: number;
    if (remaining > 0) {
      delayMs = Math.round(90 + Math.random() * 95);
    } else {
      // Natural pause between calm typing bursts
      delayMs = Math.round(520 + Math.random() * 1450);
    }

    graph.timer = window.setTimeout(() => {
      graph.timer = null;
      const g = this.channels.keyboard;
      if (!this.ctx || !g || this.muted || this.pausedForHidden) return;

      const left = g.activeBurstLeft ?? 0;
      const isSpacebar = left === 1 && Math.random() < 0.65;
      if (this.ctx.state === 'running') {
        this.playKeyClick(this.ctx, g.gain, isSpacebar);
      }

      if (left <= 1) {
        g.activeBurstLeft = 3 + Math.floor(Math.random() * 7);
      } else {
        g.activeBurstLeft = left - 1;
      }

      this.scheduleKeyboardClick();
    }, delayMs);
  }

  private playKeyClick(ctx: AudioContext, target: GainNode, isSpacebar: boolean): void {
    if (!this.burstBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.burstBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(
      isSpacebar ? 580 + Math.random() * 190 : 1200 + Math.random() * 900,
      now
    );
    bp.Q.setValueAtTime(isSpacebar ? 1.4 : 1.7, now);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(isSpacebar ? 1400 : 3200, now);

    const env = ctx.createGain();
    const dur = isSpacebar ? 0.032 : 0.018 + Math.random() * 0.012;
    const peak = isSpacebar ? 0.34 : 0.25 + Math.random() * 0.22;
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peak, now + 0.002);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(bp);
    bp.connect(lp);
    lp.connect(env);
    env.connect(target);
    src.start(now);
    src.stop(now + dur + 0.01);
    src.onended = () => {
      try {
        src.disconnect();
        bp.disconnect();
        lp.disconnect();
        env.disconnect();
      } catch {
        // Ignore cleanup race
      }
    };
  }

  private scheduleRooftopCrickets(): void {
    const graph = this.channels.rooftop;
    if (!graph || this.muted || this.pausedForHidden || this.levels.rooftop <= 0) return;

    const delayMs = Math.round(900 + Math.random() * 1900);
    graph.timer = window.setTimeout(() => {
      graph.timer = null;
      if (
        !this.ctx ||
        this.channels.rooftop !== graph ||
        this.muted ||
        this.pausedForHidden ||
        this.levels.rooftop <= 0
      ) {
        return;
      }
      if (this.ctx.state === 'running') {
        this.playCricketChirp(this.ctx, graph.gain);
      }
      this.scheduleRooftopCrickets();
    }, delayMs);
  }

  private playCricketChirp(ctx: AudioContext, target: GainNode): void {
    const baseTime = ctx.currentTime;
    const pulseCount = Math.random() < 0.5 ? 3 : 4;
    const freq = 4150 + Math.random() * 300;
    const pulseDur = 0.028;
    const pulseSpacing = 0.042;

    for (let i = 0; i < pulseCount; i++) {
      const start = baseTime + i * pulseSpacing;
      const peak = 0.014 + Math.random() * 0.008;

      const osc = ctx.createOscillator();
      const env = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(peak, start + 0.002);
      env.gain.exponentialRampToValueAtTime(0.0001, start + pulseDur);

      osc.connect(env);
      env.connect(target);
      osc.start(start);
      osc.stop(start + pulseDur + 0.006);
      osc.onended = () => {
        try {
          osc.disconnect();
          env.disconnect();
        } catch {
          // Ignore cleanup race
        }
      };
    }
  }

  private clearAllTimers(): void {
    for (const ch of CHANNELS) {
      const graph = this.channels[ch];
      if (graph && graph.timer !== null) {
        window.clearTimeout(graph.timer);
        graph.timer = null;
      }
    }
  }

  private destroyChannel(channel: AmbientChannel): void {
    const graph = this.channels[channel];
    if (!graph) return;
    delete this.channels[channel];

    if (graph.timer !== null) {
      window.clearTimeout(graph.timer);
      graph.timer = null;
    }

    for (const src of graph.sources) {
      try {
        src.stop();
      } catch {
        // Already stopped
      }
      try {
        src.disconnect();
      } catch {
        // Already disconnected
      }
    }

    for (const node of graph.nodes) {
      try {
        node.disconnect();
      } catch {
        // Already disconnected
      }
    }
  }

  private teardownChannels(): void {
    for (const ch of CHANNELS) {
      this.destroyChannel(ch);
    }
  }
}

export const ambientEngine = new AmbientEngine();
