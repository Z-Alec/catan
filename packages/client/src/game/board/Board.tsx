import { useMemo, useState } from 'react';
import {
  hexCenter,
  hexCorner,
  topology,
  type Action,
  type GameView,
  type PlayerColor,
  type Point,
  type Topology,
} from '@hexlands/engine';
import { PLAYER_HEX, TERRAIN_FILL } from '../../ui/palette';
import type { BoardTarget } from '../target';
import { City, NumberToken, PortMarker, Road, Robber, Settlement } from './Pieces';
import { TerrainArt } from './TerrainArt';

const S = 100;
const PORT_OFFSET = 0.62;
const MARGIN = 1.75;

const scale = (p: Point): Point => ({ x: p.x * S, y: p.y * S });

function hexPoints(center: Point, size = 1): string {
  return Array.from({ length: 6 }, (_, i) => {
    const c = hexCorner({ x: 0, y: 0 }, i);
    return `${(center.x + c.x * S * size).toFixed(1)},${(center.y + c.y * S * size).toFixed(1)}`;
  }).join(' ');
}

function viewBox(topo: Topology): string {
  const xs = topo.tileCenters.map((c) => c.x * S);
  const ys = topo.tileCenters.map((c) => c.y * S);
  const m = MARGIN * S;
  const minX = Math.min(...xs) - m;
  const minY = Math.min(...ys) - m;
  return `${minX} ${minY} ${Math.max(...xs) + m - minX} ${Math.max(...ys) + m - minY}`;
}

function portPlacement(topo: Topology, edge: number) {
  const [a, b] = topo.edgeVertices[edge]!;
  const pa = scale(topo.vertexPositions[a]!);
  const pb = scale(topo.vertexPositions[b]!);
  const tile = scale(topo.tileCenters[topo.edgeTiles[edge]![0]!]!);
  const mid = { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 };
  const dx = mid.x - tile.x;
  const dy = mid.y - tile.y;
  const len = Math.hypot(dx, dy);
  const at = { x: mid.x + (dx / len) * PORT_OFFSET * S, y: mid.y + (dy / len) * PORT_OFFSET * S };
  return { at, anchors: [pa, pb] as [Point, Point] };
}

interface Owners {
  vertex: Map<number, { color: PlayerColor; city: boolean }>;
  edge: Map<number, PlayerColor>;
}

function owners(view: GameView): Owners {
  const vertex: Owners['vertex'] = new Map();
  const edge: Owners['edge'] = new Map();
  for (const p of view.players) {
    p.settlements.forEach((v) => vertex.set(v, { color: p.color, city: false }));
    p.cities.forEach((v) => vertex.set(v, { color: p.color, city: true }));
    p.roads.forEach((e) => edge.set(e, p.color));
  }
  return { vertex, edge };
}

export interface BoardProps {
  view: GameView;
  target: BoardTarget;
  myColor: PlayerColor | null;
  onAct: (action: Action) => void;
}

