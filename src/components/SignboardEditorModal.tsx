import React, { useEffect, useRef, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import {
  drawSignboardPanel,
  SIGNBOARD_FONT_STACKS,
} from '../engine/signboardRenderer';
import {
  DEFAULT_SIGNBOARD_CONFIG,
  normalizeSignboardConfig,
  type SignboardAlign,
  type SignboardBoardStyle,
  type SignboardConfig,
  type SignboardFontFamily,
} from '../types/office';
import { IconClose } from './PixelIcons';
import { RgbColorWheel } from './RgbColorWheel';

interface SignboardEditorModalProps {
  initialConfig?: Partial<SignboardConfig>;
  readOnly?: boolean;
  onSave?: (config: SignboardConfig) => Promise<void> | void;
  onClose: () => void;
}

const BOARD_STYLES: Array<{ id: SignboardBoardStyle; label: string }> = [
  { id: 'modern', label: 'Modern' },
  { id: 'neon', label: 'Neon' },
  { id: 'wood', label: 'Wood' },
  { id: 'marquee', label: 'Marquee' },
  { id: 'minimal', label: 'Minimal' },
];

const QUICK_THEMES: Array<{
  label: string;
  patch: Partial<SignboardConfig>;
}> = [
  {
    label: 'Office Glass',
    patch: {
      boardStyle: 'modern',
      bgColor: '#0f172a',
      textColor: '#f8fafc',
      borderColor: '#38bdf8',
      borderWidth: 2,
      borderRadius: 6,
      glow: false,
    },
  },
  {
    label: 'Cyber Neon',
    patch: {
      boardStyle: 'neon',
      bgColor: '#09091a',
      textColor: '#f0abfc',
      borderColor: '#e879f9',
      borderWidth: 3,
      borderRadius: 10,
      glow: true,
    },
  },
  {
    label: 'Warm Wood',
    patch: {
      boardStyle: 'wood',
      bgColor: '#5c3419',
      textColor: '#fef3c7',
      borderColor: '#c08552',
      borderWidth: 4,
      borderRadius: 6,
      glow: false,
    },
  },
  {
    label: 'Cinema Marquee',
    patch: {
      boardStyle: 'marquee',
      bgColor: '#1e1b2e',
      textColor: '#fef08a',
      borderColor: '#b45309',
      borderWidth: 5,
      borderRadius: 8,
      glow: true,
    },
  },
  {
    label: 'Krusty Gold',
    patch: {
      boardStyle: 'modern',
      bgColor: '#0b2b18',
      textColor: '#bbf7d0',
      borderColor: '#4ade80',
      borderWidth: 3,
      borderRadius: 8,
      glow: true,
    },
  },
];

const WIDTH_PRESETS = [2, 3, 4, 6] as const;
const HEIGHT_PRESETS = [36, 48, 72, 96] as const;
const FONT_SIZE_PRESETS = [10, 14, 20, 28] as const;
const FONT_KEYS = Object.keys(SIGNBOARD_FONT_STACKS) as SignboardFontFamily[];

type ColorTab = 'text' | 'bg' | 'border';

export const SignboardEditorModal: React.FC<SignboardEditorModalProps> = ({
  initialConfig,
  readOnly = false,
  onSave,
  onClose,
}) => {
  const [draft, setDraft] = useState<SignboardConfig>(() =>
    normalizeSignboardConfig(initialConfig)
  );
  const [colorTab, setColorTab] = useState<ColorTab>('text');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const previewRef = useRef<HTMLCanvasElement | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;

  const update = (patch: Partial<SignboardConfig>) => {
    setDraft((prev) => normalizeSignboardConfig({ ...prev, ...patch }));
  };

  useEffect(() => {
    const canvas = previewRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const draw = (now: number) => {
      const cfg = draftRef.current;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = canvas.clientWidth || 560;
      const h = canvas.clientHeight || 176;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      // Subtle dark studio grid backdrop
      ctx.fillStyle = '#090f1d';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx < w; gx += 24) {
        ctx.beginPath();
        ctx.moveTo(gx + 0.5, 0);
        ctx.lineTo(gx + 0.5, h);
        ctx.stroke();
      }
      for (let gy = 0; gy < h; gy += 24) {
        ctx.beginPath();
        ctx.moveTo(0, gy + 0.5);
        ctx.lineTo(w, gy + 0.5);
        ctx.stroke();
      }

      const rawW = cfg.widthTiles * 32;
      const rawH = cfg.heightPx;
      const rawStand = cfg.standHeight * 0.65;
      const scale = Math.min(1.65, (w - 48) / rawW, (h - 28) / (rawH + rawStand));
      const pw = rawW * scale;
      const ph = rawH * scale;
      const standPx = rawStand * scale;
      const px = (w - pw) / 2;
      const py = (h - (ph + standPx)) / 2;

      // Ground baseline + stand posts
      const groundY = py + ph + standPx;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
      ctx.beginPath();
      ctx.ellipse(w / 2, groundY, pw * 0.42, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      if (cfg.standHeight > 0) {
        const postFill =
          cfg.boardStyle === 'wood'
            ? '#784826'
            : cfg.boardStyle === 'minimal'
            ? 'rgba(148, 163, 184, 0.72)'
            : '#334155';
        const offsets = cfg.widthTiles <= 1.5 ? [0] : [-pw * 0.34, pw * 0.34];
        for (const off of offsets) {
          ctx.fillStyle = postFill;
          ctx.fillRect(w / 2 + off - 3, py + ph - 2, 6, standPx + 2);
        }
      }

      drawSignboardPanel(ctx, px, py, pw, ph, cfg, now, scale);
    };

    const animated = draft.boardStyle === 'neon' || draft.boardStyle === 'marquee';
    if (!animated) {
      draw(performance.now());
      return;
    }

    let rafId = 0;
    const tick = (now: number) => {
      draw(now);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [draft]);

  const handleSave = async () => {
    if (!onSave) {
      onClose();
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await onSave(normalizeSignboardConfig(draft));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save signboard');
    } finally {
      setSaving(false);
    }
  };

  const activeColorValue =
    colorTab === 'text'
      ? draft.textColor
      : colorTab === 'bg'
      ? draft.bgColor
      : draft.borderColor;

  const setActiveColorValue = (hex: string) => {
    if (colorTab === 'text') update({ textColor: hex });
    else if (colorTab === 'bg') update({ bgColor: hex });
    else update({ borderColor: hex });
  };

  return (
    <Dialog.Root open onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[3px]" />
        <Dialog.Content
          data-hud-modal="true"
          className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-[min(52rem,calc(100vw-2rem))] max-h-[92vh] hud-glass-strong rounded-xl border border-white/15 overflow-hidden flex flex-col focus:outline-none text-slate-100"
        >
          {/* Header */}
          <div className="px-6 py-4 bg-white/[0.03] border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
            <div>
              <Dialog.Title className="font-pixel text-sm font-bold text-[var(--hud-accent)] tracking-wide">
                {readOnly ? 'SIGNBOARD' : 'SIGNBOARD DESIGNER'}
              </Dialog.Title>
              <Dialog.Description className="text-xs text-slate-400 mt-0.5">
                {readOnly
                  ? 'Signboard message (Admins can edit)'
                  : 'Customize size, colors, font, board style, and text styling'}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close signboard modal"
                className="hud-focus-ring w-9 h-9 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer transition"
              >
                <IconClose className="w-4 h-4" />
              </button>
            </Dialog.Close>
          </div>

          {/* Live Canvas Preview */}
          <div className="px-6 pt-4 shrink-0">
            <div className="rounded-xl overflow-hidden border border-white/12 bg-[#090f1d]">
              <canvas
                ref={previewRef}
                className="w-full h-[170px] block"
              />
            </div>
          </div>

          {readOnly ? (
            <div className="p-6 space-y-4">
              <div className="rounded-xl bg-white/[0.04] border border-white/10 p-4 text-sm text-slate-100 whitespace-pre-wrap leading-relaxed">
                {draft.text || '(Empty signboard)'}
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg px-5 py-2 bg-white/10 hover:bg-white/20 text-xs font-semibold text-white cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Scrollable Editor Controls */}
              <div className="p-6 space-y-5 overflow-y-auto">
                {error && (
                  <div className="rounded-xl bg-rose-500/15 border border-rose-400/40 px-4 py-2.5 text-xs text-rose-200">
                    {error}
                  </div>
                )}

                {/* 1. Message */}
                <section className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="sb-text-input"
                      className="font-pixel text-[10px] text-slate-300 uppercase"
                    >
                      Signboard Text
                    </label>
                    <span className="text-[11px] text-slate-400 tabular-nums">
                      {draft.text.length}/140
                    </span>
                  </div>
                  <textarea
                    id="sb-text-input"
                    rows={2}
                    maxLength={140}
                    value={draft.text}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, text: e.target.value.slice(0, 140) }))
                    }
                    placeholder="Type message for your office signboard..."
                    className="w-full rounded-xl bg-black/35 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[var(--hud-accent)] resize-none"
                  />
                </section>

                {/* 2. Board Style & Quick Presets */}
                <section className="space-y-2.5">
                  <div className="font-pixel text-[10px] text-slate-300 uppercase">
                    Board Style
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                    {BOARD_STYLES.map((st) => {
                      const active = draft.boardStyle === st.id;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => update({ boardStyle: st.id })}
                          className={`h-9 rounded-lg border text-xs font-semibold cursor-pointer transition ${
                            active
                              ? 'bg-[var(--hud-accent-soft)] border-[var(--hud-accent)] text-white'
                              : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.09]'
                          }`}
                        >
                          {st.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[10px] text-slate-400 mr-1">Presets:</span>
                    {QUICK_THEMES.map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => update(preset.patch)}
                        className="px-2.5 py-1 rounded-md bg-white/[0.05] hover:bg-white/[0.12] border border-white/10 text-[11px] text-slate-200 cursor-pointer transition"
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </section>

                {/* 3. Size & Frame Controls */}
                <section className="rounded-xl bg-white/[0.04] border border-white/10 p-4 space-y-3.5">
                  <div className="font-pixel text-[10px] text-slate-300 uppercase">
                    Size &amp; Frame
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-300">Board Width</span>
                        <span className="font-mono text-white font-semibold">
                          {draft.widthTiles} tiles
                        </span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={8}
                        step={0.5}
                        value={draft.widthTiles}
                        onChange={(e) => update({ widthTiles: Number(e.target.value) })}
                        className="w-full accent-sky-400 cursor-pointer"
                      />
                      <div className="flex gap-1.5">
                        {WIDTH_PRESETS.map((p) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => update({ widthTiles: p })}
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-mono cursor-pointer ${
                              draft.widthTiles === p
                                ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                                : 'bg-white/[0.04] border-white/10 text-slate-400'
                            }`}
                          >
                            {p}t
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-300">Board Height</span>
                        <span className="font-mono text-white font-semibold">
                          {draft.heightPx} px
                        </span>
                      </div>
                      <input
                        type="range"
                        min={28}
                        max={120}
                        step={4}
                        value={draft.heightPx}
                        onChange={(e) => update({ heightPx: Number(e.target.value) })}
                        className="w-full accent-sky-400 cursor-pointer"
                      />
                      <div className="flex gap-1.5">
                        {HEIGHT_PRESETS.map((p) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => update({ heightPx: p })}
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-mono cursor-pointer ${
                              draft.heightPx === p
                                ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                                : 'bg-white/[0.04] border-white/10 text-slate-400'
                            }`}
                          >
                            {p}px
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-300">Stand Height</span>
                        <span className="font-mono text-white font-semibold">
                          {draft.standHeight} px
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={48}
                        step={2}
                        value={draft.standHeight}
                        onChange={(e) => update({ standHeight: Number(e.target.value) })}
                        className="w-full accent-sky-400 cursor-pointer"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-300">Border Size</span>
                          <span className="font-mono text-white font-semibold">
                            {draft.borderWidth}px
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={8}
                          step={1}
                          value={draft.borderWidth}
                          onChange={(e) => update({ borderWidth: Number(e.target.value) })}
                          className="w-full accent-sky-400 cursor-pointer"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-300">Radius</span>
                          <span className="font-mono text-white font-semibold">
                            {draft.borderRadius}px
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={18}
                          step={2}
                          value={draft.borderRadius}
                          onChange={(e) => update({ borderRadius: Number(e.target.value) })}
                          className="w-full accent-sky-400 cursor-pointer"
                        />
                      </div>
                    </div>
                  </div>
                </section>

                {/* 4. Typography & Text Styles */}
                <section className="rounded-xl bg-white/[0.04] border border-white/10 p-4 space-y-3.5">
                  <div className="font-pixel text-[10px] text-slate-300 uppercase">
                    Font &amp; Text Styles
                  </div>

                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                    {FONT_KEYS.map((fk) => {
                      const active = draft.fontFamily === fk;
                      const meta = SIGNBOARD_FONT_STACKS[fk];
                      return (
                        <button
                          key={fk}
                          type="button"
                          onClick={() => update({ fontFamily: fk })}
                          style={{ fontFamily: meta.css }}
                          className={`h-10 rounded-lg border text-xs font-semibold cursor-pointer transition ${
                            active
                              ? 'bg-[var(--hud-accent-soft)] border-[var(--hud-accent)] text-white'
                              : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.09]'
                          }`}
                        >
                          {meta.label}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-300">Font Size</span>
                        <span className="font-mono text-white font-semibold">
                          {draft.fontSize} px
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="range"
                          min={8}
                          max={40}
                          step={1}
                          value={draft.fontSize}
                          onChange={(e) => update({ fontSize: Number(e.target.value) })}
                          className="flex-1 accent-sky-400 cursor-pointer"
                        />
                        <input
                          type="number"
                          min={8}
                          max={40}
                          value={draft.fontSize}
                          onChange={(e) => update({ fontSize: Number(e.target.value) })}
                          className="w-16 h-8 rounded-lg bg-black/35 border border-white/15 px-2 text-xs font-mono text-white text-center"
                        />
                      </div>
                      <div className="flex gap-1.5">
                        {FONT_SIZE_PRESETS.map((p) => (
                          <button
                            key={p}
                            type="button"
                            onClick={() => update({ fontSize: p })}
                            className={`px-2 py-0.5 rounded-md border text-[10px] font-mono cursor-pointer ${
                              draft.fontSize === p
                                ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                                : 'bg-white/[0.04] border-white/10 text-slate-400'
                            }`}
                          >
                            {p}px
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => update({ bold: !draft.bold })}
                          className={`h-8 px-3 rounded-lg border text-xs font-black cursor-pointer ${
                            draft.bold
                              ? 'bg-[var(--hud-accent-soft)] border-[var(--hud-accent)] text-white'
                              : 'bg-white/[0.04] border-white/10 text-slate-300'
                          }`}
                        >
                          B
                        </button>
                        <button
                          type="button"
                          onClick={() => update({ italic: !draft.italic })}
                          className={`h-8 px-3 rounded-lg border text-xs italic cursor-pointer ${
                            draft.italic
                              ? 'bg-[var(--hud-accent-soft)] border-[var(--hud-accent)] text-white'
                              : 'bg-white/[0.04] border-white/10 text-slate-300'
                          }`}
                        >
                          I
                        </button>
                        <button
                          type="button"
                          onClick={() => update({ underline: !draft.underline })}
                          className={`h-8 px-3 rounded-lg border text-xs underline cursor-pointer ${
                            draft.underline
                              ? 'bg-[var(--hud-accent-soft)] border-[var(--hud-accent)] text-white'
                              : 'bg-white/[0.04] border-white/10 text-slate-300'
                          }`}
                        >
                          U
                        </button>
                        <button
                          type="button"
                          onClick={() => update({ uppercase: !draft.uppercase })}
                          className={`h-8 px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                            draft.uppercase
                              ? 'bg-[var(--hud-accent-soft)] border-[var(--hud-accent)] text-white'
                              : 'bg-white/[0.04] border-white/10 text-slate-300'
                          }`}
                        >
                          AA
                        </button>
                        <button
                          type="button"
                          onClick={() => update({ glow: !draft.glow })}
                          className={`h-8 px-3 rounded-lg border text-xs font-semibold cursor-pointer ${
                            draft.glow
                              ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                              : 'bg-white/[0.04] border-white/10 text-slate-300'
                          }`}
                        >
                          ✦ Glow
                        </button>
                      </div>
                      <div className="flex gap-1.5">
                        {(['left', 'center', 'right'] as SignboardAlign[]).map((al) => (
                          <button
                            key={al}
                            type="button"
                            onClick={() => update({ align: al })}
                            className={`flex-1 h-8 rounded-lg border text-[11px] font-semibold capitalize cursor-pointer ${
                              draft.align === al
                                ? 'bg-[var(--hud-accent-soft)] border-[var(--hud-accent)] text-white'
                                : 'bg-white/[0.04] border-white/10 text-slate-300'
                            }`}
                          >
                            {al}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </section>

                {/* 5. Colors (Tabbed RGB Color Wheel) */}
                <section className="rounded-xl bg-white/[0.04] border border-white/10 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="font-pixel text-[10px] text-slate-300 uppercase">
                      Colors
                    </div>
                    <div className="flex gap-1.5">
                      {(
                        [
                          { id: 'text', label: 'Text', color: draft.textColor },
                          { id: 'bg', label: 'Background', color: draft.bgColor },
                          { id: 'border', label: 'Border / Glow', color: draft.borderColor },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setColorTab(tab.id)}
                          className={`h-8 px-2.5 rounded-lg border text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition ${
                            colorTab === tab.id
                              ? 'bg-[var(--hud-accent-soft)] border-[var(--hud-accent)] text-white'
                              : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.09]'
                          }`}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-sm border border-white/30 shrink-0"
                            style={{ backgroundColor: tab.color }}
                          />
                          <span>{tab.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <RgbColorWheel
                    value={activeColorValue}
                    onChange={setActiveColorValue}
                  />
                </section>
              </div>

              {/* Footer */}
              <div className="px-6 py-3.5 bg-white/[0.03] border-t border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setDraft({ ...DEFAULT_SIGNBOARD_CONFIG })}
                  className="hud-focus-ring rounded-lg px-3.5 py-2 bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-xs font-semibold text-slate-200 cursor-pointer transition"
                >
                  Reset Default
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
                    disabled={saving}
                    onClick={handleSave}
                    className="hud-focus-ring rounded-lg px-5 py-2 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-45 text-emerald-950 font-pixel text-[11px] font-bold cursor-pointer transition"
                  >
                    {saving ? 'SAVING...' : 'SAVE SIGNBOARD'}
                  </button>
                </div>
              </div>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
