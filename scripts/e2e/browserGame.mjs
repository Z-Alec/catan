import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { addressees, CARDS, COSTS, placementHints, RESOURCES, tradeRates } from '@hexlands/engine';
import { currentOf, playerIn } from './bot.mjs';

const NAMES = ['Ana', 'Ben', 'Cy'];
const VP_TO_WIN = 3;
const DEFAULT_VP = 10;
const TICK_MS = 150;
const SETTLE_MS = 6000;
const GAME_TIMEOUT_MS = 10 * 60 * 1000;
const RELOAD_ON_TURN = 3;
const IDLE_ON_TURN = 5;
const GOALS = [COSTS.city, COSTS.settlement, COSTS.road];
const CARD_TITLE = Object.fromEntries(CARDS.map((c) => [c, `Add ${c[0].toUpperCase()}${c.slice(1)}`]));

const has = (hand, cost) => Object.entries(cost).every(([c, n]) => hand[c] >= n);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function until(predicate, timeoutMs, what) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await sleep(TICK_MS);
  }
  throw new Error(`timed out waiting for ${what}`);
}

async function openSeat(browser, name, failures) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const page = await context.newPage();
  const seat = { name, page, view: null, seq: 0, joined: [], you: null };
  page.on('pageerror', (error) => failures.push(`${name} page error: ${error.message}`));
  page.on('console', (msg) => msg.type() === 'error' && failures.push(`${name} console error: ${msg.text()}`));
  page.on('websocket', (ws) => {
    ws.on('framereceived', ({ payload }) => {
      const msg = JSON.parse(payload.toString());
      if (msg.type === 'joined') seat.joined.push(msg.you);
      if (msg.type !== 'game') return;
      seat.view = msg.view;
      seat.seq += 1;
    });
  });
  return seat;
}

function bankTradeFor(view, me) {
  const rates = tradeRates(view, me.id);
  for (const goal of GOALS) {
    const missing = RESOURCES.find((r) => me.hand[r] < (goal[r] ?? 0));
    if (!missing) continue;
    const spare = RESOURCES.find((c) => c !== missing && me.hand[c] >= rates[c] + (goal[c] ?? 0));
    if (spare && (!view.bank || view.bank[missing] > 0)) return { give: spare, get: missing };
  }
  return null;
}

const EDGE_TARGET = '.target-edge .target-hit';
const VERTEX_TARGET = '.target-vertex .target-hit';

async function clickTarget(page, selector) {
  const targets = page.locator(selector);
  await targets.first().waitFor({ state: 'attached', timeout: SETTLE_MS });
  const count = await targets.count();
  const lineHasNoArea = selector === EDGE_TARGET;
  await targets.nth(Math.floor(Math.random() * count)).click({ force: lineHasNoArea });
}

const action = (page, label) => page.locator('.action-bar button.action', { hasText: label });

async function build(page, label, target) {
  await action(page, label).click();
  await clickTarget(page, target);
}

async function mainTurn(seat, view, me) {
  const { page } = seat;
  const hints = placementHints(view, me.id);
  if (hints.cities.length > 0) return build(page, 'City', VERTEX_TARGET);
  if (hints.settlements.length > 0) return build(page, 'Settlement', VERTEX_TARGET);
  if (hints.roads.length > 0 && me.roads.length < 6) return build(page, 'Road', EDGE_TARGET);
  const trade = bankTradeFor(view, me);
  if (trade) {
    await action(page, 'Trade').click();
    const composer = page.locator('.trade-composer');
    await composer.getByRole('button', { name: 'Bank & ports' }).click();
    await composer.locator('.trade-side').nth(0).locator(`button[title="${CARD_TITLE[trade.give]}"]`).click();
    await composer.locator('.trade-side').nth(1).locator(`button[title="${CARD_TITLE[trade.get]}"]`).click();
    return composer.getByRole('button', { name: 'Trade with bank' }).click();
  }
  return action(page, 'End turn').click();
}

async function discard(page, owed) {
  const dialog = page.getByRole('dialog');
  for (let picked = 0; picked < owed; picked++) await dialog.locator('.counter-face:enabled').first().click();
  await dialog.getByRole('button', { name: new RegExp(`Discard ${owed}/${owed}`) }).click();
}

