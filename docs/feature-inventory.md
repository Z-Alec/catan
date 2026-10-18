# Feature inventory: colonist.io private-room play (reference for an original clone)

Scope: private-room friend play, Base game and Cities & Knights (C&K), 3-6 players.
This file describes behavior and layout in our own words. It holds no copied code, art, sound or long text.
Reference screenshots live outside the repo, in the session scratchpad `rea/` folder.

Legend:
- **[O-play]** observed by playing a live game as a guest (Playwright + Chrome, 1440x900).
- **[O-ws]** observed in decoded websocket frames (names and field shapes only).
- **[O-help]** read on a public colonist.io help page (`/catan-rules/...`).
- **[I]** inferred. Not seen directly.

Session facts: guest play worked with no sign-up and no captcha. C&K, 5-6P modes and most maps need a paid membership, so we could not play C&K or 5-6P.

---

## 1. Lobby and room flow

### 1.1 Create
- Left nav: Leaderboards, Rooms, Play, Store, More. Rooms has a "Create Room" button. **[O-play]**
- A guest gets an auto name like `Word#1234`. A pencil icon lets you edit it. A "Login" button sits next to the name. **[O-play]**
- A new room gets a short ID made of a word plus 4 digits (example shape: `tile8412`). The URL becomes `/#<roomId>`. **[O-play]**
- A rematch room gets a long numeric ID. **[O-play]**

### 1.2 Room screen layout (3 columns) **[O-play]**
- **Left, "Players (n/max)":** one card per seat. Each card shows:
  - avatar, name, "(You)" tag and karma (`Karma: x/y`)
  - a strip with your colour's road, settlement and city icons
  - a green "READY" label
- Empty seats show an "Add Bot" button.
- Bot cards show an Easy / Medium / Hard switch (default Medium) and an X to remove the bot.
- Below the seats: "Friends (0/0)", with a "Login to add friends" link for guests.
- **Centre, "Room ID: <id>":** a close (X) button, then these sections in order:
  1. Invite Friends: a read-only invite URL, a "Copy" button and an info tooltip.
  2. A membership upsell banner.
  3. Game Mode carousel.
  4. Map carousel.
  5. Rules toggle tiles, with an info (i) icon that opens a modal explaining each rule.
  6. Advanced Settings.
  7. A sticky "Start Game" button at the bottom.
- **Right, "Chat":** a message list, a "Send a message" input and a mute icon.

### 1.3 Invite and join
- The invite link is the room URL. Opening it joins the room. **[O-play]** We did not test a second human client. **[I]**
- The join handshake on the wire is: `Connected` → `SessionEstablished` → client `requestQueueAccess{clientVersion}` → server `queueAccess` → `stateUpdated`. **[O-ws]**

### 1.4 Seat, colour and avatar pick **[O-play]**
- Clicking your own card opens a modal with your avatar and name (editable), and two tabs: Avatar and Color.
- The Color tab has 12 free colours: red, blue, orange, green, black, and pastel or grey variants. A "Get More Colors" button leads to paid colours.
- Each session carries `availableColors`, so taken colours drop out of the list. **[O-ws]**
- Seat order is not chosen in the room. The room state has `playOrderSelectionActive` (false in our room), which suggests an optional "choose play order" step. **[I]**

### 1.5 Host controls
- The room creator can do all of these: **[O-play]**
  - add and remove bots
  - set bot difficulty
  - change every setting
  - start the game
- Every settings change plays a short sound. **[O-play]**
- The room state has `kickedUserIds`, so the host can kick humans. **[I]** We saw no kick button with only bots in the room.
- Start conditions: everyone is ready, and every chosen mode or map is owned. **[I]**
  - If you pick a premium mode or map you do not own, a notice appears under Start: "you selected a premium mode you do not own". **[O-play]**
  - Clicking Start in that state opens a membership modal. **[O-play]**

