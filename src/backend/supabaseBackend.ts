import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';
import { createDefaultOfficeLayout } from '../data/defaultOffice';
import { DEFAULT_AVATAR_CONFIG, type AvatarConfig } from '../types/avatar';
import type {
  AuthCredentials,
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
    avatar: { ...DEFAULT_AVATAR_CONFIG, ...(row.avatar ?? {}) },
  };
}

export class SupabaseBackend implements OfficeBackend {
  readonly mode = 'supabase' as const;
  private client: SupabaseClient;
  private channel: RealtimeChannel | null = null;
  private profile: UserProfile | null = null;
  private handlers: OfficeEventHandlers = {};

  constructor(url: string, anonKey: string) {
    this.client = createClient(url, anonKey, {
      realtime: {
        params: {
          eventsPerSecond: 20,
        },
      },
    });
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

  async connect(
    profile: UserProfile,
    initialPresence: PresenceState,
    handlers: OfficeEventHandlers
  ): Promise<OfficeSnapshot> {
    await this.disconnect();
    this.profile = profile;
    this.handlers = handlers;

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
        .order('created_at', { ascending: true })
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

    const whiteboardStrokes: WhiteboardStroke[] = (strokesRes.data ?? []).map((r) => ({
      id: r.id,
      userId: r.user_id,
      color: r.color,
      width: r.width,
      points: r.points,
      createdAt: r.created_at,
    }));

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

    // Subscribe to Realtime channel (Presence + Broadcast + Postgres Changes)
    this.channel = this.client.channel('office:main', {
      config: {
        presence: { key: profile.id },
        broadcast: { self: false },
      },
    });

    this.channel
      .on('presence', { event: 'sync' }, () => {
        if (!this.channel) return;
        const raw = this.channel.presenceState<PresenceState>();
        const peers: Record<string, PresenceState> = {};
        for (const [key, list] of Object.entries(raw)) {
          if (list && list.length > 0) {
            peers[key] = list[0];
          }
        }
        this.handlers.onPresenceSync?.(peers);
      })
      .on('broadcast', { event: 'walk_target' }, ({ payload }) => {
        this.handlers.onWalkTarget?.(payload as WalkTargetPayload);
      })
      .on('broadcast', { event: 'vel_update' }, ({ payload }) => {
        this.handlers.onVelocityUpdate?.(payload as VelocityPayload);
      })
      .on('broadcast', { event: 'emote' }, ({ payload }) => {
        this.handlers.onEmote?.(payload as EmotePayload);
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
      .on('broadcast', { event: 'role_updated' }, ({ payload }) => {
        const p = payload as { userId?: string; role?: UserRole } | null;
        if (!p?.userId || !p?.role) return;
        if (this.profile && p.userId === this.profile.id) {
          this.profile = { ...this.profile, role: p.role };
        }
        this.handlers.onProfileRoleUpdated?.(p.userId, p.role);
      })
      .on('broadcast', { event: 'chat_deleted' }, ({ payload }) => {
        const p = payload as { messageId?: string } | null;
        if (p?.messageId) {
          this.handlers.onChatMessageDeleted?.(p.messageId);
        }
      })
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'profiles' },
        (payload) => {
          const r = payload.new as { id?: string; role?: UserRole } | null;
          if (!r?.id || !r?.role) return;
          if (this.profile && r.id === this.profile.id && this.profile.role !== r.role) {
            this.profile = { ...this.profile, role: r.role };
          }
          this.handlers.onProfileRoleUpdated?.(r.id, r.role);
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'office_layouts' },
        (payload) => {
          const next = (payload.new as { layout?: OfficeLayout } | null)?.layout;
          if (next) this.handlers.onLayoutUpdated?.(next);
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
      );

    await new Promise<void>((resolve) => {
      this.channel!.subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await this.channel?.track(initialPresence);
          resolve();
        }
      });
    });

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
    if (this.channel) {
      await this.client.removeChannel(this.channel);
      this.channel = null;
    }
  }

  async updatePresence(state: PresenceState): Promise<void> {
    await this.channel?.track(state);
  }

  broadcastWalkTarget(payload: WalkTargetPayload): void {
    this.channel?.send({
      type: 'broadcast',
      event: 'walk_target',
      payload,
    });
  }

  broadcastVelocity(payload: VelocityPayload): void {
    this.channel?.send({
      type: 'broadcast',
      event: 'vel_update',
      payload,
    });
  }

  broadcastEmote(payload: EmotePayload): void {
    this.channel?.send({
      type: 'broadcast',
      event: 'emote',
      payload,
    });
  }

  broadcastWhiteboardBatch(payload: WhiteboardBatchPayload): void {
    this.channel?.send({
      type: 'broadcast',
      event: 'wb_batch',
      payload,
    });
  }

  broadcastJukeboxState(state: {
    playing: boolean;
    trackIndex: number;
    updatedBy: string;
  }): void {
    this.channel?.send({
      type: 'broadcast',
      event: 'jukebox_state',
      payload: state,
    });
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
    this.channel?.send({ type: 'broadcast', event: 'wb_clear', payload: {} });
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
    this.channel?.send({
      type: 'broadcast',
      event: 'role_updated',
      payload: { userId: updated.id, role: updated.role },
    });
    this.handlers.onProfileRoleUpdated?.(updated.id, updated.role);
    return updated;
  }

  async deleteChatMessage(messageId: string): Promise<void> {
    const { error } = await this.client
      .from('chat_messages')
      .delete()
      .eq('id', messageId);
    if (error) throw new Error(error.message);
    this.channel?.send({
      type: 'broadcast',
      event: 'chat_deleted',
      payload: { messageId },
    });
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
