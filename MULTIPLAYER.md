# Farhaul multiplayer: handoff for Claude Code

Read this first, then the code. You are adding multiplayer to an existing, working single-player browser game. You have access to the owner's homelab, Cloudflare account and domain; the session that built the game did not. Phase 1 is built and lives in `server/` and `net.js`; `server/README.md` covers running it. Phase 2 is built too: shared prices, first discoveries and private messages between pilots. Phase 3 has not been started.

## Goal

Let a small group of friends share one galaxy, hosted in Docker on the owner's homelab and reached through Cloudflare. Few players are expected, but the design should move to a VPS later without a rewrite.

**Decided by the owner**

- Open to anyone who finds the game: no invite codes (this replaced the original friends-only plan)
- Online play works only from the live Pages site. Clones and forks play solo
- The game server has its own Cloudflare tunnel, so it needs no open port and no route to the LAN
- Odd scores are flagged for the owner, who can hide a pilot. No attempt to stop cheating
- Server runs in Docker on the homelab
- Cloudflare handles the domain

**Proposed, and open to change:** everything else here, including Node, SQLite and the order of phases.

## Ask the owner before you start

1. Which hostname should the server use, for example `farhaul-api.<domain>`?
2. Which Docker host and network should it run on? Is there an isolated VLAN or network for public services?
3. Is `cloudflared` already running? If so, add a hostname to that tunnel instead of starting another.
4. Where do backups go?

Find out what you can by looking first. Get a yes before you change DNS, tunnels, firewall rules or existing containers, and before each push to `main`, because `main` is the live game.

## The game today

- Repo: `github.com/tdk1069/Farhaul`. Intended to be served by GitHub Pages from `main`, root folder, at `https://tdk1069.github.io/Farhaul/`.
- Plain HTML and JavaScript. No build step, modules or npm. Scripts share globals and load in this order: three.js 0.149 (CDN), `world.js`, `models.js`, `sound.js`, `flight.js`, `station.js`, `main.js`.
- Mobile first. Portrait phones matter most.
- A second copy exists as a Claude artifact. It cannot reach outside servers, so the game must work fully with no network code active.

| File | What matters for multiplayer |
|---|---|
| `world.js` | `sysAt(cx, cy)` builds a system from its grid square. `price()`, `sellPrice()`, `stockOf()`, `eventAt()`, `contractsAt()` are pure functions of system and day. |
| `flight.js` | `F` is the live flight state. `setSystem()`, `placeArrival()`, `placeLaunch()`, `spawnShip()`, `think()` (AI), `hurtEnt()`, `hurtMe()`, `stepShip()`, `drawHud()`. |
| `station.js` | Docked screens built as HTML strings, `buy()`, `sell()`, the `ACT` click handlers, the star chart. `esc()` escapes HTML. |
| `main.js` | `G` is the saved game. `fresh()`, `load()`, `save()`, `launch()`, `docked()`, `doJump()`, `arrive()`, `die()`, `sheet()` (dialogs), `frame()` (main loop), `boot()`. |

**Facts that help**

- The galaxy is deterministic. Every player already has identical systems, names, planets and stations. A system's id is its key `s.k`, such as `"0,-2"`. Never change `hash()`, `rng()`, `sysAt()` or the order of random calls in `sysAt()`: that would move every star and break saves.
- The station is always at the origin of its system, so `F.pos` is already a shared coordinate frame.
- `localStorage` holds `farhaul.save` (current game) and `farhaul.dock` (state at last docking, used after death).

**Facts that get in the way**

- `G.day` is per player and drives prices, events and contracts. Two friends in one system can be on different days and see different prices.
- `paused` stops the whole world while the chart or settings are open in flight.
- Each client runs its own pirates, using `Math.random()`.
- `F.srot` (station rotation) is local and resets in `placeLaunch()`, so two clients would see the docking slot at different angles.
- Death without an escape pod rewinds to `farhaul.dock`, so credits and kills can go down.
- Saves are client side and easy to edit. Fine for friends, not for a public leaderboard.

## Architecture

```
Phone browser
  game files  <- GitHub Pages
  HTTPS + WSS -> Cloudflare -> cloudflared -> farhaul-server (Node) -> SQLite
```

- One Node container for both HTTP and WebSockets. Suggested: Node LTS, Fastify or plain `http`, `ws`, `better-sqlite3`.
- One SQLite file in WAL mode on a named volume.
- Put the server in `server/` in the same repo. Pages will publish that folder's source too, so keep every secret out of the repo: commit `.env.example`, ignore `.env` and `*.db`.
- Client code goes in a new `net.js`, loaded after `station.js` and before `main.js`. It exposes one global, `Net`. The rest of the game calls `Net` and never calls `fetch` directly.

