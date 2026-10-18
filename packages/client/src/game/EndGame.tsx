import { useState } from 'react';
import { INCOME_SOURCES, TRACKS, type GameView, type IncomeSource, type PlayerId, type PublicPlayer, type Stats } from '@hexlands/engine';
import { navigate } from '../router';
import { CardIcon } from '../ui/CardIcon';
import { PLAYER_HEX } from '../ui/palette';
import { TRACK_LABEL } from './ck/progressCards';
import { bundleSize, cardsInPlay, pips } from './rules';

type Tab = 'overview' | 'dice' | 'resources' | 'income' | 'activity';
const TABS: [Tab, string][] = [
  ['overview', 'Overview'],
  ['dice', 'Dice'],
  ['resources', 'Resources'],
  ['income', 'Income'],
  ['activity', 'Activity'],
];

const INCOME_LABEL: Record<IncomeSource, string> = {
  roll: 'Dice',
  steal: 'Robbing',
  trade: 'Trading',
  cards: 'Card effects',
};

function duration(view: GameView): string {
  const first = view.log[0]?.at;
  const last = view.log[view.log.length - 1]?.at;
  if (first === undefined || last === undefined) return '0:00';
  const seconds = Math.round((last - first) / 1000);
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const sec = String(seconds % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

function Who({ player }: { player: PublicPlayer }) {
  return (
    <>
      <span className="swatch" style={{ '--player': PLAYER_HEX[player.color] }} /> {player.name}
    </>
  );
}

const ROLL_VALUES = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const LONGEST_ROAD_VP = 2;
const LARGEST_ARMY_VP = 2;
const METROPOLIS_VP = 2;
const MERCHANT_VP = 1;

interface Breakdown {
  player: PublicPlayer;
  total: number;
  parts: { label: string; vp: number }[];
}

function ckParts(view: GameView, player: PublicPlayer): { label: string; vp: number }[] {
  const ck = player.ck;
  if (!ck || !view.ck) return [{ label: 'Largest Army', vp: view.largestArmy === player.id ? LARGEST_ARMY_VP : 0 }];
  const metropolises = TRACKS.filter((t) => view.ck?.metropolises[t]?.owner === player.id);
  return [
    ...metropolises.map((t) => ({ label: `${TRACK_LABEL[t]} metropolis`, vp: METROPOLIS_VP })),
    { label: 'Defender', vp: ck.defenderPoints },
    ...ck.vpCards.map((card) => ({ label: card === 'printer' ? 'Printer' : 'Constitution', vp: 1 })),
    { label: 'Merchant', vp: view.ck.merchant?.owner === player.id ? MERCHANT_VP : 0 },
  ];
}

function breakdown(view: GameView, player: PublicPlayer): Breakdown {
  const total = player.vp ?? player.publicVp;
  const parts = [
    { label: 'Settlements', vp: player.settlements.length },
    { label: 'Cities', vp: player.cities.length * 2 },
    { label: 'Longest Road', vp: view.longestRoad === player.id ? LONGEST_ROAD_VP : 0 },
    ...ckParts(view, player),
  ];
  const known = parts.reduce((s, p) => s + p.vp, 0);
  if (!view.ck) parts.push({ label: 'VP cards', vp: Math.max(0, total - known) });
  return { player, total, parts: parts.filter((p) => p.vp > 0) };
}

function RollChart({ rolls }: { rolls: Stats['rolls'] }) {
  const counts = ROLL_VALUES.map((v) => rolls[v] ?? 0);
  const totalRolls = counts.reduce((a, b) => a + b, 0);
  const expected = ROLL_VALUES.map((v) => (totalRolls * pips(v)) / 36);
  const top = Math.max(1, ...counts, ...expected);
  return (
    <figure className="roll-chart">
      <figcaption>
        Dice rolls <span className="muted">({totalRolls} total, ticks show the odds)</span>
      </figcaption>
      <div className="bars">
        {ROLL_VALUES.map((v, i) => (
          <div key={v} className="bar-col" title={`${v}: rolled ${counts[i]} times`}>
            <span className="bar-count">{counts[i]}</span>
            <div className="bar-track">
              <div className={`bar${v === 7 ? ' seven' : ''}`} style={{ height: `${((counts[i] ?? 0) / top) * 100}%` }} />
              <div className="bar-expected" style={{ bottom: `${((expected[i] ?? 0) / top) * 100}%` }} />
            </div>
            <span className="bar-label">{v}</span>
          </div>
        ))}
      </div>
    </figure>
  );
}

function statFor<T>(record: Record<PlayerId, T> | undefined, id: PlayerId): T | undefined {
  return record?.[id];
}

function ResourcesTable({ view, players, stats }: { view: GameView; players: PublicPlayer[]; stats: Stats }) {
  const cards = cardsInPlay(view);
  return (
    <table className="score-table">
      <thead>
        <tr>
          <th>Player</th>
          {cards.map((r) => (
            <th key={r} className="num">
              <CardIcon card={r} size={18} />
            </th>
          ))}
          <th className="num">Total</th>
        </tr>
      </thead>
      <tbody>
        {players.map((p) => {
          const gained = stats.resourcesGained[p.id] ?? {};
          return (
            <tr key={p.id}>
              <td>
                <Who player={p} />
              </td>
              {cards.map((r) => (
                <td key={r} className="num">
                  {gained[r] ?? 0}
                </td>
              ))}
              <td className="num">{bundleSize(gained)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function IncomeTable({ players, stats }: { players: PublicPlayer[]; stats: Stats }) {
  return (
    <table className="score-table">
      <thead>
        <tr>
          <th>Player</th>
          {INCOME_SOURCES.map((source) => (
            <th key={source} className="num">
              {INCOME_LABEL[source]}
            </th>
          ))}
          <th className="num">Total</th>
        </tr>
      </thead>
      <tbody>
        {players.map((p) => {
          const income = stats.income[p.id];
          return (
            <tr key={p.id}>
              <td>
                <Who player={p} />
              </td>
              {INCOME_SOURCES.map((source) => (
                <td key={source} className="num">
                  {income?.[source] ?? 0}
                </td>
              ))}
              <td className="num">{INCOME_SOURCES.reduce((sum, source) => sum + (income?.[source] ?? 0), 0)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function ActivityTable({ view, players, stats }: { view: GameView; players: PublicPlayer[]; stats: Stats }) {
  const ck = view.ck !== null;
  return (
    <table className="score-table">
      <thead>
        <tr>
          <th>Player</th>
          <th className="num">Trades</th>
          <th className="num">Cards stolen</th>
          {!ck && <th className="num">Dev cards bought</th>}
          <th className="num">{ck ? 'Progress cards played' : 'Cards played'}</th>
          <th className="num">{ck ? 'Knights on board' : 'Knights played'}</th>
          {ck && <th className="num">City walls</th>}
          <th className="num">Longest road</th>
        </tr>
      </thead>
      <tbody>
        {players.map((p) => (
          <tr key={p.id}>
            <td>
              <Who player={p} />
            </td>
            <td className="num">{stats.tradesMade[p.id] ?? 0}</td>
            <td className="num">{stats.income[p.id]?.steal ?? 0}</td>
            {!ck && <td className="num">{stats.devCardsBought[p.id] ?? 0}</td>}
            <td className="num">{stats.devCardsPlayed[p.id] ?? 0}</td>
            <td className="num">{ck ? p.ck?.knights.length ?? 0 : p.knightsPlayed}</td>
            {ck && <td className="num">{p.ck?.walls.length ?? 0}</td>}
            <td className="num">{p.longestRoadLength}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function EndGame({
  view,
  winner,
  isHost,
  onBackToLobby,
}: {
  view: GameView;
  winner: PlayerId;
  isHost: boolean;
  onBackToLobby: () => void;
}) {
  const [tab, setTab] = useState<Tab>('overview');
  const [peek, setPeek] = useState(false);
  const rows = view.players.map((p) => breakdown(view, p)).sort((a, b) => b.total - a.total);
  const ranked = rows.map((r) => r.player);
  const champion = view.players.find((p) => p.id === winner);
  const stats = view.stats;
  if (peek) {
    return (
      <button type="button" className="btn primary endgame-return" onClick={() => setPeek(false)}>
        Show results
      </button>
    );
  }
  return (
    <div className="modal-backdrop endgame-backdrop">
      <div className="modal wide endgame" role="dialog" aria-modal>
        <header className="endgame-hero" style={{ '--player': champion ? PLAYER_HEX[champion.color] : '#fff' }}>
          <svg width={54} height={54} viewBox="0 0 24 24" aria-hidden>
            <path d="M4 18V8l4 4 4-7 4 7 4-4v10z" fill="#f5cf55" stroke="#1f1a14" strokeWidth={1.3} strokeLinejoin="round" />
          </svg>
          <div>
            <h2>{champion?.name ?? 'Someone'} wins!</h2>
            <p className="muted">
              Time {duration(view)} · {view.turnNumber} turns
            </p>
          </div>
          <button type="button" className="btn small endgame-peek" onClick={() => setPeek(true)}>
            View board
          </button>
        </header>
        <nav className="tabs endgame-tabs" role="tablist">
          {TABS.map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} className={`tab${tab === id ? ' on' : ''}`} disabled={!stats && id !== 'overview'} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </nav>
        <div className="endgame-grid">
          {tab === 'dice' && stats && <RollChart rolls={stats.rolls} />}
          {tab === 'resources' && stats && <ResourcesTable view={view} players={ranked} stats={stats} />}
          {tab === 'income' && stats && <IncomeTable players={ranked} stats={stats} />}
          {tab === 'activity' && stats && <ActivityTable view={view} players={ranked} stats={stats} />}
          {tab === 'overview' && (
          <table className="score-table">
            <thead>
              <tr>
                <th>Player</th>
                <th>VP</th>
                <th>Breakdown</th>
                <th title="Resources gained">Gained</th>
                <th title="Trades made">Trades</th>
                <th title="Cards stolen">Steals</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ player, total, parts }) => {
                const gained = statFor(stats?.resourcesGained, player.id);
                return (
                  <tr key={player.id} className={player.id === winner ? 'winner' : ''}>
                    <td>
                      <span className="swatch" style={{ '--player': PLAYER_HEX[player.color] }} /> {player.name}
                    </td>
                    <td className="num">{total}</td>
                    <td className="parts">{parts.map((p) => `${p.label} ${p.vp}`).join(' · ')}</td>
                    <td className="num">{gained ? bundleSize(gained) : '–'}</td>
                    <td className="num">{statFor(stats?.tradesMade, player.id) ?? '–'}</td>
                    <td className="num">{statFor(stats?.income, player.id)?.steal ?? '–'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          )}
        </div>
        <footer className="modal-actions">
          <button type="button" className="btn" onClick={() => navigate('/')}>
            Home
          </button>
          {isHost ? (
            <button type="button" className="btn primary" onClick={onBackToLobby} title="Back to the lobby with the same players and settings">
              Rematch
            </button>
          ) : (
            <span className="muted">The host can start a rematch</span>
          )}
        </footer>
      </div>
    </div>
  );
}
