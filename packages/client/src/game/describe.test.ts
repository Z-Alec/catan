import { describe, expect, it } from 'vitest';
import type { GameEvent, PlayerId, TradeId, VertexId } from '@hexlands/engine';
import { bundleEntries } from './rules';
import { describeEvent, type LogPart } from './describe';

const ADA = 'ada' as PlayerId;
const BO = 'bo' as PlayerId;
const NAMES: Record<string, string> = { ada: 'Ada', bo: 'Bo' };

function partText(part: LogPart): string {
  switch (part.kind) {
    case 'text':
      return part.text;
    case 'player':
      return NAMES[part.id]!;
    case 'cards':
      return bundleEntries(part.cards).map(([card, n]) => `${n} ${card}`).join(', ');
    case 'card':
      return part.card;
    case 'dice':
      return `${part.roll.red + part.roll.yellow}`;
  }
}

const read = (event: GameEvent) => describeEvent(event).map((l) => l.parts.map(partText).join(''));

describe('describeEvent', () => {
  it('spells out what a trade offer gives and wants', () => {
    const offer = { type: 'tradeOffered', trade: 1 as TradeId, from: ADA, give: { brick: 1 }, want: { ore: 1 } } as const;
    expect(read({ ...offer, to: 'anyone' })).toEqual(['Ada offers 1 brick for 1 ore']);
    expect(read({ ...offer, to: BO })).toEqual(['Ada offers Bo 1 brick for 1 ore']);
  });

  it('names who a metropolis was taken from', () => {
    const at = 3 as VertexId;
    expect(read({ type: 'metropolis', player: ADA, track: 'science', at, takenFrom: BO })).toEqual([
      'Ada took the science metropolis from Bo',
    ]);
    expect(read({ type: 'metropolis', player: ADA, track: 'science', at, takenFrom: null })).toEqual([
      'Ada built a science metropolis',
    ]);
  });

  it('reports the barbarian outcome and who pays for it', () => {
    expect(read({ type: 'barbarianAttack', strength: 4, defense: 2, won: false, losers: [ADA, BO], defender: null })).toEqual([
      'Barbarians attack with 4 against 2 knights: cities fall',
      'Ada and Bo must give up a city',
    ]);
  });
});
