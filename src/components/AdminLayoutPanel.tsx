import React, { useMemo } from 'react';
import {
  FURNITURE_SPECS,
  getRotatedFootprint,
  rotateDirectionCW,
} from '../data/defaultOffice';
import { getChairSpritePair, getOfficeSpriteAtlas } from '../engine/officeSprites';
import { getOfficePetSpriteSet } from '../engine/officePetSprite';
import type { Direction } from '../types/avatar';
import { DEFAULT_CHAIR_COLOR, type FurnitureType, type TileType } from '../types/office';
import { RgbColorWheel } from './RgbColorWheel';

export type AdminToolMode =
  | { kind: 'place_tile'; tile: TileType }
  | { kind: 'place_furniture'; furniture: FurnitureType; dir: Direction }
  | { kind: 'move' }
  | { kind: 'rotate' }
  | { kind: 'delete' }
  | { kind: 'zone'; label: string; color: string };

export type CatalogDragPayload =
  | { kind: 'furniture'; furniture: FurnitureType; dir: Direction }
  | { kind: 'tile'; tile: TileType };

interface AdminLayoutPanelProps {
  tool: AdminToolMode;
  onChangeTool: (tool: AdminToolMode) => void;
  selectedFurnitureId: string | null;
  snapPx: number;
  onChangeSnapPx: (px: number) => void;
  onRotateSelected: () => void;
  onDeleteSelected: () => void;
  onStartCatalogDrag: (payload: CatalogDragPayload | null) => void;
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
  onReset: () => void;
  onCancel: () => void;
  onClose: () => void;
}

export const TILE_CHOICES: { id: TileType; label: string }[] = [
  { id: 'floor_check', label: 'Check Floor' },
  { id: 'floor_wood', label: 'Wood Planks' },
  { id: 'floor_lounge', label: 'Lounge Parquet' },
  { id: 'floor_kitchen', label: 'Kitchen Tile' },
  { id: 'floor_carpet_blue', label: 'Blue Carpet' },
  { id: 'floor_carpet_amber', label: 'Amber Carpet' },
  { id: 'floor_rooftop_deck', label: 'Cedar Deck' },
  { id: 'floor_rooftop_turf', label: 'Rooftop Turf' },
  { id: 'floor_rooftop_concrete', label: 'Concrete Paver' },
  { id: 'floor_arcade', label: 'Arcade Carpet' },
  { id: 'floor_gym', label: 'Gym Rubber Mat' },
  { id: 'floor_void', label: 'Sky / Void' },
  { id: 'railing', label: 'Glass Railing' },
  { id: 'railing_v', label: 'Glass Rail (V)' },
  { id: 'divider_blue', label: 'Blue Divider' },
  { id: 'divider_blue_v', label: 'Blue Div (V)' },
  { id: 'divider_amber', label: 'Amber Divider' },
  { id: 'divider_amber_v', label: 'Amber Div (V)' },
  { id: 'wall_front', label: 'Wall Front' },
  { id: 'wall_side', label: 'Side Wall' },
  { id: 'wall_arcade', label: 'Arcade Wall' },
  { id: 'window', label: 'Window' },
  { id: 'window_side', label: 'Side Window' },
  { id: 'glass_wall', label: 'Glass Wall' },
  { id: 'glass_wall_v', label: 'Glass Wall (V)' },
  { id: 'wall_top', label: 'Wall Block' },
];

export const FURNITURE_CHOICES: FurnitureType[] = [
  'desk_slot',
  'chair',
  'conf_table',
  'sofa',
  'bookshelf',
  'shelf',
  'cabinet',
  'plant',
  'atrium_tree',
  'spark_pet',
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
  'elevator',
  'stairs_up',
  'stairs_down',
  'arcade_cabinet',
  'patio_umbrella',
  'planter_box',
  'treadmill',
  'bench_press',
  'dumbbell_rack',
  'yoga_mat',
  'punching_bag',
  'pullup_rig',
];

const thumbCache = new Map<string, string>();

function dirToTurnRad(dir: Direction): number {
  switch (dir) {
    case 'down':
      return 0;
    case 'left':
      return Math.PI / 2;
    case 'up':
      return Math.PI;
    case 'right':
      return -Math.PI / 2;
  }
}

