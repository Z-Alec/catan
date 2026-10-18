import type {
  Card,
  EdgeId,
  ImprovementTrack,
  PlayableProgressCard,
  PlayerId,
  ProgressCard,
  ProgressPlay,
  TileId,
  VertexId,
  VpProgressCard,
} from '@hexlands/engine';

export const TRACK_LABEL: Record<ImprovementTrack, string> = { trade: 'Trade', politics: 'Politics', science: 'Science' };

export const TRACK_COLOR: Record<ImprovementTrack, string> = { trade: '#e3b33a', politics: '#4f86e0', science: '#4caf64' };

export const TRACK_ABILITY: Record<ImprovementTrack, { name: string; blurb: string }> = {
  trade: { name: 'Trading house', blurb: 'Trade commodities with the bank at 2:1' },
  politics: { name: 'Fortress', blurb: 'Promote knights to rank 3' },
  science: { name: 'Aqueduct', blurb: 'Take a free resource when a roll gives you nothing' },
};

export const MAX_IMPROVEMENT = 5;
export const ABILITY_LEVEL = 3;
export const METROPOLIS_LEVEL = 4;

export const SMITH_MAX_KNIGHTS = 2;

export const PROGRESS_LABEL: Record<ProgressCard, string> = {
  alchemist: 'Alchemist',
  crane: 'Crane',
  engineer: 'Engineer',
  inventor: 'Inventor',
  irrigation: 'Irrigation',
  medicine: 'Medicine',
  mining: 'Mining',
  roadBuildingProgress: 'Road Building',
  smith: 'Smith',
  bishop: 'Bishop',
  deserter: 'Deserter',
  diplomat: 'Diplomat',
  intrigue: 'Intrigue',
  saboteur: 'Saboteur',
  spy: 'Spy',
  warlord: 'Warlord',
  wedding: 'Wedding',
  commercialHarbor: 'Commercial Harbor',
  masterMerchant: 'Master Merchant',
  merchant: 'Merchant',
  merchantFleet: 'Merchant Fleet',
  resourceMonopoly: 'Resource Monopoly',
  tradeMonopoly: 'Trade Monopoly',
  printer: 'Printer',
  constitution: 'Constitution',
};

export const PROGRESS_BLURB: Record<PlayableProgressCard, string> = {
  alchemist: 'Set both number dice before you roll. The event die still rolls on its own.',
  crane: 'Your next city improvement this turn costs one commodity less.',
  engineer: 'Build a city wall for free.',
  inventor: 'Swap the number tokens of two tiles. 2, 6, 8 and 12 stay put.',
  irrigation: 'Take 2 grain for each fields tile next to your buildings.',
  medicine: 'Upgrade a settlement to a city for 2 ore and 1 grain.',
  mining: 'Take 2 ore for each mountain tile next to your buildings.',
  roadBuildingProgress: 'Place two roads for free.',
  smith: 'Promote one or two of your knights for free.',
  bishop: 'Move the robber and take a card from everyone next to its new tile.',
  deserter: 'An opponent removes a knight of their choice. You may place one of the same rank for free.',
  diplomat: 'Remove any road with a loose end. If it was yours, place it again elsewhere.',
  intrigue: 'Push an opposing knight off a corner that touches your roads.',
  saboteur: 'Everyone with at least as many points as you discards half their hand.',
  spy: 'Look at an opponent’s progress cards and take one.',
  warlord: 'Activate all your knights for free.',
  wedding: 'Everyone ahead of you on points gives you two cards of their choice.',
  commercialHarbor: 'Offer each opponent a resource. They must hand back a commodity.',
  masterMerchant: 'Look at the hand of a player ahead of you and take two cards.',
  merchant: 'Place the merchant by one of your buildings: trade that tile’s resource 2:1 and score 1 point while you hold it.',
  merchantFleet: 'Trade one card type of your choice with the bank at 2:1 this turn.',
  resourceMonopoly: 'Name a resource. Each opponent hands over up to two.',
  tradeMonopoly: 'Name a commodity. Each opponent hands over one.',
};

