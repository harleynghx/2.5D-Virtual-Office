import React from 'react';
import * as Tooltip from '@radix-ui/react-tooltip';
import { isAdminRole, type UserRole } from '../../types/backend';
import { KrustyKashIcon } from '../KrustyKashIcon';
import {
  IconAvatar,
  IconChat,
  IconCommand,
  IconDesk,
  IconEdit,
  IconGolf,
  IconRespawn,
  IconShield,
  IconSmile,
} from '../PixelIcons';

interface CoreActionDockProps {
  quickChatOpen: boolean;
  onToggleQuickChat: () => void;
  onOpenChatHistory: () => void;
  unreadChat: number;
  emoteWheelOpen: boolean;
  onToggleEmoteWheel: () => void;
  onOpenCommand: () => void;
  userRole: UserRole;
  hasClaimedDesk: boolean;
  adminEditMode: boolean;
  onOpenAvatarEditor: () => void;
  onOpenDeskEditor: () => void;
  onOpenGolf: () => void;
  hasOpenGolfRoom: boolean;
  onRespawn: () => void;
  onToggleAdminEditor: () => void;
  onOpenRoleManager: () => void;
  onOpenKrustyKashConfig: () => void;
}

export const CoreActionDock: React.FC<CoreActionDockProps> = ({
  quickChatOpen,
  onToggleQuickChat,
  onOpenChatHistory,
  unreadChat,
  emoteWheelOpen,
  onToggleEmoteWheel,
  onOpenCommand,
  userRole,
  hasClaimedDesk,
  adminEditMode,
  onOpenAvatarEditor,
  onOpenDeskEditor,
  onOpenGolf,
  hasOpenGolfRoom,
  onRespawn,
  onToggleAdminEditor,
  onOpenRoleManager,
  onOpenKrustyKashConfig,
}) => {
  const isAdmin = isAdminRole(userRole);

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-2.5">

      {/* Expanded primary floating dock — high-value controls surfaced directly outside */}
      <nav
        className="hud-glass h-14 rounded-xl px-1.5 flex items-center gap-0.5 max-w-[calc(100vw-1rem)] overflow-x-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
        aria-label="Primary actions"
      >
        {/* 1. Quick-Chat */}
        <Tooltip.Root>
          <Tooltip.Trigger asChild>
            <button
              type="button"
              onClick={(e) => {
                if (e.shiftKey) onOpenChatHistory();
                else onToggleQuickChat();
              }}
              aria-label="Chat (Enter)"
              aria-pressed={quickChatOpen}
              className={`relative hud-focus-ring h-10 px-2.5 rounded-lg flex items-center gap-1.5 text-[13px] font-semibold cursor-pointer transition shrink-0 ${
                quickChatOpen
                  ? 'bg-[var(--hud-accent)] text-[var(--hud-accent-ink)]'
                  : 'text-white hover:bg-white/[0.11]'
              }`}
            >
              <IconChat className="w-[18px] h-[18px] shrink-0" />
              <span className="hidden sm:inline">Chat</span>
              <span
                className={`hidden lg:inline font-mono text-[8px] leading-none px-1 py-0.5 rounded border ${
                  quickChatOpen
                    ? 'bg-black/15 border-black/25 text-[var(--hud-accent-ink)]'
                    : 'bg-white/[0.08] border-white/15 text-slate-300'
                }`}
                aria-hidden="true"
              >
                Enter
              </span>
              {unreadChat > 0 && !quickChatOpen && (
                <span
                  className="font-pixel text-[9px] font-bold px-1.5 py-0.5 rounded-md leading-none"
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
              side="top"
              sideOffset={10}
              className="hud-glass-strong z-50 rounded-lg px-2.5 py-1 text-xs text-slate-100 flex items-center gap-1.5"
            >
              <span>Chat</span>
              <span className="hud-kbd">Enter</span>
            </Tooltip.Content>
          </Tooltip.Portal>
        </Tooltip.Root>

        {/* 2. Emotes & Meme Soundboard */}
        <Tooltip.Root>
          <Tooltip.Trigger asChild>
            <button
              type="button"
              onClick={onToggleEmoteWheel}
              aria-label="Toggle emotes and meme soundboard (Tab)"
              aria-pressed={emoteWheelOpen}
              className={`hud-focus-ring h-10 px-2.5 rounded-lg flex items-center gap-1.5 text-[13px] font-semibold cursor-pointer transition shrink-0 ${
                emoteWheelOpen
                  ? 'bg-[var(--hud-accent-soft)] text-[var(--hud-accent)] ring-1 ring-[var(--hud-accent)]'
                  : 'text-white hover:bg-white/[0.11]'
              }`}
            >
              <IconSmile className="w-[18px] h-[18px] shrink-0 text-[var(--hud-accent)]" />
              <span className="hidden sm:inline">Emotes</span>
              <span
                className="hidden lg:inline hud-kbd !h-4 !min-w-0 !px-1 !text-[8px] opacity-80"
                aria-hidden="true"
              >
                Tab
              </span>
            </button>
          </Tooltip.Trigger>
          <Tooltip.Portal>
            <Tooltip.Content
              side="top"
              sideOffset={10}
              className="hud-glass-strong z-50 rounded-lg px-2.5 py-1 text-xs text-slate-100 flex items-center gap-1.5"
            >
              <span>Emotes &amp; Meme SFX</span>
              <span className="hud-kbd">Tab</span>
            </Tooltip.Content>
          </Tooltip.Portal>
        </Tooltip.Root>

        <span className="w-px h-6 bg-white/12 mx-0.5 shrink-0" aria-hidden="true" />

        {/* 3. Avatar Studio — directly outside */}
        <Tooltip.Root>
          <Tooltip.Trigger asChild>
            <button
              type="button"
              onClick={onOpenAvatarEditor}
              aria-label="Open Avatar Studio"
              className="hud-focus-ring h-10 px-2.5 rounded-lg flex items-center gap-1.5 text-[13px] font-medium text-slate-100 hover:text-white hover:bg-white/[0.11] cursor-pointer transition shrink-0"
            >
              <IconAvatar className="w-[18px] h-[18px] text-sky-300 shrink-0" />
              <span className="hidden md:inline">Avatar</span>
            </button>
          </Tooltip.Trigger>
          <Tooltip.Portal>
            <Tooltip.Content
              side="top"
              sideOffset={10}
              className="hud-glass-strong z-50 rounded-lg px-2.5 py-1 text-xs text-slate-100"
            >
              Avatar Studio
            </Tooltip.Content>
          </Tooltip.Portal>
        </Tooltip.Root>

        {/* 4. My Desk — directly outside when claimed */}
        {hasClaimedDesk && (
          <Tooltip.Root>
            <Tooltip.Trigger asChild>
              <button
                type="button"
                onClick={onOpenDeskEditor}
                aria-label="Customize my desk"
                className="hud-focus-ring h-10 px-2.5 rounded-lg flex items-center gap-1.5 text-[13px] font-medium text-[var(--hud-accent)] bg-[var(--hud-accent-soft)] hover:bg-white/[0.16] border border-[var(--hud-border-strong)] cursor-pointer transition shrink-0"
              >
                <IconDesk className="w-[18px] h-[18px] shrink-0" />
                <span className="hidden lg:inline">My Desk</span>
              </button>
            </Tooltip.Trigger>
            <Tooltip.Portal>
              <Tooltip.Content
                side="top"
                sideOffset={10}
                className="hud-glass-strong z-50 rounded-lg px-2.5 py-1 text-xs text-slate-100"
              >
                Customize My Desk
              </Tooltip.Content>
            </Tooltip.Portal>
          </Tooltip.Root>
        )}

        {/* 5. Admin / Owner controls — directly outside */}
        {isAdmin && (
          <>
            <Tooltip.Root>
              <Tooltip.Trigger asChild>
                <button
                  type="button"
                  onClick={onToggleAdminEditor}
                  aria-label="Toggle Map Editor"
                  aria-pressed={adminEditMode}
                  className={`hud-focus-ring h-10 px-2.5 rounded-lg flex items-center gap-1.5 text-[13px] font-medium cursor-pointer transition shrink-0 ${
                    adminEditMode
                      ? 'bg-[var(--hud-accent)] text-[var(--hud-accent-ink)] font-bold'
                      : 'text-slate-100 hover:text-white hover:bg-white/[0.11]'
                  }`}
                >
                  <IconEdit className="w-[18px] h-[18px] shrink-0" />
                  <span className="hidden lg:inline">Map</span>
                </button>
              </Tooltip.Trigger>
              <Tooltip.Portal>
                <Tooltip.Content
                  side="top"
                  sideOffset={10}
                  className="hud-glass-strong z-50 rounded-lg px-2.5 py-1 text-xs text-slate-100"
                >
                  Map Editor Studio
                </Tooltip.Content>
              </Tooltip.Portal>
            </Tooltip.Root>

            <Tooltip.Root>
              <Tooltip.Trigger asChild>
                <button
                  type="button"
                  onClick={onOpenRoleManager}
                  aria-label="Open Roles and Access Control"
                  className="hud-focus-ring h-10 px-2.5 rounded-lg flex items-center gap-1.5 text-[13px] font-medium text-slate-100 hover:text-white hover:bg-white/[0.11] cursor-pointer transition shrink-0"
                >
                  <IconShield className="w-[18px] h-[18px] text-amber-300 shrink-0" />
                  <span className="hidden lg:inline">Roles</span>
                </button>
              </Tooltip.Trigger>
              <Tooltip.Portal>
                <Tooltip.Content
                  side="top"
                  sideOffset={10}
                  className="hud-glass-strong z-50 rounded-lg px-2.5 py-1 text-xs text-slate-100"
                >
                  Roles &amp; Skins
                </Tooltip.Content>
              </Tooltip.Portal>
            </Tooltip.Root>

            <Tooltip.Root>
              <Tooltip.Trigger asChild>
                <button
                  type="button"
                  onClick={onOpenKrustyKashConfig}
                  aria-label="Open Krusty Kash Config"
                  className="hud-focus-ring h-10 px-2.5 rounded-lg flex items-center gap-1.5 text-[13px] font-medium text-emerald-100 hover:text-white hover:bg-emerald-500/15 cursor-pointer transition shrink-0"
                >
                  <KrustyKashIcon className="w-5 h-4 shrink-0" />
                  <span className="hidden lg:inline">Kash</span>
                </button>
              </Tooltip.Trigger>
              <Tooltip.Portal>
                <Tooltip.Content
                  side="top"
                  sideOffset={10}
                  className="hud-glass-strong z-50 rounded-lg px-2.5 py-1 text-xs text-slate-100"
                >
                  Krusty Kash Config
                </Tooltip.Content>
              </Tooltip.Portal>
            </Tooltip.Root>
          </>
        )}

        {/* 6. Sunny Links 3D Mini-Golf — directly outside */}
        <Tooltip.Root>
          <Tooltip.Trigger asChild>
            <button
              type="button"
              onClick={onOpenGolf}
              aria-label="Open Sunny Links 3D Mini-Golf"
              className="relative hud-focus-ring h-10 px-2.5 rounded-lg flex items-center gap-1.5 text-[13px] font-medium text-emerald-100 hover:text-white hover:bg-emerald-500/15 cursor-pointer transition shrink-0"
            >
              <IconGolf className="w-[18px] h-[18px] shrink-0" />
              <span className="hidden md:inline">Golf</span>
              {hasOpenGolfRoom && (
                <span
                  className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-lime-400 animate-pulse"
                  aria-label="Open golf lobby"
                />
              )}
            </button>
          </Tooltip.Trigger>
          <Tooltip.Portal>
            <Tooltip.Content
              side="top"
              sideOffset={10}
              className="hud-glass-strong z-50 rounded-lg px-2.5 py-1 text-xs text-slate-100"
            >
              Sunny Links 3D Mini-Golf
            </Tooltip.Content>
          </Tooltip.Portal>
        </Tooltip.Root>

        {/* 7. Respawn — directly outside */}
        <Tooltip.Root>
          <Tooltip.Trigger asChild>
            <button
              type="button"
              onClick={onRespawn}
              aria-label="Respawn at office spawn point"
              className="hud-focus-ring h-10 px-2.5 rounded-lg flex items-center gap-1.5 text-[13px] font-medium text-slate-100 hover:text-white hover:bg-white/[0.11] cursor-pointer transition shrink-0"
            >
              <IconRespawn className="w-[18px] h-[18px] text-emerald-300 shrink-0" />
              <span className="hidden xl:inline">Respawn</span>
            </button>
          </Tooltip.Trigger>
          <Tooltip.Portal>
            <Tooltip.Content
              side="top"
              sideOffset={10}
              className="hud-glass-strong z-50 rounded-lg px-2.5 py-1 text-xs text-slate-100"
            >
              Respawn at Spawn Point
            </Tooltip.Content>
          </Tooltip.Portal>
        </Tooltip.Root>

        <span className="w-px h-6 bg-white/12 mx-0.5 shrink-0" aria-hidden="true" />

        {/* 7. Command Palette */}
        <Tooltip.Root>
          <Tooltip.Trigger asChild>
            <button
              type="button"
              onClick={onOpenCommand}
              aria-label="Open Quick Actions (/)"
              className="hud-focus-ring h-10 px-3 rounded-lg flex items-center gap-1.5 text-[13px] font-medium text-slate-200 hover:text-white hover:bg-white/[0.11] cursor-pointer transition shrink-0"
            >
              <IconCommand className="w-4 h-4 text-[var(--hud-accent)] shrink-0" />
              <span className="hidden md:inline hud-kbd">/</span>
            </button>
          </Tooltip.Trigger>
          <Tooltip.Portal>
            <Tooltip.Content
              side="top"
              sideOffset={10}
              className="hud-glass-strong z-50 rounded-lg px-2.5 py-1 text-xs text-slate-100 flex items-center gap-1.5"
            >
              <span>Quick Actions</span>
              <span className="hud-kbd">/</span>
            </Tooltip.Content>
          </Tooltip.Portal>
        </Tooltip.Root>
      </nav>
    </div>
  );
};
