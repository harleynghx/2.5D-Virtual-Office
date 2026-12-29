import React from 'react';
import * as Tooltip from '@radix-ui/react-tooltip';
import type { ConnectionStatus } from '../../types/backend';
import type { PresenceState } from '../../types/realtime';
import { IconHelp, IconHistory } from '../PixelIcons';
import { AvatarPortrait } from './AvatarPortrait';

interface PresenceClusterProps {
  peers: PresenceState[];
  unreadChat: number;
  drawerOpen: boolean;
  mode: 'demo' | 'supabase';
  connectionStatus: ConnectionStatus;
  hasUnseenChangelog: boolean;
  helpOpen: boolean;
  onToggleDrawer: () => void;
  onOpenChangelog: () => void;
  onToggleHelp: () => void;
}

export const PresenceCluster: React.FC<PresenceClusterProps> = ({
  peers,
  unreadChat,
  drawerOpen,
  mode,
  connectionStatus,
  hasUnseenChangelog,
  helpOpen,
  onToggleDrawer,
  onOpenChangelog,
  onToggleHelp,
}) => {
  const stack = peers.slice(0, 4);
  const overflow = Math.max(0, peers.length - stack.length);

  const dotColor =
    mode === 'demo'
      ? 'bg-emerald-400'
      : connectionStatus === 'connected'
      ? 'bg-emerald-400'
      : connectionStatus === 'reconnecting'
      ? 'bg-amber-400 animate-pulse'
      : 'bg-rose-400';

  return (
    <div className="fixed top-4 right-4 z-30 flex items-center gap-2">
      {/* Patch Notes visible outside */}
      <button
        type="button"
        onClick={onOpenChangelog}
        aria-label="Patch Notes"
        className="relative hud-glass hud-focus-ring h-12 px-3.5 rounded-xl flex items-center gap-2 text-[13px] font-semibold text-slate-100 hover:text-white hover:border-[var(--hud-border-strong)] cursor-pointer transition whitespace-nowrap"
      >
        <IconHistory className="w-[18px] h-[18px] text-[var(--hud-accent)] shrink-0" />
        <span className="hidden md:inline">Patch Notes</span>
        {hasUnseenChangelog && (
          <span
            className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full border-2 border-[#0b101b]"
            style={{ backgroundColor: 'var(--hud-accent)' }}
            aria-hidden="true"
          />
        )}
      </button>

      {/* Controls & Shortcuts Help button */}
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <button
            type="button"
            onClick={onToggleHelp}
            aria-label="Controls and shortcuts"
            aria-pressed={helpOpen}
            className={`relative hud-glass hud-focus-ring w-12 h-12 rounded-xl flex items-center justify-center cursor-pointer transition ${
              helpOpen
                ? 'border-[var(--hud-accent)] text-[var(--hud-accent)] bg-[var(--hud-accent-soft)]'
                : 'text-slate-100 hover:text-white hover:border-[var(--hud-border-strong)]'
            }`}
          >
            <IconHelp className="w-[18px] h-[18px]" />
            <span
              className="pointer-events-none absolute bottom-1 right-1 px-1 rounded bg-[#090d16]/90 border border-white/15 font-mono text-[8px] leading-tight text-slate-300"
              aria-hidden="true"
            >
              ?
            </span>
          </button>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            side="bottom"
            sideOffset={8}
            className="hud-glass-strong z-50 rounded-lg px-2.5 py-1 text-xs text-slate-100 flex items-center gap-1.5"
          >
            <span>Shortcuts</span>
            <span className="hud-kbd">?</span>
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>

      {/* Collaborator avatar stack + explicit N ONLINE + drawer toggle */}
      <Tooltip.Root>
        <Tooltip.Trigger asChild>
          <button
            type="button"
            onClick={onToggleDrawer}
            aria-expanded={drawerOpen}
            aria-label={`Toggle team and chat drawer (${peers.length} online${
              unreadChat > 0 ? `, ${unreadChat} unread` : ''
            })`}
            className={`relative hud-glass hud-focus-ring h-12 rounded-xl pl-2 pr-4 flex items-center gap-2.5 cursor-pointer transition ${
              drawerOpen
                ? 'border-[var(--hud-accent)] bg-[var(--hud-accent-soft)]'
                : 'hover:border-[var(--hud-border-strong)]'
            }`}
          >
            <div className="flex items-center -space-x-2">
              {stack.map((p) => (
                <AvatarPortrait key={p.userId} avatar={p.avatar} name={p.displayName} size="xs" />
              ))}
              {overflow > 0 && (
                <span className="w-7 h-7 rounded-lg bg-slate-800 border border-white/20 text-[11px] font-semibold text-slate-200 flex items-center justify-center">
                  +{overflow}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <span className={`w-2.5 h-2.5 rounded-full ${dotColor}`} aria-hidden="true" />
              <span className="font-pixel text-[11px] text-white whitespace-nowrap">
                {peers.length} <span className="hidden sm:inline text-slate-300">ONLINE</span>
              </span>
              <span
                className="hidden lg:inline hud-kbd !h-4 !min-w-0 !px-1 !text-[8px] opacity-80"
                aria-hidden="true"
              >
                T
              </span>
            </div>

            {unreadChat > 0 && (
              <span
                className="font-pixel text-[10px] font-bold px-2 py-0.5 rounded-md leading-none"
                style={{
                  backgroundColor: 'var(--hud-accent)',
                  color: 'var(--hud-accent-ink)',
                }}
              >
                {unreadChat > 99 ? '99+' : unreadChat}
              </span>
            )}
          </button>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            side="bottom"
            align="end"
            sideOffset={8}
            className="hud-glass-strong z-50 rounded-lg px-2.5 py-1 text-xs text-slate-100 flex items-center gap-1.5"
          >
            <span>Team &amp; Chat</span>
            <span className="hud-kbd">T</span>
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </div>
  );
};
