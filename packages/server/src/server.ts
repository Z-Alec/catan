import { randomBytes, randomInt } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import * as realEngine from '@hexlands/engine';
import { defaultSettings, type PlayerId, type RoomId, type SessionToken } from '@hexlands/engine';
import { parseClientMessage } from './parse.js';
import {
  createRoom,
  disconnect,
  expireTurn,
  handle,
  isAbandoned,
  type ConnId,
  type Engine,
  type Room,
  type RoomEnv,
  type Step,
} from './room.js';

export interface ServerOptions {
  port: number;
  host: string;
  clientDir: string;
  minPlayers: number;
  engine: Engine;
}

export interface RunningServer {
  port: number;
  close(): Promise<void>;
}

const MAX_ROOMS = 1000;
const MAX_MESSAGE_BYTES = 64 * 1024;
const SWEEP_EVERY_MS = 60 * 1000;
const HEARTBEAT_EVERY_MS = 30 * 1000;

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
};

export const DEFAULT_CLIENT_DIR = fileURLToPath(new URL('../../client/dist', import.meta.url));

export function defaultOptions(env: NodeJS.ProcessEnv): ServerOptions {
  return {
    port: Number(env.PORT ?? 3000),
    host: '0.0.0.0',
    clientDir: DEFAULT_CLIENT_DIR,
    minPlayers: env.DEV_ALLOW_2 === '1' ? 2 : 3,
    engine: realEngine,
  };
}

const randomId = (bytes: number) => randomBytes(bytes).toString('base64url');

interface Client {
  ws: WebSocket;
  room: RoomId | null;
  alive: boolean;
}

