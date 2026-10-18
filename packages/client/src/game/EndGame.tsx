import type { GameView, PlayerId, PublicPlayer, Stats } from '@hexlands/engine';
import { PLAYER_HEX } from '../ui/palette';
import { bundleSize, pips } from './rules';

const ROLL_VALUES = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const LONGEST_ROAD_VP = 2;
const LARGEST_ARMY_VP = 2;

interface Breakdown {
  player: PublicPlayer;
  total: number;
  parts: { label: string; vp: number }[];
}

function breakdown(view: GameView, player: PublicPlayer): Breakdown {
  const total = player.vp ?? player.publicVp;
  const parts = [
    { label: 'Settlements', vp: player.settlements.length },
    { label: 'Cities', vp: player.cities.length * 2 },
    { label: 'Longest Road', vp: view.longestRoad === player.id ? LONGEST_ROAD_VP : 0 },
    { label: 'Largest Army', vp: view.largestArmy === player.id ? LARGEST_ARMY_VP : 0 },
  ];
  const known = parts.reduce((s, p) => s + p.vp, 0);
  parts.push({ label: 'VP cards', vp: Math.max(0, total - known) });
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
  const rows = view.players.map((p) => breakdown(view, p)).sort((a, b) => b.total - a.total);
  const champion = view.players.find((p) => p.id === winner);
  const stats = view.stats;
  return (
    <div className="modal-backdrop endgame-backdrop">
      <div className="modal wide endgame" role="dialog" aria-modal>
        <header className="endgame-hero" style={{ '--player': champion ? PLAYER_HEX[champion.color] : '#fff' }}>
          <svg width={54} height={54} viewBox="0 0 24 24" aria-hidden>
            <path d="M4 18V8l4 4 4-7 4 7 4-4v10z" fill="#f5cf55" stroke="#1f1a14" strokeWidth={1.3} strokeLinejoin="round" />
          </svg>
          <div>
            <h2>{champion?.name ?? 'Someone'} wins!</h2>
            <p className="muted">Turn {view.turnNumber}</p>
          </div>
        </header>
        <div className="endgame-grid">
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
                    <td className="num">{statFor(stats?.resourcesStolen, player.id) ?? '–'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {stats && <RollChart rolls={stats.rolls} />}
        </div>
        <footer className="modal-actions">
          {isHost ? (
            <button type="button" className="btn primary" onClick={onBackToLobby}>
              Back to lobby
            </button>
          ) : (
            <span className="muted">Waiting for the host to return everyone to the lobby</span>
          )}
        </footer>
      </div>
    </div>
  );
}
