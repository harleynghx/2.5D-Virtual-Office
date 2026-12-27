import React from 'react';
import { ZOOM_STEPS, type ViewMode } from '../engine/camera';
import {
  IconCube,
  IconFit,
  IconTarget,
  IconTurnLeft,
  IconTurnRight,
} from './PixelIcons';

interface MapControlsProps {
  zoomIndex: number;
  viewMode: ViewMode;
  adminEditMode: boolean;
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
  onZoomIn,
  onZoomOut,
  onFitOffice,
  onRecenter,
  onRotateLeft,
  onRotateRight,
  onToggleViewMode,
}) => {
  const is25D = viewMode === '2.5d' && !adminEditMode;

  return (
    <div
      className="absolute bottom-4 right-4 z-20 flex flex-col items-center bg-[#0b1220]/85 border border-white/10 rounded-lg shadow-xl p-1 gap-1 backdrop-blur-md"
      role="toolbar"
      aria-label="Map controls"
    >
      <button
        type="button"
        onClick={onZoomIn}
        disabled={zoomIndex >= ZOOM_STEPS.length - 1}
        aria-label="Zoom in"
        className="w-8 h-8 rounded hover:bg-white/[0.08] disabled:opacity-35 text-slate-200 font-pixel text-sm flex items-center justify-center cursor-pointer transition focus-visible:ring-2 focus-visible:ring-sky-400/60 focus-visible:outline-none"
        title="Zoom in (+)"
      >
        +
      </button>
      <span className="text-[10px] font-pixel text-[#f5c84c] select-none py-0.5">
        {zoomIndex === 0 ? 'FIT' : `${ZOOM_STEPS[zoomIndex]}x`}
      </span>
      <button
        type="button"
        onClick={onZoomOut}
        disabled={zoomIndex <= 0}
        aria-label="Zoom out"
        className="w-8 h-8 rounded hover:bg-white/[0.08] disabled:opacity-35 text-slate-200 font-pixel text-sm flex items-center justify-center cursor-pointer transition focus-visible:ring-2 focus-visible:ring-sky-400/60 focus-visible:outline-none"
        title="Zoom out (-)"
      >
        -
      </button>

      <div className="w-6 h-px bg-white/10 my-0.5" />

      <button
        type="button"
        onClick={onFitOffice}
        aria-label="Fit whole office"
        className="w-8 h-8 rounded hover:bg-white/[0.08] text-slate-200 flex items-center justify-center cursor-pointer transition focus-visible:ring-2 focus-visible:ring-sky-400/60 focus-visible:outline-none"
        title="Fit whole office (0)"
      >
        <IconFit className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={onRecenter}
        aria-label="Center on my avatar"
        className="w-8 h-8 rounded hover:bg-white/[0.08] text-slate-200 flex items-center justify-center cursor-pointer transition focus-visible:ring-2 focus-visible:ring-sky-400/60 focus-visible:outline-none"
        title="Center on my avatar"
      >
        <IconTarget className="w-4 h-4 text-sky-300" />
      </button>

      <div className="w-6 h-px bg-white/10 my-0.5" />

      <button
        type="button"
        onClick={onRotateLeft}
        disabled={adminEditMode}
        aria-label="Rotate office left"
        className="w-8 h-8 rounded hover:bg-white/[0.08] disabled:opacity-35 text-slate-200 flex items-center justify-center cursor-pointer transition focus-visible:ring-2 focus-visible:ring-sky-400/60 focus-visible:outline-none"
        title={adminEditMode ? 'Exit Edit Mode to rotate view' : 'Turn office left (Q)'}
      >
        <IconTurnLeft className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={onRotateRight}
        disabled={adminEditMode}
        aria-label="Rotate office right"
        className="w-8 h-8 rounded hover:bg-white/[0.08] disabled:opacity-35 text-slate-200 flex items-center justify-center cursor-pointer transition focus-visible:ring-2 focus-visible:ring-sky-400/60 focus-visible:outline-none"
        title={adminEditMode ? 'Exit Edit Mode to rotate view' : 'Turn office right (R)'}
      >
        <IconTurnRight className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={onToggleViewMode}
        disabled={adminEditMode}
        aria-label={is25D ? 'Switch to Classic 2D view' : 'Switch to Turnable 2.5D view'}
        aria-pressed={is25D}
        className={`w-8 h-8 rounded flex items-center justify-center cursor-pointer transition focus-visible:ring-2 focus-visible:ring-sky-400/60 focus-visible:outline-none ${
          is25D
            ? 'bg-[#f5c84c] text-[#1a1405] font-bold'
            : 'hover:bg-white/[0.08] text-slate-300'
        } disabled:opacity-35`}
        title={
          adminEditMode
            ? 'Admin Editor uses flat 2D view'
            : is25D
            ? 'Switch to Classic 2D view (V)'
            : 'Switch to Turnable 2.5D view (V)'
        }
      >
        <IconCube className="w-4 h-4" />
      </button>
    </div>
  );
};
