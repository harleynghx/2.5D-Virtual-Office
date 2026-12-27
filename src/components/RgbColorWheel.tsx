import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface RgbColorWheelProps {
  value: string;
  onChange: (hex: string) => void;
  label?: string;
  size?: 'xs' | 'sm' | 'md';
  isCustomActive?: boolean;
}

interface RGB {
  r: number;
  g: number;
  b: number;
}

interface HSV {
  h: number; // 0..360
  s: number; // 0..1
  v: number; // 0..1
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function normalizeHex(raw: string): string | null {
  const s = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(s)) {
    return `#${s.toLowerCase()}`;
  }
  if (/^[0-9a-fA-F]{3}$/.test(s)) {
    return `#${s
      .split('')
      .map((ch) => ch + ch)
      .join('')
      .toLowerCase()}`;
  }
  return null;
}

function hexToRgb(hex: string): RGB {
  const norm = normalizeHex(hex) ?? '#38bdf8';
  const num = parseInt(norm.slice(1), 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function rgbToHex({ r, g, b }: RGB): string {
  const toHex = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function rgbToHsv({ r, g, b }: RGB): HSV {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : d / max;
  return { h, s, v: max };
}

function hsvToRgb({ h, s, v }: HSV): RGB {
  const c = v * s;
  const hh = ((h % 360) + 360) % 360;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = v - c;
  let rn = 0;
  let gn = 0;
  let bn = 0;
  if (hh < 60) [rn, gn, bn] = [c, x, 0];
  else if (hh < 120) [rn, gn, bn] = [x, c, 0];
  else if (hh < 180) [rn, gn, bn] = [0, c, x];
  else if (hh < 240) [rn, gn, bn] = [0, x, c];
  else if (hh < 300) [rn, gn, bn] = [x, 0, c];
  else [rn, gn, bn] = [c, 0, x];
  return {
    r: Math.round((rn + m) * 255),
    g: Math.round((gn + m) * 255),
    b: Math.round((bn + m) * 255),
  };
}

const WHEEL_SIZE = 148;
const POPOVER_W = 224;
const POPOVER_H = 290;

const SIZE_CLASSES: Record<'xs' | 'sm' | 'md', string> = {
  xs: 'w-4 h-4',
  sm: 'w-5 h-5',
  md: 'w-6 h-6',
};

export const RgbColorWheel: React.FC<RgbColorWheelProps> = ({
  value,
  onChange,
  label,
  size = 'sm',
  isCustomActive,
}) => {
  const normalizedProp = normalizeHex(value) ?? '#38bdf8';
  const [open, setOpen] = useState(false);
  const [hsv, setHsv] = useState<HSV>(() => rgbToHsv(hexToRgb(normalizedProp)));
  const [hexDraft, setHexDraft] = useState(normalizedProp);
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const wheelCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Sync from external prop when it differs from current HSV color
  useEffect(() => {
    const currentHex = rgbToHex(hsvToRgb(hsv));
    if (normalizedProp !== currentHex) {
      setHsv(rgbToHsv(hexToRgb(normalizedProp)));
    }
    setHexDraft(normalizedProp);
  }, [normalizedProp]); // eslint-disable-line react-hooks/exhaustive-deps

  const updatePosition = useCallback(() => {
    const btn = triggerRef.current;
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const margin = 8;
    const preferBelow = rect.bottom + POPOVER_H + margin <= window.innerHeight;
    const top = preferBelow
      ? rect.bottom + 6
      : Math.max(margin, rect.top - POPOVER_H - 6);
    const left = clamp(
      rect.left - POPOVER_W / 2 + rect.width / 2,
      margin,
      window.innerWidth - POPOVER_W - margin
    );
    setCoords({ top, left });
  }, []);

  useEffect(() => {
    if (!open) return;
    updatePosition();

    const onDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        popoverRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    };
    const onScrollOrResize = () => updatePosition();

    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onScrollOrResize);
    window.addEventListener('scroll', onScrollOrResize, true);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('scroll', onScrollOrResize, true);
    };
  }, [open, updatePosition]);

  // Draw HSV color wheel canvas at current brightness (hsv.v)
  useEffect(() => {
    if (!open) return;
    const canvas = wheelCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const r = WHEEL_SIZE / 2;
    const img = ctx.createImageData(WHEEL_SIZE, WHEEL_SIZE);
    const data = img.data;

    for (let y = 0; y < WHEEL_SIZE; y++) {
      for (let x = 0; x < WHEEL_SIZE; x++) {
        const dx = x - r + 0.5;
        const dy = y - r + 0.5;
        const dist = Math.hypot(dx, dy);
        const idx = (y * WHEEL_SIZE + x) * 4;
        if (dist <= r - 1) {
          let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
          if (deg < 0) deg += 360;
          const sat = clamp(dist / (r - 1), 0, 1);
          const { r: cr, g: cg, b: cb } = hsvToRgb({ h: deg, s: sat, v: hsv.v });
          data[idx] = cr;
          data[idx + 1] = cg;
          data[idx + 2] = cb;
          data[idx + 3] = 255;
        } else {
          data[idx + 3] = 0;
        }
      }
    }
    ctx.putImageData(img, 0, 0);

    // Draw reticle at current (h, s)
    const rad = (hsv.h * Math.PI) / 180;
    const rx = r + Math.cos(rad) * hsv.s * (r - 2);
    const ry = r + Math.sin(rad) * hsv.s * (r - 2);
    ctx.beginPath();
    ctx.arc(rx, ry, 5.5, 0, Math.PI * 2);
    ctx.strokeStyle = hsv.v > 0.55 ? '#0f172a' : '#f8fafc';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(rx, ry, 4, 0, Math.PI * 2);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.25;
    ctx.stroke();
  }, [open, hsv]);

  const commitHsv = (next: HSV) => {
    setHsv(next);
    const hex = rgbToHex(hsvToRgb(next));
    setHexDraft(hex);
    onChange(hex);
  };

  const pickWheelPoint = (clientX: number, clientY: number) => {
    const canvas = wheelCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const r = rect.width / 2;
    const dx = clientX - (rect.left + r);
    const dy = clientY - (rect.top + r);
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (deg < 0) deg += 360;
    const sat = clamp(Math.hypot(dx, dy) / (r - 1), 0, 1);
    commitHsv({ ...hsv, h: deg, s: sat });
  };

  const currentRgb = hsvToRgb(hsv);
  const fullBrightnessHex = rgbToHex(hsvToRgb({ h: hsv.h, s: hsv.s, v: 1 }));
  const currentHex = rgbToHex(currentRgb);

  const handleRgbChannel = (channel: keyof RGB, rawVal: string) => {
    const num = clamp(Number(rawVal) || 0, 0, 255);
    const nextRgb = { ...currentRgb, [channel]: num };
    const nextHsv = rgbToHsv(nextRgb);
    setHsv(nextHsv);
    const hex = rgbToHex(nextRgb);
    setHexDraft(hex);
    onChange(hex);
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        title={label ? `${label} — RGB Color Wheel` : 'Custom RGB Color Wheel'}
        aria-label={label ? `${label} RGB Color Wheel` : 'Custom RGB Color Wheel'}
        className={`${SIZE_CLASSES[size]} rounded-full p-[2px] cursor-pointer transition shrink-0 flex items-center justify-center ${
          open || isCustomActive
            ? 'ring-2 ring-white scale-110'
            : 'hover:scale-110 opacity-90 hover:opacity-100'
        }`}
        style={{
          background:
            'conic-gradient(#ef4444, #eab308, #22c55e, #06b6d4, #3b82f6, #d946ef, #ef4444)',
        }}
      >
        <span
          className="w-full h-full rounded-full border border-slate-950/70"
          style={{ backgroundColor: currentHex }}
        />
      </button>

      {open &&
        createPortal(
          <div
            ref={popoverRef}
            style={{ top: coords.top, left: coords.left, width: POPOVER_W }}
            className="fixed z-[80] bg-[#141a27] border-2 border-slate-600 rounded-lg shadow-2xl p-3 space-y-2.5 text-xs text-slate-200 select-none"
          >
            <div className="flex items-center justify-between">
              <span className="font-pixel text-[10px] text-amber-300 truncate">
                {label ? `${label.toUpperCase()} RGB` : 'RGB COLOR WHEEL'}
              </span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-[10px] font-pixel text-slate-400 hover:text-white cursor-pointer"
              >
                DONE
              </button>
            </div>

            {/* Interactive HSV Wheel */}
            <div className="flex justify-center">
              <canvas
                ref={wheelCanvasRef}
                width={WHEEL_SIZE}
                height={WHEEL_SIZE}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  pickWheelPoint(e.clientX, e.clientY);
                }}
                onPointerMove={(e) => {
                  if (e.buttons !== 1) return;
                  pickWheelPoint(e.clientX, e.clientY);
                }}
                className="rounded-full cursor-crosshair touch-none"
              />
            </div>

            {/* Brightness Slider */}
            <div className="space-y-1">
              <div className="flex justify-between text-[10px] font-pixel text-slate-400">
                <span>BRIGHTNESS</span>
                <span>{Math.round(hsv.v * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(hsv.v * 100)}
                onChange={(e) =>
                  commitHsv({ ...hsv, v: clamp(Number(e.target.value) / 100, 0, 1) })
                }
                style={{
                  background: `linear-gradient(to right, #000000, ${fullBrightnessHex})`,
                }}
                className="w-full h-2.5 rounded-full appearance-none cursor-pointer border border-slate-700"
              />
            </div>

            {/* Hex & Swatch Row */}
            <div className="flex items-center gap-1.5">
              <span
                className="w-6 h-6 rounded border border-slate-600 shrink-0"
                style={{ backgroundColor: currentHex }}
              />
              <input
                type="text"
                maxLength={7}
                value={hexDraft}
                onChange={(e) => {
                  const val = e.target.value;
                  setHexDraft(val);
                  const norm = normalizeHex(val);
                  if (norm) {
                    setHsv(rgbToHsv(hexToRgb(norm)));
                    onChange(norm);
                  }
                }}
                onBlur={() => setHexDraft(currentHex)}
                className="flex-1 min-w-0 bg-[#0d121d] border border-slate-700 rounded px-2 py-1 font-mono text-[11px] text-white focus:outline-none focus:border-amber-400"
              />
            </div>

            {/* RGB Numeric Inputs */}
            <div className="grid grid-cols-3 gap-1.5">
              {(['r', 'g', 'b'] as const).map((ch) => (
                <label key={ch} className="block">
                  <span className="block text-[9px] font-pixel text-slate-400 uppercase mb-0.5">
                    {ch}
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={255}
                    value={currentRgb[ch]}
                    onChange={(e) => handleRgbChannel(ch, e.target.value)}
                    className="w-full bg-[#0d121d] border border-slate-700 rounded px-1.5 py-1 font-mono text-[11px] text-white focus:outline-none focus:border-sky-400"
                  />
                </label>
              ))}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
