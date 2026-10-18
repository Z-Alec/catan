import { playerEntries } from './rules';
import type { Card, CardBundle, DevCard, DiceRoll, GameEvent, PlayerId, ProgressCard } from '@hexlands/engine';

export type LogPart =
  | { kind: 'text'; text: string }
  | { kind: 'player'; id: PlayerId }
  | { kind: 'cards'; cards: CardBundle }
  | { kind: 'card'; card: Card }
  | { kind: 'dice'; roll: DiceRoll };

export type LogLine = { tone: 'normal' | 'roll' | 'quiet' | 'highlight' | 'notice'; parts: LogPart[] };

export const DEV_LABEL: Record<DevCard, string> = {
  knight: 'Knight',
  victoryPoint: 'Victory Point',
  roadBuilding: 'Road Building',
  yearOfPlenty: 'Year of Plenty',
  monopoly: 'Monopoly',
};

const t = (text: string): LogPart => ({ kind: 'text', text });
const p = (id: PlayerId): LogPart => ({ kind: 'player', id });
const cards = (bundle: CardBundle): LogPart => ({ kind: 'cards', cards: bundle });
const line = (...parts: LogPart[]): LogLine => ({ tone: 'normal', parts });
const toned = (tone: LogLine['tone'], ...parts: LogPart[]): LogLine => ({ tone, parts });

function progressLabel(card: ProgressCard): string {
  return card.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
}

export function describeEvent(event: GameEvent): LogLine[] {
  switch (event.type) {
    case 'placed':
      return [line(p(event.player), t(` built a ${event.piece}`))];
    case 'rolled':
      return [toned('roll', p(event.player), t(' rolled '), { kind: 'dice', roll: event.roll })];
    case 'produced':
      return playerEntries(event.gains).map(([id, gained]) => line(p(id), t(' got '), cards(gained)));
    case 'bankShort':
      return [toned('quiet', t('The bank ran short of '), { kind: 'card', card: event.card })];
    case 'discarded':
      return [line(p(event.player), t(' discarded '), cards(event.cards))];
    case 'robberMoved':
      return [line(p(event.player), t(' moved the robber'))];
    case 'stole':
      return event.card
        ? [line(p(event.thief), t(' stole '), { kind: 'card', card: event.card }, t(' from '), p(event.victim))]
        : [line(p(event.thief), t(' stole a card from '), p(event.victim))];
    case 'boughtDev':
      return [line(p(event.player), t(' bought a development card'))];
    case 'playedDev':
      return [line(p(event.player), t(` played ${DEV_LABEL[event.card]}`))];
    case 'monopoly':
      return [line(p(event.player), t(` claimed ${event.total} `), { kind: 'card', card: event.card })];
    case 'yearOfPlenty':
      return [line(p(event.player), t(' took '), cards(event.cards), t(' from the bank'))];
    case 'bankTrade':
      return [line(p(event.player), t(' traded '), cards(event.give), t(' for '), cards(event.get))];
    case 'playerTrade':
      return [line(p(event.from), t(' gave '), cards(event.give), t(' to '), p(event.to), t(' for '), cards(event.get))];
    case 'tradeOffered':
      return [toned('quiet', p(event.from), t(' proposed a trade'))];
    case 'longestRoad':
      return [event.player ? toned('highlight', p(event.player), t(' took Longest Road')) : line(t('Longest Road is unclaimed'))];
    case 'largestArmy':
      return [event.player ? toned('highlight', p(event.player), t(' took Largest Army')) : line(t('Largest Army is unclaimed'))];
    case 'turnEnded':
      return event.auto ? [toned('quiet', p(event.player), t(' ran out of time'))] : [];
    case 'improved':
      return [line(p(event.player), t(` raised ${event.track} to level ${event.level}`))];
    case 'metropolis':
      return [toned('highlight', p(event.player), t(` built a ${event.track} metropolis`))];
    case 'barbariansAdvanced':
      return [toned('quiet', t(`Barbarians advance (${event.position})`))];
    case 'barbarianAttack':
      return [
        toned('highlight', t(`Barbarians attack: ${event.strength} vs ${event.defense}, ${event.won ? 'defended' : 'cities fall'}`)),
      ];
    case 'progressDrawn':
      return [line(p(event.player), t(` drew a ${event.track} card`))];
    case 'progressPlayed':
      return [line(p(event.player), t(` played ${progressLabel(event.card)}`))];
    case 'knight':
      return [line(p(event.player), t(` ${event.action} a knight`))];
    case 'gameOver':
      return [toned('highlight', p(event.winner), t(' won the game!'))];
    default: {
      const _exhaustive: never = event;
      return _exhaustive;
    }
  }
}
