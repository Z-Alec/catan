import { describe, expect, it } from 'vitest';
import { PROGRESS_DECKS, type PlayableProgressCard, type ProgressCard, type TileId, type VertexId } from '@hexlands/engine';
import { advanceDraft, PROGRESS_BLURB, startProgress, type ProgressDraft } from './progressCards';

const tile = (n: number) => n as TileId;
const vertex = (n: number) => n as VertexId;

function draftOf(card: PlayableProgressCard): ProgressDraft {
  const start = startProgress(card);
  if (start.kind !== 'draft') throw new Error(`${card} plays instantly`);
  return start.draft;
}

describe('progress card plays', () => {
  it('every playable card in the decks either plays at once or opens a draft with a blurb', () => {
    const cards = Object.values(PROGRESS_DECKS).flatMap((deck) => Object.keys(deck) as ProgressCard[]);
    const isPlayable = (card: ProgressCard): card is PlayableProgressCard => card !== 'printer' && card !== 'constitution';
    for (const card of cards.filter(isPlayable)) {
      expect(startProgress(card).kind).toMatch(/play|draft/);
      expect(PROGRESS_BLURB[card].length).toBeGreaterThan(10);
    }
  });

  it('inventor needs two different tiles and sends them in pick order', () => {
    const first = advanceDraft(draftOf('inventor'), { kind: 'tile', tile: tile(3) });
    expect(first).toEqual({ kind: 'draft', draft: { card: 'inventor', first: 3 } });
    if (first.kind !== 'draft') throw new Error('expected a draft');
    expect(advanceDraft(first.draft, { kind: 'tile', tile: tile(3) })).toEqual({ kind: 'ignored' });
    expect(advanceDraft(first.draft, { kind: 'tile', tile: tile(8) })).toEqual({ kind: 'play', play: { card: 'inventor', tiles: [3, 8] } });
  });

  it('smith toggles knights, keeps at most two, and only confirms with one or more', () => {
    let draft = draftOf('smith');
    expect(advanceDraft(draft, { kind: 'confirm' })).toEqual({ kind: 'ignored' });
    for (const v of [1, 2, 3]) {
      const step = advanceDraft(draft, { kind: 'vertex', vertex: vertex(v) });
      if (step.kind !== 'draft') throw new Error('expected a draft');
      draft = step.draft;
    }
    expect(draft).toEqual({ card: 'smith', knights: [2, 3] });
    const untoggled = advanceDraft(draft, { kind: 'vertex', vertex: vertex(2) });
    expect(untoggled).toEqual({ kind: 'draft', draft: { card: 'smith', knights: [3] } });
    expect(advanceDraft(draft, { kind: 'confirm' })).toEqual({ kind: 'play', play: { card: 'smith', knights: [2, 3] } });
  });

  it('alchemist waits for both dice', () => {
    const red = advanceDraft(draftOf('alchemist'), { kind: 'die', die: 'red', value: 4 });
    expect(red).toEqual({ kind: 'draft', draft: { card: 'alchemist', red: 4, yellow: null } });
    if (red.kind !== 'draft') throw new Error('expected a draft');
    expect(advanceDraft(red.draft, { kind: 'die', die: 'yellow', value: 2 })).toEqual({ kind: 'play', play: { card: 'alchemist', red: 4, yellow: 2 } });
  });

  it('monopolies only accept the right kind of card', () => {
    expect(advanceDraft(draftOf('resourceMonopoly'), { kind: 'card', card: 'cloth' })).toEqual({ kind: 'ignored' });
    expect(advanceDraft(draftOf('resourceMonopoly'), { kind: 'card', card: 'ore' })).toEqual({ kind: 'play', play: { card: 'resourceMonopoly', resource: 'ore' } });
    expect(advanceDraft(draftOf('tradeMonopoly'), { kind: 'card', card: 'ore' })).toEqual({ kind: 'ignored' });
    expect(advanceDraft(draftOf('tradeMonopoly'), { kind: 'card', card: 'paper' })).toEqual({ kind: 'play', play: { card: 'tradeMonopoly', commodity: 'paper' } });
  });

  it('a wrong pick kind leaves a board-targeted draft untouched', () => {
    expect(advanceDraft(draftOf('bishop'), { kind: 'vertex', vertex: vertex(1) })).toEqual({ kind: 'ignored' });
    expect(advanceDraft(draftOf('diplomat'), { kind: 'edge', edge: 5 as never })).toEqual({ kind: 'play', play: { card: 'diplomat', road: 5 } });
  });
});