export const VP_CARD_BLURB: Record<VpProgressCard, string> = {
  printer: 'Worth 1 point for the rest of the game.',
  constitution: 'Worth 1 point for the rest of the game.',
};

export type ProgressDraft =
  | { card: 'alchemist'; red: number | null; yellow: number | null }
  | { card: 'inventor'; first: TileId | null }
  | { card: 'smith'; knights: VertexId[] }
  | { card: 'engineer' }
  | { card: 'medicine' }
  | { card: 'bishop' }
  | { card: 'diplomat' }
  | { card: 'intrigue' }
  | { card: 'merchant' }
  | { card: 'deserter' }
  | { card: 'spy' }
  | { card: 'masterMerchant' }
  | { card: 'merchantFleet' }
  | { card: 'resourceMonopoly' }
  | { card: 'tradeMonopoly' };

export type TargetedCard = ProgressDraft['card'];
export type InstantCard = Exclude<PlayableProgressCard, TargetedCard>;

const INSTANT: readonly InstantCard[] = ['crane', 'irrigation', 'mining', 'roadBuildingProgress', 'saboteur', 'warlord', 'wedding', 'commercialHarbor'];

export const PRE_ROLL_CARDS: readonly PlayableProgressCard[] = ['alchemist'];

export type ProgressStart = { kind: 'play'; play: ProgressPlay } | { kind: 'draft'; draft: ProgressDraft };

export function startProgress(card: PlayableProgressCard): ProgressStart {
  switch (card) {
    case 'alchemist':
      return { kind: 'draft', draft: { card, red: null, yellow: null } };
    case 'inventor':
      return { kind: 'draft', draft: { card, first: null } };
    case 'smith':
      return { kind: 'draft', draft: { card, knights: [] } };
    case 'engineer':
    case 'medicine':
    case 'bishop':
    case 'diplomat':
    case 'intrigue':
    case 'merchant':
    case 'deserter':
    case 'spy':
    case 'masterMerchant':
    case 'merchantFleet':
    case 'resourceMonopoly':
    case 'tradeMonopoly':
      return { kind: 'draft', draft: { card } };
    case 'crane':
    case 'irrigation':
    case 'mining':
    case 'roadBuildingProgress':
    case 'saboteur':
    case 'warlord':
    case 'wedding':
    case 'commercialHarbor':
      return { kind: 'play', play: { card } };
    default: {
      const _exhaustive: never = card;
      return _exhaustive;
    }
  }
}

export function isInstant(card: PlayableProgressCard): card is InstantCard {
  return (INSTANT as readonly PlayableProgressCard[]).includes(card);
}

export type ProgressPick =
  | { kind: 'tile'; tile: TileId }
  | { kind: 'vertex'; vertex: VertexId }
  | { kind: 'edge'; edge: EdgeId }
  | { kind: 'player'; player: PlayerId }
  | { kind: 'card'; card: Card }
  | { kind: 'die'; die: 'red' | 'yellow'; value: number }
  | { kind: 'confirm' };

export type DraftOutcome = { kind: 'draft'; draft: ProgressDraft } | { kind: 'play'; play: ProgressPlay } | { kind: 'ignored' };

const ignored: DraftOutcome = { kind: 'ignored' };
const play = (play: ProgressPlay): DraftOutcome => ({ kind: 'play', play });
const next = (draft: ProgressDraft): DraftOutcome => ({ kind: 'draft', draft });

function isResource(card: Card): card is Extract<ProgressPlay, { card: 'resourceMonopoly' }>['resource'] {
  return card === 'brick' || card === 'lumber' || card === 'wool' || card === 'grain' || card === 'ore';
}

