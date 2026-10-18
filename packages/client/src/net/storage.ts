import type { RoomId, SessionToken } from '@hexlands/engine';

const NAME_KEY = 'hexlands:name';
const tokenKey = (room: RoomId) => `hexlands:token:${room}`;

export function loadName(): string {
  return localStorage.getItem(NAME_KEY) ?? '';
}

export function saveName(name: string): void {
  localStorage.setItem(NAME_KEY, name);
}

export function loadToken(room: RoomId): SessionToken | null {
  const raw = localStorage.getItem(tokenKey(room));
  return raw === null ? null : asSessionToken(raw);
}

export function saveToken(room: RoomId, token: SessionToken): void {
  localStorage.setItem(tokenKey(room), token);
}

export function asRoomId(raw: string): RoomId {
  return raw as RoomId;
}

function asSessionToken(raw: string): SessionToken {
  return raw as SessionToken;
}
