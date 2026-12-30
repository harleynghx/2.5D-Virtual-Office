import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast as sonnerToast } from 'sonner';
import { soundEngine } from './audio/soundEngine';
import { createBackend, isSupabaseConfigured } from './backend/createBackend';
import { ArcadeGameModal, type ArcadeMode } from './components/ArcadeGameModal';
import { AuthScreen } from './components/AuthScreen';
import { AvatarEditorModal } from './components/AvatarEditorModal';
import { ChangelogModal } from './components/ChangelogModal';
import { DartboardModal } from './components/DartboardModal';
import { DeskEditorModal } from './components/DeskEditorModal';
import { ElevatorModal, FloorSwitcher } from './components/FloorSwitcher';
import type { DuelArenaHandle, DuelParticipant } from './components/DuelArena';
const DuelArena = React.lazy(() =>
  import('./components/DuelArena').then((m) => ({ default: m.DuelArena }))
);
import type { GolfArenaHandle } from './components/GolfArena';
const GolfArena = React.lazy(() =>
  import('./components/GolfArena').then((m) => ({ default: m.GolfArena }))
);
import { GolfLobbyModal } from './components/GolfLobbyModal';
import { GOLF_BALL_COLORS } from './engine/golfCourses';
import { DuelConfirmModal } from './components/hud/DuelConfirmModal';
import { HudShell } from './components/hud/HudShell';
import { JukeboxModal } from './components/JukeboxModal';
import { KrustyKashConfigModal } from './components/KrustyKashConfigModal';
import { MapEditorStudio } from './components/MapEditorStudio';
import { OfficeCanvas, type OfficeCanvasHandle } from './components/OfficeCanvas';
import { PingPongModal } from './components/PingPongModal';
import { RoleManagerModal } from './components/RoleManagerModal';
import { RouletteModal } from './components/RouletteModal';
import { SignboardEditorModal } from './components/SignboardEditorModal';
import { WhiteboardModal } from './components/WhiteboardModal';
import { recordGymActivity, type GymActivityKey } from './data/dailyRituals';
import { cloneLayout, createDefaultOfficeLayout } from './data/defaultOffice';
import { CURRENT_VERSION } from './data/changelog';
import { useHudStore } from './store/hudStore';
import {
  loadInitialCameraState,
  type CameraState,
  type ViewMode,
} from './engine/camera';
import { getGlobalOfficeTime } from './engine/globalTime';
import { ensureLowerFloor } from './engine/lowerFloor';
import {
  DEFAULT_FLOOR_ID,
  findDeskFloorId,
  findFloorArrivalSpot,
  getFloorAsLayout,
  getLayoutFloors,
} from './engine/floorUtils';
import {
  loadSavedLocalSpot,
  saveLocalSpot,
  tileCenterPx,
} from './engine/simulation';
import {
  AVATAR_SKIN_META,
  type AvatarConfig,
  type EmoteId,
  type HeldItem,
  type UserStatus,
} from './types/avatar';
import {
  MEME_SOUNDS,
  SOUNDBOARD_COOLDOWN_MS,
  type MemeSoundId,
} from './types/soundboard';
import {
  computeCombinedMultiplier,
  computeEffectiveKrustyKash,
  DEFAULT_KRUSTY_KASH_CONFIG,
  type KrustyKashConfig,
} from './types/krustyKash';
import {
  isAdminRole,
  isOwnerRole,
  type ConnectionStatus,
  type OfficeBackend,
  type UserProfile,
  type UserRole,
} from './types/backend';
import {
  getSignboardFootprint,
  type DeskAssignment,
  type DeskCustomization,
  type FurnitureItem,
  type LightingMode,
  type OfficeLayout,
  type SignboardConfig,
} from './types/office';
import type {
  ChatMessage,
  DartScore,
  DuelInvitePayload,
  GolfLobbyPlayer,
  GolfRoomAnnouncePayload,
  GolfScore,
  PresenceState,
  WhiteboardBatchPayload,
  WhiteboardSticky,
  WhiteboardStroke,
} from './types/realtime';

