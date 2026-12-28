import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { IconClose } from '../PixelIcons';

interface ControlsHelpModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const GROUPS = [
  {
    title: 'Movement & Interaction',
    items: [
      { keys: ['WASD', 'Arrows'], desc: 'Walk around the office' },
      { keys: ['Click Floor'], desc: 'Auto-walk (A* pathfinding)' },
      { keys: ['E', 'Click'], desc: 'Interact with nearby furniture' },
      { keys: ['Click Player'], desc: 'Challenge teammate to a duel' },
      { keys: ['Space / F / R-Click'], desc: 'Attack animation (visual only)' },
    ],
  },
  {
    title: 'Camera & Global Clock',
    items: [
      { keys: ['Drag / Scroll'], desc: 'Pan & zoom (tighter floor, deeper zoom-in)' },
      { keys: ['Q', 'R'], desc: 'Rotate 2.5D office left / right' },
      { keys: ['V'], desc: 'Switch Classic 2D / 2.5D view' },
      { keys: ['0'], desc: 'Reset to default office framing' },
      { keys: ['Clock Pill'], desc: 'Synced 30-min global Day/Evening/Night cycle' },
    ],
  },
  {
    title: 'Social, Emotes & Meme Soundboard',
    items: [
      { keys: ['Enter'], desc: 'Quick-chat (speech bubble)' },
      { keys: ['Tab', '1-7'], desc: 'Emotes & Live Meme Soundboard' },
      { keys: ['⌘K / Ctrl+K'], desc: 'Open Command Palette (includes Meme SFX)' },
      { keys: ['T', 'C'], desc: 'Toggle Team / Chat drawer' },
      { keys: ['/'], desc: 'Search teammates' },
      { keys: ['H'], desc: 'Toggle Zen Mode (hide HUD)' },
      { keys: ['?'], desc: 'Open this shortcuts sheet' },
    ],
  },
];

export const ControlsHelpModal: React.FC<ControlsHelpModalProps> = ({
  open,
  onOpenChange,
}) => {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]" />
        <Dialog.Content
          data-hud-modal="true"
          className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-[min(34rem,calc(100vw-2rem))] max-h-[85vh] overflow-y-auto hud-glass-strong rounded-xl p-5 focus:outline-none"
        >
          <div className="flex items-start justify-between gap-3 mb-4">
            <div>
              <Dialog.Title className="font-pixel text-sm text-[var(--hud-accent)]">
                CONTROLS &amp; SHORTCUTS
              </Dialog.Title>
              <Dialog.Description className="text-xs text-slate-400 mt-0.5">
                Keyboard-first shortcuts for navigating Cozy Pixel HQ.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close shortcuts"
                className="hud-focus-ring w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <IconClose className="w-4 h-4" />
              </button>
            </Dialog.Close>
          </div>

          <div className="space-y-4">
            {GROUPS.map((group) => (
              <div key={group.title}>
                <div className="font-pixel text-[9px] text-slate-400 uppercase mb-2">
                  {group.title}
                </div>
                <div className="space-y-1.5">
                  {group.items.map((item) => (
                    <div
                      key={item.desc}
                      className="flex items-center justify-between gap-3 px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.07]"
                    >
                      <span className="text-[13px] text-slate-200">{item.desc}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        {item.keys.map((k) => (
                          <span key={k} className="hud-kbd">
                            {k}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 pt-3 border-t border-white/10 text-xs text-slate-400 flex items-center justify-between">
            <span>Slash commands: /dance · /coffee · /status &lt;note&gt;</span>
            <span className="hud-kbd">ESC</span>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
