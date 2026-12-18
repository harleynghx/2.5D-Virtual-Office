import React from 'react';
import { FURNITURE_SPECS, rotateDirectionCW } from '../data/defaultOffice';
import type { Direction } from '../types/avatar';
import type { FurnitureType, TileType } from '../types/office';
import { RgbColorWheel } from './RgbColorWheel';

export type AdminToolMode =
  | { kind: 'place_tile'; tile: TileType }
  | { kind: 'place_furniture'; furniture: FurnitureType; dir: Direction }
  | { kind: 'move' }
  | { kind: 'rotate' }
  | { kind: 'delete' }
  | { kind: 'zone'; label: string; color: string };

interface AdminLayoutPanelProps {
  tool: AdminToolMode;
  onChangeTool: (tool: AdminToolMode) => void;
  movingId: string | null;
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
  onReset: () => void;
  onCancel: () => void;
  onClose: () => void;
}

const TILE_CHOICES: { id: TileType; label: string }[] = [
  { id: 'floor_check', label: 'Check Floor' },
  { id: 'floor_wood', label: 'Wood Planks' },
  { id: 'floor_lounge', label: 'Lounge Parquet' },
  { id: 'floor_kitchen', label: 'Kitchen Tile' },
  { id: 'floor_carpet_blue', label: 'Blue Carpet' },
  { id: 'floor_carpet_amber', label: 'Amber Carpet' },
  { id: 'divider_blue', label: 'Blue Divider' },
  { id: 'divider_amber', label: 'Amber Divider' },
  { id: 'wall_front', label: 'Wall Front' },
  { id: 'window', label: 'Window' },
  { id: 'wall_top', label: 'Wall Block' },
];

const FURNITURE_CHOICES: FurnitureType[] = [
  'desk_slot',
  'chair',
  'conf_table',
  'sofa',
  'bookshelf',
  'plant',
  'coffee_machine',
  'vending_machine',
  'water_cooler',
  'kitchen_counter',
  'cafe_table',
  'whiteboard',
  'jukebox',
  'ping_pong',
  'dartboard',
  'reception_desk',
  'rug_lounge',
  'rug_entry',
  'filing_cabinet',
  'floor_lamp',
];