### Rules for `Net`

- Off unless `location.hostname` is `tdk1069.github.io`, so clones and the Claude copy stay offline. On `localhost` it is on only if `localStorage['farhaul.api']` names a local server.
- Never blocks the game. No call is awaited in the main loop, launch, docking or jumping. Use short timeouts (about 4 s) and cached values.
- If the server is down, the game plays exactly as it does now, with one quiet "Offline" note in Settings and no repeated error messages.
- Reconnect with backoff and jitter. Stop while the tab is hidden.

## Security

- **HTTPS and WSS only.** Pages is HTTPS, so browsers block `http://` and `ws://`.
- **No port forwarding.** Use the tunnel. Publish no host port, or bind to `127.0.0.1` for local testing.
- **CORS:** allow exactly `https://tdk1069.github.io`, plus localhost in development. Check the `Origin` header on WebSocket upgrades too, since CORS does not cover those.
- **Cloudflare Access and bot challenges** will break background requests from the game. Do not put them on this hostname.
- **Container:** non-root user, read-only root filesystem, `no-new-privileges`, all capabilities dropped, memory and CPU limits, and no route to the rest of the LAN.
- **Input:** validate type, length and range on every field. Cap bodies at about 8 KB. Use prepared statements.
- **Output:** treat every name and message as hostile. The station screens use `innerHTML`, so pass all server text through `esc()` or `textContent`.
- **Rate limits** per token and per IP. Take the IP from `CF-Connecting-IP`, and trust that header only from the tunnel.
- **Logs:** no tokens, link codes or IP addresses.

### Sign-in

1. Anyone can join. Limits per address, a cap on pilots, name rules and an owner's switch (`joins closed`) keep abuse down.
2. A player enters a pilot name. The server returns a random 256-bit token and stores only its SHA-256 hash.
3. The client keeps the token in `localStorage` under `farhaul.net`, never inside `G`. The save code is a copy of `G`, and players may share it.
4. A "Link another device" option gives a one-time code that expires in 10 minutes.
5. The owner can revoke a pilot from the CLI.

## Phase 1: pilots and leaderboard

**Done when** two phones on different networks can join and see each other's standing, and the game still works with the container stopped.

| Endpoint | Purpose |
|---|---|
| `GET /health` | Liveness check |
| `POST /v1/join` | Name in, token out |
| `POST /v1/link`, `POST /v1/redeem` | Make a one-time code, and swap it for a token on another device |
| `POST /v1/leave` | Delete your own pilot |
| `POST /v1/report` | Rank stats: credits, ship, kills, systems visited, jumps, current system |
| `GET /v1/board` | Leaderboard, with last seen |

- Report on docking and on arrival, at most once every 30 seconds.
- Store both latest and best values, because a rewind after death lowers the latest.
- Reject impossible jumps loosely and flag them for the owner. Do not try to stop cheating.
- UI: a "Pilots" section on the Station tab, and joining in Settings. Match the existing look and add no new tab, since five already fill a phone's width.

## Phase 2: shared galaxy

**Done when** one player's bulk sale visibly lowers the price for another, and it recovers over time.

**Shared prices.** Each player's day is left alone. The server keeps how many tonnes each pilot has pushed each good at each system, and turns the total into a multiplier on the normal price:

- One normal stock (`GOODS[i].q`) moves the price by about a third. That is also the most one pilot can do. The total is clamped to 0.6 to 1.5 and has a 12 hour half-life, worked out on read.
- **A pilot never sees the effect of their own trades.** With one shared number, anyone could buy, relaunch, dock and sell back at the price they had just raised.
- `price()` in `world.js` multiplies by `shared()`, which is always 1 unless `net.js` replaces it. Prices at the current station are fixed from docking to launch, even across a reload.
- Trades are netted while docked and sent once at launch, with an id so retries don't count twice.
- Hidden and revoked pilots have no effect on prices.

**First discovery.** The first pilot to dock at a system is named on its chart card. Halden does not count, as everyone starts there.

**Messages.** Private, between two pilots, up to 140 characters, kept 30 days. (This replaced messages left at stations.) No links; words in `BLOCKED_WORDS` are refused; three messages to a stranger until they answer; block, report and an off switch. The owner's CLI shows only reported messages.

**Player bounties (optional).** One pilot stakes credits on another. It needs phase 3 to be claimable, so leave it until then.

