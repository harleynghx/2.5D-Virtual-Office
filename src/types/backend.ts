import type { AvatarConfig, AvatarSkin } from './avatar';
import type { RouletteSpinRequest, RouletteSpinResult } from '../data/roulette';
import type { KrustyKashConfig } from './krustyKash';
import type {
  DeskAssignment,
  DeskCustomization,
  OfficeLayout,
} from './office';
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
} from './realtime';

export type UserRole = 'owner' | 'admin' | 'member';

export type ConnectionStatus = 'connected' | 'reconnecting' | 'offline';

export function isAdminRole(role: UserRole): boolean {
  return role === 'owner' || role === 'admin';
}

export function isOwnerRole(role: UserRole): boolean {
  return role === 'owner';
}

export interface UserProfile {
  id: string;
  displayName: string;
  roleTitle: string;
  role: UserRole;
  avatar: AvatarConfig;
  krustyKash: number;
}

export interface AuthCredentials {
  email: string;
  password: string;
  displayName?: string;
  roleTitle?: string;
  inviteCode?: string;
  avatar?: AvatarConfig;
}

export interface OfficeSnapshot {
  layout: OfficeLayout;
  deskAssignments: DeskAssignment[];
  deskCustomizations: Record<string, DeskCustomization>;
  chatMessages: ChatMessage[];
  whiteboardStrokes: WhiteboardStroke[];
  whiteboardStickies: WhiteboardSticky[];
  dartScores: DartScore[];
  golfScores: GolfScore[];
  krustyKashConfig: KrustyKashConfig;
}

export interface OfficeEventHandlers {
  onPresenceSync?: (peers: Record<string, PresenceState>) => void;
  onWalkTarget?: (payload: WalkTargetPayload) => void;
  onVelocityUpdate?: (payload: VelocityPayload) => void;
  onEmote?: (payload: EmotePayload) => void;
  onSoundboard?: (payload: SoundboardPayload) => void;
  onWhiteboardBatch?: (payload: WhiteboardBatchPayload) => void;
  onWhiteboardCleared?: () => void;
  onLayoutUpdated?: (layout: OfficeLayout) => void;
  onDeskAssignmentsUpdated?: (assignments: DeskAssignment[]) => void;
  onDeskCustomizationUpdated?: (customization: DeskCustomization) => void;
  onDeskCustomizationDeleted?: (deskId: string) => void;
  onChatMessage?: (message: ChatMessage) => void;
  onChatHistorySync?: (messages: ChatMessage[]) => void;
  onChatMessageDeleted?: (messageId: string) => void;
  onProfileRoleUpdated?: (userId: string, role: UserRole) => void;
  onProfileSkinUpdated?: (userId: string, skin: AvatarSkin) => void;
  onProfileKrustyKashUpdated?: (userId: string, krustyKash: number) => void;
  onKrustyKashConfigUpdated?: (config: KrustyKashConfig) => void;
  onWhiteboardStrokeSaved?: (stroke: WhiteboardStroke) => void;
  onWhiteboardStickiesUpdated?: (stickies: WhiteboardSticky[]) => void;
  onDartScoresUpdated?: (scores: DartScore[]) => void;
  onGolfScoresUpdated?: (scores: GolfScore[]) => void;
  onGolfRoomAnnounce?: (payload: GolfRoomAnnouncePayload) => void;
  onGolfJoin?: (payload: GolfJoinPayload) => void;
  onGolfStart?: (payload: GolfStartPayload) => void;
  onGolfState?: (payload: GolfStatePayload) => void;
  onGolfBump?: (payload: GolfBumpPayload) => void;
  onGolfChaos?: (payload: GolfChaosPayload) => void;
  onGolfHoleAdvance?: (payload: GolfHoleAdvancePayload) => void;
  onJukeboxState?: (state: { playing: boolean; trackIndex: number; updatedBy: string }) => void;
  onAttack?: (payload: AttackPayload) => void;
  onDamage?: (payload: DamagePayload) => void;
  onRespawn?: (payload: RespawnPayload) => void;
  onDuelInvite?: (payload: DuelInvitePayload) => void;
  onDuelResponse?: (payload: DuelResponsePayload) => void;
  onDuelEnd?: (payload: DuelEndPayload) => void;
  onHealthPackSpawn?: (payload: HealthPackSpawnPayload) => void;
  onHealthPackPickup?: (payload: HealthPackPickupPayload) => void;
  onConnectionStatusChange?: (status: ConnectionStatus) => void;
}

export interface OfficeBackend {
  readonly mode: 'demo' | 'supabase';

