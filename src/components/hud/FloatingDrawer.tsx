import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import { useHudStore, type DrawerTab } from '../../store/hudStore';
import { STATUS_META, type UserStatus } from '../../types/avatar';
import { isAdminRole, type ConnectionStatus, type UserRole } from '../../types/backend';
import type { ChatMessage, PresenceState } from '../../types/realtime';
import { KrustyKashIcon } from '../KrustyKashIcon';
import {
  IconChat,
  IconClose,
  IconSearch,
  IconSend,
  IconSword,
  IconUsers,
} from '../PixelIcons';
import { AvatarPortrait } from './AvatarPortrait';

interface FloatingDrawerProps {
  open: boolean;
  activeTab: DrawerTab;
  unreadChat: number;
  peers: PresenceState[];
  localUserId: string;
  localUserRole: UserRole;
  chatMessages: ChatMessage[];
  mode: 'demo' | 'supabase';
  connectionStatus: ConnectionStatus;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  onChangeTab: (tab: DrawerTab) => void;
  onClose: () => void;
  onSendChat: (text: string) => void;
  onDeleteChat: (messageId: string) => void;
  onFocusPlayer: (player: PresenceState) => void;
  onChallengePlayer?: (player: PresenceState) => void;
  onReconnect: () => void;
}

const FILTER_STATUSES: Array<{ id: UserStatus; short: string }> = [
  { id: 'working', short: 'Work' },
  { id: 'idle', short: 'Idle' },
  { id: 'meeting', short: 'Meet' },
  { id: 'break', short: 'Break' },
  { id: 'dnd', short: 'DND' },
];

