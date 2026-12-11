import { describe, expect, it } from 'vitest';
import { placementHints, type Phase, type PlayerId } from '@hexlands/engine';
import { CK_VERTICES, ckFixtureView, FIXTURE_PEOPLE } from '../dev/fixture';
import { IDLE, uiReducer, type UiMode } from './mode';
import { boardTarget, turnPrompt } from './target';

const { YOU, MIRA } = FIXTURE_PEOPLE;
const MAIN: Phase = { kind: 'main' };

function targetFor(phase: Phase, mode: UiMode = IDLE, turn = 0) {
  const view = ckFixtureView(phase, turn);
  return { view, target: boardTarget(view, mode, placementHints(view, YOU)) };
}

describe('board targets in Cities & Knights phases', () => {
  it('offers the city step of the second setup round as a city placement', () => {
    const { target } = targetFor({ kind: 'setup', round: 2, step: 'city', lastVertex: null });
    expect(target.kind).toBe('vertex');
    if (target.kind !== 'vertex') return;
    expect(target.ghost).toBe('city');
    expect(target.pick(target.ids[0]!)).toEqual({ kind: 'action', action: { type: 'placeCity', vertex: target.ids[0] } });
  });

  it('lets the addressee act even when it is not their turn', () => {
    const { target } = targetFor({ kind: 'ckDeserter', victim: YOU, then: MAIN }, IDLE, 1);
    expect(target.kind).toBe('vertex');
    if (target.kind !== 'vertex') return;
    expect(target.ids.sort()).toEqual([CK_VERTICES.KNIGHT_A, CK_VERTICES.KNIGHT_B].sort());
    expect(target.pick(CK_VERTICES.KNIGHT_A)).toEqual({ kind: 'action', action: { type: 'removeKnight', vertex: CK_VERTICES.KNIGHT_A } });
  });

  it('shows nothing to players who are not asked', () => {
    const { target } = targetFor({ kind: 'ckLoseCity', pending: [MIRA], then: MAIN }, IDLE, 1);
    expect(target.kind).toBe('none');
  });

  it('walks knight moves in two picks', () => {
    const first = targetFor(MAIN, uiReducer(IDLE, { type: 'knightMove' }));
    expect(first.target.kind).toBe('vertex');
    if (first.target.kind !== 'vertex') return;
    expect(first.target.ids).toEqual([CK_VERTICES.KNIGHT_A]);
    const intent = first.target.pick(CK_VERTICES.KNIGHT_A);
    expect(intent).toEqual({ kind: 'ui', event: { type: 'knightMoveFrom', from: CK_VERTICES.KNIGHT_A } });
    if (intent.kind !== 'ui') return;
    const second = targetFor(MAIN, uiReducer(first.target ? { kind: 'knightMove', from: null } : IDLE, intent.event));
    expect(second.target.kind).toBe('vertex');
    if (second.target.kind !== 'vertex') return;
    expect(second.target.ids.length).toBeGreaterThan(0);
    expect(second.target.pick(second.target.ids[0]!)).toEqual({
      kind: 'action',
      action: { type: 'moveKnight', from: CK_VERTICES.KNIGHT_A, to: second.target.ids[0] },
    });
  });

  it('lets you act straight from the map when no button is pressed', () => {
    const { view, target } = targetFor(MAIN);
    const hints = placementHints(view, YOU);
    expect(target.kind).toBe('quick');
    if (target.kind !== 'quick') return;
    expect(target.roads).toEqual(hints.roads);
    expect(target.pickRoad(hints.roads[0]!)).toEqual({ kind: 'action', action: { type: 'placeRoad', edge: hints.roads[0] } });
    const knight = target.spots.find((s) => s.id === CK_VERTICES.KNIGHT_A)!;
    const move = knight.options.find((o) => o.label === 'Move knight')!;
    expect(move.intent).toEqual({ kind: 'ui', event: { type: 'knightMoveFrom', from: CK_VERTICES.KNIGHT_A } });
    if (move.intent.kind !== 'ui') return;
    expect(uiReducer(IDLE, move.intent.event)).toEqual({ kind: 'knightMove', from: CK_VERTICES.KNIGHT_A });
  });

  it('keeps the map quiet before the roll and on other turns', () => {
    expect(targetFor({ kind: 'preRoll' }).target.kind).toBe('none');
    expect(targetFor(MAIN, IDLE, 1).target.kind).toBe('none');
  });

  it('routes progress card picks through the draft', () => {
    const { target } = targetFor(MAIN, { kind: 'progress', draft: { card: 'engineer' } });
    expect(target.kind).toBe('vertex');
    if (target.kind !== 'vertex') return;
    expect(target.ids).toEqual([]);
    const medicine = targetFor(MAIN, { kind: 'progress', draft: { card: 'medicine' } }).target;
    if (medicine.kind !== 'vertex') throw new Error('expected vertices');
    expect(medicine.pick(medicine.ids[0]!)).toEqual({ kind: 'progress', pick: { kind: 'vertex', vertex: medicine.ids[0] } });
  });
});

describe('turn prompts', () => {
  it('addresses the asked player and names who everyone else waits for', () => {
    const asked = ckFixtureView({ kind: 'ckDisplacedKnight', owner: YOU, from: CK_VERTICES.KNIGHT_A, knight: { level: 2, active: true, activatedOnTurn: 1, promotedOnTurn: null }, then: MAIN }, 1);
    const prompt = turnPrompt(asked, IDLE);
    expect(prompt.yours).toBe(true);
    expect(prompt.buttons.map((b) => b.label)).toEqual(['Remove it instead']);
    const waiting = ckFixtureView({ kind: 'ckLoseCity', pending: [MIRA], then: MAIN }, 1);
    expect(turnPrompt(waiting, IDLE)).toMatchObject({ yours: false, text: 'Waiting for Mira to choose a city to lose' });
  });

  it('describes the special build phase from both sides', () => {
    const builder = ckFixtureView({ kind: 'specialBuild', builder: YOU, remaining: [] }, 1);
    expect(turnPrompt(builder, IDLE)).toMatchObject({ yours: true, text: 'Special build: buy what you can, then pass' });
    const watcher = ckFixtureView({ kind: 'specialBuild', builder: MIRA, remaining: [] }, 2);
    expect(turnPrompt(watcher, IDLE)).toMatchObject({ yours: false, text: 'Mira is building between turns' });
  });
});

describe('ui mode reducer', () => {
  it('drops a knight menu when the player can no longer build', () => {
    const open = uiReducer(IDLE, { type: 'openKnights' });
    expect(uiReducer(open, { type: 'sync', view: ckFixtureView(MAIN) })).toEqual(open);
    expect(uiReducer(open, { type: 'sync', view: ckFixtureView({ kind: 'preRoll' }) })).toEqual(IDLE);
    expect(uiReducer(open, { type: 'sync', view: ckFixtureView(MAIN, 1) })).toEqual(IDLE);
  });

  it('keeps a progress draft only on your pre-roll or main step', () => {
    const draft: UiMode = { kind: 'progress', draft: { card: 'alchemist', red: null, yellow: null } };
    expect(uiReducer(draft, { type: 'sync', view: ckFixtureView({ kind: 'preRoll' }) })).toEqual(draft);
    expect(uiReducer(draft, { type: 'sync', view: ckFixtureView({ kind: 'moveRobber', then: MAIN }) })).toEqual(IDLE);
    const other = 'p-mira' as PlayerId;
    expect(uiReducer(draft, { type: 'sync', view: { ...ckFixtureView(MAIN), you: other } })).toEqual(IDLE);
  });
});
