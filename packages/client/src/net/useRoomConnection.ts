import { useCallback, useEffect, useReducer, useRef } from 'react';
import type {
  ChatMessage,
  ClientMessage,
  GameView,
  PlayerId,
  RoomId,
  RoomView,
  ServerMessage,
} from '@hexlands/engine';
import { loadToken, saveToken } from './storage';

export type LinkStatus = 'connecting' | 'open' | 'reconnecting' | 'kicked';

export interface LiveGame {
  view: GameView;
  turnDeadline: number | null;
}

export interface RoomSession {
  link: LinkStatus;
  you: PlayerId | null;
  room: RoomView | null;
  chat: ChatMessage[];
  game: LiveGame | null;
  error: { message: string; at: number } | null;
}

type SessionEvent = { type: 'link'; link: LinkStatus } | { type: 'server'; msg: ServerMessage };

const INITIAL: RoomSession = { link: 'connecting', you: null, room: null, chat: [], game: null, error: null };

function sessionReducer(state: RoomSession, event: SessionEvent): RoomSession {
  if (event.type === 'link') return state.link === 'kicked' ? state : { ...state, link: event.link };
  const msg = event.msg;
  switch (msg.type) {
    case 'joined':
      return { ...state, link: 'open', you: msg.you, room: msg.room, chat: msg.chat };
    case 'room':
      return { ...state, room: msg.room, game: msg.room.status === 'lobby' ? null : state.game };
    case 'game':
      return { ...state, game: { view: msg.view, turnDeadline: msg.turnDeadline } };
    case 'chat':
      return { ...state, chat: [...state.chat, msg.message] };
    case 'error':
      return { ...state, error: { message: msg.message, at: Date.now() } };
    case 'kicked':
      return { ...state, link: 'kicked' };
    default: {
      const _exhaustive: never = msg;
      return _exhaustive;
    }
  }
}

function parseServerMessage(raw: unknown): ServerMessage | null {
  if (typeof raw !== 'string') return null;
  try {
    const data: unknown = JSON.parse(raw);
    if (typeof data === 'object' && data !== null && 'type' in data && typeof data.type === 'string') {
      return data as ServerMessage;
    }
  } catch {
    return null;
  }
  return null;
}

const BASE_DELAY_MS = 400;
const MAX_DELAY_MS = 8000;

function backoff(attempt: number): number {
  const delay = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * 2 ** attempt);
  return delay / 2 + Math.random() * (delay / 2);
}

function socketUrl(): string {
  const scheme = window.location.protocol === 'https:' ? 'wss' : 'ws';
  return `${scheme}://${window.location.host}/ws`;
}

export function useRoomConnection(roomId: RoomId, name: string) {
  const [session, dispatch] = useReducer(sessionReducer, INITIAL);
  const socketRef = useRef<WebSocket | null>(null);
  const nameRef = useRef(name);
  nameRef.current = name;

  useEffect(() => {
    let attempt = 0;
    let retryTimer: number | undefined;
    let stopped = false;

    const connect = () => {
      const ws = new WebSocket(socketUrl());
      socketRef.current = ws;
      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'join',
            room: roomId,
            name: nameRef.current,
            token: loadToken(roomId),
          } satisfies ClientMessage),
        );
      };
      ws.onmessage = (e) => {
        const msg = parseServerMessage(e.data);
        if (!msg) return;
        if (msg.type === 'joined') {
          attempt = 0;
          saveToken(roomId, msg.token);
        }
        if (msg.type === 'kicked') stopped = true;
        dispatch({ type: 'server', msg });
      };
      ws.onclose = () => {
        if (socketRef.current === ws) socketRef.current = null;
        if (stopped) return;
        dispatch({ type: 'link', link: 'reconnecting' });
        retryTimer = window.setTimeout(connect, backoff(attempt++));
      };
    };

    connect();
    return () => {
      stopped = true;
      window.clearTimeout(retryTimer);
      socketRef.current?.close();
      socketRef.current = null;
    };
  }, [roomId]);

  const send = useCallback((msg: ClientMessage) => {
    const ws = socketRef.current;
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  }, []);

  return { session, send };
}

export type Send = (msg: ClientMessage) => void;
