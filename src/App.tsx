import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_AMBIENT_LEVELS,
  ambientEngine,
  type AmbientLevels,
} from './audio/ambientEngine';
import { soundEngine } from './audio/soundEngine';
import { createBackendAsync, isSupabaseConfigured } from './backend/createBackend';
import type { ArcadeMode } from './components/ArcadeGameModal';
import { BottomToolbar } from './components/BottomToolbar';
import type { DuelArenaHandle, DuelParticipant } from './components/DuelArena';
import { ElevatorModal, FloorSwitcher } from './components/FloorSwitcher';
import type { PomodoroPhase, PomodoroPreset } from './components/FocusPomodoroModal';
import { OfficeCanvas, type OfficeCanvasHandle } from './components/OfficeCanvas';
import { RightSidebar } from './components/RightSidebar';
import { CURRENT_VERSION } from './data/changelog';
import {
  loadDailyRituals,
  recordFocusSession,
  recordGymActivity,
  recordHydration,
  recordSocialPing,
  type GymActivityKey,
} from './data/dailyRituals';
import { createDefaultOfficeLayout } from './data/defaultOffice';
import {
  loadInitialCameraState,
  type CameraState,
  type ViewMode,
} from './engine/camera';
import { getWeaponForAvatar } from './engine/combat';
import {
  DEFAULT_FLOOR_ID,
  findDeskFloorId,
  findFloorArrivalSpot,
  findNearestWalkableWorldSpot,
  getFloorAsLayout,
  getFloorShortLabel,
  getLayoutFloors,
} from './engine/floorUtils';
import { ensureDeskChairs } from './engine/mapEditorUtils';
import { isTileSolid } from './engine/pathfinding';
import {
  loadSavedLocalSpot,
  saveLocalSpot,
  tileCenterPx,
} from './engine/simulation';
import {
  AVATAR_SKIN_META,
  DEFAULT_AVATAR_CONFIG,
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
import {
  TILE_SIZE,
  type DeskAssignment,
  type DeskCustomization,
  type FurnitureItem,
  type LightingMode,
  type OfficeFloor,
  type OfficeLayout,
} from './types/office';
import type {
  ChatMessage,
  DartScore,
  DuelEndPayload,
  DuelInvitePayload,
  PresenceState,
  WhiteboardBatchPayload,
  WhiteboardSticky,
  WhiteboardStroke,
} from './types/realtime';

const AuthScreen = lazy(() =>
  import('./components/AuthScreen').then((m) => ({ default: m.AuthScreen }))
);
const MapEditorStudio = lazy(() =>
  import('./components/MapEditorStudio').then((m) => ({ default: m.MapEditorStudio }))
);
const DuelArena = lazy(() =>
  import('./components/DuelArena').then((m) => ({ default: m.DuelArena }))
);
const AvatarEditorModal = lazy(() =>
  import('./components/AvatarEditorModal').then((m) => ({ default: m.AvatarEditorModal }))
);
const DeskEditorModal = lazy(() =>
  import('./components/DeskEditorModal').then((m) => ({ default: m.DeskEditorModal }))
);
const WhiteboardModal = lazy(() =>
  import('./components/WhiteboardModal').then((m) => ({ default: m.WhiteboardModal }))
);
const RoleManagerModal = lazy(() =>
  import('./components/RoleManagerModal').then((m) => ({ default: m.RoleManagerModal }))
);
const PingPongModal = lazy(() =>
  import('./components/PingPongModal').then((m) => ({ default: m.PingPongModal }))
);
const DartboardModal = lazy(() =>
  import('./components/DartboardModal').then((m) => ({ default: m.DartboardModal }))
);
const ArcadeGameModal = lazy(() =>
  import('./components/ArcadeGameModal').then((m) => ({ default: m.ArcadeGameModal }))
);
const JukeboxModal = lazy(() =>
  import('./components/JukeboxModal').then((m) => ({ default: m.JukeboxModal }))
);
const ChangelogModal = lazy(() =>
  import('./components/ChangelogModal').then((m) => ({ default: m.ChangelogModal }))
);
const FocusPomodoroModal = lazy(() =>
  import('./components/FocusPomodoroModal').then((m) => ({ default: m.FocusPomodoroModal }))
);
const AmbientMixerPopover = lazy(() =>
  import('./components/AmbientMixerPopover').then((m) => ({ default: m.AmbientMixerPopover }))
);
const OfficeMinimap = lazy(() =>
  import('./components/OfficeMinimap').then((m) => ({ default: m.OfficeMinimap }))
);

const INITIAL_POMODORO_PRESET: PomodoroPreset = {
  id: 'classic',
  label: '25/5',
  focusMin: 25,
  breakMin: 5,
};

const DEFAULT_DOCUMENT_TITLE = '2.5D Virtual Office — Cozy Pixel HQ';
const AMBIENT_LEVELS_KEY = 'vo:ambient_levels:v1';
const AMBIENT_BG_KEY = 'vo:ambient_bg:v1';
const POMODORO_STREAK_KEY = 'vo:pomodoro_streak:v1';
const LIGHTING_PREF_KEY = 'vo:lighting:v1';

type LightingPref = LightingMode | 'auto';

function resolveAutoLighting(hour = new Date().getHours()): LightingMode {
  if (hour >= 7 && hour <= 17) return 'day';
  if (hour >= 18 && hour <= 20) return 'evening';
  return 'night';
}

function loadSavedLightingPref(): LightingPref {
  try {
    const raw = window.localStorage.getItem(LIGHTING_PREF_KEY);
    if (raw === 'day' || raw === 'evening' || raw === 'night' || raw === 'auto') {
      return raw;
    }
    return 'day';
  } catch {
    return 'day';
  }
}

function saveLightingPref(pref: LightingPref): void {
  try {
    window.localStorage.setItem(LIGHTING_PREF_KEY, pref);
  } catch {
    // ignore storage failure
  }
}

function getTodayDateKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function clampAmbientValue(raw: unknown): number {
  const n = typeof raw === 'number' ? raw : 0;
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(100, Math.round(n)));
}

function loadSavedAmbientLevels(): AmbientLevels {
  try {
    const raw = window.localStorage.getItem(AMBIENT_LEVELS_KEY);
    if (!raw) return { ...DEFAULT_AMBIENT_LEVELS };
    const parsed = JSON.parse(raw) as Partial<AmbientLevels>;
    return {
      rain: clampAmbientValue(parsed.rain),
      cafe: clampAmbientValue(parsed.cafe),
      fireplace: clampAmbientValue(parsed.fireplace),
      keyboard: clampAmbientValue(parsed.keyboard),
      rooftop: clampAmbientValue(parsed.rooftop),
    };
  } catch {
    return { ...DEFAULT_AMBIENT_LEVELS };
  }
}

function loadSavedAmbientBg(): boolean {
  try {
    return window.localStorage.getItem(AMBIENT_BG_KEY) === '1';
  } catch {
    return false;
  }
}

function loadTodayPomodoroSessions(): number {
  try {
    const raw = window.localStorage.getItem(POMODORO_STREAK_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as { date?: string; count?: number };
    if (parsed.date === getTodayDateKey() && typeof parsed.count === 'number' && parsed.count >= 0) {
      return Math.floor(parsed.count);
    }
    return 0;
  } catch {
    return 0;
  }
}

function saveTodayPomodoroSessions(count: number): void {
  try {
    window.localStorage.setItem(
      POMODORO_STREAK_KEY,
      JSON.stringify({ date: getTodayDateKey(), count: Math.max(0, Math.floor(count)) })
    );
  } catch {
    // ignore storage failure
  }
}

function findSafePeerArrivalPos(
  floor: OfficeFloor,
  peerX: number,
  peerY: number
): { x: number; y: number } {
  const view: OfficeLayout = {
    width: floor.width,
    height: floor.height,
    tiles: floor.tiles,
    furniture: floor.furniture,
    zones: floor.zones,
    spawn: floor.spawn,
  };
  const tx0 = Math.max(1, Math.min(floor.width - 2, Math.floor(peerX / 32)));
  const ty0 = Math.max(1, Math.min(floor.height - 2, Math.floor(peerY / 32)));
  for (let radius = 0; radius <= 4; radius++) {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== radius) continue;
        const tx = tx0 + dx;
        const ty = ty0 + dy;
        if (tx < 1 || ty < 1 || tx >= floor.width - 1 || ty >= floor.height - 1) continue;
        if (!isTileSolid(view, tx, ty, { allowChairTiles: false })) {
          return { x: (tx + 0.5) * 32, y: (ty + 0.5) * 32 };
        }
      }
    }
  }
  return findFloorArrivalSpot(floor, 'elevator');
}

