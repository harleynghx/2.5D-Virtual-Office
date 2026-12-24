import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { soundEngine } from './audio/soundEngine';
import { createBackend, isSupabaseConfigured } from './backend/createBackend';
import { AuthScreen } from './components/AuthScreen';
import { AvatarEditorModal } from './components/AvatarEditorModal';
import { BottomToolbar } from './components/BottomToolbar';
import { ChangelogModal } from './components/ChangelogModal';
import { DartboardModal } from './components/DartboardModal';
import { DeskEditorModal } from './components/DeskEditorModal';
import { DuelArena, type DuelArenaHandle, type DuelParticipant } from './components/DuelArena';
import { JukeboxModal } from './components/JukeboxModal';
import { MapEditorStudio } from './components/MapEditorStudio';
import { OfficeCanvas, type OfficeCanvasHandle } from './components/OfficeCanvas';
import { PingPongModal } from './components/PingPongModal';
import { RightSidebar } from './components/RightSidebar';
import { getWeaponForSkin } from './engine/combat';
import { RoleManagerModal } from './components/RoleManagerModal';
import { WhiteboardModal } from './components/WhiteboardModal';
import { createDefaultOfficeLayout } from './data/defaultOffice';
import { CURRENT_VERSION } from './data/changelog';
import {
  loadInitialCameraState,
  type CameraState,
  type ViewMode,
} from './engine/camera';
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
  isAdminRole,
  isOwnerRole,
  type ConnectionStatus,
  type OfficeBackend,
  type UserProfile,
  type UserRole,
} from './types/backend';
import type {
  DeskAssignment,
  DeskCustomization,
  FurnitureItem,
  LightingMode,
  OfficeLayout,
} from './types/office';
import type {
  ChatMessage,
  DartScore,
  DuelInvitePayload,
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

  const [layout, setLayout] = useState<OfficeLayout>(() => createDefaultOfficeLayout());
  const [peers, setPeers] = useState<Record<string, PresenceState>>({});
  const [deskAssignments, setDeskAssignments] = useState<DeskAssignment[]>([]);
  const [deskCustomizations, setDeskCustomizations] = useState<
    Record<string, DeskCustomization>
  >({});
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [whiteboardStrokes, setWhiteboardStrokes] = useState<WhiteboardStroke[]>([]);
  const [whiteboardStickies, setWhiteboardStickies] = useState<WhiteboardSticky[]>([]);
  const [liveStrokes, setLiveStrokes] = useState<Record<string, WhiteboardBatchPayload>>({});
  const [dartScores, setDartScores] = useState<DartScore[]>([]);

  // Local UI state
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarTab, setSidebarTab] = useState<'team' | 'chat'>('team');
  const [unreadChat, setUnreadChat] = useState(0);
  const [lighting, setLighting] = useState<LightingMode>('day');
  const [muted, setMuted] = useState<boolean>(() => soundEngine.isMuted());
  const [zoomIndex, setZoomIndex] = useState(0); // 0 = Fit whole office
  const [jukeboxState, setJukeboxState] = useState({ playing: false, trackIndex: 0 });
  const [floorLampStates, setFloorLampStates] = useState<Record<string, boolean>>({});
  const [toast, setToast] = useState<string | null>(null);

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
  const [showRoleManager, setShowRoleManager] = useState(false);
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
  const activeDuelRef = useRef(activeDuel);
  activeDuelRef.current = activeDuel;
  const outgoingDuelRef = useRef(outgoingDuel);
  outgoingDuelRef.current = outgoingDuel;

  const canvasHandleRef = useRef<OfficeCanvasHandle | null>(null);
  const cameraRef = useRef<CameraState>(loadInitialCameraState(14 * 32, 9.5 * 32));
  const [viewMode, setViewMode] = useState<ViewMode>(cameraRef.current.viewMode);
  const sidebarTabRef = useRef(sidebarTab);
  sidebarTabRef.current = sidebarTab;
  const sidebarOpenRef = useRef(sidebarOpen);
  sidebarOpenRef.current = sidebarOpen;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(id);
  }, [toast]);

  // Try restoring session on load
  useEffect(() => {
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
  const profileId = profile?.id ?? null;
  const profileRef = useRef<UserProfile | null>(profile);
  profileRef.current = profile;

  useEffect(() => {
    const activeProfile = profileRef.current;
    if (!profileId || !activeProfile) return;

    setSnapshotLoaded(false);
    const defaultLayout = createDefaultOfficeLayout();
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
      sittingChairId: savedSpot?.sittingChairId ?? null,
      activeEmote: null,
      hp: 100,
      maxHp: 100,
      isDead: false,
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
          canvasHandleRef.current?.applyRemoteWalk(payload);
        },
        onVelocityUpdate: (payload) => {
          if (activeDuelRef.current && payload.userId === activeDuelRef.current.opponent.userId) {
            duelArenaHandleRef.current?.applyRemoteVelocity(payload);
            return;
          }
          canvasHandleRef.current?.applyRemoteVel(payload);
        },
        onEmote: (payload) => {
          canvasHandleRef.current?.applyRemoteEmote(payload);
        },
        onAttack: (payload) => {
          if (activeDuelRef.current && payload.duelId === activeDuelRef.current.duelId) {
            duelArenaHandleRef.current?.applyRemoteAttack(payload);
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
          setLayout(nextLayout);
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
            if (!sidebarOpenRef.current || sidebarTabRef.current !== 'chat') {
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
        onDartScoresUpdated: (scores) => {
          setDartScores(scores);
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
        const maxX = Math.max(48, (snap.layout.width - 1.5) * 32);
        const maxY = Math.max(80, (snap.layout.height - 1.5) * 32);
        cameraRef.current = {
          ...loadInitialCameraState(
            (snap.layout.width * 32) / 2,
            (snap.layout.height * 32) / 2
          ),
          zoomIndex: 0,
        };
        setZoomIndex(0);
        setViewMode(cameraRef.current.viewMode);
        setLayout(snap.layout);
        setDeskAssignments(snap.deskAssignments);
        setDeskCustomizations(snap.deskCustomizations);
        setChatMessages(snap.chatMessages);
        setWhiteboardStrokes(snap.whiteboardStrokes);
        setWhiteboardStickies(snap.whiteboardStickies);
        setDartScores(snap.dartScores);
        const clampedX = Math.max(48, Math.min(maxX, initialPresence.x));
        const clampedY = Math.max(80, Math.min(maxY, initialPresence.y));
        const chairMissing = Boolean(
          initialPresence.sittingChairId &&
            !snap.layout.furniture.some(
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

  const handleInteractFurniture = useCallback(
    (item: FurnitureItem) => {
      if (!profile) return;
      switch (item.type) {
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
      }
    },
    [giveHeldItem, profile, showToast, updateLocalPresence]
  );

  const clampLocalPlayerToLayout = useCallback(
    (nextLayout: OfficeLayout) => {
      const maxX = Math.max(48, (nextLayout.width - 1.5) * 32);
      const maxY = Math.max(80, (nextLayout.height - 1.5) * 32);
      setLocalPresence((prev) => {
        if (!prev) return prev;
        const nx = Math.max(48, Math.min(maxX, prev.x));
        const ny = Math.max(80, Math.min(maxY, prev.y));
        const chairStillExists =
          !prev.sittingChairId ||
          nextLayout.furniture.some((f) => f.type === 'chair' && f.id === prev.sittingChairId);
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
          const sb = createBackend(false);
          const user = await sb.signInWithEmail(email, password);
          setBackend(sb);
          setProfile(user);
        }}
        onSignUpSupabase={async (args) => {
          const sb = createBackend(false);
          const user = await sb.signUpWithEmail(args);
          setBackend(sb);
          setProfile(user);
        }}
        onSignInGitHub={async () => {
          const sb = createBackend(false);
          await sb.signInWithGitHub();
        }}
        onSignInGoogle={async () => {
          const sb = createBackend(false);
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

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0f121a] overflow-hidden">
      <div className="flex-1 flex min-h-0 relative">
        <OfficeCanvas
          layout={layout}
          localUserId={profile.id}
          localPresence={localPresence}
          peers={peers}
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
          onBroadcastWalk={(payload) => backend.broadcastWalkTarget(payload)}
          onBroadcastVel={(payload) => backend.broadcastVelocity(payload)}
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
          adminEditMode={false}
          adminTool={{ kind: 'move' }}
          selectedFurnitureId={null}
          snapPx={1}
          catalogDragItem={null}
          onAdminCanvasClick={() => {}}
          handleRef={canvasHandleRef}
        />

        <RightSidebar
          open={sidebarOpen}
          onToggleOpen={() => {
            setSidebarOpen((s) => {
              const next = !s;
              if (next && sidebarTab === 'chat') setUnreadChat(0);
              return next;
            });
          }}
          activeTab={sidebarTab}
          onChangeTab={(nextTab) => {
            setSidebarTab(nextTab);
            if (nextTab === 'chat') setUnreadChat(0);
          }}
          unreadChat={unreadChat}
          peers={peerList}
          localUserId={profile.id}
          localUserRole={profile.role}
          chatMessages={chatMessages}
          onSendChat={handleSendChat}
          onDeleteChat={async (messageId) => {
            try {
              await backend.deleteChatMessage(messageId);
            } catch (err) {
              showToast(err instanceof Error ? err.message : 'Delete failed');
            }
          }}
          onFocusPlayer={(p) => {
            canvasHandleRef.current?.focusAt(p.x, p.y);
          }}
          onChallengePlayer={(p) => {
            if (!activeDuel && !outgoingDuel && p.userId !== profile.id) {
              setChallengeTarget(p);
              soundEngine.playSfx('uiClick');
            }
          }}
          onOpenChangelog={openChangelog}
          hasUnseenChangelog={hasUnseenChangelog}
          onSignOut={async () => {
            soundEngine.stopJukebox();
            await backend.signOut();
            setProfile(null);
            setLocalPresence(null);
            setPeers({});
            setSnapshotLoaded(false);
            setLayout(createDefaultOfficeLayout());
            setConnectionStatus('connected');
          }}
          mode={backend.mode}
          connectionStatus={connectionStatus}
          onReconnect={() => {
            void backend.reconnect();
          }}
        />

        {adminEditMode && isAdminRole(profile.role) && (
          <MapEditorStudio
            initialLayout={layout}
            deskAssignments={deskAssignments}
            deskCustomizations={deskCustomizations}
            floorLampStates={floorLampStates}
            lighting={lighting}
            canResetDefault={isOwnerRole(profile.role)}
            onSave={async (nextLayout) => {
              await backend.saveLayout(nextLayout);
              setLayout(nextLayout);
              clampLocalPlayerToLayout(nextLayout);
              setAdminEditMode(false);
              showToast('Map published for all teammates!');
            }}
            onResetDefault={async (def) => {
              await backend.resetLayout(def);
              setLayout(def);
              clampLocalPlayerToLayout(def);
              showToast('Reset office to default layout');
            }}
            onCancel={() => setAdminEditMode(false)}
          />
        )}

        {backend.mode === 'supabase' && connectionStatus !== 'connected' && (
          <div
            className={`fixed top-12 left-1/2 -translate-x-1/2 z-40 px-3.5 py-1.5 rounded-full border shadow-xl flex items-center gap-2.5 text-[11px] font-pixel ${
              connectionStatus === 'offline'
                ? 'bg-red-950/95 border-red-400/70 text-red-200'
                : 'bg-amber-950/95 border-amber-400/70 text-amber-200'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                connectionStatus === 'offline'
                  ? 'bg-red-400'
                  : 'bg-amber-400 animate-pulse'
              }`}
            />
            <span>
              {connectionStatus === 'offline'
                ? 'Offline — waiting for network...'
                : 'Reconnecting to office...'}
            </span>
            <button
              type="button"
              onClick={() => {
                void backend.reconnect();
              }}
              className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                connectionStatus === 'offline'
                  ? 'bg-red-500/25 hover:bg-red-500/40 border-red-300/60 text-red-100'
                  : 'bg-amber-500/25 hover:bg-amber-500/40 border-amber-300/60 text-amber-100'
              }`}
            >
              {connectionStatus === 'offline' ? 'RECONNECT' : 'RETRY NOW'}
            </button>
          </div>
        )}

        {toast && (
          <div className="pointer-events-none fixed bottom-16 left-1/2 -translate-x-1/2 z-40 bg-[#161b26]/95 border border-amber-400/60 text-amber-200 px-4 py-2 rounded shadow-xl font-pixel text-xs">
            {toast}
          </div>
        )}
      </div>

      <BottomToolbar
        status={localPresence.status}
        customStatus={localPresence.customStatus}
        onChangeStatus={(st) => updateLocalPresence({ status: st })}
        onChangeCustomStatus={(txt) => updateLocalPresence({ customStatus: txt })}
        onTriggerEmote={handleTriggerEmote}
        lighting={lighting}
        onCycleLighting={() => {
          setLighting((l) => (l === 'day' ? 'evening' : l === 'evening' ? 'night' : 'day'));
          soundEngine.playSfx('uiClick');
        }}
        muted={muted}
        onToggleMute={() => {
          const next = !muted;
          soundEngine.setMuted(next);
          setMuted(next);
        }}
        jukeboxPlaying={jukeboxState.playing}
        onOpenJukebox={() => setShowJukebox(true)}
        onOpenAvatarEditor={() => setShowAvatarModal(true)}
        hasClaimedDesk={Boolean(myClaimedDesk)}
        onOpenDeskEditor={() => {
          if (myClaimedDesk) setDeskModalId(myClaimedDesk.deskId);
        }}
        userRole={profile.role}
        adminEditMode={adminEditMode}
        onToggleAdminEditor={() => {
          setAdminEditMode((open) => !open);
        }}
        onOpenRoleManager={() => setShowRoleManager(true)}
        demoMode={backend.mode === 'demo'}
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
                }
                showToast(`Demo role switched to ${nextRole.toUpperCase()}`);
              }
            : undefined
        }
        onRespawn={() => {
          canvasHandleRef.current?.respawnLocal();
          showToast('Respawned at office spawn');
        }}
        unreadChat={unreadChat}
        onOpenChat={() => {
          setSidebarOpen(true);
          setSidebarTab('chat');
          setUnreadChat(0);
        }}
      />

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

      {showChangelog && (
        <ChangelogModal onClose={() => setShowChangelog(false)} />
      )}

      {/* Outgoing duel waiting pill */}
      {outgoingDuel && !activeDuel && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-40 flex items-center gap-3 rounded-full border border-amber-400/60 bg-[#0d1422]/95 px-4 py-2 text-xs text-amber-200 shadow-xl">
          <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
          <span>Waiting for {outgoingDuel.targetName} to accept duel...</span>
          <button
            type="button"
            onClick={() => setOutgoingDuel(null)}
            className="rounded px-2 py-0.5 text-[10px] font-pixel bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
          >
            CANCEL
          </button>
        </div>
      )}

      {/* Incoming duel challenge banner */}
      {incomingDuel && !activeDuel && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-50 w-full max-w-sm rounded-xl border border-rose-500/60 bg-[#0f1625]/96 p-4 shadow-[0_0_40px_rgba(244,63,94,0.3)]">
          <div className="flex items-center gap-3">
            <span className="text-2xl">⚔️</span>
            <div className="min-w-0">
              <div className="font-pixel text-xs text-rose-300">DUEL CHALLENGE</div>
              <div className="text-xs text-slate-200 mt-0.5 truncate">
                <span className="font-semibold text-white">{incomingDuel.fromName}</span> challenged you to an arena duel!
              </div>
            </div>
          </div>
          <div className="mt-3.5 flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                const inv = incomingDuel;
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
              className="flex-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3 py-2 font-pixel text-[11px] text-slate-950 cursor-pointer"
            >
              ACCEPT
            </button>
            <button
              type="button"
              onClick={() => {
                const inv = incomingDuel;
                setIncomingDuel(null);
                backend.broadcastDuelResponse({
                  duelId: inv.duelId,
                  accepted: false,
                  responderId: profile.id,
                  responderName: profile.displayName,
                  sentAt: Date.now(),
                });
              }}
              className="flex-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 px-3 py-2 font-pixel text-[11px] text-slate-200 cursor-pointer"
            >
              DECLINE
            </button>
          </div>
        </div>
      )}

      {/* Confirm duel challenge modal */}
      {challengeTarget && !activeDuel && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
          onClick={() => setChallengeTarget(null)}
        >
          <div
            className="w-full max-w-xs rounded-xl border border-slate-600/80 bg-[#0f1625]/98 p-5 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="text-3xl mb-2">⚔️</div>
            <h3 className="font-pixel text-sm text-amber-300">CHALLENGE TO DUEL</h3>
            <p className="mt-2 text-xs text-slate-300">
              Invite <span className="font-semibold text-white">{challengeTarget.displayName}</span> to fight in the Arena?
            </p>
            <div className="mt-3 rounded-lg border border-slate-700/70 bg-slate-900/70 px-3 py-2 text-[11px] text-slate-300">
              Your weapon:{' '}
              <span className="font-semibold text-amber-300">
                {getWeaponForSkin(profile.avatar.skin).label}
              </span>
            </div>
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const target = challengeTarget;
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
                className="flex-1 rounded-lg bg-rose-500 hover:bg-rose-400 px-3 py-2 font-pixel text-[11px] text-white cursor-pointer"
              >
                SEND DUEL
              </button>
              <button
                type="button"
                onClick={() => setChallengeTarget(null)}
                className="flex-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 px-3 py-2 font-pixel text-[11px] text-slate-200 cursor-pointer"
              >
                CANCEL
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dedicated Duel Arena */}
      {activeDuel && (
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
          onExit={() => {
            setActiveDuel(null);
            showToast('Returned to the office');
          }}
          handleRef={duelArenaHandleRef}
        />
      )}
    </div>
  );
};

export default App;