export const AdminLayoutPanel: React.FC<AdminLayoutPanelProps> = ({
  tool,
  onChangeTool,
  movingId,
  dirty,
  saving,
  onSave,
  onReset,
  onCancel,
  onClose,
}) => {
  const [zoneName, setZoneName] = React.useState('QUIET ZONE');
  const [zoneColor, setZoneColor] = React.useState('#38bdf8');

  return (
    <div className="fixed top-3 left-3 z-30 w-72 bg-[#161b26]/95 border-2 border-amber-500/60 rounded-lg shadow-2xl overflow-hidden">
      <div className="px-3.5 py-2.5 bg-[#1e2536] border-b border-slate-700 flex items-center justify-between">
        <div>
          <div className="font-pixel text-xs font-bold text-amber-300">
            ADMIN OFFICE EDITOR
          </div>
          <div className="text-[10px] text-slate-400">
            Click canvas to apply • Press F to rotate
          </div>
        </div>
        <button
          type="button"
          disabled={saving}
          onClick={dirty ? onCancel : onClose}
          className="text-[10px] font-pixel px-2 py-1 rounded bg-slate-800 text-slate-300 hover:text-white cursor-pointer disabled:opacity-50"
        >
          {dirty ? 'CANCEL' : 'DONE'}
        </button>
      </div>

      <div className="p-3 space-y-3 max-h-[70vh] overflow-y-auto">
        {/* Action Mode */}
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => onChangeTool({ kind: 'move' })}
            className={`py-1.5 rounded text-[11px] font-pixel border cursor-pointer ${
              tool.kind === 'move'
                ? 'bg-sky-500 text-slate-950 border-sky-400 font-bold'
                : 'bg-[#11151f] border-slate-700 text-slate-200'
            }`}
          >
            {movingId ? 'TARGET...' : 'MOVE'}
          </button>
          <button
            type="button"
            onClick={() => onChangeTool({ kind: 'rotate' })}
            className={`py-1.5 rounded text-[11px] font-pixel border cursor-pointer ${
              tool.kind === 'rotate'
                ? 'bg-amber-400 text-slate-950 border-amber-300 font-bold'
                : 'bg-[#11151f] border-slate-700 text-amber-200'
            }`}
          >
            ROTATE
          </button>
          <button
            type="button"
            onClick={() => onChangeTool({ kind: 'delete' })}
            className={`py-1.5 rounded text-[11px] font-pixel border cursor-pointer ${
              tool.kind === 'delete'
                ? 'bg-red-500 text-white border-red-400 font-bold'
                : 'bg-[#11151f] border-slate-700 text-red-300'
            }`}
          >
            DELETE
          </button>
        </div>

        {/* Floors & Walls */}
        <div>
          <div className="text-[10px] font-pixel text-slate-400 mb-1.5">
            PLACE FLOOR / WALL / DIVIDER
          </div>
          <div className="grid grid-cols-2 gap-1">
            {TILE_CHOICES.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => onChangeTool({ kind: 'place_tile', tile: t.id })}
                className={`px-2 py-1 rounded text-[11px] text-left border cursor-pointer ${
                  tool.kind === 'place_tile' && tool.tile === t.id
                    ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                    : 'bg-[#11151f] border-slate-800 text-slate-300 hover:bg-slate-800'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Furniture & Desk Slots */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[10px] font-pixel text-slate-400">
              PLACE FURNITURE & DESK SLOTS
            </span>
            {tool.kind === 'place_furniture' && (
              <button
                type="button"
                onClick={() =>
                  onChangeTool({ ...tool, dir: rotateDirectionCW(tool.dir) })
                }
                className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-[10px] font-pixel text-amber-200 cursor-pointer"
                title="Rotate 90° clockwise (F)"
              >
                ROT (F): {tool.dir.toUpperCase()}
              </button>
            )}
          </div>
          {tool.kind === 'place_furniture' && (
            <div className="grid grid-cols-4 gap-1 mb-2">
              {(['down', 'left', 'up', 'right'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => onChangeTool({ ...tool, dir: d })}
                  className={`py-1 rounded text-[10px] font-pixel border cursor-pointer ${
                    tool.dir === d
                      ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                      : 'bg-[#11151f] border-slate-800 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  {d === 'down' ? '↓ S' : d === 'left' ? '← W' : d === 'up' ? '↑ N' : '→ E'}
                </button>
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 gap-1">
            {FURNITURE_CHOICES.map((ft) => (
              <button
                key={ft}
                type="button"
                onClick={() =>
                  onChangeTool({
                    kind: 'place_furniture',
                    furniture: ft,
                    dir:
                      tool.kind === 'place_furniture'
                        ? tool.dir
                        : ft === 'chair'
                        ? 'up'
                        : 'down',
                  })
                }
                className={`px-2 py-1 rounded text-[11px] text-left border truncate cursor-pointer ${
                  tool.kind === 'place_furniture' && tool.furniture === ft
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                    : 'bg-[#11151f] border-slate-800 text-slate-300 hover:bg-slate-800'
                }`}
                title={FURNITURE_SPECS[ft].label}
              >
                {FURNITURE_SPECS[ft].label}
              </button>
            ))}
          </div>
        </div>

        {/* Zone Labels */}
        <div className="pt-2 border-t border-slate-800 space-y-1.5">
          <div className="text-[10px] font-pixel text-slate-400">
            PLACE ZONE SIGN
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              maxLength={18}
              value={zoneName}
              onChange={(e) => setZoneName(e.target.value.toUpperCase())}
              className="flex-1 bg-[#11151f] border border-slate-700 rounded px-2 py-1 text-xs text-white"
            />
            <RgbColorWheel
              size="md"
              label="Zone"
              value={zoneColor}
              onChange={(c) => {
                setZoneColor(c);
                if (tool.kind === 'zone') {
                  onChangeTool({ ...tool, color: c });
                }
              }}
            />
          </div>
          <button
            type="button"
            onClick={() =>
              onChangeTool({ kind: 'zone', label: zoneName || 'ZONE', color: zoneColor })
            }
            className={`w-full py-1 rounded text-[11px] font-pixel border cursor-pointer ${
              tool.kind === 'zone'
                ? 'bg-purple-500/25 border-purple-400 text-purple-200'
                : 'bg-[#11151f] border-slate-700 text-slate-300'
            }`}
          >
            CLICK MAP TO PLACE ZONE
          </button>
        </div>
      </div>

      {/* Save / Cancel / Reset Footer */}
      <div className="px-3 py-2.5 bg-[#121620] border-t border-slate-800 flex items-center justify-between gap-1.5">
        <button
          type="button"
          disabled={saving}
          onClick={onReset}
          className="px-2 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-pixel text-slate-300 cursor-pointer disabled:opacity-50"
          title="Reset office to default layout"
        >
          RESET
        </button>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={saving}
            onClick={onCancel}
            className={`px-2.5 py-1.5 rounded text-[11px] font-pixel border cursor-pointer disabled:opacity-50 ${
              dirty
                ? 'bg-red-500/15 hover:bg-red-500/25 border-red-500/40 text-red-200'
                : 'bg-slate-800 hover:bg-slate-700 border-slate-700 text-slate-300'
            }`}
            title="Discard unsaved changes and exit editor"
          >
            CANCEL
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={onSave}
            className={`px-3 py-1.5 rounded text-[11px] font-pixel font-bold cursor-pointer disabled:opacity-50 ${
              dirty
                ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white'
            }`}
          >
            {saving ? 'SAVING...' : dirty ? 'SAVE*' : 'SAVED'}
          </button>
        </div>
      </div>
    </div>
  );
};
