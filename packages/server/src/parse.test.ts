import { describe, expect, it } from 'vitest';
import { MAX_CHAT, parseClientMessage } from './parse.js';

const parse = (value: unknown) => parseClientMessage(JSON.stringify(value));

describe('parseClientMessage', () => {
  it('accepts a join and trims the name', () => {
    expect(parse({ type: 'join', room: 'abc123', name: '  Ann ', token: null })).toEqual({
      ok: true,
      msg: { type: 'join', room: 'abc123', name: 'Ann', token: null },
    });
  });

  it('rejects text that is not JSON', () => {
    expect(parseClientMessage('{nope')).toEqual({ ok: false, error: 'Message is not JSON' });
  });

  it('rejects unknown message types', () => {
    expect(parse({ type: 'hack' }).ok).toBe(false);
    expect(parse(['join']).ok).toBe(false);
  });

  it('limits chat to 300 characters', () => {
    expect(parse({ type: 'chat', text: 'x'.repeat(MAX_CHAT) }).ok).toBe(true);
    expect(parse({ type: 'chat', text: 'x'.repeat(MAX_CHAT + 1) }).ok).toBe(false);
    expect(parse({ type: 'chat', text: '   ' }).ok).toBe(false);
  });

  it('rejects unknown colors and settings', () => {
    expect(parse({ type: 'pickColor', color: 'pink' }).ok).toBe(false);
    expect(parse({ type: 'updateSettings', settings: { maxPlayers: 9 } }).ok).toBe(false);
    expect(parse({ type: 'updateSettings', settings: { cheats: true } }).ok).toBe(false);
    expect(parse({ type: 'updateSettings', settings: { turnTimer: 'fast', hiddenBank: true } })).toEqual({
      ok: true,
      msg: { type: 'updateSettings', settings: { turnTimer: 'fast', hiddenBank: true } },
    });
  });

  it('parses actions into typed values and drops unknown fields', () => {
    expect(parse({ type: 'action', action: { type: 'placeRoad', edge: 4, extra: 1 } })).toEqual({
      ok: true,
      msg: { type: 'action', action: { type: 'placeRoad', edge: 4 } },
    });
    expect(parse({ type: 'action', action: { type: 'bankTrade', give: { ore: 4 }, get: { wool: 1 } } }).ok).toBe(true);
  });

  it('rejects malformed actions', () => {
    expect(parse({ type: 'action', action: { type: 'placeRoad', edge: '4' } }).ok).toBe(false);
    expect(parse({ type: 'action', action: { type: 'placeRoad', edge: -1 } }).ok).toBe(false);
    expect(parse({ type: 'action', action: { type: 'bankTrade', give: { gold: 1 }, get: {} } }).ok).toBe(false);
    expect(parse({ type: 'action', action: { type: 'discard', cards: { ore: 1.5 } } }).ok).toBe(false);
    expect(parse({ type: 'action', action: { type: 'teleport' } }).ok).toBe(false);
  });
});
