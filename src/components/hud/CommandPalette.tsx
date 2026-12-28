import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { Command } from 'cmdk';
import { EMOTE_META, STATUS_META, type EmoteId, type UserStatus } from '../../types/avatar';
import { isAdminRole, type UserRole } from '../../types/backend';
import { TILE_SIZE, type FloorLevel, type FurnitureItem, type LightingMode, type OfficeLayout } from '../../types/office';
import type { PresenceState } from '../../types/realtime';
import { MEME_SOUND_LIST, type MemeSoundId } from '../../types/soundboard';
import { KrustyKashIcon } from '../KrustyKashIcon';
import {
  IconAvatar,
  IconCube,
  IconDesk,
  IconEdit,
  IconEyeOff,
  IconFit,
  IconGolf,
  IconHelp,
  IconHistory,
  IconMoon,
  IconMusic,
  IconRespawn,
  IconSearch,
  IconShield,
  IconSoundOff,
  IconSoundOn,
  IconSun,
  IconSunset,
  IconTarget,
} from '../PixelIcons';
import { AvatarPortrait } from './AvatarPortrait';

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  peers: PresenceState[];
  layout: OfficeLayout;
  userRole: UserRole;
  hasClaimedDesk: boolean;
  lighting: LightingMode;
  lightingOverride: LightingMode | null;
  muted: boolean;
  onFocusPlayer: (player: PresenceState) => void;
  onFocusSpot: (wx: number, wy: number) => void;
  onOpenActivity: (kind: 'whiteboard' | 'jukebox' | 'ping_pong' | 'dartboard' | 'golf') => void;
  onChangeStatus: (status: UserStatus) => void;
  onTriggerEmote: (emote: EmoteId) => void;
  onTriggerSoundboard: (soundId: MemeSoundId) => void;
  onOpenAvatarEditor: () => void;
  onOpenDeskEditor: () => void;
  onRespawn: () => void;
  onSetLightingOverride: (mode: LightingMode | null) => void;
  onToggleViewMode: () => void;
  onFitOffice: () => void;
  onRecenter: () => void;
  onToggleMute: () => void;
  onToggleZenMode: () => void;
  onOpenChangelog: () => void;
  onOpenHelp: () => void;
  onToggleAdminEditor: () => void;
  onOpenRoleManager: () => void;
  onOpenKrustyKashConfig: () => void;
  onGoToFloor?: (floor: FloorLevel) => void;
}

