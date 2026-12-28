import React, { useState } from 'react';
import * as Popover from '@radix-ui/react-popover';
import {
  STATUS_META,
  type AvatarConfig,
  type HeldItem,
  type UserStatus,
} from '../../types/avatar';
import type { UserRole } from '../../types/backend';
import {
  IconAvatar,
  IconChevronDown,
  IconClose,
  IconDesk,
  IconLogout,
} from '../PixelIcons';
import { AvatarPortrait } from './AvatarPortrait';

interface PlayerStatusPillProps {
  displayName: string;
  roleTitle: string;
  userRole: UserRole;
  avatar: AvatarConfig;
  status: UserStatus;
  customStatus: string;
  heldItem: HeldItem;
  hasClaimedDesk: boolean;
  onChangeStatus: (status: UserStatus) => void;
  onChangeCustomStatus: (text: string) => void;
  onOpenAvatarEditor: () => void;
  onOpenDeskEditor: () => void;
  onSignOut: () => void;
}

const HELD_LABELS: Record<Exclude<HeldItem, 'none'>, string> = {
  coffee: 'Coffee',
  soda: 'Soda',
  water: 'Water',
};

export const PlayerStatusPill: React.FC<PlayerStatusPillProps> = ({
  displayName,
  roleTitle,
  userRole,
  avatar,
  status,
  customStatus,
  heldItem,
  hasClaimedDesk,
  onChangeStatus,
  onChangeCustomStatus,
  onOpenAvatarEditor,
  onOpenDeskEditor,
  onSignOut,
}) => {
  const [open, setOpen] = useState(false);
  const [noteInput, setNoteInput] = useState(customStatus);
  const curMeta = STATUS_META[status];

  const handleOpenChange = (next: boolean) => {
    if (next) setNoteInput(customStatus);
    setOpen(next);
  };

  return (
    <Popover.Root open={open} onOpenChange={handleOpenChange}>
      <Popover.Trigger asChild>
        <button
          type="button"
          className="hud-glass hud-focus-ring h-12 rounded-xl pl-1.5 pr-3.5 flex items-center gap-2.5 text-left cursor-pointer hover:border-[var(--hud-border-strong)] transition max-w-[290px]"
          aria-label={`Status menu for ${displayName}, currently ${curMeta.label}`}
        >
          <AvatarPortrait avatar={avatar} name={displayName} size="md" status={status} />
          <div className="min-w-0 leading-tight">
            <div className="flex items-center gap-1.5">
              <span className="text-[13px] font-bold text-white truncate max-w-[130px]">
                {displayName}
              </span>
              {userRole === 'owner' && (
                <span className="font-pixel text-[8px] px-1.5 py-0.5 rounded bg-[var(--hud-accent-soft)] text-[var(--hud-accent)] border border-[var(--hud-border-strong)]">
                  OWN
                </span>
              )}
              {userRole === 'admin' && (
                <span className="font-pixel text-[8px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-400/35">
                  ADM
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-slate-300 truncate max-w-[175px]">
              <span
                className="font-semibold"
                style={{ color: curMeta.textColor }}
              >
                {curMeta.label}
              </span>
              {(customStatus || heldItem !== 'none') && (
                <span className="truncate text-slate-300">
                  · {customStatus || (heldItem !== 'none' ? HELD_LABELS[heldItem] : '')}
                </span>
              )}
            </div>
          </div>
          <IconChevronDown
            className={`w-4 h-4 text-slate-300 shrink-0 transition-transform ${
              open ? 'rotate-180 text-white' : ''
            }`}
          />
        </button>
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Content
          side="bottom"
          align="start"
          sideOffset={10}
          collisionPadding={12}
          className="hud-glass-strong z-50 w-80 rounded-xl p-4 text-slate-100 focus:outline-none"
        >
          <div className="flex items-center justify-between mb-3 px-0.5">
            <div className="min-w-0">
              <div className="text-sm font-bold text-white truncate">{displayName}</div>
              <div className="text-xs text-slate-400 truncate">{roleTitle}</div>
            </div>
            <span
              className="font-pixel text-[9px] px-2 py-0.5 rounded-md border border-white/10"
              style={{ backgroundColor: curMeta.badgeBg, color: curMeta.textColor }}
            >
              {curMeta.label}
            </span>
          </div>

          <div className="font-pixel text-[9px] text-slate-400 mb-2 px-0.5">
            SET STATUS
          </div>
          <div className="grid grid-cols-2 gap-1.5 mb-3.5">
            {(Object.keys(STATUS_META) as UserStatus[]).map((st) => {
              const m = STATUS_META[st];
              const active = status === st;
              return (
                <button
                  key={st}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onChangeStatus(st)}
                  className={`hud-focus-ring px-3 py-2 rounded-xl text-[13px] flex items-center gap-2 border cursor-pointer transition ${
                    active
                      ? 'bg-[var(--hud-accent-soft)] border-[var(--hud-accent)] text-white font-semibold'
                      : 'bg-white/[0.04] border-white/[0.08] text-slate-300 hover:bg-white/[0.09] hover:text-white'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: m.dotColor }}
                    aria-hidden="true"
                  />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              onChangeCustomStatus(noteInput.trim());
              setOpen(false);
            }}
            className="flex items-center gap-1.5 pt-3 border-t border-white/10"
          >
            <div className="relative flex-1">
              <input
                type="text"
                maxLength={26}
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="Set a status note..."
                aria-label="Custom status note"
                className="w-full bg-black/30 border border-white/15 rounded-xl pl-3 pr-8 py-2 text-[13px] text-white placeholder-slate-400 focus:outline-none focus:border-[var(--hud-accent)]"
              />
              {noteInput && (
                <button
                  type="button"
                  onClick={() => {
                    setNoteInput('');
                    onChangeCustomStatus('');
                  }}
                  aria-label="Clear status note"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white p-0.5 cursor-pointer"
                >
                  <IconClose className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="font-pixel text-[10px] font-bold px-3 py-2 rounded-xl cursor-pointer shrink-0 transition"
              style={{
                backgroundColor: 'var(--hud-accent)',
                color: 'var(--hud-accent-ink)',
              }}
            >
              SET
            </button>
          </form>

          <div className="mt-3 pt-3 border-t border-white/10 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenAvatarEditor();
              }}
              className="flex-1 hud-focus-ring flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-medium text-slate-200 cursor-pointer transition"
            >
              <IconAvatar className="w-4 h-4 text-sky-300" />
              <span>Avatar</span>
            </button>
            {hasClaimedDesk && (
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenDeskEditor();
                }}
                className="flex-1 hud-focus-ring flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-medium text-[var(--hud-accent)] cursor-pointer transition"
              >
                <IconDesk className="w-4 h-4" />
                <span>My Desk</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onSignOut();
              }}
              className="hud-focus-ring flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/14 hover:bg-rose-500/24 border border-rose-400/30 text-xs font-medium text-rose-200 cursor-pointer transition"
              title="Sign out"
              aria-label="Sign out"
            >
              <IconLogout className="w-4 h-4" />
            </button>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
};