async function step(seat, flags) {
  const view = seat.view;
  const me = playerIn(view, view.you);
  const { page } = seat;
  switch (view.phase.kind) {
    case 'setup':
      return clickTarget(page, view.phase.step === 'road' ? EDGE_TARGET : VERTEX_TARGET);
    case 'preRoll':
      return action(page, 'Roll').click();
    case 'discard':
      return discard(page, view.phase.pending[me.id]);
    case 'moveRobber':
      return clickTarget(page, '.target-tile');
    case 'steal':
      return clickTarget(page, '.steal-target');
    case 'main':
      if (view.turnNumber >= IDLE_ON_TURN && !flags.idled) {
        flags.idled = view.turnNumber;
        return;
      }
      if (flags.idled === view.turnNumber) return;
      return mainTurn(seat, view, me);
    default:
      throw new Error(`browser bot has no move for ${view.phase.kind}`);
  }
}

async function act(seat, flags, out) {
  const before = seat.seq;
  const phase = seat.view.phase.kind;
  try {
    await step(seat, flags);
  } catch (error) {
    await seat.page.screenshot({ path: join(out, `browser-stuck-${seat.name}.png`) }).catch(() => {});
    throw new Error(`${seat.name} could not play ${phase} on turn ${seat.view.turnNumber}: ${error.message}`);
  }
  await until(() => seat.seq !== before || flags.idled === seat.view.turnNumber, SETTLE_MS, `${seat.name}'s ${seat.view.phase.kind} to land`).catch(
    () => {},
  );
}

async function reloadMidGame(seat) {
  const you = seat.view.you;
  const joinedBefore = seat.joined.length;
  await seat.page.reload();
  await until(() => seat.joined.length > joinedBefore, SETTLE_MS * 2, `${seat.name} to rejoin`);
  if (seat.joined.at(-1) !== you) throw new Error(`${seat.name} came back as ${seat.joined.at(-1)}, not ${you}`);
  await seat.page.locator('.action-bar').waitFor({ timeout: SETTLE_MS });
  if (seat.view.you !== you) throw new Error(`${seat.name} lost its seat after reload`);
}

async function setUpRoom(seats, base, out) {
  const [host, ...guests] = seats;
  await host.page.goto(base);
  await host.page.locator('#name').fill(host.name);
  await host.page.getByRole('button', { name: 'Create private room' }).click();
  const invite = host.page.locator('.invite input[aria-label="Invite link"]');
  await invite.waitFor();
  const inviteUrl = await invite.inputValue();

  const points = host.page.locator('.setting', { hasText: 'Points to win' });
  for (let vp = DEFAULT_VP - 1; vp >= VP_TO_WIN; vp--) {
    await points.getByRole('button', { name: 'Decrease' }).click();
    await points.locator('b', { hasText: new RegExp(`^${vp}$`) }).waitFor();
  }
  const timer = host.page.locator('.setting', { hasText: 'Turn timer' }).getByRole('radio', { name: '15s' });
  await timer.click();
  await host.page.locator('.setting', { hasText: 'Turn timer' }).locator('[aria-checked="true"]', { hasText: '15s' }).waitFor();

  for (const guest of guests) {
    await guest.page.goto(inviteUrl);
    await guest.page.getByLabel('Your name').fill(guest.name);
    await guest.page.getByRole('button', { name: 'Join room' }).click();
    await guest.page.getByText('Waiting for the host to start').waitFor();
  }
  await host.page.locator('.seat-list .seat:not(.open)').nth(seats.length - 1).waitFor();
  await host.page.screenshot({ path: join(out, 'browser-1-lobby.png') });
  await host.page.getByRole('button', { name: 'Start game' }).click();
  await until(() => seats.every((s) => s.view !== null), SETTLE_MS, 'every browser to get the board');
  return inviteUrl;
}

