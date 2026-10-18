import { describe, expect, it } from 'vitest';
import { MAX_DISCARD_LIMIT, MAX_VP_TO_WIN, MIN_DISCARD_LIMIT, MIN_VP_TO_WIN } from '@hexlands/engine';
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
    expect(parse({ type: 'updateSettings', settings: { turnTimer: 30, hiddenBank: true } })).toEqual({
      ok: true,
      msg: { type: 'updateSettings', settings: { turnTimer: 30, hiddenBank: true } },
    });
  });

  it('accepts only the turn timer presets and the engine point and discard bounds', () => {
    const settings = (value: Record<string, unknown>) => parse({ type: 'updateSettings', settings: value }).ok;
    expect(settings({ turnTimer: 'off' })).toBe(true);
    expect(settings({ turnTimer: 120 })).toBe(true);
    expect(settings({ turnTimer: 45 })).toBe(false);
    expect(settings({ turnTimer: '60' })).toBe(false);
    expect(settings({ turnTimer: 'fast' })).toBe(false);
    expect(settings({ vpToWin: MIN_VP_TO_WIN })).toBe(true);
    expect(settings({ vpToWin: MAX_VP_TO_WIN + 1 })).toBe(false);
    expect(settings({ discardLimit: MIN_DISCARD_LIMIT - 1 })).toBe(false);
    expect(settings({ discardLimit: MAX_DISCARD_LIMIT })).toBe(true);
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
    expect(parse({ type: 'action', action: { type: 'chooseProgressCard', card: 'crane' } }).ok).toBe(false);
  });

  it('parses each progress card play into its own shape', () => {
    const play = (value: unknown) => parse({ type: 'action', action: { type: 'playProgress', play: value } });
    expect(play({ card: 'alchemist', red: 2, yellow: 6, extra: true })).toEqual({
      ok: true,
      msg: { type: 'action', action: { type: 'playProgress', play: { card: 'alchemist', red: 2, yellow: 6 } } },
    });
    expect(play({ card: 'inventor', tiles: [3, 7] }).ok).toBe(true);
    expect(play({ card: 'smith', knights: [4] }).ok).toBe(true);
    expect(play({ card: 'merchantFleet', good: 'paper' }).ok).toBe(true);
    expect(play({ card: 'alchemist', red: 7, yellow: 1 }).ok).toBe(false);
    expect(play({ card: 'inventor', tiles: [3] }).ok).toBe(false);
    expect(play({ card: 'smith', knights: [1, 2, 3] }).ok).toBe(false);
    expect(play({ card: 'tradeMonopoly', commodity: 'ore' }).ok).toBe(false);
    expect(play({ card: 'printer' }).ok).toBe(false);
  });

  it('parses the Cities & Knights prompts', () => {
    const action = (value: unknown) => parse({ type: 'action', action: value });
    expect(action({ type: 'relocateKnight', to: 9 })).toEqual({
      ok: true,
      msg: { type: 'action', action: { type: 'relocateKnight', to: 9 } },
    });
    expect(action({ type: 'relocateKnight', to: null }).ok).toBe(false);
    expect(action({ type: 'chaseRobber', knight: 5, tile: 2 })).toEqual({
      ok: true,
      msg: { type: 'action', action: { type: 'chaseRobber', knight: 5 } },
    });
    expect(action({ type: 'discardProgress', card: 'crane' }).ok).toBe(true);
    expect(action({ type: 'discardProgress', card: 'constitution' }).ok).toBe(false);
    expect(action({ type: 'stealProgress', card: 'printer' }).ok).toBe(false);
    expect(action({ type: 'answerHarbor', commodity: 'coin' }).ok).toBe(true);
    expect(action({ type: 'offerHarbor', resource: 'coin' }).ok).toBe(false);
    expect(action({ type: 'skip' }).ok).toBe(true);
  });
});