  // Auth & Profile
  restoreSession(): Promise<UserProfile | null>;
  signInDemo(displayName: string, roleTitle: string, avatar: AvatarConfig): Promise<UserProfile>;
  signInWithEmail(email: string, password: string): Promise<UserProfile>;
  signUpWithEmail(creds: AuthCredentials): Promise<UserProfile>;
  signInWithGitHub(): Promise<void>;
  signInWithGoogle(): Promise<void>;
  signOut(): Promise<void>;
  updateProfile(patch: Partial<Pick<UserProfile, 'displayName' | 'roleTitle' | 'avatar'>>): Promise<UserProfile>;
  setDemoRole?(role: UserRole): Promise<UserProfile>;
  listProfiles(): Promise<UserProfile[]>;
  setUserRole(userId: string, role: 'admin' | 'member'): Promise<UserProfile>;
  setUserSkin(userId: string, skin: AvatarSkin): Promise<UserProfile>;
  awardDuelKrustyKash(
    duelId: string,
    reason: 'ko' | 'forfeit' | 'disconnect'
  ): Promise<{ awarded: boolean; amount: number; balance: number }>;
  spinKrustyRoulette(req: RouletteSpinRequest): Promise<RouletteSpinResult>;
  grantDemoKrustyKash?(amount: number): Promise<number>;
  saveKrustyKashConfig(config: KrustyKashConfig): Promise<KrustyKashConfig>;
  getInviteCode(): Promise<string | null>;
  setInviteCode(code: string | null): Promise<string | null>;

  // Room Connection & Snapshot
  connect(profile: UserProfile, initialPresence: PresenceState, handlers: OfficeEventHandlers): Promise<OfficeSnapshot>;
  disconnect(): Promise<void>;
  reconnect(): Promise<void>;

  // Path 1: Ephemeral Presence
  updatePresence(state: PresenceState): Promise<void>;

  // Path 2: Throttled Broadcast Hot Path
  broadcastWalkTarget(payload: WalkTargetPayload): void;
  broadcastVelocity(payload: VelocityPayload): void;
  broadcastEmote(payload: EmotePayload): void;
  broadcastSoundboard(payload: SoundboardPayload): void;
  broadcastWhiteboardBatch(payload: WhiteboardBatchPayload): void;
  broadcastJukeboxState(state: { playing: boolean; trackIndex: number; updatedBy: string }): void;
  broadcastAttack(payload: AttackPayload): void;
  broadcastDamage(payload: DamagePayload): void;
  broadcastRespawn(payload: RespawnPayload): void;
  broadcastDuelInvite(payload: DuelInvitePayload): void;
  broadcastDuelResponse(payload: DuelResponsePayload): void;
  broadcastDuelEnd(payload: DuelEndPayload): void;
  broadcastHealthPackSpawn(payload: HealthPackSpawnPayload): void;
  broadcastHealthPackPickup(payload: HealthPackPickupPayload): void;
  broadcastGolfRoomAnnounce(payload: GolfRoomAnnouncePayload): void;
  broadcastGolfJoin(payload: GolfJoinPayload): void;
  broadcastGolfStart(payload: GolfStartPayload): void;
  broadcastGolfState(payload: GolfStatePayload): void;
  broadcastGolfBump(payload: GolfBumpPayload): void;
  broadcastGolfChaos(payload: GolfChaosPayload): void;
  broadcastGolfHoleAdvance(payload: GolfHoleAdvancePayload): void;

  // Path 3: Persistent Cold Path
  saveLayout(layout: OfficeLayout): Promise<void>;
  resetLayout(defaultLayout: OfficeLayout): Promise<void>;
  claimDesk(deskId: string, userId: string, ownerName: string): Promise<DeskAssignment[]>;
  unclaimDesk(deskId: string): Promise<DeskAssignment[]>;
  saveDeskCustomization(customization: DeskCustomization): Promise<DeskCustomization>;
  sendChatMessage(msg: Omit<ChatMessage, 'id' | 'createdAt'>): Promise<ChatMessage>;
  deleteChatMessage(messageId: string): Promise<void>;
  saveWhiteboardStroke(stroke: Omit<WhiteboardStroke, 'createdAt'>): Promise<void>;
  clearWhiteboard(): Promise<void>;
  upsertWhiteboardSticky(sticky: Omit<WhiteboardSticky, 'updatedAt'>): Promise<WhiteboardSticky[]>;
  deleteWhiteboardSticky(stickyId: string): Promise<WhiteboardSticky[]>;
  submitDartScore(score: number, playerName: string): Promise<DartScore[]>;
  submitGolfScore(entry: Omit<GolfScore, 'id' | 'userId' | 'createdAt'>): Promise<GolfScore[]>;
}
