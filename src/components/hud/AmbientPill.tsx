import React from 'react';
import * as Tooltip from '@radix-ui/react-tooltip';
import type { UserRole } from '../../types/backend';
import {
  IconEyeOff,
  IconMusic,
  IconSoundOff,
  IconSoundOn,
} from '../PixelIcons';

interface AmbientPillProps {
  jukeboxPlaying: boolean;
  onOpenJukebox: () => void;
  muted: boolean;
  onToggleMute: () => void;
  onEnterZenMode: () => void;
  demoMode: boolean;
  userRole: UserRole;
  onToggleDemoRole?: () => void;
}

export const AmbientPill: React.FC<AmbientPillProps> = ({
  jukeboxPlaying,
  onOpenJukebox,
  muted,
  onToggleMute,
  onEnterZenMode,
  demoMode,
  userRole,
  onToggleDemoRole,
}) => {
  return (
    <div className="fixed bottom-4 left-4 z-30 flex items-center gap-2">
      <div className="hud-glass h-12 rounded-xl p-1.5 flex items-center gap-1">
        <Tooltip.Root>
          <Tooltip.Trigger asChild>
            <button
              type="button"
              onClick={onOpenJukebox}
              aria-label={jukeboxPlaying ? 'Lo-fi Jukebox playing' : 'Open Lo-fi Jukebox'}
              className={`hud-focus-ring h-9 px-3 rounded-lg flex items-center gap-2 cursor-pointer transition ${
                jukeboxPlaying
                  ? 'bg-[var(--hud-accent-soft)] text-[var(--hud-accent)]'
                  : 'text-slate-100 hover:bg-white/[0.1] hover:text-white'
              }`}
            >
              {jukeboxPlaying ? (
                <span className="flex items-end gap-[2px] h-3.5" aria-hidden="true">
                  <span className="hud-eq-bar" />
                  <span className="hud-eq-bar" />
                  <span className="hud-eq-bar" />
                </span>
              ) : (
                <IconMusic className="w-[18px] h-[18px]" />
              )}
              <span className="hidden sm:inline font-pixel text-[10px]">
                {jukeboxPlaying ? 'PLAYING' : 'LO-FI'}
              </span>
            </button>
          </Tooltip.Trigger>
          <Tooltip.Portal>
            <Tooltip.Content
              side="top"
              sideOffset={10}
              className="hud-glass-strong z-50 rounded-lg px-2.5 py-1 text-xs text-slate-100"
            >
              Lo-fi Jukebox
            </Tooltip.Content>
          </Tooltip.Portal>
        </Tooltip.Root>

        <Tooltip.Root>
          <Tooltip.Trigger asChild>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={muted ? 'Unmute sound' : 'Mute sound'}
              aria-pressed={muted}
              className="hud-focus-ring w-9 h-9 rounded-lg flex items-center justify-center text-slate-100 hover:bg-white/[0.1] cursor-pointer transition"
            >
              {muted ? (
                <IconSoundOff className="w-[18px] h-[18px] text-rose-400" />
              ) : (
                <IconSoundOn className="w-[18px] h-[18px] text-emerald-300" />
              )}
            </button>
          </Tooltip.Trigger>
          <Tooltip.Portal>
            <Tooltip.Content
              side="top"
              sideOffset={10}
              className="hud-glass-strong z-50 rounded-lg px-2.5 py-1 text-xs text-slate-100"
            >
              {muted ? 'Unmute Audio' : 'Mute Audio'}
            </Tooltip.Content>
          </Tooltip.Portal>
        </Tooltip.Root>

        <span className="w-px h-5 bg-white/12 mx-0.5 hidden sm:inline-block" aria-hidden="true" />

        <Tooltip.Root>
          <Tooltip.Trigger asChild>
            <button
              type="button"
              onClick={onEnterZenMode}
              aria-label="Hide HUD (Zen mode)"
              className="relative hud-focus-ring w-9 h-9 rounded-lg hidden sm:flex items-center justify-center text-slate-200 hover:bg-white/[0.1] hover:text-white cursor-pointer transition"
            >
              <IconEyeOff className="w-[18px] h-[18px]" />
              <span
                className="pointer-events-none absolute -bottom-0.5 -right-0.5 px-1 rounded bg-[#090d16]/90 border border-white/15 font-mono text-[8px] leading-tight text-slate-300"
                aria-hidden="true"
              >
                H
              </span>
            </button>
          </Tooltip.Trigger>
          <Tooltip.Portal>
            <Tooltip.Content
              side="top"
              sideOffset={10}
              className="hud-glass-strong z-50 rounded-lg px-2.5 py-1 text-xs text-slate-100 flex items-center gap-1.5"
            >
              <span>Zen Mode</span>
              <span className="hud-kbd">H</span>
            </Tooltip.Content>
          </Tooltip.Portal>
        </Tooltip.Root>
      </div>

      {demoMode && onToggleDemoRole && (
        <Tooltip.Root>
          <Tooltip.Trigger asChild>
            <button
              type="button"
              onClick={onToggleDemoRole}
              className="hud-glass hud-focus-ring hidden md:flex h-12 px-3.5 rounded-xl items-center gap-1.5 font-pixel text-[10px] text-[var(--hud-accent)] hover:border-[var(--hud-border-strong)] cursor-pointer transition"
              aria-label={`Demo role: ${userRole}. Click to cycle.`}
            >
              <span>ROLE:</span>
              <span className="text-white">{userRole.toUpperCase()}</span>
            </button>
          </Tooltip.Trigger>
          <Tooltip.Portal>
            <Tooltip.Content
              side="top"
              sideOffset={10}
              className="hud-glass-strong z-50 rounded-lg px-2.5 py-1 text-xs text-slate-100"
            >
              Cycle Demo Role (Owner / Admin / Member)
            </Tooltip.Content>
          </Tooltip.Portal>
        </Tooltip.Root>
      )}
    </div>
  );
};
