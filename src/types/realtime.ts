import type { UserStatus, HeldItem, EmoteId, Direction, AvatarConfig } from './avatar';
import type { UserRole } from './backend';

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
  sittingChairId: string | null;
  activeEmote: EmoteId | null;
  floorId?: string;
  hp?: number;
  maxHp?: number;
  isDead?: boolean;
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
  | 'bubble_wand'
  | 'star_smash'
  | 'pixel_sword'
  | 'shuriken'
  | 'arcane_staff'
  | 'pixel_bow'
  | 'plasma_hammer';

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
  combo?: 0 | 1;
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
  healAmount?: number;
  sentAt: number;
}

export interface WalkTargetPayload {
  userId: string;
  fromX: number;
  fromY: number;
  toTileX: number;
  toTileY: number;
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
  sittingChairId: string | null;
  seq: number;
  floorId?: string;
  duelId?: string;
  hp?: number;
}

export interface EmotePayload {
  userId: string;
  emote: EmoteId | null;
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
