import React, { useEffect, useRef, useState } from 'react';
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
  IconHistory,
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
  lightingPref?: LightingMode | 'auto';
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
  canvasPaused?: boolean;
}

const CONTROL_PILL_BASE =
  'h-8 rounded-md bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 transition-colors cursor-pointer whitespace-nowrap';

const POPOVER_SURFACE =
  'bg-[#0b1220]/95 backdrop-blur-md border border-white/15 rounded-xl shadow-2xl';

const MENU_ROW_BASE =
  'w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md text-xs text-slate-200 hover:bg-white/[0.08] transition-colors cursor-pointer text-left';

export const BottomToolbar: React.FC<BottomToolbarProps> = ({
  status,
  customStatus,
  onChangeStatus,
  onChangeCustomStatus,
  onTriggerEmote,
  lighting,
  lightingPref,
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
  canvasPaused = false,
}) => {
  const [showStatusMenu, setShowStatusMenu] = useState(false);
  const [showEmotes, setShowEmotes] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [statusInput, setStatusInput] = useState(customStatus);

  const statusRef = useRef<HTMLDivElement>(null);
  const emotesRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);

  const closeAllMenus = () => {
    setShowStatusMenu(false);
    setShowEmotes(false);
    setShowMoreMenu(false);
  };

  useEffect(() => {
    if (canvasPaused) {
      closeAllMenus();
    }
  }, [canvasPaused]);

  useEffect(() => {
    if (!showStatusMenu && !showEmotes && !showMoreMenu) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (e.defaultPrevented) return;
        e.preventDefault();
        e.stopPropagation();
        closeAllMenus();
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (
        target &&
        !statusRef.current?.contains(target) &&
        !emotesRef.current?.contains(target) &&
        !moreRef.current?.contains(target)
      ) {
        closeAllMenus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, [showStatusMenu, showEmotes, showMoreMenu]);

  const curMeta = STATUS_META[status];
  const isAdmin = isAdminRole(userRole);
  const hasAdminOrDemoSection = isAdmin || (demoMode && Boolean(onToggleDemoRole));
  const moreHasActiveIndicator = ambientActive || jukeboxPlaying || adminEditMode;
  const isAutoLighting = lightingPref === 'auto';
  const lightingPhaseLabel =
    lighting === 'day' ? 'Day' : lighting === 'evening' ? 'Evening' : 'Night';
  const lightingLabel = isAutoLighting
    ? `Auto · ${lightingPhaseLabel}`
    : lightingPhaseLabel;
  const lightingTitle = isAutoLighting
    ? 'Lighting: Auto (local time) — click to cycle'
    : `Toggle Day / Evening / Night / Auto lighting (${lightingPhaseLabel.toUpperCase()})`;

  return (
    <div className="h-12 bg-[#0b1220]/85 backdrop-blur-md border-t border-white/10 px-3 flex items-center justify-between gap-2 z-40 shrink-0 overflow-visible relative">
      {/* Left Dock: Status, Emotes, Avatar, Arena, My Desk (max 5 visible) */}
      <div className="flex items-center gap-1.5 relative min-w-0">
        <div className="relative" ref={statusRef}>
          <button
            type="button"
            onClick={() => {
              const next = !showStatusMenu;
              setStatusInput(customStatus);
              setShowStatusMenu(next);
              setShowEmotes(false);
              setShowMoreMenu(false);
              if (next) onClosePopovers?.();
            }}
            aria-haspopup="menu"
            aria-expanded={showStatusMenu}
            aria-label={`Status: ${curMeta.label}`}
            title={
              customStatus
                ? `Status: ${curMeta.label} — ${customStatus}`
                : `Status: ${curMeta.label}`
            }
            className={`${CONTROL_PILL_BASE} px-2.5 text-xs flex items-center gap-2 ${
              showStatusMenu ? 'bg-white/[0.1] border-white/25' : ''
            }`}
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
            <div
              role="menu"
              aria-label="Set status"
              className={`absolute bottom-12 left-0 w-60 ${POPOVER_SURFACE} p-2.5 space-y-2 z-50`}
            >
              <div className="text-[10px] font-pixel text-slate-400 tracking-wide">
                SET STATUS
              </div>
              <div className="grid grid-cols-2 gap-1">
                {(Object.keys(STATUS_META) as UserStatus[]).map((st) => {
                  const m = STATUS_META[st];
                  const active = status === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      role="menuitemradio"
                      aria-checked={active}
                      onClick={() => {
                        onChangeStatus(st);
                        setShowStatusMenu(false);
                      }}
                      className={`px-2 py-1.5 rounded-md text-xs flex items-center gap-1.5 border transition-colors cursor-pointer ${
                        active
                          ? 'bg-amber-400/15 border-amber-400/50 text-amber-200'
                          : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/10 text-slate-300'
                      }`}
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: m.dotColor }}
                      />
                      <span className="truncate">{m.label}</span>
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
                className="flex gap-1.5 pt-2 border-t border-white/10"
              >
                <input
                  type="text"
                  maxLength={26}
                  value={statusInput}
                  onChange={(e) => setStatusInput(e.target.value)}
                  placeholder="Custom note..."
                  aria-label="Custom status note"
                  className="flex-1 min-w-0 bg-[#070b13]/80 border border-white/10 rounded-md px-2 py-1 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60"
                />
                <button
                  type="submit"
                  className="bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/50 text-amber-200 font-pixel text-[10px] font-bold px-2.5 rounded-md cursor-pointer transition-colors"
                >
                  OK
                </button>
              </form>
            </div>
          )}
        </div>

        <div className="relative" ref={emotesRef}>
          <button
            type="button"
            onClick={() => {
              const next = !showEmotes;
              setShowEmotes(next);
              setShowStatusMenu(false);
              setShowMoreMenu(false);
              if (next) onClosePopovers?.();
            }}
            aria-haspopup="menu"
            aria-expanded={showEmotes}
            aria-label="Emotes"
            title="Emotes (Keys 1-7)"
            className={`${CONTROL_PILL_BASE} px-2.5 text-[11px] font-pixel text-amber-200 flex items-center ${
              showEmotes ? 'bg-amber-400/15 border-amber-400/50' : ''
            }`}
          >
            EMOTES
          </button>

          {showEmotes && (
            <div
              role="menu"
              aria-label="Emotes"
              className={`absolute bottom-12 left-0 ${POPOVER_SURFACE} p-2 flex gap-1.5 z-50`}
            >
              {(Object.keys(EMOTE_META) as EmoteId[]).map((id) => {
                const em = EMOTE_META[id];
                return (
                  <button
                    key={id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onTriggerEmote(id);
                      setShowEmotes(false);
                    }}
                    className="flex flex-col items-center px-2 py-1.5 rounded-md bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 transition-colors cursor-pointer"
                    title={`${em.label} (${em.key})`}
                    aria-label={`${em.label} (Key ${em.key})`}
                  >
                    <span className="text-base leading-none">{em.icon}</span>
                    <span className="text-[9px] font-pixel text-slate-400 mt-1">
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
          onClick={() => {
            closeAllMenus();
            onOpenAvatarEditor();
          }}
          className={`${CONTROL_PILL_BASE} px-2.5 text-[11px] font-pixel text-slate-200 flex items-center gap-1.5`}
          title="Avatar Studio"
          aria-label="Avatar Studio"
        >
          <IconAvatar className="w-3.5 h-3.5 text-sky-300 shrink-0" />
          <span className="hidden md:inline">AVATAR</span>
        </button>

        {onOpenPracticeArena && (
          <button
            type="button"
            onClick={() => {
              closeAllMenus();
              onOpenPracticeArena();
            }}
            className="h-8 rounded-md bg-white/[0.04] hover:bg-rose-500/15 border border-white/10 hover:border-rose-400/40 px-2.5 text-[11px] font-pixel text-rose-200 flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            title="Solo Weapon Practice & Sparring (0 network usage)"
            aria-label="Practice Arena"
          >
            <IconSwords className="w-3.5 h-3.5 text-rose-300 shrink-0" />
            <span className="hidden md:inline">ARENA</span>
          </button>
        )}

        {hasClaimedDesk && (
          <button
            type="button"
            onClick={() => {
              closeAllMenus();
              onOpenDeskEditor();
            }}
            className="h-8 rounded-md bg-amber-400/10 hover:bg-amber-400/20 border border-amber-400/40 px-2.5 text-[11px] font-pixel text-amber-200 flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            title="Customize My Desk"
            aria-label="Customize My Desk"
          >
            <IconDesk className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden lg:inline">DESK</span>
          </button>
        )}
      </div>

      {/* Right Dock: Focus, Map, Mute, More, Divider + Chat CTA (5 items total) */}
      <div className="flex items-center gap-1.5 shrink-0">
        {onTogglePomodoro && (
          <button
            type="button"
            onClick={() => {
              closeAllMenus();
              onTogglePomodoro();
            }}
            className={`h-8 border rounded-md px-2.5 text-[11px] font-pixel flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              pomodoroRunning
                ? pomodoroPhase === 'break'
                  ? 'bg-emerald-400/15 border-emerald-400/50 text-emerald-200'
                  : 'bg-amber-400/15 border-amber-400/50 text-amber-200'
                : pomodoroLabel
                ? 'bg-amber-400/10 border-amber-400/35 text-amber-200'
                : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/10 text-slate-200'
            }`}
            title={
              pomodoroLabel
                ? `Focus Timer (${pomodoroPhase === 'break' ? 'Break' : 'Focus'} ${pomodoroLabel})`
                : 'Focus Timer (Pomodoro)'
            }
            aria-label={
              pomodoroLabel
                ? `Focus Timer: ${pomodoroPhase === 'break' ? 'Break' : 'Focus'} ${pomodoroLabel}`
                : 'Focus Timer'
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
              <span className="hidden md:inline">FOCUS</span>
            )}
          </button>
        )}

        {onToggleMinimap && (
          <button
            type="button"
            onClick={() => {
              closeAllMenus();
              onToggleMinimap();
            }}
            aria-pressed={minimapOpen}
            aria-label="Toggle Minimap"
            className={`h-8 border rounded-md px-2.5 text-[11px] font-pixel flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
              minimapOpen
                ? 'bg-sky-400/15 border-sky-400/50 text-sky-200'
                : 'bg-white/[0.04] hover:bg-white/[0.08] border-white/10 text-slate-200'
            }`}
            title="Toggle Minimap (M)"
          >
            <IconMap className={`w-3.5 h-3.5 shrink-0 ${minimapOpen ? 'text-sky-300' : ''}`} />
            <span className="hidden md:inline">MAP</span>
          </button>
        )}

        <button
          type="button"
          onClick={onToggleMute}
          aria-pressed={muted}
          aria-label={muted ? 'Unmute Sound' : 'Mute Sound'}
          title={muted ? 'Unmute Sound' : 'Mute Sound'}
          className={`${CONTROL_PILL_BASE} w-8 h-8 flex items-center justify-center shrink-0`}
        >
          {muted ? (
            <IconSoundOff className="w-4 h-4 text-red-400" />
          ) : (
            <IconSoundOn className="w-4 h-4 text-emerald-300" />
          )}
        </button>

        <div className="relative" ref={moreRef}>
          <button
            type="button"
            onClick={() => {
              const next = !showMoreMenu;
              setShowMoreMenu(next);
              setShowStatusMenu(false);
              setShowEmotes(false);
              if (next) onClosePopovers?.();
            }}
            aria-haspopup="menu"
            aria-expanded={showMoreMenu}
            aria-label="More controls"
            title="Audio, world & admin controls"
            className={`${CONTROL_PILL_BASE} px-2.5 text-[11px] font-pixel flex items-center gap-1.5 ${
              showMoreMenu
                ? 'bg-white/[0.1] border-white/25 text-white'
                : 'text-slate-200'
            }`}
          >
            <span>MORE</span>
            {moreHasActiveIndicator && (
              <span
                className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0"
                aria-hidden="true"
              />
            )}
            <span
              className={`text-[9px] text-slate-400 leading-none transition-transform ${
                showMoreMenu ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            >
              ▾
            </span>
          </button>

          {showMoreMenu && (
            <div
              role="menu"
              aria-label="More controls"
              className={`absolute bottom-12 right-0 w-60 ${POPOVER_SURFACE} p-2 space-y-2 z-50`}
            >
              {/* Audio Section */}
              <div className="space-y-0.5">
                <div className="px-2 pt-0.5 pb-1 text-[10px] font-pixel text-slate-400 tracking-wide">
                  AUDIO
                </div>

                {onToggleAmbient && (
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onToggleAmbient();
                      setShowMoreMenu(false);
                    }}
                    title="Ambient Soundscape Mixer"
                    className={MENU_ROW_BASE}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <IconRain
                        className={`w-3.5 h-3.5 shrink-0 ${
                          ambientActive ? 'text-sky-300' : 'text-slate-400'
                        }`}
                      />
                      <span className="truncate">Ambient Mixer</span>
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      {ambientActive && (
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-sky-400"
                          aria-hidden="true"
                        />
                      )}
                      <span
                        className={`font-pixel text-[9px] ${
                          ambientActive ? 'text-sky-300' : 'text-slate-500'
                        }`}
                      >
                        {ambientActive ? 'ON' : 'OPEN'}
                      </span>
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onOpenJukebox();
                    setShowMoreMenu(false);
                  }}
                  title="Lo-fi Jukebox"
                  className={MENU_ROW_BASE}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <IconMusic
                      className={`w-3.5 h-3.5 shrink-0 ${
                        jukeboxPlaying ? 'text-pink-300' : 'text-slate-400'
                      }`}
                    />
                    <span className="truncate">Lo-fi Jukebox</span>
                  </span>
                  <span
                    className={`font-pixel text-[9px] shrink-0 ${
                      jukeboxPlaying ? 'text-pink-300' : 'text-slate-500'
                    }`}
                  >
                    {jukeboxPlaying ? 'PLAYING' : 'OPEN'}
                  </span>
                </button>
              </div>

              <div className="h-px bg-white/10" />

              {/* World Section */}
              <div className="space-y-0.5">
                <div className="px-2 pt-0.5 pb-1 text-[10px] font-pixel text-slate-400 tracking-wide">
                  WORLD
                </div>

                <button
                  type="button"
                  role="menuitem"
                  onClick={onCycleLighting}
                  title={lightingTitle}
                  className={MENU_ROW_BASE}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    {lighting === 'day' ? (
                      <IconSun className="w-3.5 h-3.5 text-[#f5c84c] shrink-0" />
                    ) : lighting === 'evening' ? (
                      <IconSunset className="w-3.5 h-3.5 text-orange-400 shrink-0" />
                    ) : (
                      <IconMoon className="w-3.5 h-3.5 text-indigo-300 shrink-0" />
                    )}
                    <span className="truncate">Lighting</span>
                  </span>
                  <span
                    className={`flex items-center gap-1 font-pixel text-[9px] shrink-0 ${
                      isAutoLighting ? 'text-sky-300' : 'text-slate-300'
                    }`}
                  >
                    {isAutoLighting && (
                      <IconHistory className="w-2.5 h-2.5 text-sky-300/90 shrink-0" aria-hidden="true" />
                    )}
                    <span>{lightingLabel}</span>
                  </span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onRespawn();
                    setShowMoreMenu(false);
                  }}
                  title="Respawn at office spawn point (unstuck)"
                  className={MENU_ROW_BASE}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <IconRespawn className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
                    <span className="truncate">Respawn at Spawn</span>
                  </span>
                </button>
              </div>

              {/* Admin / Demo Section */}
              {hasAdminOrDemoSection && (
                <>
                  <div className="h-px bg-white/10" />
                  <div className="space-y-0.5">
                    <div className="px-2 pt-0.5 pb-1 text-[10px] font-pixel text-slate-400 tracking-wide">
                      ADMIN / DEMO
                    </div>

                    {isAdmin && (
                      <>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            onToggleAdminEditor();
                            setShowMoreMenu(false);
                          }}
                          title={adminEditMode ? 'Close Map Editor' : 'Open Map Editor'}
                          className={`${MENU_ROW_BASE} ${
                            adminEditMode
                              ? 'bg-amber-400/15 border border-amber-400/50 text-amber-200 hover:bg-amber-400/20'
                              : ''
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <IconEdit
                              className={`w-3.5 h-3.5 shrink-0 ${
                                adminEditMode ? 'text-amber-300' : 'text-slate-400'
                              }`}
                            />
                            <span className="truncate">Map Editor</span>
                          </span>
                          <span
                            className={`font-pixel text-[9px] shrink-0 ${
                              adminEditMode ? 'text-amber-200' : 'text-slate-500'
                            }`}
                          >
                            {adminEditMode ? 'OPEN' : 'OFF'}
                          </span>
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            onOpenRoleManager();
                            setShowMoreMenu(false);
                          }}
                          title="Roles & Access Control"
                          className={MENU_ROW_BASE}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <IconShield className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                            <span className="truncate">Roles & Access</span>
                          </span>
                        </button>
                      </>
                    )}

                    {demoMode && onToggleDemoRole && (
                      <div className="pt-1 px-1">
                        <button
                          type="button"
                          role="menuitem"
                          onClick={onToggleDemoRole}
                          title="Cycle Demo Role (Owner / Admin / Member) to test permissions"
                          className="w-full h-7 rounded-md bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-[10px] font-pixel text-slate-300 flex items-center justify-center cursor-pointer transition-colors"
                        >
                          ROLE: {userRole.toUpperCase()}
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>

        <div className="h-5 w-px bg-white/10 mx-0.5 shrink-0" />

        <button
          type="button"
          onClick={() => {
            closeAllMenus();
            onOpenChat();
          }}
          className="h-8 bg-[#f5c84c] hover:bg-amber-300 text-[#1a1405] font-pixel font-bold text-[11px] px-3 rounded-md flex items-center gap-1.5 shadow whitespace-nowrap cursor-pointer transition-colors"
          title="Open Team Chat"
          aria-label={unreadChat > 0 ? `Open Team Chat (${unreadChat} unread)` : 'Open Team Chat'}
        >
          <IconChat className="w-3.5 h-3.5 shrink-0" />
          <span>CHAT</span>
          {unreadChat > 0 && (
            <span className="bg-[#0b1220] text-[#f5c84c] px-1.5 py-0.5 rounded-full text-[9px] leading-none tabular-nums">
              {unreadChat}
            </span>
          )}
        </button>
      </div>
    </div>
  );
};
