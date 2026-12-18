import {
  EMOTE_META,
  STATUS_META,
  type Direction,
} from '../types/avatar';
import {
  TILE_SIZE,
  type DeskAssignment,
  type DeskCustomization,
  type FurnitureItem,
  type LightingMode,
  type OfficeLayout,
} from '../types/office';
import { getAvatarSpriteSet, type AvatarPose } from './avatarSprites';
import { getChairSpritePair, getOfficeSpriteAtlas } from './officeSprites';
import type { Particle, SimPlayer } from './simulation';

export const ZOOM_STEPS = [1, 2, 3, 4] as const;

export interface CameraState {
  x: number; // world px at screen center
  y: number; // world px at screen center
  zoomIndex: number; // index into ZOOM_STEPS
}

export interface EditorPreview {
  active: boolean;
  hoverTileX: number;
  hoverTileY: number;
  placeType?: FurnitureItem['type'];
  valid?: boolean;
}

export interface RenderSceneInput {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  dpr: number;
  now: number;
  layout: OfficeLayout;
  camera: CameraState;
  lighting: LightingMode;
  players: SimPlayer[];
  localUserId: string;
  deskAssignments: DeskAssignment[];
  deskCustomizations: Record<string, DeskCustomization>;
  walkMarker: { x: number; y: number; until: number } | null;
  hoveredItem: FurnitureItem | null;
  nearestPrompt: { item: FurnitureItem; label: string } | null;
  jukeboxPlaying: boolean;
  particles: Particle[];
  editorPreview?: EditorPreview;
}

interface RenderableEntity {
  sortY: number;
  subLayer: number;
  draw: (ctx: CanvasRenderingContext2D) => void;
}

export function getZoomScale(camera: CameraState): number {
  return ZOOM_STEPS[Math.max(0, Math.min(ZOOM_STEPS.length - 1, camera.zoomIndex))];
}

function resolveAvatarPose(p: SimPlayer, now: number): AvatarPose {
  if (p.activeEmote === 'dance') {
    return Math.floor(now / 240) % 2 === 0 ? 'dance1' : 'dance2';
  }
  if (p.activeEmote === 'wave') {
    return 'wave';
  }
  if (p.sittingChairId) {
    return 'sit';
  }
  if (p.isMoving) {
    return Math.floor(p.walkAnimTime * 7) % 2 === 0 ? 'walk1' : 'walk2';
  }
  return 'idle';
}

function getFurnitureDrawAnchor(item: FurnitureItem): {
  dx: number;
  dy: number;
  sortY: number;
} {
  const px = item.x * TILE_SIZE;
  const py = item.y * TILE_SIZE;
  const footY = (item.y + item.h) * TILE_SIZE;

  switch (item.type) {
    case 'desk_slot':
      return { dx: px, dy: py - 4, sortY: footY };
    case 'conf_table':
      return { dx: px, dy: py, sortY: footY };
    case 'coffee_machine':
      return { dx: px, dy: py - 4, sortY: footY };
    case 'vending_machine':
      return { dx: px, dy: py - 2, sortY: footY };
    case 'water_cooler':
      return { dx: px, dy: py - 2, sortY: footY };
    case 'kitchen_counter':
      return { dx: px, dy: py - 4, sortY: footY };
    case 'sofa':
      return { dx: px, dy: py - 4, sortY: footY };
    case 'bookshelf':
      return { dx: px, dy: py - 16, sortY: footY };
    case 'plant':
      return { dx: px, dy: py - 2, sortY: footY };
    case 'whiteboard':
      return { dx: px, dy: py - 10, sortY: footY };
    case 'jukebox':
      return { dx: px, dy: py - 2, sortY: footY };
    case 'ping_pong':
      return { dx: px, dy: py, sortY: footY };
    case 'dartboard':
      return { dx: px, dy: py - 2, sortY: footY };
    case 'reception_desk':
      return { dx: px, dy: py - 4, sortY: footY };
    case 'cafe_table':
      return { dx: px, dy: py - 2, sortY: footY };
    default:
      return { dx: px, dy: py, sortY: footY };
  }
}