export const App: React.FC = () => {
  const supabaseAvailable = isSupabaseConfigured();
  const [backend, setBackend] = useState<OfficeBackend>(() => createBackend(false));
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [booting, setBooting] = useState(true);
  const [snapshotLoaded, setSnapshotLoaded] = useState(false);

  const [layout, setLayout] = useState<OfficeLayout>(() =>
    ensureLowerFloor(createDefaultOfficeLayout())
  );
  const [peers, setPeers] = useState<Record<string, PresenceState>>({});
  const peersRef = useRef<Record<string, PresenceState>>({});
  peersRef.current = peers;
  const [deskAssignments, setDeskAssignments] = useState<DeskAssignment[]>([]);
  const [deskCustomizations, setDeskCustomizations] = useState<
    Record<string, DeskCustomization>
  >({});
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [whiteboardStrokes, setWhiteboardStrokes] = useState<WhiteboardStroke[]>([]);
  const [whiteboardStickies, setWhiteboardStickies] = useState<WhiteboardSticky[]>([]);
  const [liveStrokes, setLiveStrokes] = useState<Record<string, WhiteboardBatchPayload>>({});
  const [dartScores, setDartScores] = useState<DartScore[]>([]);
  const [golfScores, setGolfScores] = useState<GolfScore[]>([]);
  const [krustyKashConfig, setKrustyKashConfig] = useState<KrustyKashConfig>(
    DEFAULT_KRUSTY_KASH_CONFIG
  );

  // Local UI state
  const [unreadChat, setUnreadChat] = useState(0);
  const [globalLighting, setGlobalLighting] = useState<LightingMode>(
    () => getGlobalOfficeTime().lighting
  );
  const [lightingOverride, setLightingOverride] = useState<LightingMode | null>(null);
  const lighting: LightingMode = lightingOverride ?? globalLighting;
  const [muted, setMuted] = useState<boolean>(() => soundEngine.isMuted());
  const [zoomIndex, setZoomIndex] = useState(0); // 0 = Fit whole office
  const [jukeboxState, setJukeboxState] = useState({ playing: false, trackIndex: 0 });
  const [floorLampStates, setFloorLampStates] = useState<Record<string, boolean>>({});

  // Sync office lighting to the deterministic 30-minute global UTC cycle (only updates state on phase change)
  useEffect(() => {
    const id = window.setInterval(() => {
      const next = getGlobalOfficeTime().lighting;
      setGlobalLighting((prev) => (prev === next ? prev : next));
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  // Local presence state mirror
  const [localPresence, setLocalPresence] = useState<PresenceState | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('connected');

  // Modals
  const [showAvatarModal, setShowAvatarModal] = useState(false);
  const [deskModalId, setDeskModalId] = useState<string | null>(null);
  const [showWhiteboard, setShowWhiteboard] = useState(false);
  const [showJukebox, setShowJukebox] = useState(false);
  const [showPingPong, setShowPingPong] = useState(false);
  const [showDartboard, setShowDartboard] = useState(false);
  const [showGolfLobby, setShowGolfLobby] = useState(false);
  const [showRoleManager, setShowRoleManager] = useState(false);
  const [showKrustyKashConfig, setShowKrustyKashConfig] = useState(false);
  const [signboardModalId, setSignboardModalId] = useState<string | null>(null);
  const [showChangelog, setShowChangelog] = useState(false);
  const [hasUnseenChangelog, setHasUnseenChangelog] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('vo:seen_version') !== CURRENT_VERSION;
    } catch {
      return false;
    }
  });

  const openChangelog = useCallback(() => {
    setShowChangelog(true);
    setHasUnseenChangelog(false);
    try {
      window.localStorage.setItem('vo:seen_version', CURRENT_VERSION);
    } catch {
      // ignore storage failure
    }
  }, []);

  // Full-screen Map Editor Studio state
  const [adminEditMode, setAdminEditMode] = useState(false);

  // Separate-screen multi-floor state
  const [showElevatorModal, setShowElevatorModal] = useState(false);
  const [arcadeModalMode, setArcadeModalMode] = useState<ArcadeMode | null>(null);
  const [showRoulette, setShowRoulette] = useState(false);
  const [activeFloorId, setActiveFloorId] = useState<string>(() => {
    try {
      const q = new URLSearchParams(window.location.search).get('floor');
      return q && q.trim() ? q.trim() : DEFAULT_FLOOR_ID;
    } catch {
      return DEFAULT_FLOOR_ID;
    }
  });
  const activeFloorIdRef = useRef(activeFloorId);
  activeFloorIdRef.current = activeFloorId;

  // Duel challenge & arena state
  const [challengeTarget, setChallengeTarget] = useState<PresenceState | null>(null);
  const [incomingDuel, setIncomingDuel] = useState<DuelInvitePayload | null>(null);
  const [outgoingDuel, setOutgoingDuel] = useState<{
    duelId: string;
    targetId: string;
    targetName: string;
    targetAvatar: AvatarConfig;
  } | null>(null);
  const [activeDuel, setActiveDuel] = useState<{
    duelId: string;
    isHost: boolean;
    opponent: DuelParticipant;
  } | null>(null);

  const duelArenaHandleRef = useRef<DuelArenaHandle | null>(null);
  const rewardedDuelIdsRef = useRef<Set<string>>(new Set());
  const activeDuelRef = useRef(activeDuel);
  activeDuelRef.current = activeDuel;
  const outgoingDuelRef = useRef(outgoingDuel);
  outgoingDuelRef.current = outgoingDuel;
  const incomingDuelRef = useRef(incomingDuel);
  incomingDuelRef.current = incomingDuel;

  // Sunny Links 3D Mini-Golf Lobby & Match state
  const [openGolfRooms, setOpenGolfRooms] = useState<Record<string, GolfRoomAnnouncePayload>>({});
  const [joinedGolfRoomId, setJoinedGolfRoomId] = useState<string | null>(null);
  const [dismissedGolfRoomIds, setDismissedGolfRoomIds] = useState<Set<string>>(() => new Set());
  const [activeGolfMatch, setActiveGolfMatch] = useState<{
    roomId: string;
    hostId: string;
    isSolo: boolean;
    chaosMode: boolean;
    totalHoles: 3 | 9;
    players: GolfLobbyPlayer[];
  } | null>(null);

  const golfArenaHandleRef = useRef<GolfArenaHandle | null>(null);
  const activeGolfMatchRef = useRef(activeGolfMatch);
  activeGolfMatchRef.current = activeGolfMatch;
  const openGolfRoomsRef = useRef(openGolfRooms);
  openGolfRoomsRef.current = openGolfRooms;
  const joinedGolfRoomIdRef = useRef(joinedGolfRoomId);
  joinedGolfRoomIdRef.current = joinedGolfRoomId;

  // Auto-prune stale Golf lobbies (>8s since last heartbeat)
  useEffect(() => {
    const id = window.setInterval(() => {
      const now = Date.now();
      setOpenGolfRooms((prev) => {
        let changed = false;
        const next: Record<string, GolfRoomAnnouncePayload> = {};
        for (const [rid, room] of Object.entries(prev)) {
          const isMyHosted = rid === joinedGolfRoomIdRef.current && room.hostId === profile?.id;
          if (room.status === 'closed' || (!isMyHosted && now - room.sentAt > 8000)) {
            changed = true;
          } else {
            next[rid] = room;
          }
        }
        return changed ? next : prev;
      });
    }, 2000);
    return () => window.clearInterval(id);
  }, [profile?.id]);

  // Host heartbeat so teammates always see open Golf lobbies
  useEffect(() => {
    if (!joinedGolfRoomId || activeGolfMatch || !profile) return;
    const room = openGolfRooms[joinedGolfRoomId];
    if (!room || room.hostId !== profile.id || room.status !== 'lobby') return;
    const send = () => {
      const cur = openGolfRoomsRef.current[joinedGolfRoomId];
      if (cur && cur.hostId === profile.id && cur.status === 'lobby') {
        backend.broadcastGolfRoomAnnounce({ ...cur, sentAt: Date.now() });
      }
    };
    send();
    const id = window.setInterval(send, 2500);
    return () => window.clearInterval(id);
  }, [joinedGolfRoomId, activeGolfMatch, profile, backend, openGolfRooms[joinedGolfRoomId ?? '']?.hostId]);

  // Duel disconnect cleanup & invite expiry timers
  useEffect(() => {
    if (!activeDuel) return;
    const oppId = activeDuel.opponent.userId;
    if (peers[oppId]) return;
    const timer = window.setTimeout(() => {
      if (activeDuelRef.current?.duelId === activeDuel.duelId) {
        duelArenaHandleRef.current?.applyDuelEnd({
          duelId: activeDuel.duelId,
          winnerId: profile?.id ?? null,
          reason: 'disconnect',
          sentAt: Date.now(),
        });
      }
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [activeDuel, peers, profile?.id]);

  useEffect(() => {
    if (!outgoingDuel) return;
    if (!peers[outgoingDuel.targetId]) {
      setOutgoingDuel(null);
      return;
    }
    const timer = window.setTimeout(() => {
      const cur = outgoingDuelRef.current;
      if (!cur || cur.duelId !== outgoingDuel.duelId) return;
      backend.broadcastDuelEnd({
        duelId: cur.duelId,
        winnerId: null,
        reason: 'forfeit',
        sentAt: Date.now(),
      });
      setOutgoingDuel(null);
      sonnerToast('Duel challenge expired');
    }, 30000);
    return () => window.clearTimeout(timer);
  }, [outgoingDuel, peers, backend]);

  useEffect(() => {
    if (!incomingDuel) return;
    if (!peers[incomingDuel.fromId]) {
      setIncomingDuel(null);
    }
  }, [incomingDuel, peers]);

  const canvasHandleRef = useRef<OfficeCanvasHandle | null>(null);
  const cameraRef = useRef<CameraState>(loadInitialCameraState(14 * 32, 9.5 * 32));
  const [viewMode, setViewMode] = useState<ViewMode>(cameraRef.current.viewMode);

  const showToast = useCallback((msg: string) => {
    sonnerToast(msg);
  }, []);

  // Try restoring session on load (skip if already signed in to avoid duplicate auth lock contention)
  const profileId = profile?.id ?? null;
  const profileRef = useRef<UserProfile | null>(profile);
  profileRef.current = profile;

  useEffect(() => {
    if (profileRef.current) {
      setBooting(false);
      return;
    }
    let active = true;
    (async () => {
      const restored = await backend.restoreSession();
      if (active && restored) {
        setProfile(restored);
      }
      if (active) setBooting(false);
    })();
    return () => {
      active = false;
    };
  }, [backend]);

  // Connect to office room once profile ID is authenticated (avoids reconnect on avatar/role edits)

  useEffect(() => {
    const activeProfile = profileRef.current;
    if (!profileId || !activeProfile) return;

    setSnapshotLoaded(false);
    const defaultLayout = ensureLowerFloor(createDefaultOfficeLayout());
    const spawnPos = tileCenterPx(defaultLayout.spawn.x, defaultLayout.spawn.y);
    const savedSpot = loadSavedLocalSpot(activeProfile.id, 96, 64);

    const initialPresence: PresenceState = {
      userId: activeProfile.id,
      displayName: activeProfile.displayName,
      roleTitle: activeProfile.roleTitle,
      role: activeProfile.role,
      avatar: activeProfile.avatar,
      status: savedSpot?.status ?? 'working',
      customStatus: savedSpot?.customStatus ?? '',
      heldItem: 'none',
      x: savedSpot?.x ?? spawnPos.x,
      y: savedSpot?.y ?? spawnPos.y,
      dir: savedSpot?.dir ?? 'down',
      floor: savedSpot?.floor ?? 1,
      floorId: activeFloorIdRef.current,
      sittingChairId: savedSpot?.sittingChairId ?? null,
      activeEmote: null,
      hp: 100,
      maxHp: 100,
      isDead: false,
      krustyKash: activeProfile.krustyKash,
      lastSeen: Date.now(),
    };
    setLocalPresence(initialPresence);

    let cancelled = false;

    backend
      .connect(activeProfile, initialPresence, {
        onPresenceSync: (nextPeers) => {
          if (!cancelled) setPeers(nextPeers);
        },
        onWalkTarget: (payload) => {
          const prevPeer = peersRef.current[payload.userId];
          if (payload.floorId && prevPeer && prevPeer.floorId !== payload.floorId) {
            setPeers((prev) => {
              const cur = prev[payload.userId];
              if (!cur || cur.floorId === payload.floorId) return prev;
              return {
                ...prev,
                [payload.userId]: { ...cur, floorId: payload.floorId },
              };
            });
          }
          const peerFloorId = payload.floorId ?? prevPeer?.floorId ?? DEFAULT_FLOOR_ID;
          if (peerFloorId === activeFloorIdRef.current) {
            canvasHandleRef.current?.applyRemoteWalk(payload);
          }
        },
        onVelocityUpdate: (payload) => {
          if (payload.duelId) {
            if (activeDuelRef.current && payload.duelId === activeDuelRef.current.duelId) {
              duelArenaHandleRef.current?.applyRemoteVelocity(payload);
            }
            return;
          }
          const prevPeer = peersRef.current[payload.userId];
          if (payload.floorId && prevPeer && prevPeer.floorId !== payload.floorId) {
            setPeers((prev) => {
              const cur = prev[payload.userId];
              if (!cur || cur.floorId === payload.floorId) return prev;
              return {
                ...prev,
                [payload.userId]: {
                  ...cur,
                  x: payload.x,
                  y: payload.y,
                  dir: payload.dir,
                  floor: payload.floor ?? cur.floor,
                  floorId: payload.floorId,
                  sittingChairId: payload.sittingChairId,
                },
              };
            });
          }
          const peerFloorId = payload.floorId ?? prevPeer?.floorId ?? DEFAULT_FLOOR_ID;
          if (peerFloorId === activeFloorIdRef.current) {
            canvasHandleRef.current?.applyRemoteVel(payload);
          }
        },
        onEmote: (payload) => {
          const peerFloorId = peersRef.current[payload.userId]?.floorId ?? DEFAULT_FLOOR_ID;
          if (peerFloorId === activeFloorIdRef.current) {
            canvasHandleRef.current?.applyRemoteEmote(payload);
          }
        },
        onSoundboard: (payload) => {
          if (payload.userId === activeProfile.id) return;
          canvasHandleRef.current?.applyRemoteSoundboard(payload);
          const meta = MEME_SOUNDS[payload.soundId];
          if (meta) {
            showToast(`${payload.senderName} played ${meta.icon} ${meta.label}`);
          }
        },
        onAttack: (payload) => {
          if (payload.duelId) {
            if (activeDuelRef.current && payload.duelId === activeDuelRef.current.duelId) {
              duelArenaHandleRef.current?.applyRemoteAttack(payload);
            }
            return;
          }
          const peerFloorId = peersRef.current[payload.attackerId]?.floorId ?? DEFAULT_FLOOR_ID;
          if (peerFloorId === activeFloorIdRef.current) {
            canvasHandleRef.current?.applyRemoteAttack(payload);
          }
        },
        onDamage: (payload) => {
          if (activeDuelRef.current && payload.duelId === activeDuelRef.current.duelId) {
            duelArenaHandleRef.current?.applyRemoteDamage(payload);
          }
        },
        onDuelInvite: (payload) => {
          if (payload.toId !== activeProfile.id) return;
          if (activeDuelRef.current) {
            backend.broadcastDuelResponse({
              duelId: payload.duelId,
              accepted: false,
              responderId: activeProfile.id,
              responderName: activeProfile.displayName,
              sentAt: Date.now(),
            });
            return;
          }
          setIncomingDuel(payload);
          soundEngine.playSfx('emoteChime');
        },
        onDuelResponse: (payload) => {
          const out = outgoingDuelRef.current;
          if (!out || out.duelId !== payload.duelId) return;
          setOutgoingDuel(null);
          if (payload.accepted) {
            soundEngine.playSfx('respawn');
            setActiveDuel({
              duelId: out.duelId,
              isHost: true,
              opponent: {
                userId: out.targetId,
                displayName: out.targetName,
                avatar: out.targetAvatar,
              },
            });
          } else {
            showToast(`${payload.responderName} declined the duel.`);
          }
        },
        onDuelEnd: (payload) => {
          if (activeDuelRef.current && payload.duelId === activeDuelRef.current.duelId) {
            duelArenaHandleRef.current?.applyDuelEnd(payload);
          }
          if (incomingDuelRef.current && incomingDuelRef.current.duelId === payload.duelId) {
            setIncomingDuel(null);
          }
        },
        onHealthPackSpawn: (payload) => {
          if (activeDuelRef.current && payload.duelId === activeDuelRef.current.duelId) {
            duelArenaHandleRef.current?.applyHealthPackSpawn(payload);
          }
        },
        onHealthPackPickup: (payload) => {
          if (activeDuelRef.current && payload.duelId === activeDuelRef.current.duelId) {
            duelArenaHandleRef.current?.applyHealthPackPickup(payload);
          }
        },
        onWhiteboardBatch: (batch) => {
          setLiveStrokes((prev) => {
            if (batch.isEnd) {
              const copy = { ...prev };
              delete copy[batch.strokeId];
              return copy;
            }
            const existing = prev[batch.strokeId];
            return {
              ...prev,
              [batch.strokeId]: {
                ...batch,
                points: existing
                  ? [...existing.points, ...batch.points]
                  : batch.points,
              },
            };
          });
        },
        onWhiteboardCleared: () => {
          setWhiteboardStrokes([]);
          setLiveStrokes({});
        },
        onWhiteboardStrokeSaved: (stroke) => {
          setWhiteboardStrokes((prev) => {
            if (prev.some((s) => s.id === stroke.id)) return prev;
            return [...prev, stroke].slice(-500);
          });
        },
        onWhiteboardStickiesUpdated: (stickies) => {
          setWhiteboardStickies(stickies);
        },
        onLayoutUpdated: (nextLayout) => {
          setLayout(ensureLowerFloor(nextLayout));
        },
        onDeskAssignmentsUpdated: (assigns) => {
          setDeskAssignments(assigns);
        },
        onDeskCustomizationUpdated: (custom) => {
          setDeskCustomizations((prev) => ({ ...prev, [custom.deskId]: custom }));
        },
        onChatMessage: (msg) => {
          setChatMessages((prev) => {
            if (prev.some((m) => m.id === msg.id)) return prev;
            return [...prev, msg].slice(-120);
          });
          if (msg.userId === activeProfile.id) {
            canvasHandleRef.current?.showLocalSpeech(msg.text);
          } else {
            canvasHandleRef.current?.showRemoteSpeech(msg.userId, msg.text);
            soundEngine.playSfx('chatPop');
            const hudState = useHudStore.getState();
            if (!hudState.drawerOpen || hudState.drawerTab !== 'chat') {
              setUnreadChat((u) => u + 1);
            }
          }
        },
        onChatMessageDeleted: (messageId) => {
          setChatMessages((prev) => prev.filter((m) => m.id !== messageId));
        },
        onChatHistorySync: (msgs) => {
          if (cancelled) return;
          setChatMessages((prev) => {
            const byId = new Map(prev.map((m) => [m.id, m]));
            for (const m of msgs) byId.set(m.id, m);
            return Array.from(byId.values())
              .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
              .slice(-120);
          });
        },
        onConnectionStatusChange: (st) => {
          if (!cancelled) setConnectionStatus(st);
        },
        onProfileRoleUpdated: (userId, nextRole) => {
          if (userId === activeProfile.id) {
            setProfile((prev) => (prev ? { ...prev, role: nextRole } : prev));
            setLocalPresence((prev) => {
              if (!prev || prev.role === nextRole) return prev;
              const next = { ...prev, role: nextRole, lastSeen: Date.now() };
              backend.updatePresence(next).catch(() => {});
              return next;
            });
            if (!isAdminRole(nextRole)) {
              setAdminEditMode(false);
              setShowRoleManager(false);
              setShowKrustyKashConfig(false);
            }
            showToast(`Your role was updated to ${nextRole.toUpperCase()}`);
          }
        },
        onProfileSkinUpdated: (userId, nextSkin) => {
          if (userId === activeProfile.id) {
            setProfile((prev) =>
              prev ? { ...prev, avatar: { ...prev.avatar, skin: nextSkin } } : prev
            );
            setLocalPresence((prev) => {
              if (!prev || (prev.avatar.skin ?? 'none') === nextSkin) return prev;
              const next = {
                ...prev,
                avatar: { ...prev.avatar, skin: nextSkin },
                lastSeen: Date.now(),
              };
              backend.updatePresence(next).catch(() => {});
              return next;
            });
            showToast(
              nextSkin === 'none'
                ? 'Skin reset to default avatar'
                : `Skin updated to ${AVATAR_SKIN_META[nextSkin].label}!`
            );
          }
        },
        onProfileKrustyKashUpdated: (userId, nextBalance) => {
          if (userId === activeProfile.id) {
            setProfile((prev) =>
              prev && prev.krustyKash !== nextBalance
                ? { ...prev, krustyKash: nextBalance }
                : prev
            );
            setLocalPresence((prev) =>
              prev && prev.krustyKash !== nextBalance
                ? { ...prev, krustyKash: nextBalance }
                : prev
            );
          }
        },
        onKrustyKashConfigUpdated: (cfg) => {
          if (!cancelled) setKrustyKashConfig(cfg);
        },
        onDartScoresUpdated: (scores) => {
          setDartScores(scores);
        },
        onGolfScoresUpdated: (scores) => {
          setGolfScores(scores);
        },
        onGolfRoomAnnounce: (payload) => {
          if (payload.status === 'closed') {
            setOpenGolfRooms((prev) => {
              if (!prev[payload.roomId]) return prev;
              const copy = { ...prev };
              delete copy[payload.roomId];
              return copy;
            });
            if (joinedGolfRoomIdRef.current === payload.roomId) {
              setJoinedGolfRoomId(null);
              showToast(`${payload.hostName} closed the golf lobby`);
            }
            return;
          }
          setOpenGolfRooms((prev) => ({ ...prev, [payload.roomId]: payload }));
        },
        onGolfJoin: (payload) => {
          // If inside active match and someone leaves, notify arena
          if (payload.action === 'leave' && activeGolfMatchRef.current?.roomId === payload.roomId) {
            golfArenaHandleRef.current?.applyPlayerLeft(payload.userId);
          }
          // Host manages lobby roster
          const curRoom = openGolfRoomsRef.current[payload.roomId];
          if (!curRoom || curRoom.hostId !== activeProfile.id || curRoom.status !== 'lobby') return;
          let nextPlayers = curRoom.players;
          if (payload.action === 'join') {
            if (!nextPlayers.some((p) => p.userId === payload.userId) && nextPlayers.length < 8) {
              const color = GOLF_BALL_COLORS[nextPlayers.length % GOLF_BALL_COLORS.length];
              nextPlayers = [
                ...nextPlayers,
                {
                  userId: payload.userId,
                  displayName: payload.displayName,
                  avatar: payload.avatar,
                  color,
                },
              ];
            }
          } else {
            nextPlayers = nextPlayers.filter((p) => p.userId !== payload.userId);
          }
          const updated: GolfRoomAnnouncePayload = {
            ...curRoom,
            players: nextPlayers,
            sentAt: Date.now(),
          };
          setOpenGolfRooms((prev) => ({ ...prev, [payload.roomId]: updated }));
          backend.broadcastGolfRoomAnnounce(updated);
        },
        onGolfStart: (payload) => {
          if (activeGolfMatchRef.current?.roomId === payload.roomId) {
            return;
          }
          if (
            joinedGolfRoomIdRef.current === payload.roomId ||
            payload.players.some((p) => p.userId === activeProfile.id)
          ) {
            setShowGolfLobby(false);
            setJoinedGolfRoomId(null);
            setActiveGolfMatch({
              roomId: payload.roomId,
              hostId: payload.hostId,
              isSolo: false,
              chaosMode: payload.chaosMode,
              totalHoles: payload.totalHoles,
              players: payload.players,
            });
            soundEngine.playSfx('golfPutt');
          }
          setOpenGolfRooms((prev) => {
            const copy = { ...prev };
            delete copy[payload.roomId];
            return copy;
          });
        },
        onGolfState: (payload) => {
          if (activeGolfMatchRef.current?.roomId === payload.roomId) {
            golfArenaHandleRef.current?.applyRemoteState(payload);
          }
        },
        onGolfBump: (payload) => {
          if (activeGolfMatchRef.current?.roomId === payload.roomId) {
            golfArenaHandleRef.current?.applyRemoteBump(payload);
          }
        },
        onGolfChaos: (payload) => {
          if (activeGolfMatchRef.current?.roomId === payload.roomId) {
            golfArenaHandleRef.current?.applyRemoteChaos(payload);
          }
        },
        onGolfHoleAdvance: (payload) => {
          if (activeGolfMatchRef.current?.roomId === payload.roomId) {
            golfArenaHandleRef.current?.applyHoleAdvance(payload);
          }
        },
        onJukeboxState: (st) => {
          setJukeboxState({ playing: st.playing, trackIndex: st.trackIndex });
          if (st.updatedBy !== (profileRef.current?.displayName ?? activeProfile.displayName)) {
            showToast(
              st.playing
                ? `${st.updatedBy} started the Lo-fi Jukebox`
                : `${st.updatedBy} paused the Lo-fi Jukebox`
            );
          }
        },
      })
      .then((snap) => {
        if (cancelled) return;
        const hydratedLayout = ensureLowerFloor(snap.layout);
        const maxX = Math.max(48, (hydratedLayout.width - 1.5) * 32);
        const maxY = Math.max(80, (hydratedLayout.height - 1.5) * 32);
        cameraRef.current = {
          ...loadInitialCameraState(
            (hydratedLayout.width * 32) / 2,
            (hydratedLayout.height * 32) / 2
          ),
          zoomIndex: 0,
        };
        setZoomIndex(0);
        setViewMode(cameraRef.current.viewMode);
        setLayout(hydratedLayout);
        setDeskAssignments(snap.deskAssignments);
        setDeskCustomizations(snap.deskCustomizations);
        setChatMessages(snap.chatMessages);
        setWhiteboardStrokes(snap.whiteboardStrokes);
        setWhiteboardStickies(snap.whiteboardStickies);
        setDartScores(snap.dartScores);
        setGolfScores(snap.golfScores);
        setKrustyKashConfig(snap.krustyKashConfig);
        const clampedX = Math.max(48, Math.min(maxX, initialPresence.x));
        const clampedY = Math.max(80, Math.min(maxY, initialPresence.y));
        const allFurniture = [
          ...hydratedLayout.furniture,
          ...(hydratedLayout.lowerFloor?.furniture ?? []),
        ];
        const chairMissing = Boolean(
          initialPresence.sittingChairId &&
            !allFurniture.some(
              (f) => f.type === 'chair' && f.id === initialPresence.sittingChairId
            )
        );
        if (clampedX !== initialPresence.x || clampedY !== initialPresence.y || chairMissing) {
          if (chairMissing) canvasHandleRef.current?.standUpLocal();
          setLocalPresence((prev) => {
            if (!prev) return prev;
            const next: PresenceState = {
              ...prev,
              x: clampedX,
              y: clampedY,
              sittingChairId: chairMissing ? null : prev.sittingChairId,
              lastSeen: Date.now(),
            };
            saveLocalSpot(next.userId, {
              x: next.x,
              y: next.y,
              dir: next.dir,
              floor: next.floor,
              sittingChairId: next.sittingChairId,
              status: next.status,
              customStatus: next.customStatus,
            });
            backend.updatePresence(next).catch(() => {});
            return next;
          });
        }
        setSnapshotLoaded(true);
      })
      .catch((err) => {
        showToast(err instanceof Error ? err.message : 'Failed to connect');
        if (!cancelled) setSnapshotLoaded(true);
      });

    return () => {
      cancelled = true;
      backend.disconnect().catch(() => {});
    };
  }, [backend, profileId, showToast]);

  const updateLocalPresence = useCallback(
    (patch: Partial<PresenceState>) => {
      setLocalPresence((prev) => {
        if (!prev) return prev;
        const next = { ...prev, ...patch, lastSeen: Date.now() };
        saveLocalSpot(next.userId, {
          x: next.x,
          y: next.y,
          dir: next.dir,
          floor: next.floor,
          sittingChairId: next.sittingChairId,
          status: next.status,
          customStatus: next.customStatus,
        });
        backend.updatePresence(next).catch(() => {});
        return next;
      });
    },
    [backend]
  );

  // Held item expires cleanly after 60s
  const heldTimerRef = useRef<number | null>(null);
  const giveHeldItem = useCallback(
    (item: HeldItem, toastMsg: string) => {
      if (heldTimerRef.current) window.clearTimeout(heldTimerRef.current);
      updateLocalPresence({ heldItem: item, status: 'break' });
      showToast(toastMsg);
      heldTimerRef.current = window.setTimeout(() => {
        updateLocalPresence({ heldItem: 'none' });
      }, 60000);
    },
    [showToast, updateLocalPresence]
  );

  const handleTriggerEmote = useCallback(
    (emote: EmoteId) => {
      if (!profile) return;
      canvasHandleRef.current?.triggerLocalEmote(emote);
      backend.broadcastEmote({
        userId: profile.id,
        emote,
        sentAt: Date.now(),
      });
    },
    [backend, profile]
  );

  const handleTriggerSoundboard = useCallback(
    (soundId: MemeSoundId) => {
      if (!profile) return;
      const now = Date.now();
      const cooldownUntil = useHudStore.getState().soundboardCooldownUntil;
      if (now < cooldownUntil) return;
      useHudStore.getState().setSoundboardCooldownUntil(now + SOUNDBOARD_COOLDOWN_MS);
      canvasHandleRef.current?.triggerLocalSoundboard(soundId);
      backend.broadcastSoundboard({
        userId: profile.id,
        senderName: profile.displayName,
        soundId,
        sentAt: now,
      });
    },
    [backend, profile]
  );

  const handleSendChat = useCallback(
    async (rawText: string) => {
      if (!profile) return;
      if (rawText === '/dance') {
        handleTriggerEmote('dance');
        return;
      }
      if (rawText === '/coffee') {
        soundEngine.playSfx('coffeePour');
        giveHeldItem('coffee', 'Brewed a fresh coffee — Status set to Break');
        handleTriggerEmote('coffee');
        return;
      }
      if (rawText.startsWith('/status ')) {
        const custom = rawText.slice(8).trim().slice(0, 26);
        updateLocalPresence({ customStatus: custom });
        return;
      }

      try {
        await backend.sendChatMessage({
          userId: profile.id,
          authorName: profile.displayName,
          authorColor: profile.avatar.nameplateColor,
          text: rawText,
        });
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Chat failed');
      }
    },
    [backend, giveHeldItem, handleTriggerEmote, profile, showToast, updateLocalPresence]
  );

  const floors = useMemo(() => getLayoutFloors(layout), [layout]);

  const activeFloor = useMemo(() => {
    return floors.find((f) => f.id === activeFloorId) ?? floors[0];
  }, [floors, activeFloorId]);

  const activeFloorView = useMemo(
    () => getFloorAsLayout(layout, activeFloor?.id ?? DEFAULT_FLOOR_ID),
    [layout, activeFloor]
  );

  const floorCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const f of floors) counts[f.id] = 0;
    const seen = new Set<string>();
    for (const p of Object.values(peers)) {
      seen.add(p.userId);
      const fid = p.floorId ?? DEFAULT_FLOOR_ID;
      counts[fid] = (counts[fid] ?? 0) + 1;
    }
    if (localPresence && !seen.has(localPresence.userId)) {
      const fid = localPresence.floorId ?? activeFloor?.id ?? DEFAULT_FLOOR_ID;
      counts[fid] = (counts[fid] ?? 0) + 1;
    }
    return counts;
  }, [floors, peers, localPresence, activeFloor]);

  const peersOnActiveFloor = useMemo(() => {
    const targetFid = activeFloor?.id ?? DEFAULT_FLOOR_ID;
    const out: Record<string, PresenceState> = {};
    for (const [uid, p] of Object.entries(peers)) {
      if ((p.floorId ?? DEFAULT_FLOOR_ID) === targetFid) {
        out[uid] = p;
      }
    }
    return out;
  }, [peers, activeFloor]);

  const switchToFloor = useCallback(
    (targetFloorId: string, preferPortal?: 'elevator' | 'stairs_down' | 'stairs_up') => {
      const target = floors.find((f) => f.id === targetFloorId);
      if (!target) return;
      setActiveFloorId(target.id);
      activeFloorIdRef.current = target.id;
      setShowElevatorModal(false);
      try {
        const url = new URL(window.location.href);
        url.searchParams.set('floor', target.id);
        window.history.replaceState({}, '', url.toString());
      } catch {
        // ignore URL update failures
      }
      const spot = findFloorArrivalSpot(target, preferPortal);
      soundEngine.playSfx('stand');
      updateLocalPresence({
        floorId: target.id,
        floor: 1,
        x: spot.x,
        y: spot.y,
        sittingChairId: null,
      });
      window.setTimeout(() => {
        canvasHandleRef.current?.focusAt(spot.x, spot.y);
      }, 40);
      showToast(`Moved to ${target.shortLabel} — ${target.name}`);
    },
    [floors, showToast, updateLocalPresence]
  );

  // Keyboard shortcuts [ / ] to switch floors
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key !== '[' && e.key !== ']') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (
        !profile ||
        activeDuel ||
        activeGolfMatch ||
        adminEditMode ||
        showWhiteboard ||
        showPingPong ||
        showDartboard ||
        showGolfLobby ||
        showElevatorModal ||
        arcadeModalMode ||
        showRoulette ||
        signboardModalId ||
        showKrustyKashConfig ||
        floors.length <= 1
      ) {
        return;
      }
      const curIdx = floors.findIndex((f) => f.id === activeFloor?.id);
      if (curIdx < 0) return;
      const nextIdx = e.key === ']' ? curIdx + 1 : curIdx - 1;
      const nextFloor = floors[nextIdx];
      if (!nextFloor) return;
      e.preventDefault();
      switchToFloor(nextFloor.id, 'elevator');
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeDuel,
    activeFloor?.id,
    activeGolfMatch,
    adminEditMode,
    arcadeModalMode,
    floors,
    profile,
    showDartboard,
    showElevatorModal,
    showGolfLobby,
    showKrustyKashConfig,
    showPingPong,
    showRoulette,
    showWhiteboard,
    signboardModalId,
    switchToFloor,
  ]);

  const handleInteractFurniture = useCallback(
    (item: FurnitureItem) => {
      if (!profile) return;
      switch (item.type) {
        case 'elevator': {
          soundEngine.playSfx('uiClick');
          setShowElevatorModal(true);
          break;
        }
        case 'stairs_up': {
          const curIdx = floors.findIndex((f) => f.id === activeFloor?.id);
          const nextFloor = curIdx >= 0 ? floors[curIdx + 1] : undefined;
          if (nextFloor) {
            switchToFloor(nextFloor.id, 'stairs_down');
          } else {
            showToast('You are already on the top floor!');
          }
          break;
        }
        case 'stairs_down': {
          const curIdx = floors.findIndex((f) => f.id === activeFloor?.id);
          const prevFloor = curIdx > 0 ? floors[curIdx - 1] : undefined;
          if (prevFloor) {
            switchToFloor(prevFloor.id, 'stairs_up');
          } else {
            showToast('You are already on the ground floor!');
          }
          break;
        }
        case 'arcade_cabinet': {
          soundEngine.playSfx('arcadeBlip');
          setArcadeModalMode('snake');
          break;
        }
        case 'roulette_table': {
          soundEngine.playSfx('uiClick');
          setShowRoulette(true);
          break;
        }
        case 'treadmill': {
          soundEngine.playSfx('uiClick');
          handleTriggerEmote('sweat');
          const next = recordGymActivity('treadmill' as GymActivityKey);
          canvasHandleRef.current?.showWorkoutProgress('treadmill', next.gym.totalReps);
          updateLocalPresence({ status: 'break', customStatus: 'Running on treadmill' });
          showToast(`Cardio time! Hit the treadmill. (#${next.gym.totalReps} workout today)`);
          break;
        }
        case 'bench_press': {
          soundEngine.playSfx('gymThud');
          handleTriggerEmote('focus');
          const next = recordGymActivity('bench_press' as GymActivityKey);
          canvasHandleRef.current?.showWorkoutProgress('bench_press', next.gym.totalReps);
          updateLocalPresence({ status: 'break', customStatus: 'Bench pressing' });
          showToast(`Crushing a bench press set! (#${next.gym.totalReps} workout today)`);
          break;
        }
        case 'dumbbell_rack': {
          soundEngine.playSfx('gymThud');
          handleTriggerEmote('focus');
          const next = recordGymActivity('dumbbell_rack' as GymActivityKey);
          canvasHandleRef.current?.showWorkoutProgress('dumbbell_rack', next.gym.totalReps);
          updateLocalPresence({ status: 'break', customStatus: 'Lifting dumbbells' });
          showToast(`Grabbed a pair of dumbbells! (#${next.gym.totalReps} workout today)`);
          break;
        }
        case 'pullup_rig': {
          soundEngine.playSfx('gymThud');
          handleTriggerEmote('sweat');
          const next = recordGymActivity('pullup_rig' as GymActivityKey);
          canvasHandleRef.current?.showWorkoutProgress('pullup_rig', next.gym.totalReps);
          updateLocalPresence({ status: 'break', customStatus: 'Doing pull-ups' });
          showToast(`Clean pull-ups! Feel the burn. (#${next.gym.totalReps} workout today)`);
          break;
        }
        case 'punching_bag': {
          soundEngine.playSfx('gymThud');
          handleTriggerEmote('party');
          const next = recordGymActivity('punching_bag' as GymActivityKey);
          canvasHandleRef.current?.showWorkoutProgress('punching_bag', next.gym.totalReps);
          updateLocalPresence({ status: 'break', customStatus: 'Hitting heavy bag' });
          showToast(`Pow! Nice combo on the heavy bag! (#${next.gym.totalReps} workout today)`);
          break;
        }
        case 'yoga_mat': {
          soundEngine.playSfx('gymBell');
          handleTriggerEmote('heart');
          const next = recordGymActivity('yoga_mat' as GymActivityKey);
          canvasHandleRef.current?.showWorkoutProgress('yoga_mat', next.gym.totalReps);
          updateLocalPresence({ status: 'break', customStatus: 'Yoga & breathwork' });
          showToast(`Deep breath & stretch on the rooftop. (#${next.gym.totalReps} workout today)`);
          setArcadeModalMode('breath');
          break;
        }
        case 'chair': {
          const seatKind = item.meta?.seatKind;
          const nextStatus: UserStatus =
            seatKind === 'meeting'
              ? 'meeting'
              : seatKind === 'desk'
              ? 'working'
              : 'break';
          updateLocalPresence({
            sittingChairId: item.id,
            status: nextStatus,
          });
          break;
        }
        case 'desk_slot': {
          setDeskModalId(item.id);
          soundEngine.playSfx('uiClick');
          break;
        }
        case 'coffee_machine': {
          soundEngine.playSfx('coffeePour');
          giveHeldItem('coffee', 'Grabbed a hot coffee — On Break');
          break;
        }
        case 'vending_machine': {
          soundEngine.playSfx('uiClick');
          giveHeldItem('soda', 'Grabbed a cold soda — On Break');
          break;
        }
        case 'water_cooler': {
          soundEngine.playSfx('coffeePour');
          giveHeldItem('water', 'Hydrated at the water cooler — On Break');
          break;
        }
        case 'whiteboard': {
          soundEngine.playSfx('uiClick');
          setShowWhiteboard(true);
          break;
        }
        case 'jukebox': {
          soundEngine.playSfx('uiClick');
          setShowJukebox(true);
          break;
        }
        case 'ping_pong': {
          soundEngine.playSfx('uiClick');
          setShowPingPong(true);
          break;
        }
        case 'dartboard': {
          soundEngine.playSfx('uiClick');
          setShowDartboard(true);
          break;
        }
        case 'sofa': {
          soundEngine.playSfx('sit');
          updateLocalPresence({ status: 'break', customStatus: 'Chilling on sofa' });
          showToast('Relaxing in the Lounge — Status: Break');
          break;
        }
        case 'atrium_tree': {
          soundEngine.playSfx('sit');
          updateLocalPresence({ status: 'break', customStatus: 'Chilling at tree bench' });
          showToast('Relaxing at the Atrium Tree Bench — Status: Break');
          break;
        }
        case 'floor_lamp': {
          soundEngine.playSfx('uiClick');
          setFloorLampStates((prev) => {
            const nextOn = prev[item.id] === false;
            showToast(nextOn ? 'Floor lamp switched ON' : 'Floor lamp switched OFF');
            return { ...prev, [item.id]: nextOn };
          });
          break;
        }
        case 'signboard': {
          soundEngine.playSfx('uiClick');
          setSignboardModalId(item.id);
          break;
        }
      }
    },
    [activeFloor?.id, floors, giveHeldItem, handleTriggerEmote, profile, showToast, switchToFloor, updateLocalPresence]
  );

  const clampLocalPlayerToLayout = useCallback(
    (nextLayout: OfficeLayout) => {
      const maxX = Math.max(48, (nextLayout.width - 1.5) * 32);
      const maxY = Math.max(80, (nextLayout.height - 1.5) * 32);
      setLocalPresence((prev) => {
        if (!prev) return prev;
        const nx = Math.max(48, Math.min(maxX, prev.x));
        const ny = Math.max(80, Math.min(maxY, prev.y));
        const allFurn = [
          ...nextLayout.furniture,
          ...(nextLayout.lowerFloor?.furniture ?? []),
        ];
        const chairStillExists =
          !prev.sittingChairId ||
          allFurn.some((f) => f.type === 'chair' && f.id === prev.sittingChairId);
        if (nx === prev.x && ny === prev.y && chairStillExists) return prev;
        const updated: PresenceState = {
          ...prev,
          x: nx,
          y: ny,
          sittingChairId: chairStillExists ? prev.sittingChairId : null,
          lastSeen: Date.now(),
        };
        if (!chairStillExists) canvasHandleRef.current?.standUpLocal();
        saveLocalSpot(updated.userId, {
          x: updated.x,
          y: updated.y,
          dir: updated.dir,
          floor: updated.floor,
          sittingChairId: updated.sittingChairId,
          status: updated.status,
          customStatus: updated.customStatus,
        });
        backend.updatePresence(updated).catch(() => {});
        return updated;
      });
      canvasHandleRef.current?.fitOffice();
    },
    [backend]
  );

  const myClaimedDesk = useMemo(
    () => deskAssignments.find((d) => d.userId === profile?.id) ?? null,
    [deskAssignments, profile?.id]
  );

  const openGolfRoomList = useMemo(
    () => Object.values(openGolfRooms).filter((r) => r.status === 'lobby'),
    [openGolfRooms]
  );

  const featuredGolfRoom = useMemo(() => {
    if (!profile || activeDuel || activeGolfMatch || showGolfLobby || joinedGolfRoomId) return null;
    return (
      openGolfRoomList.find(
        (r) => r.hostId !== profile.id && !dismissedGolfRoomIds.has(r.roomId)
      ) ?? null
    );
  }, [
    profile,
    activeDuel,
    activeGolfMatch,
    showGolfLobby,
    joinedGolfRoomId,
    openGolfRoomList,
    dismissedGolfRoomIds,
  ]);

  const handleJoinGolfRoom = useCallback(
    (room: GolfRoomAnnouncePayload) => {
      if (!profile) return;
      setJoinedGolfRoomId(room.roomId);
      setShowGolfLobby(true);
      backend.broadcastGolfJoin({
        roomId: room.roomId,
        userId: profile.id,
        displayName: profile.displayName,
        avatar: profile.avatar,
        action: 'join',
        sentAt: Date.now(),
      });
    },
    [backend, profile]
  );

  const peerList = useMemo(() => {
    const list = Object.values(peers);
    if (localPresence && !list.some((p) => p.userId === localPresence.userId)) {
      list.unshift(localPresence);
    }
    return list.sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [localPresence, peers]);

  if (booting) {
    return (
      <div className="h-screen w-screen bg-[#0d1017] flex items-center justify-center font-pixel text-sm text-amber-300">
        BOOTING VIRTUAL OFFICE...
      </div>
    );
  }

  if (!profile || !localPresence) {
    return (
      <AuthScreen
        supabaseConfigured={supabaseAvailable}
        onJoinDemo={async (displayName, roleTitle, avatar) => {
          const demoBackend = createBackend(true);
          const user = await demoBackend.signInDemo(displayName, roleTitle, avatar);
          setBackend(demoBackend);
          setProfile(user);
        }}
        onSignInSupabase={async (email, password) => {
          const sb = backend.mode === 'supabase' ? backend : createBackend(false);
          const user = await sb.signInWithEmail(email, password);
          if (sb !== backend) setBackend(sb);
          setProfile(user);
        }}
        onSignUpSupabase={async (args) => {
          const sb = backend.mode === 'supabase' ? backend : createBackend(false);
          const user = await sb.signUpWithEmail(args);
          if (sb !== backend) setBackend(sb);
          setProfile(user);
        }}
        onSignInGitHub={async () => {
          const sb = backend.mode === 'supabase' ? backend : createBackend(false);
          await sb.signInWithGitHub();
        }}
        onSignInGoogle={async () => {
          const sb = backend.mode === 'supabase' ? backend : createBackend(false);
          await sb.signInWithGoogle();
        }}
      />
    );
  }

  if (!snapshotLoaded) {
    return (
      <div className="h-screen w-screen bg-[#0d1017] flex items-center justify-center font-pixel text-sm text-amber-300">
        LOADING OFFICE MAP...
      </div>
    );
  }

  const activeDeskItem = deskModalId
    ? layout.furniture.find((f) => f.id === deskModalId)
    : undefined;

  const activeSignboard = signboardModalId
    ? layout.furniture.find((f) => f.id === signboardModalId && f.type === 'signboard') ??
      layout.lowerFloor?.furniture.find(
        (f) => f.id === signboardModalId && f.type === 'signboard'
      )
    : undefined;

  return (
    <div
      className="relative h-screen w-screen bg-[#070b13] overflow-hidden"
      data-lighting={lighting}
    >
      <div className="absolute inset-0">
        <OfficeCanvas
          layout={activeFloorView}
          localUserId={profile.id}
          localPresence={localPresence}
          peers={peersOnActiveFloor}
          deskAssignments={deskAssignments}
          deskCustomizations={deskCustomizations}
          floorLampStates={floorLampStates}
          lighting={lighting}
          jukeboxPlaying={jukeboxState.playing}
          cameraRef={cameraRef}
          zoomIndex={zoomIndex}
          viewMode={viewMode}
          onZoomChange={(nextIdx) => {
            cameraRef.current.zoomIndex = nextIdx;
            setZoomIndex(nextIdx);
          }}
          onViewModeChange={(nextMode) => setViewMode(nextMode)}
          onBroadcastWalk={(payload) =>
            backend.broadcastWalkTarget({
              ...payload,
              floorId: payload.floorId ?? activeFloorIdRef.current,
            })
          }
          onBroadcastVel={(payload) =>
            backend.broadcastVelocity({
              ...payload,
              floorId: payload.floorId ?? activeFloorIdRef.current,
            })
          }
          onBroadcastAttack={(payload) => backend.broadcastAttack(payload)}
          onSyncLocalState={(patch) => updateLocalPresence(patch)}
          onInteractFurniture={handleInteractFurniture}
          onChallengePlayer={(peer) => {
            if (!activeDuel && !outgoingDuel && peer.userId !== profile.id) {
              setChallengeTarget(peer);
              soundEngine.playSfx('uiClick');
            }
          }}
          onStandFromChair={() => {
            updateLocalPresence({ sittingChairId: null });
          }}
          onLocalEmoteTriggered={(emote) => {
            backend.broadcastEmote({
              userId: profile.id,
              emote,
              sentAt: Date.now(),
            });
          }}
          inputSuspended={Boolean(
            activeDuel ||
              activeGolfMatch ||
              adminEditMode ||
              showWhiteboard ||
              showPingPong ||
              showDartboard ||
              showGolfLobby ||
              showElevatorModal ||
              arcadeModalMode ||
              showRoulette ||
              signboardModalId ||
              showKrustyKashConfig
          )}
          adminEditMode={false}
          adminTool={{ kind: 'move' }}
          selectedFurnitureId={null}
          snapPx={1}
          catalogDragItem={null}
          onAdminCanvasClick={() => {}}
          handleRef={canvasHandleRef}
        />
      </div>

      {!activeDuel && !activeGolfMatch && !adminEditMode && (
        <FloorSwitcher
          floors={floors}
          activeFloorId={activeFloor?.id ?? DEFAULT_FLOOR_ID}
          floorCounts={floorCounts}
          myDeskFloorId={myClaimedDesk ? findDeskFloorId(layout, myClaimedDesk.deskId) : null}
          onSelectFloor={(fid) => {
            const target = floors.find((f) => f.id === fid);
            if (!target || fid === activeFloor?.id) return;
            switchToFloor(fid, 'elevator');
          }}
          onCopyFloorLink={(fid) => {
            try {
              const url = new URL(window.location.href);
              url.searchParams.set('floor', fid);
              navigator.clipboard?.writeText(url.toString()).catch(() => {});
              showToast('Floor link copied!');
            } catch {
              showToast('Could not copy link');
            }
          }}
        />
      )}

      {showElevatorModal && !activeDuel && !activeGolfMatch && (
        <ElevatorModal
          floors={floors}
          activeFloorId={activeFloor?.id ?? DEFAULT_FLOOR_ID}
          floorCounts={floorCounts}
          myDeskFloorId={myClaimedDesk ? findDeskFloorId(layout, myClaimedDesk.deskId) : null}
          onSelectFloor={(fid) => switchToFloor(fid, 'elevator')}
          onSelectZone={(fid, zone) => {
            if (fid !== activeFloor?.id) {
              switchToFloor(fid, 'elevator');
            } else {
              setShowElevatorModal(false);
            }
            window.setTimeout(() => {
              canvasHandleRef.current?.focusAt(zone.x * 32, zone.y * 32);
            }, 80);
          }}
          onClose={() => setShowElevatorModal(false)}
        />
      )}

      {arcadeModalMode && !activeDuel && !activeGolfMatch && (
        <ArcadeGameModal
          initialMode={arcadeModalMode}
          onOpenPracticeArena={() => {
            setArcadeModalMode(null);
            showToast('Challenge a teammate in the office to enter the Duel Arena!');
          }}
          onClose={() => setArcadeModalMode(null)}
        />
      )}

      {showRoulette && !activeDuel && !activeGolfMatch && (
        <RouletteModal
          balance={profile.krustyKash}
          onSpin={(req) => backend.spinKrustyRoulette(req)}
          onSpinSettled={(res) => {
            if (res.won) {
              if (res.multiplier >= 3 || res.net >= 5) {
                handleTriggerEmote('party');
              }
              showToast(
                `Roulette ${res.pocket} ${res.color.toUpperCase()} — won +${res.net} Krusty Kash! (Total: ${res.balance})`
              );
            } else {
              showToast(
                `Roulette ${res.pocket} ${res.color.toUpperCase()} — lost ${res.bet} Krusty Kash. (Total: ${res.balance})`
              );
            }
          }}
          onGrantDemoKash={
            backend.grantDemoKrustyKash
              ? async (amt) => backend.grantDemoKrustyKash!(amt)
              : undefined
          }
          onClose={() => setShowRoulette(false)}
        />
      )}

      <HudShell
        profile={profile}
        localPresence={localPresence}
        peers={peerList}
        layout={layout}
        lighting={lighting}
        lightingOverride={lightingOverride}
        muted={muted}
        jukeboxPlaying={jukeboxState.playing}
        unreadChat={unreadChat}
        onClearUnreadChat={() => setUnreadChat(0)}
        chatMessages={chatMessages}
        hasClaimedDesk={Boolean(myClaimedDesk)}
        adminEditMode={adminEditMode}
        connectionStatus={connectionStatus}
        mode={backend.mode}
        hasUnseenChangelog={hasUnseenChangelog}
        krustyKashConfig={krustyKashConfig}
        outgoingDuel={outgoingDuel}
        incomingDuel={incomingDuel}
        activeDuelOpen={Boolean(activeDuel)}
        openGolfRooms={openGolfRoomList}
        featuredGolfRoom={featuredGolfRoom}
        activeGolfOpen={Boolean(activeGolfMatch)}
        onChangeStatus={(st) => updateLocalPresence({ status: st })}
        onChangeCustomStatus={(txt) => updateLocalPresence({ customStatus: txt })}
        onTriggerEmote={handleTriggerEmote}
        onTriggerSoundboard={handleTriggerSoundboard}
        onSendChat={handleSendChat}
        onDeleteChat={async (messageId) => {
          try {
            await backend.deleteChatMessage(messageId);
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'Delete failed');
          }
        }}
        onFocusPlayer={(p) => {
          const targetFid = p.floorId ?? DEFAULT_FLOOR_ID;
          if (targetFid !== activeFloorIdRef.current) {
            switchToFloor(targetFid, 'elevator');
            window.setTimeout(() => {
              canvasHandleRef.current?.focusAt(p.x, p.y);
            }, 90);
          } else {
            canvasHandleRef.current?.focusAt(p.x, p.y);
          }
        }}
        onFocusSpot={(wx, wy) => {
          canvasHandleRef.current?.focusAt(wx, wy);
        }}
        onChallengePlayer={(p) => {
          if (!activeDuel && !outgoingDuel && p.userId !== profile.id) {
            setChallengeTarget(p);
            soundEngine.playSfx('uiClick');
          }
        }}
        onCancelOutgoingDuel={() => {
          if (outgoingDuel) {
            backend.broadcastDuelEnd({
              duelId: outgoingDuel.duelId,
              winnerId: null,
              reason: 'forfeit',
              sentAt: Date.now(),
            });
          }
          setOutgoingDuel(null);
        }}
        onAcceptDuel={(inv) => {
          setIncomingDuel(null);
          backend.broadcastDuelResponse({
            duelId: inv.duelId,
            accepted: true,
            responderId: profile.id,
            responderName: profile.displayName,
            sentAt: Date.now(),
          });
          soundEngine.playSfx('respawn');
          setActiveDuel({
            duelId: inv.duelId,
            isHost: false,
            opponent: {
              userId: inv.fromId,
              displayName: inv.fromName,
              avatar: inv.fromAvatar,
            },
          });
        }}
        onDeclineDuel={(inv) => {
          setIncomingDuel(null);
          backend.broadcastDuelResponse({
            duelId: inv.duelId,
            accepted: false,
            responderId: profile.id,
            responderName: profile.displayName,
            sentAt: Date.now(),
          });
        }}
        onOpenAvatarEditor={() => setShowAvatarModal(true)}
        onOpenDeskEditor={() => {
          if (myClaimedDesk) setDeskModalId(myClaimedDesk.deskId);
        }}
        onOpenActivity={(kind) => {
          soundEngine.playSfx('uiClick');
          if (kind === 'whiteboard') setShowWhiteboard(true);
          else if (kind === 'jukebox') setShowJukebox(true);
          else if (kind === 'ping_pong') setShowPingPong(true);
          else if (kind === 'dartboard') setShowDartboard(true);
          else if (kind === 'golf') setShowGolfLobby(true);
        }}
        onJoinGolfRoom={handleJoinGolfRoom}
        onDismissGolfRoom={(roomId) => {
          setDismissedGolfRoomIds((prev) => {
            const next = new Set(prev);
            next.add(roomId);
            return next;
          });
        }}
        onToggleAdminEditor={() => {
          setAdminEditMode((open) => !open);
        }}
        onOpenRoleManager={() => setShowRoleManager(true)}
        onOpenKrustyKashConfig={() => setShowKrustyKashConfig(true)}
        onOpenChangelog={openChangelog}
        onRespawn={() => {
          canvasHandleRef.current?.respawnLocal();
          showToast('Respawned at office spawn');
        }}
        onSetLightingOverride={(mode) => {
          setLightingOverride(mode);
          soundEngine.playSfx('uiClick');
          if (mode === null) {
            showToast('Synced to Global 30-min Office Clock');
          } else {
            showToast(`Local preview: ${mode.toUpperCase()} lighting`);
          }
        }}
        onToggleMute={() => {
          const next = !muted;
          soundEngine.setMuted(next);
          setMuted(next);
        }}
        onToggleViewMode={() => {
          canvasHandleRef.current?.toggleView();
        }}
        onFitOffice={() => {
          canvasHandleRef.current?.fitOffice();
        }}
        onRecenter={() => {
          canvasHandleRef.current?.recenter();
        }}
        onToggleDemoRole={
          backend.setDemoRole
            ? async () => {
                const cycle: Record<UserRole, UserRole> = {
                  owner: 'admin',
                  admin: 'member',
                  member: 'owner',
                };
                const nextRole = cycle[profile.role];
                const updated = await backend.setDemoRole!(nextRole);
                setProfile(updated);
                if (!isAdminRole(nextRole)) {
                  setAdminEditMode(false);
                  setShowRoleManager(false);
                  setShowKrustyKashConfig(false);
                }
                showToast(`Demo role switched to ${nextRole.toUpperCase()}`);
              }
            : undefined
        }
        onGoToFloor={(fl) => {
          canvasHandleRef.current?.goToFloor(fl);
          showToast(fl === 0 ? 'Walking down to 1F Atrium...' : 'Walking up to 2F Main HQ...');
        }}
        onSignOut={async () => {
          soundEngine.stopJukebox();
          await backend.signOut();
          useHudStore.getState().resetHud();
          setProfile(null);
          setLocalPresence(null);
          setPeers({});
          setSnapshotLoaded(false);
          setShowKrustyKashConfig(false);
          setKrustyKashConfig(DEFAULT_KRUSTY_KASH_CONFIG);
          setLayout(ensureLowerFloor(createDefaultOfficeLayout()));
          setConnectionStatus('connected');
        }}
        onReconnect={() => {
          void backend.reconnect();
        }}
      />

      {adminEditMode && isAdminRole(profile.role) && (
        <MapEditorStudio
          initialLayout={layout}
          initialFloorId={activeFloor?.id ?? DEFAULT_FLOOR_ID}
          deskAssignments={deskAssignments}
          deskCustomizations={deskCustomizations}
          floorLampStates={floorLampStates}
          lighting={lighting}
          canResetDefault={isOwnerRole(profile.role)}
          onSave={async (nextLayout) => {
            await backend.saveLayout(nextLayout);
            setLayout(nextLayout);
            clampLocalPlayerToLayout(getFloorAsLayout(nextLayout, activeFloorIdRef.current));
            setAdminEditMode(false);
            showToast('Map published for all teammates!');
          }}
          onResetDefault={async (def) => {
            await backend.resetLayout(def);
            setLayout(def);
            clampLocalPlayerToLayout(getFloorAsLayout(def, activeFloorIdRef.current));
            showToast('Reset office to default layout');
          }}
          onCancel={() => setAdminEditMode(false)}
        />
      )}

      {/* Modals */}
      {showAvatarModal && (
        <AvatarEditorModal
          profile={profile}
          onSave={async (patch: {
            displayName: string;
            roleTitle: string;
            avatar: AvatarConfig;
          }) => {
            const updated = await backend.updateProfile(patch);
            setProfile(updated);
            updateLocalPresence({
              displayName: updated.displayName,
              roleTitle: updated.roleTitle,
              avatar: updated.avatar,
            });
            showToast('Avatar updated!');
          }}
          onClose={() => setShowAvatarModal(false)}
        />
      )}

      {deskModalId && (
        <DeskEditorModal
          deskId={deskModalId}
          deskLabel={activeDeskItem?.meta?.deskLabel ?? deskModalId}
          userId={profile.id}
          userName={profile.displayName}
          assignment={deskAssignments.find((a) => a.deskId === deskModalId)}
          initialCustomization={deskCustomizations[deskModalId]}
          onClaim={async (did) => {
            const next = await backend.claimDesk(did, profile.id, profile.displayName);
            setDeskAssignments(next);
            updateLocalPresence({ status: 'working' });
            showToast('Desk claimed! Welcome to your workstation.');
          }}
          onUnclaim={async (did) => {
            const next = await backend.unclaimDesk(did);
            setDeskAssignments(next);
            showToast('Desk released');
          }}
          onSaveCustomization={async (cfg) => {
            const saved = await backend.saveDeskCustomization(cfg);
            setDeskCustomizations((prev) => ({ ...prev, [saved.deskId]: saved }));
            showToast('Personal desk zone saved!');
          }}
          onClose={() => setDeskModalId(null)}
        />
      )}

      {showWhiteboard && (
        <WhiteboardModal
          userId={profile.id}
          userName={profile.displayName}
          canClear={isAdminRole(profile.role)}
          strokes={whiteboardStrokes}
          stickies={whiteboardStickies}
          liveStrokes={liveStrokes}
          onBroadcastBatch={(batch) => backend.broadcastWhiteboardBatch(batch)}
          onSaveStroke={async (stroke) => {
            await backend.saveWhiteboardStroke(stroke);
          }}
          onClearBoard={async () => {
            await backend.clearWhiteboard();
          }}
          onUpsertSticky={async (sticky) => {
            await backend.upsertWhiteboardSticky(sticky);
          }}
          onDeleteSticky={async (id) => {
            await backend.deleteWhiteboardSticky(id);
          }}
          onClose={() => setShowWhiteboard(false)}
        />
      )}

      {showJukebox && (
        <JukeboxModal
          playing={jukeboxState.playing}
          trackIndex={jukeboxState.trackIndex}
          onTogglePlay={(playing, trackIndex) => {
            if (playing) {
              soundEngine.startJukebox(trackIndex);
            } else {
              soundEngine.stopJukebox();
            }
            setJukeboxState({ playing, trackIndex });
            backend.broadcastJukeboxState({
              playing,
              trackIndex,
              updatedBy: profile.displayName,
            });
          }}
          onClose={() => setShowJukebox(false)}
        />
      )}

      {showPingPong && <PingPongModal onClose={() => setShowPingPong(false)} />}

      {showDartboard && (
        <DartboardModal
          playerName={profile.displayName}
          scores={dartScores}
          onSubmitScore={async (score, playerName) => {
            const next = await backend.submitDartScore(score, playerName);
            setDartScores(next);
          }}
          onClose={() => setShowDartboard(false)}
        />
      )}

      {showGolfLobby && !activeGolfMatch && (
        <GolfLobbyModal
          profile={profile}
          openRooms={openGolfRoomList}
          joinedRoomId={joinedGolfRoomId}
          golfScores={golfScores}
          onStartSolo={({ totalHoles, chaosMode }) => {
            const roomId = `golf-solo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
            setShowGolfLobby(false);
            setActiveGolfMatch({
              roomId,
              hostId: profile.id,
              isSolo: true,
              chaosMode,
              totalHoles,
              players: [
                {
                  userId: profile.id,
                  displayName: profile.displayName,
                  avatar: profile.avatar,
                  color: GOLF_BALL_COLORS[0],
                },
              ],
            });
          }}
          onCreateRoom={({ totalHoles, chaosMode }) => {
            const roomId = `golf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
            const room: GolfRoomAnnouncePayload = {
              roomId,
              hostId: profile.id,
              hostName: profile.displayName,
              hostAvatar: profile.avatar,
              chaosMode,
              totalHoles,
              status: 'lobby',
              players: [
                {
                  userId: profile.id,
                  displayName: profile.displayName,
                  avatar: profile.avatar,
                  color: GOLF_BALL_COLORS[0],
                },
              ],
              sentAt: Date.now(),
            };
            setOpenGolfRooms((prev) => ({ ...prev, [roomId]: room }));
            setJoinedGolfRoomId(roomId);
            backend.broadcastGolfRoomAnnounce(room);
            showToast('Golf lobby opened! Teammates can join now.');
          }}
          onJoinRoom={handleJoinGolfRoom}
          onLeaveRoom={(roomId) => {
            const room = openGolfRooms[roomId];
            setJoinedGolfRoomId(null);
            if (room && room.hostId === profile.id) {
              backend.broadcastGolfRoomAnnounce({
                ...room,
                status: 'closed',
                sentAt: Date.now(),
              });
              setOpenGolfRooms((prev) => {
                const copy = { ...prev };
                delete copy[roomId];
                return copy;
              });
            } else {
              backend.broadcastGolfJoin({
                roomId,
                userId: profile.id,
                displayName: profile.displayName,
                avatar: profile.avatar,
                action: 'leave',
                sentAt: Date.now(),
              });
            }
          }}
          onStartRoom={(roomId) => {
            const room = openGolfRooms[roomId];
            if (!room || room.hostId !== profile.id) return;
            backend.broadcastGolfStart({
              roomId: room.roomId,
              hostId: room.hostId,
              chaosMode: room.chaosMode,
              totalHoles: room.totalHoles,
              players: room.players,
              startedAt: Date.now(),
            });
            backend.broadcastGolfRoomAnnounce({
              ...room,
              status: 'playing',
              sentAt: Date.now(),
            });
            setOpenGolfRooms((prev) => {
              const copy = { ...prev };
              delete copy[roomId];
              return copy;
            });
            setJoinedGolfRoomId(null);
            setShowGolfLobby(false);
            setActiveGolfMatch({
              roomId: room.roomId,
              hostId: room.hostId,
              isSolo: room.players.length <= 1,
              chaosMode: room.chaosMode,
              totalHoles: room.totalHoles,
              players: room.players,
            });
          }}
          onClose={() => setShowGolfLobby(false)}
        />
      )}

      {showRoleManager && isAdminRole(profile.role) && (
        <RoleManagerModal
          currentUser={profile}
          onlineUserIds={new Set(peerList.map((p) => p.userId))}
          onLoadProfiles={() => backend.listProfiles()}
          onChangeRole={(userId, role) => backend.setUserRole(userId, role)}
          onChangeSkin={(userId, skin) => backend.setUserSkin(userId, skin)}
          onLoadInviteCode={() => backend.getInviteCode()}
          onSaveInviteCode={(code) => backend.setInviteCode(code)}
          onClose={() => setShowRoleManager(false)}
        />
      )}

      {showKrustyKashConfig && isAdminRole(profile.role) && (
        <KrustyKashConfigModal
          config={krustyKashConfig}
          onSave={async (next) => {
            const saved = await backend.saveKrustyKashConfig(next);
            setKrustyKashConfig(saved);
            showToast('Krusty Kash economy config saved!');
          }}
          onClose={() => setShowKrustyKashConfig(false)}
        />
      )}

      {showChangelog && (
        <ChangelogModal onClose={() => setShowChangelog(false)} />
      )}

      {activeSignboard && (
        <SignboardEditorModal
          initialConfig={activeSignboard.meta?.signboard}
          readOnly={!isAdminRole(profile.role)}
          onSave={async (nextCfg: SignboardConfig) => {
            const nextLayout = cloneLayout(layout);
            const targetIn2F = nextLayout.furniture.find(
              (f) => f.id === activeSignboard.id && f.type === 'signboard'
            );
            const targetIn1F = !targetIn2F
              ? nextLayout.lowerFloor?.furniture.find(
                  (f) => f.id === activeSignboard.id && f.type === 'signboard'
                )
              : undefined;
            const target = targetIn2F ?? targetIn1F;
            if (target) {
              const fp = getSignboardFootprint(nextCfg, target.dir);
              target.meta = { ...target.meta, signboard: nextCfg };
              target.w = fp.w;
              target.h = fp.h;
              target.x = Math.max(0, Math.min(nextLayout.width - fp.w, target.x));
              target.y = Math.max(0, Math.min(nextLayout.height - fp.h, target.y));
            }
            await backend.saveLayout(nextLayout);
            setLayout(nextLayout);
            showToast('Signboard updated for everyone!');
          }}
          onClose={() => setSignboardModalId(null)}
        />
      )}

      {/* Confirm duel challenge modal */}
      <DuelConfirmModal
        target={activeDuel ? null : challengeTarget}
        localAvatar={profile.avatar}
        onConfirm={(target) => {
          const duelId = `duel-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          setChallengeTarget(null);
          setOutgoingDuel({
            duelId,
            targetId: target.userId,
            targetName: target.displayName,
            targetAvatar: target.avatar,
          });
          backend.broadcastDuelInvite({
            duelId,
            fromId: profile.id,
            fromName: profile.displayName,
            fromAvatar: profile.avatar,
            toId: target.userId,
            toName: target.displayName,
            sentAt: Date.now(),
          });
          showToast(`Duel challenge sent to ${target.displayName}!`);
        }}
        onClose={() => setChallengeTarget(null)}
      />

      {/* Dedicated 3D Duel Arena (lazy-loaded so Three.js stays out of main bundle) */}
      {activeDuel && (
        <React.Suspense
          fallback={
            <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#060911] text-slate-200 gap-3">
              <div className="h-8 w-8 rounded-full border-2 border-sky-400 border-t-transparent animate-spin" />
              <div className="font-pixel text-xs tracking-widest text-sky-300">
                LOADING 3D ARENA…
              </div>
            </div>
          }
        >
          <DuelArena
            duelId={activeDuel.duelId}
            isHost={activeDuel.isHost}
            localPlayer={{
              userId: profile.id,
              displayName: profile.displayName,
              avatar: profile.avatar,
            }}
            opponent={activeDuel.opponent}
            onBroadcastVel={(payload) => backend.broadcastVelocity(payload)}
            onBroadcastAttack={(payload) => backend.broadcastAttack(payload)}
            onBroadcastDamage={(payload) => backend.broadcastDamage(payload)}
            onBroadcastDuelEnd={(payload) => backend.broadcastDuelEnd(payload)}
            onBroadcastHealthPackSpawn={(payload) => backend.broadcastHealthPackSpawn(payload)}
            onBroadcastHealthPackPickup={(payload) => backend.broadcastHealthPackPickup(payload)}
            duelRewardAmount={computeEffectiveKrustyKash(krustyKashConfig, 'duel_win')}
            duelMultiplier={computeCombinedMultiplier(krustyKashConfig, 'duel_win')}
            onDuelWon={async (wonDuelId, reason) => {
              if (rewardedDuelIdsRef.current.has(wonDuelId)) return;
              rewardedDuelIdsRef.current.add(wonDuelId);
              try {
                const res = await backend.awardDuelKrustyKash(wonDuelId, reason);
                setProfile((prev) =>
                  prev ? { ...prev, krustyKash: res.balance } : prev
                );
                updateLocalPresence({ krustyKash: res.balance });
                if (res.awarded && res.amount > 0) {
                  soundEngine.playSfx('emoteChime');
                  showToast(`+${res.amount} Krusty Kash! (Total: ${res.balance})`);
                }
              } catch (err) {
                rewardedDuelIdsRef.current.delete(wonDuelId);
                showToast(
                  err instanceof Error ? err.message : 'Could not award Krusty Kash'
                );
              }
            }}
            onExit={() => {
              setActiveDuel(null);
              showToast('Returned to the office');
            }}
            handleRef={duelArenaHandleRef}
          />
        </React.Suspense>
      )}

      {/* Dedicated 3D Outdoor Sunny Links Mini-Golf (lazy-loaded) */}
      {activeGolfMatch && (
        <React.Suspense
          fallback={
            <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#38bdf8] text-white gap-3">
              <div className="h-8 w-8 rounded-full border-2 border-white border-t-transparent animate-spin" />
              <div className="font-pixel text-xs tracking-widest drop-shadow">
                LOADING SUNNY LINKS 3D…
              </div>
            </div>
          }
        >
          <GolfArena
            key={activeGolfMatch.roomId}
            roomId={activeGolfMatch.roomId}
            hostId={activeGolfMatch.hostId}
            isSolo={activeGolfMatch.isSolo}
            chaosMode={activeGolfMatch.chaosMode}
            totalHoles={activeGolfMatch.totalHoles}
            localPlayer={{
              userId: profile.id,
              displayName: profile.displayName,
              avatar: profile.avatar,
            }}
            players={activeGolfMatch.players}
            onBroadcastState={(payload) => backend.broadcastGolfState(payload)}
            onBroadcastBump={(payload) => backend.broadcastGolfBump(payload)}
            onBroadcastChaos={(payload) => backend.broadcastGolfChaos(payload)}
            onBroadcastHoleAdvance={(payload) => backend.broadcastGolfHoleAdvance(payload)}
            onSubmitScore={async (entry) => {
              const next = await backend.submitGolfScore(entry);
              setGolfScores(next);
            }}
            onPlayAgain={() => {
              const prev = activeGolfMatch;
              if (prev.isSolo) {
                setActiveGolfMatch({
                  ...prev,
                  roomId: `golf-solo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                });
              } else {
                setActiveGolfMatch(null);
                setShowGolfLobby(true);
              }
            }}
            onExit={() => {
              if (!activeGolfMatch.isSolo) {
                backend.broadcastGolfJoin({
                  roomId: activeGolfMatch.roomId,
                  userId: profile.id,
                  displayName: profile.displayName,
                  avatar: profile.avatar,
                  action: 'leave',
                  sentAt: Date.now(),
                });
              }
              setActiveGolfMatch(null);
              showToast('Returned to the office');
            }}
            handleRef={golfArenaHandleRef}
          />
        </React.Suspense>
      )}
    </div>
  );
};

export default App;
