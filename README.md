# Hexlands

Hexlands is a browser game of Catan for 3 to 6 friends, modeled on colonist.io. It plays the base game and the Cities & Knights expansion. One computer runs the server, and everyone else joins from their browser with an invite link.

## Requirements

- Node.js 20 or newer.
- For `npm run share`, the `cloudflared` tool: `brew install cloudflared`.
- For `npm run e2e`, Playwright's Chromium: `npx playwright install chromium`.

Install the dependencies once:

```sh
npm install
```

## Run it

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the game server on port 3000 and the Vite dev client on <http://localhost:5173>, both reloading on change. Open port 5173. |
| `npm start` | Builds the client and serves it from the game server on <http://localhost:3000>. The server listens on every network interface, so friends on your Wi-Fi can open `http://<your-computer's-LAN-IP>:3000`. |
| `npm run share` | Does the same as `npm start`, then opens a Cloudflare quick tunnel and prints a public `https://….trycloudflare.com` link that works from anywhere. The link changes each run. |

Set `PORT` to use a port other than 3000, for example `PORT=4000 npm start`. `npm run share` uses the same variable.

## Invite friends

1. Open the game, type your name, and click **Create private room**.
2. Click **Copy invite link** in the lobby and send the link to your friends. When you play over `npm run share`, create the room from the public link so that the invite link is public too.
3. Each friend opens the link and picks a name. The first person in the room is the host.
4. When at least 3 players are seated, the host clicks **Start game**.

If someone closes the tab or loses connection, they get their seat back by opening the same link in the same browser. After a game, the host clicks **Rematch** to send everyone back to the lobby.

## Settings

The host sets these in the lobby before the game starts.

| Setting | Choices | Default |
| --- | --- | --- |
| Expansion | Base, Cities & Knights | Base |
| Max players | 3 to 6. Games with 5 or 6 players use the larger board and a special build phase. | 4 |
| Points to win | 3 to 20. Switching the expansion resets it to that expansion's default. | 10 for Base, 13 for Cities & Knights |
| Turn timer | Off, 15s, 30s, 1 min, 2 min. When time runs out, the game plays a safe move for the player. Setup, discards, and the robber get a share of the turn time. | 1 min |
| Discard limit | 5 to 20 cards. A player holding more than this loses half their cards on a 7. | 7 |
| Friendly robber | On or off. The robber cannot target players with 2 points or fewer. | On |
| Hidden bank | On or off. Hides how many cards the bank holds. | Off |
| Dice | Random, or Balanced, which deals rolls from a shuffled deck of all 36 outcomes. | Balanced |

## Check your changes

| Command | What it checks |
| --- | --- |
| `npm test` | Runs the unit tests in every package with Vitest, including 400 random full games against the rules engine. |
| `npm run typecheck` | Runs `tsc` over the engine, server, and client packages. |
| `npm run e2e` | Builds the client, starts the production server on a free port, and plays real games to a winner. Headless WebSocket bots play Base with 3, 4, and 6 players and Cities & Knights with 3, 4, and 5 players. Three Chromium windows play a Base game to 3 points through the UI, including a page reload and a turn that the timer ends. It prints one `PASS` or `FAIL` line per scenario and exits non-zero on any failure. The run takes about 2 minutes. |

`npm run e2e` saves screenshots and the server log to `$E2E_OUT`, or to `hexlands-e2e` in your temp directory when `E2E_OUT` is unset. Set `E2E_ONLY` to a scenario name prefix to run part of the suite, for example `E2E_ONLY=browser npm run e2e` or `E2E_ONLY="ws C&K" npm run e2e`.
