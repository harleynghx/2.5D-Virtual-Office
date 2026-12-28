import React, { useEffect, useMemo, useRef, useState } from 'react';
import { STATUS_META, type UserStatus } from '../types/avatar';
import { isAdminRole, type ConnectionStatus, type UserRole } from '../types/backend';
import { TILE_SIZE, type OfficeFloor } from '../types/office';
import type { ChatMessage, PresenceState } from '../types/realtime';
import { IconChat, IconHistory, IconSearch, IconUsers } from './PixelIcons';

const PROXIMITY_NEAR_PX = 4.5 * TILE_SIZE; // 144px

const FILTER_SHORT_LABEL: Record<UserStatus, string> = {
  working: 'Work',
  idle: 'Idle',
  meeting: 'Meet',
  break: 'Break',
  dnd: 'DND',
};

const FILTER_STATUSES: UserStatus[] = ['working', 'idle', 'meeting', 'break', 'dnd'];

interface RightSidebarProps {
  open: boolean;
  onToggleOpen: () => void;
  activeTab: 'team' | 'chat';
  onChangeTab: (tab: 'team' | 'chat') => void;
  unreadChat: number;
  peers: PresenceState[];
  localUserId: string;
  localUserRole: UserRole;
  floors?: OfficeFloor[];
  defaultFloorId?: string;
  activeFloorId?: string;
  followTargetUserId?: string | null;
  onToggleFollow?: (player: PresenceState) => void;
  localPosition?: { x: number; y: number };
  chatMessages: ChatMessage[];
  onSendChat: (text: string) => void;
  onDeleteChat: (messageId: string) => void;
  onFocusPlayer: (player: PresenceState) => void;
  onChallengePlayer?: (player: PresenceState) => void;
  onOpenChangelog: () => void;
  hasUnseenChangelog?: boolean;
  onSignOut: () => void;
  mode: 'demo' | 'supabase';
  connectionStatus?: ConnectionStatus;
  onReconnect?: () => void;
}

