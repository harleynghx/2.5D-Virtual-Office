import React, { useMemo, useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { getCourseParTotal } from '../engine/golfCourses';
import type { UserProfile } from '../types/backend';
import type { GolfRoomAnnouncePayload, GolfScore } from '../types/realtime';
import { IconClose, IconGolf, IconUsers } from './PixelIcons';
import { AvatarPortrait } from './hud/AvatarPortrait';

interface GolfLobbyModalProps {
  profile: UserProfile;
  openRooms: GolfRoomAnnouncePayload[];
  joinedRoomId: string | null;
  golfScores: GolfScore[];
  onStartSolo: (opts: { totalHoles: 3 | 9; chaosMode: boolean }) => void;
  onCreateRoom: (opts: { totalHoles: 3 | 9; chaosMode: boolean }) => void;
  onJoinRoom: (room: GolfRoomAnnouncePayload) => void;
  onLeaveRoom: (roomId: string) => void;
  onStartRoom: (roomId: string) => void;
  onClose: () => void;
}

function formatParDelta(strokes: number, par: number): string {
  const delta = strokes - par;
  if (delta === 0) return 'E';
  return delta > 0 ? `+${delta}` : `${delta}`;
}

export const GolfLobbyModal: React.FC<GolfLobbyModalProps> = ({
  profile,
  openRooms,
  joinedRoomId,
  golfScores,
  onStartSolo,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onStartRoom,
  onClose,
}) => {
  const [tab, setTab] = useState<'play' | 'leaderboard'>('play');
  const [soloHoles, setSoloHoles] = useState<3 | 9>(9);
  const [roomHoles, setRoomHoles] = useState<3 | 9>(9);
  const [boardHoles, setBoardHoles] = useState<3 | 9>(9);

  const joinedRoom = useMemo(
    () => (joinedRoomId ? openRooms.find((r) => r.roomId === joinedRoomId) ?? null : null),
    [joinedRoomId, openRooms]
  );

  const lobbyRooms = useMemo(
    () => openRooms.filter((r) => r.status === 'lobby'),
    [openRooms]
  );

  const filteredScores = useMemo(
    () =>
      golfScores
        .filter((s) => s.holesPlayed === boardHoles)
        .sort(
          (a, b) =>
            a.totalStrokes - b.totalStrokes ||
            b.holeInOnes - a.holeInOnes ||
            a.createdAt.localeCompare(b.createdAt)
        )
        .slice(0, 20),
    [golfScores, boardHoles]
  );

  const isHost = joinedRoom?.hostId === profile.id;

  return (
    <Dialog.Root open onOpenChange={(next) => !next && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[3px]" />
        <Dialog.Content
          data-hud-modal="true"
          className="fixed top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-50 w-[min(46rem,calc(100vw-2rem))] max-h-[88vh] hud-glass-strong rounded-xl border border-emerald-400/30 overflow-hidden flex flex-col focus:outline-none text-slate-100 shadow-2xl"
        >
          {/* Header */}
          <div className="px-6 py-4 bg-gradient-to-r from-emerald-500/15 via-sky-500/10 to-transparent border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center shrink-0">
                <IconGolf className="w-6 h-6" />
              </div>
              <div className="min-w-0">
                <Dialog.Title className="font-pixel text-sm sm:text-base font-bold text-emerald-300 tracking-wide truncate">
                  SUNNY LINKS CHAMPIONSHIP GOLF
                </Dialog.Title>
                <Dialog.Description className="text-xs text-slate-300 mt-0.5 truncate">
                  9-Hole Par 3/4/5 parkland course · 7 clubs · True 3D ball flight &amp; wind
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close Sunny Links lobby"
                className="hud-focus-ring w-9 h-9 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer transition shrink-0"
              >
                <IconClose className="w-4 h-4" />
              </button>
            </Dialog.Close>
          </div>

          {/* Tab Bar */}
          <div className="px-6 pt-3 pb-2 flex items-center gap-2 border-b border-white/10 shrink-0">
            <button
              type="button"
              onClick={() => setTab('play')}
              className={`hud-focus-ring px-4 py-2 rounded-lg text-xs font-pixel tracking-wide cursor-pointer transition border ${
                tab === 'play'
                  ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-200'
                  : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.09]'
              }`}
            >
              PLAY
            </button>
            <button
              type="button"
              onClick={() => setTab('leaderboard')}
              className={`hud-focus-ring px-4 py-2 rounded-lg text-xs font-pixel tracking-wide cursor-pointer transition border flex items-center gap-2 ${
                tab === 'leaderboard'
                  ? 'bg-amber-500/25 border-amber-400/60 text-amber-200'
                  : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.09]'
              }`}
            >
              <span>LEADERBOARD</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-black/30 text-amber-200">
                {golfScores.length}
              </span>
            </button>
          </div>

          {/* Body */}
          <div className="p-6 overflow-y-auto space-y-5 flex-1">
            {tab === 'play' ? (
              <>
                {/* Joined Multiplayer Lobby View */}
                {joinedRoom ? (
                  <section className="rounded-xl bg-emerald-500/10 border border-emerald-400/40 p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-pixel text-xs text-emerald-300 tracking-wide flex items-center gap-2">
                          <span>{joinedRoom.hostName}&apos;S LOBBY</span>
                          <span className="px-2 py-0.5 rounded-md bg-sky-500/20 border border-sky-400/40 text-sky-200 text-[9px]">
                            {joinedRoom.totalHoles} HOLES · PAR {getCourseParTotal(joinedRoom.totalHoles)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-300 mt-1">
                          {isHost
                            ? 'You are hosting. Wait for teammates or start whenever ready!'
                            : `Waiting for ${joinedRoom.hostName} to tee off...`}
                        </p>
                      </div>
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-emerald-200 bg-black/30 px-3 py-1.5 rounded-lg border border-white/10">
                        <IconUsers className="w-4 h-4" />
                        <span>{joinedRoom.players.length} / 8</span>
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {joinedRoom.players.map((p) => (
                        <div
                          key={p.userId}
                          className="flex items-center gap-3 rounded-lg bg-slate-950/60 border border-white/10 px-3 py-2"
                        >
                          <AvatarPortrait avatar={p.avatar} name={p.displayName} size="sm" />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-white truncate flex items-center gap-1.5">
                              <span>{p.displayName}</span>
                              {p.userId === joinedRoom.hostId && (
                                <span className="font-pixel text-[8px] px-1.5 py-0.5 rounded bg-amber-500/25 text-amber-200 border border-amber-400/40">
                                  HOST
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400">Ready to putt</div>
                          </div>
                          <span
                            className="w-4 h-4 rounded-full border border-white/50 shadow shrink-0"
                            style={{ backgroundColor: p.color }}
                            title="Ball color"
                          />
                        </div>
                      ))}
                    </div>

                    <div className="flex items-center gap-2.5 pt-1">
                      {isHost && (
                        <button
                          type="button"
                          onClick={() => onStartRoom(joinedRoom.roomId)}
                          className="flex-1 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-emerald-950 font-pixel text-xs font-bold py-3 cursor-pointer transition shadow-lg"
                        >
                          START MATCH ({joinedRoom.players.length})
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onLeaveRoom(joinedRoom.roomId)}
                        className="rounded-xl bg-white/[0.08] hover:bg-white/[0.15] border border-white/15 text-slate-200 font-pixel text-xs py-3 px-5 cursor-pointer transition"
                      >
                        LEAVE LOBBY
                      </button>
                    </div>
                  </section>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Solo Run Card */}
                    <section className="rounded-xl bg-white/[0.04] border border-white/12 p-4 flex flex-col justify-between gap-4">
                      <div className="space-y-3">
                        <div>
                          <h3 className="font-pixel text-xs text-sky-300 tracking-wide">
                            SOLO RUN
                          </h3>
                          <p className="text-xs text-slate-300 mt-1">
                            Instant tee-off. Counts toward the team leaderboard!
                          </p>
                        </div>

                        <div className="space-y-2">
                          <div className="text-[11px] font-semibold text-slate-300">Course Length</div>
                          <div className="grid grid-cols-2 gap-2">
                            {([9, 3] as const).map((h) => (
                              <button
                                key={h}
                                type="button"
                                onClick={() => setSoloHoles(h)}
                                className={`py-2 px-3 rounded-lg border text-xs font-semibold cursor-pointer transition ${
                                  soloHoles === h
                                    ? 'bg-sky-500/25 border-sky-400 text-sky-100'
                                    : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.09]'
                                }`}
                              >
                                {h} Holes (Par {getCourseParTotal(h)})
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="rounded-lg bg-black/25 border border-white/10 px-3 py-2 text-[11px] text-slate-300">
                          Full bag included: Driver, 3W, 5I, 7I, PW, SW &amp; Putter with wind &amp; elevation contours.
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onStartSolo({ totalHoles: soloHoles, chaosMode: false })}
                        className="w-full rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-pixel text-xs font-bold py-3 cursor-pointer transition shadow-lg"
                      >
                        PLAY SOLO
                      </button>
                    </section>

                    {/* Host Multiplayer Room Card */}
                    <section className="rounded-xl bg-emerald-500/[0.07] border border-emerald-400/30 p-4 flex flex-col justify-between gap-4">
                      <div className="space-y-3">
                        <div>
                          <h3 className="font-pixel text-xs text-emerald-300 tracking-wide flex items-center gap-1.5">
                            <span>MULTIPLAYER ROOM</span>
                            <span className="px-1.5 py-0.5 rounded bg-orange-500/25 border border-orange-400/40 text-orange-200 text-[8px]">
                              UP TO 8
                            </span>
                          </h3>
                          <p className="text-xs text-slate-300 mt-1">
                            Everyone putts simultaneously. Broadcasts an invite banner to the office!
                          </p>
                        </div>

                        <div className="space-y-2">
                          <div className="text-[11px] font-semibold text-slate-300">Course Length</div>
                          <div className="grid grid-cols-2 gap-2">
                            {([9, 3] as const).map((h) => (
                              <button
                                key={h}
                                type="button"
                                onClick={() => setRoomHoles(h)}
                                className={`py-2 px-3 rounded-lg border text-xs font-semibold cursor-pointer transition ${
                                  roomHoles === h
                                    ? 'bg-emerald-500/25 border-emerald-400 text-emerald-100'
                                    : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.09]'
                                }`}
                              >
                                {h} Holes (Par {getCourseParTotal(h)})
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="rounded-lg bg-black/25 border border-emerald-400/20 px-3 py-2 text-[11px] text-emerald-100">
                          Pure championship rules — no random power-ups. Everyone plays simultaneously.
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onCreateRoom({ totalHoles: roomHoles, chaosMode: false })}
                        className="w-full rounded-xl bg-emerald-400 hover:bg-emerald-300 text-emerald-950 font-pixel text-xs font-bold py-3 cursor-pointer transition shadow-lg"
                      >
                        CREATE ROOM
                      </button>
                    </section>
                  </div>
                )}

                {/* Open Rooms List */}
                {!joinedRoom && (
                  <section className="space-y-2.5">
                    <div className="flex items-center justify-between px-1">
                      <h3 className="font-pixel text-[11px] text-slate-300 tracking-wide">
                        OPEN LOBBIES ({lobbyRooms.length})
                      </h3>
                      <span className="text-[11px] text-slate-400">Auto-refreshes live</span>
                    </div>

                    {lobbyRooms.length === 0 ? (
                      <div className="rounded-xl bg-white/[0.03] border border-dashed border-white/15 px-4 py-6 text-center text-xs text-slate-400">
                        No open lobbies right now. Create one above to challenge teammates!
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {lobbyRooms.map((room) => (
                          <div
                            key={room.roomId}
                            className="rounded-xl bg-white/[0.05] border border-white/12 px-4 py-3 flex items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <AvatarPortrait
                                avatar={room.hostAvatar}
                                name={room.hostName}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-white truncate flex items-center gap-1.5">
                                  <span>{room.hostName}&apos;s Match</span>
                                </div>
                                <div className="text-[11px] text-slate-400">
                                  {room.totalHoles} Holes · {room.players.length}/8 players
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => onJoinRoom(room)}
                              disabled={room.players.length >= 8}
                              className="px-4 py-2 rounded-lg bg-emerald-400 hover:bg-emerald-300 disabled:opacity-40 text-emerald-950 font-pixel text-[10px] font-bold cursor-pointer transition shrink-0"
                            >
                              JOIN
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                )}
              </>
            ) : (
              /* Leaderboard Tab */
              <section className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {([9, 3] as const).map((h) => (
                      <button
                        key={h}
                        type="button"
                        onClick={() => setBoardHoles(h)}
                        className={`px-3.5 py-1.5 rounded-lg border text-xs font-pixel cursor-pointer transition ${
                          boardHoles === h
                            ? 'bg-amber-500/25 border-amber-400 text-amber-100'
                            : 'bg-white/[0.04] border-white/10 text-slate-300 hover:bg-white/[0.09]'
                        }`}
                      >
                        {h} HOLES
                      </button>
                    ))}
                  </div>
                  <span className="text-[11px] text-slate-400">
                    Lowest total strokes wins · Par {getCourseParTotal(boardHoles)}
                  </span>
                </div>

                {filteredScores.length === 0 ? (
                  <div className="rounded-xl bg-white/[0.03] border border-dashed border-white/15 px-4 py-10 text-center text-xs text-slate-400">
                    No {boardHoles}-hole scores recorded yet. Finish a round to claim #1!
                  </div>
                ) : (
                  <div className="rounded-xl border border-white/10 overflow-hidden bg-slate-950/45">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-white/[0.05] text-[10px] font-pixel text-slate-300 border-b border-white/10">
                          <th className="py-2.5 px-3 w-12">RANK</th>
                          <th className="py-2.5 px-3">PLAYER</th>
                          <th className="py-2.5 px-3 text-right">STROKES</th>
                          <th className="py-2.5 px-3 text-right">PAR</th>
                          <th className="py-2.5 px-3 text-center">HIO</th>
                          <th className="py-2.5 px-3 text-right">MODE</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredScores.map((s, idx) => {
                          const isMe = s.userId === profile.id;
                          const delta = s.totalStrokes - s.parTotal;
                          const rankBadge =
                            idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`;
                          return (
                            <tr
                              key={s.id}
                              className={`border-b border-white/5 last:border-b-0 ${
                                isMe ? 'bg-emerald-500/12' : 'hover:bg-white/[0.04]'
                              }`}
                            >
                              <td className="py-2.5 px-3 font-pixel text-[11px] text-slate-200">
                                {rankBadge}
                              </td>
                              <td className="py-2.5 px-3 font-semibold text-white">
                                {s.playerName}
                                {isMe && (
                                  <span className="ml-1.5 text-[9px] font-pixel px-1.5 py-0.5 rounded bg-emerald-500/25 text-emerald-200">
                                    YOU
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-3 text-right font-mono font-bold text-white">
                                {s.totalStrokes}
                              </td>
                              <td
                                className={`py-2.5 px-3 text-right font-mono font-bold ${
                                  delta < 0
                                    ? 'text-emerald-300'
                                    : delta === 0
                                    ? 'text-sky-300'
                                    : 'text-rose-300'
                                }`}
                              >
                                {formatParDelta(s.totalStrokes, s.parTotal)}
                              </td>
                              <td className="py-2.5 px-3 text-center text-amber-200 font-mono">
                                {s.holeInOnes > 0 ? `🎯 ${s.holeInOnes}` : '—'}
                              </td>
                              <td className="py-2.5 px-3 text-right">
                                <div className="inline-flex items-center gap-1">
                                  {s.multiplayer && (
                                    <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-200 border border-sky-400/35 font-pixel text-[8px]">
                                      MP
                                    </span>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            )}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
