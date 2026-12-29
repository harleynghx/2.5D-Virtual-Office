import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { getWeaponForSkin } from '../../engine/combat';
import type { AvatarConfig } from '../../types/avatar';
import type { PresenceState } from '../../types/realtime';
import { IconSword } from '../PixelIcons';
import { AvatarPortrait } from './AvatarPortrait';

interface DuelConfirmModalProps {
  target: PresenceState | null;
  localAvatar: AvatarConfig;
  onConfirm: (target: PresenceState) => void;
  onClose: () => void;
}

export const DuelConfirmModal: React.FC<DuelConfirmModalProps> = ({
  target,
  localAvatar,
  onConfirm,
  onClose,
}) => {
  return (
    <Dialog.Root open={Boolean(target)} onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs" />
        <Dialog.Content
          data-hud-modal="true"
          className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-[min(21rem,calc(100vw-2rem))] hud-glass-strong rounded-xl p-5 text-center focus:outline-none border-rose-400/35"
        >
          {target && (
            <>
              <div className="flex justify-center mb-3">
                <div className="relative">
                  <AvatarPortrait avatar={target.avatar} name={target.displayName} size="lg" />
                  <span className="absolute -bottom-1 -right-1 w-6 h-6 rounded-md bg-rose-500 text-white flex items-center justify-center border-2 border-[#0b101b]">
                    <IconSword className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
              <Dialog.Title className="font-pixel text-sm text-rose-300">
                CHALLENGE TO DUEL
              </Dialog.Title>
              <Dialog.Description className="mt-2 text-xs text-slate-300">
                Invite <strong className="text-white">{target.displayName}</strong> to fight in the Arena?
              </Dialog.Description>
              <div className="mt-3 rounded-xl border border-white/10 bg-black/25 px-3 py-2 text-[11px] text-slate-300">
                Equipped weapon:{' '}
                <strong className="text-[var(--hud-accent)]">
                  {getWeaponForSkin(localAvatar.skin).label}
                </strong>
              </div>
              <div className="mt-4 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onConfirm(target)}
                  className="flex-1 rounded-xl bg-rose-500 hover:bg-rose-400 px-3 py-2.5 font-pixel text-[10px] font-bold text-white cursor-pointer transition"
                >
                  SEND DUEL
                </button>
                <Dialog.Close asChild>
                  <button
                    type="button"
                    className="flex-1 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 px-3 py-2.5 font-pixel text-[10px] text-slate-200 cursor-pointer transition"
                  >
                    CANCEL
                  </button>
                </Dialog.Close>
              </div>
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
