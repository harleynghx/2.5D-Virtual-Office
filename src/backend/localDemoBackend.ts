import { createDefaultOfficeLayout } from '../data/defaultOffice';
import type { AvatarConfig } from '../types/avatar';
import type {
  AuthCredentials,
  OfficeBackend,
  OfficeEventHandlers,
  OfficeSnapshot,
  UserProfile,
} from '../types/backend';
import type {
  DeskAssignment,
  DeskCustomization,
  OfficeLayout,
} from '../types/office';
import type {
  ChatMessage,
  DartScore,
  EmotePayload,
  PresenceState,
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

const MAX_WB_STROKES = 500;
const MAX_CHAT_MESSAGES = 120;

type BroadcastEnvelope =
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
  | { kind: 'chat'; senderId: string; message: ChatMessage }
  | { kind: 'dart_scores'; senderId: string; scores: DartScore[] }
  | {
      kind: 'jukebox';
      senderId: string;
      state: { playing: boolean; trackIndex: number; updatedBy: string };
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

export class LocalDemoBackend implements OfficeBackend {
  readonly mode = 'demo' as const;

  private channel: BroadcastChannel | null = null;
  private profile: UserProfile | null = null;
  private localPresence: PresenceState | null = null;
  private peers = new Map<string, PresenceState>();
  private handlers: OfficeEventHandlers = {};
  private heartbeatTimer: number | null = null;
  private pruneTimer: number | null = null;
  private unloadBound = false;

  async restoreSession(): Promise<UserProfile | null> {
    try {
      const raw = sessionStorage.getItem(TAB_PROFILE_KEY);
      if (!raw) return null;
      this.profile = JSON.parse(raw) as UserProfile;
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
      role: 'admin', // Demo starts with admin enabled so user can test everything immediately
      avatar,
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

  async setDemoRole(role: 'admin' | 'member'): Promise<UserProfile> {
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
    await this.disconnect();
    this.profile = profile;
    this.localPresence = { ...initialPresence, lastSeen: Date.now() };
    this.handlers = handlers;
    this.peers.clear();
    this.peers.set(profile.id, this.localPresence);

    this.channel = new BroadcastChannel(CHANNEL_NAME);
    this.channel.onmessage = (ev: MessageEvent<BroadcastEnvelope>) => {
      this.handleMessage(ev.data);
    };

    // Announce immediately + request peers
    this.post({
      kind: 'presence_ping',
      senderId: profile.id,
      state: this.localPresence,
    });

    this.heartbeatTimer = window.setInterval(() => {
      if (!this.localPresence || !this.profile) return;
      this.localPresence.lastSeen = Date.now();
      this.post({
        kind: 'presence_ping',
        senderId: this.profile.id,
        state: this.localPresence,
      });
    }, 3000);

    this.pruneTimer = window.setInterval(() => {
      const now = Date.now();
      let changed = false;
      for (const [uid, p] of this.peers.entries()) {
        if (uid === this.profile?.id) continue;
        if (now - p.lastSeen > 9500) {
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
        if (this.profile && this.channel) {
          this.post({ kind: 'presence_leave', senderId: this.profile.id });
        }
      });
    }

    const layout = readJson<OfficeLayout>(LAYOUT_KEY, createDefaultOfficeLayout());
    const deskAssignments = readJson<DeskAssignment[]>(DESK_ASSIGN_KEY, []);
    const deskIds = readJson<string[]>(DESK_CUSTOM_INDEX_KEY, []);
    const deskCustomizations: Record<string, DeskCustomization> = {};
    for (const did of deskIds) {
      const custom = readJson<DeskCustomization | null>(`desk:${did}`, null);
      if (custom) deskCustomizations[did] = custom;
    }

    const chatMessages = readJson<ChatMessage[]>(CHAT_KEY, []);
    const whiteboardStrokes = readJson<WhiteboardStroke[]>(WB_STROKES_KEY, []);
    const whiteboardStickies = readJson<WhiteboardSticky[]>(WB_STICKIES_KEY, []);
    const dartScores = readJson<DartScore[]>(SCORES_KEY, []);

    this.emitPresence();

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

  async disconnect(): Promise<void> {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.pruneTimer !== null) {
      window.clearInterval(this.pruneTimer);
      this.pruneTimer = null;
    }
    if (this.channel && this.profile) {
      this.post({ kind: 'presence_leave', senderId: this.profile.id });
      this.channel.close();
      this.channel = null;
    }
    this.peers.clear();
  }

  private post(msg: BroadcastEnvelope): void {
    this.channel?.postMessage(msg);
  }

  private emitPresence(): void {
    const out: Record<string, PresenceState> = {};
    for (const [id, state] of this.peers.entries()) {
      out[id] = state;
    }
    this.handlers.onPresenceSync?.(out);
  }

  private handleMessage(msg: BroadcastEnvelope): void {
    if (!msg || msg.senderId === this.profile?.id) return;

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
      case 'walk_target':
        this.handlers.onWalkTarget?.(msg.payload);
        break;
      case 'vel_update':
        this.handlers.onVelocityUpdate?.(msg.payload);
        break;
      case 'emote':
        this.handlers.onEmote?.(msg.payload);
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
      case 'dart_scores':
        this.handlers.onDartScoresUpdated?.(msg.scores);
        break;
      case 'jukebox':
        this.handlers.onJukeboxState?.(msg.state);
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
      this.localPresence.sittingChairId = payload.sittingChairId;
    }
    this.post({ kind: 'vel_update', senderId: this.profile.id, payload });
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

  async saveLayout(layout: OfficeLayout): Promise<void> {
    if (this.profile?.role !== 'admin') {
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
    writeJson(WB_STROKES_KEY, []);
    if (this.profile) {
      this.post({ kind: 'wb_clear', senderId: this.profile.id });
    }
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
}
