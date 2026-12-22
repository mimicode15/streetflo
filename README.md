# StreetFlo

StreetFlo is a two-player co-op browser game about running a neighborhood ice cream cart. One kid builds. The other kid watches the money. They share one cash jar, one clock, and one cart, so the round only works if they talk.

Level 1 is **The Neighborhood Ice Cream Cart**. Mia and Sam have **$24** and **4 minutes** to gather wood, wheels, a cooler, and ingredients before the park rush.

![StreetFlo park view](docs/park.png)

## What the round teaches

- A shared budget is a team decision, not two private wallets.
- Free finds, like the wood pile, leave more money for things you must buy.
- List price is not always the price you should pay. Checking the rival stand drops ingredients from **$14** to **$4**.
- Stickers cost **$10** and the cart does not need them. Spending the reserve can make the cart impossible.
- A reserve matters. The round fails if the clock hits zero, the jar cannot cover the remaining parts, or the cart is still unfinished.

## Requirements

- [Node.js](https://nodejs.org) 22 or newer
- npm
- A modern browser

No API keys or account secrets are required.

## Run it locally

Clone the repo, then start the multiplayer server and the game client in two terminals.

**Terminal 1 — game server**

```bash
cd server
npm install
npm start
```

The Colyseus server listens on [http://localhost:2567](http://localhost:2567).

**Terminal 2 — game client**

```bash
npm install
npm run dev
```

The client opens at [http://localhost:8080](http://localhost:8080).

## Play a round

1. Open [http://localhost:8080](http://localhost:8080) in two browser windows. Use a regular window and an Incognito window so each kid keeps a separate session.
2. In the first window, choose **Create Park Room**. That kid is **Mia**, the builder. Share the 4-letter park code.
3. In the second window, choose **Join with Park Code**, type the code, and join as **Sam**, who handles finance.
4. Both windows read or skip the intro, then press **Let's go**. The clock starts only after both kids are ready.
5. Both windows should show the same park code, the same cash, and the same clock.

If a window refreshes, StreetFlo tries to put that kid back in the same seat for 30 seconds. The other window waits with the clock paused. After a win or a loss, **Play Again Together** resets the same park for both kids.

### Roles

| Role | Who | Job |
| --- | --- | --- |
| Builder | Mia | Picks up free wood, asks Sam to buy parts, and builds the cart at the plaza. |
| Finance | Sam | Checks rival prices, then says yes or no when Mia asks to spend from the shared jar. |

You only see your partner's character when you stand close. The partner card and chat stay visible even when you are across the park.

### Suggested plan

1. Mia picks up the free wood.
2. Sam walks to the rival stand and compares prices.
3. Mia asks for wheels (**$6**), the cooler (**$8**), and ingredients (**$4** after the price check, **$14** before it).
4. Sam approves each purchase if the jar can still cover the rest of the cart.
5. Mia builds the cart at the plaza before time runs out.

Leave stickers unless you are sure the cart can still be finished.

## Controls

| Input | Action |
| --- | --- |
| Arrow keys or `W` `A` `S` `D` | Walk |
| `E` or `Space` | Use the nearby spot |
| `Y` / `N` | Sam approves or declines a purchase |
| `Enter` | Open chat, then send |
| `Esc` | Cancel chat, or pause |
| `P` | Pause your screen |

Pause is local. Your partner can still walk, and the park clock keeps going unless someone has disconnected.

The pause menu can resume, leave for a new park, or quit to the title screen. After a win or a loss, **Play Again Together** resets the shared jar, cart, and clock for both kids in the same room. **Main Menu** leaves the park.

## Win and lose

You win when the cart is built with wood, wheels, a cooler, and ingredients, and time is still left.

You lose when:

- the 4:00 clock reaches zero
- the shared jar cannot cover the parts the cart still needs
- the round ends with the cart unfinished

The result card shows starting cash, total spent, cash left, whether rival prices were checked, and time left. A win also saves the best cash left in the browser.

## Project layout

```text
src/                 Phaser client
  scenes/            Boot, lobby, intro, park, HUD, and results
  game/              Map, audio, theme, and scene fades
  net/               Colyseus session
public/assets/       Park sprites, tiles, and backdrop
server/              Colyseus server
  src/rooms/         StreetFlo room, shared state, and Level 1 rules
  test/              Room tests
```

The server owns cash, prices, inventory, the clock, and win or lose. Each browser walks its own kid and asks the server to collect, buy, or build. Both screens then draw the same room state.

## Useful commands

| Command | Where | What it does |
| --- | --- | --- |
| `npm run dev` | repo root | Start the Vite client on port 8080 |
| `npm run build` | repo root | Build the client into `dist` |
| `npm start` | `server` | Start the Colyseus server on port 2567 |
| `npm test` | `server` | Run the Level 1 room tests |

## Credits

- [Phaser](https://phaser.io) for the game client
- [Colyseus](https://colyseus.io) for multiplayer rooms
- [Vite](https://vitejs.dev) for the client dev server
- [Fredoka](https://fonts.google.com/specimen/Fredoka) and [Press Start 2P](https://fonts.google.com/specimen/Press+Start+2P) for the kid-readable type

## License

MIT. See [LICENSE](LICENSE).