const SPOT_TYPES: Array<{ type: FurnitureItem['type']; label: string }> = [
  { type: 'coffee_machine', label: 'Coffee Machine' },
  { type: 'vending_machine', label: 'Vending Machine' },
  { type: 'water_cooler', label: 'Water Cooler' },
  { type: 'atrium_tree', label: 'Atrium Tree Bench' },
  { type: 'sofa', label: 'Lounge Sofa' },
];

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onOpenChange,
  peers,
  layout,
  userRole,
  hasClaimedDesk,
  lighting,
  lightingOverride,
  muted,
  onFocusPlayer,
  onFocusSpot,
  onOpenActivity,
  onChangeStatus,
  onTriggerEmote,
  onTriggerSoundboard,
  onOpenAvatarEditor,
  onOpenDeskEditor,
  onRespawn,
  onSetLightingOverride,
  onToggleViewMode,
  onFitOffice,
  onRecenter,
  onToggleMute,
  onToggleZenMode,
  onOpenChangelog,
  onOpenHelp,
  onToggleAdminEditor,
  onOpenRoleManager,
  onOpenKrustyKashConfig,
  onGoToFloor,
}) => {
  const isAdmin = isAdminRole(userRole);

  const run = (fn: () => void) => {
    onOpenChange(false);
    fn();
  };

  const spots = SPOT_TYPES.flatMap((spec) => {
    const match = layout.furniture.find((f) => f.type === spec.type);
    if (!match) return [];
    return [
      {
        id: match.id,
        label: spec.label,
        wx: (match.x + match.w / 2) * TILE_SIZE,
        wy: (match.y + match.h / 2) * TILE_SIZE,
      },
    ];
  });

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[2px]" />
        <Dialog.Content
          data-hud-modal="true"
          className="fixed top-[12%] left-1/2 -translate-x-1/2 z-50 w-[min(36rem,calc(100vw-2rem))] hud-glass-strong rounded-xl overflow-hidden focus:outline-none"
        >
          <Dialog.Title className="sr-only">Office Command Palette</Dialog.Title>
          <Dialog.Description className="sr-only">
            Jump to teammates, open activities, change status, play meme soundboard SFX, trigger emotes, or run office commands.
          </Dialog.Description>

          <Command label="Command Palette" className="flex flex-col">
            <div className="flex items-center gap-2.5 px-4 py-3.5 border-b border-white/10">
              <IconSearch className="w-4 h-4 text-slate-400 shrink-0" />
              <Command.Input
                autoFocus
                placeholder="Jump to teammate, spot, emote, meme SFX, or action..."
                className="flex-1 bg-transparent text-sm text-white placeholder-slate-400 focus:outline-none"
              />
              <span className="hud-kbd">ESC</span>
            </div>

            <Command.List className="max-h-[min(62vh,460px)] overflow-y-auto p-2 space-y-1">
              <Command.Empty className="py-8 text-center text-xs text-slate-400">
                No matching commands.
              </Command.Empty>

              <Command.Group heading="Teammates">
                {peers.map((p) => (
                  <Command.Item
                    key={p.userId}
                    value={`teammate ${p.displayName} ${p.roleTitle} ${p.status}`}
                    onSelect={() => run(() => onFocusPlayer(p))}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <AvatarPortrait avatar={p.avatar} name={p.displayName} size="xs" status={p.status} />
                      <span className="truncate font-semibold text-white">{p.displayName}</span>
                      <span className="text-xs text-slate-400 truncate hidden sm:inline">
                        {p.customStatus || p.roleTitle}
                      </span>
                    </span>
                    <span className="text-[11px] text-slate-400 shrink-0">Locate</span>
                  </Command.Item>
                ))}
              </Command.Group>

              <Command.Group heading="Meme Soundboard (Live)">
                {MEME_SOUND_LIST.map((s) => (
                  <Command.Item
                    key={s.id}
                    value={`meme soundboard sfx ${s.label} ${s.caption}`}
                    onSelect={() => run(() => onTriggerSoundboard(s.id))}
                  >
                    <span className="flex items-center gap-2.5">
                      <span aria-hidden="true">{s.icon}</span>
                      <span className="font-medium text-white">{s.label}</span>
                      <span className="font-pixel text-[8px]" style={{ color: s.accent }}>
                        {s.caption}
                      </span>
                    </span>
                    <span className="text-[11px] text-slate-400 shrink-0">Play</span>
                  </Command.Item>
                ))}
              </Command.Group>

              <Command.Group heading="Emotes">
                {(Object.keys(EMOTE_META) as EmoteId[]).map((id) => {
                  const em = EMOTE_META[id];
                  return (
                    <Command.Item
                      key={id}
                      value={`emote ${em.label} ${em.key}`}
                      onSelect={() => run(() => onTriggerEmote(id))}
                    >
                      <span className="flex items-center gap-2.5">
                        <span aria-hidden="true">{em.icon}</span>
                        <span>{em.label}</span>
                      </span>
                      <span className="hud-kbd">{em.key}</span>
                    </Command.Item>
                  );
                })}
              </Command.Group>

              <Command.Group heading="Activities & Spots">
                {hasClaimedDesk && (
                  <Command.Item value="my desk customize workstation" onSelect={() => run(onOpenDeskEditor)}>
                    <span className="flex items-center gap-2">
                      <IconDesk className="w-4 h-4 text-[var(--hud-accent)]" />
                      <span>My Desk Editor</span>
                    </span>
                    <span className="text-[11px] text-slate-400">Open</span>
                  </Command.Item>
                )}
                <Command.Item value="whiteboard draw sticky notes" onSelect={() => run(() => onOpenActivity('whiteboard'))}>
                  <span className="flex items-center gap-2">
                    <IconEdit className="w-4 h-4 text-sky-300" />
                    <span>Shared Whiteboard</span>
                  </span>
                  <span className="text-[11px] text-slate-400">Open</span>
                </Command.Item>
                <Command.Item value="jukebox lofi music audio" onSelect={() => run(() => onOpenActivity('jukebox'))}>
                  <span className="flex items-center gap-2">
                    <IconMusic className="w-4 h-4 text-pink-300" />
                    <span>Lo-fi Jukebox</span>
                  </span>
                  <span className="text-[11px] text-slate-400">Open</span>
                </Command.Item>
                <Command.Item value="ping pong table tennis game" onSelect={() => run(() => onOpenActivity('ping_pong'))}>
                  <span>Ping-Pong Rally</span>
                  <span className="text-[11px] text-slate-400">Play</span>
                </Command.Item>
                <Command.Item value="dartboard darts high score game" onSelect={() => run(() => onOpenActivity('dartboard'))}>
                  <span>Dartboard</span>
                  <span className="text-[11px] text-slate-400">Play</span>
                </Command.Item>
                <Command.Item value="golf mini golf sunny links 3d chaos multiplayer" onSelect={() => run(() => onOpenActivity('golf'))}>
                  <span className="flex items-center gap-2">
                    <IconGolf className="w-4 h-4" />
                    <span>Sunny Links 3D Mini-Golf (1st-Person Chaos)</span>
                  </span>
                  <span className="text-[11px] text-emerald-300">Play</span>
                </Command.Item>
                {spots.map((s) => (
                  <Command.Item
                    key={s.id}
                    value={`spot walk locate ${s.label}`}
                    onSelect={() => run(() => onFocusSpot(s.wx, s.wy))}
                  >
                    <span>{s.label}</span>
                    <span className="text-[11px] text-slate-400">Focus</span>
                  </Command.Item>
                ))}
              </Command.Group>

              <Command.Group heading="Set Status">
                {(Object.keys(STATUS_META) as UserStatus[]).map((st) => {
                  const meta = STATUS_META[st];
                  return (
                    <Command.Item
                      key={st}
                      value={`status ${meta.label}`}
                      onSelect={() => run(() => onChangeStatus(st))}
                    >
                      <span className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full"
                          style={{ backgroundColor: meta.dotColor }}
                          aria-hidden="true"
                        />
                        <span>Set Status: {meta.label}</span>
                      </span>
                    </Command.Item>
                  );
                })}
              </Command.Group>

              <Command.Group heading="Global Time & Lighting">
                <Command.Item
                  value="global time sync auto lighting reset"
                  onSelect={() => run(() => onSetLightingOverride(null))}
                >
                  <span className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-emerald-400" aria-hidden="true" />
                    <span>Sync Lighting to Global 30-Min Clock</span>
                  </span>
                  <span className="text-[10px] font-pixel text-emerald-300">
                    {lightingOverride === null ? 'ON' : 'AUTO'}
                  </span>
                </Command.Item>
                <Command.Item value="preview day lighting" onSelect={() => run(() => onSetLightingOverride('day'))}>
                  <span className="flex items-center gap-2">
                    <IconSun className="w-4 h-4 text-amber-300" />
                    <span>Preview Day Lighting (Local)</span>
                  </span>
                  <span className="text-[10px] text-slate-400">{lighting === 'day' ? 'Current' : ''}</span>
                </Command.Item>
                <Command.Item value="preview evening lighting" onSelect={() => run(() => onSetLightingOverride('evening'))}>
                  <span className="flex items-center gap-2">
                    <IconSunset className="w-4 h-4 text-orange-400" />
                    <span>Preview Evening Lighting (Local)</span>
                  </span>
                </Command.Item>
                <Command.Item value="preview night lighting" onSelect={() => run(() => onSetLightingOverride('night'))}>
                  <span className="flex items-center gap-2">
                    <IconMoon className="w-4 h-4 text-sky-300" />
                    <span>Preview Night Lighting (Local)</span>
                  </span>
                </Command.Item>
              </Command.Group>

              <Command.Group heading="Office & View">
                {layout.lowerFloor && onGoToFloor && (
                  <>
                    <Command.Item
                      value="floor 2 2f main hq upper mezzanine go up stairs"
                      onSelect={() => run(() => onGoToFloor(1))}
                    >
                      <span className="flex items-center gap-2">
                        <span className="font-pixel text-[9px] px-1.5 py-0.5 rounded bg-[var(--hud-accent-soft)] text-[var(--hud-accent)]">
                          2F
                        </span>
                        <span>Walk Up to 2nd Floor (Main HQ)</span>
                      </span>
                    </Command.Item>
                    <Command.Item
                      value="floor 1 1f atrium downstairs lounge cafe go down stairs"
                      onSelect={() => run(() => onGoToFloor(0))}
                    >
                      <span className="flex items-center gap-2">
                        <span className="font-pixel text-[9px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300">
                          1F
                        </span>
                        <span>Walk Down to 1st Floor (Atrium)</span>
                      </span>
                    </Command.Item>
                  </>
                )}
                <Command.Item value="avatar editor customize appearance" onSelect={() => run(onOpenAvatarEditor)}>
                  <span className="flex items-center gap-2">
                    <IconAvatar className="w-4 h-4 text-sky-300" />
                    <span>Avatar Studio</span>
                  </span>
                </Command.Item>
                <Command.Item value="respawn unstuck spawn point" onSelect={() => run(onRespawn)}>
                  <span className="flex items-center gap-2">
                    <IconRespawn className="w-4 h-4 text-emerald-300" />
                    <span>Respawn at Spawn Point</span>
                  </span>
                </Command.Item>
                <Command.Item value="toggle view 2d 2.5d camera rotate" onSelect={() => run(onToggleViewMode)}>
                  <span className="flex items-center gap-2">
                    <IconCube className="w-4 h-4" />
                    <span>Toggle 2D / 2.5D View</span>
                  </span>
                  <span className="hud-kbd">V</span>
                </Command.Item>
                <Command.Item value="fit whole office zoom reset" onSelect={() => run(onFitOffice)}>
                  <span className="flex items-center gap-2">
                    <IconFit className="w-4 h-4" />
                    <span>Fit Whole Office</span>
                  </span>
                  <span className="hud-kbd">0</span>
                </Command.Item>
                <Command.Item value="center recenter on me avatar" onSelect={() => run(onRecenter)}>
                  <span className="flex items-center gap-2">
                    <IconTarget className="w-4 h-4 text-sky-300" />
                    <span>Center on My Avatar</span>
                  </span>
                </Command.Item>
                <Command.Item value="mute unmute sound audio" onSelect={() => run(onToggleMute)}>
                  <span className="flex items-center gap-2">
                    {muted ? (
                      <IconSoundOn className="w-4 h-4 text-emerald-300" />
                    ) : (
                      <IconSoundOff className="w-4 h-4 text-rose-400" />
                    )}
                    <span>{muted ? 'Unmute Audio' : 'Mute Audio'}</span>
                  </span>
                </Command.Item>
                <Command.Item value="zen focus mode hide hud" onSelect={() => run(onToggleZenMode)}>
                  <span className="flex items-center gap-2">
                    <IconEyeOff className="w-4 h-4" />
                    <span>Toggle Zen Mode</span>
                  </span>
                  <span className="hud-kbd">H</span>
                </Command.Item>
                <Command.Item value="patch notes changelog updates" onSelect={() => run(onOpenChangelog)}>
                  <span className="flex items-center gap-2">
                    <IconHistory className="w-4 h-4 text-[var(--hud-accent)]" />
                    <span>Patch Notes</span>
                  </span>
                </Command.Item>
                <Command.Item value="shortcuts help controls keys" onSelect={() => run(onOpenHelp)}>
                  <span className="flex items-center gap-2">
                    <IconHelp className="w-4 h-4" />
                    <span>Keyboard Shortcuts</span>
                  </span>
                  <span className="hud-kbd">?</span>
                </Command.Item>
                {isAdmin && (
                  <>
                    <Command.Item value="admin map editor studio layout" onSelect={() => run(onToggleAdminEditor)}>
                      <span className="flex items-center gap-2">
                        <IconEdit className="w-4 h-4 text-[var(--hud-accent)]" />
                        <span>Open Map Editor Studio</span>
                      </span>
                    </Command.Item>
                    <Command.Item value="admin owner roles permissions skins invite" onSelect={() => run(onOpenRoleManager)}>
                      <span className="flex items-center gap-2">
                        <IconShield className="w-4 h-4 text-amber-300" />
                        <span>Roles &amp; Access Control</span>
                      </span>
                    </Command.Item>
                    <Command.Item value="admin krusty kash currency reward multiplier config" onSelect={() => run(onOpenKrustyKashConfig)}>
                      <span className="flex items-center gap-2">
                        <KrustyKashIcon className="w-4 h-3 shrink-0" />
                        <span>Krusty Kash Earning &amp; Multiplier Config</span>
                      </span>
                    </Command.Item>
                  </>
                )}
              </Command.Group>
            </Command.List>
          </Command>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
