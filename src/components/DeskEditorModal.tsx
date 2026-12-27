import React, { useEffect, useRef, useState } from 'react';
import {
  DEFAULT_CHAIR_COLOR,
  DEFAULT_DESK_CUSTOMIZATION,
  type DeskAssignment,
  type DeskCustomization,
  type DeskPlantStyle,
  type LampStyle,
  type MonitorStyle,
  type MugStyle,
  type PlushieStyle,
} from '../types/office';
import { getChairSpritePair, getOfficeSpriteAtlas } from '../engine/officeSprites';
import { RgbColorWheel } from './RgbColorWheel';

interface DeskEditorModalProps {
  deskId: string;
  deskLabel: string;
  userId: string;
  userName: string;
  assignment: DeskAssignment | undefined;
  initialCustomization: DeskCustomization | undefined;
  onClaim: (deskId: string) => Promise<void>;
  onUnclaim: (deskId: string) => Promise<void>;
  onSaveCustomization: (cfg: DeskCustomization) => Promise<void>;
  onClose: () => void;
}

const CHAIR_COLORS = [DEFAULT_CHAIR_COLOR, '#3b82f6', '#475569', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6'];
const RUG_COLORS = [
  { id: 'none', label: 'None' },
  { id: '#1d4ed8', label: 'Blue' },
  { id: '#b45309', label: 'Amber' },
  { id: '#047857', label: 'Sage' },
  { id: '#7e22ce', label: 'Plum' },
];

const PREVIEW_W = 112;
const PREVIEW_H = 76;
const PREVIEW_DESK_BASE_X = 24;
const PREVIEW_DESK_BASE_Y = 18;
const PREVIEW_DESK_ORIGIN_X = PREVIEW_DESK_BASE_X;
const PREVIEW_DESK_ORIGIN_Y = PREVIEW_DESK_BASE_Y - 4;
const PREVIEW_CHAIR_X = PREVIEW_DESK_BASE_X + 32 - 16;
const PREVIEW_CHAIR_Y = 40;

function drawPreviewGlow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  color: string
) {
  const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
  grad.addColorStop(0, color);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
}

