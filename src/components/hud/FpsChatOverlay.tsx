import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, m } from 'motion/react';
import type { ChatMessage } from '../../types/realtime';
import { IconChat, IconSend } from '../PixelIcons';

interface FpsChatOverlayProps {
  open: boolean;
  chatMessages: ChatMessage[];
  localUserId: string;
  showLogButton?: boolean;
  onSendChat: (text: string) => void;
  onClose: () => void;
  onOpenChatHistory?: () => void;
}

function formatChatTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const FpsChatOverlay: React.FC<FpsChatOverlayProps> = ({
  open,
  chatMessages,
  localUserId,
  showLogButton = false,
  onSendChat,
  onClose,
  onOpenChatHistory,
}) => {
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const historyEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    try {
      if (document.pointerLockElement) {
        document.exitPointerLock?.();
      }
    } catch {
      /* ignore */
    }
    const id = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(id);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    historyEndRef.current?.scrollIntoView({ behavior: 'auto' });
  }, [open, chatMessages.length]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) {
      onClose();
      return;
    }
    onSendChat(trimmed);
    setDraft('');
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <m.div
          key="global-fps-chat"
          initial={{ opacity: 0, y: 12, scale: 0.97 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 10, scale: 0.97 }}
          transition={{ type: 'spring', stiffness: 460, damping: 32 }}
          className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[70] w-[min(32rem,calc(100vw-2rem))] bg-[#060911]/45 backdrop-blur-sm border border-white/10 rounded-xl shadow-xl overflow-hidden flex flex-col"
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
              {showLogButton && onOpenChatHistory && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenChatHistory();
                  }}
                  className="text-[9px] font-pixel px-2 py-1 rounded-md bg-white/[0.08] hover:bg-white/[0.16] text-slate-100 cursor-pointer shrink-0 transition"
                  title="Open full chat drawer"
                >
                  LOG
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="hud-kbd text-[9px] cursor-pointer hover:text-white"
                title="Close chat (Esc)"
              >
                ESC
              </button>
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
            onSubmit={handleSubmit}
            className="border-t border-white/10 bg-black/25 px-2.5 py-2 flex items-center gap-2"
          >
            <span className="font-pixel text-[9px] text-[var(--hud-accent)] bg-[var(--hud-accent-soft)] border border-[var(--hud-border-strong)] px-1.5 py-1 rounded shrink-0">
              [ALL]
            </span>
            <input
              ref={inputRef}
              type="text"
              maxLength={400}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  e.stopPropagation();
                  onClose();
                  return;
                }
                if (e.key !== 'Enter' && !e.ctrlKey && !e.metaKey && !e.altKey) {
                  e.stopPropagation();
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
  );
};
