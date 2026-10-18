import { PROGRESS_LABEL } from './ck/progressCards';
import { playerEntries } from './rules';
import type { Card, CardBundle, DevCard, DiceRoll, GameEvent, KnightDeed, PlayerId, ProgressCard } from '@hexlands/engine';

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
  return PROGRESS_LABEL[card];
}

function playerList(ids: readonly PlayerId[]): LogPart[] {
  return ids.flatMap((id, i) => (i === 0 ? [p(id)] : [t(i === ids.length - 1 ? ' and ' : ', '), p(id)]));
}

const KNIGHT_DEED: Record<Exclude<KnightDeed, 'displaced'>, string> = {
  built: ' built a knight',
  activated: ' activated a knight',
  promoted: ' promoted a knight',
  moved: ' moved a knight',
  chasedRobber: ' chased the robber away with a knight',
  removed: ' removed a knight',
};

export type BarbarianOutcome = Extract<GameEvent, { type: 'barbarianAttack' }>;

function barbarianAttackLines(event: BarbarianOutcome): LogLine[] {
  const clash = toned('highlight', t(`Barbarians attack with ${event.strength} against ${event.defense} knights: `), t(event.won ? 'repelled' : 'cities fall'));
  if (event.won) {
    return event.defender ? [clash, toned('highlight', p(event.defender), t(' is the defender and earns 1 point'))] : [clash];
  }
  return event.losers.length > 0 ? [clash, line(...playerList(event.losers), t(' must give up a city'))] : [clash];
}

export function describeEvent(event: GameEvent): LogLine[] {
  switch (event.type) {
    case 'placed':
      return [line(p(event.player), t(event.piece === 'wall' ? ' built a city wall' : ` built a ${event.piece}`))];
    case 'rolled': {
      const face = event.roll.event;
      const die = face === null ? [] : [t(face === 'barbarian' ? ', the ship sails' : `, ${face} gate`)];
      return [toned('roll', p(event.player), t(' rolled '), { kind: 'dice', roll: event.roll }, ...die)];
    }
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
      return [
        line(p(event.from), t(' offers '), ...(event.to === 'anyone' ? [] : [p(event.to), t(' ')]), cards(event.give), t(' for '), cards(event.want)),
      ];
    case 'longestRoad':
      return [event.player ? toned('highlight', p(event.player), t(' took Longest Road')) : line(t('Longest Road is unclaimed'))];
    case 'largestArmy':
      return [event.player ? toned('highlight', p(event.player), t(' took Largest Army')) : line(t('Largest Army is unclaimed'))];
    case 'turnEnded':
      return event.auto ? [toned('quiet', p(event.player), t(' ran out of time'))] : [];
    case 'buildPassed':
      return [toned('quiet', p(event.player), t(event.auto ? ' ran out of time to build' : ' passed on building'))];
    case 'improved':
      return [line(p(event.player), t(` raised ${event.track} to level ${event.level}`))];
    case 'metropolis':
      return [
        event.takenFrom
          ? toned('highlight', p(event.player), t(` took the ${event.track} metropolis from `), p(event.takenFrom))
          : toned('highlight', p(event.player), t(` built a ${event.track} metropolis`)),
      ];
    case 'barbariansAdvanced':
      return [toned('quiet', t(`The barbarians advance to step ${event.position}`))];
    case 'barbarianAttack':
      return barbarianAttackLines(event);
    case 'cityLost':
      return [toned('notice', p(event.player), t(event.destroyed ? ' lost a city to the barbarians' : ' had a city reduced to a settlement by the barbarians'))];
    case 'vpCardRevealed':
      return [toned('highlight', p(event.player), t(` revealed ${progressLabel(event.card)} for 1 point`))];
    case 'progressDiscarded':
      return [line(p(event.player), t(` discarded a ${event.track} card`))];
    case 'progressTaken':
      return [line(p(event.thief), t(' took a progress card from '), p(event.victim))];
    case 'cardsGiven':
      return [line(p(event.from), t(` gave ${event.count} ${event.count === 1 ? 'card' : 'cards'} to `), p(event.to))];
    case 'aqueduct':
      return [line(p(event.player), t(' took '), { kind: 'card', card: event.card }, t(' from the aqueduct'))];
    case 'merchantPlaced':
      return [line(p(event.player), t(' placed the merchant'))];
    case 'tokensSwapped':
      return [line(t('Two number tokens swapped places'))];
    case 'roadRemoved':
      return [line(p(event.player), t(' lost a road'))];
    case 'progressDrawn':
      return [line(p(event.player), t(` drew a ${event.track} card`))];
    case 'progressPlayed':
      return [line(p(event.player), t(` played ${progressLabel(event.card)}`))];
    case 'knight':
      return [line(p(event.player), t(event.deed === 'displaced' ? ' had a knight pushed off its spot' : KNIGHT_DEED[event.deed]))];
    case 'gameOver':
      return [toned('highlight', p(event.winner), t(' won the game!'))];
    default: {
      const _exhaustive: never = event;
      return _exhaustive;
    }
  }
}
