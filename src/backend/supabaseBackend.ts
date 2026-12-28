import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import { createDefaultOfficeLayout } from '../data/defaultOffice';
import { MAX_FLOORS, MAX_TOTAL_TILES } from '../engine/floorUtils';
import {
  COMPANION_PET_META,
  DEFAULT_AVATAR_CONFIG,
  type AvatarConfig,
  type AvatarSkin,
  type CompanionPetConfig,
  type CompanionPetSpecies,
  type Direction,
  type EmoteId,
  type HeldItem,
  type UserStatus,
} from '../types/avatar';
import type {
  AuthCredentials,
  ConnectionStatus,
  OfficeBackend,
  OfficeEventHandlers,
  OfficeSnapshot,
  UserProfile,
  UserRole,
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

interface DbProfileRow {
  id: string;
  display_name: string;
  role_title: string;
  role: UserRole;
  avatar: AvatarConfig;
}

function mapProfileRow(row: DbProfileRow): UserProfile {
  return {
    id: row.id,
    displayName: row.display_name,
    roleTitle: row.role_title,
    role: row.role,
    avatar: sanitizeAvatarConfig(row.avatar),
  };
}

// Strictly 8 top-level keys (Supabase Presence limit is 10): u, n, rt, r, av, st, p, t
interface CompactPresenceWire {
  u: string;
  n: string;
  rt: string;
  r: UserRole;
  av: AvatarConfig;
  st: {
    s: UserStatus;
    c: string;
    h: HeldItem;
    e: EmoteId | null;
    hp?: number;
    dead?: boolean;
  };
  p: {
    x: number;
    y: number;
    d: Direction;
    ch: string | null;
    fl?: string;
  };
  t: number;
}

function encodePresenceWire(state: PresenceState): CompactPresenceWire {
  return {
    u: state.userId,
    n: state.displayName,
    rt: state.roleTitle,
    r: state.role,
    av: encodeAvatarForWire(state.avatar),
    st: {
      s: state.status,
      c: state.customStatus,
      h: state.heldItem,
      e: state.activeEmote,
      hp: state.hp ?? 100,
      dead: state.isDead ?? false,
    },
    p: {
      x: Math.round(state.x),
      y: Math.round(state.y),
      d: state.dir,
      ch: state.sittingChairId,
      ...(state.floorId && state.floorId !== 'floor-1' ? { fl: state.floorId } : {}),
    },
    t: state.lastSeen,
  };
}

function decodePresenceWire(raw: unknown): PresenceState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  if (typeof obj.u === 'string') {
    const st = (obj.st && typeof obj.st === 'object' ? obj.st : {}) as Record<string, unknown>;
    const p = (obj.p && typeof obj.p === 'object' ? obj.p : {}) as Record<string, unknown>;
    return {
      userId: obj.u,
      displayName: typeof obj.n === 'string' ? obj.n : 'Teammate',
      roleTitle: typeof obj.rt === 'string' ? obj.rt : 'Team Member',
      role: (obj.r as UserRole) ?? 'member',
      avatar: sanitizeAvatarConfig(obj.av),
      status: (st.s as UserStatus) ?? 'working',
      customStatus: typeof st.c === 'string' ? st.c : '',
      heldItem: (st.h as HeldItem) ?? 'none',
      activeEmote: (st.e as EmoteId | null) ?? null,
      hp: typeof st.hp === 'number' ? st.hp : 100,
      maxHp: 100,
      isDead: typeof st.dead === 'boolean' ? st.dead : false,
      x: typeof p.x === 'number' ? p.x : 0,
      y: typeof p.y === 'number' ? p.y : 0,
      dir: (p.d as Direction) ?? 'down',
      sittingChairId: typeof p.ch === 'string' ? p.ch : null,
      floorId: typeof p.fl === 'string' && p.fl ? p.fl : 'floor-1',
      lastSeen: typeof obj.t === 'number' ? obj.t : Date.now(),
    };
  }

  if (typeof obj.userId === 'string') {
    return {
      userId: obj.userId,
      displayName: typeof obj.displayName === 'string' ? obj.displayName : 'Teammate',
      roleTitle: typeof obj.roleTitle === 'string' ? obj.roleTitle : 'Team Member',
      role: (obj.role as UserRole) ?? 'member',
      avatar: sanitizeAvatarConfig(obj.avatar),
      status: (obj.status as UserStatus) ?? 'working',
      customStatus: typeof obj.customStatus === 'string' ? obj.customStatus : '',
      heldItem: (obj.heldItem as HeldItem) ?? 'none',
      activeEmote: (obj.activeEmote as EmoteId | null) ?? null,
      hp: typeof obj.hp === 'number' ? obj.hp : 100,
      maxHp: typeof obj.maxHp === 'number' ? obj.maxHp : 100,
      isDead: typeof obj.isDead === 'boolean' ? obj.isDead : false,
      x: typeof obj.x === 'number' ? obj.x : 0,
      y: typeof obj.y === 'number' ? obj.y : 0,
      dir: (obj.dir as Direction) ?? 'down',
      sittingChairId: typeof obj.sittingChairId === 'string' ? obj.sittingChairId : null,
      floorId: typeof obj.floorId === 'string' && obj.floorId ? obj.floorId : 'floor-1',
      lastSeen: typeof obj.lastSeen === 'number' ? obj.lastSeen : Date.now(),
    };
  }

  return null;
}

export class SupabaseBackend implements OfficeBackend {
  readonly mode = 'supabase' as const;
  private client: SupabaseClient;
  private channel: RealtimeChannel | null = null;
  private profile: UserProfile | null = null;
  private handlers: OfficeEventHandlers = {};
  private latestPresence: PresenceState | null = null;
  private activePeers = new Map<string, PresenceState>();
  private lastKnownPeers = new Map<string, PresenceState>();
  private leaveTimers = new Map<string, number>();
  private keepaliveTimer: number | null = null;
  private lifecycleCleanup: (() => void) | null = null;
  private authUnsubscribe: (() => void) | null = null;

  // Presence coalescing & rate-limiting
  private lastTrackAt = 0;
  private trackFlushTimer: number | null = null;
  private trackDirty = false;
  private readonly MIN_TRACK_INTERVAL_MS = 2500;

  // Reconnection & channel lifecycle
  private connectionStatus: ConnectionStatus = 'connected';
  private connectionToken = 0;
  private channelGen = 0;
  private reconnectTimer: number | null = null;
  private reconnectAttempt = 0;
  private isReconnecting = false;
  private rebuildPromise: Promise<void> | null = null;
  private pendingManualRebuild = false;
  private intentionalDisconnect = false;
  private hasSubscribedOnce = false;
  private knownCustomDeskIds = new Set<string>();
  private localSentChatIds = new Set<string>();
  private localSentStrokeIds = new Set<string>();

  constructor(url: string, anonKey: string) {
    this.client = createClient(url, anonKey, {
      realtime: {
        worker: typeof Worker !== 'undefined',
        heartbeatIntervalMs: 15000,
        timeout: 15000,
        reconnectAfterMs: (tries: number) =>
          [1000, 2000, 4000, 8000, 10000][Math.min(tries - 1, 4)],
        heartbeatCallback: (status) => {
          this.handleHeartbeatStatus(status);
        },
        params: {
          eventsPerSecond: 20,
        },
      },
    });
  }

  private isChannelJoined(): boolean {
    return this.channel?.state === 'joined';
  }

  private setConnectionStatus(next: ConnectionStatus): void {
    if (this.connectionStatus === next) return;
    this.connectionStatus = next;
    this.handlers.onConnectionStatusChange?.(next);
  }

  private handleHeartbeatStatus(status: string): void {
    if (!this.profile || this.intentionalDisconnect) return;
    if (status === 'timeout' || status === 'disconnected') {
      this.setConnectionStatus(navigator.onLine ? 'reconnecting' : 'offline');
      this.scheduleReconnect(1000);
    } else if (status === 'ok' && this.isChannelJoined()) {
      this.setConnectionStatus('connected');
    }
  }