export function getTileThumbUrl(tile: TileType): string {
  const key = `tile:${tile}`;
  const hit = thumbCache.get(key);
  if (hit) return hit;

  const atlas = getOfficeSpriteAtlas();
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.imageSmoothingEnabled = false;
    if (tile === 'floor_void') {
      const grad = ctx.createLinearGradient(0, 0, 0, 32);
      grad.addColorStop(0, '#38bdf8');
      grad.addColorStop(1, '#bae6fd');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 32, 32);
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillRect(6, 10, 12, 4);
      ctx.fillRect(9, 7, 6, 3);
      ctx.fillRect(18, 20, 10, 3);
    } else {
      if (tile === 'railing' || tile === 'railing_v') {
        ctx.drawImage(atlas.tiles.floor_rooftop_deck as CanvasImageSource, 0, 0, 32, 32);
      }
      const src = atlas.tiles[tile] ?? atlas.tiles.floor_check;
      ctx.drawImage(src as CanvasImageSource, 0, 0, 32, 32);
    }
  }
  const url = c.toDataURL();
  thumbCache.set(key, url);
  return url;
}

export function getFurnitureThumbUrl(ft: FurnitureType, dir?: Direction): string {
  const key = `furn:${ft}:${dir ?? 'default'}`;
  const hit = thumbCache.get(key);
  if (hit) return hit;

  const atlas = getOfficeSpriteAtlas();
  const W = 64;
  const H = 48;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  if (!ctx) return '';
  ctx.imageSmoothingEnabled = false;

  if (ft === 'chair') {
    const { seat, back } = getChairSpritePair(atlas, DEFAULT_CHAIR_COLOR, dir ?? 'up');
    const sc = 1.25;
    ctx.drawImage(seat as CanvasImageSource, (W - 32 * sc) / 2, (H - 32 * sc) / 2, 32 * sc, 32 * sc);
    ctx.drawImage(back as CanvasImageSource, (W - 32 * sc) / 2, (H - 32 * sc) / 2, 32 * sc, 32 * sc);
  } else if (ft === 'spark_pet') {
    ctx.drawImage(getOfficePetSpriteSet().frames[`${dir ?? 'down'}_idle`] as CanvasImageSource, (W - 40) / 2, (H - 40) / 2, 40, 40);
  } else if (ft === 'desk_slot') {
    const deskSpr = atlas.furniture.desk_slot;
    if (deskSpr) {
      const rot = dir ? dirToTurnRad(dir) : 0;
      const rotatedSide = dir === 'left' || dir === 'right';
      const bw = rotatedSide ? deskSpr.height : deskSpr.width;
      const bh = rotatedSide ? deskSpr.width : deskSpr.height;
      const fit = Math.min((W - 8) / bw, (H - 6) / bh);
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.rotate(rot);
      ctx.scale(fit, fit);
      ctx.drawImage(deskSpr as CanvasImageSource, -deskSpr.width / 2, -deskSpr.height / 2);
      ctx.restore();
    }
  } else {
    const spr = atlas.furniture[ft];
    if (spr) {
      const keepUpright =
        ft === 'atrium_tree' ||
        ft === 'elevator' ||
        ft === 'stairs_up' ||
        ft === 'stairs_down' ||
        ft === 'arcade_cabinet' ||
        ft === 'patio_umbrella' ||
        ft === 'punching_bag' ||
        ft === 'pullup_rig';
      const rot = !keepUpright && dir ? dirToTurnRad(dir) : 0;
      const rotatedSide = !keepUpright && (dir === 'left' || dir === 'right');
      const bw = rotatedSide ? spr.height : spr.width;
      const bh = rotatedSide ? spr.width : spr.height;
      const fit = Math.min((W - 8) / bw, (H - 6) / bh);
      ctx.save();
      ctx.translate(W / 2, H / 2);
      ctx.rotate(rot);
      ctx.scale(fit, fit);
      ctx.drawImage(spr as CanvasImageSource, -spr.width / 2, -spr.height / 2);
      ctx.restore();
    }
  }

  const url = c.toDataURL();
  thumbCache.set(key, url);
  return url;
}

