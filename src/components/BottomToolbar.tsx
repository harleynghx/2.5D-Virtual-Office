import React, { useState } from 'react';
import {
  EMOTE_META,
  STATUS_META,
  type EmoteId,
  type UserStatus,
} from '../types/avatar';
import { isAdminRole, type UserRole } from '../types/backend';
import type { LightingMode } from '../types/office';
import {
  IconAvatar,
  IconChat,
  IconDesk,
  IconEdit,
  IconMap,
  IconMoon,
  IconMusic,
  IconRain,
  IconRespawn,
  IconShield,
  IconSoundOff,
  IconSoundOn,
  IconSun,
  IconSunset,
  IconSwords,
  IconTimer,
} from './PixelIcons';

interface BottomToolbarProps {
  status: UserStatus;
  customStatus: string;
  onChangeStatus: (status: UserStatus) => void;
  onChangeCustomStatus: (text: string) => void;
  onTriggerEmote: (emote: EmoteId) => void;
  lighting: LightingMode;
  onCycleLighting: () => void;
  muted: boolean;
  onToggleMute: () => void;
  jukeboxPlaying: boolean;
  onOpenJukebox: () => void;
  pomodoroRunning?: boolean;
  pomodoroLabel?: string;
  pomodoroPhase?: 'focus' | 'break';
  onTogglePomodoro?: () => void;
  ambientActive?: boolean;
  onToggleAmbient?: () => void;
  minimapOpen?: boolean;
  onToggleMinimap?: () => void;
  onOpenAvatarEditor: () => void;
  onOpenPracticeArena?: () => void;
  hasClaimedDesk: boolean;
  onOpenDeskEditor: () => void;
  userRole: UserRole;
  adminEditMode: boolean;
  onToggleAdminEditor: () => void;
  onOpenRoleManager: () => void;
  demoMode: boolean;
  onToggleDemoRole?: () => void;
  onRespawn: () => void;
  unreadChat: number;
  onOpenChat: () => void;
  onClosePopovers?: () => void;
}

