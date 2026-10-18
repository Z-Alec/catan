import type { Action, GameView, PlayerColor, PlayerId, Settings } from './types.js';

export type RoomId = string & { readonly __brand: 'RoomId' };
export type SessionToken = string & { readonly __brand: 'SessionToken' };

export type RoomStatus = 'lobby' | 'playing' | 'ended';

export interface Seat {
  id: PlayerId;
  name: string;
  color: PlayerColor;
  connected: boolean;
}

export interface RoomView {
  id: RoomId;
  host: PlayerId;
  seats: Seat[];
  settings: Settings;
  status: RoomStatus;
}

export interface ChatMessage {
  from: PlayerId;
  text: string;
  at: number;
}

export type ClientMessage =
  | { type: 'join'; room: RoomId; name: string; token: SessionToken | null }
  | { type: 'setName'; name: string }
  | { type: 'pickColor'; color: PlayerColor }
  | { type: 'updateSettings'; settings: Partial<Settings> }
  | { type: 'kick'; player: PlayerId }
  | { type: 'start' }
  | { type: 'action'; action: Action }
  | { type: 'chat'; text: string }
  | { type: 'backToLobby' };

export type ServerMessage =
  | { type: 'joined'; you: PlayerId; token: SessionToken; room: RoomView; chat: ChatMessage[] }
  | { type: 'room'; room: RoomView }
  | { type: 'game'; view: GameView; turnDeadline: number | null }
  | { type: 'chat'; message: ChatMessage }
  | { type: 'error'; message: string }
  | { type: 'kicked' };
