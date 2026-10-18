import { WebSocket } from 'ws';
import { chooseMove, playerIn, privacyLeaks } from './bot.mjs';
import { addressees, defaultSettings } from '@hexlands/engine';

const TURN_TIMER = 15;
const IDLE_FROM_TURN = 4;
const IDLE_KINDS = ['preRoll', 'main', 'discard', 'moveRobber'];
const RETRIES_PER_VIEW = 5;
const GAME_TIMEOUT_MS = 12 * 60 * 1000;

const idleKey = (view) => `${view.turnNumber}|${view.turnIndex}|${view.phase.kind}`;

function openSocket(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
  });
}

const FENCE = { type: 'setName', name: 'fence' };
const FENCE_REPLY = 'Only possible in the lobby';

class Bot {
  constructor(ws, name, table) {
    this.ws = ws;
    this.name = name;
    this.table = table;
    this.inbox = [];
    this.waiters = [];
    this.view = null;
    this.seq = 0;
    this.retries = 0;
    this.inFlight = null;
    this.pending = false;
    this.idlingOn = null;
    ws.on('message', (data) => this.receive(JSON.parse(data.toString())));
  }

  send(msg) {
    this.ws.send(JSON.stringify(msg));
  }

  next(type) {
    const at = this.inbox.findIndex((m) => m.type === type);
    if (at !== -1) return Promise.resolve(this.inbox.splice(at, 1)[0]);
    return new Promise((resolve) => this.waiters.push({ type, resolve }));
  }

  receive(msg) {
    const waiter = this.waiters.findIndex((w) => w.type === msg.type);
    if (waiter !== -1) this.waiters.splice(waiter, 1)[0].resolve(msg);
    else if (msg.type === 'joined' || msg.type === 'room') this.inbox.push(msg);
    if (msg.type === 'game') this.onGame(msg.view);
    if (msg.type === 'error') this.onError(msg.message);
  }

  onGame(view) {
    this.seq += 1;
    this.view = view;
    this.retries = 0;
    for (const leak of privacyLeaks(view)) this.table.fail(`${this.name} ${leak}`);
    if (view.phase.kind === 'gameOver') {
      this.table.finished(this, view);
      return;
    }
    this.schedule();
  }

  onError(message) {
    const sent = this.inFlight;
    if (sent === null) {
      this.table.fail(`${this.name} got an unprompted error: ${message}`);
      return;
    }
    if (message !== FENCE_REPLY) {
      sent.error = message;
      sent.fresh = sent.seq === this.seq;
      return;
    }
    this.inFlight = null;
    if (sent.error === null || this.retryAfter(sent)) this.schedule();
  }

  retryAfter(sent) {
    if (sent.fresh && sent.strict) {
      this.table.fail(`${this.name}: hint-legal ${sent.action.type} in ${this.view.phase.kind} rejected: ${sent.error}`);
    } else {
      const reason = `${sent.action.type}${sent.fresh ? '' : ' (stale view)'}: ${sent.error}`;
      this.table.tolerated.set(reason, (this.table.tolerated.get(reason) ?? 0) + 1);
    }
    if (sent.seq !== this.seq) return true;
    if (this.retries >= RETRIES_PER_VIEW) return false;
    this.retries += 1;
    if (sent.action.type !== 'confirmTrade') return true;
    this.dispatch({ action: { type: 'cancelTrade', trade: sent.action.trade }, strict: false });
    return false;
  }

  schedule() {
    if (this.pending) return;
    this.pending = true;
    setImmediate(() => {
      this.pending = false;
      try {
        this.decide();
      } catch (error) {
        this.table.fail(`${this.name} crashed deciding in ${this.view?.phase.kind}: ${error.stack}`);
      }
    });
  }

  shouldIdle(view) {
    if (this.idlingOn === idleKey(view)) return true;
    this.idlingOn = null;
    const kind = view.phase.kind;
    const mine = addressees(view).includes(view.you);
    if (!mine || view.turnNumber < IDLE_FROM_TURN || !IDLE_KINDS.includes(kind) || this.table.idled.has(kind)) return false;
    this.table.idled.add(kind);
    this.idlingOn = idleKey(view);
    return true;
  }

