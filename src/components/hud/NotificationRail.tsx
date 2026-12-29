import React from 'react';
import { AnimatePresence, m } from 'motion/react';
import type { ConnectionStatus } from '../../types/backend';
import type { AvatarConfig } from '../../types/avatar';
import type { DuelInvitePayload, GolfRoomAnnouncePayload } from '../../types/realtime';
import { IconGolf, IconRefresh, IconSword, IconWifiOff } from '../PixelIcons';
import { AvatarPortrait } from './AvatarPortrait';

interface OutgoingDuelState {
  duelId: string;
  targetId: string;
  targetName: string;
  targetAvatar: AvatarConfig;
}

interface NotificationRailProps {
  mode: 'demo' | 'supabase';
  connectionStatus: ConnectionStatus;
  onReconnect: () => void;
  outgoingDuel: OutgoingDuelState | null;
  onCancelOutgoingDuel: () => void;
  incomingDuel: DuelInvitePayload | null;
  onAcceptDuel: (invite: DuelInvitePayload) => void;
  onDeclineDuel: (invite: DuelInvitePayload) => void;
  featuredGolfRoom?: GolfRoomAnnouncePayload | null;
  onJoinGolfRoom?: (room: GolfRoomAnnouncePayload) => void;
  onDismissGolfRoom?: (roomId: string) => void;
}

export const NotificationRail: React.FC<NotificationRailProps> = ({
  mode,
  connectionStatus,
  onReconnect,
  outgoingDuel,
  onCancelOutgoingDuel,
  incomingDuel,
  onAcceptDuel,
  onDeclineDuel,
  featuredGolfRoom = null,
  onJoinGolfRoom,
  onDismissGolfRoom,
}) => {
  const showNetworkBanner = mode === 'supabase' && connectionStatus !== 'connected';

  if (!showNetworkBanner && !outgoingDuel && !incomingDuel && !featuredGolfRoom) return null;

  return (
    <div
      className="fixed top-4 left-1/2 -translate-x-1/2 z-40 flex flex-col items-center gap-2 pointer-events-none max-w-[calc(100vw-2rem)]"
      aria-live="polite"
    >
      <AnimatePresence>
        {showNetworkBanner && (
          <m.div
            key="net-banner"
            initial={{ opacity: 0, y: -12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className={`pointer-events-auto hud-glass-strong rounded-xl px-3.5 py-1.5 flex items-center gap-2.5 text-xs ${
              connectionStatus === 'offline'
                ? 'border-rose-400/50 text-rose-100'
                : 'border-amber-400/50 text-amber-100'
            }`}
          >
            {connectionStatus === 'offline' ? (
              <IconWifiOff className="w-3.5 h-3.5 text-rose-300 shrink-0" />
            ) : (
              <IconRefresh className="w-3.5 h-3.5 text-amber-300 shrink-0 animate-spin" />
            )}
            <span className="font-medium whitespace-nowrap">
              {connectionStatus === 'offline'
                ? 'Offline — waiting for network'
                : 'Reconnecting to office...'}
            </span>
            <button
              type="button"
              onClick={onReconnect}
              className="font-pixel text-[9px] px-2.5 py-1 rounded-lg border border-white/20 bg-white/10 hover:bg-white/20 cursor-pointer whitespace-nowrap"
            >
              {connectionStatus === 'offline' ? 'RECONNECT' : 'RETRY'}
            </button>
          </m.div>
        )}

        {outgoingDuel && (
          <m.div
            key={`out-${outgoingDuel.duelId}`}
            initial={{ opacity: 0, y: -12, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className="pointer-events-auto hud-glass-strong rounded-xl pl-2 pr-2.5 py-1.5 flex items-center gap-2.5 text-xs text-slate-100"
          >
            <AvatarPortrait
              avatar={outgoingDuel.targetAvatar}
              name={outgoingDuel.targetName}
              size="xs"
            />
            <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
            <span className="truncate max-w-[200px]">
              Waiting for <strong className="text-white">{outgoingDuel.targetName}</strong>...
            </span>
            <button
              type="button"
              onClick={onCancelOutgoingDuel}
              className="font-pixel text-[9px] px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 border border-white/15 cursor-pointer"
            >
              CANCEL
            </button>
          </m.div>
        )}

        {incomingDuel && (
          <m.div
            key={`in-${incomingDuel.duelId}`}
            initial={{ opacity: 0, y: -16, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 420, damping: 30 }}
            className="pointer-events-auto hud-glass-strong w-[min(22rem,calc(100vw-2rem))] rounded-xl p-3.5 border-rose-400/45 shadow-[0_0_36px_rgba(244,63,94,0.25)]"
            role="alert"
          >
            <div className="flex items-center gap-3">
              <div className="relative">
                <AvatarPortrait
                  avatar={incomingDuel.fromAvatar}
                  name={incomingDuel.fromName}
                  size="lg"
                />
                <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-md bg-rose-500 text-white flex items-center justify-center border border-[#0b101b]">
                  <IconSword className="w-3 h-3" />
                </span>
              </div>
              <div className="min-w-0">
                <div className="font-pixel text-[10px] text-rose-300 tracking-wide">
                  DUEL CHALLENGE
                </div>
                <div className="text-xs text-slate-200 mt-0.5 truncate">
                  <strong className="text-white">{incomingDuel.fromName}</strong> invited you to the Arena
                </div>
              </div>
            </div>
            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                onClick={() => onAcceptDuel(incomingDuel)}
                className="flex-1 font-pixel text-[10px] font-bold py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer transition"
              >
                ACCEPT
              </button>
              <button
                type="button"
                onClick={() => onDeclineDuel(incomingDuel)}
                className="flex-1 font-pixel text-[10px] py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-slate-200 cursor-pointer transition"
              >
                DECLINE
              </button>
            </div>
          </m.div>
        )}

        {featuredGolfRoom && onJoinGolfRoom && onDismissGolfRoom && (
          <m.div
            key={`golf-${featuredGolfRoom.roomId}`}
            initial={{ opacity: 0, y: -14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
            className="pointer-events-auto hud-glass-strong rounded-xl px-3.5 py-2 border-emerald-400/50 flex items-center gap-3 text-xs text-slate-100 shadow-[0_0_24px_rgba(74,222,128,0.22)]"
            role="status"
          >
            <IconGolf className="w-5 h-5 shrink-0" />
            <div className="min-w-0 leading-tight">
              <div className="font-semibold text-white truncate flex items-center gap-1.5">
                <span>{featuredGolfRoom.hostName} opened Golf</span>
              </div>
              <div className="text-[10px] text-slate-300">
                {featuredGolfRoom.totalHoles} Holes · {featuredGolfRoom.players.length}/8 joined
              </div>
            </div>
            <button
              type="button"
              onClick={() => onJoinGolfRoom(featuredGolfRoom)}
              className="font-pixel text-[10px] font-bold px-3 py-1.5 rounded-lg bg-emerald-400 hover:bg-emerald-300 text-emerald-950 cursor-pointer shrink-0 transition"
            >
              JOIN
            </button>
            <button
              type="button"
              onClick={() => onDismissGolfRoom(featuredGolfRoom.roomId)}
              className="font-pixel text-[9px] px-2 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-300 cursor-pointer shrink-0 transition"
            >
              DISMISS
            </button>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
};