export function advanceDraft(draft: ProgressDraft, pick: ProgressPick): DraftOutcome {
  switch (draft.card) {
    case 'alchemist': {
      if (pick.kind !== 'die') return ignored;
      const dice = { ...draft, [pick.die]: pick.value };
      return dice.red !== null && dice.yellow !== null ? play({ card: 'alchemist', red: dice.red, yellow: dice.yellow }) : next(dice);
    }
    case 'inventor':
      if (pick.kind !== 'tile') return ignored;
      if (draft.first === null) return next({ ...draft, first: pick.tile });
      return pick.tile === draft.first ? ignored : play({ card: 'inventor', tiles: [draft.first, pick.tile] });
    case 'smith': {
      if (pick.kind === 'confirm') return draft.knights.length > 0 ? play({ card: 'smith', knights: draft.knights }) : ignored;
      if (pick.kind !== 'vertex') return ignored;
      const toggled = draft.knights.includes(pick.vertex)
        ? draft.knights.filter((v) => v !== pick.vertex)
        : [...draft.knights, pick.vertex].slice(-SMITH_MAX_KNIGHTS);
      return next({ ...draft, knights: toggled });
    }
    case 'engineer':
      return pick.kind === 'vertex' ? play({ card: 'engineer', city: pick.vertex }) : ignored;
    case 'medicine':
      return pick.kind === 'vertex' ? play({ card: 'medicine', settlement: pick.vertex }) : ignored;
    case 'intrigue':
      return pick.kind === 'vertex' ? play({ card: 'intrigue', knight: pick.vertex }) : ignored;
    case 'bishop':
      return pick.kind === 'tile' ? play({ card: 'bishop', tile: pick.tile }) : ignored;
    case 'merchant':
      return pick.kind === 'tile' ? play({ card: 'merchant', tile: pick.tile }) : ignored;
    case 'diplomat':
      return pick.kind === 'edge' ? play({ card: 'diplomat', road: pick.edge }) : ignored;
    case 'deserter':
      return pick.kind === 'player' ? play({ card: 'deserter', victim: pick.player }) : ignored;
    case 'spy':
      return pick.kind === 'player' ? play({ card: 'spy', victim: pick.player }) : ignored;
    case 'masterMerchant':
      return pick.kind === 'player' ? play({ card: 'masterMerchant', victim: pick.player }) : ignored;
    case 'merchantFleet':
      return pick.kind === 'card' ? play({ card: 'merchantFleet', good: pick.card }) : ignored;
    case 'resourceMonopoly':
      return pick.kind === 'card' && isResource(pick.card) ? play({ card: 'resourceMonopoly', resource: pick.card }) : ignored;
    case 'tradeMonopoly':
      return pick.kind === 'card' && !isResource(pick.card) ? play({ card: 'tradeMonopoly', commodity: pick.card }) : ignored;
    default: {
      const _exhaustive: never = draft;
      return _exhaustive;
    }
  }
}

export type DraftPrompt = { text: string; confirm: string | null };

export function draftPrompt(draft: ProgressDraft): DraftPrompt {
  switch (draft.card) {
    case 'alchemist':
      return { text: 'Alchemist: set both number dice', confirm: null };
    case 'inventor':
      return { text: draft.first === null ? 'Inventor: pick the first tile to swap' : 'Inventor: pick the second tile', confirm: null };
    case 'smith':
      return {
        text: draft.knights.length === 0 ? 'Smith: pick up to two knights to promote' : `Smith: ${draft.knights.length} picked`,
        confirm: draft.knights.length > 0 ? `Promote ${draft.knights.length}` : null,
      };
    case 'engineer':
      return { text: 'Engineer: pick a city for the free wall', confirm: null };
    case 'medicine':
      return { text: 'Medicine: pick a settlement to upgrade', confirm: null };
    case 'bishop':
      return { text: 'Bishop: pick where the robber goes', confirm: null };
    case 'diplomat':
      return { text: 'Diplomat: pick a road with a loose end', confirm: null };
    case 'intrigue':
      return { text: 'Intrigue: pick an opposing knight on your roads', confirm: null };
    case 'merchant':
      return { text: 'Merchant: pick a tile next to one of your buildings', confirm: null };
    case 'deserter':
    case 'spy':
    case 'masterMerchant':
      return { text: `${PROGRESS_LABEL[draft.card]}: pick a player`, confirm: null };
    case 'merchantFleet':
    case 'resourceMonopoly':
    case 'tradeMonopoly':
      return { text: `${PROGRESS_LABEL[draft.card]}: pick a card type`, confirm: null };
    default: {
      const _exhaustive: never = draft;
      return _exhaustive;
    }
  }
}
