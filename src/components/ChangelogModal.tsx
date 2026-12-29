import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { CHANGELOG, CURRENT_VERSION, type ChangeTag } from '../data/changelog';
import { IconClose, IconHistory } from './PixelIcons';

interface ChangelogModalProps {
  onClose: () => void;
}

const TAG_STYLE: Record<ChangeTag, string> = {
  NEW: 'bg-emerald-500/18 text-emerald-300 border-emerald-400/40',
  FIX: 'bg-rose-500/18 text-rose-300 border-rose-400/40',
  IMPROVED: 'bg-sky-500/18 text-sky-300 border-sky-400/40',
};

export const ChangelogModal: React.FC<ChangelogModalProps> = ({ onClose }) => {
  return (
    <Dialog.Root open onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[3px]" />
        <Dialog.Content
          data-hud-modal="true"
          className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-[min(44rem,calc(100vw-2rem))] max-h-[88vh] hud-glass-strong rounded-3xl overflow-hidden flex flex-col focus:outline-none text-slate-100"
        >
          {/* Header */}
          <div className="px-6 py-4 bg-white/[0.03] border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-2xl bg-[var(--hud-accent-soft)] border border-[var(--hud-border-strong)] flex items-center justify-center text-[var(--hud-accent)] shrink-0">
                <IconHistory className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Dialog.Title className="font-pixel text-sm font-bold text-[var(--hud-accent)] tracking-wide">
                    PATCH NOTES
                  </Dialog.Title>
                  <span className="text-[10px] font-pixel px-2 py-0.5 rounded-full bg-[var(--hud-accent-soft)] text-[var(--hud-accent)] border border-[var(--hud-border-strong)]">
                    {CURRENT_VERSION}
                  </span>
                </div>
                <Dialog.Description className="text-xs text-slate-400 mt-0.5 truncate">
                  Recent updates and improvements to Cozy Pixel HQ
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close patch notes"
                className="hud-focus-ring w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer transition shrink-0"
              >
                <IconClose className="w-4 h-4" />
              </button>
            </Dialog.Close>
          </div>

          {/* Releases */}
          <div className="p-6 space-y-4 overflow-y-auto">
            {CHANGELOG.map((rel, idx) => (
              <section
                key={rel.version}
                className={`rounded-2xl border p-4 space-y-3 ${
                  idx === 0
                    ? 'bg-[var(--hud-accent-soft)] border-[var(--hud-border-strong)]'
                    : 'bg-white/[0.04] border-white/10'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-pixel text-xs font-bold text-white">
                      {rel.version}
                    </span>
                    {idx === 0 && (
                      <span
                        className="text-[9px] font-pixel px-2 py-0.5 rounded-full font-bold"
                        style={{
                          backgroundColor: 'var(--hud-accent)',
                          color: 'var(--hud-accent-ink)',
                        }}
                      >
                        LATEST
                      </span>
                    )}
                    <span className="text-[13px] font-semibold text-slate-100">
                      {rel.title}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-slate-400">{rel.date}</span>
                </div>

                <ul className="space-y-2">
                  {rel.changes.map((item, cIdx) => (
                    <li key={cIdx} className="flex items-start gap-2.5 text-[13px] text-slate-200">
                      <span
                        className={`text-[9px] font-pixel px-2 py-0.5 rounded-full border shrink-0 mt-0.5 ${
                          TAG_STYLE[item.tag]
                        }`}
                      >
                        {item.tag}
                      </span>
                      <span className="leading-relaxed">{item.text}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
