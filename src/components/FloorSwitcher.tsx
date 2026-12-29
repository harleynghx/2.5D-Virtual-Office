import React, { useEffect, useRef, useState } from 'react';
import { useHudStore } from '../store/hudStore';
import type { FloorTheme, OfficeFloor, ZoneLabel } from '../types/office';

export interface FloorSwitcherProps {
  floors: OfficeFloor[];
  activeFloorId: string;
  floorCounts: Record<string, number>;
  myDeskFloorId: string | null;
  onSelectFloor: (floorId: string) => void;
  onCopyFloorLink?: (floorId: string) => void;
  minimapOpen?: boolean;
}

export interface ElevatorModalProps {
  floors: OfficeFloor[];
  activeFloorId: string;
  floorCounts: Record<string, number>;
  myDeskFloorId: string | null;
  onSelectFloor: (floorId: string) => void;
  onSelectZone?: (floorId: string, zone: ZoneLabel) => void;
  onClose: () => void;
}

const THEME_META: Record<FloorTheme, { label: string; className: string }> = {
  office: {
    label: 'OFFICE',
    className: 'bg-sky-500/15 text-sky-300 border-sky-400/40',
  },
  rooftop: {
    label: 'ROOFTOP',
    className: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40',
  },
  arcade: {
    label: 'ARCADE',
    className: 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-400/40',
  },
  custom: {
    label: 'CUSTOM',
    className: 'bg-amber-500/15 text-amber-300 border-amber-400/40',
  },
};

const PixelElevatorIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg
    viewBox="0 0 16 16"
    className={className}
    shapeRendering="crispEdges"
    aria-hidden="true"
  >
    <rect x="2" y="1" width="12" height="14" fill="#1e293b" />
    <rect x="3" y="2" width="10" height="12" fill="#334155" />
    <rect x="4" y="5" width="3" height="8" fill="#0f172a" />
    <rect x="9" y="5" width="3" height="8" fill="#0f172a" />
    <rect x="7" y="5" width="2" height="8" fill="#1e293b" />
    <rect x="5" y="6" width="1" height="6" fill="#38bdf8" opacity="0.35" />
    <rect x="10" y="6" width="1" height="6" fill="#38bdf8" opacity="0.35" />
    {/* Top indicator LEDs */}
    <rect x="5" y="3" width="2" height="1" fill="#f5c84c" />
    <rect x="9" y="3" width="2" height="1" fill="#34d399" />
  </svg>
);