function renderDeskPreview(canvas: HTMLCanvasElement, cfg: DeskCustomization) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const atlas = getOfficeSpriteAtlas();
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, PREVIEW_W, PREVIEW_H);

  // Tiled office floor using the real atlas carpet tile
  const floorTile = atlas.tiles.floor_carpet_blue;
  if (floorTile) {
    for (let y = 0; y < PREVIEW_H; y += 32) {
      for (let x = 0; x < PREVIEW_W; x += 32) {
        ctx.drawImage(floorTile as CanvasImageSource, x, y);
      }
    }
  } else {
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, 0, PREVIEW_W, PREVIEW_H);
  }
  // Subtle dark tint so the preview integrates with the dark-glass modal tray
  ctx.fillStyle = 'rgba(7, 11, 19, 0.22)';
  ctx.fillRect(0, 0, PREVIEW_W, PREVIEW_H);

  // Desk rug (matches renderer.ts getDeskRugRect for a down-facing 2x1 desk)
  if (cfg.rugColor && cfg.rugColor !== 'none') {
    ctx.save();
    ctx.fillStyle = cfg.rugColor;
    ctx.globalAlpha = 0.48;
    ctx.fillRect(PREVIEW_DESK_BASE_X - 4, PREVIEW_DESK_BASE_Y - 4, 72, 58);
    ctx.restore();
  }

  // Base desk furniture sprite
  const deskSprite = atlas.furniture.desk_slot;
  if (deskSprite) {
    ctx.drawImage(
      deskSprite as CanvasImageSource,
      PREVIEW_DESK_ORIGIN_X,
      PREVIEW_DESK_ORIGIN_Y
    );
  }

  // Desk props (exact sprite keys & offsets from renderer.ts)
  if (cfg.monitorStyle && cfg.monitorStyle !== 'none') {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(PREVIEW_DESK_ORIGIN_X + 18, PREVIEW_DESK_ORIGIN_Y + 13, 24, 6);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(PREVIEW_DESK_ORIGIN_X + 21, PREVIEW_DESK_ORIGIN_Y + 14, 14, 3);
    ctx.fillStyle = '#cbd5e1';
    ctx.fillRect(PREVIEW_DESK_ORIGIN_X + 37, PREVIEW_DESK_ORIGIN_Y + 14, 3, 3);

    const monSpr = atlas.monitors[`${cfg.monitorStyle}_on`];
    if (monSpr) {
      ctx.drawImage(
        monSpr as CanvasImageSource,
        PREVIEW_DESK_ORIGIN_X + 8,
        PREVIEW_DESK_ORIGIN_Y - 12
      );
    }
  }

  if (cfg.lampStyle !== 'none') {
    const lampSpr = atlas.lamps[cfg.lampStyle];
    if (lampSpr) {
      ctx.drawImage(
        lampSpr as CanvasImageSource,
        PREVIEW_DESK_ORIGIN_X + 4,
        PREVIEW_DESK_ORIGIN_Y + 2
      );
    }
  }

  if (cfg.plantStyle !== 'none') {
    const plantSpr = atlas.deskPlants[cfg.plantStyle];
    if (plantSpr) {
      ctx.drawImage(
        plantSpr as CanvasImageSource,
        PREVIEW_DESK_ORIGIN_X + 51,
        PREVIEW_DESK_ORIGIN_Y + 3
      );
    }
  }

  if (cfg.mugStyle !== 'none') {
    const mugSpr = atlas.mugs[cfg.mugStyle];
    if (mugSpr) {
      ctx.drawImage(
        mugSpr as CanvasImageSource,
        PREVIEW_DESK_ORIGIN_X + 44,
        PREVIEW_DESK_ORIGIN_Y + 11
      );
    }
  }

  if (cfg.plushieStyle !== 'none') {
    const plushSpr = atlas.plushies[cfg.plushieStyle];
    if (plushSpr) {
      ctx.drawImage(
        plushSpr as CanvasImageSource,
        PREVIEW_DESK_ORIGIN_X + 5,
        PREVIEW_DESK_ORIGIN_Y + 12
      );
    }
  }

  if (cfg.stickyText) {
    ctx.fillStyle = cfg.stickyColor || '#fef08a';
    ctx.fillRect(PREVIEW_DESK_ORIGIN_X + 50, PREVIEW_DESK_ORIGIN_Y + 14, 7, 6);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
    ctx.fillRect(PREVIEW_DESK_ORIGIN_X + 51, PREVIEW_DESK_ORIGIN_Y + 16, 4, 1);
    ctx.fillRect(PREVIEW_DESK_ORIGIN_X + 51, PREVIEW_DESK_ORIGIN_Y + 18, 3, 1);
  }

  // Paired chair facing up into the desk
  const chairColor = cfg.chairColor || DEFAULT_CHAIR_COLOR;
  const { seat, back } = getChairSpritePair(atlas, chairColor, 'up');
  ctx.drawImage(seat as CanvasImageSource, PREVIEW_CHAIR_X, PREVIEW_CHAIR_Y);
  ctx.drawImage(back as CanvasImageSource, PREVIEW_CHAIR_X, PREVIEW_CHAIR_Y);

  // Subtle ambient glow from lit monitor & desk lamp
  if (cfg.monitorStyle && cfg.monitorStyle !== 'none') {
    const isBattlestation =
      cfg.monitorStyle === 'triple' ||
      cfg.monitorStyle === 'quad' ||
      cfg.monitorStyle === 'quad_wing' ||
      cfg.monitorStyle === 'hexa';
    drawPreviewGlow(
      ctx,
      PREVIEW_DESK_BASE_X + 32,
      PREVIEW_DESK_BASE_Y + 12,
      isBattlestation ? 42 : 30,
      isBattlestation ? 'rgba(56, 189, 248, 0.22)' : 'rgba(56, 189, 248, 0.14)'
    );
  }

  if (cfg.lampStyle && cfg.lampStyle !== 'none') {
    const lampGlow =
      cfg.lampStyle === 'green'
        ? 'rgba(74, 222, 128, 0.22)'
        : cfg.lampStyle === 'neon'
        ? 'rgba(244, 114, 182, 0.22)'
        : 'rgba(251, 191, 36, 0.24)';
    drawPreviewGlow(ctx, PREVIEW_DESK_BASE_X + 8, PREVIEW_DESK_BASE_Y + 4, 28, lampGlow);
  }
}