  private async trackNow(): Promise<void> {
    if (!this.latestPresence || !this.channel || !this.isChannelJoined()) {
      this.trackDirty = true;
      return;
    }
    if (this.trackFlushTimer !== null) {
      window.clearTimeout(this.trackFlushTimer);
      this.trackFlushTimer = null;
    }
    this.trackDirty = false;
    this.lastTrackAt = Date.now();
    try {
      await this.channel.track(
        encodePresenceWire({ ...this.latestPresence, lastSeen: this.lastTrackAt })
      );
    } catch {
      this.trackDirty = true;
    }
  }

  private scheduleTrack(forceImmediate = false): void {
    if (!this.latestPresence) return;
    if (!this.isChannelJoined()) {
      this.trackDirty = true;
      if (!this.intentionalDisconnect && navigator.onLine) {
        this.scheduleReconnect(800);
      }
      return;
    }
    const elapsed = Date.now() - this.lastTrackAt;
    if (forceImmediate || elapsed >= this.MIN_TRACK_INTERVAL_MS) {
      void this.trackNow();
      return;
    }
    this.trackDirty = true;
    if (this.trackFlushTimer === null) {
      this.trackFlushTimer = window.setTimeout(() => {
        this.trackFlushTimer = null;
        if (this.trackDirty) void this.trackNow();
      }, this.MIN_TRACK_INTERVAL_MS - elapsed);
    }
  }

  private sendBroadcast(event: string, payload: unknown): void {
    if (!this.channel || !this.isChannelJoined()) {
      if (!this.intentionalDisconnect && this.profile && navigator.onLine && !this.isReconnecting) {
        this.scheduleReconnect(500);
      }
      return;
    }
    void this.channel
      .send({
        type: 'broadcast',
        event,
        payload,
      })
      .catch(() => {});
  }