export function renderOfficeScene(input: RenderSceneInput): void {
  const {
    ctx,
    width,
    height,
    dpr,
    now,
    layout,
    camera,
    lighting,
    players,
    localUserId,
    deskAssignments,
    deskCustomizations,
    walkMarker,
    hoveredItem,
    nearestPrompt,
    jukeboxPlaying,
    particles,
    editorPreview,
  } = input;

  const atlas = getOfficeSpriteAtlas();
  const zoom = getZoomScale(camera);

  // Integer world-pixel camera origin to prevent pixel swimming
  const camLeft = Math.round(camera.x - width / (2 * zoom));
  const camTop = Math.round(camera.y - height / (2 * zoom));

  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;

  // Clear background void
  ctx.fillStyle = '#0f121a';
  ctx.fillRect(0, 0, width, height);

  // World transform: integer scale + rounded camera offset
  ctx.setTransform(dpr * zoom, 0, 0, dpr * zoom, -camLeft * dpr * zoom, -camTop * dpr * zoom);
  ctx.imageSmoothingEnabled = false;

  const minTx = Math.max(0, Math.floor(camLeft / TILE_SIZE) - 1);
  const maxTx = Math.min(layout.width - 1, Math.ceil((camLeft + width / zoom) / TILE_SIZE) + 1);
  const minTy = Math.max(0, Math.floor(camTop / TILE_SIZE) - 1);
  const maxTy = Math.min(layout.height - 1, Math.ceil((camTop + height / zoom) / TILE_SIZE) + 1);

  // ============================================================================
  // PASS 1: FLOOR & WALLS
  // ============================================================================
  for (let ty = minTy; ty <= maxTy; ty++) {
    const row = layout.tiles[ty];
    if (!row) continue;
    for (let tx = minTx; tx <= maxTx; tx++) {
      const tile = row[tx];
      const sprite = atlas.tiles[tile] ?? atlas.tiles.floor_check;
      ctx.drawImage(sprite as CanvasImageSource, tx * TILE_SIZE, ty * TILE_SIZE);
    }
  }

  // ============================================================================
  // PASS 2: RUGS / DECALS / TARGET RETICLE / EDITOR GRID
  // ============================================================================
  const assignmentByDesk = new Map<string, DeskAssignment>();
  for (const a of deskAssignments) {
    assignmentByDesk.set(a.deskId, a);
  }

  for (const item of layout.furniture) {
    if (item.type === 'rug_lounge' || item.type === 'rug_entry') {
      const spr = atlas.furniture[item.type];
      if (spr) {
        ctx.drawImage(spr as CanvasImageSource, item.x * TILE_SIZE, item.y * TILE_SIZE);
      }
    }
    if (item.type === 'desk_slot') {
      const custom = deskCustomizations[item.id];
      if (custom && custom.rugColor && custom.rugColor !== 'none') {
        ctx.fillStyle = custom.rugColor;
        ctx.globalAlpha = 0.48;
        ctx.fillRect(
          item.x * TILE_SIZE - 4,
          item.y * TILE_SIZE + 16,
          item.w * TILE_SIZE + 8,
          TILE_SIZE + 22
        );
        ctx.globalAlpha = 1;
      }
    }
  }

  // Click-to-walk reticle
  if (walkMarker && now < walkMarker.until) {
    const pulse = 0.5 + 0.5 * Math.sin(now * 0.015);
    ctx.strokeStyle = `rgba(56, 189, 248, ${0.45 + pulse * 0.4})`;
    ctx.lineWidth = 2;
    ctx.strokeRect(
      walkMarker.x * TILE_SIZE + 4,
      walkMarker.y * TILE_SIZE + 4,
      TILE_SIZE - 8,
      TILE_SIZE - 8
    );
  }

  // Hovered interactive highlight
  if (hoveredItem && !editorPreview?.active) {
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.7)';
    ctx.lineWidth = 1;
    ctx.strokeRect(
      hoveredItem.x * TILE_SIZE + 0.5,
      hoveredItem.y * TILE_SIZE + 0.5,
      hoveredItem.w * TILE_SIZE - 1,
      hoveredItem.h * TILE_SIZE - 1
    );
  }

  // Admin Layout Editor grid & hover preview
  if (editorPreview?.active) {
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
    ctx.lineWidth = 1;
    for (let tx = minTx; tx <= maxTx; tx++) {
      for (let ty = minTy; ty <= maxTy; ty++) {
        ctx.strokeRect(tx * TILE_SIZE + 0.5, ty * TILE_SIZE + 0.5, TILE_SIZE, TILE_SIZE);
      }
    }
    ctx.fillStyle = editorPreview.valid === false ? 'rgba(239,68,68,0.3)' : 'rgba(56,189,248,0.28)';
    ctx.fillRect(
      editorPreview.hoverTileX * TILE_SIZE,
      editorPreview.hoverTileY * TILE_SIZE,
      TILE_SIZE,
      TILE_SIZE
    );
    ctx.strokeStyle = editorPreview.valid === false ? '#ef4444' : '#38bdf8';
    ctx.strokeRect(
      editorPreview.hoverTileX * TILE_SIZE + 0.5,
      editorPreview.hoverTileY * TILE_SIZE + 0.5,
      TILE_SIZE - 1,
      TILE_SIZE - 1
    );
  }

  // ============================================================================
  // PASS 3: Y-SORTED ENTITIES (FURNITURE, SPLIT CHAIRS, DESK PROPS, AVATARS)
  // ============================================================================
  const entities: RenderableEntity[] = [];
  const deskOccupied = new Map<string, boolean>();

  for (const p of players) {
    if (p.sittingChairId) {
      const chair = layout.furniture.find((f) => f.id === p.sittingChairId);
      if (chair?.meta?.pairedDeskId) {
        deskOccupied.set(chair.meta.pairedDeskId, true);
      }
    }
  }

  for (const item of layout.furniture) {
    if (item.type === 'rug_lounge' || item.type === 'rug_entry') continue;

    if (item.type === 'chair') {
      const chairDir: Direction = item.dir ?? 'up';
      const pairedDeskId = item.meta?.pairedDeskId;
      const custom = pairedDeskId ? deskCustomizations[pairedDeskId] : undefined;
      const chairColor = custom?.chairColor ?? '#3b82f6';
      const { seat, back } = getChairSpritePair(atlas, chairColor, chairDir);
      const baseFootY = (item.y + 1) * TILE_SIZE;

      entities.push({
        sortY: baseFootY,
        subLayer: 0,
        draw: (c) => {
          c.drawImage(seat as CanvasImageSource, item.x * TILE_SIZE, item.y * TILE_SIZE);
        },
      });

      // Backrest sits behind avatar when facing down, in front of avatar when facing up
      const backSubLayer = chairDir === 'up' ? 3 : 1;
      entities.push({
        sortY: baseFootY,
        subLayer: backSubLayer,
        draw: (c) => {
          c.drawImage(back as CanvasImageSource, item.x * TILE_SIZE, item.y * TILE_SIZE);
        },
      });
      continue;
    }

    const { dx, dy, sortY } = getFurnitureDrawAnchor(item);
    const sprite = atlas.furniture[item.type];
    if (!sprite) continue;

    entities.push({
      sortY,
      subLayer: 2,
      draw: (c) => {
        c.drawImage(sprite as CanvasImageSource, dx, dy);

        // Desk decorations & monitor glow
        if (item.type === 'desk_slot') {
          const assignment = assignmentByDesk.get(item.id);
          const custom = deskCustomizations[item.id];
          const isOccupied = Boolean(deskOccupied.get(item.id));
          const monitorStyle = custom?.monitorStyle ?? 'dual';
          const monitorLit = isOccupied || Boolean(assignment);
          const monKey = `${monitorStyle}_${monitorLit ? 'on' : 'off'}`;
          const monSpr = atlas.monitors[monKey];
          if (monSpr) {
            c.drawImage(monSpr as CanvasImageSource, dx + 14, dy - 6);
          }

          if (custom?.lampStyle && custom.lampStyle !== 'none') {
            const lampSpr = atlas.lamps[custom.lampStyle];
            if (lampSpr) c.drawImage(lampSpr as CanvasImageSource, dx + 4, dy + 2);
          }
          if (custom?.plantStyle && custom.plantStyle !== 'none') {
            const plantSpr = atlas.deskPlants[custom.plantStyle];
            if (plantSpr) c.drawImage(plantSpr as CanvasImageSource, dx + 51, dy + 3);
          }
          if (custom?.mugStyle && custom.mugStyle !== 'none') {
            const mugSpr = atlas.mugs[custom.mugStyle];
            if (mugSpr) c.drawImage(mugSpr as CanvasImageSource, dx + 44, dy + 11);
          }
          if (custom?.plushieStyle && custom.plushieStyle !== 'none') {
            const plushSpr = atlas.plushies[custom.plushieStyle];
            if (plushSpr) c.drawImage(plushSpr as CanvasImageSource, dx + 5, dy + 12);
          }
          if (custom?.stickyText) {
            c.fillStyle = custom.stickyColor || '#fef08a';
            c.fillRect(dx + 50, dy + 14, 7, 6);
          }
        }

        // Jukebox equalizer pulse when playing
        if (item.type === 'jukebox' && jukeboxPlaying) {
          const phase = Math.floor(now / 180) % 3;
          c.fillStyle = phase === 0 ? '#38bdf8' : phase === 1 ? '#f472b6' : '#facc15';
          c.fillRect(dx + 10, dy + 12, 12, 4);
        }
      },
    });
  }

  // Avatars
  for (const p of players) {
    const spriteSet = getAvatarSpriteSet(p.avatar);
    const pose = resolveAvatarPose(p, now);
    const sprite = spriteSet.frames[`${p.dir}_${pose}`];
    const drawX = Math.round(p.x - 12);
    const drawY = Math.round(p.y - 28);

    let sortY = p.y;
    let subLayer = 2;
    if (p.sittingChairId) {
      const chair = layout.furniture.find((f) => f.id === p.sittingChairId);
      if (chair) {
        sortY = (chair.y + 1) * TILE_SIZE;
        subLayer = 2; // strictly between seat (0) and up-backrest (3)
      }
    }

    entities.push({
      sortY,
      subLayer,
      draw: (c) => {
        c.drawImage(sprite as CanvasImageSource, drawX, drawY);
        if (p.heldItem !== 'none') {
          const heldSpr = atlas.heldItems[p.heldItem];
          if (heldSpr) {
            const hx = p.dir === 'left' ? drawX + 1 : drawX + 18;
            c.drawImage(heldSpr as CanvasImageSource, hx, drawY + 17);
          }
        }
      },
    });
  }

  entities.sort((a, b) => a.sortY - b.sortY || a.subLayer - b.subLayer);
  for (let i = 0; i < entities.length; i++) {
    entities[i].draw(ctx);
  }

  // Particles (confetti, coffee steam, jukebox music notes)
  for (const pt of particles) {
    const alpha = Math.max(0, pt.life / pt.maxLife);
    ctx.globalAlpha = alpha;
    if (pt.kind === 'note' && pt.label) {
      ctx.fillStyle = pt.color;
      ctx.font = 'bold 9px monospace';
      ctx.fillText(pt.label, Math.round(pt.x), Math.round(pt.y));
    } else {
      ctx.fillStyle = pt.color;
      ctx.fillRect(Math.round(pt.x), Math.round(pt.y), 2, 2);
    }
    ctx.globalAlpha = 1;
  }

  // ============================================================================
  // PASS 4: LIGHTING OVERLAY (DAY / EVENING / NIGHT)
  // ============================================================================
  if (lighting === 'day') {
    // Subtle sunbeams from windows along y=1
    ctx.save();
    ctx.fillStyle = 'rgba(254, 249, 195, 0.09)';
    for (let tx = 0; tx < layout.width; tx++) {
      if (layout.tiles[1]?.[tx] === 'window') {
        const wx = tx * TILE_SIZE;
        const wy = 2 * TILE_SIZE;
        ctx.beginPath();
        ctx.moveTo(wx + 2, wy);
        ctx.lineTo(wx + 30, wy);
        ctx.lineTo(wx + 48, wy + 74);
        ctx.lineTo(wx + 12, wy + 74);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();
  } else if (lighting === 'evening' || lighting === 'night') {
    ctx.save();
    // Ambient tint
    ctx.fillStyle =
      lighting === 'evening'
        ? 'rgba(46, 24, 18, 0.24)'
        : 'rgba(10, 14, 34, 0.56)';
    ctx.fillRect(camLeft - 32, camTop - 32, width / zoom + 64, height / zoom + 64);

    // Warm additive glows for occupied desks, lamps, jukebox, vending machine, windows
    ctx.globalCompositeOperation = 'lighter';
    const drawGlow = (gx: number, gy: number, r: number, color: string) => {
      const grad = ctx.createRadialGradient(gx, gy, 2, gx, gy, r);
      grad.addColorStop(0, color);
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(gx - r, gy - r, r * 2, r * 2);
    };

    const intensity = lighting === 'night' ? 0.34 : 0.16;

    for (const item of layout.furniture) {
      if (item.type === 'desk_slot') {
        const custom = deskCustomizations[item.id];
        const isLit = deskOccupied.get(item.id) || assignmentByDesk.has(item.id);
        if (isLit) {
          drawGlow(
            (item.x + 1) * TILE_SIZE,
            item.y * TILE_SIZE + 10,
            48,
            `rgba(56, 189, 248, ${intensity})`
          );
        }
        if (custom?.lampStyle && custom.lampStyle !== 'none') {
          const lampColor =
            custom.lampStyle === 'green'
              ? `rgba(74, 222, 128, ${intensity * 1.15})`
              : custom.lampStyle === 'neon'
              ? `rgba(244, 114, 182, ${intensity * 1.15})`
              : `rgba(251, 191, 36, ${intensity * 1.25})`;
          drawGlow(item.x * TILE_SIZE + 8, item.y * TILE_SIZE + 4, 44, lampColor);
        }
      } else if (item.type === 'jukebox') {
        drawGlow(
          item.x * TILE_SIZE + 16,
          item.y * TILE_SIZE + 14,
          jukeboxPlaying ? 56 : 36,
          `rgba(244, 114, 182, ${intensity * 1.1})`
        );
      } else if (item.type === 'vending_machine') {
        drawGlow(
          item.x * TILE_SIZE + 16,
          item.y * TILE_SIZE + 14,
          44,
          `rgba(186, 230, 253, ${intensity * 0.9})`
        );
      } else if (item.type === 'coffee_machine') {
        drawGlow(
          item.x * TILE_SIZE + 16,
          item.y * TILE_SIZE + 14,
          30,
          `rgba(251, 191, 36, ${intensity * 0.7})`
        );
      }
    }

    if (lighting === 'evening') {
      for (let tx = 0; tx < layout.width; tx++) {
        if (layout.tiles[1]?.[tx] === 'window') {
          drawGlow(tx * TILE_SIZE + 16, 2 * TILE_SIZE + 12, 46, 'rgba(251, 146, 60, 0.2)');
        }
      }
    }

    ctx.restore();
  }

  // ============================================================================
  // PASS 5: NATIVE-DPR OVERLAY (RAZOR-SHARP TEXT, NAMEPLATES, BUBBLES, PROMPTS)
  // ============================================================================
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = true;

  const toScreen = (wx: number, wy: number) => ({
    sx: Math.round((wx - camLeft) * zoom),
    sy: Math.round((wy - camTop) * zoom),
  });

  // Zone headers
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  for (const z of layout.zones) {
    const pos = toScreen(z.x * TILE_SIZE + 16, z.y * TILE_SIZE - 8);
    if (pos.sx < -120 || pos.sx > width + 120 || pos.sy < -40 || pos.sy > height + 40) continue;
    const textW = ctx.measureText(z.label).width + 14;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.75)';
    ctx.fillRect(pos.sx - textW / 2, pos.sy - 9, textW, 18);
    ctx.strokeStyle = z.color;
    ctx.lineWidth = 1;
    ctx.strokeRect(pos.sx - textW / 2 + 0.5, pos.sy - 8.5, textW - 1, 17);
    ctx.fillStyle = z.color;
    ctx.fillText(z.label, pos.sx, pos.sy + 0.5);
  }

  // Desk owner plaques
  ctx.font = 'bold 10px ui-sans-serif, system-ui, sans-serif';
  for (const item of layout.furniture) {
    if (item.type !== 'desk_slot') continue;
    const assign = assignmentByDesk.get(item.id);
    const label = assign ? assign.ownerName : item.meta?.deskLabel ?? 'Open Desk';
    const pos = toScreen((item.x + 1) * TILE_SIZE, (item.y + 1) * TILE_SIZE + 4);
    const w = ctx.measureText(label).width + 10;
    ctx.fillStyle = assign ? 'rgba(15, 23, 42, 0.85)' : 'rgba(30, 41, 59, 0.68)';
    ctx.fillRect(pos.sx - w / 2, pos.sy - 7, w, 14);
    ctx.fillStyle = assign ? '#fbbf24' : '#94a3b8';
    ctx.fillText(label, pos.sx, pos.sy + 0.5);
  }

  // Players: nameplates, status dots, custom status, active emote badge, speech bubbles
  for (const p of players) {
    const headScreen = toScreen(p.x, p.y - 31);
    const statusMeta = STATUS_META[p.status];
    const isMe = p.userId === localUserId;

    // Nameplate
    ctx.font = 'bold 11px ui-sans-serif, system-ui, sans-serif';
    const nameText = p.displayName + (isMe ? ' (You)' : '');
    const nameW = ctx.measureText(nameText).width;
    const pillW = nameW + 20;
    const pillX = Math.round(headScreen.sx - pillW / 2);
    const pillY = Math.round(headScreen.sy - 18);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.fillRect(pillX, pillY, pillW, 18);
    ctx.strokeStyle = p.avatar.nameplateColor || '#38bdf8';
    ctx.lineWidth = 1;
    ctx.strokeRect(pillX + 0.5, pillY + 0.5, pillW - 1, 17);

    // Status dot
    ctx.fillStyle = statusMeta.dotColor;
    ctx.beginPath();
    ctx.arc(pillX + 8, pillY + 9, 3.2, 0, Math.PI * 2);
    ctx.fill();

    // Name text
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(nameText, pillX + 14, pillY + 9.5);

    // Custom status sub-pill
    if (p.customStatus) {
      ctx.font = '10px ui-sans-serif, system-ui, sans-serif';
      const subText = p.customStatus.slice(0, 26);
      const subW = ctx.measureText(subText).width + 10;
      const sx = Math.round(headScreen.sx - subW / 2);
      const sy = pillY - 15;
      ctx.fillStyle = 'rgba(30, 41, 59, 0.88)';
      ctx.fillRect(sx, sy, subW, 14);
      ctx.textAlign = 'center';
      ctx.fillStyle = statusMeta.textColor;
      ctx.fillText(subText, headScreen.sx, sy + 7.5);
    }

    // Active emote pop
    if (p.activeEmote) {
      const emote = EMOTE_META[p.activeEmote];
      if (emote) {
        const ey = pillY - (p.customStatus ? 30 : 16) + Math.sin(now * 0.01) * 2;
        ctx.font = '16px ui-sans-serif, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(emote.icon, headScreen.sx, ey);
      }
    }

    // Floating speech bubble
    if (p.speechText) {
      ctx.font = '11px ui-sans-serif, system-ui, sans-serif';
      const msg = p.speechText.length > 52 ? `${p.speechText.slice(0, 49)}...` : p.speechText;
      const bw = Math.min(220, ctx.measureText(msg).width + 18);
      const bx = Math.round(headScreen.sx - bw / 2);
      const by = pillY - (p.customStatus ? 44 : 30);

      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(bx, by, bw, 22);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, 21);

      // Tail
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(headScreen.sx - 3, by + 21, 6, 4);

      ctx.textAlign = 'center';
      ctx.fillStyle = '#0f172a';
      ctx.fillText(msg, headScreen.sx, by + 11.5);
    }
  }

  // [E] Interact prompt
  if (nearestPrompt && !editorPreview?.active) {
    const { item, label } = nearestPrompt;
    const pos = toScreen((item.x + item.w / 2) * TILE_SIZE, item.y * TILE_SIZE - 10);
    const text = `[E] ${label}`;
    ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    const w = ctx.measureText(text).width + 14;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.fillRect(pos.sx - w / 2, pos.sy - 10, w, 20);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 1;
    ctx.strokeRect(pos.sx - w / 2 + 0.5, pos.sy - 9.5, w - 1, 19);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fef08a';
    ctx.fillText(text, pos.sx, pos.sy + 0.5);
  }

  ctx.restore();
}