export const AdminLayoutPanel: React.FC<AdminLayoutPanelProps> = ({
  tool,
  onChangeTool,
  selectedFurnitureId,
  snapPx,
  onChangeSnapPx,
  onRotateSelected,
  onDeleteSelected,
  onStartCatalogDrag,
  dirty,
  saving,
  onSave,
  onReset,
  onCancel,
  onClose,
}) => {
  const [zoneName, setZoneName] = React.useState('QUIET ZONE');
  const [zoneColor, setZoneColor] = React.useState('#38bdf8');

  const tileThumbs = useMemo(
    () =>
      Object.fromEntries(TILE_CHOICES.map((t) => [t.id, getTileThumbUrl(t.id)])) as Record<
        TileType,
        string
      >,
    []
  );

  const furnitureThumbs = useMemo(
    () =>
      Object.fromEntries(
        FURNITURE_CHOICES.map((ft) => [
          ft,
          getFurnitureThumbUrl(ft, ft === 'chair' ? 'up' : 'down'),
        ])
      ) as Record<FurnitureType, string>,
    []
  );

  return (
    <div className="fixed top-3 left-3 z-30 w-80 bg-[#161b26]/95 border-2 border-amber-500/60 rounded-lg shadow-2xl overflow-hidden">
      <div className="px-3.5 py-2.5 bg-[#1e2536] border-b border-slate-700 flex items-center justify-between">
        <div>
          <div className="font-pixel text-xs font-bold text-amber-300">
            ADMIN OFFICE EDITOR
          </div>
          <div className="text-[10px] text-slate-400">
            Drag items to map • Click &amp; drag • R rotate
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
            SELECT/DRAG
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

        {/* Snap Precision */}
        <div className="flex items-center justify-between gap-2 bg-[#11151f] border border-slate-800 rounded px-2.5 py-1.5">
          <span className="text-[10px] font-pixel text-slate-400">SNAP STEP</span>
          <div className="flex items-center gap-1">
            {[1, 4, 8, 32].map((px) => (
              <button
                key={px}
                type="button"
                onClick={() => onChangeSnapPx(px)}
                className={`px-2 py-0.5 rounded text-[10px] font-pixel border cursor-pointer ${
                  snapPx === px
                    ? 'bg-sky-500/25 border-sky-400 text-sky-200 font-bold'
                    : 'bg-[#0b0f18] border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
                title={`Snap to ${px}px`}
              >
                {px}px
              </button>
            ))}
          </div>
        </div>

        {/* Active Selection Controls */}
        {selectedFurnitureId && (
          <div className="bg-sky-500/10 border border-sky-400/50 rounded p-2 space-y-1.5">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[10px] font-pixel text-sky-300">
                OBJECT SELECTED
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onRotateSelected}
                  className="px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-[10px] font-pixel text-amber-200 cursor-pointer"
                >
                  ROTATE (R)
                </button>
                <button
                  type="button"
                  onClick={onDeleteSelected}
                  className="px-2 py-0.5 rounded bg-red-500/20 hover:bg-red-500/30 border border-red-400/50 text-[10px] font-pixel text-red-200 cursor-pointer"
                >
                  DEL
                </button>
              </div>
            </div>
            <div className="text-[10px] text-slate-400">
              Drag on map • Arrow keys nudge {snapPx}px
            </div>
          </div>
        )}

        {/* Floors & Walls */}
        <div>
          <div className="text-[10px] font-pixel text-slate-400 mb-1.5">
            FLOOR / WALL / DIVIDER
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {TILE_CHOICES.map((t) => {
              const selected = tool.kind === 'place_tile' && tool.tile === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  draggable
                  onDragStart={(e) => {
                    const payload: CatalogDragPayload = { kind: 'tile', tile: t.id };
                    e.dataTransfer.effectAllowed = 'copy';
                    e.dataTransfer.setData('application/x-vo-item', JSON.stringify(payload));
                    onStartCatalogDrag(payload);
                  }}
                  onDragEnd={() => onStartCatalogDrag(null)}
                  onClick={() => onChangeTool({ kind: 'place_tile', tile: t.id })}
                  className={`p-1.5 rounded border flex flex-col items-center gap-1 cursor-grab active:cursor-grabbing transition ${
                    selected
                      ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                      : 'bg-[#11151f] border-slate-800 text-slate-300 hover:bg-slate-800'
                  }`}
                  title={`${t.label} (drag to map or click)`}
                >
                  <img
                    src={tileThumbs[t.id]}
                    alt={t.label}
                    className="w-8 h-8 rounded-sm border border-slate-700/80 pixelated"
                  />
                  <span className="text-[10px] leading-tight w-full text-center truncate">
                    {t.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Furniture & Desk Slots */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[10px] font-pixel text-slate-400">
              FURNITURE & DESK SLOTS
            </span>
            {tool.kind === 'place_furniture' && (
              <button
                type="button"
                onClick={() =>
                  onChangeTool({ ...tool, dir: rotateDirectionCW(tool.dir) })
                }
                className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-[10px] font-pixel text-amber-200 cursor-pointer"
                title="Rotate 90° clockwise (R)"
              >
                ROT (R): {tool.dir.toUpperCase()}
              </button>
            )}
          </div>
          {tool.kind === 'place_furniture' && (() => {
            const fp = getRotatedFootprint(tool.furniture, tool.dir);
            return (
              <div className="bg-[#0e131e] border border-emerald-500/40 rounded p-2 mb-2 space-y-1.5">
                <div className="flex items-center gap-2.5">
                  <div className="w-16 h-12 bg-[#090d16] border border-slate-800 rounded flex items-center justify-center shrink-0">
                    <img
                      src={getFurnitureThumbUrl(tool.furniture, tool.dir)}
                      alt={FURNITURE_SPECS[tool.furniture].label}
                      className="w-14 h-10 object-contain pixelated"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-emerald-200 truncate">
                      {FURNITURE_SPECS[tool.furniture].label}
                    </div>
                    <div className="text-[10px] text-slate-400 font-pixel">
                      {fp.w}×{fp.h} TILES • {tool.dir.toUpperCase()}
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-1">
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
              </div>
            );
          })()}
          <div className="grid grid-cols-3 gap-1.5">
            {FURNITURE_CHOICES.map((ft) => {
              const selected = tool.kind === 'place_furniture' && tool.furniture === ft;
              const dragDir: Direction =
                tool.kind === 'place_furniture'
                  ? tool.dir
                  : ft === 'chair'
                  ? 'up'
                  : 'down';
              return (
                <button
                  key={ft}
                  type="button"
                  draggable
                  onDragStart={(e) => {
                    const payload: CatalogDragPayload = {
                      kind: 'furniture',
                      furniture: ft,
                      dir: dragDir,
                    };
                    e.dataTransfer.effectAllowed = 'copy';
                    e.dataTransfer.setData('application/x-vo-item', JSON.stringify(payload));
                    onStartCatalogDrag(payload);
                  }}
                  onDragEnd={() => onStartCatalogDrag(null)}
                  onClick={() =>
                    onChangeTool({
                      kind: 'place_furniture',
                      furniture: ft,
                      dir: dragDir,
                    })
                  }
                  className={`p-1.5 rounded border flex flex-col items-center gap-1 cursor-grab active:cursor-grabbing transition ${
                    selected
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                      : 'bg-[#11151f] border-slate-800 text-slate-300 hover:bg-slate-800'
                  }`}
                  title={`${FURNITURE_SPECS[ft].label} (drag to map or click)`}
                >
                  <div className="w-full h-10 bg-[#0b0f18] rounded flex items-center justify-center overflow-hidden">
                    <img
                      src={furnitureThumbs[ft]}
                      alt={FURNITURE_SPECS[ft].label}
                      className="max-w-[54px] max-h-[38px] object-contain pixelated"
                    />
                  </div>
                  <span className="text-[10px] leading-tight w-full text-center truncate">
                    {FURNITURE_SPECS[ft].label}
                  </span>
                </button>
              );
            })}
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
