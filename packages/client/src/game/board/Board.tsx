import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import {
  hexCenter,
  hexCorner,
  topology,
  TRACKS,
  type GameView,
  type ImprovementTrack,
  type PlayerColor,
  type Point,
  type Topology,
  type VertexId,
} from '@hexlands/engine';
import { PLAYER_HEX, TERRAIN_FILL } from '../../ui/palette';
import { knightsOnBoard, type PlacedKnight } from '../ck/boardQueries';
import type { BoardIntent, BoardTarget, QuickSpot, VertexGhost } from '../target';
import { Knight, Merchant, Metropolis, PickRing, Wall } from './CkPieces';
import { City, NumberToken, PortMarker, Road, Robber, Settlement } from './Pieces';
import { TerrainArt } from './TerrainArt';
import { useBoardZoom } from './useBoardZoom';
import { isUnzoomed, MAX_SCALE, type Box } from './zoom';

const S = 100;
const PORT_OFFSET = 0.5;
const MARGIN = 1.75;
const ROBBER_OFFSET = { x: -52, y: -6 };
const MERCHANT_OFFSET = { x: 54, y: -10 };

const scale = (p: Point): Point => ({ x: p.x * S, y: p.y * S });

function hexPoints(center: Point, size = 1): string {
  return Array.from({ length: 6 }, (_, i) => {
    const c = hexCorner({ x: 0, y: 0 }, i);
    return `${(center.x + c.x * S * size).toFixed(1)},${(center.y + c.y * S * size).toFixed(1)}`;
  }).join(' ');
}

function boardBox(topo: Topology): Box {
  const xs = topo.tileCenters.map((c) => c.x * S);
  const ys = topo.tileCenters.map((c) => c.y * S);
  const m = MARGIN * S;
  const x = Math.min(...xs) - m;
  const y = Math.min(...ys) - m;
  return { x, y, w: Math.max(...xs) + m - x, h: Math.max(...ys) + m - y };
}

const boardIdentity = (view: GameView) => `${view.board.layout}:${view.board.tiles.map((t) => `${t.terrain}${t.token ?? ''}`).join(',')}`;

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

type Building = { color: PlayerColor; kind: 'settlement' | 'city' | 'metropolis'; track: ImprovementTrack | null; walled: boolean };

interface Owners {
  vertex: Map<number, Building>;
  edge: Map<number, PlayerColor>;
  knights: PlacedKnight[];
  knightColor: Map<VertexId, PlayerColor>;
}

function owners(view: GameView): Owners {
  const vertex: Owners['vertex'] = new Map();
  const edge: Owners['edge'] = new Map();
  const metropolisTrack = new Map<VertexId, ImprovementTrack>();
  for (const t of TRACKS) {
    const m = view.ck?.metropolises[t];
    if (m) metropolisTrack.set(m.vertex, t);
  }
  const colorOf = new Map(view.players.map((p) => [p.id, p.color]));
  for (const p of view.players) {
    const walls = new Set(p.ck?.walls ?? []);
    p.settlements.forEach((v) => vertex.set(v, { color: p.color, kind: 'settlement', track: null, walled: false }));
    p.cities.forEach((v) => {
      const track = metropolisTrack.get(v) ?? null;
      vertex.set(v, { color: p.color, kind: track ? 'metropolis' : 'city', track, walled: walls.has(v) });
    });
    p.roads.forEach((e) => edge.set(e, p.color));
  }
  const knights = knightsOnBoard(view);
  const knightColor = new Map(knights.map((k) => [k.vertex, colorOf.get(k.owner) ?? 'white']));
  return { vertex, edge, knights, knightColor };
}

export interface BoardProps {
  view: GameView;
  target: BoardTarget;
  myColor: PlayerColor | null;
  onIntent: (intent: BoardIntent) => void;
}

