import { useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import {
  COSTS,
  PIECE_LIMITS,
  placementHints,
  tradeRates,
  TRACKS,
  type Action,
  type ChatMessage,
  type DevCard,
  type GameView,
  type ImprovementTrack,
  type OwnedDevCard,
  type PlacementHints,
  type PlayableProgressCard,
  type PlayerId,
  type PublicPlayer,
  type Seat,
} from '@hexlands/engine';
import type { Send } from '../net/useRoomConnection';
import { Chat } from '../ui/Chat';
import { PLAYER_HEX } from '../ui/palette';
import { peopleFromView } from '../ui/people';
import { prefs, setPrefs } from '../ui/prefs';
import { play, unlockAudio } from '../ui/sound';
import { useGameCues } from './cues';
import { GameMenu, toggleFullscreen } from './GameMenu';
import type { Notice } from './GameLog';
import { ActionBar, type ActionButton } from './ActionBar';
import { Board } from './board/Board';
import { BankPanel } from './BankPanel';
import { BarbarianTrack } from './ck/BarbarianTrack';
import { BarbarianBanner } from './ck/BarbarianBanner';
import {
  AqueductDialog,
  ChooseProgressDialog,
  DiscardProgressDialog,
  GiveCardsDialog,
  HarborAnswerDialog,
  HarborOfferDialog,
  MasterMerchantDialog,
  ProgressDraftDialog,
  SpyDialog,
} from './ck/CkDialogs';
import { ImprovementPanel, ProgressPanel } from './ck/CkPanel';
import { KnightMenu, knightEntries } from './ck/KnightMenu';
import { advanceDraft, startProgress, type ProgressPick } from './ck/progressCards';
import { Dice } from './Dice';
import { DiscardDialog, MonopolyDialog, StealDialog, YearOfPlentyDialog } from './Dialogs';
import { EndGame } from './EndGame';
import { GameLog } from './GameLog';
import { DevCardHand, groupDevCards, ResourceHand } from './Hand';
import { IDLE, uiReducer, type UiEvent, type UiMode } from './mode';
import { Countdown, PlayerPanel } from './PlayerPanel';
import { amAddressee, canAfford, canBuildNow, cardsInPlay, currentPlayerId, inMainTurn, isMyTurn, me, playerById, type BuildPiece } from './rules';
import { boardTarget, turnPrompt, type BoardIntent } from './target';
import { TradeComposer, TradeOffers } from './Trade';

export type HintsFor = (view: GameView, player: PlayerId) => PlacementHints;

export interface GameScreenProps {
  view: GameView;
  turnDeadline: number | null;
  chat: ChatMessage[];
  seats: Seat[];
  hostId: PlayerId | null;
  send: Send;
  hintsFor?: HintsFor;
  playerExtra?: (player: PublicPlayer) => ReactNode;
  actionExtra?: ReactNode;
}

const VOLUME_STEP = 10;
const WALL_HAND_BONUS = 2;
const PIECE_LIMIT: Record<BuildPiece, number> = {
  road: PIECE_LIMITS.roads,
  settlement: PIECE_LIMITS.settlements,
  city: PIECE_LIMITS.cities,
  wall: PIECE_LIMITS.walls,
  knight: PIECE_LIMITS.knightsPerLevel * 3,
};

function typingInField(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
}

function useShortcuts(dispatch: (e: UiEvent) => void, onSpace: () => void) {
  const spaceRef = useRef(onSpace);
  spaceRef.current = onSpace;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dispatch({ type: 'cancel' });
      if (!prefs().shortcuts || typingInField(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      const { volume, muted } = prefs();
      if (e.key === ' ') {
        e.preventDefault();
        spaceRef.current();
      } else if (e.key === 'm' || e.key === 'M') setPrefs({ muted: !muted });
      else if (e.key === 'f' || e.key === 'F') toggleFullscreen();
      else if (e.key === 'ArrowUp') setPrefs({ volume: Math.min(100, volume + VOLUME_STEP), muted: false });
      else if (e.key === 'ArrowDown') setPrefs({ volume: Math.max(0, volume - VOLUME_STEP) });
      else return;
      if (e.key.startsWith('Arrow')) play('tick');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [dispatch]);
}

function usePresenceNotices(seats: Seat[], gameOver: boolean): Notice[] {
  const [notices, setNotices] = useState<Notice[]>([]);
  const last = useRef(new Map(seats.map((s) => [s.id, s.connected])));
  useEffect(() => {
    const fresh: Notice[] = [];
    for (const seat of seats) {
      const was = last.current.get(seat.id);
      if (was === undefined || was === seat.connected || gameOver) continue;
      fresh.push({ at: Date.now(), player: seat.id, text: seat.connected ? ' is back.' : ' lost connection. The timer will play for them until they return.' });
    }
    last.current = new Map(seats.map((s) => [s.id, s.connected]));
    if (fresh.length === 0) return;
    play('presence');
    setNotices((n) => [...n, ...fresh]);
  }, [seats, gameOver]);
  return notices;
}

function useChatPing(chat: ChatMessage[], you: PlayerId | null) {
  const seen = useRef(chat.length);
  useEffect(() => {
    if (chat.length > seen.current && chat[chat.length - 1]?.from !== you) play('chat');
    seen.current = chat.length;
  }, [chat, you]);
}

function rollKeyOf(view: GameView): string {
  const r = view.lastRoll;
  return r ? `${view.turnNumber}:${r.red}:${r.yellow}:${r.event ?? ''}:${view.log.length}` : 'none';
}

function buildActions(view: GameView, mode: UiMode, hints: PlacementHints | null, act: (a: Action) => void, dispatch: (e: UiEvent) => void): ActionButton[] {
  const player = me(view);
  const hand = player?.hand ?? null;
  const mine = isMyTurn(view);
  const phase = view.phase.kind;
  const building = canBuildNow(view);
  const main = inMainTurn(view);
  const ck = view.ck !== null;
  const placing = (piece: BuildPiece) => mode.kind === 'placing' && mode.piece === piece;
  const spots: Record<BuildPiece, number> = {
    road: hints?.roads.length ?? 0,
    settlement: hints?.settlements.length ?? 0,
    city: hints?.cities.length ?? 0,
    wall: hints?.walls.length ?? 0,
    knight: hints?.knights.length ?? 0,
  };
  const placed: Record<BuildPiece, number> = {
    road: player?.roads.length ?? 0,
    settlement: player?.settlements.length ?? 0,
    city: player?.cities.length ?? 0,
    wall: player?.ck?.walls.length ?? 0,
    knight: player?.ck?.knights.length ?? 0,
  };
  const build = (piece: BuildPiece, label: string, hint?: string): ActionButton => ({
    id: piece,
    label,
    icon: piece,
    cost: COSTS[piece],
    badge: PIECE_LIMIT[piece] - placed[piece],
    hint: building && spots[piece] === 0 ? 'No legal spot right now' : hint,
    enabled: building && canAfford(hand, COSTS[piece]) && spots[piece] > 0,
    pressed: placing(piece),
    onClick: () => dispatch({ type: 'place', piece }),
  });
  const knightHints = hints?.knight;
  const knightReady =
    building &&
    ((hints?.knights.length ?? 0) > 0 ||
      (knightHints?.activate.length ?? 0) > 0 ||
      (knightHints?.promote.length ?? 0) > 0 ||
      (main && (Object.keys(knightHints?.moves ?? {}).length > 0 || Object.keys(knightHints?.displace ?? {}).length > 0 || (knightHints?.chaseRobber.length ?? 0) > 0)));
  const knightMode = mode.kind === 'knights' || mode.kind === 'knightPick' || mode.kind === 'knightMove' || placing('knight');
  const ckButtons: ActionButton[] = ck
    ? [
        build('wall', 'Wall', 'Each wall lets you hold 2 more cards on a 7'),
        {
          id: 'knights',
          label: 'Knights',
          icon: 'knight',
          hint: knightReady ? 'Recruit, activate, promote, move or chase the robber' : 'No knight action is possible right now',
          enabled: knightReady,
          pressed: knightMode,
          onClick: () => dispatch({ type: 'openKnights' }),
        },
      ]
    : [
        {
          id: 'dev',
          label: 'Dev card',
          icon: 'devCard',
          cost: COSTS.devCard,
          hint: view.devDeckCount === 0 ? 'The deck is empty' : `${view.devDeckCount} left in the deck`,
          enabled: building && canAfford(hand, COSTS.devCard) && view.devDeckCount > 0,
          onClick: () => act({ type: 'buyDev' }),
        },
      ];
  const special = phase === 'specialBuild' && amAddressee(view);
  return [
    { id: 'roll', label: 'Roll', icon: 'dice', enabled: mine && phase === 'preRoll', primary: mine && phase === 'preRoll', onClick: () => act({ type: 'roll' }) },
    build('road', 'Road'),
    build('settlement', 'Settlement'),
    build('city', 'City'),
    ...ckButtons,
    {
      id: 'trade',
      label: 'Trade',
      icon: 'trade',
      enabled: main,
      pressed: mode.kind === 'trading',
      onClick: () => dispatch(mode.kind === 'trading' ? { type: 'cancel' } : { type: 'openTrade', tab: 'players' }),
    },
    special
      ? { id: 'end', label: 'Pass', icon: 'pass', hint: 'Done building between turns', enabled: true, primary: mode.kind === 'idle', onClick: () => act({ type: 'skip' }) }
      : { id: 'end', label: 'End turn', icon: 'endTurn', enabled: main, primary: main && mode.kind === 'idle', onClick: () => act({ type: 'endTurn' }) },
  ];
}

function metropolisesOf(view: GameView, player: PlayerId): ImprovementTrack[] {
  return TRACKS.filter((t) => view.ck?.metropolises[t]?.owner === player);
}

export function GameScreen({ view, turnDeadline, chat, seats, hostId, send, hintsFor = placementHints, playerExtra, actionExtra }: GameScreenProps) {
  const [mode, dispatch] = useReducer(uiReducer, IDLE);
  useEffect(() => dispatch({ type: 'sync', view }), [view]);
  useGameCues(view);
  const notices = usePresenceNotices(seats, view.phase.kind === 'gameOver');
  useChatPing(chat, view.you);

  const people = useMemo(() => peopleFromView(view), [view]);
  const hints = useMemo(() => (view.you ? hintsFor(view, view.you) : null), [view, hintsFor]);
  const target = boardTarget(view, mode, hints);
  const prompt = turnPrompt(view, mode);
  const player = me(view);
  const hand = player?.hand ?? null;
  const activeId = currentPlayerId(view);
  const mine = isMyTurn(view);
  const connected = new Set(seats.filter((s) => s.connected).map((s) => s.id));
  const cards = cardsInPlay(view);

  const act = (action: Action) => {
    send({ type: 'action', action });
    if (mode.kind !== 'idle' && mode.kind !== 'trading') dispatch({ type: 'cancel' });
  };

  const pickProgress = (pick: ProgressPick) => {
    if (mode.kind !== 'progress') return;
    const outcome = advanceDraft(mode.draft, pick);
    if (outcome.kind === 'play') act({ type: 'playProgress', play: outcome.play });
    else if (outcome.kind === 'draft') dispatch({ type: 'progressDraft', draft: outcome.draft });
  };

  const onIntent = (intent: BoardIntent) => {
    switch (intent.kind) {
      case 'action':
        return act(intent.action);
      case 'progress':
        return pickProgress(intent.pick);
      case 'ui':
        return dispatch(intent.event);
      default: {
        const _exhaustive: never = intent;
        return _exhaustive;
      }
    }
  };

  const playProgressCard = (card: PlayableProgressCard) => {
    const start = startProgress(card);
    if (start.kind === 'play') act({ type: 'playProgress', play: start.play });
    else dispatch({ type: 'progressDraft', draft: start.draft });
  };

  const canPlayDev = (c: OwnedDevCard) =>
    mine &&
    (view.phase.kind === 'main' || view.phase.kind === 'preRoll') &&
    !view.devPlayedThisTurn &&
    c.card !== 'victoryPoint' &&
    c.boughtOnTurn < view.turnNumber;

  const playDev = (card: DevCard) => {
    if (card === 'knight') act({ type: 'playKnight' });
    else if (card === 'roadBuilding') act({ type: 'playRoadBuilding' });
    else if (card === 'yearOfPlenty') dispatch({ type: 'openYearOfPlenty' });
    else if (card === 'monopoly') dispatch({ type: 'openMonopoly' });
  };

  const phase = view.phase;
  const owed = phase.kind === 'discard' && view.you ? phase.pending[view.you] : undefined;
  const handLimit = view.settings.discardLimit + WALL_HAND_BONUS * (player?.ck?.walls.length ?? 0);
  const overLimit = (player?.cardCount ?? 0) > handLimit;
  const asked = amAddressee(view);

  useShortcuts(dispatch, () => {
    if (!asked) return;
    if (phase.kind === 'preRoll' && mine) act({ type: 'roll' });
    else if (phase.kind === 'main' && mine && mode.kind === 'idle') act({ type: 'endTurn' });
    else if (phase.kind === 'specialBuild' && mode.kind === 'idle') act({ type: 'skip' });
  });

  const victim = (id: PlayerId) => playerById(view, id);

  return (
    <div className="game" style={{ '--me': player ? PLAYER_HEX[player.color] : '#ffffff' }} onPointerDown={unlockAudio}>
      <aside className="players">
        {view.order.map((id) => {
          const p = view.players.find((x) => x.id === id);
          if (!p) return null;
          return (
            <PlayerPanel
              key={id}
              player={p}
              active={id === activeId}
              isYou={id === view.you}
              connected={connected.has(id)}
              longestRoad={view.longestRoad === id}
              largestArmy={view.ck === null && view.largestArmy === id}
              metropolises={metropolisesOf(view, id)}
              extra={playerExtra?.(p)}
            />
          );
        })}
        {player && view.ck && <ImprovementPanel view={view} player={player} hints={hints} onImprove={(track) => act({ type: 'improve', track })} />}
        <BankPanel view={view} />
      </aside>

      <main className="table">
        <GameMenu settings={view.settings} players={view.players.length} />
        <div className={`prompt${prompt.yours ? ' yours' : ''}`}>
          <span>{prompt.text}</span>
          {turnDeadline !== null && phase.kind !== 'gameOver' && <Countdown deadline={turnDeadline} tick={asked} />}
          {prompt.buttons.map((b) => (
            <button key={b.label} type="button" className="link" onClick={() => onIntent(b.intent)}>
              {b.label}
            </button>
          ))}
        </div>
        <Board view={view} target={target} myColor={player?.color ?? null} onIntent={onIntent} />
        <div className="table-corner">
          <Dice roll={view.lastRoll} rollKey={rollKeyOf(view)} />
          <BarbarianTrack view={view} />
        </div>
        <BarbarianBanner view={view} />
        {mode.kind === 'trading' && player?.hand && (
          <TradeComposer
            mode={mode}
            view={view}
            hand={player.hand}
            ratios={tradeRates(view, player.id)}
            canBank={inMainTurn(view)}
            dispatch={dispatch}
            onAct={act}
          />
        )}
        {mode.kind === 'knights' && player && <KnightMenu entries={knightEntries(view, player, hints)} dispatch={dispatch} />}
      </main>

      {player?.hand && (
        <footer className="dock">
          <ResourceHand hand={player.hand} warn={overLimit ? `Over ${handLimit} cards: a 7 costs you half` : null} cards={cards} />
          {view.ck === null && <DevCardHand groups={groupDevCards(player.devCards ?? [], canPlayDev)} onPlay={playDev} />}
          <ActionBar actions={buildActions(view, mode, hints, act, dispatch)} extra={actionExtra} />
        </footer>
      )}

      <aside className="side">
        {player && view.ck && <ProgressPanel view={view} player={player} onPlay={playProgressCard} />}
        <TradeOffers view={view} hand={hand} people={people} onAct={act} dispatch={dispatch} />
        <GameLog log={view.log} notices={notices} people={people} />
        <Chat messages={chat} people={people} onSend={(text) => send({ type: 'chat', text })} />
      </aside>

      {owed !== undefined && owed > 0 && hand && <DiscardDialog key={`${view.turnNumber}-${owed}`} hand={hand} cards={cards} owed={owed} onAct={act} />}
      {phase.kind === 'steal' && mine && <StealDialog candidates={phase.candidates} players={view.players} onAct={act} />}
      {mode.kind === 'yearOfPlenty' && (
        <YearOfPlentyDialog
          picks={mode.picks}
          bank={view.bank}
          onPick={(card) => dispatch({ type: 'pickPlenty', card })}
          onUnpick={(index) => dispatch({ type: 'unpickPlenty', index })}
          onAct={act}
          onClose={() => dispatch({ type: 'cancel' })}
        />
      )}
      {mode.kind === 'monopoly' && <MonopolyDialog onAct={act} onClose={() => dispatch({ type: 'cancel' })} />}
      {mode.kind === 'progress' && view.you && <ProgressDraftDialog draft={mode.draft} view={view} me={view.you} onPick={pickProgress} onClose={() => dispatch({ type: 'cancel' })} />}

      {phase.kind === 'ckDiscardProgress' && asked && player?.ck?.progressCards && <DiscardProgressDialog cards={player.ck.progressCards} onAct={act} />}
      {phase.kind === 'ckChooseProgress' && asked && <ChooseProgressDialog view={view} onAct={act} />}
      {phase.kind === 'ckChooseAqueduct' && asked && <AqueductDialog bank={view.bank} onAct={act} />}
      {phase.kind === 'ckSpy' && mine && victim(phase.victim) && <SpyDialog victim={victim(phase.victim)!} onAct={act} />}
      {phase.kind === 'ckMasterMerchant' && mine && victim(phase.victim) && <MasterMerchantDialog view={view} victim={victim(phase.victim)!} count={phase.count} onAct={act} />}
      {phase.kind === 'ckGiveCards' && asked && hand && view.you && (
        <GiveCardsDialog key={`gift-${phase.to}`} view={view} hand={hand} to={phase.to} count={phase.pending[view.you] ?? 0} onAct={act} />
      )}
      {phase.kind === 'ckHarborOffer' && mine && hand && victim(phase.target) && <HarborOfferDialog target={victim(phase.target)!} hand={hand} onAct={act} />}
      {phase.kind === 'ckHarborAnswer' && asked && hand && activeId && victim(activeId) && (
        <HarborAnswerDialog merchant={victim(activeId)!} resource={phase.resource} hand={hand} onAct={act} />
      )}
      {phase.kind === 'gameOver' && (
        <EndGame view={view} winner={phase.winner} isHost={view.you === hostId} onBackToLobby={() => send({ type: 'backToLobby' })} />
      )}
    </div>
  );
}
