import React, { useState } from 'react';
import {
  EMOTE_META,
  STATUS_META,
  type EmoteId,
  type UserStatus,
} from '../types/avatar';
import type { LightingMode } from '../types/office';
import { ZOOM_STEPS } from '../engine/renderer';
import {
  IconAvatar,
  IconDesk,
  IconEdit,
  IconMoon,
  IconMusic,
  IconSoundOff,
  IconSoundOn,
  IconSun,
  IconSunset,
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
  onOpenAvatarEditor: () => void;
  hasClaimedDesk: boolean;
  onOpenDeskEditor: () => void;
  isAdmin: boolean;
  adminEditMode: boolean;
  onToggleAdminEditor: () => void;
  demoMode: boolean;
  onToggleDemoRole?: () => void;
  zoomIndex: number;
  onZoomChange: (nextIdx: number) => void;
  onRecenter: () => void;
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
  onOpenAvatarEditor,
  hasClaimedDesk,
  onOpenDeskEditor,
  isAdmin,
  adminEditMode,
  onToggleAdminEditor,
  demoMode,
  onToggleDemoRole,
  zoomIndex,
  onZoomChange,
  onRecenter,
}) => {
  const [showStatusMenu, setShowStatusMenu] = useState(false);
  const [showEmotes, setShowEmotes] = useState(false);
  const [statusInput, setStatusInput] = useState(customStatus);

  const curMeta = STATUS_META[status];

  return (
    <div className="h-12 bg-[#141822] border-t border-slate-800 px-3 flex items-center justify-between gap-2 z-20 shrink-0">
      {/* Left: Status + Emotes + Avatar */}
      <div className="flex items-center gap-2 relative">
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setStatusInput(customStatus);
              setShowStatusMenu((s) => !s);
              setShowEmotes(false);
            }}
            className="bg-[#1d2434] hover:bg-[#252e42] border border-slate-700 rounded px-2.5 py-1.5 text-xs flex items-center gap-2 cursor-pointer"
          >
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: curMeta.dotColor }}
            />
            <span className="font-pixel text-[11px] text-slate-100">
              {curMeta.label}
            </span>
          </button>

          {showStatusMenu && (
            <div className="absolute bottom-11 left-0 w-60 bg-[#181e2c] border border-slate-700 rounded shadow-2xl p-2.5 space-y-2 z-40">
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
                          ? 'bg-slate-700 text-white'
                          : 'bg-[#121620] text-slate-300 hover:bg-slate-800'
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
                className="flex gap-1 pt-1 border-t border-slate-800"
              >
                <input
                  type="text"
                  maxLength={26}
                  value={statusInput}
                  onChange={(e) => setStatusInput(e.target.value)}
                  placeholder="Custom note..."
                  className="flex-1 bg-[#10141d] border border-slate-700 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-sky-400"
                />
                <button
                  type="submit"
                  className="bg-sky-500 text-slate-950 font-pixel text-[10px] font-bold px-2 rounded cursor-pointer"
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
              setShowEmotes((s) => !s);
              setShowStatusMenu(false);
            }}
            className="bg-[#1d2434] hover:bg-[#252e42] border border-slate-700 rounded px-2.5 py-1.5 text-xs font-pixel text-amber-300 cursor-pointer"
          >
            EMOTES [1-7]
          </button>

          {showEmotes && (
            <div className="absolute bottom-11 left-0 bg-[#181e2c] border border-slate-700 rounded shadow-2xl p-2 flex gap-1.5 z-40">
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
                    className="flex flex-col items-center px-2 py-1.5 rounded bg-[#121620] hover:bg-slate-800 border border-slate-800 cursor-pointer"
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
          className="bg-[#1d2434] hover:bg-[#252e42] border border-slate-700 rounded px-2.5 py-1.5 text-xs font-pixel text-slate-200 flex items-center gap-1.5 cursor-pointer"
        >
          <IconAvatar className="w-3.5 h-3.5 text-sky-300" />
          <span className="hidden sm:inline">AVATAR</span>
        </button>

        {hasClaimedDesk && (
          <button
            type="button"
            onClick={onOpenDeskEditor}
            className="bg-[#1d2434] hover:bg-[#252e42] border border-amber-500/40 rounded px-2.5 py-1.5 text-xs font-pixel text-amber-300 flex items-center gap-1.5 cursor-pointer"
          >
            <IconDesk className="w-3.5 h-3.5" />
            <span className="hidden md:inline">MY DESK</span>
          </button>
        )}

        {isAdmin && (
          <button
            type="button"
            onClick={onToggleAdminEditor}
            className={`border rounded px-2.5 py-1.5 text-xs font-pixel flex items-center gap-1.5 cursor-pointer ${
              adminEditMode
                ? 'bg-amber-500 text-slate-950 border-amber-400 font-bold'
                : 'bg-[#1d2434] hover:bg-[#252e42] border-slate-700 text-slate-200'
            }`}
          >
            <IconEdit className="w-3.5 h-3.5" />
            <span className="hidden md:inline">
              {adminEditMode ? 'EDITING OFFICE' : 'EDIT OFFICE'}
            </span>
          </button>
        )}
      </div>

      {/* Right: Lighting, Audio, Jukebox, Demo Role, Zoom */}
      <div className="flex items-center gap-1.5">
        {demoMode && onToggleDemoRole && (
          <button
            type="button"
            onClick={onToggleDemoRole}
            className="bg-[#1d2434] hover:bg-[#252e42] border border-slate-700 rounded px-2 py-1.5 text-[10px] font-pixel text-slate-300 cursor-pointer"
            title="Toggle Demo Role (Admin / Member) to test permissions"
          >
            ROLE: {isAdmin ? 'ADMIN' : 'MEMBER'}
          </button>
        )}

        <button
          type="button"
          onClick={onOpenJukebox}
          className={`border rounded px-2 py-1.5 text-xs font-pixel flex items-center gap-1.5 cursor-pointer ${
            jukeboxPlaying
              ? 'bg-pink-500/20 border-pink-500/50 text-pink-300'
              : 'bg-[#1d2434] hover:bg-[#252e42] border-slate-700 text-slate-300'
          }`}
          title="Lo-fi Jukebox"
        >
          <IconMusic className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">{jukeboxPlaying ? 'PLAYING' : 'LO-FI'}</span>
        </button>

        <button
          type="button"
          onClick={onCycleLighting}
          className="bg-[#1d2434] hover:bg-[#252e42] border border-slate-700 rounded px-2 py-1.5 text-xs font-pixel text-slate-200 flex items-center gap-1.5 cursor-pointer"
          title="Toggle Day / Evening / Night lighting"
        >
          {lighting === 'day' ? (
            <IconSun className="w-3.5 h-3.5 text-amber-300" />
          ) : lighting === 'evening' ? (
            <IconSunset className="w-3.5 h-3.5 text-orange-400" />
          ) : (
            <IconMoon className="w-3.5 h-3.5 text-indigo-300" />
          )}
          <span className="hidden sm:inline uppercase">{lighting}</span>
        </button>

        <button
          type="button"
          onClick={onToggleMute}
          className="bg-[#1d2434] hover:bg-[#252e42] border border-slate-700 rounded p-1.5 text-slate-200 cursor-pointer"
          title={muted ? 'Unmute Sound' : 'Mute Sound'}
        >
          {muted ? (
            <IconSoundOff className="w-4 h-4 text-red-400" />
          ) : (
            <IconSoundOn className="w-4 h-4 text-emerald-300" />
          )}
        </button>

        <div className="flex items-center bg-[#1d2434] border border-slate-700 rounded overflow-hidden">
          <button
            type="button"
            onClick={() => onZoomChange(Math.max(0, zoomIndex - 1))}
            className="px-2 py-1 text-xs font-pixel text-slate-300 hover:bg-slate-700 cursor-pointer"
            title="Zoom out"
          >
            -
          </button>
          <span className="px-1.5 text-[11px] font-pixel text-amber-300">
            {ZOOM_STEPS[zoomIndex]}x
          </span>
          <button
            type="button"
            onClick={() => onZoomChange(Math.min(ZOOM_STEPS.length - 1, zoomIndex + 1))}
            className="px-2 py-1 text-xs font-pixel text-slate-300 hover:bg-slate-700 cursor-pointer"
            title="Zoom in"
          >
            +
          </button>
        </div>

        <button
          type="button"
          onClick={onRecenter}
          className="bg-[#1d2434] hover:bg-[#252e42] border border-slate-700 rounded px-2 py-1.5 text-[10px] font-pixel text-slate-300 cursor-pointer"
          title="Recenter camera on avatar"
        >
          CENTER
        </button>
      </div>
    </div>
  );
};