async function checkEndGame(seats, winnerName, out) {
  for (const seat of seats) {
    const overlay = seat.page.locator('.endgame');
    await overlay.getByRole('heading', { name: `${winnerName} wins!` }).waitFor({ timeout: SETTLE_MS });
    await seat.page.screenshot({ path: join(out, `browser-3-end-${seat.name}.png`) });
    for (const tab of ['Dice', 'Resources', 'Income', 'Activity', 'Overview']) {
      const button = overlay.getByRole('tab', { name: tab });
      await button.click();
      if ((await button.getAttribute('aria-selected')) !== 'true') throw new Error(`${seat.name}: ${tab} tab did not open`);
      if ((await overlay.locator('.endgame-grid').innerText()).trim() === '') throw new Error(`${seat.name}: ${tab} tab is empty`);
      if (seat === seats[0] && tab === 'Dice') await seat.page.screenshot({ path: join(out, 'browser-4-dice-tab.png') });
    }
  }
}

async function backToLobby(seats, out) {
  const [host, ...guests] = seats;
  await host.page.locator('.endgame').getByRole('button', { name: 'Rematch' }).click();
  await host.page.getByRole('button', { name: 'Start game' }).waitFor({ timeout: SETTLE_MS });
  for (const guest of guests) await guest.page.getByText('Waiting for the host to start').waitFor({ timeout: SETTLE_MS });
  const seated = await host.page.locator('.seat-list .seat:not(.open)').count();
  if (seated !== seats.length) throw new Error(`lobby shows ${seated} seats after rematch`);
  await host.page.screenshot({ path: join(out, 'browser-5-rematch-lobby.png') });
}

export async function playBrowserGame({ base, out }) {
  const started = Date.now();
  const failures = [];
  const browser = await chromium.launch();
  const summary = { turns: 0, winner: null, clicks: 0, reloaded: null, timedOutTurns: 0, seconds: 0 };
  try {
    const seats = [];
    for (const name of NAMES) seats.push(await openSeat(browser, name, failures));
    await setUpRoom(seats, base, out);

    const flags = { idled: null, reloaded: false };
    const deadline = Date.now() + GAME_TIMEOUT_MS;
    let shotMidGame = false;
    while (seats.some((s) => s.view.phase.kind !== 'gameOver')) {
      if (Date.now() > deadline) throw new Error('game did not finish in time');
      const view = seats[0].view;
      if (!flags.reloaded && view.turnNumber >= RELOAD_ON_TURN && view.phase.kind === 'preRoll') {
        const guest = seats[1];
        await reloadMidGame(guest);
        flags.reloaded = true;
        summary.reloaded = `${guest.name} kept seat`;
      }
      if (!shotMidGame && view.turnNumber >= RELOAD_ON_TURN) {
        await seats[0].page.screenshot({ path: join(out, 'browser-2-midgame.png') });
        shotMidGame = true;
      }
      const ready = seats.filter((s) => s.view.phase.kind !== 'gameOver' && addressees(s.view).includes(s.view.you));
      if (ready.length === 0) {
        await sleep(TICK_MS);
        continue;
      }
      await Promise.all(ready.map((s) => act(s, flags, out)));
      summary.clicks += ready.length;
      if (ready.every((s) => flags.idled === s.view.turnNumber && s.view.phase.kind === 'main' && currentOf(s.view) === s.view.you)) {
        await sleep(TICK_MS);
      }
    }

    const final = seats[0].view;
    const winner = playerIn(final, final.phase.winner);
    summary.turns = final.turnNumber;
    summary.winner = `${winner.name} ${winner.vp}/${final.settings.vpToWin} VP`;
    summary.timedOutTurns = final.log.filter(({ event }) => event.type === 'turnEnded' && event.auto).length;
    if (final.settings.vpToWin !== VP_TO_WIN) failures.push(`game played to ${final.settings.vpToWin}, not ${VP_TO_WIN}`);
    if (winner.vp < VP_TO_WIN) failures.push(`winner has only ${winner.vp} VP`);
    if (seats.some((s) => s.view.phase.winner !== winner.id)) failures.push('browsers disagree on the winner');
    if (summary.timedOutTurns === 0) failures.push('the idle turn was not ended by the timer');
    if (!flags.reloaded) failures.push('game ended before the reload check ran');
    await checkEndGame(seats, winner.name, out);
    await backToLobby(seats, out);
  } catch (error) {
    failures.push(String(error?.message ?? error));
  } finally {
    summary.seconds = Math.round((Date.now() - started) / 1000);
    await browser.close();
  }
  return { failures, summary };
}
