import { COSTS, PIECE_LIMITS, type CardBundle, type GameView, type PlacementHints, type PublicPlayer } from '@hexlands/engine';
import { Cost } from '../ActionBar';
import type { UiEvent } from '../mode';
import { canAfford, inMainTurn } from '../rules';

interface Entry {
  id: string;
  label: string;
  blurb: string;
  cost: CardBundle | null;
  enabled: boolean;
  why: string;
  event: UiEvent;
}

const count = (record: Partial<Record<number, unknown>>) => Object.keys(record).length;

export function knightEntries(view: GameView, player: PublicPlayer, hints: PlacementHints | null): Entry[] {
  const ck = player.ck;
  const hand = player.hand;
  const main = inMainTurn(view);
  const knights = ck?.knights ?? [];
  const basic = knights.filter((k) => k.level === 1).length;
  const movers = hints ? count(hints.knight.moves) + count(hints.knight.displace) : 0;
  const robberFree = (view.ck?.barbarianAttacks ?? 0) > 0;
  return [
    {
      id: 'build',
      label: 'Recruit',
      blurb: 'Place a rank 1 knight on a free corner of your roads',
      cost: COSTS.knight,
      enabled: (hints?.knights.length ?? 0) > 0,
      why: basic >= PIECE_LIMITS.knightsPerLevel ? 'Both rank 1 knights are out' : !canAfford(hand, COSTS.knight) ? 'Needs 1 wool and 1 ore' : 'No free corner on your roads',
      event: { type: 'place', piece: 'knight' },
    },
    {
      id: 'activate',
      label: 'Activate',
      blurb: 'An active knight defends against barbarians and can act next turn',
      cost: COSTS.activateKnight,
      enabled: (hints?.knight.activate.length ?? 0) > 0,
      why: knights.every((k) => k.active) ? (knights.length ? 'All your knights are active' : 'You have no knights') : 'Needs 1 grain',
      event: { type: 'knightDeed', deed: 'activate' },
    },
    {
      id: 'promote',
      label: 'Promote',
      blurb: 'Raise a knight one rank. Rank 3 needs the Fortress',
      cost: COSTS.promoteKnight,
      enabled: (hints?.knight.promote.length ?? 0) > 0,
      why: knights.length === 0 ? 'You have no knights' : !canAfford(hand, COSTS.promoteKnight) ? 'Needs 1 wool and 1 ore' : 'No knight can be promoted right now',
      event: { type: 'knightDeed', deed: 'promote' },
    },
    {
      id: 'move',
      label: 'Move',
      blurb: 'Move an active knight along your roads, or push a weaker enemy knight off',
      cost: null,
      enabled: main && movers > 0,
      why: !main ? 'Only on your main turn' : 'No active knight can move (knights rest the turn they wake)',
      event: { type: 'knightMove' },
    },
    {
      id: 'chase',
      label: 'Chase robber',
      blurb: 'An active knight next to the robber sends it elsewhere',
      cost: null,
      enabled: main && (hints?.knight.chaseRobber.length ?? 0) > 0,
      why: !robberFree ? 'The robber stays put until the first barbarian raid' : 'No active knight sits next to the robber',
      event: { type: 'knightDeed', deed: 'chase' },
    },
  ];
}

export function KnightMenu({ entries, dispatch }: { entries: Entry[]; dispatch: (e: UiEvent) => void }) {
  return (
    <section className="knight-menu" role="menu" aria-label="Knight actions">
      {entries.map((e) => (
        <button key={e.id} type="button" role="menuitem" className="knight-entry" disabled={!e.enabled} title={e.enabled ? e.blurb : e.why} onClick={() => dispatch(e.event)}>
          <span className="knight-entry-label">{e.label}</span>
          <small>{e.enabled ? e.blurb : e.why}</small>
          {e.cost && <Cost cost={e.cost} />}
        </button>
      ))}
    </section>
  );
}
