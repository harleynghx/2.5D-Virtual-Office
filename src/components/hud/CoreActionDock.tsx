import React, { useEffect, useRef, useState } from 'react';
import * as Tooltip from '@radix-ui/react-tooltip';
import { AnimatePresence, m } from 'motion/react';
import { isAdminRole, type UserRole } from '../../types/backend';
import type { ChatMessage } from '../../types/realtime';
import { KrustyKashIcon } from '../KrustyKashIcon';
import {
  IconAvatar,
  IconChat,
  IconCommand,
  IconDesk,
  IconEdit,
  IconGolf,
  IconRespawn,
  IconSend,
  IconShield,
  IconSmile,
} from '../PixelIcons';

interface CoreActionDockProps {
  quickChatOpen: boolean;
  onToggleQuickChat: () => void;
  onCloseQuickChat: () => void;
  onSendChat: (text: string) => void;
  onOpenChatHistory: () => void;
  unreadChat: number;
  chatMessages: ChatMessage[];
  localUserId: string;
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

function formatChatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const CoreActionDock: React.FC<CoreActionDockProps> = ({
  quickChatOpen,
  onToggleQuickChat,
  onCloseQuickChat,
  onSendChat,
  onOpenChatHistory,
  unreadChat,
  chatMessages,
  localUserId,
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
  const [quickDraft, setQuickDraft] = useState('');
  const quickInputRef = useRef<HTMLInputElement | null>(null);
  const historyEndRef = useRef<HTMLDivElement | null>(null);
  const isAdmin = isAdminRole(userRole);

  useEffect(() => {
    if (quickChatOpen) {
      const id = window.setTimeout(() => quickInputRef.current?.focus(), 20);
      return () => window.clearTimeout(id);
    }
    return undefined;
  }, [quickChatOpen]);

  useEffect(() => {
    if (!quickChatOpen) return;
    historyEndRef.current?.scrollIntoView({ behavior: 'auto' });
  }, [quickChatOpen, chatMessages.length]);

  const submitQuickChat = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickDraft.trim();
    if (!trimmed) {
      onCloseQuickChat();
      return;
    }
    onSendChat(trimmed);
    setQuickDraft('');
    onCloseQuickChat();
  };

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-2.5">
      {/* Classic FPS-style Chat Console with Scrollable History ("Enter") */}
      <AnimatePresence>
        {quickChatOpen && (
          <m.div
            key="quick-chat"
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 460, damping: 32 }}
            className="w-[min(32rem,calc(100vw-2rem))] bg-[#060911]/45 backdrop-blur-sm border border-white/10 rounded-xl shadow-xl overflow-hidden flex flex-col"
          >
            {/* Header */}
            <div className="px-3 py-1 border-b border-white/10 bg-white/[0.02] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <IconChat className="w-3.5 h-3.5 text-[var(--hud-accent)] shrink-0" />
                <span className="font-pixel text-[9px] text-[var(--hud-accent)] tracking-wider drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                  ALL CHAT
                </span>
                <span className="font-mono text-[10px] text-slate-300/80 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]">
                  {chatMessages.length}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onCloseQuickChat();
                    onOpenChatHistory();
                  }}
                  className="text-[9px] font-pixel px-2 py-1 rounded-md bg-white/[0.08] hover:bg-white/[0.16] text-slate-100 cursor-pointer shrink-0 transition"
                  title="Open full chat drawer"
                >
                  LOG
                </button>
                <span className="hud-kbd text-[9px]">ESC</span>
              </div>
            </div>

            {/* Scrollable History Feed */}
            <div className="max-h-[210px] overflow-y-auto px-3 py-2 space-y-1 font-mono text-[12px] leading-snug">
              {chatMessages.length === 0 ? (
                <p className="text-slate-200/80 text-[11px] py-3 text-center drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                  No messages yet — say hi to the office!
                </p>
              ) : (
                chatMessages.slice(-50).map((msg) => {
                  const time = formatChatTime(msg.createdAt);
                  const isMe = msg.userId === localUserId;
                  return (
                    <div
                      key={msg.id}
                      className="break-words drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]"
                    >
                      {time && (
                        <span className="text-[10px] text-slate-300/75 mr-1.5 select-none">
                          [{time}]
                        </span>
                      )}
                      <span
                        className="font-semibold"
                        style={{ color: msg.authorColor || '#f5c84c' }}
                      >
                        {msg.authorName}
                        {isMe ? ' (you)' : ''}
                      </span>
                      <span className="text-slate-300/80">: </span>
                      <span className="text-white">{msg.text}</span>
                    </div>
                  );
                })
              )}
              <div ref={historyEndRef} />
            </div>

            {/* FPS Input Row */}
            <form
              onSubmit={submitQuickChat}
              className="border-t border-white/10 bg-black/25 px-2.5 py-2 flex items-center gap-2"
            >
              <span className="font-pixel text-[9px] text-[var(--hud-accent)] bg-[var(--hud-accent-soft)] border border-[var(--hud-border-strong)] px-1.5 py-1 rounded shrink-0">
                [ALL]
              </span>
              <input
                ref={quickInputRef}
                type="text"
                maxLength={400}
                value={quickDraft}
                onChange={(e) => setQuickDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    onCloseQuickChat();
                  }
                }}
                placeholder="Type message... (/dance, /coffee, /status)"
                aria-label="Chat message"
                className="flex-1 bg-transparent font-mono text-[12px] text-white placeholder-slate-200/70 focus:outline-none min-w-0 drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
              />
              <button
                type="submit"
                aria-label="Send message"
                className="w-8 h-8 rounded-lg flex items-center justify-center cursor-pointer shrink-0 transition"
                style={{
                  backgroundColor: 'var(--hud-accent)',
                  color: 'var(--hud-accent-ink)',
                }}
              >
                <IconSend className="w-3.5 h-3.5" />
              </button>
            </form>
          </m.div>
        )}
      </AnimatePresence>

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
