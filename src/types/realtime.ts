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
  lastSeen: number;
}

export interface WalkTargetPayload {
  userId: string;
  fromX: number;
  fromY: number;
  toTileX: number;
  toTileY: number;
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
