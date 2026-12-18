import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { soundEngine } from './audio/soundEngine';
import { createBackend, isSupabaseConfigured } from './backend/createBackend';
import {
  AdminLayoutPanel,
  type AdminToolMode,
  type CatalogDragPayload,
} from './components/AdminLayoutPanel';
import { AuthScreen } from './components/AuthScreen';
import { AvatarEditorModal } from './components/AvatarEditorModal';
import { BottomToolbar } from './components/BottomToolbar';
import { ChangelogModal } from './components/ChangelogModal';
import { DartboardModal } from './components/DartboardModal';
import { DeskEditorModal } from './components/DeskEditorModal';
import { JukeboxModal } from './components/JukeboxModal';
import { OfficeCanvas, type OfficeCanvasHandle } from './components/OfficeCanvas';
import { PingPongModal } from './components/PingPongModal';
import { RightSidebar } from './components/RightSidebar';
import { RoleManagerModal } from './components/RoleManagerModal';
import { WhiteboardModal } from './components/WhiteboardModal';
import {
  cloneLayout,
  createDefaultOfficeLayout,
  FURNITURE_SPECS,
  getRotatedFootprint,
  rotateDirectionCW,
} from './data/defaultOffice';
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
import type {
  AvatarConfig,
  EmoteId,
  HeldItem,
  UserStatus,
} from './types/avatar';
import { isAdminRole, type OfficeBackend, type UserProfile, type UserRole } from './types/backend';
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

  // Admin Layout Editor state
  const [adminEditMode, setAdminEditMode] = useState(false);
  const [adminTool, setAdminTool] = useState<AdminToolMode>({
    kind: 'move',
  });
  const [selectedFurnitureId, setSelectedFurnitureId] = useState<string | null>(null);
  const [snapPx, setSnapPx] = useState<number>(1);
  const [catalogDragItem, setCatalogDragItem] = useState<CatalogDragPayload | null>(null);
  const [layoutDirty, setLayoutDirty] = useState(false);
  const [savingLayout, setSavingLayout] = useState(false);
  const preEditLayoutRef = useRef<OfficeLayout | null>(null);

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

    const defaultLayout = createDefaultOfficeLayout();
    const spawnPos = tileCenterPx(defaultLayout.spawn.x, defaultLayout.spawn.y);
    const savedSpot = loadSavedLocalSpot(
      activeProfile.id,
      defaultLayout.width,
      defaultLayout.height
    );
    cameraRef.current = {
      ...loadInitialCameraState(
        (defaultLayout.width * 32) / 2,
        (defaultLayout.height * 32) / 2
      ),
      zoomIndex: 0,
    };
    setZoomIndex(0);
    setViewMode(cameraRef.current.viewMode);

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
          canvasHandleRef.current?.applyRemoteVel(payload);
        },
        onEmote: (payload) => {
          canvasHandleRef.current?.applyRemoteEmote(payload);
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
          preEditLayoutRef.current = cloneLayout(nextLayout);
          setLayoutDirty(false);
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
        setLayout(snap.layout);
        setDeskAssignments(snap.deskAssignments);
        setDeskCustomizations(snap.deskCustomizations);
        setChatMessages(snap.chatMessages);
        setWhiteboardStrokes(snap.whiteboardStrokes);
        setWhiteboardStickies(snap.whiteboardStickies);
        setDartScores(snap.dartScores);
        if (
          initialPresence.sittingChairId &&
          !snap.layout.furniture.some(
            (f) => f.type === 'chair' && f.id === initialPresence.sittingChairId
          )
        ) {
          canvasHandleRef.current?.standUpLocal();
          setLocalPresence((prev) => {
            if (!prev) return prev;
            const next = { ...prev, sittingChairId: null, lastSeen: Date.now() };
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
      })
      .catch((err) => {
        showToast(err instanceof Error ? err.message : 'Failed to connect');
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

  // Admin Canvas Edit Handler
  const handleAdminCanvasClick = useCallback(
    (fx: number, fy: number) => {
      if (!profile || !isAdminRole(profile.role)) return;
      const tx = Math.floor(fx);
      const ty = Math.floor(fy);

      setLayout((prev) => {
        const next = cloneLayout(prev);

        if (adminTool.kind === 'place_tile') {
          if (next.tiles[ty]) {
            next.tiles[ty][tx] = adminTool.tile;
          }
        } else if (adminTool.kind === 'place_furniture') {
          const { w, h } = getRotatedFootprint(adminTool.furniture, adminTool.dir);
          const id = `${adminTool.furniture}-${Date.now().toString(36)}`;
          const px = Math.max(0, Math.min(next.width - w, fx));
          const py = Math.max(0, Math.min(next.height - h, fy));
          next.furniture.push({
            id,
            type: adminTool.furniture,
            x: px,
            y: py,
            w,
            h,
            dir: adminTool.dir,
            meta:
              adminTool.furniture === 'desk_slot'
                ? { deskLabel: `Desk ${next.furniture.filter((f) => f.type === 'desk_slot').length + 1}` }
                : adminTool.furniture === 'chair'
                ? { seatKind: 'lounge' }
                : undefined,
          });
          setSelectedFurnitureId(id);
        } else if (adminTool.kind === 'rotate') {
          const item = next.furniture.find(
            (f) => fx >= f.x && fx < f.x + f.w && fy >= f.y && fy < f.y + f.h
          );
          if (!item) return prev;
          const nextDir = rotateDirectionCW(item.dir ?? (item.type === 'chair' ? 'up' : 'down'));
          const { w, h } = getRotatedFootprint(item.type, nextDir);
          item.dir = nextDir;
          item.w = w;
          item.h = h;
          item.x = Math.max(0, Math.min(next.width - w, item.x));
          item.y = Math.max(0, Math.min(next.height - h, item.y));
          setSelectedFurnitureId(item.id);
          soundEngine.playSfx('uiClick');
          showToast(`Rotated ${FURNITURE_SPECS[item.type].label} (${nextDir.toUpperCase()})`);
        } else if (adminTool.kind === 'delete') {
          let idx = -1;
          for (let i = next.furniture.length - 1; i >= 0; i--) {
            const f = next.furniture[i];
            if (fx >= f.x && fx < f.x + f.w && fy >= f.y && fy < f.y + f.h) {
              idx = i;
              break;
            }
          }
          if (idx >= 0) {
            const [removed] = next.furniture.splice(idx, 1);
            if (removed.id === selectedFurnitureId) setSelectedFurnitureId(null);
          } else {
            const zIdx = next.zones.findIndex(
              (z) => Math.abs(z.x - tx) <= 1 && Math.abs(z.y - ty) <= 1
            );
            if (zIdx >= 0) next.zones.splice(zIdx, 1);
          }
        } else if (adminTool.kind === 'zone') {
          next.zones.push({
            id: `zone-${Date.now().toString(36)}`,
            label: adminTool.label,
            x: tx,
            y: ty,
            color: adminTool.color,
          });
        }

        setLayoutDirty(true);
        return next;
      });
    },
    [adminTool, profile, selectedFurnitureId, showToast]
  );

  const handleMoveFurnitureLive = useCallback(
    (id: string, x: number, y: number) => {
      if (!profile || !isAdminRole(profile.role)) return;
      setLayout((prev) => {
        const next = cloneLayout(prev);
        const item = next.furniture.find((f) => f.id === id);
        if (!item) return prev;
        if (Math.abs(item.x - x) < 1e-6 && Math.abs(item.y - y) < 1e-6) return prev;
        item.x = x;
        item.y = y;
        return next;
      });
      setLayoutDirty(true);
    },
    [profile]
  );

  const handleDropCatalogItem = useCallback(
    (payload: CatalogDragPayload, x: number, y: number) => {
      if (!profile || !isAdminRole(profile.role)) return;
      if (payload.kind === 'furniture') {
        const fp = getRotatedFootprint(payload.furniture, payload.dir);
        const id = `${payload.furniture}-${Date.now().toString(36)}`;
        setLayout((prev) => {
          const next = cloneLayout(prev);
          next.furniture.push({
            id,
            type: payload.furniture,
            x: Math.max(0, Math.min(next.width - fp.w, x)),
            y: Math.max(0, Math.min(next.height - fp.h, y)),
            w: fp.w,
            h: fp.h,
            dir: payload.dir,
            meta:
              payload.furniture === 'desk_slot'
                ? { deskLabel: `Desk ${next.furniture.filter((f) => f.type === 'desk_slot').length + 1}` }
                : payload.furniture === 'chair'
                ? { seatKind: 'lounge' }
                : undefined,
          });
          return next;
        });
        setSelectedFurnitureId(id);
        setAdminTool({ kind: 'move' });
        setCatalogDragItem(null);
        setLayoutDirty(true);
        soundEngine.playSfx('uiClick');
        showToast(`Placed ${FURNITURE_SPECS[payload.furniture].label} — drag to adjust or R to rotate`);
      } else {
        setLayout((prev) => {
          const next = cloneLayout(prev);
          const tx = Math.floor(x);
          const ty = Math.floor(y);
          if (next.tiles[ty]) next.tiles[ty][tx] = payload.tile;
          return next;
        });
        setCatalogDragItem(null);
        setLayoutDirty(true);
      }
    },
    [profile, showToast]
  );

  const handleNudgeSelectedFurniture = useCallback(
    (dxPx: number, dyPx: number) => {
      if (!profile || !isAdminRole(profile.role) || !selectedFurnitureId) return;
      setLayout((prev) => {
        const next = cloneLayout(prev);
        const item = next.furniture.find((f) => f.id === selectedFurnitureId);
        if (!item) return prev;
        item.x = Math.max(0, Math.min(next.width - item.w, item.x + dxPx / 32));
        item.y = Math.max(0, Math.min(next.height - item.h, item.y + dyPx / 32));
        return next;
      });
      setLayoutDirty(true);
    },
    [profile, selectedFurnitureId]
  );

  const handleDeleteSelectedFurniture = useCallback(() => {
    if (!profile || !isAdminRole(profile.role) || !selectedFurnitureId) return;
    setLayout((prev) => {
      const next = cloneLayout(prev);
      const idx = next.furniture.findIndex((f) => f.id === selectedFurnitureId);
      if (idx < 0) return prev;
      const [removed] = next.furniture.splice(idx, 1);
      showToast(`Removed ${FURNITURE_SPECS[removed.type].label}`);
      return next;
    });
    setSelectedFurnitureId(null);
    setLayoutDirty(true);
  }, [profile, selectedFurnitureId, showToast]);

  const handleRotateAdminTool = useCallback(
    (fx: number, fy: number) => {
      if (!profile || !isAdminRole(profile.role)) return;
      if (adminTool.kind === 'place_furniture') {
        const nextDir = rotateDirectionCW(adminTool.dir);
        setAdminTool({ ...adminTool, dir: nextDir });
        soundEngine.playSfx('uiClick');
        return;
      }
      setLayout((prev) => {
        const next = cloneLayout(prev);
        const item = selectedFurnitureId
          ? next.furniture.find((f) => f.id === selectedFurnitureId)
          : next.furniture.find(
              (f) => fx >= f.x && fx < f.x + f.w && fy >= f.y && fy < f.y + f.h
            );
        if (!item) return prev;
        const nextDir = rotateDirectionCW(item.dir ?? (item.type === 'chair' ? 'up' : 'down'));
        const { w, h } = getRotatedFootprint(item.type, nextDir);
        item.dir = nextDir;
        item.w = w;
        item.h = h;
        item.x = Math.max(0, Math.min(next.width - w, item.x));
        item.y = Math.max(0, Math.min(next.height - h, item.y));
        setSelectedFurnitureId(item.id);
        soundEngine.playSfx('uiClick');
        showToast(`Rotated ${FURNITURE_SPECS[item.type].label} (${nextDir.toUpperCase()})`);
        setLayoutDirty(true);
        return next;
      });
    },
    [adminTool, profile, selectedFurnitureId, showToast]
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
      />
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
          adminEditMode={adminEditMode && isAdminRole(profile.role)}
          adminTool={adminTool}
          selectedFurnitureId={selectedFurnitureId}
          snapPx={snapPx}
          catalogDragItem={catalogDragItem}
          onAdminCanvasClick={handleAdminCanvasClick}
          onRotateAdminTool={handleRotateAdminTool}
          onSelectFurniture={setSelectedFurnitureId}
          onMoveFurnitureLive={handleMoveFurnitureLive}
          onDropCatalogItem={handleDropCatalogItem}
          onNudgeSelectedFurniture={handleNudgeSelectedFurniture}
          onDeleteSelectedFurniture={handleDeleteSelectedFurniture}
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
          onOpenChangelog={openChangelog}
          hasUnseenChangelog={hasUnseenChangelog}
          onSignOut={async () => {
            soundEngine.stopJukebox();
            await backend.signOut();
            setProfile(null);
            setLocalPresence(null);
            setPeers({});
          }}
          mode={backend.mode}
        />

        {adminEditMode && isAdminRole(profile.role) && (
          <AdminLayoutPanel
            tool={adminTool}
            onChangeTool={(t) => {
              if (t.kind !== 'move') setSelectedFurnitureId(null);
              setAdminTool(t);
            }}
            selectedFurnitureId={selectedFurnitureId}
            snapPx={snapPx}
            onChangeSnapPx={setSnapPx}
            onRotateSelected={() => handleRotateAdminTool(0, 0)}
            onDeleteSelected={handleDeleteSelectedFurniture}
            onStartCatalogDrag={setCatalogDragItem}
            dirty={layoutDirty}
            saving={savingLayout}
            onSave={async () => {
              setSavingLayout(true);
              try {
                await backend.saveLayout(layout);
                preEditLayoutRef.current = cloneLayout(layout);
                setLayoutDirty(false);
                showToast('Office layout saved for all teammates!');
              } catch (e) {
                showToast(e instanceof Error ? e.message : 'Save failed');
              } finally {
                setSavingLayout(false);
              }
            }}
            onReset={async () => {
              const def = createDefaultOfficeLayout();
              setSavingLayout(true);
              try {
                await backend.resetLayout(def);
                setLayout(def);
                preEditLayoutRef.current = cloneLayout(def);
                setSelectedFurnitureId(null);
                setLayoutDirty(false);
                showToast('Reset office to default layout');
              } finally {
                setSavingLayout(false);
              }
            }}
            onCancel={() => {
              if (layoutDirty && preEditLayoutRef.current) {
                setLayout(cloneLayout(preEditLayoutRef.current));
                setLayoutDirty(false);
                showToast('Discarded unsaved layout changes');
              }
              setAdminEditMode(false);
              setSelectedFurnitureId(null);
              setCatalogDragItem(null);
              preEditLayoutRef.current = null;
            }}
            onClose={() => {
              setAdminEditMode(false);
              setSelectedFurnitureId(null);
              setCatalogDragItem(null);
              preEditLayoutRef.current = null;
            }}
          />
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
          if (adminEditMode) {
            if (layoutDirty && preEditLayoutRef.current) {
              setLayout(cloneLayout(preEditLayoutRef.current));
              setLayoutDirty(false);
              showToast('Discarded unsaved layout changes');
            }
            setAdminEditMode(false);
            setSelectedFurnitureId(null);
            setCatalogDragItem(null);
            preEditLayoutRef.current = null;
          } else {
            preEditLayoutRef.current = cloneLayout(layout);
            setAdminEditMode(true);
            setAdminTool({ kind: 'move' });
            setSelectedFurnitureId(null);
          }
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
          onLoadInviteCode={() => backend.getInviteCode()}
          onSaveInviteCode={(code) => backend.setInviteCode(code)}
          onClose={() => setShowRoleManager(false)}
        />
      )}

      {showChangelog && (
        <ChangelogModal onClose={() => setShowChangelog(false)} />
      )}
    </div>
  );
};

export default App;