export const DeskEditorModal: React.FC<DeskEditorModalProps> = ({
  deskId,
  deskLabel,
  userId,
  assignment,
  initialCustomization,
  onClaim,
  onUnclaim,
  onSaveCustomization,
  onClose,
}) => {
  const isOwner = assignment?.userId === userId;
  const isClaimedByOther = Boolean(assignment && assignment.userId !== userId);

  const [cfg, setCfg] = useState<DeskCustomization>(
    () => initialCustomization ?? DEFAULT_DESK_CUSTOMIZATION(deskId, userId)
  );
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const backdropPointerDownRef = useRef(false);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const initialCustomizationRef = useRef(initialCustomization);
  initialCustomizationRef.current = initialCustomization;
  const lastResetKeyRef = useRef(`${deskId}:${userId}`);

  useEffect(() => {
    const nextKey = `${deskId}:${userId}`;
    if (lastResetKeyRef.current === nextKey) return;
    lastResetKeyRef.current = nextKey;
    setCfg(initialCustomizationRef.current ?? DEFAULT_DESK_CUSTOMIZATION(deskId, userId));
    setErr(null);
  }, [deskId, userId]);

  useEffect(() => {
    if (!isOwner) return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    renderDeskPreview(canvas, cfg);
  }, [isOwner, cfg]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleClaim = async () => {
    setBusy(true);
    setErr(null);
    try {
      await onClaim(deskId);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to claim desk');
    } finally {
      setBusy(false);
    }
  };

  const handleUnclaim = async () => {
    setBusy(true);
    setErr(null);
    try {
      await onUnclaim(deskId);
      onClose();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Failed to release desk');
    } finally {
      setBusy(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await onSaveCustomization({ ...cfg, deskId, ownerId: userId });
      onClose();
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Failed to save desk zone');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="desk-editor-title"
      onPointerDown={(e) => {
        backdropPointerDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (backdropPointerDownRef.current && e.target === e.currentTarget) {
          onClose();
        }
        backdropPointerDownRef.current = false;
      }}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div className="w-full max-w-lg bg-[#0b1220]/95 backdrop-blur-md border border-white/15 rounded-xl shadow-2xl overflow-hidden max-h-[calc(100vh-2rem)] flex flex-col">
        <div className="shrink-0 px-5 py-3 bg-white/[0.04] border-b border-white/10 flex items-center justify-between gap-3">
          <div>
            <h2 id="desk-editor-title" className="font-pixel text-sm font-bold text-amber-300">
              PERSONAL DESK ZONE — {deskLabel}
            </h2>
            <p className="text-[11px] text-slate-400">
              {isOwner
                ? 'Claimed by you • Customize your setup'
                : assignment
                ? `Claimed by ${assignment.ownerName}`
                : 'Open desk • Claim to make it yours'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Desk Editor"
            className="text-xs font-pixel text-slate-400 hover:text-white cursor-pointer rounded px-1.5 py-0.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 shrink-0"
          >
            [ESC] CLOSE
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
          {err && (
            <div
              role="alert"
              className="bg-red-500/15 border border-red-500/40 text-red-200 text-xs px-3 py-2 rounded-lg"
            >
              {err}
            </div>
          )}

          {!isOwner ? (
            <div className="bg-[#070b13]/60 border border-white/10 rounded-lg p-4 text-center space-y-3">
              {isClaimedByOther ? (
                <p className="text-xs text-slate-300">
                  This desk belongs to <strong className="text-amber-300">{assignment?.ownerName}</strong>.
                  Pick any open desk to claim and decorate it!
                </p>
              ) : (
                <>
                  <p className="text-xs text-slate-300">
                    Claiming this desk sets your nameplate and lets you add monitors, lamp, plant,
                    mug, plushie, rug, and sticky note from this menu.
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleClaim}
                    className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-pixel font-bold text-xs cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b1220]"
                  >
                    {busy ? 'CLAIMING...' : 'CLAIM THIS DESK'}
                  </button>
                </>
              )}
            </div>
          ) : (
            <>
              <div className="bg-[#070b13]/80 border border-white/10 rounded-lg p-2 flex flex-col items-center gap-1">
                <canvas
                  ref={previewCanvasRef}
                  width={PREVIEW_W}
                  height={PREVIEW_H}
                  role="img"
                  aria-label={`Live preview of ${deskLabel} setup`}
                  className="w-[224px] h-[152px] rounded border border-white/10"
                  style={{ imageRendering: 'pixelated' }}
                />
                <span className="text-[10px] font-pixel text-slate-400">
                  LIVE DESK PREVIEW
                </span>
              </div>

              <form onSubmit={handleSave} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="desk-monitor-style"
                    className="block text-[10px] font-pixel text-slate-400 mb-1"
                  >
                    MONITOR SETUP
                  </label>
                  <select
                    id="desk-monitor-style"
                    value={cfg.monitorStyle}
                    onChange={(e) =>
                      setCfg({ ...cfg, monitorStyle: e.target.value as MonitorStyle })
                    }
                    className="w-full bg-[#070b13]/80 border border-white/10 rounded-md px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-sky-400/60 focus-visible:ring-2 focus-visible:ring-sky-400/40"
                  >
                    <option value="none">None (Clean Table)</option>
                    <option value="single">Single Display</option>
                    <option value="dual">Dual Monitors</option>
                    <option value="ultrawide">Ultrawide Curved</option>
                    <option value="triple">Triple Surround (3×)</option>
                    <option value="quad">Quad Wall (2×2)</option>
                    <option value="quad_wing">Quad Dev Rig (Vertical Wings)</option>
                    <option value="hexa">6-Screen Command Center (3×2)</option>
                    <option value="retro">Retro CRT Terminal</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="desk-lamp-style"
                    className="block text-[10px] font-pixel text-slate-400 mb-1"
                  >
                    DESK LAMP
                  </label>
                  <select
                    id="desk-lamp-style"
                    value={cfg.lampStyle}
                    onChange={(e) => setCfg({ ...cfg, lampStyle: e.target.value as LampStyle })}
                    className="w-full bg-[#070b13]/80 border border-white/10 rounded-md px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-sky-400/60 focus-visible:ring-2 focus-visible:ring-sky-400/40"
                  >
                    <option value="none">None</option>
                    <option value="warm">Warm Studio Lamp</option>
                    <option value="green">Banker Green Lamp</option>
                    <option value="neon">Neon Pink Lamp</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="desk-plant-style"
                    className="block text-[10px] font-pixel text-slate-400 mb-1"
                  >
                    DESK PLANT
                  </label>
                  <select
                    id="desk-plant-style"
                    value={cfg.plantStyle}
                    onChange={(e) =>
                      setCfg({ ...cfg, plantStyle: e.target.value as DeskPlantStyle })
                    }
                    className="w-full bg-[#070b13]/80 border border-white/10 rounded-md px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-sky-400/60 focus-visible:ring-2 focus-visible:ring-sky-400/40"
                  >
                    <option value="none">None</option>
                    <option value="succulent">Succulent</option>
                    <option value="bonsai">Mini Bonsai</option>
                    <option value="cactus">Cactus</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="desk-mug-style"
                    className="block text-[10px] font-pixel text-slate-400 mb-1"
                  >
                    MUG
                  </label>
                  <select
                    id="desk-mug-style"
                    value={cfg.mugStyle}
                    onChange={(e) => setCfg({ ...cfg, mugStyle: e.target.value as MugStyle })}
                    className="w-full bg-[#070b13]/80 border border-white/10 rounded-md px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-sky-400/60 focus-visible:ring-2 focus-visible:ring-sky-400/40"
                  >
                    <option value="none">None</option>
                    <option value="coffee">Coffee Mug</option>
                    <option value="tea">Tea Cup</option>
                    <option value="matcha">Matcha Cup</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="desk-plushie-style"
                    className="block text-[10px] font-pixel text-slate-400 mb-1"
                  >
                    DESK PLUSHIE
                  </label>
                  <select
                    id="desk-plushie-style"
                    value={cfg.plushieStyle}
                    onChange={(e) =>
                      setCfg({ ...cfg, plushieStyle: e.target.value as PlushieStyle })
                    }
                    className="w-full bg-[#070b13]/80 border border-white/10 rounded-md px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-sky-400/60 focus-visible:ring-2 focus-visible:ring-sky-400/40"
                  >
                    <option value="none">None</option>
                    <option value="duck">Rubber Duck</option>
                    <option value="cat">Pixel Cat</option>
                    <option value="sprout">Sprout Buddy</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="desk-sticky-note"
                    className="block text-[10px] font-pixel text-slate-400 mb-1"
                  >
                    STICKY NOTE
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      id="desk-sticky-note"
                      type="text"
                      maxLength={28}
                      value={cfg.stickyText}
                      onChange={(e) => setCfg({ ...cfg, stickyText: e.target.value })}
                      placeholder="e.g. Ship v1!"
                      className="flex-1 min-w-0 bg-[#070b13]/80 border border-white/10 rounded-md px-2.5 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60 focus-visible:ring-2 focus-visible:ring-sky-400/40"
                    />
                    <RgbColorWheel
                      size="sm"
                      label="Sticky Note"
                      value={cfg.stickyColor}
                      onChange={(c) => setCfg({ ...cfg, stickyColor: c })}
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div>
                  <span className="block text-[10px] font-pixel text-slate-400 mb-1">
                    CHAIR COLOR
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {CHAIR_COLORS.map((c) => {
                      const active = cfg.chairColor === c;
                      return (
                        <button
                          key={c}
                          type="button"
                          aria-label={`Chair color ${c}`}
                          aria-pressed={active}
                          title={c}
                          onClick={() => setCfg({ ...cfg, chairColor: c })}
                          className={`w-6 h-6 rounded border-2 cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 focus-visible:ring-offset-1 focus-visible:ring-offset-[#0b1220] ${
                            active ? 'border-white scale-110' : 'border-white/20 hover:border-white/50'
                          }`}
                          style={{ backgroundColor: c }}
                        />
                      );
                    })}
                    <RgbColorWheel
                      size="md"
                      label="Chair Color"
                      value={cfg.chairColor}
                      isCustomActive={!CHAIR_COLORS.includes(cfg.chairColor)}
                      onChange={(c) => setCfg({ ...cfg, chairColor: c })}
                    />
                  </div>
                </div>

                <div>
                  <span className="block text-[10px] font-pixel text-slate-400 mb-1">
                    DESK RUG
                  </span>
                  <div className="flex flex-wrap items-center gap-1">
                    {RUG_COLORS.map((r) => {
                      const active = cfg.rugColor === r.id;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          aria-label={`Desk rug ${r.label}`}
                          aria-pressed={active}
                          onClick={() => setCfg({ ...cfg, rugColor: r.id })}
                          className={`px-2 py-1 rounded-md text-[10px] border cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 ${
                            active
                              ? 'border-sky-400 bg-sky-500/20 text-sky-100'
                              : 'border-white/10 bg-[#070b13]/80 text-slate-300 hover:border-white/30'
                          }`}
                        >
                          {r.label}
                        </button>
                      );
                    })}
                    <RgbColorWheel
                      size="sm"
                      label="Desk Rug"
                      value={cfg.rugColor === 'none' ? '#3b82f6' : cfg.rugColor}
                      isCustomActive={
                        cfg.rugColor !== 'none' &&
                        !RUG_COLORS.some((r) => r.id === cfg.rugColor)
                      }
                      onChange={(c) => setCfg({ ...cfg, rugColor: c })}
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-white/10">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleUnclaim}
                  className="px-3 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 disabled:opacity-50 border border-red-500/40 text-red-300 text-xs font-pixel cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400/70"
                >
                  RELEASE DESK
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-pixel text-slate-200 cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
                  >
                    CANCEL
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-xs font-pixel font-bold cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b1220]"
                  >
                    {busy ? 'SAVING...' : 'SAVE DESK'}
                  </button>
                </div>
              </div>
            </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