function formatPomodoroClock(sec: number): string {
  const clamped = Math.max(0, Math.floor(sec));
  const mm = Math.floor(clamped / 60);
  const ss = clamped % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

const noop = () => {};

const SPARRING_BOT_AVATAR: AvatarConfig = {
  ...DEFAULT_AVATAR_CONFIG,
  skinColor: '#e5b887',
  hairStyle: 'spiky',
  hairColor: '#1e293b',
  outfitStyle: 'hoodie',
  outfitColor: '#ef4444',
  pantsColor: '#1f2937',
  accessory: 'headphones',
  nameplateColor: '#fb7185',
  skin: 'none',
};

export const App: React.FC = () => {
  const supabaseAvailable = isSupabaseConfigured();
  const [backend, setBackend] = useState<OfficeBackend | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [booting, setBooting] = useState(true);
  const [snapshotLoaded, setSnapshotLoaded] = useState(false);

  const [layout, setLayout] = useState<OfficeLayout>(() => createDefaultOfficeLayout());
  const [activeFloorId, setActiveFloorId] = useState<string>(DEFAULT_FLOOR_ID);
  const activeFloorIdRef = useRef<string>(DEFAULT_FLOOR_ID);
  activeFloorIdRef.current = activeFloorId;
  const [initialUrlFloor] = useState<string | null>(() => {
    try {
      if (typeof window === 'undefined') return null;
      const raw = new URLSearchParams(window.location.search).get('floor')?.trim();
      return raw ? raw : null;
    } catch {
      return null;
    }
  });
  const pendingUrlFloorRef = useRef<string | null>(initialUrlFloor);
  const floorVelSeqRef = useRef(0);
  const [floorTransitionBanner, setFloorTransitionBanner] = useState<{
    shortLabel: string;
    name: string;
  } | null>(null);
  const floorBannerTimerRef = useRef<number | null>(null);

  const floors = useMemo(() => getLayoutFloors(layout), [layout]);
  const defaultFloorId = useMemo(
    () =>
      (layout.defaultFloorId && floors.some((f) => f.id === layout.defaultFloorId)
        ? layout.defaultFloorId
        : floors[0]?.id) ?? DEFAULT_FLOOR_ID,
    [floors, layout.defaultFloorId]
  );
  const activeFloor = useMemo(
    () => floors.find((f) => f.id === activeFloorId) ?? floors[0],
    [floors, activeFloorId]
  );
  const activeFloorLayout = useMemo(
    () => getFloorAsLayout(layout, activeFloor.id),
    [layout, activeFloor.id]
  );
  const { stairsUpLabel, stairsDownLabel } = useMemo(() => {
    const nextFloor = floors.find((f) => f.level > activeFloor.level);
    let prevFloor: (typeof floors)[number] | undefined;
    for (const f of floors) {
      if (f.level < activeFloor.level) prevFloor = f;
    }
    return {
      stairsUpLabel: nextFloor
        ? `Go Up → ${nextFloor.shortLabel} ${nextFloor.name}`
        : 'Top Floor',
      stairsDownLabel: prevFloor
        ? `Go Down → ${prevFloor.shortLabel} ${prevFloor.name}`
        : 'Ground Floor',
    };
  }, [floors, activeFloor.level]);

  const [peers, setPeers] = useState<Record<string, PresenceState>>({});
  const [deskAssignments, setDeskAssignments] = useState<DeskAssignment[]>([]);
  const [deskCustomizations, setDeskCustomizations] = useState<
    Record<string, DeskCustomization>
  >({});
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [whiteboardStrokes, setWhiteboardStrokes] = useState<WhiteboardStroke[]>([]);
  const [whiteboardStickies, setWhiteboardStickies] = useState<WhiteboardSticky[]>([]);
  const [liveStrokes, setLiveStrokes] = useState<Record<string, WhiteboardBatchPayload>>({});
  const liveStrokeTimestampsRef = useRef<Record<string, number>>({});
  const [dartScores, setDartScores] = useState<DartScore[]>([]);

  // Local UI state
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarTab, setSidebarTab] = useState<'team' | 'chat'>('team');
  const [unreadChat, setUnreadChat] = useState(0);
  const [lightingPref, setLightingPref] = useState<LightingPref>(loadSavedLightingPref);
  const [autoLighting, setAutoLighting] = useState<LightingMode>(() => resolveAutoLighting());
  const lighting: LightingMode = lightingPref === 'auto' ? autoLighting : lightingPref;

  useEffect(() => {
    if (lightingPref !== 'auto') return;
    const sync = () => {
      const next = resolveAutoLighting();
      setAutoLighting((prev) => (prev === next ? prev : next));
    };
    sync();
    const id = window.setInterval(sync, 60_000);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') sync();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [lightingPref]);
  const [muted, setMuted] = useState<boolean>(() => soundEngine.isMuted());
  const [zoomIndex, setZoomIndex] = useState(0); // 0 = Fit whole office
  const [jukeboxState, setJukeboxState] = useState({ playing: false, trackIndex: 0 });
  const [floorLampStates, setFloorLampStates] = useState<Record<string, boolean>>({});
  const [toast, setToast] = useState<string | null>(null);

  // Local presence state mirror (ref kept synchronously up-to-date for StrictMode-safe updates)
  const [localPresence, setLocalPresence] = useState<PresenceState | null>(null);
  const localPresenceRef = useRef<PresenceState | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('connected');

  // Modals
  const [showAvatarModal, setShowAvatarModal] = useState(false);
  const [deskModalId, setDeskModalId] = useState<string | null>(null);
  const [showWhiteboard, setShowWhiteboard] = useState(false);
  const [showJukebox, setShowJukebox] = useState(false);
  const [showPingPong, setShowPingPong] = useState(false);
  const [showDartboard, setShowDartboard] = useState(false);
  const [arcadeModalMode, setArcadeModalMode] = useState<ArcadeMode | null>(null);
  const [showRoleManager, setShowRoleManager] = useState(false);
  const [showChangelog, setShowChangelog] = useState(false);
  const [showElevatorModal, setShowElevatorModal] = useState(false);
  const [showPomodoro, setShowPomodoro] = useState(false);
  const [showAmbient, setShowAmbient] = useState(false);
  const [ambientLevels, setAmbientLevels] = useState<AmbientLevels>(() =>
    loadSavedAmbientLevels()
  );
  const [ambientPlayInBg, setAmbientPlayInBg] = useState<boolean>(() => loadSavedAmbientBg());
  const [minimapOpen, setMinimapOpen] = useState(true);
  const [followTargetUserId, setFollowTargetUserId] = useState<string | null>(null);
  const followTargetNameRef = useRef<string | null>(null);

  // Focus Pomodoro timer state (drift-free endsAt deadline while running)
  const [pomodoroPreset, setPomodoroPreset] = useState<PomodoroPreset>(INITIAL_POMODORO_PRESET);
  const [pomodoroPhase, setPomodoroPhase] = useState<PomodoroPhase>('focus');
  const [pomodoroRunning, setPomodoroRunning] = useState(false);
  const [pomodoroRemainingSec, setPomodoroRemainingSec] = useState(
    INITIAL_POMODORO_PRESET.focusMin * 60
  );
  const [pomodoroTotalSec, setPomodoroTotalSec] = useState(INITIAL_POMODORO_PRESET.focusMin * 60);
  const [pomodoroCompletedSessions, setPomodoroCompletedSessions] = useState<number>(() =>
    loadTodayPomodoroSessions()
  );
  const [dailyRituals, setDailyRituals] = useState(() => loadDailyRituals());
  const [pomodoroAutoStatus, setPomodoroAutoStatus] = useState(true);
  const [pomodoroFocusStatus, setPomodoroFocusStatus] = useState<'working' | 'dnd'>('dnd');

  const pomodoroPresetRef = useRef<PomodoroPreset>(pomodoroPreset);
  pomodoroPresetRef.current = pomodoroPreset;
  const pomodoroPhaseRef = useRef<PomodoroPhase>(pomodoroPhase);
  pomodoroPhaseRef.current = pomodoroPhase;
  const pomodoroRemainingRef = useRef<number>(pomodoroRemainingSec);
  pomodoroRemainingRef.current = pomodoroRemainingSec;
  const pomodoroEndsAtRef = useRef<number | null>(null);
  const pomodoroAutoStatusRef = useRef<boolean>(pomodoroAutoStatus);
  pomodoroAutoStatusRef.current = pomodoroAutoStatus;
  const pomodoroFocusStatusRef = useRef<'working' | 'dnd'>(pomodoroFocusStatus);
  pomodoroFocusStatusRef.current = pomodoroFocusStatus;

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
  const [practiceDuel, setPracticeDuel] = useState<{
    duelId: string;
    opponent: DuelParticipant;
  } | null>(null);

  const duelArenaHandleRef = useRef<DuelArenaHandle | null>(null);
  const pendingDuelDisconnectRef = useRef<DuelEndPayload | null>(null);
  const [pendingDisconnectDuelId, setPendingDisconnectDuelId] = useState<string | null>(null);
  const hasBootedRef = useRef(false);
  const activeDuelRef = useRef(activeDuel);
  activeDuelRef.current = activeDuel;
  const incomingDuelRef = useRef(incomingDuel);
  incomingDuelRef.current = incomingDuel;
  const outgoingDuelRef = useRef(outgoingDuel);
  outgoingDuelRef.current = outgoingDuel;

  const canvasHandleRef = useRef<OfficeCanvasHandle | null>(null);
  const [initialCamera] = useState<CameraState>(() =>
    loadInitialCameraState(14 * 32, 9.5 * 32)
  );
  const cameraRef = useRef<CameraState>(initialCamera);
  const [viewMode, setViewMode] = useState<ViewMode>(initialCamera.viewMode);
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

  useEffect(() => {
    return () => {
      if (floorBannerTimerRef.current !== null) {
        window.clearTimeout(floorBannerTimerRef.current);
        floorBannerTimerRef.current = null;
      }
    };
  }, []);

  const showFloorBanner = useCallback((shortLabel: string, name: string) => {
    if (floorBannerTimerRef.current !== null) {
      window.clearTimeout(floorBannerTimerRef.current);
    }
    setFloorTransitionBanner({ shortLabel, name });
    floorBannerTimerRef.current = window.setTimeout(() => {
      floorBannerTimerRef.current = null;
      setFloorTransitionBanner(null);
    }, 900);
  }, []);

  // Preload DuelArena chunk before a duel starts so mount is instant with zero dropped packets
  useEffect(() => {
    if (challengeTarget || incomingDuel || outgoingDuel || practiceDuel) {
      void import('./components/DuelArena');
    }
  }, [challengeTarget, incomingDuel, outgoingDuel, practiceDuel]);

  const openPracticeArena = useCallback(() => {
    if (activeDuelRef.current) return;
    void import('./components/DuelArena');
    soundEngine.playSfx('uiClick');
    setAdminEditMode(false);
    setPracticeDuel({
      duelId: `practice-${Date.now()}`,
      opponent: {
        userId: 'practice-bot',
        displayName: 'Sparring Bot',
        avatar: SPARRING_BOT_AVATAR,
      },
    });
  }, []);

  // Expire phantom live whiteboard strokes after 10s (e.g. peer disconnected mid-stroke)
  const hasLiveStrokes = Object.keys(liveStrokes).length > 0;
  useEffect(() => {
    if (!hasLiveStrokes) return;
    const interval = window.setInterval(() => {
      const cutoff = Date.now() - 10_000;
      let hasExpired = false;
      for (const ts of Object.values(liveStrokeTimestampsRef.current)) {
        if (ts < cutoff) {
          hasExpired = true;
          break;
        }
      }
      if (!hasExpired) return;
      setLiveStrokes((prev) => {
        const next = { ...prev };
        let changed = false;
        for (const sid of Object.keys(next)) {
          const ts = liveStrokeTimestampsRef.current[sid] ?? 0;
          if (ts < cutoff) {
            delete next[sid];
            delete liveStrokeTimestampsRef.current[sid];
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, 2000);
    return () => window.clearInterval(interval);
  }, [hasLiveStrokes]);

  // Detect opponent disconnect during an active duel (>3s absent from peers)
  const activeDuelId = activeDuel?.duelId ?? null;
  const activeDuelOpponentId = activeDuel?.opponent.userId ?? null;
  const opponentPresent = activeDuelOpponentId ? Boolean(peers[activeDuelOpponentId]) : true;
  useEffect(() => {
    if (!activeDuelId || !activeDuelOpponentId || opponentPresent) return;
    const localId = profile?.id ?? null;
    if (!localId) return;
    const timer = window.setTimeout(() => {
      const currentDuel = activeDuelRef.current;
      if (!currentDuel || currentDuel.duelId !== activeDuelId) return;
      const endPayload: DuelEndPayload = {
        duelId: currentDuel.duelId,
        winnerId: localId,
        reason: 'disconnect',
        sentAt: Date.now(),
      };
      if (duelArenaHandleRef.current) {
        duelArenaHandleRef.current.applyDuelEnd(endPayload);
      } else {
        pendingDuelDisconnectRef.current = endPayload;
        setPendingDisconnectDuelId(currentDuel.duelId);
      }
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [activeDuelId, activeDuelOpponentId, opponentPresent, profile?.id]);

  // Flush pending disconnect end payload as soon as lazy DuelArena attaches its handle
  useEffect(() => {
    if (!pendingDisconnectDuelId) return;
    const flush = () => {
      const pending = pendingDuelDisconnectRef.current;
      const currentDuel = activeDuelRef.current;
      if (!pending || !currentDuel || currentDuel.duelId !== pending.duelId) {
        pendingDuelDisconnectRef.current = null;
        setPendingDisconnectDuelId(null);
        return true;
      }
      if (duelArenaHandleRef.current) {
        pendingDuelDisconnectRef.current = null;
        setPendingDisconnectDuelId(null);
        duelArenaHandleRef.current.applyDuelEnd(pending);
        return true;
      }
      return false;
    };
    if (flush()) return;
    const interval = window.setInterval(() => {
      if (flush()) window.clearInterval(interval);
    }, 50);
    return () => window.clearInterval(interval);
  }, [pendingDisconnectDuelId, activeDuelId]);

  // Detect target disconnect while outgoing duel invite is pending (>3s absent from peers)
  const outgoingDuelId = outgoingDuel?.duelId ?? null;
  const outgoingTargetId = outgoingDuel?.targetId ?? null;
  const outgoingTargetPresent = outgoingTargetId ? Boolean(peers[outgoingTargetId]) : true;
  useEffect(() => {
    if (!outgoingDuelId || !outgoingTargetId || outgoingTargetPresent) return;
    const timer = window.setTimeout(() => {
      const cur = outgoingDuelRef.current;
      if (!cur || cur.duelId !== outgoingDuelId) return;
      outgoingDuelRef.current = null;
      setOutgoingDuel(null);
      showToast(`${cur.targetName} left the office — duel canceled.`);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [outgoingDuelId, outgoingTargetId, outgoingTargetPresent, showToast]);

  // Detect challenger disconnect while incoming duel invite is pending (>3s absent from peers)
  const incomingDuelId = incomingDuel?.duelId ?? null;
  const incomingSenderId = incomingDuel?.fromId ?? null;
  const incomingSenderPresent = incomingSenderId ? Boolean(peers[incomingSenderId]) : true;
  useEffect(() => {
    if (!incomingDuelId || !incomingSenderId || incomingSenderPresent) return;
    const timer = window.setTimeout(() => {
      const cur = incomingDuelRef.current;
      if (!cur || cur.duelId !== incomingDuelId) return;
      incomingDuelRef.current = null;
      setIncomingDuel(null);
      showToast(`${cur.fromName} left the office — duel invite expired.`);
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [incomingDuelId, incomingSenderId, incomingSenderPresent, showToast]);

  // Try restoring session once on initial boot (never re-run when backend switches on sign-in/demo join)
  useEffect(() => {
    if (hasBootedRef.current) return;
    let active = true;
    (async () => {
      try {
        const activeBackend = await createBackendAsync(false);
        if (!active) return;
        setBackend(activeBackend);
        const restored = await activeBackend.restoreSession();
        if (active && restored) {
          setProfile(restored);
        }
      } catch {
        // Fall through to AuthScreen on restore failure
      } finally {
        if (active) {
          hasBootedRef.current = true;
          setBooting(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const clampLocalPlayerToLayout = useCallback(
    (nextLayout: OfficeLayout, fitCamera = true) => {
      const nextFloors = getLayoutFloors(nextLayout);
      const currentFloorId = activeFloorIdRef.current;
      const targetFloor =
        nextFloors.find((f) => f.id === currentFloorId) ??
        nextFloors.find((f) => f.id === nextLayout.defaultFloorId) ??
        nextFloors.find((f) => f.id === DEFAULT_FLOOR_ID) ??
        nextFloors[0];
      const floorSwitched = targetFloor.id !== currentFloorId;
      if (floorSwitched) {
        activeFloorIdRef.current = targetFloor.id;
        setActiveFloorId(targetFloor.id);
      }
      const floorLayout = getFloorAsLayout(nextLayout, targetFloor.id);
      const prev = localPresenceRef.current;
      if (prev) {
        const maxX = Math.max(48, (floorLayout.width - 1.5) * 32);
        const maxY = Math.max(80, (floorLayout.height - 1.5) * 32);
        const fallbackSpawn = floorSwitched ? findFloorArrivalSpot(targetFloor, 'elevator') : null;
        const nx = Math.max(48, Math.min(maxX, fallbackSpawn?.x ?? prev.x));
        const ny = Math.max(80, Math.min(maxY, fallbackSpawn?.y ?? prev.y));
        const effective = ensureDeskChairs(floorLayout);
        const chairStillExists =
          !floorSwitched &&
          (!prev.sittingChairId ||
            effective.furniture.some((f) => f.type === 'chair' && f.id === prev.sittingChairId));
        if (
          floorSwitched ||
          prev.floorId !== targetFloor.id ||
          nx !== prev.x ||
          ny !== prev.y ||
          !chairStillExists
        ) {
          const updated: PresenceState = {
            ...prev,
            floorId: targetFloor.id,
            x: nx,
            y: ny,
            sittingChairId: chairStillExists ? prev.sittingChairId : null,
            lastSeen: Date.now(),
          };
          localPresenceRef.current = updated;
          setLocalPresence(updated);
          if (!chairStillExists) canvasHandleRef.current?.standUpLocal();
          saveLocalSpot(updated.userId, {
            x: updated.x,
            y: updated.y,
            dir: updated.dir,
            sittingChairId: updated.sittingChairId,
            status: updated.status,
            customStatus: updated.customStatus,
            floorId: targetFloor.id,
          });
          backend?.updatePresence(updated).catch(() => {});
        }
      }
      if (fitCamera) {
        canvasHandleRef.current?.fitOffice();
      }
    },
    [backend]
  );

  // Connect to office room once profile ID is authenticated (avoids reconnect on avatar/role edits)
  const profileId = profile?.id ?? null;
  const profileRef = useRef<UserProfile | null>(profile);
  profileRef.current = profile;

  useEffect(() => {
    const activeProfile = profileRef.current;
    if (!backend || !profileId || !activeProfile) return;

    setSnapshotLoaded(false);
    const defaultLayout = createDefaultOfficeLayout();
    const defaultFloors = getLayoutFloors(defaultLayout);
    const savedSpot = loadSavedLocalSpot(activeProfile.id, 96, 64);
    const requestedFloorId = pendingUrlFloorRef.current;
    const urlFloorMatch = requestedFloorId
      ? defaultFloors.find((f) => f.id === requestedFloorId)
      : undefined;
    const defaultFloorIdForInit = defaultLayout.defaultFloorId ?? DEFAULT_FLOOR_ID;
    const initialFloorId = urlFloorMatch?.id ?? savedSpot?.floorId ?? defaultFloorIdForInit;
    const savedMatchesInitialFloor = Boolean(
      savedSpot &&
        (savedSpot.floorId
          ? savedSpot.floorId === initialFloorId
          : !urlFloorMatch || urlFloorMatch.id === defaultFloorIdForInit)
    );
    const spawnPos =
      urlFloorMatch && !savedMatchesInitialFloor
        ? findFloorArrivalSpot(urlFloorMatch, 'elevator')
        : tileCenterPx(defaultLayout.spawn.x, defaultLayout.spawn.y);
    activeFloorIdRef.current = initialFloorId;
    setActiveFloorId(initialFloorId);

    const initialPresence: PresenceState = {
      userId: activeProfile.id,
      displayName: activeProfile.displayName,
      roleTitle: activeProfile.roleTitle,
      role: activeProfile.role,
      avatar: activeProfile.avatar,
      status: savedSpot?.status ?? 'working',
      customStatus: savedSpot?.customStatus ?? '',
      heldItem: 'none',
      x: savedMatchesInitialFloor && savedSpot ? savedSpot.x : spawnPos.x,
      y: savedMatchesInitialFloor && savedSpot ? savedSpot.y : spawnPos.y,
      dir: savedSpot?.dir ?? 'down',
      sittingChairId: savedMatchesInitialFloor && savedSpot ? savedSpot.sittingChairId : null,
      activeEmote: null,
      floorId: initialFloorId,
      hp: 100,
      maxHp: 100,
      isDead: false,
      lastSeen: Date.now(),
    };
    localPresenceRef.current = initialPresence;
    setLocalPresence(initialPresence);

    let cancelled = false;

    backend
      .connect(activeProfile, initialPresence, {
        onPresenceSync: (nextPeers) => {
          if (!cancelled) setPeers(nextPeers);
        },
        onWalkTarget: (payload) => {
          if (cancelled) return;
          canvasHandleRef.current?.applyRemoteWalk(payload);
        },
        onVelocityUpdate: (payload) => {
          if (cancelled) return;
          if (payload.duelId) {
            if (
              activeDuelRef.current?.duelId === payload.duelId &&
              payload.userId === activeDuelRef.current.opponent.userId
            ) {
              duelArenaHandleRef.current?.applyRemoteVelocity(payload);
            }
            return;
          }
          canvasHandleRef.current?.applyRemoteVel(payload);
        },
        onEmote: (payload) => {
          if (cancelled) return;
          canvasHandleRef.current?.applyRemoteEmote(payload);
        },
        onAttack: (payload) => {
          if (cancelled) return;
          if (activeDuelRef.current && payload.duelId === activeDuelRef.current.duelId) {
            duelArenaHandleRef.current?.applyRemoteAttack(payload);
          }
        },
        onDamage: (payload) => {
          if (cancelled) return;
          if (activeDuelRef.current && payload.duelId === activeDuelRef.current.duelId) {
            duelArenaHandleRef.current?.applyRemoteDamage(payload);
          }
        },
        onDuelInvite: (payload) => {
          if (cancelled) return;
          if (payload.toId !== activeProfile.id) return;
          const out = outgoingDuelRef.current;
          if (!activeDuelRef.current && out && out.targetId === payload.fromId) {
            // Resolve mutual simultaneous invite deterministically by userId order
            if (activeProfile.id > payload.fromId) {
              outgoingDuelRef.current = null;
              setOutgoingDuel(null);
              backend.broadcastDuelResponse({
                duelId: payload.duelId,
                accepted: true,
                responderId: activeProfile.id,
                responderName: profileRef.current?.displayName ?? activeProfile.displayName,
                sentAt: Date.now(),
              });
              soundEngine.playSfx('respawn');
              setPracticeDuel(null);
              const nextActiveDuel = {
                duelId: payload.duelId,
                isHost: false,
                opponent: {
                  userId: payload.fromId,
                  displayName: payload.fromName,
                  avatar: payload.fromAvatar,
                },
              };
              activeDuelRef.current = nextActiveDuel;
              setActiveDuel(nextActiveDuel);
            }
            return;
          }
          if (activeDuelRef.current || incomingDuelRef.current || outgoingDuelRef.current) {
            backend.broadcastDuelResponse({
              duelId: payload.duelId,
              accepted: false,
              responderId: activeProfile.id,
              responderName: profileRef.current?.displayName ?? activeProfile.displayName,
              sentAt: Date.now(),
            });
            return;
          }
          setIncomingDuel(payload);
          soundEngine.playSfx('emoteChime');
        },
        onDuelResponse: (payload) => {
          if (cancelled) return;
          const inc = incomingDuelRef.current;
          if (inc && inc.duelId === payload.duelId && !payload.accepted) {
            incomingDuelRef.current = null;
            setIncomingDuel(null);
            showToast(`${payload.responderName} canceled the duel invite.`);
            return;
          }
          const out = outgoingDuelRef.current;
          if (!out || out.duelId !== payload.duelId) return;
          outgoingDuelRef.current = null;
          setOutgoingDuel(null);
          if (payload.accepted) {
            if (activeDuelRef.current) {
              backend.broadcastDuelEnd({
                duelId: payload.duelId,
                winnerId: out.targetId,
                reason: 'forfeit',
                sentAt: Date.now(),
              });
              return;
            }
            soundEngine.playSfx('respawn');
            setPracticeDuel(null);
            const nextActiveDuel = {
              duelId: out.duelId,
              isHost: true,
              opponent: {
                userId: out.targetId,
                displayName: out.targetName,
                avatar: out.targetAvatar,
              },
            };
            activeDuelRef.current = nextActiveDuel;
            setActiveDuel(nextActiveDuel);
          } else {
            showToast(`${payload.responderName} declined the duel.`);
          }
        },
        onDuelEnd: (payload) => {
          if (cancelled) return;
          if (activeDuelRef.current && payload.duelId === activeDuelRef.current.duelId) {
            if (duelArenaHandleRef.current) {
              pendingDuelDisconnectRef.current = null;
              setPendingDisconnectDuelId(null);
              duelArenaHandleRef.current.applyDuelEnd(payload);
            } else {
              pendingDuelDisconnectRef.current = payload;
              setPendingDisconnectDuelId(payload.duelId);
            }
          }
        },
        onHealthPackSpawn: (payload) => {
          if (cancelled) return;
          if (activeDuelRef.current && payload.duelId === activeDuelRef.current.duelId) {
            duelArenaHandleRef.current?.applyHealthPackSpawn(payload);
          }
        },
        onHealthPackPickup: (payload) => {
          if (cancelled) return;
          if (activeDuelRef.current && payload.duelId === activeDuelRef.current.duelId) {
            duelArenaHandleRef.current?.applyHealthPackPickup(payload);
          }
        },
        onWhiteboardBatch: (batch) => {
          if (cancelled) return;
          if (batch.isEnd) {
            delete liveStrokeTimestampsRef.current[batch.strokeId];
          } else {
            liveStrokeTimestampsRef.current[batch.strokeId] = Date.now();
          }
          setLiveStrokes((prev) => {
            if (batch.isEnd) {
              if (!(batch.strokeId in prev)) return prev;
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
          if (cancelled) return;
          liveStrokeTimestampsRef.current = {};
          setWhiteboardStrokes([]);
          setLiveStrokes({});
        },
        onWhiteboardStrokeSaved: (stroke) => {
          if (cancelled) return;
          setWhiteboardStrokes((prev) => {
            if (prev.some((s) => s.id === stroke.id)) return prev;
            return [...prev, stroke].slice(-500);
          });
        },
        onWhiteboardStickiesUpdated: (stickies) => {
          if (cancelled) return;
          setWhiteboardStickies(stickies);
        },
        onLayoutUpdated: (nextLayout) => {
          if (cancelled) return;
          setLayout(nextLayout);
          clampLocalPlayerToLayout(nextLayout, false);
        },
        onDeskAssignmentsUpdated: (assigns) => {
          if (cancelled) return;
          setDeskAssignments(assigns);
        },
        onDeskCustomizationUpdated: (custom) => {
          if (cancelled) return;
          setDeskCustomizations((prev) => ({ ...prev, [custom.deskId]: custom }));
        },
        onDeskCustomizationDeleted: (deskId) => {
          if (cancelled) return;
          setDeskCustomizations((prev) => {
            if (!(deskId in prev)) return prev;
            const next = { ...prev };
            delete next[deskId];
            return next;
          });
        },
        onChatMessage: (msg) => {
          if (cancelled) return;
          setChatMessages((prev) => {
            if (prev.some((m) => m.id === msg.id)) return prev;
            return [...prev, msg].slice(-80);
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
          if (cancelled) return;
          setChatMessages((prev) => prev.filter((m) => m.id !== messageId));
        },
        onChatHistorySync: (msgs) => {
          if (cancelled) return;
          setChatMessages(
            msgs
              .slice()
              .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
              .slice(-80)
          );
        },
        onConnectionStatusChange: (st) => {
          if (!cancelled) setConnectionStatus(st);
        },
        onProfileRoleUpdated: (userId, nextRole) => {
          if (cancelled) return;
          if (userId === activeProfile.id) {
            const changed = profileRef.current?.role !== nextRole;
            setProfile((prev) => (prev ? { ...prev, role: nextRole } : prev));
            const curPresence = localPresenceRef.current;
            if (curPresence && curPresence.role !== nextRole) {
              const next: PresenceState = { ...curPresence, role: nextRole, lastSeen: Date.now() };
              localPresenceRef.current = next;
              setLocalPresence(next);
              backend.updatePresence(next).catch(() => {});
            }
            if (!isAdminRole(nextRole)) {
              setAdminEditMode(false);
              setShowRoleManager(false);
            }
            if (changed) {
              showToast(`Your role was updated to ${nextRole.toUpperCase()}`);
            }
          }
        },
        onProfileSkinUpdated: (userId, nextSkin) => {
          if (cancelled) return;
          if (userId === activeProfile.id) {
            const changed = (profileRef.current?.avatar.skin ?? 'none') !== nextSkin;
            setProfile((prev) =>
              prev ? { ...prev, avatar: { ...prev.avatar, skin: nextSkin } } : prev
            );
            const curPresence = localPresenceRef.current;
            if (curPresence && (curPresence.avatar.skin ?? 'none') !== nextSkin) {
              const next: PresenceState = {
                ...curPresence,
                avatar: { ...curPresence.avatar, skin: nextSkin },
                lastSeen: Date.now(),
              };
              localPresenceRef.current = next;
              setLocalPresence(next);
              backend.updatePresence(next).catch(() => {});
            }
            if (changed) {
              showToast(
                nextSkin === 'none'
                  ? 'Skin reset to default avatar'
                  : `Skin updated to ${AVATAR_SKIN_META[nextSkin].label}!`
              );
            }
          }
        },
        onDartScoresUpdated: (scores) => {
          if (cancelled) return;
          setDartScores(scores);
        },
        onJukeboxState: (st) => {
          if (cancelled) return;
          setJukeboxState({ playing: st.playing, trackIndex: st.trackIndex });
          if (!st.playing) {
            soundEngine.stopJukebox();
          }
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
        const snapFloors = getLayoutFloors(snap.layout);
        const snapDefaultFloor =
          (snap.layout.defaultFloorId &&
            snapFloors.find((f) => f.id === snap.layout.defaultFloorId)) ||
          snapFloors.find((f) => f.id === DEFAULT_FLOOR_ID) ||
          snapFloors[0];
        const snapRequestedFloorId = pendingUrlFloorRef.current;
        pendingUrlFloorRef.current = null;
        const urlFloor = snapRequestedFloorId
          ? snapFloors.find((f) => f.id === snapRequestedFloorId)
          : undefined;
        const restoredFloor =
          urlFloor ||
          (savedSpot?.floorId && snapFloors.find((f) => f.id === savedSpot.floorId)) ||
          snapDefaultFloor;
        const resolvedFloorId = restoredFloor.id;
        const restoredFloorLayout = getFloorAsLayout(snap.layout, resolvedFloorId);
        const maxX = Math.max(48, (restoredFloorLayout.width - 1.5) * 32);
        const maxY = Math.max(80, (restoredFloorLayout.height - 1.5) * 32);
        activeFloorIdRef.current = resolvedFloorId;
        setActiveFloorId(resolvedFloorId);
        cameraRef.current = {
          ...loadInitialCameraState(
            (restoredFloorLayout.width * 32) / 2,
            (restoredFloorLayout.height * 32) / 2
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

        const effectiveLayout = ensureDeskChairs(restoredFloorLayout);
        const snapSpawnPos = tileCenterPx(restoredFloorLayout.spawn.x, restoredFloorLayout.spawn.y);
        const floorChangedFromSaved = Boolean(
          savedSpot &&
            (savedSpot.floorId
              ? savedSpot.floorId !== resolvedFloorId
              : resolvedFloorId !== snapDefaultFloor.id)
        );
        const arrivalFallback =
          urlFloor && (!savedSpot || floorChangedFromSaved)
            ? findFloorArrivalSpot(restoredFloor, 'elevator')
            : snapSpawnPos;
        const desiredX = savedSpot && !floorChangedFromSaved ? savedSpot.x : arrivalFallback.x;
        const desiredY = savedSpot && !floorChangedFromSaved ? savedSpot.y : arrivalFallback.y;
        const clampedX = Math.max(48, Math.min(maxX, desiredX));
        const clampedY = Math.max(80, Math.min(maxY, desiredY));
        const sittingCandidate =
          savedSpot && !floorChangedFromSaved ? savedSpot.sittingChairId : null;
        const chairMissing = Boolean(
          (initialPresence.sittingChairId || sittingCandidate) &&
            (floorChangedFromSaved ||
              !sittingCandidate ||
              !effectiveLayout.furniture.some(
                (f) => f.type === 'chair' && f.id === sittingCandidate
              ))
        );
        if (
          floorChangedFromSaved ||
          initialPresence.floorId !== resolvedFloorId ||
          clampedX !== initialPresence.x ||
          clampedY !== initialPresence.y ||
          chairMissing
        ) {
          if (chairMissing) canvasHandleRef.current?.standUpLocal();
          const curPresence = localPresenceRef.current;
          if (curPresence) {
            const next: PresenceState = {
              ...curPresence,
              floorId: resolvedFloorId,
              x: clampedX,
              y: clampedY,
              sittingChairId: chairMissing ? null : curPresence.sittingChairId,
              lastSeen: Date.now(),
            };
            localPresenceRef.current = next;
            setLocalPresence(next);
            saveLocalSpot(next.userId, {
              x: next.x,
              y: next.y,
              dir: next.dir,
              sittingChairId: next.sittingChairId,
              status: next.status,
              customStatus: next.customStatus,
              floorId: resolvedFloorId,
            });
            backend.updatePresence(next).catch(() => {});
          }
        }
        setSnapshotLoaded(true);
      })
      .catch((err) => {
        if (cancelled) return;
        showToast(err instanceof Error ? err.message : 'Failed to connect');
        setSnapshotLoaded(true);
      });

    return () => {
      cancelled = true;
      backend.disconnect().catch(() => {});
    };
  }, [backend, clampLocalPlayerToLayout, profileId, showToast]);

  const updateLocalPresence = useCallback(
    (patch: Partial<PresenceState>) => {
      const prev = localPresenceRef.current;
      if (!prev) return;
      const nextFloorId = patch.floorId ?? prev.floorId ?? activeFloorIdRef.current;
      const next: PresenceState = {
        ...prev,
        ...patch,
        floorId: nextFloorId,
        lastSeen: Date.now(),
      };
      localPresenceRef.current = next;
      setLocalPresence(next);
      saveLocalSpot(next.userId, {
        x: next.x,
        y: next.y,
        dir: next.dir,
        sittingChairId: next.sittingChairId,
        status: next.status,
        customStatus: next.customStatus,
        floorId: nextFloorId,
      });
      backend?.updatePresence(next).catch(() => {});
    },
    [backend]
  );

  // Held item expires cleanly after 60s
  const heldTimerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (heldTimerRef.current !== null) {
        window.clearTimeout(heldTimerRef.current);
        heldTimerRef.current = null;
      }
    };
  }, []);

  const giveHeldItem = useCallback(
    (item: HeldItem, toastMsg: string) => {
      if (heldTimerRef.current !== null) window.clearTimeout(heldTimerRef.current);
      updateLocalPresence({ heldItem: item, status: 'break' });
      if (item === 'water' || item === 'coffee' || item === 'soda') {
        setDailyRituals(recordHydration());
      }
      showToast(toastMsg);
      heldTimerRef.current = window.setTimeout(() => {
        heldTimerRef.current = null;
        updateLocalPresence({ heldItem: 'none' });
      }, 60000);
    },
    [showToast, updateLocalPresence]
  );

  const handleTriggerEmote = useCallback(
    (emote: EmoteId, silent = false) => {
      if (!profile) return;
      canvasHandleRef.current?.triggerLocalEmote(emote, silent ? { silent: true } : undefined);
      backend?.broadcastEmote({
        userId: profile.id,
        emote,
        sentAt: Date.now(),
      });
      if (!silent) {
        setDailyRituals(recordSocialPing());
      }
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
      if (rawText === '/status' || rawText.startsWith('/status ')) {
        const custom = rawText.slice(7).trim().slice(0, 26);
        updateLocalPresence({ customStatus: custom });
        showToast(custom ? `Status set: ${custom}` : 'Custom status cleared');
        return;
      }

      if (!backend) {
        showToast('Still connecting to office...');
        return;
      }
      try {
        await backend.sendChatMessage({
          userId: profile.id,
          authorName: profile.displayName,
          authorColor: profile.avatar.nameplateColor,
          text: rawText,
        });
        setDailyRituals(recordSocialPing());
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Chat failed');
      }
    },
    [backend, giveHeldItem, handleTriggerEmote, profile, showToast, updateLocalPresence]
  );

  const switchFloor = useCallback(
    (
      targetFloorId: string,
      opts?: {
        arrivalPrefer?: 'elevator' | 'stairs_down' | 'stairs_up';
        targetPos?: { x: number; y: number };
        sfx?: 'elevatorDing' | 'uiClick';
        preserveFollow?: boolean;
      }
    ) => {
      const targetFloor = floors.find((f) => f.id === targetFloorId);
      if (!targetFloor) return;
      setShowElevatorModal(false);
      if (!opts?.preserveFollow) {
        followTargetNameRef.current = null;
        setFollowTargetUserId(null);
      }
      if (targetFloor.id === activeFloorIdRef.current && !opts?.targetPos) return;

      const sfx = opts?.sfx ?? 'elevatorDing';
      soundEngine.playSfx(sfx);

      const rawPos = opts?.targetPos ?? findFloorArrivalSpot(targetFloor, opts?.arrivalPrefer);
      const maxX = Math.max(48, (targetFloor.width - 1.5) * 32);
      const maxY = Math.max(80, (targetFloor.height - 1.5) * 32);
      const x = Math.max(48, Math.min(maxX, rawPos.x));
      const y = Math.max(80, Math.min(maxY, rawPos.y));

      pendingUrlFloorRef.current = null;
      activeFloorIdRef.current = targetFloor.id;
      setActiveFloorId(targetFloor.id);

      try {
        const url = new URL(window.location.href);
        url.searchParams.set('floor', targetFloor.id);
        window.history.replaceState(null, '', url.toString());
      } catch {
        // Ignore history API errors in restricted contexts
      }

      const prev = localPresenceRef.current;
      if (prev) {
        const updated: PresenceState = {
          ...prev,
          floorId: targetFloor.id,
          x,
          y,
          sittingChairId: null,
          lastSeen: Date.now(),
        };
        localPresenceRef.current = updated;
        setLocalPresence(updated);
        saveLocalSpot(updated.userId, {
          x: updated.x,
          y: updated.y,
          dir: updated.dir,
          sittingChairId: null,
          status: updated.status,
          customStatus: updated.customStatus,
          floorId: targetFloor.id,
        });
        backend?.updatePresence(updated).catch(() => {});

        const nextSeq = Math.max(++floorVelSeqRef.current, Date.now() * 10 + 5);
        floorVelSeqRef.current = nextSeq;
        backend?.broadcastVelocity({
          userId: updated.userId,
          x: updated.x,
          y: updated.y,
          vx: 0,
          vy: 0,
          dir: updated.dir,
          sittingChairId: null,
          seq: nextSeq,
          floorId: targetFloor.id,
        });
      }

      showFloorBanner(targetFloor.shortLabel, targetFloor.name);
    },
    [backend, floors, showFloorBanner]
  );

  const handleCopyFloorLink = useCallback(
    (floorId: string) => {
      const targetFloor = floors.find((f) => f.id === floorId);
      const floorName = targetFloor?.name ?? floorId;
      const url = `${window.location.origin}${window.location.pathname}?floor=${encodeURIComponent(floorId)}`;
      const fallbackMsg = `Clipboard unavailable — share: ${url}`;
      try {
        const clipboard = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
        if (clipboard && typeof clipboard.writeText === 'function') {
          clipboard
            .writeText(url)
            .then(() => {
              showToast(`Copied link to ${floorName}!`);
            })
            .catch(() => {
              showToast(fallbackMsg);
            });
        } else {
          showToast(fallbackMsg);
        }
      } catch {
        showToast(fallbackMsg);
      }
    },
    [floors, showToast]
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
        case 'elevator': {
          soundEngine.playSfx('uiClick');
          setShowElevatorModal(true);
          break;
        }
        case 'stairs_up': {
          const nextFloor = floors.find((f) => f.level > activeFloor.level);
          if (nextFloor) {
            switchFloor(nextFloor.id, { arrivalPrefer: 'stairs_down', sfx: 'uiClick' });
          } else {
            showToast('Already on the top floor');
          }
          break;
        }
        case 'stairs_down': {
          let prevFloor = null;
          for (const f of floors) {
            if (f.level < activeFloor.level) prevFloor = f;
          }
          if (prevFloor) {
            switchFloor(prevFloor.id, { arrivalPrefer: 'stairs_up', sfx: 'uiClick' });
          } else {
            showToast('Already on the ground floor');
          }
          break;
        }
        case 'arcade_cabinet': {
          soundEngine.playSfx('uiClick');
          setArcadeModalMode('snake');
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
        case 'treadmill': {
          soundEngine.playSfx('uiClick');
          handleTriggerEmote('sweat', true);
          const next = recordGymActivity(item.type as GymActivityKey);
          canvasHandleRef.current?.showWorkoutProgress?.(
            item.type as GymActivityKey,
            next.gym.totalReps
          );
          setDailyRituals(next);
          showToast(`Cardio time! Hit the treadmill. (#${next.gym.totalReps} workout today)`);
          break;
        }
        case 'bench_press': {
          soundEngine.playSfx('gymThud');
          handleTriggerEmote('focus', true);
          const next = recordGymActivity(item.type as GymActivityKey);
          canvasHandleRef.current?.showWorkoutProgress?.(
            item.type as GymActivityKey,
            next.gym.totalReps
          );
          setDailyRituals(next);
          showToast(`Crushing a bench press set! (#${next.gym.totalReps} workout today)`);
          break;
        }
        case 'dumbbell_rack': {
          soundEngine.playSfx('gymThud');
          handleTriggerEmote('focus', true);
          const next = recordGymActivity(item.type as GymActivityKey);
          canvasHandleRef.current?.showWorkoutProgress?.(
            item.type as GymActivityKey,
            next.gym.totalReps
          );
          setDailyRituals(next);
          showToast(`Grabbed a pair of dumbbells! (#${next.gym.totalReps} workout today)`);
          break;
        }
        case 'yoga_mat': {
          soundEngine.playSfx('gymBell');
          handleTriggerEmote('heart', true);
          const next = recordGymActivity(item.type as GymActivityKey);
          canvasHandleRef.current?.showWorkoutProgress?.(
            item.type as GymActivityKey,
            next.gym.totalReps
          );
          setDailyRituals(next);
          showToast(`Deep breath & stretch on the rooftop. (#${next.gym.totalReps} workout today)`);
          setArcadeModalMode('breath');
          break;
        }
        case 'punching_bag': {
          soundEngine.playSfx('gymThud');
          handleTriggerEmote('party', true);
          const next = recordGymActivity(item.type as GymActivityKey);
          canvasHandleRef.current?.showWorkoutProgress?.(
            item.type as GymActivityKey,
            next.gym.totalReps
          );
          setDailyRituals(next);
          showToast(`Pow! Nice combo on the heavy bag! (#${next.gym.totalReps} workout today)`);
          break;
        }
        case 'pullup_rig': {
          soundEngine.playSfx('gymThud');
          handleTriggerEmote('sweat', true);
          const next = recordGymActivity(item.type as GymActivityKey);
          canvasHandleRef.current?.showWorkoutProgress?.(
            item.type as GymActivityKey,
            next.gym.totalReps
          );
          setDailyRituals(next);
          showToast(`Clean pull-ups! Feel the burn. (#${next.gym.totalReps} workout today)`);
          break;
        }
      }
    },
    [
      activeFloor.level,
      floors,
      giveHeldItem,
      handleTriggerEmote,
      profile,
      showToast,
      switchFloor,
      updateLocalPresence,
    ]
  );

  const myClaimedDesk = useMemo(() => {
    const assigned = deskAssignments.find((d) => d.userId === profile?.id) ?? null;
    if (!assigned) return null;
    return findDeskFloorId(layout, assigned.deskId) ? assigned : null;
  }, [deskAssignments, layout, profile?.id]);

  const myDeskFloorId = useMemo(
    () => (myClaimedDesk ? findDeskFloorId(layout, myClaimedDesk.deskId) : null),
    [layout, myClaimedDesk]
  );

  const peerList = useMemo(() => {
    const list = Object.values(peers);
    if (localPresence && !list.some((p) => p.userId === localPresence.userId)) {
      list.unshift(localPresence);
    }
    return list.sort((a, b) => a.displayName.localeCompare(b.displayName));
  }, [localPresence, peers]);

  const peersOnActiveFloor = useMemo(() => {
    const filtered: Record<string, PresenceState> = {};
    for (const [uid, peer] of Object.entries(peers)) {
      if ((peer.floorId ?? defaultFloorId) === activeFloor.id) {
        filtered[uid] = peer;
      }
    }
    return filtered;
  }, [peers, activeFloor.id, defaultFloorId]);

  const floorCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const f of floors) counts[f.id] = 0;
    const localId = localPresence?.userId;
    if (localPresence) {
      counts[activeFloor.id] = (counts[activeFloor.id] ?? 0) + 1;
    }
    for (const peer of Object.values(peers)) {
      if (peer.userId === localId) continue;
      const fid = peer.floorId ?? defaultFloorId;
      counts[fid] = (counts[fid] ?? 0) + 1;
    }
    return counts;
  }, [floors, localPresence, peers, activeFloor.id, defaultFloorId]);

  const activeDeskItem = useMemo(() => {
    if (!deskModalId) return undefined;
    const onActive = activeFloorLayout.furniture.find(
      (f) => f.type === 'desk_slot' && f.id === deskModalId
    );
    if (onActive) return onActive;
    for (const floor of floors) {
      const found = floor.furniture.find((f) => f.type === 'desk_slot' && f.id === deskModalId);
      if (found) return found;
    }
    return undefined;
  }, [activeFloorLayout.furniture, deskModalId, floors]);

  const blockingModalOpen = Boolean(
    showAvatarModal ||
      (deskModalId && activeDeskItem) ||
      showWhiteboard ||
      showJukebox ||
      showPingPong ||
      showDartboard ||
      Boolean(arcadeModalMode) ||
      showRoleManager ||
      showChangelog ||
      showElevatorModal ||
      challengeTarget ||
      incomingDuel
  );

  const shortcutsDisabled = Boolean(
    !profile ||
      !snapshotLoaded ||
      activeDuel ||
      practiceDuel ||
      adminEditMode ||
      blockingModalOpen
  );

  // `[` / `]` floor switching shortcuts
  useEffect(() => {
    if (shortcutsDisabled || floors.length <= 1) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key !== '[' && e.key !== ']') return;
      const idx = floors.findIndex((f) => f.id === activeFloor.id);
      if (idx < 0) return;
      const nextIdx = e.key === ']' ? idx + 1 : idx - 1;
      const targetFloor = floors[nextIdx];
      if (!targetFloor) return;
      e.preventDefault();
      switchFloor(targetFloor.id, { arrivalPrefer: 'elevator' });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeFloor.id, floors, shortcutsDisabled, switchFloor]);

  // Sync mute state & background playback flag into ambientEngine on mount and changes
  useEffect(() => {
    ambientEngine.setMuted(muted);
  }, [muted]);

  useEffect(() => {
    ambientEngine.setPlayInBackground(ambientPlayInBg);
  }, [ambientPlayInBg]);

  const canvasPaused = Boolean(activeDuel || practiceDuel) || adminEditMode;

  // Close Focus / Ambient popovers whenever the canvas pauses (duel / arena / map editor)
  useEffect(() => {
    if (canvasPaused) {
      setShowPomodoro(false);
      setShowAmbient(false);
    }
  }, [canvasPaused]);

  // Close Focus / Ambient popovers on Escape
  useEffect(() => {
    if (!showPomodoro && !showAmbient) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (e.defaultPrevented) return;
        e.preventDefault();
        e.stopPropagation();
        setShowPomodoro(false);
        setShowAmbient(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showPomodoro, showAmbient]);

  // Stop ambient synthesis cleanly on unmount
  useEffect(() => {
    return () => {
      ambientEngine.stopAll();
    };
  }, []);

  const handleToggleMute = useCallback(() => {
    const next = !muted;
    soundEngine.setMuted(next);
    ambientEngine.setMuted(next);
    setMuted(next);
  }, [muted]);

  const handleChangeAmbientLevels = useCallback((next: AmbientLevels) => {
    setAmbientLevels(next);
    try {
      window.localStorage.setItem(AMBIENT_LEVELS_KEY, JSON.stringify(next));
    } catch {
      // ignore storage failure
    }
    ambientEngine.setLevels(next);
  }, []);

  const handleToggleAmbientPlayInBg = useCallback((next: boolean) => {
    setAmbientPlayInBg(next);
    try {
      window.localStorage.setItem(AMBIENT_BG_KEY, next ? '1' : '0');
    } catch {
      // ignore storage failure
    }
    ambientEngine.setPlayInBackground(next);
  }, []);

  const syncDailyState = useCallback(() => {
    const freshCount = loadTodayPomodoroSessions();
    setPomodoroCompletedSessions((prev) => (prev === freshCount ? prev : freshCount));
    const freshRituals = loadDailyRituals();
    setDailyRituals((prev) =>
      prev.date === freshRituals.date &&
      prev.focusSessions === freshRituals.focusSessions &&
      prev.hydrations === freshRituals.hydrations &&
      prev.socialPings === freshRituals.socialPings &&
      prev.streakDays === freshRituals.streakDays &&
      prev.lastCompletedDate === freshRituals.lastCompletedDate &&
      prev.gym.totalReps === freshRituals.gym.totalReps &&
      prev.gym.treadmill === freshRituals.gym.treadmill &&
      prev.gym.bench_press === freshRituals.gym.bench_press &&
      prev.gym.dumbbell_rack === freshRituals.gym.dumbbell_rack &&
      prev.gym.punching_bag === freshRituals.gym.punching_bag &&
      prev.gym.pullup_rig === freshRituals.gym.pullup_rig &&
      prev.gym.yoga_mat === freshRituals.gym.yoga_mat
        ? prev
        : freshRituals
    );
  }, []);

  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        syncDailyState();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [syncDailyState]);

  const advancePomodoroPhase = useCallback(
    (completed: boolean) => {
      const curPhase = pomodoroPhaseRef.current;
      const preset = pomodoroPresetRef.current;
      const nextPhase: PomodoroPhase = curPhase === 'focus' ? 'break' : 'focus';
      const nextTotal = (nextPhase === 'focus' ? preset.focusMin : preset.breakMin) * 60;

      pomodoroEndsAtRef.current = null;
      pomodoroPhaseRef.current = nextPhase;
      pomodoroRemainingRef.current = nextTotal;
      setPomodoroPhase(nextPhase);
      setPomodoroTotalSec(nextTotal);
      setPomodoroRemainingSec(nextTotal);
      setPomodoroRunning(false);

      if (completed) {
        ambientEngine.playFocusBell(nextPhase);
        if (curPhase === 'focus') {
          canvasHandleRef.current?.celebratePomodoro?.();
          const nextRituals = recordFocusSession();
          setDailyRituals(nextRituals);
          const nextCount = Math.max(
            loadTodayPomodoroSessions() + 1,
            nextRituals.focusSessions
          );
          saveTodayPomodoroSessions(nextCount);
          setPomodoroCompletedSessions(nextCount);
          showToast(`Focus complete! Time for a ${preset.breakMin}m break.`);
        } else {
          showToast('Break complete! Ready for the next focus sprint.');
        }
        if (pomodoroAutoStatusRef.current) {
          updateLocalPresence({
            status: nextPhase === 'break' ? 'break' : pomodoroFocusStatusRef.current,
          });
        }
      }
    },
    [showToast, updateLocalPresence]
  );

  // Drift-free Pomodoro tick anchored to an endsAt deadline (survives background throttling)
  useEffect(() => {
    if (!pomodoroRunning) {
      pomodoroEndsAtRef.current = null;
      return;
    }
    if (pomodoroEndsAtRef.current === null) {
      pomodoroEndsAtRef.current = Date.now() + pomodoroRemainingRef.current * 1000;
    }
    const syncClock = () => {
      const endsAt = pomodoroEndsAtRef.current;
      if (endsAt === null) return;
      const secsLeft = Math.ceil((endsAt - Date.now()) / 1000);
      if (secsLeft <= 0) {
        advancePomodoroPhase(true);
        return;
      }
      if (secsLeft !== pomodoroRemainingRef.current) {
        pomodoroRemainingRef.current = secsLeft;
        setPomodoroRemainingSec(secsLeft);
      }
    };
    const interval = window.setInterval(syncClock, 1000);
    document.addEventListener('visibilitychange', syncClock);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', syncClock);
    };
  }, [advancePomodoroPhase, pomodoroRunning]);

  // Mirror running Pomodoro countdown in document.title
  useEffect(() => {
    if (!pomodoroRunning) {
      document.title = DEFAULT_DOCUMENT_TITLE;
      return;
    }
    const tag = pomodoroPhase === 'focus' ? 'FOCUS' : 'BREAK';
    document.title = `${formatPomodoroClock(pomodoroRemainingSec)} · ${tag}`;
    return () => {
      document.title = DEFAULT_DOCUMENT_TITLE;
    };
  }, [pomodoroPhase, pomodoroRemainingSec, pomodoroRunning]);

  const handleTogglePomodoroRun = useCallback(() => {
    const nextRunning = !pomodoroRunning;
    if (nextRunning) {
      pomodoroEndsAtRef.current = Date.now() + pomodoroRemainingRef.current * 1000;
    } else if (pomodoroEndsAtRef.current !== null) {
      const secsLeft = Math.max(0, Math.ceil((pomodoroEndsAtRef.current - Date.now()) / 1000));
      pomodoroEndsAtRef.current = null;
      pomodoroRemainingRef.current = secsLeft;
      setPomodoroRemainingSec(secsLeft);
    }
    setPomodoroRunning(nextRunning);
    if (nextRunning && pomodoroAutoStatusRef.current) {
      const targetStatus =
        pomodoroPhaseRef.current === 'break' ? 'break' : pomodoroFocusStatusRef.current;
      updateLocalPresence({ status: targetStatus });
    }
  }, [pomodoroRunning, updateLocalPresence]);

  const handleResetPomodoro = useCallback(() => {
    const preset = pomodoroPresetRef.current;
    const total = (pomodoroPhaseRef.current === 'focus' ? preset.focusMin : preset.breakMin) * 60;
    pomodoroEndsAtRef.current = null;
    setPomodoroRunning(false);
    pomodoroRemainingRef.current = total;
    setPomodoroTotalSec(total);
    setPomodoroRemainingSec(total);
  }, []);

  const handleSelectPomodoroPreset = useCallback((preset: PomodoroPreset) => {
    pomodoroEndsAtRef.current = null;
    pomodoroPresetRef.current = preset;
    setPomodoroPreset(preset);
    setPomodoroRunning(false);
    pomodoroPhaseRef.current = 'focus';
    setPomodoroPhase('focus');
    const total = preset.focusMin * 60;
    pomodoroRemainingRef.current = total;
    setPomodoroTotalSec(total);
    setPomodoroRemainingSec(total);
  }, []);

  const handleCancelFollow = useCallback(() => {
    followTargetNameRef.current = null;
    setFollowTargetUserId(null);
  }, []);

  const handleToggleFollow = useCallback(
    (peer: PresenceState) => {
      if (!profile || peer.userId === profile.id) return;
      if (followTargetUserId === peer.userId) {
        followTargetNameRef.current = null;
        setFollowTargetUserId(null);
        showToast(`Stopped following ${peer.displayName}`);
        return;
      }
      const peerFloorId = peer.floorId ?? defaultFloorId;
      const targetFloor = floors.find((f) => f.id === peerFloorId);
      if (peerFloorId !== activeFloorIdRef.current && !targetFloor) {
        showToast(`${peer.displayName}'s floor is no longer available`);
        return;
      }
      followTargetNameRef.current = peer.displayName;
      setFollowTargetUserId(peer.userId);
      if (peerFloorId !== activeFloorIdRef.current && targetFloor) {
        const shortLabel = getFloorShortLabel(layout, peerFloorId);
        const safePos = findSafePeerArrivalPos(targetFloor, peer.x, peer.y);
        switchFloor(peerFloorId, { targetPos: safePos, preserveFollow: true });
        showToast(`Following ${peer.displayName} to ${shortLabel}`);
      } else {
        showToast(`Following ${peer.displayName}`);
      }
    },
    [defaultFloorId, floors, followTargetUserId, layout, profile, showToast, switchFloor]
  );

  // Auto-follow across floors & clean up if the followed peer leaves or their floor is deleted
  useEffect(() => {
    if (
      !followTargetUserId ||
      !snapshotLoaded ||
      activeDuel ||
      practiceDuel ||
      adminEditMode ||
      blockingModalOpen
    ) {
      return;
    }
    const peer = peers[followTargetUserId];
    if (!peer) {
      const leftName = followTargetNameRef.current ?? 'Teammate';
      followTargetNameRef.current = null;
      setFollowTargetUserId(null);
      showToast(`${leftName} left the office`);
      return;
    }
    followTargetNameRef.current = peer.displayName;
    const peerFloorId = peer.floorId ?? defaultFloorId;
    if (peerFloorId !== activeFloor.id) {
      const targetFloor = floors.find((f) => f.id === peerFloorId);
      if (!targetFloor) {
        followTargetNameRef.current = null;
        setFollowTargetUserId(null);
        showToast(`${peer.displayName}'s floor is no longer available`);
        return;
      }
      const shortLabel = getFloorShortLabel(layout, peerFloorId);
      const safePos = findSafePeerArrivalPos(targetFloor, peer.x, peer.y);
      switchFloor(peerFloorId, { targetPos: safePos, preserveFollow: true });
      showToast(`Following ${peer.displayName} to ${shortLabel}`);
    }
  }, [
    activeDuel,
    activeFloor.id,
    adminEditMode,
    blockingModalOpen,
    defaultFloorId,
    floors,
    followTargetUserId,
    layout,
    peers,
    practiceDuel,
    showToast,
    snapshotLoaded,
    switchFloor,
  ]);

  // `M` shortcut to toggle Minimap (ignored in inputs/modals/editor/duel)
  useEffect(() => {
    if (shortcutsDisabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key !== 'm' && e.key !== 'M') return;
      e.preventDefault();
      setMinimapOpen((open) => !open);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shortcutsDisabled]);

  if (booting) {
    return (
      <div className="h-screen w-screen bg-[#0d1017] flex items-center justify-center font-pixel text-sm text-amber-300">
        BOOTING VIRTUAL OFFICE...
      </div>
    );
  }

  if (!profile || !localPresence || !backend) {
    return (
      <Suspense
        fallback={
          <div className="h-screen w-screen bg-[#0d1017] flex items-center justify-center font-pixel text-sm text-amber-300">
            LOADING SIGN-IN...
          </div>
        }
      >
        <AuthScreen
          supabaseConfigured={supabaseAvailable}
          onJoinDemo={async (displayName, roleTitle, avatar) => {
            const demoBackend = await createBackendAsync(true);
            const user = await demoBackend.signInDemo(displayName, roleTitle, avatar);
            setBackend(demoBackend);
            setProfile(user);
          }}
          onSignInSupabase={async (email, password) => {
            const sb =
              backend?.mode === 'supabase' ? backend : await createBackendAsync(false);
            const user = await sb.signInWithEmail(email, password);
            setBackend(sb);
            setProfile(user);
          }}
          onSignUpSupabase={async (args) => {
            const sb =
              backend?.mode === 'supabase' ? backend : await createBackendAsync(false);
            const user = await sb.signUpWithEmail(args);
            setBackend(sb);
            setProfile(user);
          }}
          onSignInGitHub={async () => {
            const sb =
              backend?.mode === 'supabase' ? backend : await createBackendAsync(false);
            setBackend(sb);
            await sb.signInWithGitHub();
          }}
          onSignInGoogle={async () => {
            const sb =
              backend?.mode === 'supabase' ? backend : await createBackendAsync(false);
            setBackend(sb);
            await sb.signInWithGoogle();
          }}
        />
      </Suspense>
    );
  }

  if (!snapshotLoaded) {
    return (
      <div className="h-screen w-screen bg-[#0d1017] flex items-center justify-center font-pixel text-sm text-amber-300">
        LOADING OFFICE MAP...
      </div>
    );
  }

  const canvasInputDisabled = Boolean(
    activeDuel ||
      practiceDuel ||
      adminEditMode ||
      showAvatarModal ||
      (deskModalId && activeDeskItem) ||
      showWhiteboard ||
      showJukebox ||
      showPingPong ||
      showDartboard ||
      Boolean(arcadeModalMode) ||
      showRoleManager ||
      showChangelog ||
      showElevatorModal ||
      challengeTarget ||
      incomingDuel
  );

  const pomodoroLabel =
    pomodoroRunning || pomodoroRemainingSec < pomodoroTotalSec
      ? formatPomodoroClock(pomodoroRemainingSec)
      : undefined;
  const ambientActive =
    !muted &&
    (ambientLevels.rain > 0 ||
      ambientLevels.cafe > 0 ||
      ambientLevels.fireplace > 0 ||
      ambientLevels.keyboard > 0 ||
      ambientLevels.rooftop > 0);
  const followTargetName = followTargetUserId
    ? peers[followTargetUserId]?.displayName ?? followTargetNameRef.current ?? 'Teammate'
    : null;

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0f121a] overflow-hidden">
      <div className="flex-1 flex min-h-0 relative">
        <div className="relative flex-1 min-w-0 min-h-0 flex">
          <OfficeCanvas
            layout={activeFloorLayout}
            activeFloorId={activeFloor.id}
            stairsUpLabel={stairsUpLabel}
            stairsDownLabel={stairsDownLabel}
            localUserId={profile.id}
            localPresence={localPresence}
            peers={peersOnActiveFloor}
            deskAssignments={deskAssignments}
            deskCustomizations={deskCustomizations}
            floorLampStates={floorLampStates}
            lighting={lighting}
            jukeboxPlaying={jukeboxState.playing}
            rainIntensity={ambientLevels.rain / 100}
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
              if (!activeDuel && !outgoingDuel && !incomingDuel && peer.userId !== profile.id) {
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
              setDailyRituals(recordSocialPing());
            }}
            adminEditMode={false}
            adminTool={{ kind: 'move' }}
            selectedFurnitureId={null}
            snapPx={1}
            catalogDragItem={null}
            onAdminCanvasClick={() => {}}
            followTargetUserId={followTargetUserId}
            onCancelFollow={handleCancelFollow}
            handleRef={canvasHandleRef}
            paused={canvasPaused}
            inputDisabled={canvasInputDisabled}
          />

          {followTargetName && !canvasPaused && (
            <div
              className={`absolute z-20 flex items-center gap-2 rounded-full bg-[#0b1220]/85 border border-[#f5c84c]/50 px-3 py-1 shadow-xl backdrop-blur-md ${
                (backend.mode === 'supabase' && connectionStatus !== 'connected') ||
                (incomingDuel && !activeDuel) ||
                (outgoingDuel && !activeDuel) ||
                floorTransitionBanner
                  ? 'top-14 left-3'
                  : 'top-3 left-14'
              }`}
              role="status"
              aria-live="polite"
            >
              <span className="w-2 h-2 rounded-full bg-[#f5c84c] animate-pulse shrink-0" />
              <span className="font-pixel text-[10px] text-slate-100 max-w-[160px] truncate">
                Following {followTargetName}
              </span>
              <button
                type="button"
                onClick={handleCancelFollow}
                className="px-1.5 py-0.5 rounded bg-white/[0.06] hover:bg-rose-950/70 border border-white/10 hover:border-rose-400/70 font-pixel text-[9px] text-amber-200 hover:text-rose-200 cursor-pointer"
                title="Stop following"
              >
                STOP
              </button>
            </div>
          )}

          <FloorSwitcher
            floors={floors}
            activeFloorId={activeFloor.id}
            floorCounts={floorCounts}
            myDeskFloorId={myDeskFloorId}
            minimapOpen={minimapOpen}
            onSelectFloor={(floorId) => switchFloor(floorId, { arrivalPrefer: 'elevator' })}
            onCopyFloorLink={handleCopyFloorLink}
          />

          {minimapOpen && !canvasPaused && (
            <Suspense fallback={null}>
              <OfficeMinimap
                layout={activeFloorLayout}
                localPresence={localPresence}
                peers={Object.values(peersOnActiveFloor)}
                activeFloorId={activeFloor.id}
                defaultFloorId={defaultFloorId}
                floorLabel={activeFloor.shortLabel}
                followTargetUserId={followTargetUserId}
                onWalkToWorld={(wx, wy) => {
                  handleCancelFollow();
                  canvasHandleRef.current?.walkToWorld?.(wx, wy);
                }}
                onClose={() => setMinimapOpen(false)}
              />
            </Suspense>
          )}

          {/* Unified top-center canvas banner stack */}
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-40 flex flex-col items-center gap-2 w-full max-w-sm px-3">
            {backend.mode === 'supabase' && connectionStatus !== 'connected' && (
              <div
                className={`pointer-events-auto px-3.5 py-1.5 rounded-full border shadow-xl flex items-center gap-2.5 text-[11px] font-pixel backdrop-blur-md ${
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

            {incomingDuel && !activeDuel && (
              <div className="pointer-events-auto w-full rounded-xl border border-rose-500/60 bg-[#0b1220]/95 backdrop-blur-md p-4 shadow-[0_0_40px_rgba(244,63,94,0.3)]">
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
                      incomingDuelRef.current = null;
                      setIncomingDuel(null);
                      const out = outgoingDuelRef.current;
                      if (out) {
                        outgoingDuelRef.current = null;
                        setOutgoingDuel(null);
                        backend.broadcastDuelResponse({
                          duelId: out.duelId,
                          accepted: false,
                          responderId: profile.id,
                          responderName: profile.displayName,
                          sentAt: Date.now(),
                        });
                      }
                      backend.broadcastDuelResponse({
                        duelId: inv.duelId,
                        accepted: true,
                        responderId: profile.id,
                        responderName: profile.displayName,
                        sentAt: Date.now(),
                      });
                      soundEngine.playSfx('respawn');
                      setPracticeDuel(null);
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
                      incomingDuelRef.current = null;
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

            {outgoingDuel && !activeDuel && (
              <div className="pointer-events-auto flex items-center gap-3 rounded-full border border-amber-400/60 bg-[#0b1220]/95 backdrop-blur-md px-4 py-2 text-xs text-amber-200 shadow-xl">
                <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse shrink-0" />
                <span className="truncate">Waiting for {outgoingDuel.targetName} to accept duel...</span>
                <button
                  type="button"
                  onClick={() => {
                    const out = outgoingDuel;
                    outgoingDuelRef.current = null;
                    setOutgoingDuel(null);
                    backend.broadcastDuelResponse({
                      duelId: out.duelId,
                      accepted: false,
                      responderId: profile.id,
                      responderName: profile.displayName,
                      sentAt: Date.now(),
                    });
                  }}
                  className="rounded px-2 py-0.5 text-[10px] font-pixel bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer shrink-0"
                >
                  CANCEL
                </button>
              </div>
            )}

            {floorTransitionBanner && (
              <div
                className="pointer-events-none flex items-center gap-2 rounded-full bg-[#0b1220]/95 border border-[#f5c84c]/70 px-4 py-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.55)] backdrop-blur-md transition-opacity duration-300"
                role="status"
                aria-live="polite"
              >
                <span className="font-pixel text-xs font-bold text-[#f5c84c]">
                  {floorTransitionBanner.shortLabel}
                </span>
                <span className="text-slate-600">•</span>
                <span className="font-pixel text-[11px] text-slate-100 uppercase tracking-wide">
                  {floorTransitionBanner.name}
                </span>
              </div>
            )}
          </div>

          {toast && (
            <div
              role="status"
              aria-live="polite"
              className={`pointer-events-none absolute z-30 bg-[#0b1220]/95 backdrop-blur-md border border-amber-400/60 text-amber-200 px-4 py-2 rounded-lg shadow-xl font-pixel text-xs ${
                (showPomodoro || showAmbient) && !canvasPaused
                  ? 'top-16 left-1/2 -translate-x-1/2 max-w-[min(420px,calc(100%-32px))] text-center'
                  : minimapOpen && !canvasPaused
                    ? 'bottom-16 left-4 max-w-[min(420px,calc(100%-276px))]'
                    : 'bottom-16 left-1/2 -translate-x-1/2 max-w-[min(420px,calc(100%-32px))] text-center'
              }`}
            >
              {toast}
            </div>
          )}
        </div>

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
          localPosition={{ x: localPresence.x, y: localPresence.y }}
          followTargetUserId={followTargetUserId}
          onToggleFollow={handleToggleFollow}
          floors={floors}
          activeFloorId={activeFloor.id}
          defaultFloorId={defaultFloorId}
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
            handleCancelFollow();
            const peerFloorId = p.floorId ?? defaultFloorId;
            if (peerFloorId !== activeFloor.id) {
              const targetFloor = floors.find((f) => f.id === peerFloorId);
              if (!targetFloor) {
                showToast(`${p.displayName}'s floor is no longer available`);
                return;
              }
              const shortLabel = getFloorShortLabel(layout, peerFloorId);
              const safePos = findSafePeerArrivalPos(targetFloor, p.x, p.y);
              switchFloor(peerFloorId, { targetPos: safePos });
              showToast(`Visited ${p.displayName} on ${shortLabel}`);
              return;
            }
            canvasHandleRef.current?.focusAt(p.x, p.y);
          }}
          onChallengePlayer={(p) => {
            if (!activeDuel && !outgoingDuel && !incomingDuel && p.userId !== profile.id) {
              setChallengeTarget(p);
              soundEngine.playSfx('uiClick');
            }
          }}
          onOpenChangelog={openChangelog}
          hasUnseenChangelog={hasUnseenChangelog}
          onSignOut={async () => {
            if (heldTimerRef.current !== null) {
              window.clearTimeout(heldTimerRef.current);
              heldTimerRef.current = null;
            }
            if (floorBannerTimerRef.current !== null) {
              window.clearTimeout(floorBannerTimerRef.current);
              floorBannerTimerRef.current = null;
            }
            if (outgoingDuelRef.current) {
              backend.broadcastDuelResponse({
                duelId: outgoingDuelRef.current.duelId,
                accepted: false,
                responderId: profile.id,
                responderName: profile.displayName,
                sentAt: Date.now(),
              });
            }
            if (incomingDuelRef.current) {
              backend.broadcastDuelResponse({
                duelId: incomingDuelRef.current.duelId,
                accepted: false,
                responderId: profile.id,
                responderName: profile.displayName,
                sentAt: Date.now(),
              });
            }
            if (activeDuelRef.current) {
              backend.broadcastDuelEnd({
                duelId: activeDuelRef.current.duelId,
                winnerId: activeDuelRef.current.opponent.userId,
                reason: 'forfeit',
                sentAt: Date.now(),
              });
            }
            soundEngine.stopJukebox();
            ambientEngine.stopAll();
            try {
              await backend.signOut();
            } catch {
              // Proceed with full local teardown even if remote sign-out fails
            } finally {
              localPresenceRef.current = null;
              liveStrokeTimestampsRef.current = {};
              activeFloorIdRef.current = DEFAULT_FLOOR_ID;
              followTargetNameRef.current = null;
              pendingDuelDisconnectRef.current = null;
              setPendingDisconnectDuelId(null);
              outgoingDuelRef.current = null;
              incomingDuelRef.current = null;
              activeDuelRef.current = null;
              setFollowTargetUserId(null);
              setShowPomodoro(false);
              setShowAmbient(false);
              pomodoroEndsAtRef.current = null;
              setPomodoroRunning(false);
              document.title = DEFAULT_DOCUMENT_TITLE;
              setPomodoroPhase('focus');
              pomodoroPhaseRef.current = 'focus';
              const resetTotal = pomodoroPresetRef.current.focusMin * 60;
              pomodoroRemainingRef.current = resetTotal;
              setPomodoroTotalSec(resetTotal);
              setPomodoroRemainingSec(resetTotal);
              try {
                window.localStorage.removeItem(AMBIENT_LEVELS_KEY);
              } catch {
                // ignore storage failure
              }
              setAmbientLevels({ ...DEFAULT_AMBIENT_LEVELS });
              setProfile(null);
              setLocalPresence(null);
              setPeers({});
              setDeskAssignments([]);
              setDeskCustomizations({});
              setChatMessages([]);
              setWhiteboardStrokes([]);
              setWhiteboardStickies([]);
              setLiveStrokes({});
              setDartScores([]);
              setUnreadChat(0);
              setJukeboxState({ playing: false, trackIndex: 0 });
              setFloorLampStates({});
              setToast(null);
              setFloorTransitionBanner(null);
              setAdminEditMode(false);
              setShowAvatarModal(false);
              setDeskModalId(null);
              setShowWhiteboard(false);
              setShowJukebox(false);
              setShowPingPong(false);
              setShowDartboard(false);
              setArcadeModalMode(null);
              setShowRoleManager(false);
              setShowChangelog(false);
              setShowElevatorModal(false);
              setChallengeTarget(null);
              setIncomingDuel(null);
              setOutgoingDuel(null);
              setActiveDuel(null);
              setPracticeDuel(null);
              setActiveFloorId(DEFAULT_FLOOR_ID);
              setSnapshotLoaded(false);
              setLayout(createDefaultOfficeLayout());
              setConnectionStatus('connected');
            }
          }}
          mode={backend.mode}
          connectionStatus={connectionStatus}
          onReconnect={() => {
            void backend.reconnect();
          }}
        />

        {adminEditMode && isAdminRole(profile.role) && (
          <Suspense
            fallback={
              <div className="fixed inset-0 z-40 bg-[#0b101b]/95 flex items-center justify-center font-pixel text-sm text-amber-300">
                LOADING MAP EDITOR...
              </div>
            }
          >
            <MapEditorStudio
              initialLayout={layout}
              initialFloorId={activeFloorId}
              floorLabel={`${activeFloor.shortLabel} · ${activeFloor.name}`}
              deskAssignments={deskAssignments}
              deskCustomizations={deskCustomizations}
              floorLampStates={floorLampStates}
              lighting={lighting}
              canResetDefault={isOwnerRole(profile.role)}
              onSave={async (nextFullLayout) => {
                await backend.saveLayout(nextFullLayout);
                setLayout(nextFullLayout);
                const nextFloors = getLayoutFloors(nextFullLayout);
                const existing = nextFloors.find((f) => f.id === activeFloorIdRef.current);
                const targetFloor =
                  existing ??
                  nextFloors.find((f) => f.id === nextFullLayout.defaultFloorId) ??
                  nextFloors.find((f) => f.id === DEFAULT_FLOOR_ID) ??
                  nextFloors[0];
                clampLocalPlayerToLayout(nextFullLayout, true);
                setAdminEditMode(false);
                showToast(
                  nextFloors.length > 1
                    ? `Published ${nextFloors.length} floors (${targetFloor.shortLabel} · ${targetFloor.name})!`
                    : `Published ${targetFloor.shortLabel} · ${targetFloor.name}!`
                );
              }}
              onResetDefault={async (def) => {
                await backend.resetLayout(def);
                setLayout(def);
                clampLocalPlayerToLayout(def, true);
                showToast('Reset office to default multi-floor layout');
              }}
              onCancel={() => setAdminEditMode(false)}
            />
          </Suspense>
        )}
      </div>

      <BottomToolbar
        canvasPaused={canvasPaused}
        status={localPresence.status}
        customStatus={localPresence.customStatus}
        onChangeStatus={(st) => updateLocalPresence({ status: st })}
        onChangeCustomStatus={(txt) => updateLocalPresence({ customStatus: txt })}
        onTriggerEmote={handleTriggerEmote}
        lighting={lighting}
        lightingPref={lightingPref}
        onCycleLighting={() => {
          const next: LightingPref =
            lightingPref === 'day'
              ? 'evening'
              : lightingPref === 'evening'
                ? 'night'
                : lightingPref === 'night'
                  ? 'auto'
                  : 'day';
          setLightingPref(next);
          saveLightingPref(next);
          soundEngine.playSfx('uiClick');
        }}
        muted={muted}
        onToggleMute={handleToggleMute}
        jukeboxPlaying={jukeboxState.playing}
        onOpenJukebox={() => setShowJukebox(true)}
        pomodoroRunning={pomodoroRunning}
        pomodoroLabel={pomodoroLabel}
        pomodoroPhase={pomodoroPhase}
        onTogglePomodoro={() => {
          const next = !showPomodoro;
          if (next) {
            syncDailyState();
            setShowAmbient(false);
          }
          setShowPomodoro(next);
          soundEngine.playSfx('uiClick');
        }}
        ambientActive={ambientActive}
        onToggleAmbient={() => {
          const next = !showAmbient;
          setShowAmbient(next);
          if (next) setShowPomodoro(false);
          soundEngine.playSfx('uiClick');
        }}
        minimapOpen={minimapOpen}
        onToggleMinimap={() => {
          setMinimapOpen((open) => !open);
          soundEngine.playSfx('uiClick');
        }}
        onOpenAvatarEditor={() => setShowAvatarModal(true)}
        onOpenPracticeArena={activeDuel ? undefined : openPracticeArena}
        hasClaimedDesk={Boolean(myClaimedDesk)}
        onOpenDeskEditor={() => {
          if (!myClaimedDesk) return;
          const deskFloorId = findDeskFloorId(layout, myClaimedDesk.deskId);
          if (deskFloorId && deskFloorId !== activeFloor.id) {
            switchFloor(deskFloorId, { arrivalPrefer: 'elevator' });
          } else {
            soundEngine.playSfx('uiClick');
          }
          setDeskModalId(myClaimedDesk.deskId);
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
                updateLocalPresence({ role: updated.role });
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
        onClosePopovers={() => {
          setShowPomodoro(false);
          setShowAmbient(false);
        }}
      />

      {/* Modals (each wrapped in its own Suspense so OfficeCanvas never suspends) */}
      {showPomodoro && !canvasPaused && (
        <Suspense fallback={null}>
          <FocusPomodoroModal
            phase={pomodoroPhase}
            running={pomodoroRunning}
            remainingSec={pomodoroRemainingSec}
            totalSec={pomodoroTotalSec}
            presetId={pomodoroPreset.id}
            completedSessions={pomodoroCompletedSessions}
            autoStatus={pomodoroAutoStatus}
            focusStatus={pomodoroFocusStatus}
            rituals={dailyRituals}
            onToggleRun={handleTogglePomodoroRun}
            onReset={handleResetPomodoro}
            onSkipPhase={() => advancePomodoroPhase(false)}
            onSelectPreset={handleSelectPomodoroPreset}
            onToggleAutoStatus={setPomodoroAutoStatus}
            onChangeFocusStatus={setPomodoroFocusStatus}
            onClose={() => setShowPomodoro(false)}
          />
        </Suspense>
      )}

      {showAmbient && !canvasPaused && (
        <Suspense fallback={null}>
          <AmbientMixerPopover
            levels={ambientLevels}
            muted={muted}
            playInBackground={ambientPlayInBg}
            onTogglePlayInBackground={handleToggleAmbientPlayInBg}
            onChangeLevels={handleChangeAmbientLevels}
            onToggleMute={handleToggleMute}
            onClose={() => setShowAmbient(false)}
          />
        </Suspense>
      )}

      {showAvatarModal && (
        <Suspense fallback={null}>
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
        </Suspense>
      )}

      {deskModalId && activeDeskItem && (
        <Suspense fallback={null}>
          <DeskEditorModal
            key={deskModalId}
            deskId={deskModalId}
            deskLabel={activeDeskItem.meta?.deskLabel ?? deskModalId}
            userId={profile.id}
            userName={profile.displayName}
            assignment={deskAssignments.find((a) => a.deskId === deskModalId)}
            initialCustomization={deskCustomizations[deskModalId]}
            onClaim={async (did) => {
              const prevMine = deskAssignments.find(
                (a) => a.userId === profile.id && a.deskId !== did
              );
              const next = await backend.claimDesk(did, profile.id, profile.displayName);
              setDeskAssignments(next);
              setDeskCustomizations((prev) => {
                let copy: Record<string, DeskCustomization> | null = null;
                if (prevMine && prevMine.deskId in prev) {
                  copy = { ...prev };
                  delete copy[prevMine.deskId];
                }
                if (prev[did] && prev[did].ownerId !== profile.id) {
                  copy = copy ?? { ...prev };
                  delete copy[did];
                }
                return copy ?? prev;
              });
              updateLocalPresence({ status: 'working' });
              showToast('Desk claimed! Welcome to your workstation.');
            }}
            onUnclaim={async (did) => {
              const next = await backend.unclaimDesk(did);
              setDeskAssignments(next);
              setDeskCustomizations((prev) => {
                if (!(did in prev)) return prev;
                const copy = { ...prev };
                delete copy[did];
                return copy;
              });
              showToast('Desk released');
            }}
            onSaveCustomization={async (cfg) => {
              const saved = await backend.saveDeskCustomization(cfg);
              setDeskCustomizations((prev) => ({ ...prev, [saved.deskId]: saved }));
              showToast('Personal desk zone saved!');
            }}
            onClose={() => setDeskModalId(null)}
          />
        </Suspense>
      )}

      {showWhiteboard && (
        <Suspense fallback={null}>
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
        </Suspense>
      )}

      {showJukebox && (
        <Suspense fallback={null}>
          <JukeboxModal
            playing={jukeboxState.playing}
            trackIndex={jukeboxState.trackIndex}
            muted={muted}
            onToggleMute={handleToggleMute}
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
        </Suspense>
      )}

      {showPingPong && (
        <Suspense fallback={null}>
          <PingPongModal
            muted={muted}
            onToggleMute={handleToggleMute}
            onClose={() => setShowPingPong(false)}
          />
        </Suspense>
      )}

      {showDartboard && (
        <Suspense fallback={null}>
          <DartboardModal
            playerName={profile.displayName}
            scores={dartScores}
            muted={muted}
            onToggleMute={handleToggleMute}
            onSubmitScore={async (score, playerName) => {
              const next = await backend.submitDartScore(score, playerName);
              setDartScores(next);
            }}
            onClose={() => setShowDartboard(false)}
          />
        </Suspense>
      )}

      {arcadeModalMode && (
        <Suspense fallback={null}>
          <ArcadeGameModal
            initialMode={arcadeModalMode}
            onOpenPracticeArena={() => {
              setArcadeModalMode(null);
              openPracticeArena();
            }}
            onClose={() => setArcadeModalMode(null)}
          />
        </Suspense>
      )}

      {showRoleManager && isAdminRole(profile.role) && (
        <Suspense fallback={null}>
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
        </Suspense>
      )}

      {showChangelog && (
        <Suspense fallback={null}>
          <ChangelogModal onClose={() => setShowChangelog(false)} />
        </Suspense>
      )}

      {showElevatorModal && (
        <ElevatorModal
          floors={floors}
          activeFloorId={activeFloor.id}
          floorCounts={floorCounts}
          myDeskFloorId={myDeskFloorId}
          onSelectFloor={(floorId) => switchFloor(floorId, { arrivalPrefer: 'elevator' })}
          onSelectZone={(floorId, zone) => {
            const target = floors.find((f) => f.id === floorId);
            if (!target) return;
            const reachableFrom =
              floorId === activeFloor.id && localPresenceRef.current
                ? {
                    x: Math.floor(localPresenceRef.current.x / TILE_SIZE),
                    y: Math.floor(localPresenceRef.current.y / TILE_SIZE),
                  }
                : undefined;
            const spot = findNearestWalkableWorldSpot(
              getFloorAsLayout(layout, floorId),
              zone.x,
              zone.y,
              reachableFrom
            );
            if (floorId === activeFloor.id) {
              setShowElevatorModal(false);
              handleCancelFollow();
              if (spot) {
                window.requestAnimationFrame(() => {
                  window.requestAnimationFrame(() => {
                    canvasHandleRef.current?.walkToWorld?.(spot.x, spot.y);
                  });
                });
              }
            } else {
              switchFloor(floorId, {
                targetPos: spot ?? undefined,
                sfx: 'elevatorDing',
              });
            }
          }}
          onClose={() => setShowElevatorModal(false)}
        />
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
                {getWeaponForAvatar(profile.avatar).label}
              </span>
            </div>
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const target = challengeTarget;
                  setChallengeTarget(null);
                  if (activeDuelRef.current || outgoingDuelRef.current || incomingDuelRef.current) {
                    return;
                  }
                  const duelId = `duel-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
                  const nextOut = {
                    duelId,
                    targetId: target.userId,
                    targetName: target.displayName,
                    targetAvatar: target.avatar,
                  };
                  outgoingDuelRef.current = nextOut;
                  setOutgoingDuel(nextOut);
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
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 bg-[#0b101b]/95 flex items-center justify-center font-pixel text-sm text-amber-300">
              LOADING DUEL ARENA...
            </div>
          }
        >
          <DuelArena
            key={activeDuel.duelId}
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
              pendingDuelDisconnectRef.current = null;
              setPendingDisconnectDuelId(null);
              activeDuelRef.current = null;
              setActiveDuel(null);
              showToast('Returned to the office');
            }}
            handleRef={duelArenaHandleRef}
          />
        </Suspense>
      )}

      {/* Zero-network Solo Practice Arena */}
      {practiceDuel && !activeDuel && (
        <Suspense
          fallback={
            <div className="fixed inset-0 z-50 bg-[#0b101b]/95 flex items-center justify-center font-pixel text-sm text-amber-300">
              LOADING PRACTICE ARENA...
            </div>
          }
        >
          <DuelArena
            key={practiceDuel.duelId}
            duelId={practiceDuel.duelId}
            isHost
            practiceMode
            localPlayer={{
              userId: profile.id,
              displayName: profile.displayName,
              avatar: profile.avatar,
            }}
            opponent={practiceDuel.opponent}
            onBroadcastVel={noop}
            onBroadcastAttack={noop}
            onBroadcastDamage={noop}
            onBroadcastDuelEnd={noop}
            onBroadcastHealthPackSpawn={noop}
            onBroadcastHealthPackPickup={noop}
            onExit={() => {
              setPracticeDuel(null);
              showToast('Left Practice Arena');
            }}
          />
        </Suspense>
      )}
    </div>
  );
};

export default App;