export const FloorSwitcher: React.FC<FloorSwitcherProps> = ({
  floors,
  activeFloorId,
  floorCounts,
  myDeskFloorId,
  onSelectFloor,
  onCopyFloorLink,
  minimapOpen: _minimapOpen = false,
}) => {
  const zenMode = useHudStore((s) => s.zenMode);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    setCopied(false);
  }, [activeFloorId]);

  if (zenMode || floors.length <= 1) return null;

  const activeFloor = floors.find((f) => f.id === activeFloorId) ?? floors[0];
  const orderedFloors = [...floors].sort((a, b) => b.level - a.level);

  const handleCopyLink = () => {
    if (!onCopyFloorLink) return;
    onCopyFloorLink(activeFloor.id);
    setCopied(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      copyTimerRef.current = null;
      setCopied(false);
    }, 1500);
  };

  return (
    <div
      className="fixed left-4 top-1/2 -translate-y-1/2 z-20 flex flex-col items-stretch gap-1 hud-glass rounded-xl shadow-xl p-1.5"
      role="navigation"
      aria-label="Floor switcher"
    >
      <div className="font-pixel text-[8px] text-slate-400 text-center tracking-widest pb-1 border-b border-white/10">
        FLOOR
      </div>

      <div className="flex flex-col gap-1">
        {orderedFloors.map((floor) => {
          const active = floor.id === activeFloorId;
          const count = floorCounts[floor.id] ?? 0;
          const hasMyDesk = myDeskFloorId === floor.id;
          return (
            <button
              key={floor.id}
              type="button"
              onClick={() => {
                if (!active) onSelectFloor(floor.id);
              }}
              aria-pressed={active}
              title={`${floor.shortLabel} · ${floor.name} (${count} online)${
                hasMyDesk ? ' • Your desk' : ''
              }`}
              className={`relative w-full min-w-[46px] px-2 py-1.5 rounded-lg border font-pixel text-[11px] flex items-center justify-center gap-1 transition cursor-pointer whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#f5c84c] border-amber-200 text-[#1a1405] font-bold shadow-[0_0_12px_rgba(245,200,76,0.28)]'
                  : 'bg-white/[0.04] border-white/10 text-slate-200 hover:bg-white/[0.08] hover:border-white/20'
              }`}
            >
              <span>{floor.shortLabel}</span>
              {count > 0 && (
                <span
                  className={`px-1 py-0.2 rounded-full text-[9px] font-mono leading-tight ${
                    active
                      ? 'bg-[#1a1405]/20 text-[#1a1405] font-bold'
                      : 'bg-white/[0.06] text-slate-300 border border-white/10'
                  }`}
                >
                  {count}
                </span>
              )}
              {hasMyDesk && (
                <span
                  className={`absolute -top-1 -right-1 w-2 h-2 rounded-full border ${
                    active
                      ? 'bg-amber-100 border-[#1a1405]'
                      : 'bg-[#f5c84c] border-[#0b1220]'
                  }`}
                  title="Your desk is on this floor"
                />
              )}
            </button>
          );
        })}
      </div>

      <div className="pt-1 border-t border-white/10 flex flex-col items-center gap-1">
        <span
          className="text-[8px] font-mono text-slate-400 bg-white/[0.04] border border-white/10 rounded px-1 py-0.5 leading-none"
          title="Switch floors with [ and ]"
        >
          [ / ]
        </span>
        {onCopyFloorLink && (
          <button
            type="button"
            onClick={handleCopyLink}
            aria-label="Copy link to current floor"
            title={copied ? 'Link copied!' : `Copy link to ${activeFloor.shortLabel} · ${activeFloor.name}`}
            className={`inline-flex items-center justify-center w-full h-6 rounded-md border transition cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60 ${
              copied
                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.1] hover:border-white/25 hover:text-white'
            }`}
          >
            {copied ? (
              <svg
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="w-3.5 h-3.5"
                aria-hidden="true"
              >
                <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
              </svg>
            ) : (
              <svg
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="w-3.5 h-3.5"
                aria-hidden="true"
              >
                <path d="M6.75 9.25a2.5 2.5 0 0 0 3.54 0l2.12-2.12a2.5 2.5 0 0 0-3.54-3.54L7.75 4.71" />
                <path d="M9.25 6.75a2.5 2.5 0 0 0-3.54 0L3.59 8.87a2.5 2.5 0 0 0 3.54 3.54l1.12-1.12" />
              </svg>
            )}
          </button>
        )}
      </div>
    </div>
  );
};

