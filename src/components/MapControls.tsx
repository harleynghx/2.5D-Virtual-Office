import React from 'react';
import { ZOOM_STEPS, type ViewMode } from '../engine/camera';
import { useHudStore } from '../store/hudStore';
import type { FloorLevel } from '../types/office';
import {
  IconCube,
  IconMinus,
  IconPlus,
  IconTarget,
  IconTurnLeft,
  IconTurnRight,
} from './PixelIcons';

interface MapControlsProps {
  zoomIndex: number;
  viewMode: ViewMode;
  adminEditMode: boolean;
  hasLowerFloor?: boolean;
  localFloor?: FloorLevel;
  floorCounts?: { f1: number; f2: number };
  onGoToFloor?: (floor: FloorLevel) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitOffice: () => void;
  onRecenter: () => void;
  onRotateLeft: () => void;
  onRotateRight: () => void;
  onToggleViewMode: () => void;
}

export const MapControls: React.FC<MapControlsProps> = ({
  zoomIndex,
  viewMode,
  adminEditMode,
  hasLowerFloor = false,
  localFloor = 1,
  floorCounts,
  onGoToFloor,
  onZoomIn,
  onZoomOut,
  onFitOffice,
  onRecenter,
  onRotateLeft,
  onRotateRight,
  onToggleViewMode,
}) => {
  const zenMode = useHudStore((s) => s.zenMode);
  const is25D = viewMode === '2.5d' && !adminEditMode;

  if (zenMode && !adminEditMode) return null;

  return (
    <div
      className="absolute bottom-4 right-4 z-30 hud-glass rounded-xl p-2 flex flex-col gap-1.5"
      role="toolbar"
      aria-label="Map and floor controls"
    >
      {/* Floor Switcher Row (Walk up/down the open atrium stairs!) */}
      {hasLowerFloor && !adminEditMode && onGoToFloor && (
        <div className="flex items-center gap-1 pb-1.5 border-b border-white/10">
          <button
            type="button"
            onClick={() => onGoToFloor(1)}
            aria-pressed={localFloor === 1}
            title="Walk up to 2nd Floor (Main HQ)"
            className={`hud-focus-ring flex-1 h-8 px-2.5 rounded-xl font-pixel text-[10px] flex items-center justify-center gap-1.5 cursor-pointer transition ${
              localFloor === 1
                ? 'bg-[var(--hud-accent)] text-[var(--hud-accent-ink)] font-bold'
                : 'bg-white/[0.06] hover:bg-white/[0.14] text-slate-100'
            }`}
          >
            <span>2F</span>
            {floorCounts && floorCounts.f2 > 0 && (
              <span className={localFloor === 1 ? 'opacity-75' : 'text-slate-300'}>
                ({floorCounts.f2})
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => onGoToFloor(0)}
            aria-pressed={localFloor === 0}
            title="Walk down the atrium stairs to 1st Floor"
            className={`hud-focus-ring flex-1 h-8 px-2.5 rounded-xl font-pixel text-[10px] flex items-center justify-center gap-1.5 cursor-pointer transition ${
              localFloor === 0
                ? 'bg-[var(--hud-accent)] text-[var(--hud-accent-ink)] font-bold'
                : 'bg-white/[0.06] hover:bg-white/[0.14] text-slate-100'
            }`}
          >
            <span>1F</span>
            {floorCounts && floorCounts.f1 > 0 && (
              <span className={localFloor === 0 ? 'opacity-75' : 'text-slate-300'}>
                ({floorCounts.f1})
              </span>
            )}
          </button>
        </div>
      )}

      {/* Row 1: Zoom controls + Recenter */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onZoomOut}
          disabled={zoomIndex <= 0}
          aria-label="Zoom out"
          title="Zoom out (-)"
          className="hud-focus-ring w-9 h-9 rounded-xl hover:bg-white/[0.11] disabled:opacity-35 text-slate-100 flex items-center justify-center cursor-pointer transition"
        >
          <IconMinus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onFitOffice}
          aria-label="Fit whole office"
          title="Reset office framing (0)"
          className="hud-focus-ring min-w-[46px] h-9 px-2 rounded-xl hover:bg-white/[0.11] font-pixel text-[10px] text-[var(--hud-accent)] flex items-center justify-center cursor-pointer transition select-none"
        >
          {zoomIndex === 0 ? 'FIT' : `${ZOOM_STEPS[zoomIndex].toFixed(1)}x`}
        </button>
        <button
          type="button"
          onClick={onZoomIn}
          disabled={zoomIndex >= ZOOM_STEPS.length - 1}
          aria-label="Zoom in"
          title="Zoom in (+)"
          className="hud-focus-ring w-9 h-9 rounded-xl hover:bg-white/[0.11] disabled:opacity-35 text-slate-100 flex items-center justify-center cursor-pointer transition"
        >
          <IconPlus className="w-4 h-4" />
        </button>

        <span className="w-px h-5 bg-white/12 mx-0.5" aria-hidden="true" />

        <button
          type="button"
          onClick={onRecenter}
          aria-label="Center on my avatar"
          title="Center on my avatar"
          className="hud-focus-ring w-9 h-9 rounded-xl hover:bg-white/[0.11] text-sky-300 flex items-center justify-center cursor-pointer transition"
        >
          <IconTarget className="w-4 h-4" />
        </button>
      </div>

      {/* Row 2: Rotation + 2D/2.5D toggle */}
      <div className="flex items-center gap-1 pt-1.5 border-t border-white/10">
        <button
          type="button"
          onClick={onRotateLeft}
          disabled={adminEditMode}
          aria-label="Rotate office left"
          title={adminEditMode ? 'Exit Edit Mode to rotate view' : 'Rotate office left (Q)'}
          className="relative hud-focus-ring w-9 h-9 rounded-xl hover:bg-white/[0.11] disabled:opacity-35 text-slate-100 flex items-center justify-center cursor-pointer transition"
        >
          <IconTurnLeft className="w-4 h-4" />
          {!adminEditMode && (
            <span
              className="pointer-events-none absolute bottom-0.5 right-0.5 px-1 rounded bg-[#090d16]/90 border border-white/15 font-mono text-[8px] leading-tight text-slate-300"
              aria-hidden="true"
            >
              Q
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={onRotateRight}
          disabled={adminEditMode}
          aria-label="Rotate office right"
          title={adminEditMode ? 'Exit Edit Mode to rotate view' : 'Rotate office right (R)'}
          className="relative hud-focus-ring w-9 h-9 rounded-xl hover:bg-white/[0.11] disabled:opacity-35 text-slate-100 flex items-center justify-center cursor-pointer transition"
        >
          <IconTurnRight className="w-4 h-4" />
          {!adminEditMode && (
            <span
              className="pointer-events-none absolute bottom-0.5 right-0.5 px-1 rounded bg-[#090d16]/90 border border-white/15 font-mono text-[8px] leading-tight text-slate-300"
              aria-hidden="true"
            >
              R
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={onToggleViewMode}
          disabled={adminEditMode}
          aria-pressed={is25D}
          aria-label={is25D ? 'Switch to 2D view' : 'Switch to 2.5D view'}
          title={
            adminEditMode
              ? 'Map Editor uses flat 2D view'
              : is25D
              ? 'Switch to Classic 2D view (V)'
              : 'Switch to Turnable 2.5D view (V)'
          }
          className={`hud-focus-ring flex-1 h-9 px-2.5 rounded-xl flex items-center justify-center gap-1.5 font-pixel text-[10px] cursor-pointer transition disabled:opacity-35 ${
            is25D
              ? 'bg-[var(--hud-accent)] text-[var(--hud-accent-ink)] font-bold'
              : 'bg-white/[0.07] hover:bg-white/[0.14] text-slate-100'
          }`}
        >
          <IconCube className="w-3.5 h-3.5" />
          <span>{is25D ? '2.5D' : '2D'}</span>
          {!adminEditMode && (
            <span
              className={`font-mono text-[8px] leading-none px-1 py-0.5 rounded border opacity-75 ${
                is25D
                  ? 'bg-black/15 border-black/25 text-[var(--hud-accent-ink)]'
                  : 'bg-white/[0.08] border-white/15 text-slate-300'
              }`}
              aria-hidden="true"
            >
              V
            </span>
          )}
        </button>
      </div>
    </div>
  );
};
