import React, { useEffect, useRef, useState } from 'react';
import { STATUS_META, type UserStatus } from '../types/avatar';
import type { ChatMessage, PresenceState } from '../types/realtime';
import { IconChat, IconUsers } from './PixelIcons';

interface RightSidebarProps {
  open: boolean;
  onToggleOpen: () => void;
  peers: PresenceState[];
  localUserId: string;
  chatMessages: ChatMessage[];
  onSendChat: (text: string) => void;
  onFocusPlayer: (player: PresenceState) => void;
  onSignOut: () => void;
  mode: 'demo' | 'supabase';
}

export const RightSidebar: React.FC<RightSidebarProps> = ({
  open,
  onToggleOpen,
  peers,
  localUserId,
  chatMessages,
  onSendChat,
  onFocusPlayer,
  onSignOut,
  mode,
}) => {
  const [tab, setTab] = useState<'team' | 'chat'>('team');
  const [draft, setDraft] = useState('');
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (tab === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chatMessages.length, tab]);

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

  const submitChat = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    onSendChat(trimmed);
    setDraft('');
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={onToggleOpen}
        className="fixed top-3 right-3 z-30 bg-[#161b26]/95 border border-slate-700 hover:border-amber-400 text-slate-200 px-3 py-2 rounded shadow-lg flex items-center gap-2 text-xs font-pixel cursor-pointer"
        title="Expand Team Sidebar"
      >
        <IconUsers className="w-4 h-4 text-amber-300" />
        <span>{peers.length} ONLINE</span>
      </button>
    );
  }

  return (
    <aside className="w-80 h-full bg-[#151923] border-l border-slate-800 flex flex-col shrink-0 z-20">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-800 bg-[#1a202e] flex items-center justify-between">
        <div>
          <div className="font-pixel text-sm font-bold text-amber-300 tracking-wide">
            VIRTUAL OFFICE
          </div>
          <div className="text-[11px] text-slate-400">
            {peers.length} {peers.length === 1 ? 'teammate' : 'teammates'} online •{' '}
            <span className="uppercase">{mode}</span>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onSignOut}
            className="text-[10px] font-pixel px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
          >
            EXIT
          </button>
          <button
            type="button"
            onClick={onToggleOpen}
            className="text-xs px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
            title="Collapse sidebar"
          >
            »
          </button>
        </div>
      </div>

      {/* Status Breakdown Strip */}
      <div className="grid grid-cols-4 gap-1.5 p-2.5 border-b border-slate-800 bg-[#12161f]">
        {(['working', 'idle', 'meeting', 'break'] as UserStatus[]).map((st) => {
          const meta = STATUS_META[st];
          return (
            <div
              key={st}
              className="bg-[#191f2d] border border-slate-800 rounded px-2 py-1.5 text-center"
            >
              <div className="font-pixel text-sm font-bold text-white">{counts[st]}</div>
              <div className="flex items-center justify-center gap-1 text-[10px] text-slate-400">
                <span
                  className="w-1.5 h-1.5 rounded-full inline-block"
                  style={{ backgroundColor: meta.dotColor }}
                />
                <span>{meta.label}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-800 bg-[#12161f]">
        <button
          type="button"
          onClick={() => setTab('team')}
          className={`flex-1 py-2 text-xs font-pixel flex items-center justify-center gap-1.5 cursor-pointer ${
            tab === 'team'
              ? 'bg-[#151923] text-amber-300 border-b-2 border-amber-400'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <IconUsers className="w-3.5 h-3.5" />
          TEAM ({peers.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('chat')}
          className={`flex-1 py-2 text-xs font-pixel flex items-center justify-center gap-1.5 cursor-pointer ${
            tab === 'chat'
              ? 'bg-[#151923] text-sky-300 border-b-2 border-sky-400'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <IconChat className="w-3.5 h-3.5" />
          CHAT ({chatMessages.length})
        </button>
      </div>

      {/* Tab Body */}
      {tab === 'team' ? (
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {peers.map((p) => {
            const meta = STATUS_META[p.status];
            const isMe = p.userId === localUserId;
            return (
              <button
                key={p.userId}
                type="button"
                onClick={() => onFocusPlayer(p)}
                className="w-full text-left bg-[#1b2130] hover:bg-[#22293b] border border-slate-800 rounded p-2.5 transition flex items-center justify-between gap-2 cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: meta.dotColor }}
                    />
                    <span className="text-xs font-semibold text-slate-100 truncate">
                      {p.displayName}
                      {isMe ? ' (You)' : ''}
                    </span>
                    {p.role === 'admin' && (
                      <span className="text-[9px] font-pixel px-1 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                        ADMIN
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate mt-0.5">
                    {p.customStatus || p.roleTitle}
                  </div>
                </div>
                <span
                  className="text-[10px] font-pixel px-1.5 py-0.5 rounded shrink-0"
                  style={{
                    backgroundColor: meta.badgeBg,
                    color: meta.textColor,
                  }}
                >
                  {meta.label}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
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
                return (
                  <div
                    key={m.id}
                    className="bg-[#1b2130] border border-slate-800/80 rounded px-2.5 py-2"
                  >
                    <div className="flex items-center justify-between gap-2 mb-0.5">
                      <span
                        className="text-[11px] font-bold truncate"
                        style={{ color: m.authorColor || '#38bdf8' }}
                      >
                        {m.authorName}
                      </span>
                      <span className="text-[10px] text-slate-500">{time}</span>
                    </div>
                    <p className="text-xs text-slate-200 break-words leading-relaxed">
                      {m.text}
                    </p>
                  </div>
                );
              })
            )}
            <div ref={chatEndRef} />
          </div>

          <form
            onSubmit={submitChat}
            className="p-2.5 border-t border-slate-800 bg-[#12161f] flex gap-1.5"
          >
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={400}
              placeholder="Message office (pops bubble)..."
              className="flex-1 bg-[#1b2130] border border-slate-700 rounded px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-sky-400"
            />
            <button
              type="submit"
              className="bg-sky-500 hover:bg-sky-400 text-slate-950 font-pixel font-bold text-xs px-3 rounded cursor-pointer"
            >
              SEND
            </button>
          </form>
        </div>
      )}
    </aside>
  );
};
