import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getAvatarPreviewUrl } from '../engine/avatarSprites';
import {
  AVATAR_SKIN_META,
  DEFAULT_AVATAR_CONFIG,
  type AvatarSkin,
} from '../types/avatar';
import { isOwnerRole, type UserProfile, type UserRole } from '../types/backend';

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
  owner: 'bg-amber-500/20 text-amber-300 border-amber-400/50',
  admin: 'bg-sky-500/20 text-sky-300 border-sky-400/50',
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
  const backdropPointerDownRef = useRef(false);

  const canManageRoles = isOwnerRole(currentUser.role);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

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
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="role-manager-title"
      onPointerDown={(e) => {
        backdropPointerDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (backdropPointerDownRef.current && e.target === e.currentTarget) {
          onClose();
        }
        backdropPointerDownRef.current = false;
      }}
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div className="w-full max-w-3xl bg-[#0b1220]/95 backdrop-blur-md border border-white/15 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[calc(100vh-2rem)]">
        {/* Header */}
        <div className="shrink-0 px-5 py-3.5 bg-white/[0.04] border-b border-white/10 flex items-center justify-between gap-3">
          <div>
            <h2
              id="role-manager-title"
              className="font-pixel text-sm font-bold text-amber-300 tracking-wide"
            >
              ROLES & ACCESS CONTROL
            </h2>
            <p className="text-[11px] text-slate-400">
              3-tier workspace RBAC enforced by Supabase Row Level Security
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Roles and Access Control"
            className="text-xs font-pixel text-slate-400 hover:text-white cursor-pointer rounded px-1.5 py-0.5 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 shrink-0"
          >
            [ESC] CLOSE
          </button>
        </div>

        <div className="flex-1 min-h-0 p-5 space-y-4 overflow-y-auto">
          {/* Role Matrix Legend */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11px]">
            <div className="bg-[#070b13]/60 border border-amber-500/30 rounded-lg p-2.5">
              <div className="font-pixel text-[10px] text-amber-300 font-bold mb-1">
                OWNER
              </div>
              <p className="text-slate-400 leading-snug">
                Promote/demote Admins &amp; Members + all Admin powers.
              </p>
            </div>
            <div className="bg-[#070b13]/60 border border-sky-500/30 rounded-lg p-2.5">
              <div className="font-pixel text-[10px] text-sky-300 font-bold mb-1">
                ADMIN
              </div>
              <p className="text-slate-400 leading-snug">
                Edit office layout, clear whiteboard, moderate chat, set invite code.
              </p>
            </div>
            <div className="bg-[#070b13]/60 border border-white/10 rounded-lg p-2.5">
              <div className="font-pixel text-[10px] text-slate-300 font-bold mb-1">
                MEMBER
              </div>
              <p className="text-slate-400 leading-snug">
                Walk, chat, claim &amp; decorate own desk, draw on whiteboard.
              </p>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="bg-red-500/15 border border-red-500/40 text-red-200 text-xs px-3 py-2 rounded-lg"
            >
              {error}
            </div>
          )}

          {notice && (
            <div
              role="status"
              aria-live="polite"
              className="bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-xs px-3 py-2 rounded-lg"
            >
              {notice}
            </div>
          )}

          {/* Team Roles List */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <h3 className="font-pixel text-xs text-slate-300 uppercase">
                Team Roles ({profiles.length})
              </h3>
              {!canManageRoles && (
                <span className="text-[11px] text-amber-300/80">
                  Only Workspace Owners can promote or demote roles.
                </span>
              )}
            </div>

            <div className="bg-[#070b13]/60 border border-white/10 rounded-lg divide-y divide-white/10 max-h-[340px] overflow-y-auto">
              {loading ? (
                <div className="py-6 text-center text-xs text-slate-400 font-pixel">
                  LOADING TEAM ROLES...
                </div>
              ) : profiles.length === 0 ? (
                <div className="py-6 text-center text-xs text-slate-500">
                  No profiles found.
                </div>
              ) : (
                profiles.map((p) => {
                  const isSelf = p.id === currentUser.id;
                  const isOnline = onlineUserIds.has(p.id);
                  const rowIsOwner = p.role === 'owner';
                  return (
                    <div key={p.id} className="px-3.5 py-3 space-y-2.5">
                      {/* Identity & Role Line */}
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0 flex-1 flex items-center gap-2.5">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              isOnline ? 'bg-emerald-400' : 'bg-slate-600'
                            }`}
                            title={isOnline ? 'Online' : 'Offline'}
                            aria-label={isOnline ? 'Online' : 'Offline'}
                          />
                          <div className="w-8 h-10 rounded-md bg-[#0b1220]/90 border border-white/10 flex items-center justify-center shrink-0 overflow-hidden">
                            <img
                              src={getAvatarPreviewUrl(p.avatar)}
                              alt={p.displayName}
                              draggable={false}
                              className="w-7 h-9 object-contain pointer-events-none"
                              style={{ imageRendering: 'pixelated' }}
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-semibold text-white truncate max-w-full">
                                {p.displayName}
                                {isSelf ? ' (You)' : ''}
                              </span>
                              <span
                                className={`text-[9px] font-pixel px-1.5 py-0.5 rounded border uppercase shrink-0 ${
                                  ROLE_BADGE_STYLES[p.role]
                                }`}
                              >
                                {p.role}
                              </span>
                              {p.avatar.skin && p.avatar.skin !== 'none' && (
                                <span
                                  className="text-[9px] font-pixel px-1.5 py-0.5 rounded border border-white/15 uppercase shrink-0"
                                  style={{
                                    backgroundColor: AVATAR_SKIN_META[p.avatar.skin].badgeBg,
                                    color: AVATAR_SKIN_META[p.avatar.skin].textColor,
                                  }}
                                >
                                  {AVATAR_SKIN_META[p.avatar.skin].shortLabel}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400 truncate mt-0.5">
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
                              className="bg-[#070b13]/80 border border-white/10 rounded-md px-2.5 py-1 text-xs font-pixel text-white focus:outline-none focus:border-sky-400/60 focus-visible:ring-2 focus-visible:ring-sky-400/40 cursor-pointer disabled:opacity-50"
                            >
                              <option value="admin">ADMIN</option>
                              <option value="member">MEMBER</option>
                            </select>
                          ) : (
                            <span className="text-[10px] font-pixel text-slate-400 uppercase px-2 py-1 rounded bg-white/[0.04] border border-white/10">
                              {rowIsOwner ? 'LOCKED' : isSelf ? 'SELF' : p.role}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Owner Hero Skin Assignment Sub-Row */}
                      {canManageRoles && (
                        <div className="pt-2 border-t border-white/[0.06] flex flex-wrap items-center gap-2">
                          <span className="text-[10px] font-pixel text-slate-400 shrink-0 mr-1">
                            HERO SKIN:
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {(Object.keys(AVATAR_SKIN_META) as AvatarSkin[]).map((sid) => {
                              const currentSkin = p.avatar.skin ?? 'none';
                              const active = currentSkin === sid;
                              const src =
                                sid === 'none'
                                  ? getAvatarPreviewUrl({ ...p.avatar, skin: 'none' })
                                  : heroSkinThumbs[sid];
                              const label =
                                sid === 'none'
                                  ? `Reset ${p.displayName} to Default Avatar`
                                  : `Assign ${AVATAR_SKIN_META[sid].label} skin to ${p.displayName}`;
                              return (
                                <button
                                  key={sid}
                                  type="button"
                                  disabled={updatingId === p.id}
                                  aria-label={label}
                                  aria-pressed={active}
                                  onClick={() => handleSkinChange(p.id, sid)}
                                  title={
                                    sid === 'none'
                                      ? 'Default Avatar'
                                      : `Assign ${AVATAR_SKIN_META[sid].label}`
                                  }
                                  className={`w-8 h-9 rounded-md border flex items-center justify-center cursor-pointer transition disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/70 ${
                                    active
                                      ? 'border-amber-400 bg-amber-500/20 ring-1 ring-amber-400/50'
                                      : 'border-white/10 bg-[#0b1220]/80 hover:border-amber-400/60'
                                  }`}
                                >
                                  <img
                                    src={src}
                                    alt={AVATAR_SKIN_META[sid].label}
                                    draggable={false}
                                    className="w-6 h-8 object-contain pointer-events-none"
                                    style={{ imageRendering: 'pixelated' }}
                                  />
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Workspace Invite Code */}
          <div className="bg-[#070b13]/60 border border-white/10 rounded-lg p-3.5 space-y-2">
            <div>
              <label
                htmlFor="workspace-invite-code"
                className="block font-pixel text-xs text-slate-300 uppercase"
              >
                Workspace Invite Code
              </label>
              <p className="text-[11px] text-slate-400">
                Optional code checked server-side on Email sign-up (leave empty for open sign-up).
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                id="workspace-invite-code"
                type="text"
                maxLength={64}
                value={inviteDraft}
                onChange={(e) => setInviteDraft(e.target.value)}
                placeholder="Open (no invite code required)"
                className="flex-1 min-w-[200px] bg-[#070b13]/80 border border-white/10 rounded-md px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60 focus-visible:ring-2 focus-visible:ring-sky-400/40"
              />
              <button
                type="button"
                disabled={savingInvite}
                onClick={() => handleInviteSave(inviteDraft)}
                className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-pixel font-bold text-xs cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b1220]"
              >
                SAVE CODE
              </button>
              <button
                type="button"
                disabled={savingInvite || !inviteDraft}
                onClick={() => handleInviteSave(null)}
                className="px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-40 border border-white/10 text-slate-200 font-pixel text-xs cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70"
              >
                CLEAR
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