export const BottomToolbar: React.FC<BottomToolbarProps> = ({
  status,
  customStatus,
  onChangeStatus,
  onChangeCustomStatus,
  onTriggerEmote,
  lighting,
  onCycleLighting,
  muted,
  onToggleMute,
  jukeboxPlaying,
  onOpenJukebox,
  pomodoroRunning = false,
  pomodoroLabel,
  pomodoroPhase = 'focus',
  onTogglePomodoro,
  ambientActive = false,
  onToggleAmbient,
  minimapOpen = false,
  onToggleMinimap,
  onOpenAvatarEditor,
  onOpenPracticeArena,
  hasClaimedDesk,
  onOpenDeskEditor,
  userRole,
  adminEditMode,
  onToggleAdminEditor,
  onOpenRoleManager,
  demoMode,
  onToggleDemoRole,
  onRespawn,
  unreadChat,
  onOpenChat,
  onClosePopovers,
}) => {
  const [showStatusMenu, setShowStatusMenu] = useState(false);
  const [showEmotes, setShowEmotes] = useState(false);
  const [statusInput, setStatusInput] = useState(customStatus);

  React.useEffect(() => {
    if (!showStatusMenu && !showEmotes) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowStatusMenu(false);
        setShowEmotes(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showStatusMenu, showEmotes]);

  const curMeta = STATUS_META[status];
  const isAdmin = isAdminRole(userRole);

  return (
    <div className="h-13 bg-[#0d1422] border-t border-[#243247] px-2 flex items-center justify-between gap-1.5 z-30 shrink-0 overflow-visible relative">
      {/* Left Dock: Status, Emotes, Avatar Studio, Personal Desk, Edit Office */}
      <div className="flex items-center gap-1 relative min-w-0">
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              const next = !showStatusMenu;
              setStatusInput(customStatus);
              setShowStatusMenu(next);
              setShowEmotes(false);
              if (next) onClosePopovers?.();
            }}
            className="bg-[#131c2c] hover:bg-[#1b2638] border border-[#243247] rounded-md px-2 py-1.5 text-xs flex items-center gap-1.5 cursor-pointer"
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: curMeta.dotColor }}
            />
            <span className="font-pixel text-[11px] text-slate-100 whitespace-nowrap">
              {curMeta.label}
            </span>
          </button>

          {showStatusMenu && (
            <div className="absolute bottom-12 left-0 w-60 bg-[#131c2c] border border-[#5b6f8c] rounded-lg shadow-2xl p-2.5 space-y-2 z-50">
              <div className="text-[10px] font-pixel text-slate-400">SET STATUS</div>
              <div className="grid grid-cols-2 gap-1">
                {(Object.keys(STATUS_META) as UserStatus[]).map((st) => {
                  const m = STATUS_META[st];
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => {
                        onChangeStatus(st);
                        setShowStatusMenu(false);
                      }}
                      className={`px-2 py-1.5 rounded text-xs flex items-center gap-1.5 cursor-pointer ${
                        status === st
                          ? 'bg-[#1b2638] border border-[#f5c84c] text-white'
                          : 'bg-[#0d1422] text-slate-300 hover:bg-[#1b2638]'
                      }`}
                    >
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: m.dotColor }}
                      />
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  onChangeCustomStatus(statusInput.trim());
                  setShowStatusMenu(false);
                }}
                className="flex gap-1 pt-1 border-t border-[#243247]"
              >
                <input
                  type="text"
                  maxLength={26}
                  value={statusInput}
                  onChange={(e) => setStatusInput(e.target.value)}
                  placeholder="Custom note..."
                  className="flex-1 bg-[#070b13] border border-[#243247] rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-sky-400"
                />
                <button
                  type="submit"
                  className="bg-[#f5c84c] text-[#1a1405] font-pixel text-[10px] font-bold px-2 rounded cursor-pointer"
                >
                  OK
                </button>
              </form>
            </div>
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => {
              const next = !showEmotes;
              setShowEmotes(next);
              setShowStatusMenu(false);
              if (next) onClosePopovers?.();
            }}
            className="bg-[#131c2c] hover:bg-[#1b2638] border border-[#243247] rounded-md px-2 py-1.5 text-xs font-pixel text-[#f5c84c] whitespace-nowrap cursor-pointer"
            title="Emotes (Keys 1-7)"
          >
            EMOTES<span className="hidden 2xl:inline"> [1-7]</span>
          </button>

          {showEmotes && (
            <div className="absolute bottom-12 left-0 bg-[#131c2c] border border-[#5b6f8c] rounded-lg shadow-2xl p-2 flex gap-1.5 z-50">
              {(Object.keys(EMOTE_META) as EmoteId[]).map((id) => {
                const em = EMOTE_META[id];
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      onTriggerEmote(id);
                      setShowEmotes(false);
                    }}
                    className="flex flex-col items-center px-2 py-1.5 rounded bg-[#0d1422] hover:bg-[#1b2638] border border-[#243247] cursor-pointer"
                    title={`${em.label} (${em.key})`}
                  >
                    <span className="text-base">{em.icon}</span>
                    <span className="text-[9px] font-pixel text-slate-400">
                      {em.key}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenAvatarEditor}
          className="bg-[#131c2c] hover:bg-[#1b2638] border border-[#243247] rounded-md px-2 py-1.5 text-xs font-pixel text-slate-200 flex items-center gap-1 whitespace-nowrap cursor-pointer"
          title="Avatar Studio"
        >
          <IconAvatar className="w-3.5 h-3.5 text-sky-300 shrink-0" />
          <span className="hidden sm:inline">AVATAR</span>
        </button>

        {onOpenPracticeArena && (
          <button
            type="button"
            onClick={onOpenPracticeArena}
            className="bg-[#131c2c] hover:bg-rose-950/60 border border-rose-500/40 hover:border-rose-400/70 rounded-md px-2 py-1.5 text-xs font-pixel text-rose-300 flex items-center gap-1 whitespace-nowrap cursor-pointer"
            title="Solo Weapon Practice & Sparring (0 network usage)"
          >
            <IconSwords className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">ARENA</span>
          </button>
        )}

        {hasClaimedDesk && (
          <button
            type="button"
            onClick={onOpenDeskEditor}
            className="bg-[#131c2c] hover:bg-[#1b2638] border border-[#f5c84c]/40 rounded-md px-2 py-1.5 text-xs font-pixel text-[#f5c84c] flex items-center gap-1 whitespace-nowrap cursor-pointer"
            title="Customize My Desk"
          >
            <IconDesk className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden xl:inline">
              <span className="hidden 2xl:inline">MY </span>DESK
            </span>
          </button>
        )}

        {isAdmin && (
          <>
            <button
              type="button"
              onClick={onToggleAdminEditor}
              className={`border rounded-md px-2 py-1.5 text-xs font-pixel flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                adminEditMode
                  ? 'bg-[#f5c84c] text-[#1a1405] border-amber-300 font-bold'
                  : 'bg-[#131c2c] hover:bg-[#1b2638] border-[#243247] text-slate-200'
              }`}
              title={adminEditMode ? 'Close Map Editor' : 'Open Map Editor'}
            >
              <IconEdit className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden xl:inline">
                {adminEditMode ? (
                  <>
                    <span className="hidden 2xl:inline">MAP EDITOR </span>ON
                  </>
                ) : (
                  <>
                    <span className="hidden 2xl:inline">MAP </span>EDIT
                  </>
                )}
              </span>
            </button>
            <button
              type="button"
              onClick={onOpenRoleManager}
              className="bg-[#131c2c] hover:bg-[#1b2638] border border-[#243247] rounded-md px-2 py-1.5 text-xs font-pixel text-slate-200 flex items-center gap-1 whitespace-nowrap cursor-pointer"
              title="Roles & Access Control"
            >
              <IconShield className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              <span className="hidden xl:inline">ROLES</span>
            </button>
          </>
        )}
      </div>

      {/* Right Dock: Focus, Ambient, Minimap, Demo Role, Respawn, Lo-fi, Lighting, Sound, Chat */}
      <div className="flex items-center gap-1 shrink-0">
        {onTogglePomodoro && (
          <button
            type="button"
            onClick={onTogglePomodoro}
            className={`border rounded-md px-2 py-1.5 text-xs font-pixel flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors ${
              pomodoroRunning
                ? pomodoroPhase === 'break'
                  ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-200'
                  : 'bg-amber-500/20 border-amber-400/70 text-amber-200'
                : pomodoroLabel
                ? 'bg-[#1b2638] border-amber-400/40 text-amber-200'
                : 'bg-[#131c2c] hover:bg-[#1b2638] border-[#243247] text-slate-200'
            }`}
            title={
              pomodoroLabel
                ? `Focus Timer (${pomodoroPhase === 'break' ? 'Break' : 'Focus'} ${pomodoroLabel})`
                : 'Focus Timer (Pomodoro)'
            }
          >
            <IconTimer
              className={`w-3.5 h-3.5 shrink-0 ${
                pomodoroRunning
                  ? pomodoroPhase === 'break'
                    ? 'text-emerald-300 animate-pulse'
                    : 'text-amber-300 animate-pulse'
                  : 'text-amber-300'
              }`}
            />
            {pomodoroLabel ? (
              <span className="tabular-nums font-bold text-[11px]">{pomodoroLabel}</span>
            ) : (
              <span className="hidden lg:inline">FOCUS</span>
            )}
          </button>
        )}

        {onToggleAmbient && (
          <button
            type="button"
            onClick={onToggleAmbient}
            className={`border rounded-md px-2 py-1.5 text-xs font-pixel flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors ${
              ambientActive
                ? 'bg-sky-500/20 border-sky-400/70 text-sky-200 shadow-[0_0_12px_rgba(56,189,248,0.28)]'
                : 'bg-[#131c2c] hover:bg-[#1b2638] border-[#243247] text-slate-300'
            }`}
            title="Ambient Soundscape Mixer"
          >
            <IconRain className={`w-3.5 h-3.5 shrink-0 ${ambientActive ? 'text-sky-300' : ''}`} />
            <span className="hidden 2xl:inline">AMBIENT</span>
          </button>
        )}

        {onToggleMinimap && (
          <button
            type="button"
            onClick={onToggleMinimap}
            className={`border rounded-md px-2 py-1.5 text-xs font-pixel flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors ${
              minimapOpen
                ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                : 'bg-[#131c2c] hover:bg-[#1b2638] border-[#243247] text-slate-300'
            }`}
            title="Toggle Minimap (M)"
          >
            <IconMap className={`w-3.5 h-3.5 shrink-0 ${minimapOpen ? 'text-sky-300' : ''}`} />
            <span className="hidden lg:inline">MAP</span>
            <span
              className={`hidden 2xl:inline text-[9px] px-1 rounded border leading-tight ${
                minimapOpen
                  ? 'border-sky-400/40 text-sky-200/90 bg-sky-950/40'
                  : 'border-slate-600/70 text-slate-400 bg-slate-900/60'
              }`}
            >
              M
            </span>
          </button>
        )}

        {demoMode && onToggleDemoRole && (
          <button
            type="button"
            onClick={onToggleDemoRole}
            className="bg-[#131c2c] hover:bg-[#1b2638] border border-[#243247] rounded-md px-2 py-1.5 text-[10px] font-pixel text-slate-300 whitespace-nowrap cursor-pointer"
            title="Cycle Demo Role (Owner / Admin / Member) to test permissions"
          >
            <span className="hidden 2xl:inline">ROLE: </span>
            {userRole.toUpperCase()}
          </button>
        )}

        <button
          type="button"
          onClick={onRespawn}
          className="bg-[#131c2c] hover:bg-[#1b2638] border border-[#243247] rounded-md px-2 py-1.5 text-xs font-pixel text-slate-200 flex items-center gap-1 whitespace-nowrap cursor-pointer"
          title="Respawn at office spawn point (unstuck)"
        >
          <IconRespawn className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
          <span className="hidden 2xl:inline">RESPAWN</span>
        </button>

        <button
          type="button"
          onClick={onOpenJukebox}
          className={`border rounded-md px-2 py-1.5 text-xs font-pixel flex items-center gap-1 whitespace-nowrap cursor-pointer ${
            jukeboxPlaying
              ? 'bg-pink-500/20 border-pink-500/50 text-pink-300'
              : 'bg-[#131c2c] hover:bg-[#1b2638] border-[#243247] text-slate-300'
          }`}
          title="Lo-fi Jukebox"
        >
          <IconMusic className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden 2xl:inline">{jukeboxPlaying ? 'PLAYING' : 'LO-FI'}</span>
        </button>

        <button
          type="button"
          onClick={onCycleLighting}
          className="bg-[#131c2c] hover:bg-[#1b2638] border border-[#243247] rounded-md px-2 py-1.5 text-xs font-pixel text-slate-200 flex items-center gap-1 whitespace-nowrap cursor-pointer"
          title={`Toggle Day / Evening / Night lighting (${lighting.toUpperCase()})`}
        >
          {lighting === 'day' ? (
            <IconSun className="w-3.5 h-3.5 text-[#f5c84c] shrink-0" />
          ) : lighting === 'evening' ? (
            <IconSunset className="w-3.5 h-3.5 text-orange-400 shrink-0" />
          ) : (
            <IconMoon className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
          )}
          <span className="hidden 2xl:inline uppercase">{lighting}</span>
        </button>

        <button
          type="button"
          onClick={onToggleMute}
          className="bg-[#131c2c] hover:bg-[#1b2638] border border-[#243247] rounded-md p-1.5 text-slate-200 cursor-pointer shrink-0"
          title={muted ? 'Unmute Sound' : 'Mute Sound'}
        >
          {muted ? (
            <IconSoundOff className="w-4 h-4 text-red-400" />
          ) : (
            <IconSoundOn className="w-4 h-4 text-emerald-300" />
          )}
        </button>

        <div className="h-5 w-px bg-[#243247] mx-0.5 shrink-0" />

        <button
          type="button"
          onClick={onOpenChat}
          className="bg-[#f5c84c] hover:bg-amber-300 text-[#1a1405] font-pixel font-bold text-xs px-2.5 py-1.5 rounded-md flex items-center gap-1.5 shadow whitespace-nowrap cursor-pointer"
          title="Open Team Chat"
        >
          <IconChat className="w-3.5 h-3.5 shrink-0" />
          <span>CHAT</span>
          {unreadChat > 0 && (
            <span className="bg-[#0d1422] text-[#f5c84c] px-1.5 py-0.5 rounded-full text-[9px] leading-none">
              {unreadChat}
            </span>
          )}
        </button>
      </div>
    </div>
  );
};