export function Board({ view, target, myColor, onIntent }: BoardProps) {
  const topo = topology(view.board.layout);
  const own = useMemo(() => owners(view), [view]);
  const [hover, setHover] = useState<number | null>(null);
  const [menu, setMenu] = useState<QuickMenuState | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  useEffect(closeMenu, [view, closeMenu]);
  const rolled = view.lastRoll ? view.lastRoll.red + view.lastRoll.yellow : null;
  const ghost = myColor ? PLAYER_HEX[myColor] : '#ffffff';
  const centers = useMemo(() => new Map(view.board.tiles.map((t) => [t.id as number, scale(hexCenter(t))])), [view.board.tiles]);
  const centerOf = (id: number): Point => centers.get(id) ?? { x: 0, y: 0 };
  const robberTile = view.board.tiles.find((t) => t.id === view.robber);
  const merchant = view.ck?.merchant ?? null;
  const merchantColor = merchant ? view.players.find((p) => p.id === merchant.owner)?.color ?? 'white' : null;
  const colorOf = new Map(view.players.map((p) => [p.id, p.color]));
  const layerProps = { topo, centerOf, target, hover, setHover, ghost, own, onIntent, onMenu: setMenu };
  const box = useMemo(() => boardBox(topo), [topo]);
  const zoom = useBoardZoom(box, boardIdentity(view));
  const svgClass = `${isUnzoomed(zoom.view) ? '' : 'zoomed'}${zoom.dragging ? ' dragging' : ''}`;

  return (
    <div className="board">
      <svg
        {...zoom.svgProps}
        className={svgClass}
        viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
        preserveAspectRatio="xMidYMid meet"
        onMouseLeave={() => setHover(null)}
      >
        <defs>
          <filter id="tile-shadow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="4" stdDeviation="4" floodColor="#0b2a3c" floodOpacity="0.45" />
          </filter>
        </defs>

        <g className="board-view" transform={`translate(${zoom.view.x} ${zoom.view.y}) scale(${zoom.view.scale})`}>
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
                return robberTile.token === null ? c : { x: c.x + ROBBER_OFFSET.x, y: c.y + ROBBER_OFFSET.y };
              })()}
            />
          )}

          {merchant && merchantColor && (
            <Merchant at={{ x: centerOf(merchant.tile).x + MERCHANT_OFFSET.x, y: centerOf(merchant.tile).y + MERCHANT_OFFSET.y }} fill={PLAYER_HEX[merchantColor]} />
          )}

          {target.kind === 'tile' && <TargetLayer {...layerProps} />}

          {[...own.edge].map(([e, color]) => {
            const [a, b] = topo.edgeVertices[e]!;
            return <Road key={e} from={scale(topo.vertexPositions[a]!)} to={scale(topo.vertexPositions[b]!)} fill={PLAYER_HEX[color]} />;
          })}

          {[...own.vertex].map(([v, b]) => (b.walled ? <Wall key={`wall-${v}`} at={scale(topo.vertexPositions[v]!)} /> : null))}

          {[...own.vertex].map(([v, b]) => {
            const at = scale(topo.vertexPositions[v]!);
            const fill = PLAYER_HEX[b.color];
            if (b.kind === 'metropolis') return <Metropolis key={v} at={at} fill={fill} track={b.track} />;
            return b.kind === 'city' ? <City key={v} at={at} fill={fill} /> : <Settlement key={v} at={at} fill={fill} />;
          })}

          {own.knights.map((k) => (
            <Knight key={`knight-${k.vertex}`} at={scale(topo.vertexPositions[k.vertex]!)} fill={PLAYER_HEX[colorOf.get(k.owner) ?? 'white']} level={k.level} active={k.active} />
          ))}

          {target.kind !== 'tile' && <TargetLayer {...layerProps} />}
        </g>
      </svg>
      {menu && (
        <QuickMenu
          menu={menu}
          onClose={closeMenu}
          onPick={(intent) => {
            closeMenu();
            onIntent(intent);
          }}
        />
      )}
      <div className="board-zoom">
        <button type="button" aria-label="Zoom in" title="Zoom in" disabled={zoom.view.scale >= MAX_SCALE} onClick={zoom.zoomIn}>
          +
        </button>
        <button type="button" aria-label="Zoom out" title="Zoom out" disabled={isUnzoomed(zoom.view)} onClick={zoom.zoomOut}>
          −
        </button>
        <button type="button" aria-label="Reset view" title="Reset view" disabled={isUnzoomed(zoom.view)} onClick={zoom.reset}>
          <svg width={14} height={14} viewBox="0 0 14 14" aria-hidden="true">
            <path d="M1.5 5V1.5H5M9 1.5h3.5V5M12.5 9v3.5H9M5 12.5H1.5V9" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
    </div>
  );
}

const EDGE_MARK_INSET = 0.3;

function EdgeMark({ from, to, pick }: { from: Point; to: Point; pick: boolean }) {
  const lerp = (t: number) => ({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });
  const a = lerp(EDGE_MARK_INSET);
  const b = lerp(1 - EDGE_MARK_INSET);
  return (
    <g className="target-edge-mark">
      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#1f1a14" strokeWidth={pick ? 18 : 12} strokeLinecap="round" />
      <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={pick ? '#f2b33d' : '#ffffff'} strokeWidth={pick ? 12 : 7} strokeLinecap="round" />
    </g>
  );
}

function VertexGhostPiece({ ghost, at, fill, own, id }: { ghost: VertexGhost; at: Point; fill: string; own: Owners; id: VertexId }) {
  switch (ghost) {
    case 'settlement':
      return <Settlement at={at} fill={fill} ghost />;
    case 'city':
      return <City at={at} fill={fill} ghost />;
    case 'metropolis':
      return <Metropolis at={at} fill={fill} track={null} ghost />;
    case 'wall':
      return (
        <g opacity={0.8}>
          <Wall at={at} />
        </g>
      );
    case 'knight': {
      const existing = own.knights.find((k) => k.vertex === id);
      return <Knight at={at} fill={fill} level={existing?.level ?? 1} active={existing?.active ?? false} ghost />;
    }
    case 'pick':
      return <PickRing at={at} selected />;
    default: {
      const _exhaustive: never = ghost;
      return _exhaustive;
    }
  }
}