export const FloatingDrawer: React.FC<FloatingDrawerProps> = ({
  open,
  activeTab,
  unreadChat,
  peers,
  localUserId,
  localUserRole,
  chatMessages,
  mode,
  connectionStatus,
  searchInputRef,
  onChangeTab,
  onClose,
  onSendChat,
  onDeleteChat,
  onFocusPlayer,
  onChallengePlayer,
  onReconnect,
}) => {
  const statusFilter = useHudStore((s) => s.statusFilter);
  const searchQuery = useHudStore((s) => s.searchQuery);
  const setStatusFilter = useHudStore((s) => s.setStatusFilter);
  const setSearchQuery = useHudStore((s) => s.setSearchQuery);
  const clearTeamFilters = useHudStore((s) => s.clearTeamFilters);

  const [draft, setDraft] = useState('');
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open && activeTab === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages.length, open, activeTab]);

  const counts = useMemo(() => {
    const c: Record<UserStatus, number> = {
      working: 0,
      idle: 0,
      meeting: 0,
      break: 0,
      dnd: 0,
    };
    for (const p of peers) c[p.status] = (c[p.status] || 0) + 1;
    return c;
  }, [peers]);

  const filteredPeers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return peers.filter((p) => {
      if (statusFilter && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.displayName.toLowerCase().includes(q) ||
        p.roleTitle.toLowerCase().includes(q) ||
        p.customStatus.toLowerCase().includes(q)
      );
    });
  }, [peers, searchQuery, statusFilter]);

  const submitChat = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    onSendChat(trimmed);
    setDraft('');
  };

  return (
    <AnimatePresence>
      {open && (
        <m.aside
          key="floating-drawer"
          initial={{ opacity: 0, x: 24, scale: 0.98 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          exit={{ opacity: 0, x: 24, scale: 0.98 }}
          transition={{ type: 'spring', stiffness: 420, damping: 34 }}
          aria-label="Team and chat drawer"
          className="fixed top-20 right-4 bottom-24 z-30 w-[360px] max-w-[calc(100vw-2rem)] hud-glass-strong rounded-xl flex flex-col overflow-hidden"
        >
          {/* Header with segmented tab switcher */}
          <div className="p-3 border-b border-white/10 flex items-center gap-2 shrink-0">
            <div className="flex-1 bg-black/25 border border-white/10 rounded-lg p-1 flex items-center">
              <button
                type="button"
                onClick={() => onChangeTab('team')}
                aria-pressed={activeTab === 'team'}
                className={`flex-1 h-8 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                  activeTab === 'team'
                    ? 'bg-white/15 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <IconUsers className="w-4 h-4" />
                <span>Team ({peers.length})</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeTab('chat')}
                aria-pressed={activeTab === 'chat'}
                className={`flex-1 h-8 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                  activeTab === 'chat'
                    ? 'bg-white/15 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <IconChat className="w-4 h-4" />
                <span>Chat</span>
                {unreadChat > 0 && activeTab !== 'chat' && (
                  <span
                    className="font-pixel text-[9px] font-bold px-1.5 py-0.5 rounded-md leading-none"
                    style={{
                      backgroundColor: 'var(--hud-accent)',
                      color: 'var(--hud-accent-ink)',
                    }}
                  >
                    {unreadChat}
                  </span>
                )}
              </button>
            </div>

            {mode === 'supabase' && connectionStatus !== 'connected' && (
              <button
                type="button"
                onClick={onReconnect}
                className="font-pixel text-[9px] px-2.5 py-1.5 rounded-md bg-amber-500/20 border border-amber-400/40 text-amber-200 cursor-pointer"
                title="Reconnect realtime"
              >
                SYNC
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Close drawer"
              className="hud-focus-ring w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer transition shrink-0"
            >
              <IconClose className="w-4 h-4" />
            </button>
          </div>

          {/* Body */}
          {activeTab === 'team' ? (
            <div className="flex-1 flex flex-col min-h-0">
              {/* 5-status filter strip with labels + counts (including DND) */}
              <div className="px-3 pt-3 pb-2 grid grid-cols-5 gap-1.5 shrink-0">
                {FILTER_STATUSES.map(({ id: st, short }) => {
                  const meta = STATUS_META[st];
                  const active = statusFilter === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setStatusFilter(active ? null : st)}
                      title={`Filter: ${meta.label}`}
                      className={`hud-focus-ring py-1.5 px-1 rounded-xl border flex flex-col items-center gap-0.5 cursor-pointer transition ${
                        active
                          ? 'bg-[var(--hud-accent-soft)] border-[var(--hud-accent)] text-white'
                          : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.09]'
                      }`}
                    >
                      <span className="font-pixel text-xs font-bold text-white leading-none">
                        {counts[st]}
                      </span>
                      <span className="flex items-center gap-1 text-[10px] leading-none">
                        <span
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          style={{ backgroundColor: meta.dotColor }}
                          aria-hidden="true"
                        />
                        <span>{short}</span>
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Search input */}
              <div className="px-3 pb-2.5 shrink-0">
                <div className="relative flex items-center bg-black/25 border border-white/12 rounded-xl px-3 py-2 focus-within:border-[var(--hud-accent)] transition">
                  <IconSearch className="w-4 h-4 text-slate-400 mr-2 shrink-0" />
                  <input
                    ref={searchInputRef}
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Find teammate..."
                    aria-label="Search teammates"
                    className="w-full bg-transparent text-[13px] text-white placeholder-slate-400 focus:outline-none"
                  />
                  {!searchQuery && <span className="hud-kbd ml-1 shrink-0">/</span>}
                  {(searchQuery || statusFilter) && (
                    <button
                      type="button"
                      onClick={clearTeamFilters}
                      aria-label="Clear filters"
                      className="text-slate-400 hover:text-white ml-1 cursor-pointer"
                    >
                      <IconClose className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Teammate roster — sibling buttons (no nested interactive elements) */}
              <div className="flex-1 overflow-y-auto px-3 pb-3 space-y-2">
                {filteredPeers.length === 0 ? (
                  <div className="text-[13px] text-slate-400 text-center py-8">
                    No teammates match your filter.
                  </div>
                ) : (
                  filteredPeers.map((p) => {
                    const meta = STATUS_META[p.status];
                    const isMe = p.userId === localUserId;
                    return (
                      <div
                        key={p.userId}
                        className="flex items-center gap-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] p-2 transition"
                      >
                        <button
                          type="button"
                          onClick={() => onFocusPlayer(p)}
                          className="hud-focus-ring flex-1 min-w-0 flex items-center gap-2.5 text-left rounded-lg p-0.5 cursor-pointer"
                          title={`Locate ${p.displayName}`}
                        >
                          <AvatarPortrait
                            avatar={p.avatar}
                            name={p.displayName}
                            size="md"
                            status={p.status}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[13px] font-semibold text-white truncate">
                                {p.displayName}
                                {isMe ? ' (You)' : ''}
                              </span>
                              <span className="font-pixel text-[8px] px-1 py-0.5 rounded bg-white/10 text-slate-300 shrink-0">
                                {(p.floor ?? 1) === 1 ? '2F' : '1F'}
                              </span>
                              {p.role === 'owner' && (
                                <span className="font-pixel text-[8px] px-1.5 py-0.5 rounded bg-[var(--hud-accent-soft)] text-[var(--hud-accent)] border border-[var(--hud-border-strong)] shrink-0">
                                  OWN
                                </span>
                              )}
                              {p.role === 'admin' && (
                                <span className="font-pixel text-[8px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-400/35 shrink-0">
                                  ADM
                                </span>
                              )}
                              {(p.krustyKash ?? 0) > 0 && (
                                <span
                                  className="bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 px-1.5 py-0.5 rounded-md inline-flex items-center gap-1 text-[10px] font-bold tabular-nums shrink-0"
                                  title={`${p.krustyKash} Krusty Kash`}
                                >
                                  <KrustyKashIcon className="w-4 h-3" />
                                  <span>{p.krustyKash}</span>
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-400 truncate">
                              {p.customStatus || p.roleTitle}
                            </div>
                          </div>
                          <span
                            className="font-pixel text-[9px] px-2 py-0.5 rounded-md shrink-0"
                            style={{ backgroundColor: meta.badgeBg, color: meta.textColor }}
                          >
                            {meta.label}
                          </span>
                        </button>

                        {!isMe && onChallengePlayer && (
                          <button
                            type="button"
                            onClick={() => onChallengePlayer(p)}
                            aria-label={`Challenge ${p.displayName} to a duel`}
                            title={`Challenge ${p.displayName}`}
                            className="hud-focus-ring w-8 h-8 rounded-lg flex items-center justify-center bg-rose-500/14 hover:bg-rose-500/26 border border-rose-400/35 text-rose-300 cursor-pointer shrink-0 transition"
                          >
                            <IconSword className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              <div className="px-3.5 py-2.5 border-t border-white/10 flex items-center justify-between text-[11px] text-slate-400 shrink-0">
                <span className="uppercase font-pixel text-[9px] tracking-wider">
                  {mode} mode
                </span>
                <span>Click teammate to locate</span>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
                {chatMessages.length === 0 ? (
                  <div className="text-[13px] text-slate-400 text-center py-8 px-3 leading-relaxed">
                    No messages yet. Say hi or try <span className="hud-kbd">/dance</span>,{' '}
                    <span className="hud-kbd">/coffee</span>, or{' '}
                    <span className="hud-kbd">/status focus</span>.
                  </div>
                ) : (
                  chatMessages.map((msg) => {
                    const time = new Date(msg.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    });
                    const canDelete = isAdminRole(localUserRole) || msg.userId === localUserId;
                    const isMine = msg.userId === localUserId;
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`group max-w-[90%] rounded-xl px-3.5 py-2.5 border ${
                            isMine
                              ? 'rounded-br-sm bg-[var(--hud-accent-soft)] border-[var(--hud-border-strong)]'
                              : 'rounded-bl-sm bg-white/[0.06] border-white/10'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-0.5">
                            <span className="flex items-center gap-1.5 min-w-0">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: msg.authorColor || '#38bdf8' }}
                                aria-hidden="true"
                              />
                              <span
                                className="text-xs font-bold truncate"
                                style={{ color: msg.authorColor || '#38bdf8' }}
                              >
                                {msg.authorName}
                              </span>
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <span className="text-[10px] text-slate-400">{time}</span>
                              {canDelete && (
                                <button
                                  type="button"
                                  onClick={() => onDeleteChat(msg.id)}
                                  aria-label="Delete message"
                                  title="Delete message"
                                  className="text-slate-400 hover:text-rose-400 opacity-60 group-hover:opacity-100 cursor-pointer p-0.5"
                                >
                                  <IconClose className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </div>
                          <p className="text-[13px] text-slate-100 break-words leading-relaxed">
                            {msg.text}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={chatEndRef} />
              </div>

              <form
                onSubmit={submitChat}
                className="p-3 border-t border-white/10 flex items-center gap-2 shrink-0"
              >
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  maxLength={400}
                  placeholder="Message office..."
                  aria-label="Office chat message"
                  className="flex-1 bg-black/30 border border-white/15 rounded-lg px-3.5 py-2 text-[13px] text-white placeholder-slate-400 focus:outline-none focus:border-[var(--hud-accent)]"
                />
                <button
                  type="submit"
                  aria-label="Send message"
                  className="w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer shrink-0 transition"
                  style={{
                    backgroundColor: 'var(--hud-accent)',
                    color: 'var(--hud-accent-ink)',
                  }}
                >
                  <IconSend className="w-4 h-4" />
                </button>
              </form>
            </div>
          )}
        </m.aside>
      )}
    </AnimatePresence>
  );
};
