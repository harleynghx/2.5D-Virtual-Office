import { createDefaultOfficeLayout } from '../data/defaultOffice';
import { MAX_FLOORS, MAX_TOTAL_TILES } from '../engine/floorUtils';
import {
  COMPANION_PET_META,
  DEFAULT_AVATAR_CONFIG,
  type AvatarConfig,
  type AvatarSkin,
  type CompanionPetConfig,
  type CompanionPetSpecies,
} from '../types/avatar';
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
import type {
  AttackPayload,
  ChatMessage,
  DamagePayload,
  DartScore,
  DuelEndPayload,
  DuelInvitePayload,
  DuelResponsePayload,
  EmotePayload,
  HealthPackPickupPayload,
  HealthPackSpawnPayload,
  PresenceState,
  RespawnPayload,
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
const DEMO_INVITE_KEY = 'vo:invite_code:v1';

const MAX_WB_STROKES = 500;
const MAX_CHAT_MESSAGES = 80;

type BroadcastBody =
  | { kind: 'presence_ping'; senderId: string; state: PresenceState }
  | { kind: 'presence_leave'; senderId: string }
  | { kind: 'walk_target'; senderId: string; payload: WalkTargetPayload }
  | { kind: 'vel_update'; senderId: string; payload: VelocityPayload }
  | { kind: 'emote'; senderId: string; payload: EmotePayload }
  | { kind: 'wb_batch'; senderId: string; payload: WhiteboardBatchPayload }
  | { kind: 'wb_clear'; senderId: string }
  | { kind: 'wb_stroke_saved'; senderId: string; stroke: WhiteboardStroke }
  | { kind: 'wb_stickies'; senderId: string; stickies: WhiteboardSticky[] }
  | { kind: 'layout'; senderId: string; layout: OfficeLayout }
  | { kind: 'desk_assign'; senderId: string; assignments: DeskAssignment[] }
  | { kind: 'desk_custom'; senderId: string; customization: DeskCustomization }
  | { kind: 'desk_custom_deleted'; senderId: string; deskId: string }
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
  | { kind: 'hp_pack_pickup'; senderId: string; payload: HealthPackPickupPayload };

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
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota/restricted errors
  }
}

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeFloorId(floorId: string | undefined | null): string {
  return typeof floorId === 'string' && floorId ? floorId : 'floor-1';
}

const VALID_PET_SPECIES = new Set<string>(Object.keys(COMPANION_PET_META));
const VALID_PET_TINT_RE = /^#[0-9a-fA-F]{6}$/;

function sanitizeCompanionPet(raw: unknown): CompanionPetConfig {
  if (!raw || typeof raw !== 'object') return { species: 'none' };
  const obj = raw as Record<string, unknown>;
  const species: CompanionPetSpecies =
    typeof obj.species === 'string' && VALID_PET_SPECIES.has(obj.species)
      ? (obj.species as CompanionPetSpecies)
      : 'none';
  if (species === 'none') return { species: 'none' };
  const trimmedName = typeof obj.name === 'string' ? obj.name.trim().slice(0, 16) : '';
  const rawTint = typeof obj.tint === 'string' ? obj.tint.trim() : '';
  const cleanTint = VALID_PET_TINT_RE.test(rawTint) ? rawTint.toLowerCase() : '';
  const pet: CompanionPetConfig = { species };
  if (trimmedName) pet.name = trimmedName;
  if (cleanTint) pet.tint = cleanTint;
  return pet;
}

function sanitizeAvatarConfig(raw: unknown): AvatarConfig {
  const obj = raw && typeof raw === 'object' ? (raw as Partial<AvatarConfig>) : {};
  return {
    ...DEFAULT_AVATAR_CONFIG,
    ...obj,
    pet: sanitizeCompanionPet(obj.pet),
  };
}

function encodeAvatarForWire(avatar: AvatarConfig): AvatarConfig {
  const { pet, ...rest } = avatar;
  const cleanPet = sanitizeCompanionPet(pet);
  if (cleanPet.species === 'none') {
    return rest;
  }
  return { ...rest, pet: cleanPet };
}

function encodePresenceForWire(state: PresenceState): PresenceState {
  return {
    ...state,
    floorId: normalizeFloorId(state.floorId),
    avatar: encodeAvatarForWire(state.avatar),
  };
}