| Endpoint | Purpose |
|---|---|
| `GET /v1/systems?at=0,0;1,2` | Price multipliers and discoverer for up to 80 systems |
| `POST /v1/trade` | Id, system and signed tonnes for each good |
| `POST /v1/dock` | Claim a first discovery |
| `GET /v1/messages`, `POST /v1/message` | Read and send |
| `POST /v1/messages/read`, `/block`, `/inbox` | Mark read, block or report, turn messages on or off |

## Phase 3: fly together

Do not start until phases 1 and 2 have been played for a while. This is much the biggest part. Agree the scope with the owner first.

**Done when** two to four friends can launch from one station, see each other move smoothly, fight the same pirates and dock.

- **Rooms:** one per system key, with a cap of 4. Join on launch or arrival, leave on docking or jumping. The encounter "between stars" (`F.hidden`) stays solo.
- **Movement:** each client owns its ship. Send position, rotation, speed and flags about 10 times a second. Draw others about 150 ms in the past, interpolating. During cruise (`F.cr` above about 2) speeds reach thousands of units a second, so send velocity and extrapolate, or just show a marker.
- **Pirates:** the longest-present client is host and runs the AI, and the server passes its results on. Clients report hits; the host decides damage. Hand over to the next client if the host leaves. If this proves unreliable, move the AI to the server.
- **Station rotation:** derive `F.srot` from server time so everyone sees the slot at the same angle. Remove the reset in `placeLaunch()` for online play, and check launch and docking afterwards.
- **Pausing:** in a room with others, opening the chart or settings must not stop the world. Offer autopilot or a brief shield, and keep the real pause for solo play.
- **Player combat:** off by default. Both sides must agree.
- **Backgrounded phones:** remove a player after about 10 seconds of silence, with no penalty.
- **Keepalive:** ping about every 30 seconds. Cloudflare closes idle WebSockets.
- **Protocol:** JSON with a version number is fine at this size. Reject old clients with a "please refresh" message.

## Data

```sql
pilots(id, name, name_key UNIQUE, created_at, last_seen, revoked, hidden, flag, flagged_at)
tokens(token_hash PRIMARY KEY, pilot_id, created_at)
link_codes(code_hash PRIMARY KEY, pilot_id, expires_at)
stats(pilot_id PRIMARY KEY, credits, kills, systems, jumps, ship, sys, best_credits, best_kills, updated_at)
pressure(sys, good, pilot_id, tonnes, at, PRIMARY KEY(sys, good, pilot_id))
trades(pilot_id, id, sys, goods, at, PRIMARY KEY(pilot_id, id))
discoveries(sys PRIMARY KEY, pilot_id, at)
messages(id PRIMARY KEY, from_id, to_id, body, at, read_at, reported_at)
blocks(pilot_id, blocked_id, PRIMARY KEY(pilot_id, blocked_id))
```

Use numbered migrations from the start. Prune old trades.

## Running it

- `docker-compose.yml` with `farhaul-server` and its own `cloudflared`. Include a health check, `restart: unless-stopped`, log rotation and pinned image versions.
- Settings through environment variables: `PORT`, `DB_PATH`, `ALLOWED_ORIGINS`, `TUNNEL_TOKEN`.
- Nightly backup with SQLite's online backup or `VACUUM INTO`, never a plain copy of a live database. Keep 14, and test a restore once.
- Moving to a VPS later means the same image, the database file and a tunnel change. Keep the hostname, so the client needs no edit.

## Working on the client

- Serve locally with `python3 -m http.server`.
- Existing saves must keep loading. `load()` fills in missing fields from `fresh()`, so add new fields there and don't raise `v`.
- Browsers and Pages cache scripts for a while. When a release changes several files, raise the `?v=` number on every local script tag in `index.html` and `stats.html`. That number is also how the title screen knows to offer "Update and continue", so raise it for every release. Versions have three parts, such as 11.1.2, and go up in small steps: the last part for fixes, the middle for new features, the first only for something very big.
- Keep the plain style: no bundler or framework.
- For browser tests, replace `requestAnimationFrame` and step the loop by hand. It makes flights, fights and docking quick to test without a GPU.

### Check before each release

1. New pilot: buy from the broker's tip, launch, jump, cruise, dock, sell.
2. An existing save still loads.
3. The same trip with the server stopped, and again with it stopped mid-flight.
4. A pilot name and a message containing `<img src=x onerror=alert(1)>` show as plain text.
5. Requests from another origin, without a token and with a revoked token are refused.
6. A real phone on mobile data, not only the home network.

## Suggested first prompt

> Read MULTIPLAYER.md and the code. Look at my homelab and Cloudflare setup without changing anything. Then give me your questions and a short plan for phase 1 only, and wait for my go-ahead.
