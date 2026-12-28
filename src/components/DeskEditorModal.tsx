import React, { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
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
import { IconClose, IconDesk } from './PixelIcons';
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

const SELECT_CLS =
  'w-full bg-black/30 border border-white/15 rounded-xl px-3 py-2 text-[13px] text-white focus:outline-none focus:border-[var(--hud-accent)] cursor-pointer';
const OPT_CLS = 'bg-[#0d1422] text-slate-100';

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
    initialCustomization ?? DEFAULT_DESK_CUSTOMIZATION(deskId, userId)
  );
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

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
      await onSaveCustomization(cfg);
      onClose();
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Failed to save desk zone');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog.Root open onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[3px]" />
        <Dialog.Content
          data-hud-modal="true"
          className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-[min(36rem,calc(100vw-2rem))] max-h-[90vh] hud-glass-strong rounded-3xl overflow-hidden flex flex-col focus:outline-none text-slate-100"
        >
          {/* Header */}
          <div className="px-6 py-4 bg-white/[0.03] border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-2xl bg-[var(--hud-accent-soft)] border border-[var(--hud-border-strong)] flex items-center justify-center text-[var(--hud-accent)] shrink-0">
                <IconDesk className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <Dialog.Title className="font-pixel text-sm font-bold text-[var(--hud-accent)] truncate">
                  DESK ZONE — {deskLabel}
                </Dialog.Title>
                <Dialog.Description className="text-xs text-slate-400 mt-0.5 truncate">
                  {isOwner
                    ? 'Claimed by you • Customize your workstation'
                    : assignment
                    ? `Claimed by ${assignment.ownerName}`
                    : 'Open desk • Claim to make it yours'}
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close desk editor"
                className="hud-focus-ring w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer transition shrink-0"
              >
                <IconClose className="w-4 h-4" />
              </button>
            </Dialog.Close>
          </div>

          <div className="p-6 space-y-4 overflow-y-auto">
            {err && (
              <div className="bg-rose-500/15 border border-rose-400/40 text-rose-200 text-xs px-4 py-2.5 rounded-2xl">
                {err}
              </div>
            )}

            {!isOwner ? (
              <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-6 text-center space-y-4">
                {isClaimedByOther ? (
                  <p className="text-[13px] text-slate-300 leading-relaxed">
                    This desk belongs to{' '}
                    <strong className="text-[var(--hud-accent)]">{assignment?.ownerName}</strong>.
                    Pick any open desk to claim and decorate it!
                  </p>
                ) : (
                  <>
                    <p className="text-[13px] text-slate-300 leading-relaxed">
                      Claiming this desk sets your nameplate and lets you add monitors, lamp, plant,
                      mug, plushie, rug, and sticky note from this menu.
                    </p>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleClaim}
                      className="hud-focus-ring rounded-full px-5 py-2.5 font-pixel font-bold text-[11px] cursor-pointer disabled:opacity-50 transition"
                      style={{
                        backgroundColor: 'var(--hud-accent)',
                        color: 'var(--hud-accent-ink)',
                      }}
                    >
                      {busy ? 'CLAIMING...' : 'CLAIM THIS DESK'}
                    </button>
                  </>
                )}
              </div>
            ) : (
              <form onSubmit={handleSave} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-[10px] font-pixel text-slate-400 mb-1.5">
                      MONITOR SETUP
                    </label>
                    <select
                      value={cfg.monitorStyle}
                      onChange={(e) =>
                        setCfg({ ...cfg, monitorStyle: e.target.value as MonitorStyle })
                      }
                      className={SELECT_CLS}
                    >
                      <option value="none" className={OPT_CLS}>None (Clean Table)</option>
                      <option value="single" className={OPT_CLS}>Single Display</option>
                      <option value="dual" className={OPT_CLS}>Dual Monitors</option>
                      <option value="ultrawide" className={OPT_CLS}>Ultrawide Curved</option>
                      <option value="triple" className={OPT_CLS}>Triple Surround (3×)</option>
                      <option value="quad" className={OPT_CLS}>Quad Wall (2×2)</option>
                      <option value="quad_wing" className={OPT_CLS}>Quad Dev Rig (Vertical Wings)</option>
                      <option value="hexa" className={OPT_CLS}>6-Screen Command Center (3×2)</option>
                      <option value="retro" className={OPT_CLS}>Retro CRT Terminal</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-pixel text-slate-400 mb-1.5">
                      DESK LAMP
                    </label>
                    <select
                      value={cfg.lampStyle}
                      onChange={(e) => setCfg({ ...cfg, lampStyle: e.target.value as LampStyle })}
                      className={SELECT_CLS}
                    >
                      <option value="none" className={OPT_CLS}>None</option>
                      <option value="warm" className={OPT_CLS}>Warm Studio Lamp</option>
                      <option value="green" className={OPT_CLS}>Banker Green Lamp</option>
                      <option value="neon" className={OPT_CLS}>Neon Pink Lamp</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-pixel text-slate-400 mb-1.5">
                      DESK PLANT
                    </label>
                    <select
                      value={cfg.plantStyle}
                      onChange={(e) =>
                        setCfg({ ...cfg, plantStyle: e.target.value as DeskPlantStyle })
                      }
                      className={SELECT_CLS}
                    >
                      <option value="none" className={OPT_CLS}>None</option>
                      <option value="succulent" className={OPT_CLS}>Succulent</option>
                      <option value="bonsai" className={OPT_CLS}>Mini Bonsai</option>
                      <option value="cactus" className={OPT_CLS}>Cactus</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-pixel text-slate-400 mb-1.5">
                      MUG
                    </label>
                    <select
                      value={cfg.mugStyle}
                      onChange={(e) => setCfg({ ...cfg, mugStyle: e.target.value as MugStyle })}
                      className={SELECT_CLS}
                    >
                      <option value="none" className={OPT_CLS}>None</option>
                      <option value="coffee" className={OPT_CLS}>Coffee Mug</option>
                      <option value="tea" className={OPT_CLS}>Tea Cup</option>
                      <option value="matcha" className={OPT_CLS}>Matcha Cup</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-pixel text-slate-400 mb-1.5">
                      DESK PLUSHIE
                    </label>
                    <select
                      value={cfg.plushieStyle}
                      onChange={(e) =>
                        setCfg({ ...cfg, plushieStyle: e.target.value as PlushieStyle })
                      }
                      className={SELECT_CLS}
                    >
                      <option value="none" className={OPT_CLS}>None</option>
                      <option value="duck" className={OPT_CLS}>Rubber Duck</option>
                      <option value="cat" className={OPT_CLS}>Pixel Cat</option>
                      <option value="sprout" className={OPT_CLS}>Sprout Buddy</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-pixel text-slate-400 mb-1.5">
                      STICKY NOTE
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={28}
                        value={cfg.stickyText}
                        onChange={(e) => setCfg({ ...cfg, stickyText: e.target.value })}
                        placeholder="e.g. Ship v1!"
                        className="flex-1 bg-black/30 border border-white/15 rounded-xl px-3 py-2 text-[13px] text-white placeholder-slate-400 focus:outline-none focus:border-[var(--hud-accent)]"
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

                <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <span className="block text-[10px] font-pixel text-slate-400 mb-1.5">
                      CHAIR COLOR
                    </span>
                    <div className="flex items-center gap-2">
                      {CHAIR_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setCfg({ ...cfg, chairColor: c })}
                          className={`w-6 h-6 rounded-full border-2 cursor-pointer transition ${
                            cfg.chairColor === c
                              ? 'border-white scale-110 shadow'
                              : 'border-white/20 hover:scale-105'
                          }`}
                          style={{ backgroundColor: c }}
                          aria-label={`Chair color ${c}`}
                        />
                      ))}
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
                    <span className="block text-[10px] font-pixel text-slate-400 mb-1.5">
                      DESK RUG
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {RUG_COLORS.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setCfg({ ...cfg, rugColor: r.id })}
                          className={`px-3 py-1 rounded-full text-xs font-medium border cursor-pointer transition ${
                            cfg.rugColor === r.id
                              ? 'border-[var(--hud-accent)] bg-[var(--hud-accent-soft)] text-white'
                              : 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.09]'
                          }`}
                        >
                          {r.label}
                        </button>
                      ))}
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

                <div className="flex items-center justify-between pt-4 border-t border-white/10">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleUnclaim}
                    className="hud-focus-ring rounded-full px-4 py-2 bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-rose-200 text-[11px] font-pixel cursor-pointer disabled:opacity-50 transition"
                  >
                    RELEASE DESK
                  </button>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={onClose}
                      className="hud-focus-ring rounded-full px-4 py-2 bg-white/[0.06] hover:bg-white/[0.12] border border-white/12 text-[11px] font-pixel text-slate-200 cursor-pointer transition"
                    >
                      CANCEL
                    </button>
                    <button
                      type="submit"
                      disabled={busy}
                      className="hud-focus-ring rounded-full px-5 py-2.5 text-[11px] font-pixel font-bold cursor-pointer disabled:opacity-50 transition"
                      style={{
                        backgroundColor: 'var(--hud-accent)',
                        color: 'var(--hud-accent-ink)',
                      }}
                    >
                      {busy ? 'SAVING...' : 'SAVE DESK'}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