export const ElevatorModal: React.FC<ElevatorModalProps> = ({
  floors,
  activeFloorId,
  floorCounts,
  myDeskFloorId,
  onSelectFloor,
  onSelectZone,
  onClose,
}) => {
  const backdropPointerDownRef = useRef(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const activeFloor = floors.find((f) => f.id === activeFloorId) ?? floors[0];
  const orderedFloors = [...floors].sort((a, b) => b.level - a.level);

  return (
    <div
      onPointerDown={(e) => {
        backdropPointerDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (backdropPointerDownRef.current && e.target === e.currentTarget) onClose();
        backdropPointerDownRef.current = false;
      }}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="elevator-modal-title"
        className="w-full max-w-md max-h-[calc(100vh-2rem)] flex flex-col bg-[#0b1220]/95 backdrop-blur-md border border-white/15 rounded-xl shadow-2xl overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 py-3.5 bg-white/[0.04] border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <PixelElevatorIcon className="w-6 h-6 shrink-0" />
            <div>
              <h2
                id="elevator-modal-title"
                className="font-pixel text-sm font-bold text-[#f5c84c] tracking-wider"
              >
                ELEVATOR
              </h2>
              <p className="text-[10px] font-mono text-slate-400">
                Select destination floor or jump to a zone
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[10px] font-pixel px-2 py-1 rounded bg-white/[0.04] hover:bg-white/[0.1] text-slate-300 hover:text-white border border-white/10 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
          >
            ESC
          </button>
        </div>

        {/* Dot-matrix LED Floor Indicator */}
        <div className="mx-4 mt-4 px-3.5 py-2.5 rounded-lg bg-[#05080f]/90 border border-white/10 flex items-center justify-between gap-2 shadow-inner shrink-0">
          <div className="flex items-center gap-2 shrink-0">
            <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]" />
            <span className="font-pixel text-[11px] text-amber-300 tracking-widest">
              {activeFloor.shortLabel}
            </span>
          </div>
          <span className="font-pixel text-[11px] text-emerald-300 uppercase truncate max-w-[200px]">
            {activeFloor.name}
          </span>
          <span className="font-mono text-[10px] text-slate-500 shrink-0">
            LVL {activeFloor.level}
          </span>
        </div>

        {/* Scrollable Floors + Zone Directory */}
        <div className="p-4 space-y-2.5 flex-1 min-h-0 overflow-y-auto">
          {orderedFloors.map((floor) => {
            const isHere = floor.id === activeFloorId;
            const hasMyDesk = floor.id === myDeskFloorId;
            const count = floorCounts[floor.id] ?? 0;
            const theme = THEME_META[floor.theme ?? 'custom'];

            return (
              <div
                key={floor.id}
                className={`rounded-lg border overflow-hidden transition ${
                  isHere
                    ? 'bg-amber-500/[0.07] border-amber-300/45 shadow-[0_0_16px_rgba(245,200,76,0.08)]'
                    : 'bg-white/[0.03] border-white/10'
                }`}
              >
                <button
                  type="button"
                  disabled={isHere}
                  onClick={() => {
                    if (!isHere) onSelectFloor(floor.id);
                  }}
                  className={`w-full text-left p-3 flex items-center justify-between gap-3 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-300/60 ${
                    isHere
                      ? 'cursor-default'
                      : 'hover:bg-white/[0.06] cursor-pointer group'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {/* Illuminated Floor Call Button */}
                    <div
                      className={`w-11 h-11 rounded-md border flex items-center justify-center font-pixel text-sm font-bold shrink-0 transition ${
                        isHere
                          ? 'bg-[#f5c84c] border-amber-200 text-[#1a1405] shadow-[0_0_14px_rgba(245,200,76,0.45)]'
                          : 'bg-[#070b13]/90 border-white/15 text-slate-200 group-hover:border-amber-300/70 group-hover:text-amber-200'
                      }`}
                    >
                      {floor.shortLabel}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-sm font-semibold text-white truncate">
                          {floor.name}
                        </span>
                        <span
                          className={`text-[9px] font-pixel px-1.5 py-0.5 rounded border ${theme.className}`}
                        >
                          {theme.label}
                        </span>
                      </div>

                      <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                        <span className="text-[10px] font-mono text-slate-400">
                          {count} {count === 1 ? 'person' : 'people'} here
                        </span>
                        {isHere && (
                          <span className="text-[9px] font-pixel px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
                            YOU ARE HERE
                          </span>
                        )}
                        {hasMyDesk && (
                          <span className="text-[9px] font-pixel px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/45">
                            YOUR DESK
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <span
                    className={`shrink-0 font-pixel text-[10px] px-2.5 py-1.5 rounded border transition ${
                      isHere
                        ? 'bg-white/[0.04] border-white/10 text-slate-400'
                        : 'bg-amber-400/15 border-amber-400/50 text-amber-200 group-hover:bg-[#f5c84c] group-hover:text-[#1a1405] group-hover:border-amber-200 font-bold'
                    }`}
                  >
                    {isHere ? 'OPEN' : 'GO →'}
                  </span>
                </button>

                {floor.zones.length > 0 && (
                  <div className="px-3 pb-2.5 pt-2 border-t border-white/[0.07] flex flex-wrap gap-1.5">
                    {floor.zones.map((zone) => (
                      <button
                        key={zone.id}
                        type="button"
                        onClick={() => {
                          if (onSelectZone) {
                            onSelectZone(floor.id, zone);
                          } else {
                            onSelectFloor(floor.id);
                          }
                        }}
                        title={
                          isHere
                            ? `Walk to ${zone.label}`
                            : `Go to ${floor.shortLabel} · ${zone.label}`
                        }
                        className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 hover:border-amber-300/45 text-slate-200 hover:text-white flex items-center gap-1.5 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: zone.color }}
                          aria-hidden="true"
                        />
                        <span className="truncate max-w-[160px]">{zone.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-white/[0.03] border-t border-white/10 flex items-center justify-between text-[10px] font-mono text-slate-400 shrink-0">
          <span>Tip: Press [ or ] anytime to change floors</span>
          <button
            type="button"
            onClick={onClose}
            className="font-pixel text-slate-300 hover:text-white cursor-pointer rounded px-1 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
          >
            CLOSE
          </button>
        </div>
      </div>
    </div>
  );
};