  private scheduleReconnect(explicitDelayMs?: number): void {
    if (this.intentionalDisconnect || !this.profile || this.isReconnecting) return;
    if (this.reconnectTimer !== null) return;
    if (!navigator.onLine) {
      this.setConnectionStatus('offline');
      return;
    }
    this.setConnectionStatus('reconnecting');
    const base =
      explicitDelayMs ?? Math.min(15000, 1500 * Math.pow(1.6, this.reconnectAttempt));
    const jitter = Math.floor(Math.random() * 400);
    this.reconnectAttempt = Math.min(this.reconnectAttempt + 1, 8);
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      void this.rebuildChannel(false);
    }, base + jitter);
  }

  private clearTimersAndListeners(): void {
    if (this.keepaliveTimer !== null) {
      window.clearInterval(this.keepaliveTimer);
      this.keepaliveTimer = null;
    }
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.trackFlushTimer !== null) {
      window.clearTimeout(this.trackFlushTimer);
      this.trackFlushTimer = null;
    }
    this.trackDirty = false;
    if (this.authUnsubscribe) {
      this.authUnsubscribe();
      this.authUnsubscribe = null;
    }
    if (this.lifecycleCleanup) {
      this.lifecycleCleanup();
      this.lifecycleCleanup = null;
    }
    for (const tid of this.leaveTimers.values()) {
      window.clearTimeout(tid);
    }
    this.leaveTimers.clear();
  }

  private async teardownChannel(ch: RealtimeChannel): Promise<void> {
    if (this.profile && ch.state === 'joined') {
      try {
        await ch.send({
          type: 'broadcast',
          event: 'explicit_leave',
          payload: { userId: this.profile.id },
        });
        await ch.untrack();
      } catch {
        // Ignore teardown transport errors
      }
    }
    try {
      await Promise.race([
        this.client.removeChannel(ch).catch(() => {}),
        new Promise<void>((r) => window.setTimeout(r, 1500)),
      ]);
    } catch {
      // Ignore teardown transport errors
    }
  }

  private async rebuildChannel(manual: boolean): Promise<void> {
    if (this.intentionalDisconnect || !this.profile) return;
    if (this.rebuildPromise) {
      if (manual) {
        this.pendingManualRebuild = true;
      }
      return this.rebuildPromise;
    }

    const myToken = this.connectionToken;
    const run = this.runRebuildChannel(myToken);
    this.rebuildPromise = run;
    try {
      await run;
    } finally {
      if (this.rebuildPromise === run) {
        this.rebuildPromise = null;
      }
    }

    const shouldRetryManual = this.pendingManualRebuild;
    this.pendingManualRebuild = false;
    if (
      shouldRetryManual &&
      myToken === this.connectionToken &&
      !this.intentionalDisconnect &&
      this.profile &&
      !this.isChannelJoined()
    ) {
      await this.rebuildChannel(true);
    }
  }

  private async runRebuildChannel(myToken: number): Promise<void> {
    if (myToken !== this.connectionToken || this.intentionalDisconnect || !this.profile) return;
    this.isReconnecting = true;
    this.setConnectionStatus(navigator.onLine ? 'reconnecting' : 'offline');

    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.trackFlushTimer !== null) {
      window.clearTimeout(this.trackFlushTimer);
      this.trackFlushTimer = null;
    }

    try {
      try {
        const { data: sessionData } = await this.client.auth.getSession();
        let session = sessionData.session;
        if (session?.expires_at && session.expires_at * 1000 - Date.now() < 120_000) {
          const { data: refreshed } = await this.client.auth.refreshSession();
          if (refreshed.session) session = refreshed.session;
        }
        if (session?.access_token) {
          await this.client.realtime.setAuth(session.access_token);
        }
      } catch {
        // Proceed to rebuild channel even if auth refresh threw transiently
      }

      if (myToken !== this.connectionToken || this.intentionalDisconnect || !this.profile) {
        return;
      }

      const old = this.channel;
      this.channel = null;
      this.channelGen++;
      if (old) {
        await Promise.race([
          this.client.removeChannel(old).catch(() => {}),
          new Promise<void>((r) => window.setTimeout(r, 1500)),
        ]);
      }

      if (myToken !== this.connectionToken || this.intentionalDisconnect || !this.profile) {
        return;
      }

      if (!this.client.realtime.isConnected()) {
        this.client.realtime.connect();
      }

      await this.attachAndSubscribeChannel(true, myToken);
    } finally {
      this.isReconnecting = false;
    }

    if (
      myToken === this.connectionToken &&
      !this.isChannelJoined() &&
      !this.intentionalDisconnect &&
      this.profile
    ) {
      this.scheduleReconnect();
    }
  }

  async restoreSession(): Promise<UserProfile | null> {
    const { data: sessionData } = await this.client.auth.getSession();
    const user = sessionData.session?.user;
    if (!user) return null;

    const { data, error } = await this.client
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .maybeSingle();

    if (error) return null;

    if (!data) {
      const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
      const rawName =
        (typeof meta.user_name === 'string' && meta.user_name) ||
        (typeof meta.preferred_username === 'string' && meta.preferred_username) ||
        (typeof meta.full_name === 'string' && meta.full_name) ||
        (typeof meta.name === 'string' && meta.name) ||
        user.email?.split('@')[0] ||
        'Teammate';

      const { data: created, error: rpcErr } = await this.client.rpc(
        'create_profile_with_invite',
        {
          p_display_name: rawName.slice(0, 32),
          p_role_title: 'Team Member',
          p_avatar: DEFAULT_AVATAR_CONFIG,
          p_invite_code: null,
        }
      );
      if (rpcErr || !created) return null;
      this.profile = mapProfileRow(created as DbProfileRow);
      return this.profile;
    }

    this.profile = mapProfileRow(data as DbProfileRow);
    return this.profile;
  }

  async signInDemo(
    _displayName: string,
    _roleTitle: string,
    _avatar: AvatarConfig
  ): Promise<UserProfile> {
    throw new Error('Use LocalDemoBackend for guest demo login');
  }

  async signInWithEmail(email: string, password: string): Promise<UserProfile> {
    const { data, error } = await this.client.auth.signInWithPassword({
      email,
      password,
    });
    if (error || !data.user) {
      throw new Error(error?.message ?? 'Sign-in failed');
    }

    const { data: profileRow, error: profileErr } = await this.client
      .from('profiles')
      .select('*')
      .eq('id', data.user.id)
      .maybeSingle();

    if (profileErr) throw new Error(profileErr.message);

    if (!profileRow) {
      const { data: created, error: rpcErr } = await this.client.rpc(
        'create_profile_with_invite',
        {
          p_display_name: email.split('@')[0] || 'Teammate',
          p_role_title: 'Team Member',
          p_avatar: DEFAULT_AVATAR_CONFIG,
          p_invite_code: null,
        }
      );
      if (rpcErr || !created) {
        throw new Error(rpcErr?.message ?? 'Could not initialize profile');
      }
      this.profile = mapProfileRow(created as DbProfileRow);
      return this.profile;
    }

    this.profile = mapProfileRow(profileRow as DbProfileRow);
    return this.profile;
  }

  async signUpWithEmail(creds: AuthCredentials): Promise<UserProfile> {
    const { data, error } = await this.client.auth.signUp({
      email: creds.email,
      password: creds.password,
    });
    if (error || !data.user) {
      throw new Error(error?.message ?? 'Sign-up failed');
    }
    if (!data.session) {
      throw new Error(
        'Account created! Check your email to confirm your address, then sign in.'
      );
    }

    const { data: created, error: rpcErr } = await this.client.rpc(
      'create_profile_with_invite',
      {
        p_display_name: creds.displayName || creds.email.split('@')[0] || 'Teammate',
        p_role_title: creds.roleTitle || 'Team Member',
        p_avatar: creds.avatar ?? DEFAULT_AVATAR_CONFIG,
        p_invite_code: creds.inviteCode?.trim() || null,
      }
    );

    if (rpcErr || !created) {
      await this.client.auth.signOut();
      throw new Error(rpcErr?.message ?? 'Invite verification or profile setup failed');
    }

    this.profile = mapProfileRow(created as DbProfileRow);
    return this.profile;
  }

  async signInWithGitHub(): Promise<void> {
    const { error } = await this.client.auth.signInWithOAuth({
      provider: 'github',
      options: {
        redirectTo: window.location.origin,
      },
    });
    if (error) {
      throw new Error(error.message);
    }
  }

  async signInWithGoogle(): Promise<void> {
    const { error } = await this.client.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
        queryParams: {
          prompt: 'select_account',
        },
      },
    });
    if (error) {
      throw new Error(error.message);
    }
  }

  async signOut(): Promise<void> {
    await this.disconnect();
    await this.client.auth.signOut();
    this.profile = null;
  }

  async updateProfile(
    patch: Partial<Pick<UserProfile, 'displayName' | 'roleTitle' | 'avatar'>>
  ): Promise<UserProfile> {
    if (!this.profile) throw new Error('Not signed in');
    const updateBody: Record<string, unknown> = {};
    if (patch.displayName !== undefined) updateBody.display_name = patch.displayName;
    if (patch.roleTitle !== undefined) updateBody.role_title = patch.roleTitle;
    if (patch.avatar !== undefined) updateBody.avatar = sanitizeAvatarConfig(patch.avatar);

    const { data, error } = await this.client
      .from('profiles')
      .update(updateBody)
      .eq('id', this.profile.id)
      .select('*')
      .single();

    if (error || !data) throw new Error(error?.message ?? 'Profile update failed');
    this.profile = mapProfileRow(data as DbProfileRow);
    return this.profile;
  }

  private emitActivePeers(): void {
    const out: Record<string, PresenceState> = {};
    for (const [uid, st] of this.activePeers.entries()) {
      out[uid] = st;
    }
    this.handlers.onPresenceSync?.(out);
  }

  private touchPeerFromBroadcast(userId: string, patch?: Partial<PresenceState>): void {
    if (!userId || userId === this.profile?.id) return;
    const pendingLeave = this.leaveTimers.get(userId);
    if (pendingLeave !== undefined) {
      window.clearTimeout(pendingLeave);
      this.leaveTimers.delete(userId);
    }

    const base = this.activePeers.get(userId) ?? this.lastKnownPeers.get(userId);
    if (!base) return;

    const updated: PresenceState = {
      ...base,
      ...(patch ?? {}),
      lastSeen: Date.now(),
    };
    const prevFloorId = base.floorId ?? 'floor-1';
    const nextFloorId = updated.floorId ?? 'floor-1';
    const floorChanged = nextFloorId !== prevFloorId;
    const wasMissing = !this.activePeers.has(userId);
    this.lastKnownPeers.set(userId, updated);
    this.activePeers.set(userId, updated);
    if (wasMissing || floorChanged) {
      this.emitActivePeers();
    }
  }

  private async fetchSnapshotWithStatus(): Promise<{
    snapshot: OfficeSnapshot;
    ok: {
      layout: boolean;
      assignments: boolean;
      customizations: boolean;
      chat: boolean;
      strokes: boolean;
      stickies: boolean;
      scores: boolean;
    };
  }> {
    const [
      layoutRes,
      assignRes,
      customRes,
      chatRes,
      strokesRes,
      stickiesRes,
      scoresRes,
    ] = await Promise.all([
      this.client.from('office_layouts').select('layout').eq('id', 'main').maybeSingle(),
      this.client.from('desk_assignments').select('*'),
      this.client.from('desk_customizations').select('*'),
      this.client
        .from('chat_messages')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(80),
      this.client
        .from('whiteboard_strokes')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(500),
      this.client.from('whiteboard_stickies').select('*'),
      this.client
        .from('dart_scores')
        .select('*')
        .order('score', { ascending: false })
        .limit(15),
    ]);

    const layout =
      (layoutRes.data?.layout as OfficeLayout | undefined) ?? createDefaultOfficeLayout();

    const deskAssignments: DeskAssignment[] = (assignRes.data ?? []).map((r) => ({
      deskId: r.desk_id,
      userId: r.user_id,
      ownerName: r.owner_name,
      claimedAt: r.claimed_at,
    }));

    const deskCustomizations: Record<string, DeskCustomization> = {};
    for (const r of customRes.data ?? []) {
      deskCustomizations[r.desk_id] = {
        ...(r.config as DeskCustomization),
        deskId: r.desk_id,
        ownerId: r.owner_id,
        updatedAt: r.updated_at,
      };
    }

    const chatMessages: ChatMessage[] = (chatRes.data ?? [])
      .map((r) => ({
        id: r.id,
        userId: r.user_id,
        authorName: r.author_name,
        authorColor: r.author_color,
        text: r.text,
        createdAt: r.created_at,
      }))
      .reverse();

    const whiteboardStrokes: WhiteboardStroke[] = (strokesRes.data ?? [])
      .map((r) => ({
        id: r.id,
        userId: r.user_id,
        color: r.color,
        width: r.width,
        points: r.points,
        createdAt: r.created_at,
      }))
      .reverse();

    const whiteboardStickies: WhiteboardSticky[] = (stickiesRes.data ?? []).map((r) => ({
      id: r.id,
      userId: r.user_id,
      authorName: r.author_name,
      text: r.text,
      color: r.color,
      x: r.x,
      y: r.y,
      updatedAt: r.updated_at,
    }));

    const dartScores: DartScore[] = (scoresRes.data ?? []).map((r) => ({
      id: r.id,
      userId: r.user_id,
      playerName: r.player_name,
      score: r.score,
      createdAt: r.created_at,
    }));

    return {
      snapshot: {
        layout,
        deskAssignments,
        deskCustomizations,
        chatMessages,
        whiteboardStrokes,
        whiteboardStickies,
        dartScores,
      },
      ok: {
        layout: !layoutRes.error && Boolean(layoutRes.data?.layout),
        assignments: !assignRes.error && Array.isArray(assignRes.data),
        customizations: !customRes.error && Array.isArray(customRes.data),
        chat: !chatRes.error && Array.isArray(chatRes.data),
        strokes: !strokesRes.error && Array.isArray(strokesRes.data),
        stickies: !stickiesRes.error && Array.isArray(stickiesRes.data),
        scores: !scoresRes.error && Array.isArray(scoresRes.data),
      },
    };
  }

  private async fetchSnapshot(): Promise<OfficeSnapshot> {
    const { snapshot, ok } = await this.fetchSnapshotWithStatus();
    if (ok.customizations) {
      this.knownCustomDeskIds = new Set(Object.keys(snapshot.deskCustomizations));
    }
    return snapshot;
  }

  private async resyncColdState(): Promise<void> {
    if (this.intentionalDisconnect || !this.profile) return;
    const myToken = this.connectionToken;
    try {
      const { snapshot: snap, ok } = await this.fetchSnapshotWithStatus();
      if (myToken !== this.connectionToken || this.intentionalDisconnect) return;
      if (ok.layout) {
        this.handlers.onLayoutUpdated?.(snap.layout);
      }
      if (ok.assignments) {
        this.handlers.onDeskAssignmentsUpdated?.(snap.deskAssignments);
      }
      if (ok.customizations) {
        const nextIds = new Set(Object.keys(snap.deskCustomizations));
        for (const oldId of Array.from(this.knownCustomDeskIds)) {
          if (!nextIds.has(oldId)) {
            this.handlers.onDeskCustomizationDeleted?.(oldId);
          }
        }
        this.knownCustomDeskIds = nextIds;
        for (const custom of Object.values(snap.deskCustomizations)) {
          this.handlers.onDeskCustomizationUpdated?.(custom);
        }
      }
      if (ok.chat) {
        this.handlers.onChatHistorySync?.(snap.chatMessages);
      }
      if (ok.strokes) {
        this.handlers.onWhiteboardCleared?.();
        for (const stroke of snap.whiteboardStrokes) {
          this.handlers.onWhiteboardStrokeSaved?.(stroke);
        }
      }
      if (ok.stickies) {
        this.handlers.onWhiteboardStickiesUpdated?.(snap.whiteboardStickies);
      }
      if (ok.scores) {
        this.handlers.onDartScoresUpdated?.(snap.dartScores);
      }
    } catch {
      // Ignore transient cold-state resync errors
    }
  }

  private async attachAndSubscribeChannel(
    waitForFirstSubscribe: boolean,
    expectedToken?: number
  ): Promise<void> {
    const profile = this.profile;
    if (!profile) return;
    if (expectedToken !== undefined && expectedToken !== this.connectionToken) return;

    const myGen = ++this.channelGen;
    const ch = this.client.channel('office:main', {
      config: {
        presence: { key: profile.id },
        broadcast: { self: false },
      },
    });
    this.channel = ch;

    const isStale = () =>
      myGen !== this.channelGen ||
      this.intentionalDisconnect ||
      (expectedToken !== undefined && expectedToken !== this.connectionToken);

    ch
      .on('system', {}, (payload: { status?: string; extension?: string; message?: string }) => {
        if (isStale()) return;
        if (payload?.status === 'error' && payload?.extension === 'system') {
          console.warn('[Realtime system error]', payload.message);
          const msg = (payload.message ?? '').toLowerCase();
          const delay = msg.includes('rate limit') || msg.includes('presence') ? 5000 : 1500;
          this.setConnectionStatus(navigator.onLine ? 'reconnecting' : 'offline');
          this.scheduleReconnect(delay);
        }
      })
      .on('presence', { event: 'sync' }, () => {
        if (isStale() || !this.channel) return;
        const raw = this.channel.presenceState<Record<string, unknown>>();
        const presentIds = new Set<string>();

        for (const [key, list] of Object.entries(raw)) {
          if (list && list.length > 0) {
            const decoded = decodePresenceWire(list[list.length - 1]);
            if (!decoded) continue;
            presentIds.add(key);
            const timer = this.leaveTimers.get(key);
            if (timer !== undefined) {
              window.clearTimeout(timer);
              this.leaveTimers.delete(key);
            }
            this.activePeers.set(key, decoded);
            this.lastKnownPeers.set(key, decoded);
          }
        }

        // Grace window (8s) prevents flickering/vanishing on tab throttle or WS reconnects
        for (const uid of this.activePeers.keys()) {
          if (uid === this.profile?.id || presentIds.has(uid)) continue;
          if (!this.leaveTimers.has(uid)) {
            const tid = window.setTimeout(() => {
              this.leaveTimers.delete(uid);
              if (this.activePeers.delete(uid)) {
                this.emitActivePeers();
              }
            }, 8000);
            this.leaveTimers.set(uid, tid);
          }
        }

        this.emitActivePeers();
      })
      .on('broadcast', { event: 'explicit_leave' }, ({ payload }) => {
        if (isStale()) return;
        const p = payload as { userId?: string } | null;
        if (!p?.userId) return;
        const timer = this.leaveTimers.get(p.userId);
        if (timer !== undefined) {
          window.clearTimeout(timer);
          this.leaveTimers.delete(p.userId);
        }
        if (this.activePeers.delete(p.userId)) {
          this.emitActivePeers();
        }
      })
      .on('broadcast', { event: 'walk_target' }, ({ payload }) => {
        if (isStale()) return;
        const wt = payload as WalkTargetPayload;
        this.touchPeerFromBroadcast(
          wt.userId,
          wt.floorId ? { floorId: wt.floorId } : undefined
        );
        this.handlers.onWalkTarget?.(wt);
      })
      .on('broadcast', { event: 'vel_update' }, ({ payload }) => {
        if (isStale()) return;
        const vel = payload as VelocityPayload;
        if (!vel.duelId) {
          this.touchPeerFromBroadcast(vel.userId, {
            x: vel.x,
            y: vel.y,
            dir: vel.dir,
            sittingChairId: vel.sittingChairId,
            ...(vel.floorId ? { floorId: vel.floorId } : {}),
          });
        }
        this.handlers.onVelocityUpdate?.(vel);
      })
      .on('broadcast', { event: 'emote' }, ({ payload }) => {
        if (isStale()) return;
        const em = payload as EmotePayload;
        this.touchPeerFromBroadcast(em.userId, { activeEmote: em.emote });
        this.handlers.onEmote?.(em);
      })
      .on('broadcast', { event: 'wb_batch' }, ({ payload }) => {
        if (isStale()) return;
        this.handlers.onWhiteboardBatch?.(payload as WhiteboardBatchPayload);
      })
      .on('broadcast', { event: 'wb_clear' }, () => {
        if (isStale()) return;
        this.handlers.onWhiteboardCleared?.();
      })
      .on('broadcast', { event: 'jukebox_state' }, ({ payload }) => {
        if (isStale()) return;
        this.handlers.onJukeboxState?.(
          payload as { playing: boolean; trackIndex: number; updatedBy: string }
        );
      })
      .on('broadcast', { event: 'attack' }, ({ payload }) => {
        if (isStale()) return;
        this.handlers.onAttack?.(payload as AttackPayload);
      })
      .on('broadcast', { event: 'damage' }, ({ payload }) => {
        if (isStale()) return;
        const dmg = payload as DamagePayload;
        if (dmg.targetId && !dmg.duelId) {
          this.touchPeerFromBroadcast(dmg.targetId, {
            hp: dmg.newHp,
            isDead: dmg.killed,
          });
        }
        this.handlers.onDamage?.(dmg);
      })
      .on('broadcast', { event: 'respawn' }, ({ payload }) => {
        if (isStale()) return;
        const rsp = payload as RespawnPayload;
        if (rsp.userId && !rsp.duelId) {
          this.touchPeerFromBroadcast(rsp.userId, {
            x: rsp.x,
            y: rsp.y,
            hp: rsp.hp,
            maxHp: rsp.maxHp,
            isDead: false,
          });
        }
        this.handlers.onRespawn?.(rsp);
      })
      .on('broadcast', { event: 'duel_invite' }, ({ payload }) => {
        if (isStale()) return;
        this.handlers.onDuelInvite?.(payload as DuelInvitePayload);
      })
      .on('broadcast', { event: 'duel_response' }, ({ payload }) => {
        if (isStale()) return;
        this.handlers.onDuelResponse?.(payload as DuelResponsePayload);
      })
      .on('broadcast', { event: 'duel_end' }, ({ payload }) => {
        if (isStale()) return;
        this.handlers.onDuelEnd?.(payload as DuelEndPayload);
      })
      .on('broadcast', { event: 'hp_pack_spawn' }, ({ payload }) => {
        if (isStale()) return;
        this.handlers.onHealthPackSpawn?.(payload as HealthPackSpawnPayload);
      })
      .on('broadcast', { event: 'hp_pack_pickup' }, ({ payload }) => {
        if (isStale()) return;
        this.handlers.onHealthPackPickup?.(payload as HealthPackPickupPayload);
      })
      .on('broadcast', { event: 'role_updated' }, ({ payload }) => {
        if (isStale()) return;
        const p = payload as { userId?: string; role?: UserRole } | null;
        if (!p?.userId || !p?.role) return;
        if (this.profile && p.userId === this.profile.id) {
          if (this.profile.role === p.role) return;
          this.profile = { ...this.profile, role: p.role };
        }
        this.handlers.onProfileRoleUpdated?.(p.userId, p.role);
      })
      .on('broadcast', { event: 'skin_updated' }, ({ payload }) => {
        if (isStale()) return;
        const p = payload as { userId?: string; skin?: AvatarSkin } | null;
        if (!p?.userId || !p?.skin) return;
        if (this.profile && p.userId === this.profile.id) {
          if ((this.profile.avatar.skin ?? 'none') === p.skin) return;
          this.profile = {
            ...this.profile,
            avatar: { ...this.profile.avatar, skin: p.skin },
          };
        }
        this.handlers.onProfileSkinUpdated?.(p.userId, p.skin);
      })
      .on('broadcast', { event: 'chat_deleted' }, ({ payload }) => {
        if (isStale()) return;
        const p = payload as { messageId?: string } | null;
        if (p?.messageId) {
          this.handlers.onChatMessageDeleted?.(p.messageId);
        }
      })
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'profiles' },
        (payload) => {
          if (isStale()) return;
          const r = payload.new as { id?: string; role?: UserRole; avatar?: AvatarConfig } | null;
          if (!r?.id) return;
          const oldRow = payload.old as { role?: UserRole; avatar?: AvatarConfig } | null;
          const isLocal = Boolean(this.profile && r.id === this.profile.id);
          const peer = this.activePeers.get(r.id) ?? this.lastKnownPeers.get(r.id);
          const prevRole = isLocal ? this.profile?.role : oldRow?.role ?? peer?.role;
          const prevSkin: AvatarSkin = isLocal
            ? (this.profile?.avatar.skin ?? 'none')
            : (oldRow?.avatar?.skin ?? peer?.avatar.skin ?? 'none');

          if (r.role && r.role !== prevRole) {
            if (isLocal && this.profile) {
              this.profile = { ...this.profile, role: r.role };
            }
            this.handlers.onProfileRoleUpdated?.(r.id, r.role);
          }

          const nextSkin: AvatarSkin = r.avatar?.skin ?? 'none';
          if (r.avatar !== undefined && nextSkin !== prevSkin) {
            if (isLocal && this.profile) {
              this.profile = {
                ...this.profile,
                avatar: { ...this.profile.avatar, skin: nextSkin },
              };
            }
            this.handlers.onProfileSkinUpdated?.(r.id, nextSkin);
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'office_layouts' },
        (payload) => {
          if (isStale()) return;
          const next = (payload.new as { layout?: OfficeLayout } | null)?.layout;
          if (next) this.handlers.onLayoutUpdated?.(next);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'desk_assignments' },
        async () => {
          if (isStale()) return;
          const { data, error } = await this.client.from('desk_assignments').select('*');
          if (isStale() || error || !data) return;
          const next = data.map((r) => ({
            deskId: r.desk_id,
            userId: r.user_id,
            ownerName: r.owner_name,
            claimedAt: r.claimed_at,
          }));
          const assignedIds = new Set(next.map((a) => a.deskId));
          for (const did of Array.from(this.knownCustomDeskIds)) {
            if (!assignedIds.has(did)) {
              this.knownCustomDeskIds.delete(did);
              this.handlers.onDeskCustomizationDeleted?.(did);
            }
          }
          this.handlers.onDeskAssignmentsUpdated?.(next);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'desk_customizations' },
        (payload) => {
          if (isStale()) return;
          if (payload.eventType === 'DELETE') {
            const oldRow = payload.old as { desk_id?: string } | null;
            if (oldRow?.desk_id) {
              this.knownCustomDeskIds.delete(oldRow.desk_id);
              this.handlers.onDeskCustomizationDeleted?.(oldRow.desk_id);
            }
            return;
          }
          const r = payload.new as {
            desk_id?: string;
            owner_id?: string;
            config?: DeskCustomization;
            updated_at?: string;
          } | null;
          if (r?.desk_id && r.config) {
            this.knownCustomDeskIds.add(r.desk_id);
            this.handlers.onDeskCustomizationUpdated?.({
              ...r.config,
              deskId: r.desk_id,
              ownerId: r.owner_id ?? r.config.ownerId,
              updatedAt: r.updated_at ?? new Date().toISOString(),
            });
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'chat_messages' },
        (payload) => {
          if (isStale()) return;
          const r = payload.new as {
            id: string;
            user_id: string;
            author_name: string;
            author_color: string;
            text: string;
            created_at: string;
          };
          if (this.localSentChatIds.delete(r.id)) return;
          this.handlers.onChatMessage?.({
            id: r.id,
            userId: r.user_id,
            authorName: r.author_name,
            authorColor: r.author_color,
            text: r.text,
            createdAt: r.created_at,
          });
        }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'chat_messages' },
        (payload) => {
          if (isStale()) return;
          const oldRow = payload.old as { id?: string } | null;
          if (oldRow?.id) {
            this.handlers.onChatMessageDeleted?.(oldRow.id);
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'whiteboard_strokes' },
        (payload) => {
          if (isStale()) return;
          const r = payload.new as {
            id: string;
            user_id: string;
            color: string;
            width: number;
            points: { x: number; y: number }[];
            created_at: string;
          };
          if (this.localSentStrokeIds.delete(r.id)) return;
          this.handlers.onWhiteboardStrokeSaved?.({
            id: r.id,
            userId: r.user_id,
            color: r.color,
            width: r.width,
            points: r.points,
            createdAt: r.created_at,
          });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'whiteboard_stickies' },
        async () => {
          if (isStale()) return;
          const { data, error } = await this.client.from('whiteboard_stickies').select('*');
          if (isStale() || error || !data) return;
          this.handlers.onWhiteboardStickiesUpdated?.(
            data.map((r) => ({
              id: r.id,
              userId: r.user_id,
              authorName: r.author_name,
              text: r.text,
              color: r.color,
              x: r.x,
              y: r.y,
              updatedAt: r.updated_at,
            }))
          );
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'dart_scores' },
        async () => {
          if (isStale()) return;
          const { data, error } = await this.client
            .from('dart_scores')
            .select('*')
            .order('score', { ascending: false })
            .limit(15);
          if (isStale() || error || !data) return;
          this.handlers.onDartScoresUpdated?.(
            data.map((r) => ({
              id: r.id,
              userId: r.user_id,
              playerName: r.player_name,
              score: r.score,
              createdAt: r.created_at,
            }))
          );
        }
      );

    await new Promise<void>((resolve) => {
      let resolved = false;
      const done = () => {
        if (!resolved) {
          resolved = true;
          resolve();
        }
      };

      const timeoutId = waitForFirstSubscribe
        ? window.setTimeout(() => {
            done();
          }, 6000)
        : null;

      ch.subscribe((status, err) => {
        if (isStale()) {
          if (timeoutId !== null) window.clearTimeout(timeoutId);
          done();
          return;
        }
        if (status === 'SUBSCRIBED') {
          if (timeoutId !== null) window.clearTimeout(timeoutId);
          if (this.reconnectTimer !== null) {
            window.clearTimeout(this.reconnectTimer);
            this.reconnectTimer = null;
          }
          this.reconnectAttempt = 0;
          this.isReconnecting = false;
          this.setConnectionStatus('connected');
          void this.trackNow();
          if (this.hasSubscribedOnce) {
            void this.resyncColdState();
          }
          this.hasSubscribedOnce = true;
          done();
        } else if (
          status === 'CHANNEL_ERROR' ||
          status === 'TIMED_OUT' ||
          status === 'CLOSED'
        ) {
          if (timeoutId !== null) window.clearTimeout(timeoutId);
          if (err) {
            console.warn('[Realtime channel status]', status, err);
          }
          this.setConnectionStatus(navigator.onLine ? 'reconnecting' : 'offline');
          this.scheduleReconnect();
          done();
        }
      });

      if (!waitForFirstSubscribe) done();
    });

    if (isStale() && this.channel === ch) {
      this.channel = null;
      void this.client.removeChannel(ch).catch(() => {});
    }
  }

  async connect(
    profile: UserProfile,
    initialPresence: PresenceState,
    handlers: OfficeEventHandlers
  ): Promise<OfficeSnapshot> {
    const myToken = ++this.connectionToken;
    this.channelGen++;
    this.isReconnecting = false;
    this.pendingManualRebuild = false;
    this.clearTimersAndListeners();
    this.activePeers.clear();
    this.lastKnownPeers.clear();
    this.localSentChatIds.clear();
    this.localSentStrokeIds.clear();

    const oldChannel = this.channel;
    this.channel = null;
    if (oldChannel) {
      await this.teardownChannel(oldChannel);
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

    this.intentionalDisconnect = false;
    this.hasSubscribedOnce = false;
    this.reconnectAttempt = 0;
    this.profile = profile;
    this.handlers = handlers;
    this.latestPresence = { ...initialPresence, lastSeen: Date.now() };
    this.activePeers.set(profile.id, this.latestPresence);
    this.lastKnownPeers.set(profile.id, this.latestPresence);

    const snap = await this.fetchSnapshot();
    if (myToken !== this.connectionToken || this.intentionalDisconnect) {
      return snap;
    }

    await this.attachAndSubscribeChannel(true, myToken);
    if (myToken !== this.connectionToken || this.intentionalDisconnect) {
      return snap;
    }

    // Keep Realtime WebSocket auth token fresh on token refreshes
    const { data: authListener } = this.client.auth.onAuthStateChange(
      (event, session) => {
        if (
          myToken === this.connectionToken &&
          session?.access_token &&
          (event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN')
        ) {
          void this.client.realtime.setAuth(session.access_token).catch(() => {});
        }
      }
    );
    this.authUnsubscribe = () => {
      authListener.subscription.unsubscribe();
    };

    // 15s connection health watchdog (only re-tracks when dirty or after 90s idle)
    this.keepaliveTimer = window.setInterval(() => {
      if (myToken !== this.connectionToken || this.intentionalDisconnect || !this.profile) return;
      if (!navigator.onLine) {
        this.setConnectionStatus('offline');
        return;
      }
      if (!this.isChannelJoined() || !this.client.realtime.isConnected()) {
        this.scheduleReconnect(500);
        return;
      }
      if (this.trackDirty || (!document.hidden && Date.now() - this.lastTrackAt >= 90_000)) {
        this.scheduleTrack(false);
      }
    }, 15000);

    const onOffline = () => {
      if (myToken !== this.connectionToken) return;
      this.setConnectionStatus('offline');
    };
    const onOnline = () => {
      if (myToken !== this.connectionToken) return;
      this.reconnectAttempt = 0;
      if (!this.isChannelJoined()) {
        this.scheduleReconnect(300);
      }
    };
    const onWake = () => {
      if (myToken !== this.connectionToken || document.hidden || this.intentionalDisconnect || !this.profile) {
        return;
      }
      if (!navigator.onLine) {
        this.setConnectionStatus('offline');
        return;
      }
      if (!this.isChannelJoined() || !this.client.realtime.isConnected()) {
        this.reconnectAttempt = 0;
        this.scheduleReconnect(200);
      } else if (this.trackDirty || Date.now() - this.lastTrackAt > 30_000) {
        this.scheduleTrack(false);
      }
    };

    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onWake);
    window.addEventListener('focus', onWake);
    window.addEventListener('pageshow', onWake);
    this.lifecycleCleanup = () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onWake);
      window.removeEventListener('focus', onWake);
      window.removeEventListener('pageshow', onWake);
    };

    return snap;
  }

  async reconnect(): Promise<void> {
    this.reconnectAttempt = 0;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    await this.rebuildChannel(true);
  }

  async disconnect(): Promise<void> {
    this.connectionToken++;
    this.intentionalDisconnect = true;
    this.channelGen++;
    this.isReconnecting = false;
    this.pendingManualRebuild = false;
    this.hasSubscribedOnce = false;

    this.clearTimersAndListeners();
    this.activePeers.clear();
    this.lastKnownPeers.clear();
    this.knownCustomDeskIds.clear();
    this.localSentChatIds.clear();
    this.localSentStrokeIds.clear();

    if (this.channel) {
      const ch = this.channel;
      this.channel = null;
      await this.teardownChannel(ch);
    }
  }

  async updatePresence(state: PresenceState): Promise<void> {
    this.latestPresence = { ...state, lastSeen: Date.now() };
    this.activePeers.set(state.userId, this.latestPresence);
    this.lastKnownPeers.set(state.userId, this.latestPresence);
    this.scheduleTrack(false);
  }

  broadcastWalkTarget(payload: WalkTargetPayload): void {
    this.sendBroadcast('walk_target', payload);
  }

  broadcastVelocity(payload: VelocityPayload): void {
    this.sendBroadcast('vel_update', payload);
  }

  broadcastEmote(payload: EmotePayload): void {
    this.sendBroadcast('emote', payload);
  }

  broadcastWhiteboardBatch(payload: WhiteboardBatchPayload): void {
    this.sendBroadcast('wb_batch', payload);
  }

  broadcastJukeboxState(state: {
    playing: boolean;
    trackIndex: number;
    updatedBy: string;
  }): void {
    this.sendBroadcast('jukebox_state', state);
  }

  broadcastAttack(payload: AttackPayload): void {
    this.sendBroadcast('attack', payload);
  }

  broadcastDamage(payload: DamagePayload): void {
    this.sendBroadcast('damage', payload);
  }

  broadcastRespawn(payload: RespawnPayload): void {
    this.sendBroadcast('respawn', payload);
  }

  broadcastDuelInvite(payload: DuelInvitePayload): void {
    this.sendBroadcast('duel_invite', payload);
  }

  broadcastDuelResponse(payload: DuelResponsePayload): void {
    this.sendBroadcast('duel_response', payload);
  }

  broadcastDuelEnd(payload: DuelEndPayload): void {
    this.sendBroadcast('duel_end', payload);
  }

  broadcastHealthPackSpawn(payload: HealthPackSpawnPayload): void {
    this.sendBroadcast('hp_pack_spawn', payload);
  }

  broadcastHealthPackPickup(payload: HealthPackPickupPayload): void {
    this.sendBroadcast('hp_pack_pickup', payload);
  }

  async saveLayout(layout: OfficeLayout): Promise<void> {
    if (!this.profile) throw new Error('Not signed in');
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
    const { error } = await this.client.from('office_layouts').upsert({
      id: 'main',
      layout,
      updated_by: this.profile.id,
      updated_at: new Date().toISOString(),
    });
    if (error) throw new Error(error.message);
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
    // Check if target desk is already claimed by another user BEFORE deleting user's old desk
    const { data: existingTarget, error: checkErr } = await this.client
      .from('desk_assignments')
      .select('desk_id, user_id, owner_name')
      .eq('desk_id', deskId)
      .maybeSingle();
    if (checkErr) throw new Error(checkErr.message);
    if (existingTarget && existingTarget.user_id !== userId) {
      throw new Error(`Desk already claimed by ${existingTarget.owner_name}`);
    }

    // Only release previous desk & insert when claiming a different/unclaimed desk.
    // Note: desk_assignments.user_id is UNIQUE and desk_customizations.desk_id uses
    // ON DELETE CASCADE without ON UPDATE CASCADE. An atomic Postgres RPC would
    // eliminate the remaining delete-then-insert race window when moving a
    // desk that already has a saved customization.
    if (!existingTarget) {
      const throwClaimConflict = async (err: { code?: string; message: string }): Promise<never> => {
        if (err.code === '23505') {
          const { data: taken } = await this.client
            .from('desk_assignments')
            .select('user_id, owner_name')
            .eq('desk_id', deskId)
            .maybeSingle();
          if (taken && taken.user_id !== userId) {
            throw new Error(`Desk already claimed by ${taken.owner_name}`);
          }
          throw new Error('Could not claim desk due to a concurrent update. Please try again.');
        }
        throw new Error(err.message);
      };

      const { data: prevOwn, error: prevErr } = await this.client
        .from('desk_assignments')
        .select('desk_id, user_id, owner_name, claimed_at')
        .eq('user_id', userId);
      if (prevErr) throw new Error(prevErr.message);

      const prevRows = prevOwn ?? [];
      if (prevRows.length === 0) {
        const { error } = await this.client.from('desk_assignments').insert({
          desk_id: deskId,
          user_id: userId,
          owner_name: ownerName,
        });
        if (error) await throwClaimConflict(error);
      } else {
        const prevDeskIds = prevRows.map((r) => r.desk_id).filter(Boolean);
        let { data: prevCustoms, error: customFetchErr } = await this.client
          .from('desk_customizations')
          .select('desk_id, owner_id, config, updated_at')
          .in('desk_id', prevDeskIds);
        if (customFetchErr) throw new Error(customFetchErr.message);

        let moved = false;

        // When no customization references the old desk, UPDATE moves desk_id
        // atomically in Postgres so a 23505 conflict leaves the old desk intact.
        if ((prevCustoms ?? []).length === 0 && prevRows.length === 1) {
          const prev = prevRows[0];
          const { data: updatedRows, error: updateErr } = await this.client
            .from('desk_assignments')
            .update({
              desk_id: deskId,
              owner_name: ownerName,
              claimed_at: new Date().toISOString(),
            })
            .eq('user_id', userId)
            .eq('desk_id', prev.desk_id)
            .select('desk_id');

          if (!updateErr) {
            if (updatedRows && updatedRows.length > 0) {
              moved = true;
            } else {
              // Previous desk was concurrently removed; safe to insert directly
              const { error: insertErr } = await this.client.from('desk_assignments').insert({
                desk_id: deskId,
                user_id: userId,
                owner_name: ownerName,
              });
              if (insertErr) await throwClaimConflict(insertErr);
              moved = true;
            }
          } else if (updateErr.code === '23503') {
            // A customization row appeared concurrently; re-fetch and fall through to backup/restore
            const refetch = await this.client
              .from('desk_customizations')
              .select('desk_id, owner_id, config, updated_at')
              .in('desk_id', prevDeskIds);
            if (refetch.error) throw new Error(refetch.error.message);
            prevCustoms = refetch.data ?? [];
          } else {
            await throwClaimConflict(updateErr);
          }
        }

        if (!moved) {
          const backedUpCustoms = prevCustoms ?? [];
          const { error: delErr } = await this.client
            .from('desk_assignments')
            .delete()
            .eq('user_id', userId);
          if (delErr) throw new Error(delErr.message);

          const { error: insertErr } = await this.client.from('desk_assignments').insert({
            desk_id: deskId,
            user_id: userId,
            owner_name: ownerName,
          });

          if (insertErr) {
            // Restore previous assignment(s) and cascaded customization(s) on failure
            const restoredDeskIds = new Set<string>();
            for (const row of prevRows) {
              const { error: restoreAssignErr } = await this.client
                .from('desk_assignments')
                .insert({
                  desk_id: row.desk_id,
                  user_id: row.user_id,
                  owner_name: row.owner_name,
                  claimed_at: row.claimed_at,
                });
              if (!restoreAssignErr) {
                restoredDeskIds.add(row.desk_id);
              }
            }
            for (const custom of backedUpCustoms) {
              if (!restoredDeskIds.has(custom.desk_id)) continue;
              const { error: restoreCustomErr } = await this.client
                .from('desk_customizations')
                .upsert({
                  desk_id: custom.desk_id,
                  owner_id: custom.owner_id,
                  config: custom.config,
                  updated_at: custom.updated_at,
                });
              if (!restoreCustomErr && custom.config) {
                this.knownCustomDeskIds.add(custom.desk_id);
                this.handlers.onDeskCustomizationUpdated?.({
                  ...(custom.config as DeskCustomization),
                  deskId: custom.desk_id,
                  ownerId: custom.owner_id,
                  updatedAt: custom.updated_at,
                });
              } else {
                this.knownCustomDeskIds.delete(custom.desk_id);
                this.handlers.onDeskCustomizationDeleted?.(custom.desk_id);
              }
            }
            for (const row of prevRows) {
              if (!restoredDeskIds.has(row.desk_id)) {
                this.knownCustomDeskIds.delete(row.desk_id);
                this.handlers.onDeskCustomizationDeleted?.(row.desk_id);
              }
            }
            try {
              const { data: freshRows } = await this.client.from('desk_assignments').select('*');
              if (freshRows) {
                this.handlers.onDeskAssignmentsUpdated?.(
                  freshRows.map((r) => ({
                    deskId: r.desk_id,
                    userId: r.user_id,
                    ownerName: r.owner_name,
                    claimedAt: r.claimed_at,
                  }))
                );
              }
            } catch {
              // ignore refresh failure; original conflict error is thrown below
            }
            await throwClaimConflict(insertErr);
          }

          for (const row of prevRows) {
            if (row.desk_id && row.desk_id !== deskId) {
              this.knownCustomDeskIds.delete(row.desk_id);
              this.handlers.onDeskCustomizationDeleted?.(row.desk_id);
            }
          }
        }
      }
    }

    const { data, error: selectErr } = await this.client.from('desk_assignments').select('*');
    if (selectErr || !data) throw new Error(selectErr?.message ?? 'Failed to load desk assignments');
    const next: DeskAssignment[] = data.map((r) => ({
      deskId: r.desk_id,
      userId: r.user_id,
      ownerName: r.owner_name,
      claimedAt: r.claimed_at,
    }));
    this.handlers.onDeskAssignmentsUpdated?.(next);
    return next;
  }

  async unclaimDesk(deskId: string): Promise<DeskAssignment[]> {
    const { error } = await this.client
      .from('desk_assignments')
      .delete()
      .eq('desk_id', deskId);
    if (error) throw new Error(error.message);

    this.knownCustomDeskIds.delete(deskId);
    this.handlers.onDeskCustomizationDeleted?.(deskId);

    const { data, error: selectErr } = await this.client.from('desk_assignments').select('*');
    if (selectErr || !data) throw new Error(selectErr?.message ?? 'Failed to load desk assignments');
    const next: DeskAssignment[] = data.map((r) => ({
      deskId: r.desk_id,
      userId: r.user_id,
      ownerName: r.owner_name,
      claimedAt: r.claimed_at,
    }));
    this.handlers.onDeskAssignmentsUpdated?.(next);
    return next;
  }

  async saveDeskCustomization(
    customization: DeskCustomization
  ): Promise<DeskCustomization> {
    if (!this.profile) throw new Error('Not signed in');
    const { data, error } = await this.client
      .from('desk_customizations')
      .upsert({
        desk_id: customization.deskId,
        owner_id: this.profile.id,
        config: customization,
        updated_at: new Date().toISOString(),
      })
      .select('*')
      .single();

    if (error || !data) throw new Error(error?.message ?? 'Could not save desk');
    const out: DeskCustomization = {
      ...(data.config as DeskCustomization),
      deskId: data.desk_id,
      ownerId: data.owner_id,
      updatedAt: data.updated_at,
    };
    this.knownCustomDeskIds.add(out.deskId);
    this.handlers.onDeskCustomizationUpdated?.(out);
    return out;
  }

  async sendChatMessage(
    msg: Omit<ChatMessage, 'id' | 'createdAt'>
  ): Promise<ChatMessage> {
    const { data, error } = await this.client
      .from('chat_messages')
      .insert({
        user_id: msg.userId,
        author_name: msg.authorName,
        author_color: msg.authorColor,
        text: msg.text,
      })
      .select('*')
      .single();

    if (error || !data) throw new Error(error?.message ?? 'Failed to send chat');
    const full: ChatMessage = {
      id: data.id,
      userId: data.user_id,
      authorName: data.author_name,
      authorColor: data.author_color,
      text: data.text,
      createdAt: data.created_at,
    };
    this.localSentChatIds.add(full.id);
    if (this.localSentChatIds.size > 60) {
      const oldest = this.localSentChatIds.values().next().value;
      if (oldest) this.localSentChatIds.delete(oldest);
    }
    this.handlers.onChatMessage?.(full);
    return full;
  }

  async saveWhiteboardStroke(
    stroke: Omit<WhiteboardStroke, 'createdAt'>
  ): Promise<void> {
    this.localSentStrokeIds.add(stroke.id);
    if (this.localSentStrokeIds.size > 100) {
      const oldest = this.localSentStrokeIds.values().next().value;
      if (oldest) this.localSentStrokeIds.delete(oldest);
    }
    const { error } = await this.client.from('whiteboard_strokes').insert({
      id: stroke.id,
      user_id: stroke.userId,
      color: stroke.color,
      width: stroke.width,
      points: stroke.points,
    });
    if (error) {
      this.localSentStrokeIds.delete(stroke.id);
      throw new Error(error.message);
    }
    this.handlers.onWhiteboardStrokeSaved?.({
      ...stroke,
      createdAt: new Date().toISOString(),
    });
  }

  async clearWhiteboard(): Promise<void> {
    const { error } = await this.client
      .from('whiteboard_strokes')
      .delete()
      .neq('id', '00000000-0000-0000-0000-000000000000');
    if (error) throw new Error(error.message);
    this.sendBroadcast('wb_clear', {});
    this.handlers.onWhiteboardCleared?.();
  }

  async upsertWhiteboardSticky(
    sticky: Omit<WhiteboardSticky, 'updatedAt'>
  ): Promise<WhiteboardSticky[]> {
    const { error } = await this.client.from('whiteboard_stickies').upsert({
      id: sticky.id,
      user_id: sticky.userId,
      author_name: sticky.authorName,
      text: sticky.text,
      color: sticky.color,
      x: sticky.x,
      y: sticky.y,
      updated_at: new Date().toISOString(),
    });
    if (error) throw new Error(error.message);

    const { data, error: selectErr } = await this.client.from('whiteboard_stickies').select('*');
    if (selectErr || !data) throw new Error(selectErr?.message ?? 'Failed to load stickies');
    const next: WhiteboardSticky[] = data.map((r) => ({
      id: r.id,
      userId: r.user_id,
      authorName: r.author_name,
      text: r.text,
      color: r.color,
      x: r.x,
      y: r.y,
      updatedAt: r.updated_at,
    }));
    this.handlers.onWhiteboardStickiesUpdated?.(next);
    return next;
  }

  async deleteWhiteboardSticky(stickyId: string): Promise<WhiteboardSticky[]> {
    const { error } = await this.client
      .from('whiteboard_stickies')
      .delete()
      .eq('id', stickyId);
    if (error) throw new Error(error.message);

    const { data, error: selectErr } = await this.client.from('whiteboard_stickies').select('*');
    if (selectErr || !data) throw new Error(selectErr?.message ?? 'Failed to load stickies');
    const next: WhiteboardSticky[] = data.map((r) => ({
      id: r.id,
      userId: r.user_id,
      authorName: r.author_name,
      text: r.text,
      color: r.color,
      x: r.x,
      y: r.y,
      updatedAt: r.updated_at,
    }));
    this.handlers.onWhiteboardStickiesUpdated?.(next);
    return next;
  }

  async submitDartScore(score: number, playerName: string): Promise<DartScore[]> {
    if (!this.profile) throw new Error('Not signed in');
    const { error } = await this.client.from('dart_scores').insert({
      user_id: this.profile.id,
      player_name: playerName,
      score,
    });
    if (error) throw new Error(error.message);

    const { data, error: selectErr } = await this.client
      .from('dart_scores')
      .select('*')
      .order('score', { ascending: false })
      .limit(15);
    if (selectErr || !data) throw new Error(selectErr?.message ?? 'Failed to load dart scores');
    const next: DartScore[] = data.map((r) => ({
      id: r.id,
      userId: r.user_id,
      playerName: r.player_name,
      score: r.score,
      createdAt: r.created_at,
    }));
    this.handlers.onDartScoresUpdated?.(next);
    return next;
  }

  async listProfiles(): Promise<UserProfile[]> {
    const { data, error } = await this.client
      .from('profiles')
      .select('*')
      .order('created_at', { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []).map((row) => mapProfileRow(row as DbProfileRow));
  }

  async setUserRole(userId: string, role: 'admin' | 'member'): Promise<UserProfile> {
    const { data, error } = await this.client.rpc('set_user_role', {
      p_target_user_id: userId,
      p_new_role: role,
    });
    if (error || !data) {
      throw new Error(error?.message ?? 'Failed to update user role');
    }
    const updated = mapProfileRow(data as DbProfileRow);
    this.sendBroadcast('role_updated', { userId: updated.id, role: updated.role });
    this.handlers.onProfileRoleUpdated?.(updated.id, updated.role);
    return updated;
  }

  async setUserSkin(userId: string, skin: AvatarSkin): Promise<UserProfile> {
    const { data, error } = await this.client.rpc('set_user_skin', {
      p_target_user_id: userId,
      p_skin: skin,
    });
    if (error || !data) {
      throw new Error(error?.message ?? 'Failed to assign skin');
    }
    const updated = mapProfileRow(data as DbProfileRow);
    if (this.profile && updated.id === this.profile.id) {
      this.profile = updated;
    }
    this.sendBroadcast('skin_updated', { userId: updated.id, skin });
    this.handlers.onProfileSkinUpdated?.(updated.id, skin);
    return updated;
  }

  async deleteChatMessage(messageId: string): Promise<void> {
    const { error } = await this.client
      .from('chat_messages')
      .delete()
      .eq('id', messageId);
    if (error) throw new Error(error.message);
    this.sendBroadcast('chat_deleted', { messageId });
    this.handlers.onChatMessageDeleted?.(messageId);
  }

  async getInviteCode(): Promise<string | null> {
    const { data, error } = await this.client.rpc('get_workspace_invite_code');
    if (error) throw new Error(error.message);
    return (data as string | null) ?? null;
  }

  async setInviteCode(code: string | null): Promise<string | null> {
    const { data, error } = await this.client.rpc('set_workspace_invite_code', {
      p_invite_code: code,
    });
    if (error) throw new Error(error.message);
    return (data as string | null) ?? null;
  }
}