function TargetLayer({
  topo,
  centerOf,
  target,
  hover,
  setHover,
  ghost,
  own,
  onIntent,
  onMenu,
}: {
  topo: Topology;
  centerOf: (id: number) => Point;
  target: BoardTarget;
  hover: number | null;
  setHover: (id: number | null) => void;
  ghost: string;
  own: Owners;
  onIntent: (intent: BoardIntent) => void;
  onMenu: (menu: QuickMenuState) => void;
}) {
  switch (target.kind) {
    case 'none':
      return null;
    case 'quick':
      return <QuickLayer topo={topo} target={target} ghost={ghost} own={own} onIntent={onIntent} onMenu={onMenu} />;
    case 'tile':
      return (
        <g className="targets">
          {target.selected.map((id) => (
            <polygon key={`sel-${id}`} className="target-tile selected" points={hexPoints(centerOf(id), 0.92)} pointerEvents="none" />
          ))}
          {target.ids.map((id) => (
            <polygon
              key={id}
              className="target-tile"
              points={hexPoints(centerOf(id), 0.92)}
              onMouseEnter={() => setHover(id)}
              onClick={() => onIntent(target.pick(id))}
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
              <g key={id} onMouseEnter={() => setHover(id)} onClick={() => onIntent(target.pick(id))} className="target-edge">
                {hover === id && target.style === 'build' ? <Road from={from} to={to} fill={ghost} ghost /> : <EdgeMark from={from} to={to} pick={target.style === 'pick'} />}
                <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} className="target-hit" />
              </g>
            );
          })}
        </g>
      );
    case 'vertex':
      return (
        <g className="targets">
          {target.selected.map((id) => (
            <PickRing key={`sel-${id}`} at={scale(topo.vertexPositions[id]!)} selected />
          ))}
          {target.ids.map((id) => {
            const at = scale(topo.vertexPositions[id]!);
            return (
              <g key={id} onMouseEnter={() => setHover(id)} onClick={() => onIntent(target.pick(id))} className="target-vertex">
                {hover === id ? (
                  <VertexGhostPiece ghost={target.ghost} at={at} fill={ghost} own={own} id={id} />
                ) : target.ghost === 'pick' ? (
                  <PickRing at={at} selected={false} />
                ) : (
                  <circle cx={at.x} cy={at.y} r={11} className="target-vertex-mark" />
                )}
                <circle cx={at.x} cy={at.y} r={26} className="target-hit" />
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

type QuickHover = { kind: 'vertex'; id: VertexId } | { kind: 'edge'; id: number } | null;

export interface QuickMenuState {
  spot: QuickSpot;
  x: number;
  y: number;
}

function QuickLayer({
  topo,
  target,
  ghost,
  own,
  onIntent,
  onMenu,
}: {
  topo: Topology;
  target: Extract<BoardTarget, { kind: 'quick' }>;
  ghost: string;
  own: Owners;
  onIntent: (intent: BoardIntent) => void;
  onMenu: (menu: QuickMenuState) => void;
}) {
  const [hover, setHover] = useState<QuickHover>(null);

  const choose = (spot: QuickSpot, e: ReactMouseEvent) => {
    if (spot.options.length === 1) onIntent(spot.options[0]!.intent);
    else onMenu({ spot, x: e.clientX, y: e.clientY });
  };

  return (
    <g className="targets quick" onMouseLeave={() => setHover(null)}>
      {target.roads.map((id) => {
        const [a, b] = topo.edgeVertices[id]!;
        const from = scale(topo.vertexPositions[a]!);
        const to = scale(topo.vertexPositions[b]!);
        const hovered = hover?.kind === 'edge' && hover.id === id;
        return (
          <g key={`e${id}`} onMouseEnter={() => setHover({ kind: 'edge', id })} onClick={() => onIntent(target.pickRoad(id))} className="target-edge">
            {hovered && <Road from={from} to={to} fill={ghost} ghost />}
            <line x1={from.x} y1={from.y} x2={to.x} y2={to.y} className="target-hit" />
          </g>
        );
      })}
      {target.spots.map((spot) => {
        const at = scale(topo.vertexPositions[spot.id]!);
        const hovered = hover?.kind === 'vertex' && hover.id === spot.id;
        return (
          <g key={`v${spot.id}`} onMouseEnter={() => setHover({ kind: 'vertex', id: spot.id })} onClick={(e) => choose(spot, e)} className="target-vertex">
            {hovered && <VertexGhostPiece ghost={spot.options[0]!.ghost} at={at} fill={ghost} own={own} id={spot.id} />}
            <circle cx={at.x} cy={at.y} r={22} className="target-hit" />
          </g>
        );
      })}
    </g>
  );
}

function QuickMenu({ menu, onPick, onClose }: { menu: QuickMenuState; onPick: (intent: BoardIntent) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && onClose();
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onDown, true);
    };
  }, [onClose]);

  return (
    <div ref={ref} className="quick-menu" role="menu" style={{ left: menu.x, top: menu.y }}>
      {menu.spot.options.map((option) => (
        <button key={option.label} type="button" role="menuitem" onClick={() => onPick(option.intent)}>
          {option.label}
        </button>
      ))}
    </div>
  );
}