### 1.6 Room messages (client → server, JSON with a `type` string) **[O-ws]**
`addBot`, `setVictoryPointsToWin{victoryPoints}`, `setCardDiscardLimit{limit}`, `setGameSpeed{gameSpeed}`, `setMaxPlayers{maxPlayers}`, `setGameMode{gameMode}`, `setMap{map}`, `setDiceType{diceType}`, `setFriendlyRobber{friendlyRobber}`, `setHiddenBankCards{hiddenBankCards}`, `startGame{clientVersion}`, `requestQueueAccess{clientVersion}`.
The private toggle, bot difficulty, remove bot and kick have their own messages, but we did not capture their names. **[I]**

### 1.7 Room state (server → client `stateUpdated`, full snapshot each time) **[O-ws]**
- Room fields: `roomId`, `updateSequence`, `private`, `playOrderSelectionActive`, `minimumKarma`, `gameMode`, `map`, `diceType`, `victoryPointsToWin`, `victoryPointsRecommendedLimit`, `victoryPointsMaxAllowed`, `cardDiscardLimit`, `maxPlayers`, `gameSpeed`, `botSpeed`, `hiddenBankCards`, `friendlyRobber`, `isTournament`, `kickedUserIds`, `creationPhase` (`"settings"`), `sessions[]`.
- Session fields: `roomSessionId`, `userSessionId`, `userId`, `isBot`, `isReadyToPlay`, `selectedColor`, `username`, `isMember`, `isLoggedIn`, `icon`, `karmaCompletedGames`, `karmaTotalGames`, `availableColors`, `botDifficulty`.
- There is also an `infoMessageUpdated` message (banner or notice text). **[O-ws]**

---

## 2. Room settings: options and defaults

| Setting | Control | Options seen | Default | Evidence |
|---|---|---|---|---|
| Game mode | carousel of tiles, lock icon on paid ones | Base (free), Colonist Rush, Base 5-6P, Base 7-8P, Cities & Knights, C&K 5-6P, more off-screen | Base (`classic4P`) | [O-play][O-ws] |
| Map | carousel; "Weekly Free" ribbon | Base, Volcano (weekly free), Base Random, Base 5-6P, more locked | Base (`classic4P`) | [O-play][O-ws] |
| Private Game | toggle tile | hides the room from the public list; invite only | off | [O-play] |
| Hide Bank Cards | toggle tile | hides how many cards the bank holds | off | [O-play] |
| Friendly Robber | toggle tile | you cannot rob players under 3 VP | on | [O-play] |
| Balanced Dice | toggle tile | on = "ideal" spread of rolls; off = real random (`diceType: "random"`) | on | [O-play][O-ws] |
| No Trolls | toggle tile, member only | only players with 19/20 karma or more may join (`minimumKarma`) | off | [O-play] |
| Turn timer | < value > stepper, wraps around | 15s, 30s, 60s, 120s, "200m" (keys `base15s` … `base120s`, `base12000s`) | 60s | [O-play][O-ws] |
| Max players | < n/limit > stepper | Base map capped at 4. 5-6 needs a 5-6P mode | 4 | [O-play] |
| Points to win | slider | 3 to 20; server also sends a "recommended limit" of 16 | 10 (C&K: 13 [O-help]) | [O-play][O-ws] |
| Card discard limit | slider | 5 to 20 | 7 | [O-play][O-ws] |
| Bot speed | not shown | `botSpeed: "fast"` | fast | [O-ws] |

- In-game, Settings → Game Info shows all of these back. Example: VPs to Win 10, Discard Limit 7, Timer 60s, Mode Base, Scenario None, Map Base, Players 4, Dice Random, Karma Inactive, Bank Cards Hidden, Friendly Robber Inactive. **[O-play]**
- **Clone note:** our clone needs 3-6 players. Base 3-4 uses the standard board. 5-6 uses a 30-tile board, larger banks (24 of each resource, 34 dev cards) and a Special Build Phase between turns. **[O-help]**

---

## 3. In-game screen layout (desktop 1440x900) **[O-play]**

- **Ads:** banners on the far left and far right. Not needed.
- **Left icon column** (top-left of the board area):
  - Settings (gear)
  - Rulebook
  - Fullscreen
  - Info
- **Board (centre):** hex island on a sea background.
  - Ports are small ships on the coast. Each is labelled "2:1" with a resource icon, or "3:1 ?". Two short piers point to the two port corners.
  - Number tokens show probability dots. 6 and 8 are red.
  - The desert holds the robber, drawn as a grey pawn.
  - Valid build spots appear as translucent circles on corners or edge midpoints.
  - Tiles hit by a roll flash, and the gained card flies off the tile.
