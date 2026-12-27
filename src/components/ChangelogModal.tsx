import React, { useEffect } from 'react';
import { CHANGELOG, CURRENT_VERSION, type ChangeTag } from '../data/changelog';

interface ChangelogModalProps {
  onClose: () => void;
}

const TAG_STYLE: Record<ChangeTag, string> = {
  NEW: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  FIX: 'bg-rose-500/20 text-rose-300 border-rose-500/40',
  IMPROVED: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
};

export const ChangelogModal: React.FC<ChangelogModalProps> = ({ onClose }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="changelog-modal-title"
        className="w-full max-w-2xl bg-[#0b1220]/95 backdrop-blur-md border border-white/15 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[calc(100vh-2rem)]"
      >
        {/* Header */}
        <div className="px-5 py-3.5 bg-white/[0.04] border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <h2
              id="changelog-modal-title"
              className="font-pixel text-sm font-bold text-amber-300 tracking-wide"
            >
              PATCH NOTES
            </h2>
            <span className="text-[10px] font-pixel px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/40">
              {CURRENT_VERSION}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-1.5 py-0.5 rounded text-xs font-pixel text-slate-400 hover:text-white transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/60"
          >
            CLOSE
          </button>
        </div>

        {/* Releases */}
        <div className="p-5 space-y-3.5 overflow-y-auto min-h-0 flex-1">
          {CHANGELOG.map((rel, idx) => (
            <section
              key={rel.version}
              className={`rounded-lg border p-4 space-y-2.5 ${
                idx === 0
                  ? 'bg-amber-500/[0.06] border-amber-400/35'
                  : 'bg-white/[0.03] border-white/10'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-pixel text-xs font-bold text-white">
                    {rel.version}
                  </span>
                  {idx === 0 && (
                    <span className="text-[9px] font-pixel px-1.5 py-0.5 rounded bg-[#f5c84c] text-[#1a1405] font-bold">
                      LATEST
                    </span>
                  )}
                  <span className="text-xs font-semibold text-amber-200">
                    — {rel.title}
                  </span>
                </div>
                <span className="text-[11px] font-mono text-slate-400">{rel.date}</span>
              </div>

              <ul className="space-y-1.5">
                {rel.changes.map((item, cIdx) => (
                  <li key={cIdx} className="flex items-start gap-2 text-xs text-slate-300">
                    <span
                      className={`text-[9px] font-pixel px-1.5 py-0.5 rounded border shrink-0 mt-0.5 ${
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
      </div>
    </div>
  );
};
