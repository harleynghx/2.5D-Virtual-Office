import type { UserStatus, HeldItem, EmoteId, Direction, AvatarConfig } from './avatar';
import type { UserRole } from './backend';
import type { FloorLevel } from './office';
import type { MemeSoundId } from './soundboard';

export interface PresenceState {
  userId: string;
  displayName: string;
  roleTitle: string;
  role: UserRole;
  avatar: AvatarConfig;
  status: UserStatus;
  customStatus: string;
  heldItem: HeldItem;
  x: number;
  y: number;
  dir: Direction;
  floor?: FloorLevel;
  floorId?: string;
  sittingChairId: string | null;
  activeEmote: EmoteId | null;
  hp?: number;
  maxHp?: number;
  isDead?: boolean;
  krustyKash?: number;
  lastSeen: number;
}

export type WeaponId =
  | 'fists'
  | 'cap_shield'
  | 'web_shooter'
  | 'hulk_smash'
  | 'batarang'
  | 'saber_red'
  | 'saber_blue'
  | 'saber_green'
  | 'blaster'
  | 'doom_bolt';

export interface AttackPayload {
  attackId: string;
  attackerId: string;
  attackerName: string;
  weaponId: WeaponId;
  originX: number;
  originY: number;
  targetX: number;
  targetY: number;
  angle: number;
  pitch?: number;
  floor?: FloorLevel;
  duelId?: string;
  sentAt: number;
}

export interface DamagePayload {
  attackId: string;
  attackerId: string;
  attackerName: string;
  targetId: string;
  weaponId: WeaponId;
  amount: number;
  isCrit: boolean;
  isHeadshot?: boolean;
  newHp: number;
  knockbackX: number;
  knockbackY: number;
  killed: boolean;
  duelId?: string;
  sentAt: number;
}

export interface RespawnPayload {
  userId: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  duelId?: string;
  sentAt: number;
}

export interface DuelInvitePayload {
  duelId: string;
  fromId: string;
  fromName: string;
  fromAvatar: AvatarConfig;
  toId: string;
  toName: string;
  sentAt: number;
}

export interface DuelResponsePayload {
  duelId: string;
  accepted: boolean;
  responderId: string;
  responderName: string;
  sentAt: number;
}

export interface DuelEndPayload {
  duelId: string;
  winnerId: string | null;
  reason: 'ko' | 'forfeit' | 'disconnect';
  sentAt: number;
}

export interface HealthPackSpawnPayload {
  duelId: string;
  id: string;
  x: number;
  y: number;
  healAmount: number;
  sentAt: number;
}

export interface HealthPackPickupPayload {
  duelId: string;
  id: string;
  playerId: string;
  sentAt: number;
}

export interface WalkTargetPayload {
  userId: string;
  fromX: number;
  fromY: number;
  toTileX: number;
  toTileY: number;
  floor?: FloorLevel;
  toFloor?: FloorLevel;
  floorId?: string;
  sentAt: number;
}

export interface VelocityPayload {
  userId: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  dir: Direction;
  floor?: FloorLevel;
  floorId?: string;
  sittingChairId: string | null;
  seq: number;
  duelId?: string;
  hp?: number;
  yaw?: number;
  jumpY?: number;
  crouching?: boolean;
}

export interface EmotePayload {
  userId: string;
  emote: EmoteId | null;
  sentAt: number;
}

export interface SoundboardPayload {
  userId: string;
  senderName: string;
  soundId: MemeSoundId;
  sentAt: number;
}

export interface WhiteboardPoint {
  x: number;
  y: number;
}

export interface WhiteboardBatchPayload {
  strokeId: string;
  userId: string;
  color: string;
  width: number;
  points: WhiteboardPoint[];
  isEnd?: boolean;
}

export interface WhiteboardStroke {
  id: string;
  userId: string;
  color: string;
  width: number;
  points: WhiteboardPoint[];
  createdAt: string;
}

export interface WhiteboardSticky {
  id: string;
  userId: string;
  authorName: string;
  text: string;
  color: string;
  x: number;
  y: number;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  userId: string;
  authorName: string;
  authorColor: string;
  text: string;
  createdAt: string;
}

export interface DartScore {
  id: string;
  userId: string;
  playerName: string;
  score: number;
  createdAt: string;
}

export type GolfChaosItem = 'magnet' | 'shockwave' | 'freeze' | 'super_bounce' | 'brake';

export interface GolfScore {
  id: string;
  userId: string;
  playerName: string;
  totalStrokes: number;
  parTotal: number;
  holesPlayed: 3 | 9;
  holeInOnes: number;
  chaosMode: boolean;
  multiplayer: boolean;
  createdAt: string;
}

export interface GolfLobbyPlayer {
  userId: string;
  displayName: string;
  avatar: AvatarConfig;
  color: string;
}

export interface GolfRoomAnnouncePayload {
  roomId: string;
  hostId: string;
  hostName: string;
  hostAvatar: AvatarConfig;
  chaosMode: boolean;
  totalHoles: 3 | 9;
  status: 'lobby' | 'playing' | 'closed';
  players: GolfLobbyPlayer[];
  sentAt: number;
}

export interface GolfJoinPayload {
  roomId: string;
  userId: string;
  displayName: string;
  avatar: AvatarConfig;
  action: 'join' | 'leave';
  sentAt: number;
}

export interface GolfStartPayload {
  roomId: string;
  hostId: string;
  chaosMode: boolean;
  totalHoles: 3 | 9;
  players: GolfLobbyPlayer[];
  startedAt: number;
}

export interface GolfStatePayload {
  roomId: string;
  userId: string;
  displayName: string;
  holeIndex: number;
  bx: number;
  by?: number;
  bz: number;
  bvx: number;
  bvy?: number;
  bvz: number;
  px: number;
  pz: number;
  yaw: number;
  clubId?: string;
  strokes: number;
  sunk: boolean;
  swingAt?: number;
  chargePct?: number;
  swingSeq?: number;
  swingPower?: number;
  crouching?: boolean;
  cartId?: string | null;
  cartSeat?: 'driver' | 'passenger' | null;
  cartX?: number;
  cartZ?: number;
  cartYaw?: number;
  cartSpeed?: number;
  cartSteer?: number;
  hornSeq?: number;
  totalStrokes: number;
  sentAt: number;
}

export interface GolfBumpPayload {
  roomId: string;
  holeIndex: number;
  fromId: string;
  fromName: string;
  targetId: string;
  dvx: number;
  dvz: number;
  kind: 'collision' | 'shockwave';
  sentAt: number;
}

export interface GolfChaosPayload {
  roomId: string;
  holeIndex: number;
  fromId: string;
  fromName: string;
  item: GolfChaosItem;
  x: number;
  z: number;
  sentAt: number;
}

export interface GolfHoleAdvancePayload {
  roomId: string;
  nextHoleIndex: number;
  hostId: string;
  matchFinished?: boolean;
  sentAt: number;
}