- **Dice:** two large dice at the bottom-right of the board. You click the dice to roll.
- **Right column, top: Game log.**
  - One line per event, with the player's icon (human or bot) and the name in the player's colour.
  - Resources and pieces appear as small inline icons.
  - A thin divider separates turns.
  - The first lines are a welcome note, a rulebook link and "/help" for chat commands.
- **Right column: Chat bar.** A collapsible header ("Chat ^") under the log.
- **Right column: Bank strip.** A bank icon, then 5 resource stacks and a dev-card stack. With Hide Bank Cards on, the counts are hidden.
- **Right column, bottom: Player panels.**
  - One compact panel per opponent, stacked. Your own panel sits at the bottom and is larger.
  - Each panel shows: name, avatar ringed in the player's colour, a VP badge, resource card count (face-down card with a number), dev card count, knights played (Largest Army counter) and longest road length.
  - Dots next to an avatar mean that player is "thinking" or acting.
  - When you hold a playable dev card, your dev-card icon shows "!".
- **Bottom bar, left: your hand.** Resource cards are fanned by type, with a count badge on each.
  - The hand background turns red when you hold more cards than the discard limit.
  - Just-received cards pop up above the hand for a moment.
- **Bottom bar, action buttons** (left to right):
  - Trade.
  - Buy Development Card.
  - Road, Settlement and City, each with a "pieces left" badge (starts at 15, 5 and 4).
  - Last slot: an hourglass when it is not your turn, a "skip/end turn" double-arrow on your turn.
  - Buttons grey out when you cannot afford the item.
- **Status pill** (above the action buttons):
  - Shows the current player's avatar and a phrase: "Your Turn", "<Name>'s Turn", "Place Settlement", "Roll Dice", "Build Road", "Answer Trade", "Game End".
  - In build mode, the item's cost cards show to the left of the pill.
- **Turn timer:** an mm:ss box next to the status pill. It counts down and turns red near zero.
- **Hint marker:** a small star badge near the bottom centre (beginner hints). **[I]**

---

## 4. Turn flow and prompts

### 4.1 Setup placement **[O-play]**
- Snake order: 1→N, then N→1.
- A prompt card at the bottom-left shows a piece icon, a title and a short tip. Example: second settlement, "you get resources from the tiles around it". A tick button closes the prompt.
- Placing a piece takes two clicks:
  1. Click a highlighted spot. A confirm bubble appears above it.
  2. Click the bubble to place the piece.
- After each settlement, you place one road from it.
- The second settlement pays out starting resources. The log says "received starting resources" with icons.
- The phase end plays a sound. **[O-play]**

### 4.2 Roll and production **[O-play][O-ws]**
- "Roll Dice" pill → click the dice (or press Space). The dice animate.
- The log shows "<P> rolled [die][die]", then "<P> got [icons]" for each player who gets cards.
- If the robber sits on a rolled tile, the log says "<tile> is blocked by the Robber. No resources produced".
- If the timer runs out, a bot acts for you. Log example: "Bot is selecting where to place Robber for <P>". **[O-play]**
- The server sends a `{trigger, outcome, msAllocated}` message on timer events. **[O-ws]**

### 4.3 Build **[O-play]**
- Click Road, Settlement or City → the pill shows "Build X" with its cost, and legal spots highlight.
- Click a spot, then confirm, to place the piece. Click the button again to cancel. **[I]**
- The log says "<P> built a Road". Settlements add "(+1 VP)".

### 4.4 Robber and discard
- On a 7, everyone over the discard limit must discard half. **[O-ws]**
  - A select-cards prompt appears with a title, a body with the count to discard, valid cards, a pick count and a cancel flag.
- The roller moves the robber to a tile, then picks a victim among adjacent players. **[O-ws]**
  - The victim prompt has the players to choose from and an `isPirate` flag.
- Log: "<P> moved Robber to <tile>", then "You stole <card> from <Q>". Others see a hidden card. **[O-play]**
- Friendly Robber removes players under 3 VP from the victim list. **[O-play]** (rule text)