type LanStateSnapshot = {
  layout?: OfficeLayout | null;
  deskAssignments?: DeskAssignment[] | null;
  deskCustomizations?: Record<string, DeskCustomization> | null;
  chatMessages?: ChatMessage[] | null;
  whiteboardStrokes?: WhiteboardStroke[] | null;
  whiteboardStickies?: WhiteboardSticky[] | null;
  dartScores?: DartScore[] | null;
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
  private unloadHandler: (() => void) | null = null;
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
      const parsed = JSON.parse(raw) as UserProfile;
      this.profile = { ...parsed, avatar: sanitizeAvatarConfig(parsed.avatar) };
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
      avatar: sanitizeAvatarConfig(avatar),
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
    this.profile = {
      ...this.profile,
      ...patch,
      avatar:
        patch.avatar !== undefined
          ? sanitizeAvatarConfig(patch.avatar)
          : sanitizeAvatarConfig(this.profile.avatar),
    };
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

    const cleanProfile: UserProfile = {
      ...profile,
      avatar: sanitizeAvatarConfig(profile.avatar),
    };
    this.profile = cleanProfile;
    this.localPresence = {
      ...initialPresence,
      avatar: sanitizeAvatarConfig(initialPresence.avatar),
      floorId: normalizeFloorId(initialPresence.floorId),
      lastSeen: Date.now(),
    };
    this.handlers = handlers;
    this.peers.clear();
    this.peers.set(cleanProfile.id, this.localPresence);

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
      };
    }

    if (lanState?.peers) {
      for (const [uid, st] of Object.entries(lanState.peers)) {
        if (uid !== profile.id && st) {
          this.peers.set(uid, {
            ...st,
            avatar: sanitizeAvatarConfig(st.avatar),
            floorId: normalizeFloorId(st.floorId),
            lastSeen: Date.now(),
          });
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

    if (!this.unloadHandler) {
      this.unloadHandler = () => {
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
      };
      window.addEventListener('beforeunload', this.unloadHandler);
    }

    const layout =
      lanState?.layout ?? readJson<OfficeLayout>(LAYOUT_KEY, createDefaultOfficeLayout());
    const deskAssignments = Array.isArray(lanState?.deskAssignments)
      ? lanState.deskAssignments
      : readJson<DeskAssignment[]>(DESK_ASSIGN_KEY, []);
    const deskCustomizations: Record<string, DeskCustomization> = {};
    if (lanState?.deskCustomizations && typeof lanState.deskCustomizations === 'object') {
      Object.assign(deskCustomizations, lanState.deskCustomizations);
    } else {
      const deskIds = readJson<string[]>(DESK_CUSTOM_INDEX_KEY, []);
      for (const did of deskIds) {
        const custom = readJson<DeskCustomization | null>(`desk:${did}`, null);
        if (custom) deskCustomizations[did] = custom;
      }
    }
    const assignedDeskIds = new Set(deskAssignments.map((a) => a.deskId));
    for (const did of Object.keys(deskCustomizations)) {
      if (!assignedDeskIds.has(did)) {
        delete deskCustomizations[did];
      }
    }

    const chatMessages = (
      Array.isArray(lanState?.chatMessages)
        ? lanState.chatMessages
        : readJson<ChatMessage[]>(CHAT_KEY, [])
    ).slice(-MAX_CHAT_MESSAGES);
    const whiteboardStrokes = Array.isArray(lanState?.whiteboardStrokes)
      ? lanState.whiteboardStrokes
      : readJson<WhiteboardStroke[]>(WB_STROKES_KEY, []);
    const whiteboardStickies = Array.isArray(lanState?.whiteboardStickies)
      ? lanState.whiteboardStickies
      : readJson<WhiteboardSticky[]>(WB_STICKIES_KEY, []);
    const dartScores = Array.isArray(lanState?.dartScores)
      ? lanState.dartScores
      : readJson<DartScore[]>(SCORES_KEY, []);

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
    if (this.unloadHandler) {
      window.removeEventListener('beforeunload', this.unloadHandler);
      this.unloadHandler = null;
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
    this.localPresence = null;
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
    const wireBody: BroadcastBody =
      body.kind === 'presence_ping'
        ? { ...body, state: encodePresenceForWire(body.state) }
        : body;
    const envelope: BroadcastEnvelope = {
      ...wireBody,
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
        this.peers.set(msg.senderId, {
          ...msg.state,
          avatar: sanitizeAvatarConfig(msg.state.avatar),
          floorId: normalizeFloorId(msg.state.floorId),
          lastSeen: Date.now(),
        });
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
        const floorId = normalizeFloorId(msg.payload.floorId);
        const peer = this.peers.get(msg.senderId);
        if (peer) {
          const prevFloor = normalizeFloorId(peer.floorId);
          const nextFloor = msg.payload.floorId ? floorId : prevFloor;
          this.peers.set(msg.senderId, {
            ...peer,
            floorId: nextFloor,
            lastSeen: Date.now(),
          });
          if (nextFloor !== prevFloor) {
            this.emitPresence();
          }
        }
        this.handlers.onWalkTarget?.({ ...msg.payload, floorId });
        break;
      }
      case 'vel_update': {
        // Duel velocity packets carry duelId and must never mutate office PresenceState
        const floorId = normalizeFloorId(msg.payload.floorId);
        if (!msg.payload.duelId) {
          const peer = this.peers.get(msg.senderId);
          if (peer) {
            const prevFloor = normalizeFloorId(peer.floorId);
            const nextFloor = msg.payload.floorId ? floorId : prevFloor;
            this.peers.set(msg.senderId, {
              ...peer,
              x: msg.payload.x,
              y: msg.payload.y,
              dir: msg.payload.dir,
              sittingChairId: msg.payload.sittingChairId,
              floorId: nextFloor,
              lastSeen: Date.now(),
            });
            if (nextFloor !== prevFloor) {
              this.emitPresence();
            }
          }
        }
        this.handlers.onVelocityUpdate?.(
          msg.payload.duelId ? msg.payload : { ...msg.payload, floorId }
        );
        break;
      }
      case 'emote': {
        const peer = this.peers.get(msg.payload.userId);
        if (peer) {
          this.peers.set(msg.payload.userId, {
            ...peer,
            activeEmote: msg.payload.emote,
            lastSeen: Date.now(),
          });
        }
        this.handlers.onEmote?.(msg.payload);
        break;
      }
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
      case 'desk_custom_deleted':
        this.handlers.onDeskCustomizationDeleted?.(msg.deskId);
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
      case 'damage': {
        // Duel damage packets carry duelId and must never mutate office PresenceState
        if (msg.payload.targetId && !msg.payload.duelId) {
          const peer = this.peers.get(msg.payload.targetId);
          if (peer) {
            this.peers.set(msg.payload.targetId, {
              ...peer,
              hp: msg.payload.newHp,
              isDead: msg.payload.killed,
              lastSeen: Date.now(),
            });
          }
        }
        this.handlers.onDamage?.(msg.payload);
        break;
      }
      case 'respawn': {
        // Duel respawn packets carry duelId and must never mutate office PresenceState
        if (msg.payload.userId && !msg.payload.duelId) {
          const peer = this.peers.get(msg.payload.userId);
          if (peer) {
            this.peers.set(msg.payload.userId, {
              ...peer,
              x: msg.payload.x,
              y: msg.payload.y,
              hp: msg.payload.hp,
              maxHp: msg.payload.maxHp,
              isDead: false,
              lastSeen: Date.now(),
            });
          }
        }
        this.handlers.onRespawn?.(msg.payload);
        break;
      }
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
    }
  }

  async updatePresence(state: PresenceState): Promise<void> {
    this.localPresence = {
      ...state,
      avatar: sanitizeAvatarConfig(state.avatar),
      floorId: normalizeFloorId(state.floorId),
      lastSeen: Date.now(),
    };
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
    const normalized: WalkTargetPayload = {
      ...payload,
      floorId: normalizeFloorId(payload.floorId ?? this.localPresence?.floorId),
    };
    if (this.localPresence) {
      this.localPresence.x = normalized.fromX;
      this.localPresence.y = normalized.fromY;
      this.localPresence.floorId = normalized.floorId;
    }
    this.post({ kind: 'walk_target', senderId: this.profile.id, payload: normalized });
  }

  broadcastVelocity(payload: VelocityPayload): void {
    if (!this.profile) return;
    if (payload.duelId) {
      this.post({ kind: 'vel_update', senderId: this.profile.id, payload });
      return;
    }
    const normalized: VelocityPayload = {
      ...payload,
      floorId: normalizeFloorId(payload.floorId ?? this.localPresence?.floorId),
    };
    if (this.localPresence) {
      this.localPresence.x = normalized.x;
      this.localPresence.y = normalized.y;
      this.localPresence.dir = normalized.dir;
      this.localPresence.sittingChairId = normalized.sittingChairId;
      this.localPresence.floorId = normalized.floorId;
    }
    this.post({ kind: 'vel_update', senderId: this.profile.id, payload: normalized });
  }

  broadcastEmote(payload: EmotePayload): void {
    if (!this.profile) return;
    this.post({ kind: 'emote', senderId: this.profile.id, payload });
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

  async saveLayout(layout: OfficeLayout): Promise<void> {
    if (!this.profile || !isAdminRole(this.profile.role)) {
      throw new Error('Only admins can save the global office layout');
    }
    const floorsList = layout.floors && layout.floors.length > 0 ? layout.floors : [layout];
    if (floorsList.length > MAX_FLOORS) {
      throw new Error(
        `Cannot save layout: floor count (${floorsList.length}) exceeds maximum of ${MAX_FLOORS}.`
      );
    }
    const totalTiles = floorsList.reduce((sum, f) => sum + f.width * f.height, 0);
    if (totalTiles > MAX_TOTAL_TILES) {
      throw new Error(
        `Cannot save layout: total tile count (${totalTiles.toLocaleString()}) exceeds maximum of ${MAX_TOTAL_TILES.toLocaleString()}.`
      );
    }
    writeJson(LAYOUT_KEY, layout);
    this.post({ kind: 'layout', senderId: this.profile.id, layout });
    this.handlers.onLayoutUpdated?.(layout);
  }

  async resetLayout(defaultLayout: OfficeLayout): Promise<void> {
    await this.saveLayout(defaultLayout);
  }

  private removeDeskCustomizationLocal(deskId: string): void {
    try {
      localStorage.removeItem(`desk:${deskId}`);
    } catch {
      // ignore storage errors
    }
    const index = readJson<string[]>(DESK_CUSTOM_INDEX_KEY, []).filter((id) => id !== deskId);
    writeJson(DESK_CUSTOM_INDEX_KEY, index);
    if (this.profile) {
      this.post({ kind: 'desk_custom_deleted', senderId: this.profile.id, deskId });
    }
    this.handlers.onDeskCustomizationDeleted?.(deskId);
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
    const prevOwnDesks = existing.filter((a) => a.userId === userId && a.deskId !== deskId);
    const filtered = existing.filter((a) => a.userId !== userId && a.deskId !== deskId);
    const next: DeskAssignment[] = [
      ...filtered,
      { deskId, userId, ownerName, claimedAt: new Date().toISOString() },
    ];
    writeJson(DESK_ASSIGN_KEY, next);
    for (const prev of prevOwnDesks) {
      this.removeDeskCustomizationLocal(prev.deskId);
    }
    if (this.profile) {
      this.post({ kind: 'desk_assign', senderId: this.profile.id, assignments: next });
    }
    this.handlers.onDeskAssignmentsUpdated?.(next);
    return next;
  }

  async unclaimDesk(deskId: string): Promise<DeskAssignment[]> {
    if (!this.profile) throw new Error('Not signed in');
    const existing = readJson<DeskAssignment[]>(DESK_ASSIGN_KEY, []);
    const target = existing.find((a) => a.deskId === deskId);
    if (target && target.userId !== this.profile.id && !isAdminRole(this.profile.role)) {
      throw new Error('Only the desk owner or an admin can unclaim this desk');
    }
    const next = existing.filter((a) => a.deskId !== deskId);
    writeJson(DESK_ASSIGN_KEY, next);
    this.removeDeskCustomizationLocal(deskId);
    this.post({ kind: 'desk_assign', senderId: this.profile.id, assignments: next });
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

  async listProfiles(): Promise<UserProfile[]> {
    const out: UserProfile[] = [];
    for (const p of this.peers.values()) {
      out.push({
        id: p.userId,
        displayName: p.displayName,
        roleTitle: p.roleTitle,
        role: p.role,
        avatar: p.avatar,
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
}
