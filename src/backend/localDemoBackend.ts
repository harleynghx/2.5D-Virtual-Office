import { createDefaultOfficeLayout } from '../data/defaultOffice';
import {
  evaluateRouletteBet,
  ROULETTE_MAX_BET,
  ROULETTE_MIN_BET,
  type RouletteBetType,
  type RouletteSpinRequest,
  type RouletteSpinResult,
} from '../data/roulette';
import { ensureLowerFloor } from '../engine/lowerFloor';
import type { AvatarConfig, AvatarSkin } from '../types/avatar';
import {
  isAdminRole,
  isOwnerRole,
  type AuthCredentials,
  type OfficeBackend,
  type OfficeEventHandlers,
  type OfficeSnapshot,
  type UserProfile,
  type UserRole,
} from '../types/backend';
import type {
  DeskAssignment,
  DeskCustomization,
  OfficeLayout,
} from '../types/office';
import {
  computeEffectiveKrustyKash,
  DEFAULT_KRUSTY_KASH_CONFIG,
  normalizeKrustyKashConfig,
  type KrustyKashConfig,
} from '../types/krustyKash';
import type {
  AttackPayload,
  ChatMessage,
  DamagePayload,
  DartScore,
  DuelEndPayload,
  DuelInvitePayload,
  DuelResponsePayload,
  EmotePayload,
  GolfBumpPayload,
  GolfChaosPayload,
  GolfHoleAdvancePayload,
  GolfJoinPayload,
  GolfRoomAnnouncePayload,
  GolfScore,
  GolfStartPayload,
  GolfStatePayload,
  HealthPackPickupPayload,
  HealthPackSpawnPayload,
  PresenceState,
  RespawnPayload,
  SoundboardPayload,
  VelocityPayload,
  WalkTargetPayload,
  WhiteboardBatchPayload,
  WhiteboardSticky,
  WhiteboardStroke,
} from '../types/realtime';

const CHANNEL_NAME = 'virtual-office-v1';
const TAB_PROFILE_KEY = 'vo:demo:tab-profile';
const LAYOUT_KEY = 'layout:v2';
const DESK_ASSIGN_KEY = 'desk_assign:v1';
const DESK_CUSTOM_INDEX_KEY = 'desk:index:v1';
const CHAT_KEY = 'chat:v1';
const WB_STROKES_KEY = 'whiteboard:v1';
const WB_STICKIES_KEY = 'stickies:v1';
const SCORES_KEY = 'scores:v1';
const GOLF_SCORES_KEY = 'golf_scores:v1';
const DEMO_INVITE_KEY = 'vo:invite_code:v1';
const DEMO_KRUSTY_KASH_KEY = 'vo:demo:krusty_kash:v1';
const DEMO_AWARDED_DUELS_KEY = 'vo:demo:kk_duels:v1';
const DEMO_KK_CONFIG_KEY = 'vo:demo:kk_config:v1';

const MAX_WB_STROKES = 500;
const MAX_CHAT_MESSAGES = 120;

type BroadcastBody =
  | { kind: 'presence_ping'; senderId: string; state: PresenceState }
  | { kind: 'presence_leave'; senderId: string }
  | { kind: 'walk_target'; senderId: string; payload: WalkTargetPayload }
  | { kind: 'soundboard'; senderId: string; payload: SoundboardPayload }
  | { kind: 'vel_update'; senderId: string; payload: VelocityPayload }
  | { kind: 'emote'; senderId: string; payload: EmotePayload }
  | { kind: 'wb_batch'; senderId: string; payload: WhiteboardBatchPayload }
  | { kind: 'wb_clear'; senderId: string }
  | { kind: 'wb_stroke_saved'; senderId: string; stroke: WhiteboardStroke }
  | { kind: 'wb_stickies'; senderId: string; stickies: WhiteboardSticky[] }
  | { kind: 'layout'; senderId: string; layout: OfficeLayout }
  | { kind: 'desk_assign'; senderId: string; assignments: DeskAssignment[] }
  | { kind: 'desk_custom'; senderId: string; customization: DeskCustomization }
  | { kind: 'chat'; senderId: string; message: ChatMessage }
  | { kind: 'chat_deleted'; senderId: string; messageId: string }
  | { kind: 'role_updated'; senderId: string; userId: string; role: UserRole }
  | { kind: 'skin_updated'; senderId: string; userId: string; skin: AvatarSkin }
  | { kind: 'dart_scores'; senderId: string; scores: DartScore[] }
  | {
      kind: 'jukebox';
      senderId: string;
      state: { playing: boolean; trackIndex: number; updatedBy: string };
    }
  | { kind: 'attack'; senderId: string; payload: AttackPayload }
  | { kind: 'damage'; senderId: string; payload: DamagePayload }
  | { kind: 'respawn'; senderId: string; payload: RespawnPayload }
  | { kind: 'duel_invite'; senderId: string; payload: DuelInvitePayload }
  | { kind: 'duel_response'; senderId: string; payload: DuelResponsePayload }
  | { kind: 'duel_end'; senderId: string; payload: DuelEndPayload }
  | { kind: 'hp_pack_spawn'; senderId: string; payload: HealthPackSpawnPayload }
  | { kind: 'hp_pack_pickup'; senderId: string; payload: HealthPackPickupPayload }
  | { kind: 'golf_room_announce'; senderId: string; payload: GolfRoomAnnouncePayload }
  | { kind: 'golf_join'; senderId: string; payload: GolfJoinPayload }
  | { kind: 'golf_start'; senderId: string; payload: GolfStartPayload }
  | { kind: 'golf_state'; senderId: string; payload: GolfStatePayload }
  | { kind: 'golf_bump'; senderId: string; payload: GolfBumpPayload }
  | { kind: 'golf_chaos'; senderId: string; payload: GolfChaosPayload }
  | { kind: 'golf_hole_advance'; senderId: string; payload: GolfHoleAdvancePayload }
  | { kind: 'golf_scores'; senderId: string; scores: GolfScore[] }
  | { kind: 'kk_config'; senderId: string; config: KrustyKashConfig };