### 4.5 Trading **[O-play][O-ws]**
- The Trade button opens a trade panel in place of the hand area:
  - a top row of 5 resource buttons (what you want) and a bank icon
  - a middle area with two rows: "they give" (green down arrow) and "you give" (red up arrow), with an avatar
  - a bottom row of your hand, each card tagged with your best bank ratio (4:1, 3:1 or 2:1 from ports)
  - a vertical button stack: **Bank Trade** (tick), **Player Trade** (tick) and **X** (close)
- **Player offer:** the log says "<P> wants to give [x][x] for [y]". All other players get an offer card at the top centre of the board. The card shows:
  - the offerer's avatar and a collapse caret
  - the cards they give and the cards they want
  - three buttons: **Counter** (pencil), **Decline** (X) and **Accept** (tick)
- The offerer sees each player's response mark: accepted, declined or countering. The offerer then picks one accepter to finish the trade. **[I]** We saw response codes arrive, but the bot declined our offer.
- Offers close at the end of the turn and when the turn changes. **[O-ws]**
- **Bank and port trade:** done at once with no prompt. The log says "<P> gave bank [4 icons] and took [1]". **[O-play]**
- **Wire:** the client sends action 49 `{creator, isBankTrade, counterOfferInResponseToTradeId, offeredResources[], wantedResources[]}`. The server diff holds `tradeState.activeOffers[id]` with `playerResponses{color: code}` and `playersCreatingCounterOffer{color: bool}`, plus `closedOffers`. **[O-ws]**

### 4.6 Development cards
- Buy button → a card is added. Your panel's dev icon changes to "!" with the count. **[O-play]**
- Playing a card (knight, road building, year of plenty, monopoly, VP) opens a card picker. **[I]** Not exercised.
  - Sounds exist for "devcard used" and "monopoly". **[O-play]**
- Largest Army and Longest Road counters sit on each panel. Earning one plays an achievement sound. **[O-play]**

### 4.7 End turn **[O-play]**
- The double-arrow button or Space ends your turn. The pill switches to "<Next>'s Turn" and the timer resets.

### 4.8 In-game menu **[O-play]**
- The gear opens a menu: Settings, Pause Game, Karma (shows "Disabled" in bot games) and Leave Game.
- **Pause:** a dark overlay with "Paused", a long countdown (about 60:00) and a "Resume" button. The log says "Game Paused".
- **Settings modal** has four sections:
  - **Audio:** volume slider, 0 to 100.
  - **Display:** animation on/off; graphics Low, Medium, High or Ultra.
  - **Controls:** keyboard shortcuts on/off. Space rolls and ends the turn, P pauses, F goes fullscreen, M mutes, up/down arrows change volume.
  - **Game Info:** the read-only settings summary from section 2.
- **Leave Game:** a confirm dialog ("Go back to Home?") with X and tick buttons. Then the client returns to the home page.

### 4.9 Chat **[O-play]**
- A chat panel shows in both the room and the game. In-game it collapses under the log.
- Chat supports slash commands (the log points to "/help").
- A new message plays a notification sound.

---

## 5. Websocket shapes (in-game) **[O-ws]**

- **Transport:** binary frames, MessagePack-style. Client frames start with a short channel tag.
- **Lobby frames:** JSON with a `type` string (section 1.6).
- **Client → server:** `{action: <int>, payload, sequence}`.

| Action | Meaning | Payload |
|---|---|---|
| 1 | join or resync | — |
| 2 | roll dice | — |
| 5 | join game | `{gameId, clientVersion}` |
| 9 | (not identified) | — |
| 10 | enter road build mode | — |
| 11 | place road | edge index |
| 15 | place settlement | corner index |
| 47 | (not identified) | boolean |
| 49 | create trade offer | see 4.5 |
| 59 | rematch | — |
| 62 | ack or ready | boolean |
| 64 | (not identified) | boolean |
| 66 | hover or select a spot | index or null |

- **Server → client:** `{id, data:{type:<int>, payload}}`.

