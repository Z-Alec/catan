import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import * as engine from '@hexlands/engine';
import type { ServerMessage } from '@hexlands/engine';
import { startServer, type RunningServer } from './server.js';

let server: RunningServer;
let clientDir: string;
let base: string;

beforeAll(async () => {
  clientDir = await mkdtemp(join(tmpdir(), 'hexlands-client-'));
  await writeFile(join(clientDir, 'index.html'), '<h1>Hexlands</h1>');
  server = await startServer({ port: 0, host: '127.0.0.1', clientDir, minPlayers: 3, engine });
  base = `http://127.0.0.1:${server.port}`;
});

afterAll(async () => {
  await server.close();
  await rm(clientDir, { recursive: true });
});

function connect(): Promise<{ ws: WebSocket; next: (type: ServerMessage['type']) => Promise<ServerMessage> }> {
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws`);
  const inbox: ServerMessage[] = [];
  const waiting: (() => void)[] = [];
  ws.on('message', (data) => {
    inbox.push(JSON.parse(data.toString()) as ServerMessage);
    waiting.splice(0).forEach((wake) => wake());
  });
  const next = async (type: ServerMessage['type']): Promise<ServerMessage> => {
    for (;;) {
      const at = inbox.findIndex((m) => m.type === type);
      if (at !== -1) return inbox.splice(at, 1)[0]!;
      await new Promise<void>((wake) => waiting.push(wake));
    }
  };
  return new Promise((resolve, reject) => {
    ws.once('open', () => resolve({ ws, next }));
    ws.once('error', reject);
  });
}

describe('server', () => {
  it('creates a room and broadcasts room updates to both players', async () => {
    const created = await fetch(`${base}/api/rooms`, { method: 'POST' });
    expect(created.status).toBe(201);
    const { id } = (await created.json()) as { id: string };
    expect(id).toMatch(/^[A-Za-z0-9_-]{6,8}$/);

    const ann = await connect();
    ann.ws.send(JSON.stringify({ type: 'join', room: id, name: 'Ann', token: null }));
    const annJoined = await ann.next('joined');

    const ben = await connect();
    ben.ws.send(JSON.stringify({ type: 'join', room: id, name: 'Ben', token: null }));
    const benJoined = await ben.next('joined');
    const annUpdate = await ann.next('room');

    expect(annJoined.type === 'joined' && annJoined.room.host).toBe(annJoined.type === 'joined' && annJoined.you);
    expect(annUpdate.type === 'room' && annUpdate.room.seats.map((s) => s.name)).toEqual(['Ann', 'Ben']);
    expect(benJoined.type === 'joined' && benJoined.room.seats).toHaveLength(2);

    ben.ws.close();
    const afterLeave = await ann.next('room');
    expect(afterLeave.type === 'room' && afterLeave.room.seats.map((s) => s.connected)).toEqual([true, false]);

    ann.ws.send('not json');
    expect(await ann.next('error')).toEqual({ type: 'error', message: 'Message is not JSON' });
    ann.ws.close();
  });

  it('rejects joins to unknown rooms', async () => {
    const eve = await connect();
    eve.ws.send(JSON.stringify({ type: 'join', room: 'nope', name: 'Eve', token: null }));
    expect(await eve.next('error')).toEqual({ type: 'error', message: 'Room not found' });
    eve.ws.close();
  });

  it('serves the client with an SPA fallback for invite links', async () => {
    const page = await fetch(`${base}/room/abc123`);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain('Hexlands');
    const escape = await fetch(`${base}/..%2f..%2fpackage.json`);
    expect(await escape.text()).toContain('Hexlands');
  });
});
