import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import { createDefaultOfficeLayout } from '../data/defaultOffice';
import type { RouletteColor, RouletteSpinRequest, RouletteSpinResult } from '../data/roulette';
import { ensureLowerFloor } from '../engine/lowerFloor';
import {
  DEFAULT_AVATAR_CONFIG,
  type AvatarConfig,
  type AvatarSkin,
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
import {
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

interface DbProfileRow {
  id: string;
  display_name: string;
  role_title: string;
  role: UserRole;
  avatar: AvatarConfig;
  krusty_kash?: number;
}

function mapProfileRow(row: DbProfileRow): UserProfile {
  return {
    id: row.id,
    displayName: row.display_name,
    roleTitle: row.role_title,
    role: row.role,
    avatar: { ...DEFAULT_AVATAR_CONFIG, ...(row.avatar ?? {}) },
    krustyKash: typeof row.krusty_kash === 'number' ? row.krusty_kash : 0,
  };
}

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
    kk?: number;
  };
  p: {
    x: number;
    y: number;
    d: Direction;
    ch: string | null;
    fl?: 0 | 1;
    fid?: string;
  };
  t: number;
}

function encodePresenceWire(state: PresenceState): CompactPresenceWire {
  return {
    u: state.userId,
    n: state.displayName,
    rt: state.roleTitle,
    r: state.role,
    av: state.avatar,
    st: {
      s: state.status,
      c: state.customStatus,
      h: state.heldItem,
      e: state.activeEmote,
      hp: state.hp ?? 100,
      dead: state.isDead ?? false,
      kk: state.krustyKash ?? 0,
    },
    p: {
      x: Math.round(state.x),
      y: Math.round(state.y),
      d: state.dir,
      ch: state.sittingChairId,
      fl: state.floor === 0 ? 0 : 1,
      ...(state.floorId ? { fid: state.floorId } : {}),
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
    const av = obj.av && typeof obj.av === 'object' ? (obj.av as Partial<AvatarConfig>) : {};
    return {
      userId: obj.u,
      displayName: typeof obj.n === 'string' ? obj.n : 'Teammate',
      roleTitle: typeof obj.rt === 'string' ? obj.rt : 'Team Member',
      role: (obj.r as UserRole) ?? 'member',
      avatar: { ...DEFAULT_AVATAR_CONFIG, ...av },
      status: (st.s as UserStatus) ?? 'working',
      customStatus: typeof st.c === 'string' ? st.c : '',
      heldItem: (st.h as HeldItem) ?? 'none',
      activeEmote: (st.e as EmoteId | null) ?? null,
      hp: typeof st.hp === 'number' ? st.hp : 100,
      maxHp: 100,
      isDead: typeof st.dead === 'boolean' ? st.dead : false,
      krustyKash: typeof st.kk === 'number' ? st.kk : 0,
      x: typeof p.x === 'number' ? p.x : 0,
      y: typeof p.y === 'number' ? p.y : 0,
      dir: (p.d as Direction) ?? 'down',
      floor: p.fl === 0 ? 0 : 1,
      floorId: typeof p.fid === 'string' ? p.fid : undefined,
      sittingChairId: typeof p.ch === 'string' ? p.ch : null,
      lastSeen: typeof obj.t === 'number' ? obj.t : Date.now(),
    };
  }

  if (typeof obj.userId === 'string') {
    const av = obj.avatar && typeof obj.avatar === 'object' ? (obj.avatar as Partial<AvatarConfig>) : {};
    return {
      userId: obj.userId,
      displayName: typeof obj.displayName === 'string' ? obj.displayName : 'Teammate',
      roleTitle: typeof obj.roleTitle === 'string' ? obj.roleTitle : 'Team Member',
      role: (obj.role as UserRole) ?? 'member',
      avatar: { ...DEFAULT_AVATAR_CONFIG, ...av },
      status: (obj.status as UserStatus) ?? 'working',
      customStatus: typeof obj.customStatus === 'string' ? obj.customStatus : '',
      heldItem: (obj.heldItem as HeldItem) ?? 'none',
      activeEmote: (obj.activeEmote as EmoteId | null) ?? null,
      hp: typeof obj.hp === 'number' ? obj.hp : 100,
      maxHp: typeof obj.maxHp === 'number' ? obj.maxHp : 100,
      isDead: typeof obj.isDead === 'boolean' ? obj.isDead : false,
      krustyKash: typeof obj.krustyKash === 'number' ? obj.krustyKash : 0,
      x: typeof obj.x === 'number' ? obj.x : 0,
      y: typeof obj.y === 'number' ? obj.y : 0,
      dir: (obj.dir as Direction) ?? 'down',
      floorId: typeof obj.floorId === 'string' ? obj.floorId : undefined,
      sittingChairId: typeof obj.sittingChairId === 'string' ? obj.sittingChairId : null,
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
  private trackInFlight = false;
  private readonly MIN_TRACK_INTERVAL_MS = 5000;

  // Reconnection & channel lifecycle
  private connectionStatus: ConnectionStatus = 'connected';
  private channelGen = 0;
  private reconnectTimer: number | null = null;
  private reconnectAttempt = 0;
  private isReconnecting = false;
  private intentionalDisconnect = false;
  private hasSubscribedOnce = false;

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
    if (this.trackInFlight) {
      this.trackDirty = true;
      return;
    }
    if (this.trackFlushTimer !== null) {
      window.clearTimeout(this.trackFlushTimer);
      this.trackFlushTimer = null;
    }
    this.trackInFlight = true;
    this.trackDirty = false;
    this.lastTrackAt = Date.now();
    try {
      await this.channel.track(
        encodePresenceWire({ ...this.latestPresence, lastSeen: this.lastTrackAt })
      );
    } catch {
      this.trackDirty = true;
    } finally {
      this.trackInFlight = false;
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
    void this.channel.send({
      type: 'broadcast',
      event,
      payload,
    });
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

  private async rebuildChannel(manual: boolean): Promise<void> {
    if (this.intentionalDisconnect || !this.profile) return;
    if (this.isReconnecting && !manual) return;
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

    if (this.intentionalDisconnect || !this.profile) {
      this.isReconnecting = false;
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

    if (this.intentionalDisconnect || !this.profile) {
      this.isReconnecting = false;
      return;
    }

    if (!this.client.realtime.isConnected()) {
      this.client.realtime.connect();
    }

    await this.attachAndSubscribeChannel(true);
    this.isReconnecting = false;

    if (!this.isChannelJoined() && !this.intentionalDisconnect) {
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
    if (patch.avatar !== undefined) updateBody.avatar = patch.avatar;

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
    const floorChanged =
      patch?.floorId !== undefined && patch.floorId !== base.floorId;
    const wasMissing = !this.activePeers.has(userId);
    this.lastKnownPeers.set(userId, updated);
    this.activePeers.set(userId, updated);
    if (wasMissing || floorChanged) {
      this.emitActivePeers();
    }
  }

  private async fetchCoreSnapshot(): Promise<OfficeSnapshot> {
    const [
      layoutRes,
      assignRes,
      customRes,
      chatRes,
      kkConfigRes,
    ] = await Promise.all([
      this.client.from('office_layouts').select('layout').eq('id', 'main').maybeSingle(),
      this.client.from('desk_assignments').select('*'),
      this.client.from('desk_customizations').select('*'),
      this.client
        .from('chat_messages')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(60),
      this.client
        .from('krusty_kash_config')
        .select('config, updated_at')
        .eq('id', 1)
        .maybeSingle(),
    ]);

    const rawLayout =
      (layoutRes.data?.layout as OfficeLayout | undefined) ?? createDefaultOfficeLayout();
    const layout = ensureLowerFloor(rawLayout);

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

    const kkRaw = kkConfigRes.data?.config as Partial<KrustyKashConfig> | undefined;
    const krustyKashConfig = normalizeKrustyKashConfig(
      kkRaw
        ? { ...kkRaw, updatedAt: kkConfigRes.data?.updated_at ?? kkRaw.updatedAt ?? '' }
        : null
    );

    return {
      layout,
      deskAssignments,
      deskCustomizations,
      chatMessages,
      whiteboardStrokes: [],
      whiteboardStickies: [],
      dartScores: [],
      golfScores: [],
      krustyKashConfig,
    };
  }

  private async hydrateSecondarySnapshot(): Promise<void> {
    if (this.intentionalDisconnect || !this.profile) return;
    try {
      const [strokesRes, stickiesRes, scoresRes, golfScoresRes] = await Promise.all([
        this.client
          .from('whiteboard_strokes')
          .select('*')
          .order('created_at', { ascending: true })
          .limit(500),
        this.client.from('whiteboard_stickies').select('*'),
        this.client
          .from('dart_scores')
          .select('*')
          .order('score', { ascending: false })
          .limit(15),
        this.client
          .from('golf_scores')
          .select('*')
          .order('total_strokes', { ascending: true })
          .order('hole_in_ones', { ascending: false })
          .order('created_at', { ascending: true })
          .limit(50),
      ]);

      if (this.intentionalDisconnect) return;

      const whiteboardStrokes: WhiteboardStroke[] = (strokesRes.data ?? []).map((r) => ({
        id: r.id,
        userId: r.user_id,
        color: r.color,
        width: r.width,
        points: r.points,
        createdAt: r.created_at,
      }));
      for (const stroke of whiteboardStrokes) {
        this.handlers.onWhiteboardStrokeSaved?.(stroke);
      }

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
      this.handlers.onWhiteboardStickiesUpdated?.(whiteboardStickies);

      const dartScores: DartScore[] = (scoresRes.data ?? []).map((r) => ({
        id: r.id,
        userId: r.user_id,
        playerName: r.player_name,
        score: r.score,
        createdAt: r.created_at,
      }));
      this.handlers.onDartScoresUpdated?.(dartScores);

      if (!golfScoresRes.error) {
        const golfScores: GolfScore[] = (golfScoresRes.data ?? []).map((r) => ({
          id: r.id,
          userId: r.user_id,
          playerName: r.player_name,
          totalStrokes: r.total_strokes,
          parTotal: r.par_total,
          holesPlayed: (r.holes_played === 3 ? 3 : 9) as 3 | 9,
          holeInOnes: r.hole_in_ones,
          chaosMode: Boolean(r.chaos_mode),
          multiplayer: Boolean(r.multiplayer),
          createdAt: r.created_at,
        }));
        this.handlers.onGolfScoresUpdated?.(golfScores);
      }
    } catch {
      // Ignore transient secondary hydration errors
    }
  }

  private async resyncColdState(): Promise<void> {
    if (this.intentionalDisconnect || !this.profile) return;
    try {
      const snap = await this.fetchCoreSnapshot();
      if (this.intentionalDisconnect) return;
      this.handlers.onLayoutUpdated?.(snap.layout);
      this.handlers.onDeskAssignmentsUpdated?.(snap.deskAssignments);
      for (const custom of Object.values(snap.deskCustomizations)) {
        this.handlers.onDeskCustomizationUpdated?.(custom);
      }
      this.handlers.onChatHistorySync?.(snap.chatMessages);
      this.handlers.onKrustyKashConfigUpdated?.(snap.krustyKashConfig);
      await this.hydrateSecondarySnapshot();
    } catch {
      // Ignore transient cold-state resync errors
    }
  }

  private async attachAndSubscribeChannel(waitForFirstSubscribe: boolean): Promise<void> {
    const profile = this.profile;
    if (!profile) return;

    const myGen = ++this.channelGen;
    const ch = this.client.channel('office:main', {
      config: {
        presence: { key: profile.id },
        broadcast: { self: false },
      },
    });
    this.channel = ch;

    ch
      .on('system', {}, (payload: { status?: string; extension?: string; message?: string }) => {
        if (myGen !== this.channelGen || this.intentionalDisconnect) return;
        if (payload?.status === 'error' && payload?.extension === 'system') {
          console.warn('[Realtime system error]', payload.message);
          const msg = (payload.message ?? '').toLowerCase();
          const delay = msg.includes('rate limit') || msg.includes('presence') ? 5000 : 1500;
          this.setConnectionStatus(navigator.onLine ? 'reconnecting' : 'offline');
          this.scheduleReconnect(delay);
        }
      })
      .on('presence', { event: 'sync' }, () => {
        if (myGen !== this.channelGen || !this.channel) return;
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
        const wt = payload as WalkTargetPayload;
        this.touchPeerFromBroadcast(
          wt.userId,
          wt.floorId ? { floorId: wt.floorId } : undefined
        );
        this.handlers.onWalkTarget?.(wt);
      })
      .on('broadcast', { event: 'vel_update' }, ({ payload }) => {
        const vel = payload as VelocityPayload;
        if (!vel.duelId) {
          this.touchPeerFromBroadcast(vel.userId, {
            x: vel.x,
            y: vel.y,
            dir: vel.dir,
            floor: vel.floor,
            floorId: vel.floorId,
            sittingChairId: vel.sittingChairId,
          });
        }
        this.handlers.onVelocityUpdate?.(vel);
      })
      .on('broadcast', { event: 'emote' }, ({ payload }) => {
        const em = payload as EmotePayload;
        this.touchPeerFromBroadcast(em.userId, { activeEmote: em.emote });
        this.handlers.onEmote?.(em);
      })
      .on('broadcast', { event: 'soundboard' }, ({ payload }) => {
        this.handlers.onSoundboard?.(payload as SoundboardPayload);
      })
      .on('broadcast', { event: 'wb_batch' }, ({ payload }) => {
        this.handlers.onWhiteboardBatch?.(payload as WhiteboardBatchPayload);
      })
      .on('broadcast', { event: 'wb_clear' }, () => {
        this.handlers.onWhiteboardCleared?.();
      })
      .on('broadcast', { event: 'jukebox_state' }, ({ payload }) => {
        this.handlers.onJukeboxState?.(
          payload as { playing: boolean; trackIndex: number; updatedBy: string }
        );
      })
      .on('broadcast', { event: 'attack' }, ({ payload }) => {
        this.handlers.onAttack?.(payload as AttackPayload);
      })
      .on('broadcast', { event: 'damage' }, ({ payload }) => {
        const dmg = payload as DamagePayload;
        if (!dmg.duelId && dmg.targetId) {
          this.touchPeerFromBroadcast(dmg.targetId, {
            hp: dmg.newHp,
            isDead: dmg.killed,
          });
        }
        this.handlers.onDamage?.(dmg);
      })
      .on('broadcast', { event: 'respawn' }, ({ payload }) => {
        const rsp = payload as RespawnPayload;
        if (rsp.userId) {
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
        this.handlers.onDuelInvite?.(payload as DuelInvitePayload);
      })
      .on('broadcast', { event: 'duel_response' }, ({ payload }) => {
        this.handlers.onDuelResponse?.(payload as DuelResponsePayload);
      })
      .on('broadcast', { event: 'duel_end' }, ({ payload }) => {
        this.handlers.onDuelEnd?.(payload as DuelEndPayload);
      })
      .on('broadcast', { event: 'hp_pack_spawn' }, ({ payload }) => {
        this.handlers.onHealthPackSpawn?.(payload as HealthPackSpawnPayload);
      })
      .on('broadcast', { event: 'hp_pack_pickup' }, ({ payload }) => {
        this.handlers.onHealthPackPickup?.(payload as HealthPackPickupPayload);
      })
      .on('broadcast', { event: 'golf_room_announce' }, ({ payload }) => {
        this.handlers.onGolfRoomAnnounce?.(payload as GolfRoomAnnouncePayload);
      })
      .on('broadcast', { event: 'golf_join' }, ({ payload }) => {
        this.handlers.onGolfJoin?.(payload as GolfJoinPayload);
      })
      .on('broadcast', { event: 'golf_start' }, ({ payload }) => {
        this.handlers.onGolfStart?.(payload as GolfStartPayload);
      })
      .on('broadcast', { event: 'golf_state' }, ({ payload }) => {
        this.handlers.onGolfState?.(payload as GolfStatePayload);
      })
      .on('broadcast', { event: 'golf_bump' }, ({ payload }) => {
        this.handlers.onGolfBump?.(payload as GolfBumpPayload);
      })
      .on('broadcast', { event: 'golf_chaos' }, ({ payload }) => {
        this.handlers.onGolfChaos?.(payload as GolfChaosPayload);
      })
      .on('broadcast', { event: 'golf_hole_advance' }, ({ payload }) => {
        this.handlers.onGolfHoleAdvance?.(payload as GolfHoleAdvancePayload);
      })
      .on('broadcast', { event: 'role_updated' }, ({ payload }) => {
        const p = payload as { userId?: string; role?: UserRole } | null;
        if (!p?.userId || !p?.role) return;
        if (this.profile && p.userId === this.profile.id) {
          this.profile = { ...this.profile, role: p.role };
        }
        this.handlers.onProfileRoleUpdated?.(p.userId, p.role);
      })
      .on('broadcast', { event: 'skin_updated' }, ({ payload }) => {
        const p = payload as { userId?: string; skin?: AvatarSkin } | null;
        if (!p?.userId || !p?.skin) return;
        if (this.profile && p.userId === this.profile.id) {
          this.profile = {
            ...this.profile,
            avatar: { ...this.profile.avatar, skin: p.skin },
          };
        }
        this.handlers.onProfileSkinUpdated?.(p.userId, p.skin);
      })
      .on('broadcast', { event: 'chat_deleted' }, ({ payload }) => {
        const p = payload as { messageId?: string } | null;
        if (p?.messageId) {
          this.handlers.onChatMessageDeleted?.(p.messageId);
        }
      })
      .on('broadcast', { event: 'krusty_kash_config' }, ({ payload }) => {
        this.handlers.onKrustyKashConfigUpdated?.(
          normalizeKrustyKashConfig(payload as Partial<KrustyKashConfig>)
        );
      })
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'krusty_kash_config' },
        (payload) => {
          const r = payload.new as {
            config?: Partial<KrustyKashConfig>;
            updated_at?: string;
          } | null;
          if (!r?.config) return;
          this.handlers.onKrustyKashConfigUpdated?.(
            normalizeKrustyKashConfig({
              ...r.config,
              updatedAt: r.updated_at ?? r.config.updatedAt ?? '',
            })
          );
        }
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'profiles' },
        (payload) => {
          const r = payload.new as {
            id?: string;
            role?: UserRole;
            avatar?: AvatarConfig;
            krusty_kash?: number;
          } | null;
          if (!r?.id) return;
          if (r.role) {
            if (this.profile && r.id === this.profile.id && this.profile.role !== r.role) {
              this.profile = { ...this.profile, role: r.role };
            }
            this.handlers.onProfileRoleUpdated?.(r.id, r.role);
          }
          const nextSkin = r.avatar?.skin;
          if (nextSkin) {
            if (
              this.profile &&
              r.id === this.profile.id &&
              (this.profile.avatar.skin ?? 'none') !== nextSkin
            ) {
              this.profile = {
                ...this.profile,
                avatar: { ...this.profile.avatar, skin: nextSkin },
              };
            }
            this.handlers.onProfileSkinUpdated?.(r.id, nextSkin);
          }
          if (typeof r.krusty_kash === 'number') {
            if (this.profile && r.id === this.profile.id) {
              this.profile = { ...this.profile, krustyKash: r.krusty_kash };
            }
            this.handlers.onProfileKrustyKashUpdated?.(r.id, r.krusty_kash);
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'office_layouts' },
        (payload) => {
          const next = (payload.new as { layout?: OfficeLayout } | null)?.layout;
          if (next) this.handlers.onLayoutUpdated?.(ensureLowerFloor(next));
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'desk_assignments' },
        async () => {
          const { data } = await this.client.from('desk_assignments').select('*');
          this.handlers.onDeskAssignmentsUpdated?.(
            (data ?? []).map((r) => ({
              deskId: r.desk_id,
              userId: r.user_id,
              ownerName: r.owner_name,
              claimedAt: r.claimed_at,
            }))
          );
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'desk_customizations' },
        (payload) => {
          const r = payload.new as {
            desk_id?: string;
            owner_id?: string;
            config?: DeskCustomization;
            updated_at?: string;
          } | null;
          if (r?.desk_id && r.config) {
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
          const r = payload.new as {
            id: string;
            user_id: string;
            author_name: string;
            author_color: string;
            text: string;
            created_at: string;
          };
          if (r.user_id === this.profile?.id) return;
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
          const r = payload.new as {
            id: string;
            user_id: string;
            color: string;
            width: number;
            points: { x: number; y: number }[];
            created_at: string;
          };
          if (r.user_id === this.profile?.id) return;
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
          const { data } = await this.client.from('whiteboard_stickies').select('*');
          this.handlers.onWhiteboardStickiesUpdated?.(
            (data ?? []).map((r) => ({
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
          const { data } = await this.client
            .from('dart_scores')
            .select('*')
            .order('score', { ascending: false })
            .limit(15);
          this.handlers.onDartScoresUpdated?.(
            (data ?? []).map((r) => ({
              id: r.id,
              userId: r.user_id,
              playerName: r.player_name,
              score: r.score,
              createdAt: r.created_at,
            }))
          );
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'golf_scores' },
        async () => {
          const { data, error } = await this.client
            .from('golf_scores')
            .select('*')
            .order('total_strokes', { ascending: true })
            .order('hole_in_ones', { ascending: false })
            .order('created_at', { ascending: true })
            .limit(50);
          if (error) return;
          this.handlers.onGolfScoresUpdated?.(
            (data ?? []).map((r) => ({
              id: r.id,
              userId: r.user_id,
              playerName: r.player_name,
              totalStrokes: r.total_strokes,
              parTotal: r.par_total,
              holesPlayed: (r.holes_played === 3 ? 3 : 9) as 3 | 9,
              holeInOnes: r.hole_in_ones,
              chaosMode: Boolean(r.chaos_mode),
              multiplayer: Boolean(r.multiplayer),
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
        if (myGen !== this.channelGen || this.intentionalDisconnect) {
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
          this.scheduleTrack(Date.now() - this.lastTrackAt > 1500);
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
  }

  async connect(
    profile: UserProfile,
    initialPresence: PresenceState,
    handlers: OfficeEventHandlers
  ): Promise<OfficeSnapshot> {
    await this.disconnect();
    this.intentionalDisconnect = false;
    this.hasSubscribedOnce = false;
    this.reconnectAttempt = 0;
    this.profile = profile;
    this.handlers = handlers;
    this.latestPresence = { ...initialPresence, lastSeen: Date.now() };
    this.activePeers.clear();
    this.activePeers.set(profile.id, this.latestPresence);
    this.lastKnownPeers.set(profile.id, this.latestPresence);

    const snap = await this.fetchCoreSnapshot();
    void this.hydrateSecondarySnapshot();
    void this.attachAndSubscribeChannel(false);

    // Keep Realtime WebSocket auth token fresh on token refreshes
    const { data: authListener } = this.client.auth.onAuthStateChange(
      (event, session) => {
        if (
          session?.access_token &&
          (event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN')
        ) {
          void this.client.realtime.setAuth(session.access_token);
        }
      }
    );
    this.authUnsubscribe = () => {
      authListener.subscription.unsubscribe();
    };

    // 15s connection health watchdog (only re-tracks when dirty or after 90s idle)
    this.keepaliveTimer = window.setInterval(() => {
      if (this.intentionalDisconnect || !this.profile) return;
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
      this.setConnectionStatus('offline');
    };
    const onOnline = () => {
      this.reconnectAttempt = 0;
      if (!this.isChannelJoined()) {
        this.scheduleReconnect(300);
      }
    };
    const onWake = () => {
      if (document.hidden || this.intentionalDisconnect || !this.profile) return;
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
    this.intentionalDisconnect = true;
    this.channelGen++;
    this.isReconnecting = false;
    this.hasSubscribedOnce = false;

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
    this.activePeers.clear();

    if (this.channel) {
      const ch = this.channel;
      this.channel = null;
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
        await this.client.removeChannel(ch);
      } catch {
        // Ignore teardown transport errors
      }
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

  broadcastSoundboard(payload: SoundboardPayload): void {
    this.sendBroadcast('soundboard', payload);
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

  broadcastGolfRoomAnnounce(payload: GolfRoomAnnouncePayload): void {
    this.sendBroadcast('golf_room_announce', payload);
  }

  broadcastGolfJoin(payload: GolfJoinPayload): void {
    this.sendBroadcast('golf_join', payload);
  }

  broadcastGolfStart(payload: GolfStartPayload): void {
    this.sendBroadcast('golf_start', payload);
  }

  broadcastGolfState(payload: GolfStatePayload): void {
    this.sendBroadcast('golf_state', payload);
  }

  broadcastGolfBump(payload: GolfBumpPayload): void {
    this.sendBroadcast('golf_bump', payload);
  }

  broadcastGolfChaos(payload: GolfChaosPayload): void {
    this.sendBroadcast('golf_chaos', payload);
  }

  broadcastGolfHoleAdvance(payload: GolfHoleAdvancePayload): void {
    this.sendBroadcast('golf_hole_advance', payload);
  }

  async saveLayout(layout: OfficeLayout): Promise<void> {
    if (!this.profile) throw new Error('Not signed in');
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
    // Release user's previous desk if any, then claim target desk
    await this.client.from('desk_assignments').delete().eq('user_id', userId);
    const { error } = await this.client.from('desk_assignments').insert({
      desk_id: deskId,
      user_id: userId,
      owner_name: ownerName,
    });
    if (error) throw new Error(error.message);

    const { data } = await this.client.from('desk_assignments').select('*');
    const next: DeskAssignment[] = (data ?? []).map((r) => ({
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

    const { data } = await this.client.from('desk_assignments').select('*');
    const next: DeskAssignment[] = (data ?? []).map((r) => ({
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
    this.handlers.onChatMessage?.(full);
    return full;
  }

  async saveWhiteboardStroke(
    stroke: Omit<WhiteboardStroke, 'createdAt'>
  ): Promise<void> {
    const { error } = await this.client.from('whiteboard_strokes').insert({
      id: stroke.id,
      user_id: stroke.userId,
      color: stroke.color,
      width: stroke.width,
      points: stroke.points,
    });
    if (error) throw new Error(error.message);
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

    const { data } = await this.client.from('whiteboard_stickies').select('*');
    const next: WhiteboardSticky[] = (data ?? []).map((r) => ({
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

    const { data } = await this.client.from('whiteboard_stickies').select('*');
    const next: WhiteboardSticky[] = (data ?? []).map((r) => ({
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

    const { data } = await this.client
      .from('dart_scores')
      .select('*')
      .order('score', { ascending: false })
      .limit(15);
    const next: DartScore[] = (data ?? []).map((r) => ({
      id: r.id,
      userId: r.user_id,
      playerName: r.player_name,
      score: r.score,
      createdAt: r.created_at,
    }));
    this.handlers.onDartScoresUpdated?.(next);
    return next;
  }

  async submitGolfScore(
    entry: Omit<GolfScore, 'id' | 'userId' | 'createdAt'>
  ): Promise<GolfScore[]> {
    if (!this.profile) throw new Error('Not signed in');
    const { error } = await this.client.from('golf_scores').insert({
      user_id: this.profile.id,
      player_name: entry.playerName.trim().slice(0, 40) || this.profile.displayName,
      total_strokes: Math.max(3, Math.min(150, Math.round(entry.totalStrokes))),
      par_total: Math.max(6, Math.min(60, Math.round(entry.parTotal))),
      holes_played: entry.holesPlayed === 3 ? 3 : 9,
      hole_in_ones: Math.max(0, Math.min(9, Math.round(entry.holeInOnes))),
      chaos_mode: Boolean(entry.chaosMode),
      multiplayer: Boolean(entry.multiplayer),
    });
    if (error) throw new Error(error.message);

    const { data } = await this.client
      .from('golf_scores')
      .select('*')
      .order('total_strokes', { ascending: true })
      .order('hole_in_ones', { ascending: false })
      .order('created_at', { ascending: true })
      .limit(50);
    const next: GolfScore[] = (data ?? []).map((r) => ({
      id: r.id,
      userId: r.user_id,
      playerName: r.player_name,
      totalStrokes: r.total_strokes,
      parTotal: r.par_total,
      holesPlayed: (r.holes_played === 3 ? 3 : 9) as 3 | 9,
      holeInOnes: r.hole_in_ones,
      chaosMode: Boolean(r.chaos_mode),
      multiplayer: Boolean(r.multiplayer),
      createdAt: r.created_at,
    }));
    this.handlers.onGolfScoresUpdated?.(next);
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

  async awardDuelKrustyKash(
    duelId: string,
    reason: 'ko' | 'forfeit' | 'disconnect'
  ): Promise<{ awarded: boolean; amount: number; balance: number }> {
    if (!this.profile) throw new Error('Not signed in');
    const { data, error } = await this.client.rpc('award_duel_krusty_kash', {
      p_duel_id: duelId,
      p_reason: reason,
    });
    if (error) throw new Error(error.message);
    const res = (data ?? {}) as {
      awarded?: boolean;
      amount?: number;
      balance?: number;
    };
    const balance =
      typeof res.balance === 'number' ? res.balance : this.profile.krustyKash;
    const awarded = Boolean(res.awarded);
    const amount = typeof res.amount === 'number' ? res.amount : awarded ? 1 : 0;
    this.profile = { ...this.profile, krustyKash: balance };
    if (this.latestPresence) {
      this.latestPresence = { ...this.latestPresence, krustyKash: balance };
      this.scheduleTrack(true);
    }
    this.handlers.onProfileKrustyKashUpdated?.(this.profile.id, balance);
    return { awarded, amount, balance };
  }

  async spinKrustyRoulette(req: RouletteSpinRequest): Promise<RouletteSpinResult> {
    if (!this.profile) throw new Error('Not signed in');
    const bet = Math.floor(req.bet);
    const { data, error } = await this.client.rpc('spin_krusty_roulette', {
      p_bet: bet,
      p_bet_type: req.betType,
      p_bet_number: req.betType === 'number' ? Math.floor(req.betNumber ?? 0) : null,
    });
    if (error) throw new Error(error.message);
    const res = (data ?? {}) as Partial<RouletteSpinResult>;
    const balance =
      typeof res.balance === 'number' ? res.balance : this.profile.krustyKash;
    const result: RouletteSpinResult = {
      pocket: typeof res.pocket === 'number' ? res.pocket : 0,
      color: (res.color === 'red' || res.color === 'black' ? res.color : 'green') as RouletteColor,
      won: Boolean(res.won),
      multiplier: typeof res.multiplier === 'number' ? res.multiplier : 0,
      bet: typeof res.bet === 'number' ? res.bet : bet,
      payout: typeof res.payout === 'number' ? res.payout : 0,
      net: typeof res.net === 'number' ? res.net : -bet,
      balance,
    };
    this.profile = { ...this.profile, krustyKash: balance };
    if (this.latestPresence) {
      this.latestPresence = { ...this.latestPresence, krustyKash: balance };
      this.scheduleTrack(true);
    }
    this.handlers.onProfileKrustyKashUpdated?.(this.profile.id, balance);
    return result;
  }

  async saveKrustyKashConfig(config: KrustyKashConfig): Promise<KrustyKashConfig> {
    const clean = normalizeKrustyKashConfig(config);
    const { data, error } = await this.client.rpc('set_krusty_kash_config', {
      p_config: clean,
    });
    if (error) throw new Error(error.message);
    const saved = normalizeKrustyKashConfig(
      (data ?? clean) as Partial<KrustyKashConfig>
    );
    this.sendBroadcast('krusty_kash_config', saved);
    this.handlers.onKrustyKashConfigUpdated?.(saved);
    return saved;
  }
}