| Type | Meaning | Payload |
|---|---|---|
| 1 | full game snapshot on join or reconnect | — |
| 28 | resource payout list | `[{owner, tileIndex, distributionType, card}]` |
| 30–33 | highlight lists (which corners, edges or tiles are clickable) | — |
| 43 | card move | `{givingPlayer, givingCards[], receivingPlayer, receivingCards[]}` |
| 13 | select-cards prompt (discard) | — |
| 29 | select-player prompt (rob) | — |
| 45 | end-game stats | see section 7 |
| 91 | state diff | `{diff, timeLeftInState}` |
| 95 | timer or bot-takeover event | — |
| 62, 64, 77, 80 | small signals | not identified |

- **State diff (type 91) keys:**
  - `mapState.tileCornerStates[i]{owner, buildingType}`
  - `mapState.tileEdgeStates[i]{owner, type}`
  - `currentState{completedTurns, turnState, actionState, currentTurnPlayerColor, startTime, allocatedTime}`
  - `diceState{diceThrown, dice1, dice2}`
  - `bankState.resourceCards`
  - `playerStates[color]{victoryPointsState, resourceCards.cards}`
  - `tradeState`
  - `gameLogState[n]{text{type, playerColor, ...}, from}`
  - `mechanicRoadState`, `mechanicSettlementState`, `mechanicLongestRoadState`
- **Design takeaways:**
  - Players are keyed by colour number.
  - Log entries are structured: a template type plus parameters, not plain text.
  - The server owns the turn clock (`startTime` + `allocatedTime`).

---

## 6. Cities & Knights specifics

We could not play C&K: it is membership-only. This section comes from the public C&K rules page **[O-help]**. UI notes are inferred from the base-game UI plus the sound file names the client loads (metropolis place, city wall place, city destroy, city improvement, knight place/equip/upgrade, C&K progress achievement) **[I]**.

- **Win:** 13 VP, checked on your own turn. **[O-help]**
- **Dice:** two number dice (one red) plus an event die. **[O-help]**
  - The event die has 3 ship faces and 3 gate faces, one per progress colour.
  - On a gate face, you draw a card of that colour if the red die is at or below your level on that colour's track. **[O-help]**
  - UI: show three dice. The log shows the event result. **[I]**
- **Barbarian track:** each ship face moves the ship one step. When the ship arrives, the barbarians attack. **[O-help]**
  - Barbarian strength = number of cities on the board. Defense = active knight strength.
  - **Win:** the top defender gets a "Defender" card worth 1 VP. On a tie, each tied player draws a progress card.
  - **Loss:** the weakest defender or defenders lose a city, which becomes a settlement. Metropolises are safe.
  - After the attack, the ship resets and all knights deactivate. **[I]** (standard rule)
  - UI: a track near the board with a ship marker, plus a strength comparison popup. **[I]**
- **Robber:** cannot move until the first barbarian attack. Discards on 7 still happen. **[O-help]**
- **Commodities:** a city on forest, pasture or mountain gives 1 resource plus 1 commodity: paper, cloth or coin. Settlements give only resources. **[O-help]**
  - UI: the hand and bank show 8 card types. **[I]**
- **City improvements:** three tracks: Science (paper), Trade (cloth) and Politics (coin). Each has levels 1 to 5, and the cost rises by one commodity per level. **[O-help]**
  - Level 3 perks:
    - Aqueduct: take a free resource when a roll gives you nothing.
    - Trading House: 2:1 commodity trades.
    - Fortress: lets you promote knights to level 3.
  - Level 4: the first player to reach it on a track takes that track's metropolis (+2 VP total for the city).
  - Level 5: you can take the metropolis from a level-4 holder.
  - UI: a "city improvements" panel with three columns of 5 steps. **[I]**
- **Progress cards:** three decks of 18 cards (green Science, yellow Trade, blue Politics). **[O-help]**
  - Hand limit is 4. You may hold 5 during your turn, then discard down to 4.
  - VP cards don't count toward the limit.
  - The Merchant piece gives +1 VP while you hold it.
- **Knights:** levels 1 to 3 (strength 1 to 3); at most 2 of each level per player. **[O-help]**
  - Recruit: wool + ore. Promote: wool + ore. Activate: grain.
  - An active knight can do one action, which deactivates it:
    - move along your roads
    - push out a weaker enemy knight
    - chase the robber off a nearby tile
  - UI: knight pieces on corners show their level and an active/inactive state. **[I]**
