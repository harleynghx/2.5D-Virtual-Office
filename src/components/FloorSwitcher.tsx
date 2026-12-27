import React, { useEffect } from 'react';
import type { FloorTheme, OfficeFloor } from '../types/office';

export interface FloorSwitcherProps {
  floors: OfficeFloor[];
  activeFloorId: string;
  floorCounts: Record<string, number>;
  myDeskFloorId: string | null;
  onSelectFloor: (floorId: string) => void;
  minimapOpen?: boolean;
}

export interface ElevatorModalProps {
  floors: OfficeFloor[];
  activeFloorId: string;
  floorCounts: Record<string, number>;
  myDeskFloorId: string | null;
  onSelectFloor: (floorId: string) => void;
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
  minimapOpen = false,
}) => {
  if (floors.length <= 1) return null;

  const activeFloor = floors.find((f) => f.id === activeFloorId) ?? floors[0];

  return (
    <div
      className={`absolute bottom-4 left-4 z-20 flex items-center gap-1.5 bg-[#0b1220]/85 border border-white/10 rounded-lg shadow-xl px-1.5 py-1 backdrop-blur-md ${
        minimapOpen ? 'max-w-[calc(100%-17rem)]' : 'max-w-[calc(100%-5rem)]'
      }`}
      role="navigation"
      aria-label="Floor switcher"
    >
      <div className="flex items-center gap-1">
        {floors.map((floor) => {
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
              className={`relative px-2 py-1 rounded-md border font-pixel text-[11px] flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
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

      <div className="hidden xl:flex items-center gap-1.5 pl-1.5 ml-0.5 border-l border-white/10 min-w-0">
        <span className="font-pixel text-[10px] text-amber-200 whitespace-nowrap truncate max-w-[168px]">
          {activeFloor.name}
        </span>
        <span
          className="text-[9px] font-mono text-slate-400 bg-white/[0.04] border border-white/10 rounded px-1 py-0.5 shrink-0"
          title="Switch floors with [ and ]"
        >
          [ / ]
        </span>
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
  onClose,
}) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const activeFloor = floors.find((f) => f.id === activeFloorId) ?? floors[0];
  const orderedFloors = [...floors].sort((a, b) => b.level - a.level);

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/72 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Elevator floor selector"
    >
      <div className="w-full max-w-md bg-[#0d1422] border-2 border-[#475569] rounded-xl shadow-[0_24px_64px_rgba(0,0,0,0.75)] overflow-hidden flex flex-col">
        {/* Metallic Header */}
        <div className="px-4 py-3 bg-[#1a2234] border-b-2 border-[#334155] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <PixelElevatorIcon className="w-6 h-6 shrink-0" />
            <div>
              <h2 className="font-pixel text-sm font-bold text-[#f5c84c] tracking-wider">
                ELEVATOR
              </h2>
              <p className="text-[10px] font-mono text-slate-400">
                Select destination floor
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-[10px] font-pixel px-2 py-1 rounded bg-[#0d1422] hover:bg-[#243247] text-slate-300 border border-[#334155] cursor-pointer"
          >
            ESC
          </button>
        </div>

        {/* Dot-matrix LED Floor Indicator */}
        <div className="mx-4 mt-4 px-3.5 py-2.5 rounded-lg bg-[#05080f] border-2 border-[#263245] flex items-center justify-between shadow-inner">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]" />
            <span className="font-pixel text-[11px] text-amber-300 tracking-widest">
              {activeFloor.shortLabel}
            </span>
          </div>
          <span className="font-pixel text-[11px] text-emerald-300 uppercase truncate max-w-[200px]">
            {activeFloor.name}
          </span>
          <span className="font-mono text-[10px] text-slate-500">LVL {activeFloor.level}</span>
        </div>

        {/* Call Buttons Panel */}
        <div className="p-4 space-y-2.5">
          {orderedFloors.map((floor) => {
            const isHere = floor.id === activeFloorId;
            const hasMyDesk = floor.id === myDeskFloorId;
            const count = floorCounts[floor.id] ?? 0;
            const theme = THEME_META[floor.theme ?? 'custom'];

            return (
              <button
                key={floor.id}
                type="button"
                disabled={isHere}
                onClick={() => {
                  if (!isHere) onSelectFloor(floor.id);
                }}
                className={`w-full text-left rounded-lg border-2 p-3 flex items-center justify-between gap-3 transition ${
                  isHere
                    ? 'bg-[#162033] border-[#f5c84c]/75 shadow-[0_0_16px_rgba(245,200,76,0.12)] cursor-default'
                    : 'bg-[#111927] border-[#243247] hover:bg-[#1a263b] hover:border-amber-300/70 cursor-pointer group'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  {/* Illuminated Floor Call Button */}
                  <div
                    className={`w-11 h-11 rounded-md border-2 flex items-center justify-center font-pixel text-sm font-bold shrink-0 transition ${
                      isHere
                        ? 'bg-[#f5c84c] border-amber-200 text-[#1a1405] shadow-[0_0_14px_rgba(245,200,76,0.45)]'
                        : 'bg-[#0b101b] border-[#3b4d68] text-slate-200 group-hover:border-amber-300 group-hover:text-amber-200'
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
                      ? 'bg-[#0b101b] border-[#243247] text-slate-400'
                      : 'bg-amber-400/15 border-amber-400/50 text-amber-200 group-hover:bg-[#f5c84c] group-hover:text-[#1a1405] group-hover:border-amber-200 font-bold'
                  }`}
                >
                  {isHere ? 'OPEN' : 'GO →'}
                </span>
              </button>
            );
          })}
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 bg-[#090e18] border-t border-[#243247] flex items-center justify-between text-[10px] font-mono text-slate-400">
          <span>Tip: Press [ or ] anytime to change floors</span>
          <button
            type="button"
            onClick={onClose}
            className="font-pixel text-slate-300 hover:text-white cursor-pointer"
          >
            CLOSE
          </button>
        </div>
      </div>
    </div>
  );
};