export function Board({ view, target, myColor, onAct }: BoardProps) {
  const topo = topology(view.board.layout);
  const own = useMemo(() => owners(view), [view]);
  const [hover, setHover] = useState<number | null>(null);
  const rolled = view.lastRoll ? view.lastRoll.red + view.lastRoll.yellow : null;
  const ghost = myColor ? PLAYER_HEX[myColor] : '#ffffff';
  const centers = useMemo(() => new Map(view.board.tiles.map((t) => [t.id as number, scale(hexCenter(t))])), [view.board.tiles]);
  const centerOf = (id: number): Point => centers.get(id) ?? { x: 0, y: 0 };
  const robberTile = view.board.tiles.find((t) => t.id === view.robber);

  return (
    <svg className="board" viewBox={viewBox(topo)} preserveAspectRatio="xMidYMid meet" onMouseLeave={() => setHover(null)}>
      <defs>
        <filter id="tile-shadow" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="4" stdDeviation="4" floodColor="#0b2a3c" floodOpacity="0.45" />
        </filter>
      </defs>

      <g className="sea-rim">
        {view.board.tiles.map((t) => (
          <polygon key={t.id} points={hexPoints(centerOf(t.id), 1.22)} fill="#e7d3a1" />
        ))}
      </g>

      {view.board.ports.map((port) => {
        const { at, anchors } = portPlacement(topo, port.edge);
        return <PortMarker key={port.edge} at={at} anchors={anchors} kind={port.kind} />;
      })}

      <g filter="url(#tile-shadow)">
        {view.board.tiles.map((t) => {
          const c = centerOf(t.id);
          const fill = TERRAIN_FILL[t.terrain];
          return (
            <g key={t.id}>
              <polygon points={hexPoints(c)} fill={fill.base} stroke="#f1e2bb" strokeWidth={5} strokeLinejoin="round" />
              <polygon points={hexPoints(c, 0.86)} fill="none" stroke={fill.light} strokeOpacity={0.5} strokeWidth={2} />
              <g transform={`translate(${c.x} ${c.y})`}>
                <TerrainArt terrain={t.terrain} />
              </g>
            </g>
          );
        })}
      </g>

      {view.board.tiles.map((t) =>
        t.token === null ? null : (
          <NumberToken key={t.id} at={centerOf(t.id)} value={t.token} hot={t.token === rolled} />
        ),
      )}

      {robberTile && (
        <Robber
          at={(() => {
            const c = centerOf(robberTile.id);
            return robberTile.token === null ? c : { x: c.x - 38, y: c.y - 6 };
          })()}
        />
      )}

      {target.kind === 'tile' && (
        <TargetLayer topo={topo} centerOf={centerOf} target={target} hover={hover} setHover={setHover} ghost={ghost} onAct={onAct} />
      )}

      {[...own.edge].map(([e, color]) => {
        const [a, b] = topo.edgeVertices[e]!;
        return <Road key={e} from={scale(topo.vertexPositions[a]!)} to={scale(topo.vertexPositions[b]!)} fill={PLAYER_HEX[color]} />;
      })}

      {[...own.vertex].map(([v, { color, city }]) => {
        const at = scale(topo.vertexPositions[v]!);
        return city ? <City key={v} at={at} fill={PLAYER_HEX[color]} /> : <Settlement key={v} at={at} fill={PLAYER_HEX[color]} />;
      })}

      {target.kind !== 'tile' && (
        <TargetLayer topo={topo} centerOf={centerOf} target={target} hover={hover} setHover={setHover} ghost={ghost} onAct={onAct} />
      )}
    </svg>
  );
}

const EDGE_MARK_INSET = 0.3;

function EdgeMark({ from, to }: { from: Point; to: Point }) {
  const lerp = (t: number) => ({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });
  const a = lerp(EDGE_MARK_INSET);
  const b = lerp(1 - EDGE_MARK_INSET);
  return (
    <g className="target-edge-mark">
      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#1f1a14" strokeWidth={12} strokeLinecap="round" />
      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#ffffff" strokeWidth={7} strokeLinecap="round" />
    </g>
  );
}

function TargetLayer({
  topo,
  centerOf,
  target,
  hover,
  setHover,
  ghost,
  onAct,
}: {
  topo: Topology;
  centerOf: (id: number) => Point;
  target: BoardTarget;
  hover: number | null;
  setHover: (id: number | null) => void;
  ghost: string;
  onAct: (action: Action) => void;
}) {
  switch (target.kind) {
    case 'none':
      return null;
    case 'tile':
      return (
        <g className="targets">
          {target.ids.map((id) => (
            <polygon
              key={id}
              className="target-tile"
              points={hexPoints(centerOf(id), 0.92)}
              onMouseEnter={() => setHover(id)}
              onClick={() => onAct(target.act(id))}
            />
          ))}
        </g>
      );
    case 'edge':
      return (
        <g className="targets">
          {target.ids.map((id) => {
            const [a, b] = topo.edgeVertices[id]!;
            const from = scale(topo.vertexPositions[a]!);
            const to = scale(topo.vertexPositions[b]!);
            return (
              <g key={id} onMouseEnter={() => setHover(id)} onClick={() => onAct(target.act(id))} className="target-edge">
                {hover === id ? (
                  <Road from={from} to={to} fill={ghost} ghost />
                ) : (
                  <EdgeMark from={from} to={to} />
                )}
                <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} className="target-hit" />
              </g>
            );
          })}
        </g>
      );
    case 'vertex':
      return (
        <g className="targets">
          {target.ids.map((id) => {
            const at = scale(topo.vertexPositions[id]!);
            return (
              <g key={id} onMouseEnter={() => setHover(id)} onClick={() => onAct(target.act(id))} className="target-vertex">
                {hover === id ? (
                  target.piece === 'city' ? (
                    <City at={at} fill={ghost} ghost />
                  ) : (
                    <Settlement at={at} fill={ghost} ghost />
                  )
                ) : (
                  <circle cx={at.x} cy={at.y} r={9} className="target-vertex-mark" />
                )}
                <circle cx={at.x} cy={at.y} r={20} className="target-hit" />
              </g>
            );
          })}
        </g>
      );
    default: {
      const _exhaustive: never = target;
      return _exhaustive;
    }
  }
}
