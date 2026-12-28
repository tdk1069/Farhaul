# Farhaul server

Pilots, the leaderboard, shared prices, first discoveries, messages and the figures behind `stats.html`. Node with its built-in SQLite, and no npm packages.

## Run

```
cp .env.example .env      # then set TUNNEL_TOKEN
docker compose --profile live up -d --build
```

Without `--profile live` only the game server starts, with no way in or out.

The game server sits on an isolated network: it cannot reach the internet, the LAN or the Docker host. Only the `cloudflared` container can reach it, which is why the server trusts `CF-Connecting-IP`. Do not publish a port without setting `TRUST_CF_IP` to `0`.

## Cloudflare

1. Create a tunnel with the public hostname `farhaul-api.litening.uk` pointing to `http://farhaul-server:8787`. Put its token in `.env`.
2. Exempt that hostname from the zone's "Block non-GB" rule, or players abroad see "Offline".
3. Do not put Access or a bot challenge on it. Background requests cannot answer either.

## Look after it

`./manage.sh` is a menu for the common jobs: status, pilots, reports, logs, backups, restarts and updates. The same commands by hand:

```
docker compose exec farhaul-server node --no-warnings src/cli.js
```

With no command it lists them all: `list`, `flagged`, `hide`, `show`, `rename`, `revoke`, `restore`, `delete`, `link`, `joins open|closed`, `reports`, `handled`, `mute`, `unmute`, `undiscover`, `resetprices`, `backup`.

Look at `reports` now and then: nothing alerts you to them. To upgrade, run `backup` first, then `docker compose --profile live up -d --build`; the database is migrated on start. Update the server before pushing a new version of the game.

## Statistics

`GET /v1/stats` is public and needs no sign-in, only an allowed origin. It is worked out at most once a minute. It names pilots seen in the last 10 minutes as flying now. It never includes whereabouts, other times, messages, or pilots who are hidden or revoked. Market and daily totals hold no names and stay when a pilot leaves. The counters a game may send are listed in `src/statistics.js`; add new ones there and update the server first.

## Backups

Written to `/data/backups` at about 23:00 UTC, 14 kept. To restore, choose a file and run:

```
docker compose stop farhaul-server
docker compose run --rm --no-deps farhaul-server sh -c \
  'rm -f /data/farhaul.db-wal /data/farhaul.db-shm && cp /data/backups/farhaul-YYYY-MM-DD.db /data/farhaul.db'
docker compose start farhaul-server
```

## Develop

```
npm test
ALLOWED_ORIGINS=http://localhost:8000 npm start
```

Serve the game with `python3 -m http.server`, open `http://localhost:8000` and run `localStorage['farhaul.api'] = 'http://localhost:8787'` in the console, then reload.