  decide() {
    const view = this.view;
    if (view === null || view.phase.kind === 'gameOver' || this.inFlight !== null) return;
    if (this.shouldIdle(view)) return;
    const move = chooseMove(view);
    if (move !== null) this.dispatch(move);
  }

  dispatch(move) {
    this.inFlight = { ...move, seq: this.seq, error: null, fresh: false };
    this.table.actions += 1;
    this.send({ type: 'action', action: move.action });
    this.send(FENCE);
  }
}

export async function playWsGame({ base, expansion, players }) {
  const started = Date.now();
  const failures = [];
  let resolveDone;
  const done = new Promise((resolve) => (resolveDone = resolve));
  const endings = new Map();
  const table = {
    idled: new Set(),
    tolerated: new Map(),
    actions: 0,
    fail: (why) => failures.length < 20 && failures.push(why),
    finished: (bot, view) => {
      endings.set(bot, view);
      if (endings.size === players) resolveDone();
    },
  };

  const res = await fetch(`${base}/api/rooms`, { method: 'POST' });
  const { id: room } = await res.json();
  const wsUrl = `${base.replace('http', 'ws')}/ws`;
  const join = async (i) => {
    const bot = new Bot(await openSocket(wsUrl), `bot${i + 1}`, table);
    bot.send({ type: 'join', room, name: `Bot ${i + 1}`, token: null });
    bot.you = (await bot.next('joined')).you;
    return bot;
  };
  const host = await join(0);
  host.send({ type: 'updateSettings', settings: { expansion, maxPlayers: players, turnTimer: TURN_TIMER } });
  for (;;) {
    const { room: view } = await host.next('room');
    if (view.settings.expansion === expansion && view.settings.maxPlayers === players) break;
  }
  const bots = [host];
  for (let i = 1; i < players; i++) bots.push(await join(i));
  host.send({ type: 'start' });

  const timeout = new Promise((resolve) => setTimeout(() => resolve('timeout'), GAME_TIMEOUT_MS).unref());
  if ((await Promise.race([done, timeout])) === 'timeout') table.fail(`no gameOver within ${GAME_TIMEOUT_MS / 60000} min`);
  for (const bot of bots) bot.ws.close();

  const views = [...endings.values()];
  const final = views[0];
  const summary = { actions: table.actions, seconds: Math.round((Date.now() - started) / 1000), tolerated: 0, turns: 0, winner: null };
  summary.tolerated = [...table.tolerated.values()].reduce((a, b) => a + b, 0);
  if (process.env.E2E_VERBOSE) for (const [reason, n] of table.tolerated) console.log(`    ${n}x ${reason}`);
  if (final) {
    const winner = final.phase.winner;
    const champion = playerIn(final, winner);
    summary.turns = final.turnNumber;
    summary.winner = `${champion.name} ${champion.vp}/${final.settings.vpToWin} VP`;
    if (views.some((v) => v.phase.kind !== 'gameOver' || v.phase.winner !== winner)) failures.push('clients disagree on the winner');
    if (champion.vp < final.settings.vpToWin) failures.push(`winner has ${champion.vp} < ${final.settings.vpToWin} VP`);
    const expectedVp = defaultSettings(expansion).vpToWin;
    if (final.settings.vpToWin !== expectedVp) failures.push(`${expansion} game played to ${final.settings.vpToWin} VP, expected ${expectedVp}`);
    if (final.settings.expansion !== expansion || final.order.length !== players) failures.push('game started with the wrong settings');
    const autoTurns = final.log.filter(({ event }) => event.type === 'turnEnded' && event.auto).length;
    if (autoTurns === 0) failures.push('no turn was ended by the timer, autoAct never ran');
    summary.autoTurns = autoTurns;
  }
  return { failures, summary };
}