- **City walls:** 2 brick each. Each wall raises your discard limit by 2. Max 3 per player. **[O-help]**
- **Settings:** the same room settings apply. VP default 13; discard limit adjusted by walls. **[O-help][I]**
- **5-6 players:** knights can act during the Special Build Phase. **[O-help]**

---

## 7. End-game screen and stats **[O-play][O-ws]**

- The log shows a trophy line: "<P> won the game!"
- A dark overlay appears with the game logo, "Well Played!", "Time: mm:ss - Turns: n", a **Map / Replay** button, a **Share** button and **Continue**.
- Guests also see a "games until Ranked" progress note.
- After Continue, a tabbed stats view appears:
  - **Overview:** players ranked, with a trophy column for VP and a building column.
  - **Dice Stats:** a bar chart of how often each total (2 to 12) was rolled.
  - **Res Card Stats:** resource cards per player.
  - **Dev Card Stats:** dev cards per player.
  - **Activity Stats:** per-player counts of trades, bank trades, dev buys, robber moves and similar.
  - **Resource Stats:** income and loss by source.
- Footer buttons: **Home** and **Rematch**. Rematch first shows an upsell for another mode.
- Confirmed Rematch makes a **new room**. The client then sends every setting again (mode, map, max players, hidden bank, VP, discard limit, dice, robber, timer), so the settings carry over.
- **Wire, type 45 (end-game stats):**
  - top level: `diceStats[11]`, `resourceCardsStats[]`, `developmentCardStats[]`, `gameDurationInMS`, `totalTurnCount`
  - `players[color]{rank, victoryPoints, winningPlayer, hasResigned, title}`
  - `resourceStats[color]{rollingIncome, robbingIncome, devCardIncome, tradeIncome, rollingLoss, robbingLoss, devCardLoss, tradeLoss, totals}`

---

## 8. Reconnect behaviour **[O-play][O-ws]**

- We reloaded the browser mid-game. The client went back into the same game with no prompt. The session lives in a cookie or storage, and the URL hash holds the room ID.
- On reconnect the server replays the full snapshot (type 1) plus the latest diffs. Pending prompts come back too: an open trade offer reappeared with Counter, Decline and Accept.
- The log shows, in italics:
  - "<P> has disconnected. A bot will take over next turn unless <P> reconnects."
  - "<P> has reconnected."
- A bot also acts for a connected player whose timer runs out (section 4.2).
- Disconnect and reconnect each have a sound.

---

## 9. Sounds and notifications (as behaviours) **[O-play]**

The client loads one short sound for each of these events (names only; we copied no files):

| Group | Events |
|---|---|
| Dice | roll (4 variants) |
| Turn | your turn starts; first reminder when you are idle; clock tick near timeout |
| Building | road, settlement, city placed; ship placed or moved; robber placed; pirate placed |
| C&K | metropolis placed, city wall placed, city destroyed, city improvement, knight placed / equipped / upgraded |
| Room | join room, leave room, room setting changed, "get ready" |
| Game | game started (2 variants), setup phase ended (2 variants), victory |
| Trade | offer acceptable, offer not acceptable, offer accepted, offer rejected |
| Discard and dev cards | discard broadcast, discard needed; dev card bought, used, monopoly |
| Achievements | Largest Army, Longest Road, C&K progress |
| Other | chat message, vote reminder, beginner hint, UI click, disconnect, reconnect |

- Volume and mute are user settings (section 4.8).
- We saw no browser push notifications. **[I]**

---

## 10. Not observed

- C&K in-game UI: the barbarian track, event die, improvements panel, knights and progress-card hand. These need membership. Section 6 comes from the rules page plus inference.
- 5-6 player board and the Special Build Phase UI: these need membership.
- A second human joining by invite link; seat and colour conflicts; kicking; the host leaving or host transfer.
- Playing a dev card; the discard prompt UI from our own side; the counter-offer editor after it opens; picking an accepter for an offer.
- Spectating, the replay viewer, and the share link's content.