export function startServer(options: ServerOptions): Promise<RunningServer> {
  const rooms = new Map<RoomId, Room>();
  const timers = new Map<RoomId, { deadline: number; timer: NodeJS.Timeout }>();
  const clients = new Map<ConnId, Client>();

  const env = (): RoomEnv => ({
    engine: options.engine,
    now: Date.now(),
    minPlayers: options.minPlayers,
    newToken: () => randomId(18) as SessionToken,
    newPlayerId: () => randomId(6) as PlayerId,
    newSeed: () => randomInt(2 ** 31),
  });

  function commit(roomId: RoomId, step: Step): void {
    rooms.set(roomId, step.room);
    for (const { to, msg } of step.out) {
      const client = clients.get(to);
      if (client === undefined) continue;
      client.ws.send(JSON.stringify(msg));
      if (msg.type === 'kicked') {
        client.room = null;
        client.ws.close(4000, 'kicked');
      }
    }
    syncTimer(roomId, step.room.turnDeadline);
  }

  function syncTimer(roomId: RoomId, deadline: number | null): void {
    const current = timers.get(roomId);
    if (current?.deadline === deadline) return;
    if (current !== undefined) clearTimeout(current.timer);
    timers.delete(roomId);
    if (deadline === null) return;
    const timer = setTimeout(() => onDeadline(roomId), Math.max(0, deadline - Date.now()));
    timers.set(roomId, { deadline, timer });
  }

  function onDeadline(roomId: RoomId): void {
    timers.delete(roomId);
    const room = rooms.get(roomId);
    if (room === undefined) return;
    try {
      commit(roomId, expireTurn(room, env()));
    } catch (error) {
      console.error(`turn timeout failed in room ${roomId}`, error);
    }
  }

  function onMessage(conn: ConnId, client: Client, data: string): void {
    const parsed = parseClientMessage(data);
    if (!parsed.ok) return reply(client, parsed.error);
    const roomId = parsed.msg.type === 'join' ? parsed.msg.room : client.room;
    if (roomId === null) return reply(client, 'Join a room first');
    if (client.room !== null && client.room !== roomId) return reply(client, 'Already in another room');
    const room = rooms.get(roomId);
    if (room === undefined) return reply(client, 'Room not found');
    client.room = roomId;
    try {
      commit(roomId, handle(room, conn, parsed.msg, env()));
    } catch (error) {
      console.error(`message failed in room ${roomId}`, error);
      reply(client, 'Server error');
    }
  }

  function onClose(conn: ConnId, client: Client): void {
    clients.delete(conn);
    const room = client.room === null ? undefined : rooms.get(client.room);
    if (room !== undefined) commit(room.id, disconnect(room, conn, env()));
  }

  function sweep(): void {
    const now = Date.now();
    for (const room of rooms.values()) {
      if (!isAbandoned(room, now)) continue;
      syncTimer(room.id, null);
      rooms.delete(room.id);
    }
  }

  function newRoomId(): RoomId {
    for (;;) {
      const id = randomId(6) as RoomId;
      if (!rooms.has(id)) return id;
    }
  }

  function onHttp(req: IncomingMessage, res: ServerResponse): void {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (path === '/api/rooms' && req.method === 'POST') {
      if (rooms.size >= MAX_ROOMS) return sendJson(res, 503, { error: 'Too many rooms, try later' });
      const id = newRoomId();
      rooms.set(id, createRoom(id, defaultSettings(), Date.now()));
      return sendJson(res, 201, { id });
    }
    if (path.startsWith('/api/')) return sendJson(res, 404, { error: 'Not found' });
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: 'Method not allowed' });
    void serveStatic(options.clientDir, path, res);
  }

  const http = createServer(onHttp);
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });

  http.on('upgrade', (req, socket, head) => {
    if (new URL(req.url ?? '/', 'http://localhost').pathname !== '/ws') return socket.destroy();
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  wss.on('connection', (ws: WebSocket) => {
    const conn = randomId(9) as ConnId;
    const client: Client = { ws, room: null, alive: true };
    clients.set(conn, client);
    ws.on('pong', () => {
      client.alive = true;
    });
    ws.on('message', (data, isBinary) => {
      if (isBinary) return reply(client, 'Send text messages');
      onMessage(conn, client, data.toString());
    });
    ws.on('close', () => onClose(conn, client));
    ws.on('error', () => ws.terminate());
  });

  const heartbeat = setInterval(() => {
    for (const client of clients.values()) {
      if (!client.alive) {
        client.ws.terminate();
        continue;
      }
      client.alive = false;
      client.ws.ping();
    }
  }, HEARTBEAT_EVERY_MS);
  const sweeper = setInterval(sweep, SWEEP_EVERY_MS);
  heartbeat.unref();
  sweeper.unref();

  return new Promise((resolve, reject) => {
    http.once('error', reject);
    http.listen(options.port, options.host, () => {
      resolve({
        port: (http.address() as AddressInfo).port,
        close: () => {
          clearInterval(heartbeat);
          clearInterval(sweeper);
          for (const { timer } of timers.values()) clearTimeout(timer);
          for (const { ws } of clients.values()) ws.terminate();
          wss.close();
          return new Promise((done) => http.close(() => done()));
        },
      });
    });
  });
}

function reply(client: Client, message: string): void {
  client.ws.send(JSON.stringify({ type: 'error', message }));
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

async function serveStatic(root: string, path: string, res: ServerResponse): Promise<void> {
  const file = await findFile(root, path);
  if (file === null) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('Client not built. Run `npm run build` first.');
    return;
  }
  const immutable = file.includes(`${sep}assets${sep}`);
  res.writeHead(200, {
    'content-type': CONTENT_TYPES[extname(file)] ?? 'application/octet-stream',
    'cache-control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  createReadStream(file).pipe(res);
}

function decodePath(path: string): string | null {
  try {
    return decodeURIComponent(path);
  } catch {
    return null;
  }
}

async function findFile(root: string, path: string): Promise<string | null> {
  const decoded = decodePath(path);
  const candidate = decoded === null ? null : normalize(join(root, decoded));
  if (candidate !== null && candidate.startsWith(root + sep) && (await isFile(candidate))) return candidate;
  const index = join(root, 'index.html');
  return (await isFile(index)) ? index : null;
}

async function isFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}
