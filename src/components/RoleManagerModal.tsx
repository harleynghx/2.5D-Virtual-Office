import React, { useEffect, useMemo, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { getAvatarPreviewUrl } from '../engine/avatarSprites';
import {
  AVATAR_SKIN_META,
  DEFAULT_AVATAR_CONFIG,
  type AvatarSkin,
} from '../types/avatar';
import { isOwnerRole, type UserProfile, type UserRole } from '../types/backend';
import { KrustyKashIcon } from './KrustyKashIcon';
import { IconClose, IconShield } from './PixelIcons';

interface RoleManagerModalProps {
  currentUser: UserProfile;
  onlineUserIds: Set<string>;
  onLoadProfiles: () => Promise<UserProfile[]>;
  onChangeRole: (userId: string, role: 'admin' | 'member') => Promise<UserProfile>;
  onChangeSkin: (userId: string, skin: AvatarSkin) => Promise<UserProfile>;
  onLoadInviteCode: () => Promise<string | null>;
  onSaveInviteCode: (code: string | null) => Promise<string | null>;
  onClose: () => void;
}

const ROLE_BADGE_STYLES: Record<UserRole, string> = {
  owner: 'bg-[var(--hud-accent-soft)] text-[var(--hud-accent)] border-[var(--hud-border-strong)]',
  admin: 'bg-sky-500/18 text-sky-300 border-sky-400/40',
  member: 'bg-white/[0.06] text-slate-300 border-white/15',
};

export const RoleManagerModal: React.FC<RoleManagerModalProps> = ({
  currentUser,
  onlineUserIds,
  onLoadProfiles,
  onChangeRole,
  onChangeSkin,
  onLoadInviteCode,
  onSaveInviteCode,
  onClose,
}) => {
  const [profiles, setProfiles] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [inviteDraft, setInviteDraft] = useState('');
  const [savingInvite, setSavingInvite] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const canManageRoles = isOwnerRole(currentUser.role);

  const heroSkinThumbs = useMemo(() => {
    const ids = (Object.keys(AVATAR_SKIN_META) as AvatarSkin[]).filter(
      (k): k is Exclude<AvatarSkin, 'none'> => k !== 'none'
    );
    return Object.fromEntries(
      ids.map((sid) => [sid, getAvatarPreviewUrl({ ...DEFAULT_AVATAR_CONFIG, skin: sid })])
    ) as Record<Exclude<AvatarSkin, 'none'>, string>;
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const [rows, code] = await Promise.all([
          onLoadProfiles(),
          onLoadInviteCode().catch(() => null),
        ]);
        if (!active) return;
        setProfiles(rows);
        setInviteDraft(code ?? '');
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load RBAC settings');
        }
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
    // Run once when modal opens; inline callbacks from App change identity on peer ticks
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleRoleChange = async (userId: string, nextRole: 'admin' | 'member') => {
    setError(null);
    setNotice(null);
    setUpdatingId(userId);
    try {
      const updated = await onChangeRole(userId, nextRole);
      setProfiles((prev) =>
        prev.map((p) => (p.id === updated.id ? { ...p, role: updated.role } : p))
      );
      setNotice(`${updated.displayName} is now ${updated.role.toUpperCase()}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Role update failed');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleSkinChange = async (userId: string, nextSkin: AvatarSkin) => {
    setError(null);
    setNotice(null);
    setUpdatingId(userId);
    try {
      const updated = await onChangeSkin(userId, nextSkin);
      setProfiles((prev) =>
        prev.map((p) => (p.id === updated.id ? { ...p, avatar: updated.avatar } : p))
      );
      setNotice(
        nextSkin === 'none'
          ? `Reset ${updated.displayName} to default avatar`
          : `Assigned ${AVATAR_SKIN_META[nextSkin].label} skin to ${updated.displayName}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Skin assignment failed');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleInviteSave = async (code: string | null) => {
    setError(null);
    setNotice(null);
    setSavingInvite(true);
    try {
      const saved = await onSaveInviteCode(code);
      setInviteDraft(saved ?? '');
      setNotice(
        saved ? `Invite code updated to "${saved}"` : 'Invite code cleared (open workspace)'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save invite code');
    } finally {
      setSavingInvite(false);
    }
  };

  return (
    <Dialog.Root open onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[3px]" />
        <Dialog.Content
          data-hud-modal="true"
          className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-[min(48rem,calc(100vw-2rem))] max-h-[90vh] hud-glass-strong rounded-3xl overflow-hidden flex flex-col focus:outline-none text-slate-100"
        >
          {/* Header */}
          <div className="px-6 py-4 bg-white/[0.03] border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-2xl bg-[var(--hud-accent-soft)] border border-[var(--hud-border-strong)] flex items-center justify-center text-[var(--hud-accent)] shrink-0">
                <IconShield className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <Dialog.Title className="font-pixel text-sm font-bold text-[var(--hud-accent)] tracking-wide truncate">
                  ROLES &amp; ACCESS CONTROL
                </Dialog.Title>
                <Dialog.Description className="text-xs text-slate-400 mt-0.5 truncate">
                  3-tier workspace RBAC enforced by Supabase Row Level Security
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close roles manager"
                className="hud-focus-ring w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer transition shrink-0"
              >
                <IconClose className="w-4 h-4" />
              </button>
            </Dialog.Close>
          </div>

          <div className="p-6 space-y-5 overflow-y-auto">
            {/* Role Matrix Legend */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-2xl bg-white/[0.04] border border-[var(--hud-border-strong)] p-3.5">
                <div className="font-pixel text-[10px] text-[var(--hud-accent)] font-bold mb-1">
                  OWNER
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Promote/demote Admins &amp; Members, assign hero skins, plus all Admin powers.
                </p>
              </div>
              <div className="rounded-2xl bg-white/[0.04] border border-sky-400/30 p-3.5">
                <div className="font-pixel text-[10px] text-sky-300 font-bold mb-1">
                  ADMIN
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Edit office layout, clear whiteboard, moderate chat, and set invite code.
                </p>
              </div>
              <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-3.5">
                <div className="font-pixel text-[10px] text-slate-200 font-bold mb-1">
                  MEMBER
                </div>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Walk, chat, claim &amp; decorate own desk, and draw on the whiteboard.
                </p>
              </div>
            </div>

            {error && (
              <div className="bg-rose-500/15 border border-rose-400/40 text-rose-200 text-xs px-4 py-2.5 rounded-2xl">
                {error}
              </div>
            )}

            {notice && (
              <div className="bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 text-xs px-4 py-2.5 rounded-2xl">
                {notice}
              </div>
            )}

            {/* Team Roles List */}
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5 px-1">
                <h3 className="font-pixel text-[11px] text-slate-200 uppercase">
                  Team Roles ({profiles.length})
                </h3>
                {!canManageRoles && (
                  <span className="text-xs text-[var(--hud-accent)]/85">
                    Only Workspace Owners can promote or demote roles.
                  </span>
                )}
              </div>

              <div className="rounded-2xl bg-black/25 border border-white/10 divide-y divide-white/[0.07] max-h-80 overflow-y-auto">
                {loading ? (
                  <div className="py-8 text-center text-xs text-slate-400 font-pixel">
                    LOADING TEAM ROLES...
                  </div>
                ) : profiles.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-400">
                    No profiles found.
                  </div>
                ) : (
                  profiles.map((p) => {
                    const isSelf = p.id === currentUser.id;
                    const isOnline = onlineUserIds.has(p.id);
                    const rowIsOwner = p.role === 'owner';
                    return (
                      <div
                        key={p.id}
                        className="px-4 py-3 flex flex-col gap-2.5 hover:bg-white/[0.02] transition"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0 flex items-center gap-3">
                            <div className="relative shrink-0">
                              <div className="w-10 h-10 rounded-full bg-white/[0.06] border border-white/15 flex items-center justify-center overflow-hidden">
                                <img
                                  src={getAvatarPreviewUrl(p.avatar)}
                                  alt={p.displayName}
                                  draggable={false}
                                  className="w-[115%] h-[115%] object-cover object-top translate-y-[4%] pointer-events-none pixelated"
                                />
                              </div>
                              <span
                                className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#0b101b] ${
                                  isOnline ? 'bg-emerald-400' : 'bg-slate-600'
                                }`}
                                title={isOnline ? 'Online' : 'Offline'}
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-[13px] font-semibold text-white truncate">
                                  {p.displayName}
                                  {isSelf ? ' (You)' : ''}
                                </span>
                                <span
                                  className={`text-[9px] font-pixel px-2 py-0.5 rounded-full border uppercase ${
                                    ROLE_BADGE_STYLES[p.role]
                                  }`}
                                >
                                  {p.role}
                                </span>
                                {p.avatar.skin && p.avatar.skin !== 'none' && (
                                  <span
                                    className="text-[9px] font-pixel px-2 py-0.5 rounded-full border border-white/15 uppercase"
                                    style={{
                                      backgroundColor: AVATAR_SKIN_META[p.avatar.skin].badgeBg,
                                      color: AVATAR_SKIN_META[p.avatar.skin].textColor,
                                    }}
                                  >
                                    {AVATAR_SKIN_META[p.avatar.skin].shortLabel}
                                  </span>
                                )}
                                {p.krustyKash > 0 && (
                                  <span
                                    className="bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 px-1.5 py-0.5 rounded-md inline-flex items-center gap-1 text-[10px] font-bold tabular-nums shrink-0"
                                    title={`${p.krustyKash} Krusty Kash`}
                                  >
                                    <KrustyKashIcon className="w-4 h-3" />
                                    <span>{p.krustyKash}</span>
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-slate-400 truncate mt-0.5">
                                {p.roleTitle}
                              </div>
                            </div>
                          </div>

                          <div className="shrink-0">
                            {canManageRoles && !rowIsOwner && !isSelf ? (
                              <select
                                aria-label={`Role for ${p.displayName}`}
                                disabled={updatingId === p.id}
                                value={p.role}
                                onChange={(e) =>
                                  handleRoleChange(p.id, e.target.value as 'admin' | 'member')
                                }
                                className="hud-focus-ring bg-black/35 border border-white/15 rounded-xl px-3 py-1.5 text-xs font-pixel text-white focus:outline-none focus:border-[var(--hud-accent)] cursor-pointer disabled:opacity-50"
                              >
                                <option value="admin" className="bg-[#0d1422] text-slate-100">
                                  ADMIN
                                </option>
                                <option value="member" className="bg-[#0d1422] text-slate-100">
                                  MEMBER
                                </option>
                              </select>
                            ) : (
                              <span className="text-[10px] font-pixel px-2.5 py-1 rounded-full bg-white/[0.04] border border-white/10 text-slate-400 uppercase">
                                {rowIsOwner ? 'LOCKED' : isSelf ? 'SELF' : p.role}
                              </span>
                            )}
                          </div>
                        </div>

                        {canManageRoles && (
                          <div className="flex flex-wrap items-center gap-1.5 pl-[52px]">
                            {(Object.keys(AVATAR_SKIN_META) as AvatarSkin[]).map((sid) => {
                              const currentSkin = p.avatar.skin ?? 'none';
                              const active = currentSkin === sid;
                              const src =
                                sid === 'none'
                                  ? getAvatarPreviewUrl({ ...p.avatar, skin: 'none' })
                                  : heroSkinThumbs[sid];
                              return (
                                <button
                                  key={sid}
                                  type="button"
                                  disabled={updatingId === p.id}
                                  onClick={() => handleSkinChange(p.id, sid)}
                                  title={
                                    sid === 'none'
                                      ? 'Default Avatar'
                                      : `Assign ${AVATAR_SKIN_META[sid].label}`
                                  }
                                  className={`hud-focus-ring w-9 h-10 rounded-xl border flex items-center justify-center cursor-pointer transition disabled:opacity-40 ${
                                    active
                                      ? 'border-[var(--hud-accent)] bg-[var(--hud-accent-soft)] shadow-[0_0_12px_var(--hud-glow)]'
                                      : 'border-white/10 bg-white/[0.04] hover:border-[var(--hud-border-strong)] hover:bg-white/[0.09]'
                                  }`}
                                >
                                  <img
                                    src={src}
                                    alt={AVATAR_SKIN_META[sid].label}
                                    draggable={false}
                                    className="w-6 h-8 object-contain pointer-events-none pixelated"
                                  />
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Workspace Invite Code */}
            <div className="rounded-2xl bg-white/[0.04] border border-white/10 p-4 space-y-2.5">
              <div>
                <h3 className="font-pixel text-[11px] text-slate-200 uppercase">
                  Workspace Invite Code
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Optional code checked server-side on Email sign-up (leave empty for open sign-up).
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  maxLength={64}
                  value={inviteDraft}
                  onChange={(e) => setInviteDraft(e.target.value)}
                  placeholder="Open (no invite code required)"
                  className="flex-1 min-w-[200px] bg-black/30 border border-white/15 rounded-xl px-3.5 py-2 text-[13px] text-white placeholder-slate-400 focus:outline-none focus:border-[var(--hud-accent)]"
                />
                <button
                  type="button"
                  disabled={savingInvite}
                  onClick={() => handleInviteSave(inviteDraft)}
                  className="hud-focus-ring rounded-full px-5 py-2 font-pixel font-bold text-[11px] cursor-pointer disabled:opacity-50 transition"
                  style={{
                    backgroundColor: 'var(--hud-accent)',
                    color: 'var(--hud-accent-ink)',
                  }}
                >
                  SAVE CODE
                </button>
                <button
                  type="button"
                  disabled={savingInvite || !inviteDraft}
                  onClick={() => handleInviteSave(null)}
                  className="hud-focus-ring rounded-full px-4 py-2 bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-40 border border-white/12 text-slate-200 font-pixel text-[11px] cursor-pointer transition"
                >
                  CLEAR
                </button>
              </div>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