export const RightSidebar: React.FC<RightSidebarProps> = ({
  open,
  onToggleOpen,
  activeTab,
  onChangeTab,
  unreadChat,
  peers,
  localUserId,
  localUserRole,
  floors,
  defaultFloorId,
  activeFloorId,
  followTargetUserId = null,
  onToggleFollow,
  localPosition,
  chatMessages,
  onSendChat,
  onDeleteChat,
  onFocusPlayer,
  onChallengePlayer,
  onOpenChangelog,
  hasUnseenChangelog,
  onSignOut,
  mode,
  connectionStatus = 'connected',
  onReconnect,
}) => {
  const [draft, setDraft] = useState('');
  const [statusFilter, setStatusFilter] = useState<UserStatus | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const chatListRef = useRef<HTMLDivElement | null>(null);
  const nearBottomRef = useRef(true);
  const prevChatVisibleRef = useRef(false);
  const prevLastMsgIdRef = useRef<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchFocusTimerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);
  const isMountedRef = useRef(true);

  const handleChatScroll = () => {
    const el = chatListRef.current;
    if (!el) return;
    nearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  useEffect(() => {
    const isChatVisible = activeTab === 'chat' && open;
    const justOpenedChat = isChatVisible && !prevChatVisibleRef.current;
    prevChatVisibleRef.current = isChatVisible;
    const lastMsg = chatMessages[chatMessages.length - 1];
    const lastId = lastMsg?.id ?? null;
    const isNewLastMsg = lastId !== null && lastId !== prevLastMsgIdRef.current;
    prevLastMsgIdRef.current = lastId;
    if (!isChatVisible) return;

    const sentByMe = isNewLastMsg && Boolean(lastMsg && lastMsg.userId === localUserId);
    if (justOpenedChat || sentByMe || (isNewLastMsg && nearBottomRef.current)) {
      nearBottomRef.current = true;
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages, activeTab, open, localUserId]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (searchFocusTimerRef.current !== null) {
        window.clearTimeout(searchFocusTimerRef.current);
        searchFocusTimerRef.current = null;
      }
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, []);

  const handleCopyMessage = async (msgId: string, text: string) => {
    try {
      if (!navigator.clipboard?.writeText) return;
      await navigator.clipboard.writeText(text);
      if (!isMountedRef.current) return;
      setCopiedMsgId(msgId);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopiedMsgId((prev) => (prev === msgId ? null : prev));
      }, 1500);
    } catch {
      // Clipboard unavailable or denied
    }
  };

  // `/` keyboard shortcut focuses team search when no input or dialog is focused
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/') return;
      const t = e.target;
      if (
        t instanceof HTMLElement &&
        (t.tagName === 'INPUT' ||
          t.tagName === 'TEXTAREA' ||
          t.tagName === 'SELECT' ||
          t.isContentEditable)
      ) {
        return;
      }
      if (document.querySelector('[role="dialog"]')) {
        return;
      }
      e.preventDefault();
      if (!open) onToggleOpen();
      onChangeTab('team');
      if (searchFocusTimerRef.current !== null) {
        window.clearTimeout(searchFocusTimerRef.current);
      }
      searchFocusTimerRef.current = window.setTimeout(() => {
        searchFocusTimerRef.current = null;
        searchInputRef.current?.focus();
      }, 40);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onChangeTab, onToggleOpen, open]);

  const counts: Record<UserStatus, number> = {
    working: 0,
    idle: 0,
    meeting: 0,
    break: 0,
    dnd: 0,
  };
  for (const p of peers) {
    counts[p.status] = (counts[p.status] || 0) + 1;
  }

  const floorById = useMemo(() => {
    const map = new Map<string, OfficeFloor>();
    if (floors) {
      for (const f of floors) {
        map.set(f.id, f);
      }
    }
    return map;
  }, [floors]);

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
    nearBottomRef.current = true;
    onSendChat(trimmed);
    setDraft('');
  };

  if (!open) {
    return (
      <div className="fixed top-3 right-3 z-30 flex items-center gap-2">
        <button
          type="button"
          onClick={onOpenChangelog}
          className="relative w-7 h-7 rounded-md bg-[#0b1220]/85 backdrop-blur-md border border-white/10 hover:bg-white/[0.08] hover:border-amber-400/50 text-amber-300 shadow-lg flex items-center justify-center cursor-pointer transition"
          title="Patch Notes"
          aria-label="Patch Notes"
        >
          <IconHistory className="w-3.5 h-3.5" />
          {hasUnseenChangelog && (
            <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#f5c84c] border border-[#0b1220]" />
          )}
        </button>
        <button
          type="button"
          onClick={onToggleOpen}
          className="h-8 bg-[#0b1220]/85 backdrop-blur-md border border-white/10 hover:bg-white/[0.08] hover:border-amber-400/50 text-slate-200 px-3 rounded-lg shadow-lg flex items-center gap-2 text-xs font-pixel cursor-pointer transition"
          title="Expand Team Sidebar"
        >
          <IconUsers className="w-4 h-4 text-[#f5c84c]" />
          <span>{peers.length} ONLINE</span>
          {unreadChat > 0 && (
            <span className="bg-[#f5c84c] text-[#1a1405] px-1.5 py-0.5 rounded-full text-[10px] font-bold">
              {unreadChat}
            </span>
          )}
        </button>
      </div>
    );
  }

  return (
    <aside className="w-80 h-full bg-[#0b1220]/95 backdrop-blur-md border-l border-white/10 flex flex-col shrink-0 z-20">
      {/* Header */}
      <div className="px-4 py-3 border-b border-white/10 bg-white/[0.02] flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="font-pixel text-xs font-bold text-[#f5c84c] tracking-wide whitespace-nowrap">
            VIRTUAL OFFICE
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1.5 flex-wrap">
            <span className="whitespace-nowrap">
              {peers.length} online • {mode.toUpperCase()}
            </span>
            {mode === 'supabase' && (
              <>
                <span
                  className={`w-2 h-2 rounded-full inline-block shrink-0 ${
                    connectionStatus === 'connected'
                      ? 'bg-emerald-400'
                      : connectionStatus === 'reconnecting'
                      ? 'bg-amber-400 animate-pulse'
                      : 'bg-red-400'
                  }`}
                  title={`Realtime: ${connectionStatus}`}
                />
                {connectionStatus !== 'connected' && onReconnect && (
                  <button
                    type="button"
                    onClick={onReconnect}
                    className="text-[9px] font-pixel px-1.5 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 border border-amber-400/50 cursor-pointer"
                  >
                    RECONNECT
                  </button>
                )}
              </>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onOpenChangelog}
            className="relative w-7 h-7 rounded bg-white/[0.04] hover:bg-white/[0.08] text-amber-300 border border-white/10 cursor-pointer flex items-center justify-center transition"
            title="Patch Notes"
            aria-label="Patch Notes"
          >
            <IconHistory className="w-3.5 h-3.5 shrink-0" />
            {hasUnseenChangelog && (
              <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#f5c84c] border border-[#0b1220]" />
            )}
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="h-7 text-[10px] font-pixel px-2 rounded bg-white/[0.04] hover:bg-white/[0.08] text-slate-300 border border-white/10 cursor-pointer transition"
          >
            EXIT
          </button>
          <button
            type="button"
            onClick={onToggleOpen}
            className="h-7 w-7 text-xs rounded bg-white/[0.04] hover:bg-white/[0.08] text-slate-300 border border-white/10 cursor-pointer flex items-center justify-center transition"
            title="Collapse sidebar"
            aria-label="Collapse sidebar"
          >
            »
          </button>
        </div>
      </div>

      {/* Interactive Status Filter Strip */}
      <div className="grid grid-cols-5 gap-1 p-2 border-b border-white/10 bg-[#070b13]/70">
        {FILTER_STATUSES.map((st) => {
          const meta = STATUS_META[st];
          const active = statusFilter === st;
          return (
            <button
              key={st}
              type="button"
              onClick={() => {
                setStatusFilter((prev) => (prev === st ? null : st));
                onChangeTab('team');
              }}
              aria-pressed={active}
              title={`Filter: ${meta.label}`}
              className={`rounded-md px-1 py-1.5 text-center border transition cursor-pointer min-w-0 ${
                active
                  ? 'bg-amber-400/15 border-amber-400/50'
                  : 'bg-white/[0.03] border-white/[0.08] hover:bg-white/[0.08] hover:border-white/20'
              }`}
            >
              <div className="font-pixel text-sm font-bold text-white leading-tight">
                {counts[st]}
              </div>
              <div className="flex items-center justify-center gap-0.5 text-[9px] tracking-tight text-slate-400 mt-0.5 min-w-0">
                <span
                  className="w-1.5 h-1.5 rounded-full inline-block shrink-0"
                  style={{ backgroundColor: meta.dotColor }}
                />
                <span className="truncate">{FILTER_SHORT_LABEL[st]}</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Tabs */}
      <div className="flex border-b border-white/10 bg-[#070b13]/70">
        <button
          type="button"
          onClick={() => onChangeTab('team')}
          className={`flex-1 py-2 text-xs font-pixel flex items-center justify-center gap-1.5 cursor-pointer transition ${
            activeTab === 'team'
              ? 'bg-white/[0.04] text-[#f5c84c] border-b-2 border-[#f5c84c]'
              : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.03]'
          }`}
        >
          <IconUsers className="w-3.5 h-3.5" />
          TEAM ({peers.length})
        </button>
        <button
          type="button"
          onClick={() => onChangeTab('chat')}
          className={`flex-1 py-2 text-xs font-pixel flex items-center justify-center gap-1.5 cursor-pointer transition ${
            activeTab === 'chat'
              ? 'bg-white/[0.04] text-sky-300 border-b-2 border-sky-400'
              : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.03]'
          }`}
        >
          <IconChat className="w-3.5 h-3.5" />
          CHAT ({chatMessages.length})
          {unreadChat > 0 && activeTab !== 'chat' && (
            <span className="bg-[#f5c84c] text-[#1a1405] px-1.5 rounded-full text-[9px] font-bold">
              {unreadChat}
            </span>
          )}
        </button>
      </div>

      {/* Tab Body */}
      {activeTab === 'team' ? (
        <div className="flex-1 flex flex-col min-h-0">
          {followTargetUserId && (() => {
            const followedPeer = peers.find((p) => p.userId === followTargetUserId) ?? null;
            const label = followedPeer ? followedPeer.displayName : 'Teammate';
            const stopFollow = () => {
              if (!onToggleFollow) return;
              if (followedPeer) {
                onToggleFollow(followedPeer);
              } else {
                const fallbackPeer = peers.find((p) => p.userId === localUserId);
                onToggleFollow({
                  userId: followTargetUserId,
                  displayName: label,
                  roleTitle: '',
                  role: 'member',
                  avatar: fallbackPeer?.avatar ?? ({} as PresenceState['avatar']),
                  status: 'idle',
                  customStatus: '',
                  heldItem: 'none',
                  x: 0,
                  y: 0,
                  dir: 'down',
                  sittingChairId: null,
                  activeEmote: null,
                  lastSeen: Date.now(),
                });
              }
            };
            return (
              <div className="mx-2.5 mt-2.5 px-2.5 py-1.5 rounded border border-amber-400/50 bg-amber-500/15 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="w-2 h-2 rounded-full bg-[#f5c84c] animate-pulse shrink-0" />
                  <span className="font-pixel text-[10px] text-amber-200 truncate">
                    FOLLOWING: {label}
                  </span>
                </div>
                {onToggleFollow && (
                  <button
                    type="button"
                    onClick={stopFollow}
                    className="font-pixel text-[9px] px-1.5 py-0.5 rounded bg-amber-400/25 hover:bg-amber-400/40 text-amber-100 border border-amber-400/55 shrink-0 cursor-pointer"
                  >
                    STOP
                  </button>
                )}
              </div>
            );
          })()}

          <div className="p-2.5 pb-1.5">
            <div className="relative flex items-center bg-white/[0.04] border border-white/10 rounded-md px-2.5 py-1.5 focus-within:border-sky-400/60 transition">
              <IconSearch className="w-3.5 h-3.5 text-slate-400 mr-2 shrink-0" />
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Find teammate... (/)"
                className="w-full bg-transparent text-xs text-white placeholder-slate-500 focus:outline-none"
              />
              {(searchQuery || statusFilter) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setStatusFilter(null);
                  }}
                  className="text-[10px] font-pixel text-slate-400 hover:text-white ml-1 cursor-pointer"
                >
                  CLR
                </button>
              )}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
            {filteredPeers.length === 0 ? (
              <div className="text-xs text-slate-500 text-center py-8">
                No teammates match current filter.
              </div>
            ) : (
              filteredPeers.map((p) => {
                const meta = STATUS_META[p.status];
                const isMe = p.userId === localUserId;
                const peerFloorId = p.floorId ?? defaultFloorId ?? floors?.[0]?.id ?? 'floor-1';
                const peerFloor = floorById.get(peerFloorId);
                const showFloorBadge = Boolean(floors && floors.length > 1 && peerFloor);
                const onOtherFloor = Boolean(
                  showFloorBadge && activeFloorId && peerFloorId !== activeFloorId
                );
                const sameFloor = !activeFloorId || peerFloorId === activeFloorId;
                const isNear = Boolean(
                  !isMe &&
                    localPosition &&
                    sameFloor &&
                    Math.hypot(p.x - localPosition.x, p.y - localPosition.y) <= PROXIMITY_NEAR_PX
                );
                const isFollowing = Boolean(!isMe && followTargetUserId === p.userId);
                return (
                  <button
                    key={p.userId}
                    type="button"
                    onClick={() => onFocusPlayer(p)}
                    title={
                      onOtherFloor && peerFloor
                        ? `Click to visit ${p.displayName} on ${peerFloor.shortLabel} · ${peerFloor.name}`
                        : `Focus camera on ${p.displayName}`
                    }
                    className={`w-full text-left border rounded-lg p-2 transition flex flex-col gap-1 cursor-pointer ${
                      isFollowing
                        ? 'bg-amber-400/10 hover:bg-amber-400/15 border-amber-400/50'
                        : onOtherFloor
                        ? 'bg-white/[0.02] hover:bg-white/[0.05] border-amber-400/25'
                        : 'bg-white/[0.02] hover:bg-white/[0.05] border-white/[0.07]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 w-full">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: meta.dotColor }}
                        />
                        <span className="text-xs font-semibold text-slate-100 truncate">
                          {p.displayName}
                          {isMe ? ' (You)' : ''}
                        </span>
                        {p.role === 'owner' && (
                          <span className="text-[9px] font-pixel px-1 py-0.5 rounded bg-white/[0.06] text-slate-300 border border-white/10 shrink-0">
                            OWNER
                          </span>
                        )}
                        {p.role === 'admin' && (
                          <span className="text-[9px] font-pixel px-1 py-0.5 rounded bg-white/[0.06] text-slate-300 border border-white/10 shrink-0">
                            ADMIN
                          </span>
                        )}
                        {isNear && (
                          <span
                            className="text-[9px] font-pixel px-1 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/50 shrink-0"
                            title="Nearby (within 4.5 tiles)"
                          >
                            NEAR
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {showFloorBadge && peerFloor && (
                          <span
                            className={`text-[9px] font-pixel px-1 py-0.5 rounded border shrink-0 ${
                              onOtherFloor
                                ? 'bg-amber-500/20 text-amber-200 border-amber-400/55'
                                : 'bg-white/[0.06] text-slate-400 border-white/10'
                            }`}
                            title={
                              onOtherFloor
                                ? `${peerFloor.shortLabel} · ${peerFloor.name} (click to visit)`
                                : `${peerFloor.shortLabel} · ${peerFloor.name}`
                            }
                          >
                            {peerFloor.shortLabel}
                          </span>
                        )}
                        <span
                          className="text-[10px] font-pixel px-1.5 py-0.5 rounded bg-white/[0.06] text-slate-300 border border-white/10 shrink-0"
                        >
                          {meta.label}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 w-full">
                      <div className="text-[11px] text-slate-400 truncate min-w-0">
                        {p.customStatus || p.roleTitle}
                      </div>
                      {!isMe && (onToggleFollow || onChallengePlayer) && (
                        <div className="flex items-center gap-1 shrink-0">
                          {onToggleFollow && (
                            <span
                              role="button"
                              tabIndex={0}
                              onClick={(e) => {
                                e.stopPropagation();
                                onToggleFollow(p);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.stopPropagation();
                                  e.preventDefault();
                                  onToggleFollow(p);
                                }
                              }}
                              title={
                                isFollowing
                                  ? `Stop following ${p.displayName}`
                                  : `Follow ${p.displayName}`
                              }
                              className={`px-1.5 py-0.5 rounded border text-[9px] font-pixel cursor-pointer transition ${
                                isFollowing
                                  ? 'bg-[#f5c84c]/25 hover:bg-[#f5c84c]/40 border-[#f5c84c]/60 text-[#f5c84c]'
                                  : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/10 text-slate-300'
                              }`}
                            >
                              {isFollowing ? 'FOLLOWING' : 'FOLLOW'}
                            </span>
                          )}
                          {onChallengePlayer && (
                            <span
                              role="button"
                              tabIndex={0}
                              onClick={(e) => {
                                e.stopPropagation();
                                onChallengePlayer(p);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.stopPropagation();
                                  e.preventDefault();
                                  onChallengePlayer(p);
                                }
                              }}
                              title={`Challenge ${p.displayName} to a duel`}
                              className="px-1.5 py-0.5 rounded bg-white/[0.05] hover:bg-rose-500/25 border border-white/10 hover:border-rose-400/40 text-slate-300 hover:text-rose-200 text-[10px] font-pixel cursor-pointer transition"
                            >
                              ⚔
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 flex flex-col min-h-0">
          <div
            ref={chatListRef}
            onScroll={handleChatScroll}
            className="flex-1 overflow-y-auto p-3 space-y-2.5"
          >
            {chatMessages.length === 0 ? (
              <div className="text-xs text-slate-500 text-center py-8">
                No messages yet. Say hi to your team or try <code>/dance</code>,{' '}
                <code>/coffee</code>, or <code>/status focus</code>!
              </div>
            ) : (
              chatMessages.map((m) => {
                const time = new Date(m.createdAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                });
                const canDelete = isAdminRole(localUserRole) || m.userId === localUserId;
                const isMine = m.userId === localUserId;
                return (
                  <div
                    key={m.id}
                    className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`group max-w-[90%] rounded-2xl px-3 py-2 border shadow-sm ${
                        isMine
                          ? 'rounded-br-sm bg-amber-400/15 border-amber-400/35'
                          : 'rounded-bl-sm bg-white/[0.04] border-white/10'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-0.5">
                        <span className="flex items-center gap-1.5 min-w-0">
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: m.authorColor || '#60a5fa' }}
                          />
                          <span
                            className="text-[11px] font-bold truncate"
                            style={{ color: m.authorColor || '#60a5fa' }}
                          >
                            {m.authorName}
                          </span>
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[10px] text-slate-400">{time}</span>
                          <button
                            type="button"
                            onClick={() => void handleCopyMessage(m.id, m.text)}
                            title="Copy message"
                            aria-label="Copy message"
                            className={`rounded p-0.5 leading-none transition cursor-pointer focus:outline-none focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-sky-400/60 ${
                              copiedMsgId === m.id
                                ? 'text-emerald-400 opacity-100'
                                : 'text-slate-400 hover:text-sky-300 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
                            }`}
                          >
                            {copiedMsgId === m.id ? (
                              <svg
                                className="w-3 h-3"
                                viewBox="0 0 16 16"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                aria-hidden="true"
                              >
                                <path d="M3 8.5l3 3 7-7" />
                              </svg>
                            ) : (
                              <svg
                                className="w-3 h-3"
                                viewBox="0 0 16 16"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.5"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                aria-hidden="true"
                              >
                                <rect x="5.5" y="5.5" width="7.5" height="7.5" rx="1.5" />
                                <path d="M10.5 5.5V3.75A1.25 1.25 0 0 0 9.25 2.5H3.75A1.25 1.25 0 0 0 2.5 3.75v5.5a1.25 1.25 0 0 0 1.25 1.25H5.5" />
                              </svg>
                            )}
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => onDeleteChat(m.id)}
                              title="Delete message"
                              aria-label="Delete message"
                              className="text-[11px] leading-none text-slate-400 hover:text-red-400 opacity-70 group-hover:opacity-100 cursor-pointer"
                            >
                              ×
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="text-xs text-slate-100 break-words leading-relaxed">
                        {m.text}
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
            className="p-2.5 border-t border-white/10 bg-[#070b13]/70 flex gap-1.5"
          >
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={400}
              placeholder="Message office (pops bubble)..."
              className="flex-1 bg-white/[0.04] border border-white/10 rounded-md px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-sky-400/60"
            />
            <button
              type="submit"
              className="bg-[#f5c84c] hover:bg-amber-300 text-[#1a1405] font-pixel font-bold text-xs px-3 rounded-md cursor-pointer transition"
            >
              SEND
            </button>
          </form>
        </div>
      )}
    </aside>
  );
};