type BroadcastEnvelope = BroadcastBody & {
  msgId?: string;
  tabId?: string;
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson(key: string, value: unknown): void {
  localStorage.setItem(key, JSON.stringify(value));
}

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

type LanStateSnapshot = {
  layout?: OfficeLayout | null;
  deskAssignments?: DeskAssignment[];
  deskCustomizations?: Record<string, DeskCustomization>;
  chatMessages?: ChatMessage[];
  whiteboardStrokes?: WhiteboardStroke[];
  whiteboardStickies?: WhiteboardSticky[];
  dartScores?: DartScore[];
  golfScores?: GolfScore[];
  peers?: Record<string, PresenceState>;
};

export class LocalDemoBackend implements OfficeBackend {
  readonly mode = 'demo' as const;

  private readonly tabId = makeId('tab');
  private channel: BroadcastChannel | null = null;
  private sse: EventSource | null = null;
  private lanRelayActive = false;
  private connectionToken = 0;
  private profile: UserProfile | null = null;
  private localPresence: PresenceState | null = null;
  private peers = new Map<string, PresenceState>();
  private handlers: OfficeEventHandlers = {};
  private heartbeatTimer: number | null = null;
  private pruneTimer: number | null = null;
  private unloadBound = false;
  private seenMsgIds: string[] = [];
  private seenMsgSet = new Set<string>();

  async restoreSession(): Promise<UserProfile | null> {
    try {
      // Only restore sessionStorage on an actual reload; duplicated tabs get a fresh session
      // so they never share the same userId and ignore each other.
      const nav = performance.getEntriesByType('navigation')[0] as
        | PerformanceNavigationTiming
        | undefined;
      if (nav && nav.type !== 'reload') {
        sessionStorage.removeItem(TAB_PROFILE_KEY);
        return null;
      }
      const raw = sessionStorage.getItem(TAB_PROFILE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<UserProfile> & UserProfile;
      const krustyKash =
        typeof parsed.krustyKash === 'number'
          ? parsed.krustyKash
          : readJson<number>(DEMO_KRUSTY_KASH_KEY, 0);
      this.profile = { ...parsed, krustyKash };
      return this.profile;
    } catch {
      return null;
    }
  }

  async signInDemo(
    displayName: string,
    roleTitle: string,
    avatar: AvatarConfig
  ): Promise<UserProfile> {
    const id = makeId('demo');
    const profile: UserProfile = {
      id,
      displayName: displayName.trim().slice(0, 32) || 'Guest',
      roleTitle: roleTitle.trim().slice(0, 40) || 'Team Member',
      role: 'owner',
      avatar,
      krustyKash: readJson<number>(DEMO_KRUSTY_KASH_KEY, 0),
    };
    this.profile = profile;
    sessionStorage.setItem(TAB_PROFILE_KEY, JSON.stringify(profile));
    return profile;
  }

  async signInWithEmail(_email: string, _password: string): Promise<UserProfile> {
    throw new Error('Email login requires Supabase credentials in .env');
  }

  async signUpWithEmail(_creds: AuthCredentials): Promise<UserProfile> {
    throw new Error('Email signup requires Supabase credentials in .env');
  }

  async signInWithGitHub(): Promise<void> {
    throw new Error('GitHub OAuth requires Supabase credentials in .env');
  }

  async signInWithGoogle(): Promise<void> {
    throw new Error('Google OAuth requires Supabase credentials in .env');
  }

  async signOut(): Promise<void> {
    await this.disconnect();
    sessionStorage.removeItem(TAB_PROFILE_KEY);
    this.profile = null;
  }

  async updateProfile(
    patch: Partial<Pick<UserProfile, 'displayName' | 'roleTitle' | 'avatar'>>
  ): Promise<UserProfile> {
    if (!this.profile) throw new Error('Not signed in');
    this.profile = { ...this.profile, ...patch };
    sessionStorage.setItem(TAB_PROFILE_KEY, JSON.stringify(this.profile));
    if (this.localPresence) {
      this.localPresence = {
        ...this.localPresence,
        displayName: this.profile.displayName,
        roleTitle: this.profile.roleTitle,
        avatar: this.profile.avatar,
      };
      await this.updatePresence(this.localPresence);
    }
    return this.profile;
  }

  async setDemoRole(role: UserRole): Promise<UserProfile> {
    if (!this.profile) throw new Error('Not signed in');
    this.profile = { ...this.profile, role };
    sessionStorage.setItem(TAB_PROFILE_KEY, JSON.stringify(this.profile));
    if (this.localPresence) {
      this.localPresence = { ...this.localPresence, role };
      await this.updatePresence(this.localPresence);
    }
    return this.profile;
  }

  async connect(
    profile: UserProfile,
    initialPresence: PresenceState,
    handlers: OfficeEventHandlers
  ): Promise<OfficeSnapshot> {
    // Synchronous teardown prevents StrictMode unmount/remount races
    this.disconnectSync();
    const myToken = ++this.connectionToken;

    this.profile = profile;
    this.localPresence = { ...initialPresence, lastSeen: Date.now() };
    this.handlers = handlers;
    this.peers.clear();
    this.peers.set(profile.id, this.localPresence);

    // 1. Same-browser multi-tab BroadcastChannel
    this.channel = new BroadcastChannel(CHANNEL_NAME);
    this.channel.onmessage = (ev: MessageEvent<BroadcastEnvelope>) => {
      this.handleMessage(ev.data);
    };

    // 2. Optional Vite dev LAN relay (cross-browser & LAN devices when running `vite --host`)
    let lanState: LanStateSnapshot | null = null;

    if (typeof EventSource !== 'undefined') {
      try {
        const res = await fetch('/__vo_sync/state');
        if (myToken !== this.connectionToken) {
          return {
            layout: createDefaultOfficeLayout(),
            deskAssignments: [],
            deskCustomizations: {},
            chatMessages: [],
            whiteboardStrokes: [],
            whiteboardStickies: [],
            dartScores: [],
            golfScores: [],
            krustyKashConfig: DEFAULT_KRUSTY_KASH_CONFIG,
          };
        }
        if (res.ok) {
          const ct = res.headers.get('content-type') || '';
          if (ct.includes('application/json')) {
            lanState = (await res.json()) as LanStateSnapshot;
            this.lanRelayActive = true;

            const sse = new EventSource('/__vo_sync/events');
            this.sse = sse;
            sse.onmessage = (ev) => {
              if (!ev.data) return;
              try {
                this.handleMessage(JSON.parse(ev.data) as BroadcastEnvelope);
              } catch {
                // ignore malformed SSE chunk
              }
            };
            sse.onopen = () => {
              if (myToken !== this.connectionToken || !this.localPresence) return;
              this.post({
                kind: 'presence_ping',
                senderId: profile.id,
                state: { ...this.localPresence, lastSeen: Date.now() },
              });
            };
          }
        }
      } catch {
        this.lanRelayActive = false;
      }
    }

    if (myToken !== this.connectionToken) {
      return {
        layout: createDefaultOfficeLayout(),
        deskAssignments: [],
        deskCustomizations: {},
        chatMessages: [],
        whiteboardStrokes: [],
        whiteboardStickies: [],
        dartScores: [],
        golfScores: [],
        krustyKashConfig: DEFAULT_KRUSTY_KASH_CONFIG,
      };
    }

    if (lanState?.peers) {
      for (const [uid, st] of Object.entries(lanState.peers)) {
        if (uid !== profile.id && st) {
          this.peers.set(uid, { ...st, lastSeen: Date.now() });
        }
      }
    }

    // Immediate ping + quick retry so existing tabs/browsers respond fast
    this.post({
      kind: 'presence_ping',
      senderId: profile.id,
      state: this.localPresence,
    });
    window.setTimeout(() => {
      if (myToken === this.connectionToken && this.localPresence) {
        this.post({
          kind: 'presence_ping',
          senderId: profile.id,
          state: { ...this.localPresence, lastSeen: Date.now() },
        });
      }
    }, 350);

    this.heartbeatTimer = window.setInterval(() => {
      if (!this.localPresence || !this.profile) return;
      this.localPresence.lastSeen = Date.now();
      this.post({
        kind: 'presence_ping',
        senderId: this.profile.id,
        state: this.localPresence,
      });
    }, 2500);

    this.pruneTimer = window.setInterval(() => {
      const now = Date.now();
      let changed = false;
      for (const [uid, p] of this.peers.entries()) {
        if (uid === this.profile?.id) continue;
        if (now - p.lastSeen > 12000) {
          this.peers.delete(uid);
          changed = true;
        }
      }
      if (changed) {
        this.emitPresence();
      }
    }, 3000);

    if (!this.unloadBound) {
      this.unloadBound = true;
      window.addEventListener('beforeunload', () => {
        if (this.profile) {
          const msg: BroadcastEnvelope = {
            kind: 'presence_leave',
            senderId: this.profile.id,
            tabId: this.tabId,
            msgId: makeId('m'),
          };
          this.channel?.postMessage(msg);
          if (this.lanRelayActive && navigator.sendBeacon) {
            navigator.sendBeacon('/__vo_sync/emit', JSON.stringify(msg));
          }
        }
      });
    }

    const layout = ensureLowerFloor(
      lanState?.layout ?? readJson<OfficeLayout>(LAYOUT_KEY, createDefaultOfficeLayout())
    );
    const deskAssignments =
      lanState?.deskAssignments && lanState.deskAssignments.length > 0
        ? lanState.deskAssignments
        : readJson<DeskAssignment[]>(DESK_ASSIGN_KEY, []);
    const deskIds = readJson<string[]>(DESK_CUSTOM_INDEX_KEY, []);
    const deskCustomizations: Record<string, DeskCustomization> = {
      ...(lanState?.deskCustomizations ?? {}),
    };
    for (const did of deskIds) {
      if (!deskCustomizations[did]) {
        const custom = readJson<DeskCustomization | null>(`desk:${did}`, null);
        if (custom) deskCustomizations[did] = custom;
      }
    }

    const chatMessages =
      lanState?.chatMessages && lanState.chatMessages.length > 0
        ? lanState.chatMessages
        : readJson<ChatMessage[]>(CHAT_KEY, []);
    const whiteboardStrokes =
      lanState?.whiteboardStrokes && lanState.whiteboardStrokes.length > 0
        ? lanState.whiteboardStrokes
        : readJson<WhiteboardStroke[]>(WB_STROKES_KEY, []);
    const whiteboardStickies =
      lanState?.whiteboardStickies && lanState.whiteboardStickies.length > 0
        ? lanState.whiteboardStickies
        : readJson<WhiteboardSticky[]>(WB_STICKIES_KEY, []);
    const dartScores =
      lanState?.dartScores && lanState.dartScores.length > 0
        ? lanState.dartScores
        : readJson<DartScore[]>(SCORES_KEY, []);
    const golfScores =
      lanState?.golfScores && lanState.golfScores.length > 0
        ? lanState.golfScores
        : readJson<GolfScore[]>(GOLF_SCORES_KEY, []);

    this.emitPresence();
    this.handlers.onConnectionStatusChange?.('connected');

    return {
      layout,
      deskAssignments,
      deskCustomizations,
      chatMessages,
      whiteboardStrokes,
      whiteboardStickies,
      dartScores,
      golfScores,
      krustyKashConfig: normalizeKrustyKashConfig(
        readJson<Partial<KrustyKashConfig> | null>(DEMO_KK_CONFIG_KEY, null)
      ),
    };
  }

  private disconnectSync(): void {
    this.connectionToken++;
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.pruneTimer !== null) {
      window.clearInterval(this.pruneTimer);
      this.pruneTimer = null;
    }
    if (this.profile && (this.channel || this.lanRelayActive)) {
      this.post({ kind: 'presence_leave', senderId: this.profile.id });
    }
    if (this.channel) {
      this.channel.close();
      this.channel = null;
    }
    if (this.sse) {
      this.sse.close();
      this.sse = null;
    }
    this.lanRelayActive = false;
    this.peers.clear();
  }

  async disconnect(): Promise<void> {
    this.disconnectSync();
  }

  async reconnect(): Promise<void> {
    this.handlers.onConnectionStatusChange?.('connected');
    if (this.localPresence && this.profile) {
      this.localPresence = { ...this.localPresence, lastSeen: Date.now() };
      this.post({
        kind: 'presence_ping',
        senderId: this.profile.id,
        state: this.localPresence,
      });
    }
  }

  private post(body: BroadcastBody): void {
    const envelope: BroadcastEnvelope = {
      ...body,
      tabId: this.tabId,
      msgId: makeId('m'),
    };
    this.channel?.postMessage(envelope);
    if (this.lanRelayActive) {
      fetch('/__vo_sync/emit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(envelope),
      }).catch(() => {});
    }
  }

  private emitPresence(): void {
    const out: Record<string, PresenceState> = {};
    for (const [id, state] of this.peers.entries()) {
      out[id] = state;
    }
    this.handlers.onPresenceSync?.(out);
  }

  private handleMessage(msg: BroadcastEnvelope): void {
    if (!msg) return;
    if (msg.tabId && msg.tabId === this.tabId) return;
    if (msg.senderId === this.profile?.id) return;
    if (msg.msgId) {
      if (this.seenMsgSet.has(msg.msgId)) return;
      this.seenMsgSet.add(msg.msgId);
      this.seenMsgIds.push(msg.msgId);
      if (this.seenMsgIds.length > 400) {
        const old = this.seenMsgIds.shift();
        if (old) this.seenMsgSet.delete(old);
      }
    }

    switch (msg.kind) {
      case 'presence_ping': {
        const isNew = !this.peers.has(msg.senderId);
        this.peers.set(msg.senderId, { ...msg.state, lastSeen: Date.now() });
        this.emitPresence();
        if (isNew && this.localPresence && this.profile) {
          this.post({
            kind: 'presence_ping',
            senderId: this.profile.id,
            state: { ...this.localPresence, lastSeen: Date.now() },
          });
        }
        break;
      }
      case 'presence_leave': {
        if (this.peers.delete(msg.senderId)) {
          this.emitPresence();
        }
        break;
      }
      case 'walk_target': {
        const peer = this.peers.get(msg.payload.userId);
        if (peer && msg.payload.floorId && msg.payload.floorId !== peer.floorId) {
          this.peers.set(msg.payload.userId, {
            ...peer,
            floorId: msg.payload.floorId,
            lastSeen: Date.now(),
          });
          this.emitPresence();
        }
        this.handlers.onWalkTarget?.(msg.payload);
        break;
      }
      case 'vel_update': {
        const peer = this.peers.get(msg.payload.userId);
        if (peer && !msg.payload.duelId && msg.payload.floorId && msg.payload.floorId !== peer.floorId) {
          this.peers.set(msg.payload.userId, {
            ...peer,
            x: msg.payload.x,
            y: msg.payload.y,
            dir: msg.payload.dir,
            floor: msg.payload.floor ?? peer.floor,
            floorId: msg.payload.floorId,
            sittingChairId: msg.payload.sittingChairId,
            lastSeen: Date.now(),
          });
          this.emitPresence();
        }
        this.handlers.onVelocityUpdate?.(msg.payload);
        break;
      }
      case 'emote':
        this.handlers.onEmote?.(msg.payload);
        break;
      case 'soundboard':
        this.handlers.onSoundboard?.(msg.payload);
        break;
      case 'wb_batch':
        this.handlers.onWhiteboardBatch?.(msg.payload);
        break;
      case 'wb_clear':
        this.handlers.onWhiteboardCleared?.();
        break;
      case 'wb_stroke_saved':
        this.handlers.onWhiteboardStrokeSaved?.(msg.stroke);
        break;
      case 'wb_stickies':
        this.handlers.onWhiteboardStickiesUpdated?.(msg.stickies);
        break;
      case 'layout':
        this.handlers.onLayoutUpdated?.(msg.layout);
        break;
      case 'desk_assign':
        this.handlers.onDeskAssignmentsUpdated?.(msg.assignments);
        break;
      case 'desk_custom':
        this.handlers.onDeskCustomizationUpdated?.(msg.customization);
        break;
      case 'chat':
        this.handlers.onChatMessage?.(msg.message);
        break;
      case 'chat_deleted':
        this.handlers.onChatMessageDeleted?.(msg.messageId);
        break;
      case 'role_updated': {
        const peer = this.peers.get(msg.userId);
        if (peer) {
          this.peers.set(msg.userId, { ...peer, role: msg.role });
          this.emitPresence();
        }
        if (this.profile && msg.userId === this.profile.id) {
          this.profile = { ...this.profile, role: msg.role };
          sessionStorage.setItem(TAB_PROFILE_KEY, JSON.stringify(this.profile));
          if (this.localPresence) {
            this.localPresence = { ...this.localPresence, role: msg.role };
            void this.updatePresence(this.localPresence);
          }
        }
        this.handlers.onProfileRoleUpdated?.(msg.userId, msg.role);
        break;
      }
      case 'skin_updated': {
        const peer = this.peers.get(msg.userId);
        if (peer) {
          this.peers.set(msg.userId, {
            ...peer,
            avatar: { ...peer.avatar, skin: msg.skin },
          });
          this.emitPresence();
        }
        if (this.profile && msg.userId === this.profile.id) {
          this.profile = {
            ...this.profile,
            avatar: { ...this.profile.avatar, skin: msg.skin },
          };
          sessionStorage.setItem(TAB_PROFILE_KEY, JSON.stringify(this.profile));
          if (this.localPresence) {
            this.localPresence = {
              ...this.localPresence,
              avatar: { ...this.localPresence.avatar, skin: msg.skin },
            };
            void this.updatePresence(this.localPresence);
          }
        }
        this.handlers.onProfileSkinUpdated?.(msg.userId, msg.skin);
        break;
      }
      case 'dart_scores':
        this.handlers.onDartScoresUpdated?.(msg.scores);
        break;
      case 'jukebox':
        this.handlers.onJukeboxState?.(msg.state);
        break;
      case 'attack':
        this.handlers.onAttack?.(msg.payload);
        break;
      case 'damage':
        this.handlers.onDamage?.(msg.payload);
        break;
      case 'respawn':
        this.handlers.onRespawn?.(msg.payload);
        break;
      case 'duel_invite':
        this.handlers.onDuelInvite?.(msg.payload);
        break;
      case 'duel_response':
        this.handlers.onDuelResponse?.(msg.payload);
        break;
      case 'duel_end':
        this.handlers.onDuelEnd?.(msg.payload);
        break;
      case 'hp_pack_spawn':
        this.handlers.onHealthPackSpawn?.(msg.payload);
        break;
      case 'hp_pack_pickup':
        this.handlers.onHealthPackPickup?.(msg.payload);
        break;
      case 'golf_room_announce':
        this.handlers.onGolfRoomAnnounce?.(msg.payload);
        break;
      case 'golf_join':
        this.handlers.onGolfJoin?.(msg.payload);
        break;
      case 'golf_start':
        this.handlers.onGolfStart?.(msg.payload);
        break;
      case 'golf_state':
        this.handlers.onGolfState?.(msg.payload);
        break;
      case 'golf_bump':
        this.handlers.onGolfBump?.(msg.payload);
        break;
      case 'golf_chaos':
        this.handlers.onGolfChaos?.(msg.payload);
        break;
      case 'golf_hole_advance':
        this.handlers.onGolfHoleAdvance?.(msg.payload);
        break;
      case 'golf_scores':
        this.handlers.onGolfScoresUpdated?.(msg.scores);
        break;
      case 'kk_config':
        this.handlers.onKrustyKashConfigUpdated?.(normalizeKrustyKashConfig(msg.config));
        break;
    }
  }

  async updatePresence(state: PresenceState): Promise<void> {
    this.localPresence = { ...state, lastSeen: Date.now() };
    this.peers.set(state.userId, this.localPresence);
    this.post({
      kind: 'presence_ping',
      senderId: state.userId,
      state: this.localPresence,
    });
    this.emitPresence();
  }

  broadcastWalkTarget(payload: WalkTargetPayload): void {
    if (!this.profile) return;
    if (this.localPresence) {
      this.localPresence.x = payload.fromX;
      this.localPresence.y = payload.fromY;
    }
    this.post({ kind: 'walk_target', senderId: this.profile.id, payload });
  }

  broadcastVelocity(payload: VelocityPayload): void {
    if (!this.profile) return;
    if (this.localPresence) {
      this.localPresence.x = payload.x;
      this.localPresence.y = payload.y;
      this.localPresence.dir = payload.dir;
      if (payload.floorId) this.localPresence.floorId = payload.floorId;
      this.localPresence.sittingChairId = payload.sittingChairId;
    }
    this.post({ kind: 'vel_update', senderId: this.profile.id, payload });
  }

  broadcastEmote(payload: EmotePayload): void {
    if (!this.profile) return;
    this.post({ kind: 'emote', senderId: this.profile.id, payload });
  }

  broadcastSoundboard(payload: SoundboardPayload): void {
    if (!this.profile) return;
    this.post({ kind: 'soundboard', senderId: this.profile.id, payload });
  }

  broadcastWhiteboardBatch(payload: WhiteboardBatchPayload): void {
    if (!this.profile) return;
    this.post({ kind: 'wb_batch', senderId: this.profile.id, payload });
  }

  broadcastJukeboxState(state: {
    playing: boolean;
    trackIndex: number;
    updatedBy: string;
  }): void {
    if (!this.profile) return;
    this.post({ kind: 'jukebox', senderId: this.profile.id, state });
  }

  broadcastAttack(payload: AttackPayload): void {
    if (!this.profile) return;
    this.post({ kind: 'attack', senderId: this.profile.id, payload });
  }

  broadcastDamage(payload: DamagePayload): void {
    if (!this.profile) return;
    this.post({ kind: 'damage', senderId: this.profile.id, payload });
  }

  broadcastRespawn(payload: RespawnPayload): void {
    if (!this.profile) return;
    this.post({ kind: 'respawn', senderId: this.profile.id, payload });
  }

  broadcastDuelInvite(payload: DuelInvitePayload): void {
    if (!this.profile) return;
    this.post({ kind: 'duel_invite', senderId: this.profile.id, payload });
  }

  broadcastDuelResponse(payload: DuelResponsePayload): void {
    if (!this.profile) return;
    this.post({ kind: 'duel_response', senderId: this.profile.id, payload });
  }

  broadcastDuelEnd(payload: DuelEndPayload): void {
    if (!this.profile) return;
    this.post({ kind: 'duel_end', senderId: this.profile.id, payload });
  }

  broadcastHealthPackSpawn(payload: HealthPackSpawnPayload): void {
    if (!this.profile) return;
    this.post({ kind: 'hp_pack_spawn', senderId: this.profile.id, payload });
  }

  broadcastHealthPackPickup(payload: HealthPackPickupPayload): void {
    if (!this.profile) return;
    this.post({ kind: 'hp_pack_pickup', senderId: this.profile.id, payload });
  }

  broadcastGolfRoomAnnounce(payload: GolfRoomAnnouncePayload): void {
    if (!this.profile) return;
    this.post({ kind: 'golf_room_announce', senderId: this.profile.id, payload });
  }

  broadcastGolfJoin(payload: GolfJoinPayload): void {
    if (!this.profile) return;
    this.post({ kind: 'golf_join', senderId: this.profile.id, payload });
  }

  broadcastGolfStart(payload: GolfStartPayload): void {
    if (!this.profile) return;
    this.post({ kind: 'golf_start', senderId: this.profile.id, payload });
  }

  broadcastGolfState(payload: GolfStatePayload): void {
    if (!this.profile) return;
    this.post({ kind: 'golf_state', senderId: this.profile.id, payload });
  }

  broadcastGolfBump(payload: GolfBumpPayload): void {
    if (!this.profile) return;
    this.post({ kind: 'golf_bump', senderId: this.profile.id, payload });
  }

  broadcastGolfChaos(payload: GolfChaosPayload): void {
    if (!this.profile) return;
    this.post({ kind: 'golf_chaos', senderId: this.profile.id, payload });
  }

  broadcastGolfHoleAdvance(payload: GolfHoleAdvancePayload): void {
    if (!this.profile) return;
    this.post({ kind: 'golf_hole_advance', senderId: this.profile.id, payload });
  }

  async saveLayout(layout: OfficeLayout): Promise<void> {
    if (!this.profile || !isAdminRole(this.profile.role)) {
      throw new Error('Only admins can save the global office layout');
    }
    writeJson(LAYOUT_KEY, layout);
    this.post({ kind: 'layout', senderId: this.profile.id, layout });
    this.handlers.onLayoutUpdated?.(layout);
  }

  async resetLayout(defaultLayout: OfficeLayout): Promise<void> {
    await this.saveLayout(defaultLayout);
  }

  async claimDesk(
    deskId: string,
    userId: string,
    ownerName: string
  ): Promise<DeskAssignment[]> {
    const existing = readJson<DeskAssignment[]>(DESK_ASSIGN_KEY, []);
    const takenByOther = existing.find((a) => a.deskId === deskId && a.userId !== userId);
    if (takenByOther) {
      throw new Error(`Desk already claimed by ${takenByOther.ownerName}`);
    }
    const filtered = existing.filter((a) => a.userId !== userId && a.deskId !== deskId);
    const next: DeskAssignment[] = [
      ...filtered,
      { deskId, userId, ownerName, claimedAt: new Date().toISOString() },
    ];
    writeJson(DESK_ASSIGN_KEY, next);
    if (this.profile) {
      this.post({ kind: 'desk_assign', senderId: this.profile.id, assignments: next });
    }
    this.handlers.onDeskAssignmentsUpdated?.(next);
    return next;
  }

  async unclaimDesk(deskId: string): Promise<DeskAssignment[]> {
    const existing = readJson<DeskAssignment[]>(DESK_ASSIGN_KEY, []);
    const next = existing.filter((a) => a.deskId !== deskId);
    writeJson(DESK_ASSIGN_KEY, next);
    if (this.profile) {
      this.post({ kind: 'desk_assign', senderId: this.profile.id, assignments: next });
    }
    this.handlers.onDeskAssignmentsUpdated?.(next);
    return next;
  }

  async saveDeskCustomization(
    customization: DeskCustomization
  ): Promise<DeskCustomization> {
    if (!this.profile) throw new Error('Not signed in');
    const assignments = readJson<DeskAssignment[]>(DESK_ASSIGN_KEY, []);
    const owner = assignments.find((a) => a.deskId === customization.deskId);
    if (!owner || owner.userId !== this.profile.id) {
      throw new Error('You can only customize your own claimed desk');
    }

    const updated: DeskCustomization = {
      ...customization,
      ownerId: this.profile.id,
      updatedAt: new Date().toISOString(),
    };
    writeJson(`desk:${updated.deskId}`, updated);

    const index = new Set(readJson<string[]>(DESK_CUSTOM_INDEX_KEY, []));
    index.add(updated.deskId);
    writeJson(DESK_CUSTOM_INDEX_KEY, Array.from(index));

    this.post({
      kind: 'desk_custom',
      senderId: this.profile.id,
      customization: updated,
    });
    this.handlers.onDeskCustomizationUpdated?.(updated);
    return updated;
  }

  async sendChatMessage(
    msg: Omit<ChatMessage, 'id' | 'createdAt'>
  ): Promise<ChatMessage> {
    const full: ChatMessage = {
      ...msg,
      id: makeId('msg'),
      createdAt: new Date().toISOString(),
    };
    const list = readJson<ChatMessage[]>(CHAT_KEY, []);
    const next = [...list, full].slice(-MAX_CHAT_MESSAGES);
    writeJson(CHAT_KEY, next);
    if (this.profile) {
      this.post({ kind: 'chat', senderId: this.profile.id, message: full });
    }
    this.handlers.onChatMessage?.(full);
    return full;
  }

  async saveWhiteboardStroke(
    stroke: Omit<WhiteboardStroke, 'createdAt'>
  ): Promise<void> {
    const full: WhiteboardStroke = {
      ...stroke,
      createdAt: new Date().toISOString(),
    };
    const list = readJson<WhiteboardStroke[]>(WB_STROKES_KEY, []);
    const next = [...list, full].slice(-MAX_WB_STROKES);
    writeJson(WB_STROKES_KEY, next);
    if (this.profile) {
      this.post({ kind: 'wb_stroke_saved', senderId: this.profile.id, stroke: full });
    }
    this.handlers.onWhiteboardStrokeSaved?.(full);
  }

  async clearWhiteboard(): Promise<void> {
    if (!this.profile || !isAdminRole(this.profile.role)) {
      throw new Error('Only admins can clear the whiteboard');
    }
    writeJson(WB_STROKES_KEY, []);
    this.post({ kind: 'wb_clear', senderId: this.profile.id });
    this.handlers.onWhiteboardCleared?.();
  }

  async upsertWhiteboardSticky(
    sticky: Omit<WhiteboardSticky, 'updatedAt'>
  ): Promise<WhiteboardSticky[]> {
    const full: WhiteboardSticky = {
      ...sticky,
      updatedAt: new Date().toISOString(),
    };
    const existing = readJson<WhiteboardSticky[]>(WB_STICKIES_KEY, []);
    const idx = existing.findIndex((s) => s.id === full.id);
    const next =
      idx >= 0
        ? existing.map((s, i) => (i === idx ? full : s))
        : [...existing, full];
    writeJson(WB_STICKIES_KEY, next);
    if (this.profile) {
      this.post({ kind: 'wb_stickies', senderId: this.profile.id, stickies: next });
    }
    this.handlers.onWhiteboardStickiesUpdated?.(next);
    return next;
  }

  async deleteWhiteboardSticky(stickyId: string): Promise<WhiteboardSticky[]> {
    const existing = readJson<WhiteboardSticky[]>(WB_STICKIES_KEY, []);
    const next = existing.filter((s) => s.id !== stickyId);
    writeJson(WB_STICKIES_KEY, next);
    if (this.profile) {
      this.post({ kind: 'wb_stickies', senderId: this.profile.id, stickies: next });
    }
    this.handlers.onWhiteboardStickiesUpdated?.(next);
    return next;
  }

  async submitDartScore(score: number, playerName: string): Promise<DartScore[]> {
    if (!this.profile) throw new Error('Not signed in');
    const entry: DartScore = {
      id: makeId('dart'),
      userId: this.profile.id,
      playerName,
      score,
      createdAt: new Date().toISOString(),
    };
    const existing = readJson<DartScore[]>(SCORES_KEY, []);
    const next = [...existing, entry]
      .sort((a, b) => b.score - a.score)
      .slice(0, 15);
    writeJson(SCORES_KEY, next);
    this.post({ kind: 'dart_scores', senderId: this.profile.id, scores: next });
    this.handlers.onDartScoresUpdated?.(next);
    return next;
  }

  async submitGolfScore(
    entry: Omit<GolfScore, 'id' | 'userId' | 'createdAt'>
  ): Promise<GolfScore[]> {
    if (!this.profile) throw new Error('Not signed in');
    const row: GolfScore = {
      id: makeId('golf'),
      userId: this.profile.id,
      playerName: entry.playerName.trim().slice(0, 40) || this.profile.displayName,
      totalStrokes: Math.max(3, Math.min(150, Math.round(entry.totalStrokes))),
      parTotal: Math.max(6, Math.min(60, Math.round(entry.parTotal))),
      holesPlayed: entry.holesPlayed === 3 ? 3 : 9,
      holeInOnes: Math.max(0, Math.min(9, Math.round(entry.holeInOnes))),
      chaosMode: Boolean(entry.chaosMode),
      multiplayer: Boolean(entry.multiplayer),
      createdAt: new Date().toISOString(),
    };
    const existing = readJson<GolfScore[]>(GOLF_SCORES_KEY, []);
    const next = [...existing, row]
      .sort(
        (a, b) =>
          a.totalStrokes - b.totalStrokes ||
          b.holeInOnes - a.holeInOnes ||
          a.createdAt.localeCompare(b.createdAt)
      )
      .slice(0, 50);
    writeJson(GOLF_SCORES_KEY, next);
    this.post({ kind: 'golf_scores', senderId: this.profile.id, scores: next });
    this.handlers.onGolfScoresUpdated?.(next);
    return next;
  }

  async listProfiles(): Promise<UserProfile[]> {
    const out: UserProfile[] = [];
    for (const p of this.peers.values()) {
      out.push({
        id: p.userId,
        displayName: p.displayName,
        roleTitle: p.roleTitle,
        role: p.role,
        avatar: p.avatar,
        krustyKash: p.krustyKash ?? 0,
      });
    }
    if (this.profile && !out.some((u) => u.id === this.profile!.id)) {
      out.unshift(this.profile);
    }
    return out;
  }

  async setUserRole(userId: string, role: 'admin' | 'member'): Promise<UserProfile> {
    if (!this.profile || !isOwnerRole(this.profile.role)) {
      throw new Error('Only workspace owners can modify user roles');
    }
    if (userId === this.profile.id) {
      throw new Error('Cannot change your own owner role');
    }
    const peer = this.peers.get(userId);
    if (!peer) throw new Error('User not currently online in demo mode');
    if (peer.role === 'owner') {
      throw new Error('Cannot change the workspace owner role');
    }
    const nextPeer = { ...peer, role };
    this.peers.set(userId, nextPeer);
    this.emitPresence();
    this.post({ kind: 'role_updated', senderId: this.profile.id, userId, role });
    this.handlers.onProfileRoleUpdated?.(userId, role);
    return {
      id: nextPeer.userId,
      displayName: nextPeer.displayName,
      roleTitle: nextPeer.roleTitle,
      role: nextPeer.role,
      avatar: nextPeer.avatar,
      krustyKash: nextPeer.krustyKash ?? 0,
    };
  }

  async setUserSkin(userId: string, skin: AvatarSkin): Promise<UserProfile> {
    if (!this.profile || !isOwnerRole(this.profile.role)) {
      throw new Error('Only workspace owners can assign skins');
    }
    const peer = this.peers.get(userId);
    if (!peer && userId !== this.profile.id) {
      throw new Error('User not currently online in demo mode');
    }
    const nextAvatar: AvatarConfig = {
      ...(peer ? peer.avatar : this.profile.avatar),
      skin,
    };
    if (peer) {
      this.peers.set(userId, { ...peer, avatar: nextAvatar });
      this.emitPresence();
    }
    if (userId === this.profile.id) {
      this.profile = { ...this.profile, avatar: nextAvatar };
      sessionStorage.setItem(TAB_PROFILE_KEY, JSON.stringify(this.profile));
      if (this.localPresence) {
        this.localPresence = { ...this.localPresence, avatar: nextAvatar };
        await this.updatePresence(this.localPresence);
      }
    }
    this.post({ kind: 'skin_updated', senderId: this.profile.id, userId, skin });
    this.handlers.onProfileSkinUpdated?.(userId, skin);
    return {
      id: userId,
      displayName: peer ? peer.displayName : this.profile.displayName,
      roleTitle: peer ? peer.roleTitle : this.profile.roleTitle,
      role: peer ? peer.role : this.profile.role,
      avatar: nextAvatar,
      krustyKash: peer ? (peer.krustyKash ?? 0) : this.profile.krustyKash,
    };
  }

  async deleteChatMessage(messageId: string): Promise<void> {
    if (!this.profile) throw new Error('Not signed in');
    const list = readJson<ChatMessage[]>(CHAT_KEY, []);
    const target = list.find((m) => m.id === messageId);
    if (target && target.userId !== this.profile.id && !isAdminRole(this.profile.role)) {
      throw new Error('Only admins can delete messages from others');
    }
    const next = list.filter((m) => m.id !== messageId);
    writeJson(CHAT_KEY, next);
    this.post({ kind: 'chat_deleted', senderId: this.profile.id, messageId });
    this.handlers.onChatMessageDeleted?.(messageId);
  }

  async getInviteCode(): Promise<string | null> {
    if (!this.profile || !isAdminRole(this.profile.role)) {
      throw new Error('Only admins can view invite code');
    }
    const raw = localStorage.getItem(DEMO_INVITE_KEY);
    return raw && raw.trim().length > 0 ? raw : null;
  }

  async setInviteCode(code: string | null): Promise<string | null> {
    if (!this.profile || !isAdminRole(this.profile.role)) {
      throw new Error('Only admins can update invite code');
    }
    const normalized = code?.trim().slice(0, 64) || '';
    if (normalized) {
      localStorage.setItem(DEMO_INVITE_KEY, normalized);
      return normalized;
    }
    localStorage.removeItem(DEMO_INVITE_KEY);
    return null;
  }

  async awardDuelKrustyKash(
    duelId: string,
    _reason: 'ko' | 'forfeit' | 'disconnect'
  ): Promise<{ awarded: boolean; amount: number; balance: number }> {
    if (!this.profile) throw new Error('Not signed in');
    const rewarded = readJson<string[]>(DEMO_AWARDED_DUELS_KEY, []);
    const currentBalance =
      typeof this.profile.krustyKash === 'number'
        ? this.profile.krustyKash
        : readJson<number>(DEMO_KRUSTY_KASH_KEY, 0);

    const cfg = normalizeKrustyKashConfig(
      readJson<Partial<KrustyKashConfig> | null>(DEMO_KK_CONFIG_KEY, null)
    );
    const amount = computeEffectiveKrustyKash(cfg, 'duel_win');

    if (amount <= 0 || rewarded.includes(duelId)) {
      return { awarded: false, amount: 0, balance: currentBalance };
    }

    const nextRewarded = [...rewarded, duelId].slice(-200);
    writeJson(DEMO_AWARDED_DUELS_KEY, nextRewarded);
    const nextBalance = currentBalance + amount;
    writeJson(DEMO_KRUSTY_KASH_KEY, nextBalance);

    this.profile = { ...this.profile, krustyKash: nextBalance };
    sessionStorage.setItem(TAB_PROFILE_KEY, JSON.stringify(this.profile));
    if (this.localPresence) {
      this.localPresence = { ...this.localPresence, krustyKash: nextBalance };
      await this.updatePresence(this.localPresence);
    }
    this.handlers.onProfileKrustyKashUpdated?.(this.profile.id, nextBalance);
    return { awarded: true, amount, balance: nextBalance };
  }

  async spinKrustyRoulette(req: RouletteSpinRequest): Promise<RouletteSpinResult> {
    if (!this.profile) throw new Error('Not signed in');
    const bet = Math.floor(req.bet);
    if (!Number.isFinite(bet) || bet < ROULETTE_MIN_BET || bet > ROULETTE_MAX_BET) {
      throw new Error(`Bet must be between ${ROULETTE_MIN_BET} and ${ROULETTE_MAX_BET} Krusty Kash`);
    }
    const validTypes: ReadonlySet<RouletteBetType> = new Set([
      'red',
      'black',
      'even',
      'odd',
      'low',
      'high',
      'dozen_1',
      'dozen_2',
      'dozen_3',
      'green',
      'number',
    ]);
    if (!validTypes.has(req.betType)) {
      throw new Error('Invalid bet type');
    }
    if (
      req.betType === 'number' &&
      (typeof req.betNumber !== 'number' ||
        !Number.isInteger(req.betNumber) ||
        req.betNumber < 0 ||
        req.betNumber > 36)
    ) {
      throw new Error('Pick a number between 0 and 36');
    }

    const currentBalance =
      typeof this.profile.krustyKash === 'number'
        ? this.profile.krustyKash
        : readJson<number>(DEMO_KRUSTY_KASH_KEY, 0);
    if (currentBalance < bet) {
      throw new Error('Insufficient Krusty Kash');
    }

    const pocket = Math.floor(Math.random() * 37);
    const { won, multiplier, color } = evaluateRouletteBet(req.betType, req.betNumber, pocket);
    const payout = bet * multiplier;
    const net = payout - bet;
    const nextBalance = currentBalance + net;

    writeJson(DEMO_KRUSTY_KASH_KEY, nextBalance);
    this.profile = { ...this.profile, krustyKash: nextBalance };
    sessionStorage.setItem(TAB_PROFILE_KEY, JSON.stringify(this.profile));
    if (this.localPresence) {
      this.localPresence = { ...this.localPresence, krustyKash: nextBalance };
      await this.updatePresence(this.localPresence);
    }
    this.handlers.onProfileKrustyKashUpdated?.(this.profile.id, nextBalance);
    return { pocket, color, won, multiplier, bet, payout, net, balance: nextBalance };
  }

  async grantDemoKrustyKash(amount: number): Promise<number> {
    if (!this.profile) throw new Error('Not signed in');
    const safeAmount = Math.max(1, Math.min(100, Math.floor(amount)));
    const currentBalance =
      typeof this.profile.krustyKash === 'number'
        ? this.profile.krustyKash
        : readJson<number>(DEMO_KRUSTY_KASH_KEY, 0);
    const nextBalance = currentBalance + safeAmount;
    writeJson(DEMO_KRUSTY_KASH_KEY, nextBalance);
    this.profile = { ...this.profile, krustyKash: nextBalance };
    sessionStorage.setItem(TAB_PROFILE_KEY, JSON.stringify(this.profile));
    if (this.localPresence) {
      this.localPresence = { ...this.localPresence, krustyKash: nextBalance };
      await this.updatePresence(this.localPresence);
    }
    this.handlers.onProfileKrustyKashUpdated?.(this.profile.id, nextBalance);
    return nextBalance;
  }

  async saveKrustyKashConfig(config: KrustyKashConfig): Promise<KrustyKashConfig> {
    if (!this.profile || !isAdminRole(this.profile.role)) {
      throw new Error('Only admins can update Krusty Kash configuration');
    }
    const saved = normalizeKrustyKashConfig({
      ...config,
      updatedAt: new Date().toISOString(),
    });
    writeJson(DEMO_KK_CONFIG_KEY, saved);
    this.post({ kind: 'kk_config', senderId: this.profile.id, config: saved });
    this.handlers.onKrustyKashConfigUpdated?.(saved);
    return saved;
  }
}
