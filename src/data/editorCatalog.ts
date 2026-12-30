import { getChairSpritePair, getOfficeSpriteAtlas } from '../engine/officeSprites';
import type { Direction } from '../types/avatar';
import { DEFAULT_CHAIR_COLOR, type FurnitureType, type TileType } from '../types/office';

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
  { id: 'void', label: 'Atrium Void' },
  { id: 'empty', label: 'Empty (Nothing)' },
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
  'signboard',
  'elevator',
  'stairs_up',
  'stairs_down',
  'arcade_cabinet',
  'roulette_table',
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
    if (tile === 'empty') {
      for (let cy = 0; cy < 32; cy += 8) {
        for (let cx = 0; cx < 32; cx += 8) {
          ctx.fillStyle = ((cx + cy) / 8) % 2 === 0 ? '#0d1322' : '#162033';
          ctx.fillRect(cx, cy, 8, 8);
        }
      }
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.72)';
      ctx.lineWidth = 2;
      ctx.strokeRect(2, 2, 28, 28);
      ctx.beginPath();
      ctx.moveTo(6, 26);
      ctx.lineTo(26, 6);
      ctx.stroke();
    } else if (tile === 'void') {
      ctx.fillStyle = '#090e19';
      ctx.fillRect(0, 0, 32, 32);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.7)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(3, 3, 26, 26);
    } else if (tile === 'floor_void') {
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
        ft === 'signboard' ||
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
