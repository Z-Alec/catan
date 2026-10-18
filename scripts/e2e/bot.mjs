import {
  addressees,
  CARDS,
  COMMODITIES,
  placementHints,
  RESOURCES,
  topology,
  TRACKS,
  tradeRates,
} from '@hexlands/engine';

const COSTS_TO_CHASE = [
  { grain: 2, ore: 3 },
  { brick: 1, lumber: 1, wool: 1, grain: 1 },
  { wool: 1, grain: 1, ore: 1 },
  { brick: 1, lumber: 1 },
];
const UNSWAPPABLE_TOKENS = [2, 6, 8, 12];

const chance = (p) => Math.random() < p;
const pick = (items) => items[Math.floor(Math.random() * items.length)];
const shuffle = (items) => {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

const strict = (action) => ({ action, strict: true });
const loose = (action) => ({ action, strict: false });

export const playerIn = (view, id) => view.players.find((p) => p.id === id);
export const currentOf = (view) => view.order[view.turnIndex];

function cardsOf(hand) {
  return CARDS.flatMap((c) => Array.from({ length: hand[c] }, () => c));
}

function bundleOf(cards) {
  const bundle = {};
  for (const c of cards) bundle[c] = (bundle[c] ?? 0) + 1;
  return bundle;
}

const randomCards = (hand, count) => bundleOf(shuffle(cardsOf(hand)).slice(0, count));
const has = (hand, cost) => Object.entries(cost).every(([c, n]) => hand[c] >= n);

function playableDev(view, me, card) {
  if (view.devPlayedThisTurn) return false;
  return me.devCards.some((d) => d.card === card && d.boughtOnTurn < view.turnNumber);
}

function bankTrade(view, me) {
  const target = pick(COSTS_TO_CHASE);
  const missing = RESOURCES.find((r) => me.hand[r] < (target[r] ?? 0));
  const rates = tradeRates(view, me.id);
  const spare = CARDS.find((c) => c !== missing && me.hand[c] >= rates[c] + (target[c] ?? 0));
  if (!missing || !spare || (view.bank && view.bank[missing] === 0)) return null;
  return { type: 'bankTrade', give: { [spare]: rates[spare] }, get: { [missing]: 1 } };
}

function ownTradeMove(view, me) {
  const own = view.trades.find((t) => t.from === me.id && t.counterOf === null);
  if (!own) return undefined;
  const addressed = view.order.filter((p) => p !== me.id && (own.to === 'anyone' || own.to === p));
  const accepter = addressed.find((p) => own.responses[p] === 'accept');
  if (accepter) return loose({ type: 'confirmTrade', trade: own.id, with: accepter });
  if (addressed.every((p) => own.responses[p] === 'decline')) return loose({ type: 'cancelTrade', trade: own.id });
  return null;
}

export function responderMove(view) {
  const me = playerIn(view, view.you);
  const offer = view.trades.find(
    (t) => t.from !== me.id && (t.to === 'anyone' || t.to === me.id) && t.counterOf === null && !t.responses[me.id],
  );
  if (!offer || currentOf(view) === me.id) return null;
  const response = has(me.hand, offer.want) && chance(0.5) ? 'accept' : 'decline';
  return loose({ type: 'respondTrade', trade: offer.id, response });
}

function progressPlay(view, me, card) {
  const others = view.players.filter((p) => p.id !== me.id);
  const ck = me.ck;
  switch (card) {
    case 'alchemist':
      return { card, red: 1 + Math.floor(Math.random() * 6), yellow: 1 + Math.floor(Math.random() * 6) };
    case 'crane':
    case 'irrigation':
    case 'mining':
    case 'saboteur':
    case 'wedding':
    case 'warlord':
    case 'commercialHarbor':
      return { card };
    case 'engineer': {
      const spots = me.cities.filter((v) => !ck.walls.includes(v));
      return spots.length > 0 && ck.walls.length < 3 ? { card, city: pick(spots) } : null;
    }
    case 'inventor': {
      const swappable = view.board.tiles.filter((t) => t.token !== null && !UNSWAPPABLE_TOKENS.includes(t.token));
      if (swappable.length < 2) return null;
      const [a, b] = shuffle(swappable);
      return { card, tiles: [a.id, b.id] };
    }
    case 'medicine':
      return me.settlements.length > 0 && me.cities.length < 4 && me.hand.ore >= 2 && me.hand.grain >= 1
        ? { card, settlement: pick(me.settlements) }
        : null;
    case 'roadBuildingProgress':
      return me.roads.length < 15 ? { card } : null;
    case 'smith': {
      const atLevel = (l) => ck.knights.filter((k) => k.level === l).length;
      const max = ck.improvements.politics >= 3 ? 3 : 2;
      const candidates = ck.knights.filter((k) => k.level < max && atLevel(k.level + 1) < 2);
      return candidates.length > 0 ? { card, knights: [pick(candidates).vertex] } : null;
    }
    case 'bishop': {
      if (!view.ck || view.ck.barbarianAttacks === 0) return null;
      return { card, tile: pick(view.board.tiles.filter((t) => t.id !== view.robber)).id };
    }
    case 'deserter': {
      const victims = others.filter((p) => p.ck.knights.length > 0);
      return victims.length > 0 ? { card, victim: pick(victims).id } : null;
    }
    case 'diplomat': {
      const roads = view.players.flatMap((p) => p.roads);
      return roads.length > 0 ? { card, road: pick(roads) } : null;
    }
    case 'intrigue': {
      const foes = others.flatMap((p) => p.ck.knights.map((k) => k.vertex));
      return foes.length > 0 ? { card, knight: pick(foes) } : null;
    }
    case 'spy': {
      const victims = others.filter((p) => p.ck.progressCardCount > 0);
      return victims.length > 0 ? { card, victim: pick(victims).id } : null;
    }
    case 'masterMerchant': {
      const victims = others.filter((p) => p.publicVp > me.vp && p.cardCount > 0);
      return victims.length > 0 ? { card, victim: pick(victims).id } : null;
    }
    case 'merchant': {
      const topo = topology(view.board.layout);
      const near = new Set([...me.settlements, ...me.cities].flatMap((v) => topo.vertexTiles[v]));
      const tiles = view.board.tiles.filter((t) => near.has(t.id) && t.terrain !== 'desert');
      return tiles.length > 0 ? { card, tile: pick(tiles).id } : null;
    }
    case 'merchantFleet':
      return { card, good: pick(CARDS) };
    case 'resourceMonopoly':
      return { card, resource: pick(RESOURCES) };
    case 'tradeMonopoly':
      return { card, commodity: pick(COMMODITIES) };
    default:
      return null;
  }
}

function ckMainMove(view, me, hints) {
  const cards = me.ck.progressCards.filter((c) => c !== 'alchemist');
  if (cards.length > 0 && chance(0.6)) {
    const play = progressPlay(view, me, pick(cards));
    if (play) return loose({ type: 'playProgress', play });
  }
  if (hints.improve.length > 0 && chance(0.8)) return strict({ type: 'improve', track: pick(hints.improve) });
  if (hints.knights.length > 0 && chance(0.5)) return strict({ type: 'buildKnight', vertex: pick(hints.knights) });
  const k = hints.knight;
  if (k.activate.length > 0 && chance(0.6)) return strict({ type: 'activateKnight', vertex: pick(k.activate) });
  if (k.promote.length > 0 && chance(0.4)) return strict({ type: 'promoteKnight', vertex: pick(k.promote) });
  if (k.chaseRobber.length > 0 && chance(0.7)) return strict({ type: 'chaseRobber', knight: pick(k.chaseRobber) });
  const displacers = Object.keys(k.displace).map(Number);
  if (displacers.length > 0 && chance(0.6)) {
    const from = pick(displacers);
    return strict({ type: 'moveKnight', from, to: pick(k.displace[from]) });
  }
  const movers = Object.keys(k.moves).map(Number);
  if (movers.length > 0 && chance(0.2)) {
    const from = pick(movers);
    return strict({ type: 'moveKnight', from, to: pick(k.moves[from]) });
  }
  if (hints.walls.length > 0 && chance(0.5)) return strict({ type: 'buildWall', vertex: pick(hints.walls) });
  return null;
}

function mainMove(view, me, hints) {
  const trade = ownTradeMove(view, me);
  if (trade !== undefined) return trade;
  if (hints.cities.length > 0 && chance(0.9)) return strict({ type: 'placeCity', vertex: pick(hints.cities) });
  if (hints.settlements.length > 0 && chance(0.9)) return strict({ type: 'placeSettlement', vertex: pick(hints.settlements) });
  if (view.ck) {
    const ck = ckMainMove(view, me, hints);
    if (ck) return ck;
  } else {
    if (playableDev(view, me, 'knight') && chance(0.5)) return loose({ type: 'playKnight' });
    if (playableDev(view, me, 'monopoly') && chance(0.5)) return loose({ type: 'playMonopoly', card: pick(RESOURCES) });
    if (playableDev(view, me, 'yearOfPlenty') && view.bank && chance(0.5)) {
      const available = RESOURCES.filter((r) => view.bank[r] >= 2);
      if (available.length > 0) return loose({ type: 'playYearOfPlenty', cards: { [pick(available)]: 2 } });
    }
    if (playableDev(view, me, 'roadBuilding') && me.roads.length < 15 && chance(0.5)) return loose({ type: 'playRoadBuilding' });
    if (view.devDeckCount > 0 && has(me.hand, { wool: 1, grain: 1, ore: 1 }) && chance(0.5)) return strict({ type: 'buyDev' });
  }
  if (hints.roads.length > 0 && chance(hints.settlements.length === 0 ? 0.7 : 0.3)) {
    return strict({ type: 'placeRoad', edge: pick(hints.roads) });
  }
  const bank = bankTrade(view, me);
  if (bank && chance(0.7)) return loose(bank);
  const cards = cardsOf(me.hand);
  if (cards.length > 0 && view.trades.length === 0 && chance(0.15)) {
    const give = pick(cards);
    const want = pick(CARDS.filter((c) => c !== give));
    const to = chance(0.7) ? 'anyone' : pick(view.order.filter((p) => p !== me.id));
    return loose({ type: 'offerTrade', to, give: { [give]: 1 }, want: { [want]: 1 } });
  }
  return strict({ type: 'endTurn' });
}

function specialBuildMove(view, me, hints) {
  if (hints.cities.length > 0 && chance(0.8)) return strict({ type: 'placeCity', vertex: pick(hints.cities) });
  if (hints.settlements.length > 0 && chance(0.8)) return strict({ type: 'placeSettlement', vertex: pick(hints.settlements) });
  if (hints.roads.length > 0 && chance(0.5)) return strict({ type: 'placeRoad', edge: pick(hints.roads) });
  if (hints.improve.length > 0 && chance(0.7)) return strict({ type: 'improve', track: pick(hints.improve) });
  if (hints.knights.length > 0 && chance(0.5)) return strict({ type: 'buildKnight', vertex: pick(hints.knights) });
  if (hints.walls.length > 0 && chance(0.5)) return strict({ type: 'buildWall', vertex: pick(hints.walls) });
  if (!view.ck && view.devDeckCount > 0 && has(me.hand, { wool: 1, grain: 1, ore: 1 }) && chance(0.5)) {
    return strict({ type: 'buyDev' });
  }
  return strict({ type: 'skip' });
}

export function chooseMove(view) {
  const me = playerIn(view, view.you);
  const phase = view.phase;
  if (!addressees(view).includes(me.id)) return responderMove(view);
  const hints = placementHints(view, me.id);
  switch (phase.kind) {
    case 'setup':
      if (phase.step === 'settlement') return strict({ type: 'placeSettlement', vertex: pick(hints.settlements) });
      if (phase.step === 'city') return strict({ type: 'placeCity', vertex: pick(hints.cities) });
      return strict({ type: 'placeRoad', edge: pick(hints.roads) });
    case 'preRoll': {
      if (!view.ck && playableDev(view, me, 'knight') && chance(0.3)) return loose({ type: 'playKnight' });
      if (me.ck?.progressCards.includes('alchemist') && chance(0.8)) return loose({ type: 'playProgress', play: progressPlay(view, me, 'alchemist') });
      return strict({ type: 'roll' });
    }
    case 'discard':
      return strict({ type: 'discard', cards: randomCards(me.hand, phase.pending[me.id]) });
    case 'moveRobber':
      return strict({ type: 'moveRobber', tile: pick(hints.robberTiles) });
    case 'steal':
      return strict({ type: 'steal', victim: pick(phase.candidates) });
    case 'main':
      return mainMove(view, me, hints);
    case 'roadBuilding':
      return hints.roads.length > 0 ? strict({ type: 'placeRoad', edge: pick(hints.roads) }) : null;
    case 'specialBuild':
      return specialBuildMove(view, me, hints);
    case 'ckDiscardProgress':
      return strict({ type: 'discardProgress', card: pick(me.ck.progressCards) });
    case 'ckChooseProgress':
      return strict({ type: 'chooseProgressTrack', track: pick(TRACKS) });
    case 'ckLoseCity':
      return strict({ type: 'loseCity', vertex: pick(hints.loseCity) });
    case 'ckChooseAqueduct': {
      const stocked = view.bank ? RESOURCES.filter((r) => view.bank[r] > 0) : RESOURCES;
      return (view.bank ? strict : loose)({ type: 'chooseAqueduct', card: pick(stocked) });
    }
    case 'ckPlaceMetropolis':
      return strict({ type: 'placeMetropolis', vertex: pick(hints.metropolis) });
    case 'ckDisplacedKnight':
      return hints.relocate.length > 0 && chance(0.8)
        ? strict({ type: 'relocateKnight', to: pick(hints.relocate) })
        : strict({ type: 'removeKnight', vertex: phase.from });
    case 'ckSpy':
      return strict({ type: 'stealProgress', card: pick(playerIn(view, phase.victim).ck.progressCards) });
    case 'ckMasterMerchant':
      return strict({ type: 'takeCards', cards: randomCards(playerIn(view, phase.victim).hand, phase.count) });
    case 'ckGiveCards':
      return strict({ type: 'giveCards', cards: randomCards(me.hand, phase.pending[me.id]) });
    case 'ckHarborOffer': {
      const held = RESOURCES.filter((r) => me.hand[r] > 0);
      return held.length > 0 && chance(0.7) ? strict({ type: 'offerHarbor', resource: pick(held) }) : strict({ type: 'skip' });
    }
    case 'ckHarborAnswer':
      return strict({ type: 'answerHarbor', commodity: COMMODITIES.find((c) => me.hand[c] > 0) });
    case 'ckDeserter':
      return strict({ type: 'removeKnight', vertex: pick(me.ck.knights).vertex });
    case 'ckPlaceKnight':
      return hints.knights.length > 0 && chance(0.9) ? strict({ type: 'buildKnight', vertex: pick(hints.knights) }) : strict({ type: 'skip' });
    case 'ckReplaceRoad':
      return hints.roads.length > 0 && chance(0.9) ? strict({ type: 'placeRoad', edge: pick(hints.roads) }) : strict({ type: 'skip' });
    default:
      return null;
  }
}

export function privacyLeaks(view) {
  const leaks = [];
  const phase = view.phase;
  const current = currentOf(view);
  for (const p of view.players) {
    if (p.id === view.you) {
      if (p.hand === null) leaks.push('own hand missing');
      continue;
    }
    const merchantPeek = phase.kind === 'ckMasterMerchant' && phase.victim === p.id && view.you === current;
    const spyPeek = phase.kind === 'ckSpy' && phase.victim === p.id && view.you === current;
    if (p.hand !== null && !merchantPeek) leaks.push(`sees ${p.id}'s hand in ${phase.kind}`);
    if (p.devCards !== null) leaks.push(`sees ${p.id}'s dev cards`);
    if (p.ck && p.ck.progressCards !== null && !spyPeek) leaks.push(`sees ${p.id}'s progress cards`);
    if (p.vp !== null && phase.kind !== 'gameOver') leaks.push(`sees ${p.id}'s hidden VP`);
  }
  for (const { event } of view.log) {
    if (event.type === 'stole' && event.card !== null && view.you !== event.thief && view.you !== event.victim) {
      leaks.push('sees a stolen card it was not part of');
    }
  }
  if (phase.kind !== 'gameOver' && view.stats !== null) leaks.push('sees stats before game over');
  return leaks;
}
