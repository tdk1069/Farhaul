#!/usr/bin/env bash
# Farhaul server menu. Run ./manage.sh, or go straight to a task: ./manage.sh overview | pilots | backup | update | help
cd "$(dirname "$(readlink -f "$0")")" || exit 1
URL=https://farhaul-api.litening.uk/health
if [ -t 1 ]; then B=$'\e[1m' D=$'\e[2m' G=$'\e[32m' R=$'\e[31m' N=$'\e[0m'; else B='' D='' G='' R='' N=''; fi

dc() { docker compose --profile live "$@"; }
cli() { dc exec -T farhaul-server node --no-warnings src/cli.js "$@" </dev/null; }
good() { echo "${G}$*${N}"; }
bad() { echo "${R}$*${N}"; }
sure() { local a; read -rp "$1 [y/N] " a; [[ $a == [yY] || $a == [yY]es ]] || { echo 'Nothing changed.'; return 1; }; }
up() { [ -n "$(dc ps -q --status running farhaul-server 2>/dev/null)" ] || { bad 'The game server is not running. Start it first.'; return 1; }; }
healthy() {
  local i; printf 'Waiting for the server'
  for i in {1..40}; do dc ps farhaul-server --format '{{.Status}}' | grep -q '(healthy)' && { echo; good 'Healthy.'; return; }; printf .; sleep 1; done
  echo; bad 'Not healthy after 40 seconds. Last log lines:'; dc logs --tail 20 farhaul-server; return 1
}

# Draws tab-separated lines as a table. The first line is the heading, unless called as "box plain".
box() {
  local rows=() w=() # a lone "None" is left bare
  local c i n=0 line out l m t
  while IFS= read -r line; do rows+=("$line"); done; [ ${#rows[@]} -gt 0 ] || return
  [ "${rows[*]}" = None ] && { echo None; return; }
  split() { c=(); local x=$1$'\t'; while [ -n "$x" ]; do c+=("${x%%$'\t'*}"); x=${x#*$'\t'}; done; }
  for line in "${rows[@]}"; do split "$line"; for i in "${!c[@]}"; do ((${#c[i]} > ${w[i]:-0})) && w[i]=${#c[i]}; done; ((${#c[@]} > n)) && n=${#c[@]}; done
  rule() { out=$1; for ((i = 0; i < n; i++)); do printf -v t '%*s' $((${w[i]:-0} + 2)) ''; out+=${t// /─}; ((i < n - 1)) && out+=$2; done; echo "$D$out$3$N"; }
  rule ┌ ┬ ┐
  for l in "${!rows[@]}"; do
    split "${rows[l]}"; out=$D│$N; m=''; [ "$l" = 0 ] && [ "${1:-}" != plain ] && m=$B
    for ((i = 0; i < n; i++)); do t=${c[i]:-}; printf -v t '%s%*s' "$t" $((${w[i]:-0} - ${#t})) ''; out+=" $m$t$N $D│$N"; done; echo "$out"
    [ -n "$m" ] || [ "$l" = 0 ] && [ "${1:-}" != plain ] && rule ├ ┼ ┤
  done
  rule └ ┴ ┘
}

overview() {
  echo "${B}Containers${N}"; { printf 'Service\tImage\tStatus\n'; dc ps -a --format '{{.Service}}\t{{.Image}}\t{{.Status}}'; } | box
  local ids code; ids=$(dc ps -q); [ -n "$ids" ] && { printf 'Container\tCPU\tMemory\n'; docker stats --no-stream --format '{{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}' $ids; } | box
  code=$(curl -s -m 8 -o /dev/null -w '%{http_code}' "$URL"); echo; echo "${B}From the internet${N}"
  if [ "$code" = 200 ]; then good "Reachable ($URL)"; else bad "Not reachable: $URL answered $code"; fi
  up || return
  echo; echo "${B}Game${N}"
  dc exec -T farhaul-server node --no-warnings - <<'JS' | box plain
const { DatabaseSync } = require('node:sqlite'), fs = require('node:fs'), d = new DatabaseSync('/data/farhaul.db', { readOnly: true });
const n = (q, ...a) => d.prepare(q).get(...a).n, day = Date.now() - 864e5, row = (k, v) => console.log(k + '\t' + v), dir = '/data/backups';
row('Pilots', `${n('select count(*) n from pilots')} (${n('select count(*) n from pilots where last_seen > ?', day)} seen in 24 hours)`);
row('Flying now', n('select count(*) n from pilots where last_seen > ?', Date.now() - 6e5));
row('New pilots', d.prepare("select value from settings where key = 'joins'").get()?.value ?? 'open');
row('Reported messages', n('select count(*) n from messages where reported_at is not null'));
row('Flagged pilots', n('select count(*) n from pilots where flag is not null'));
row('First discoveries', n('select count(*) n from discoveries'));
row('Database', `${Math.round(fs.statSync('/data/farhaul.db').size / 1024)} KB, ${d.prepare('pragma quick_check').get().quick_check}`);
const b = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.db')).sort() : [];
row('Newest backup', b.length ? `${b.at(-1)} (${b.length} kept)` : 'none yet');
JS
  echo; echo "${B}Disk${N}"; df -h / | awk 'NR == 2 { print $4 " free of " $2 }'
}

# Numbered list, best first. "names" prints only the names, in the same order.
roster() {
  dc exec -T farhaul-server node --no-warnings - "${1:-}" <<'JS'
const { DatabaseSync } = require('node:sqlite'), d = new DatabaseSync('/data/farhaul.db', { readOnly: true });
const P = d.prepare('select p.*, s.best_credits c, s.best_kills k, s.jumps j, s.ship from pilots p left join stats s on s.pilot_id = p.id order by s.best_credits desc, p.id').all();
if (process.argv[2] === 'names') P.forEach(p => console.log(p.name));
else {
  console.log(['No.', 'Name', 'Credits', 'Kills', 'Jumps', 'Ship', 'Last seen (UTC)', 'Notes'].join('\t'));
  P.forEach((p, i) => console.log([i + 1, p.name, (p.c ?? 0).toLocaleString('en-GB'), p.k ?? 0, p.j ?? 0, p.ship ?? '-', new Date(p.last_seen).toISOString().slice(0, 16).replace('T', ' '), [p.hidden && 'hidden', p.muted && 'muted', p.revoked && 'blocked', p.flag && 'flagged: ' + p.flag].filter(Boolean).join(', ')].join('\t')));
}
JS
}
pilots() { up && roster | box; }
moderation() {
  up || return; echo "${B}Reported messages${N}"
  dc exec -T farhaul-server node --no-warnings - <<'JS' | box
const { DatabaseSync } = require('node:sqlite'), d = new DatabaseSync('/data/farhaul.db', { readOnly: true });
const R = d.prepare('select f.name a, t.name b, m.body, m.at, f.muted from messages m join pilots f on f.id = m.from_id join pilots t on t.id = m.to_id where m.reported_at is not null order by m.id desc limit 200').all();
console.log(R.length ? 'From\tTo\tSent (UTC)\tMessage' : 'None');
for (const r of R) { // players write these, so drop control characters; long ones wrap
  const L = r.body.replace(/[\p{C}\s]+/gu, ' ').match(/.{1,50}(?: |$)|.{1,50}/gu) ?? [''];
  L.forEach((x, i) => console.log((i ? ['', '', ''] : [r.a + (r.muted ? ' (muted)' : ''), r.b, new Date(r.at).toISOString().slice(0, 16).replace('T', ' ')]).concat(x.trim()).join('\t')));
}
JS
  echo "${B}Flagged pilots${N}"
  if roster | grep -q $'\t[^\t]*flagged: [^\t]*$'; then { roster | head -1; roster | grep $'\t[^\t]*flagged: [^\t]*$'; } | box; else echo None; fi
}
logs() { dc logs --tail 60 --timestamps; }
follow() { echo 'Press Ctrl+C to go back.'; trap ':' INT; dc logs -f --tail 20; trap - INT; } # Ctrl+C ends the log, not the menu

pilot() {
  up || return; roster | box; local who new a names
  read -rp 'Pilot number or name (Enter to go back): ' who; [ -n "$who" ] || return
  mapfile -t names < <(roster names)
  if [[ $who =~ ^[1-9][0-9]{0,5}$ ]]; then who=${names[who - 1]:-}; [ -n "$who" ] || { bad 'There is no pilot with that number.'; return; }
  else for new in "${names[@]}"; do [ "${new,,}" = "${who,,}" ] && a=$new; done; who=${a:-}; [ -n "$who" ] || { bad 'There is no pilot with that name.'; return; }; fi
  cat <<M
  1) Sign-in code for a new device
  2) Rename
  3) Mute messages          4) Unmute
  5) Hide from leaderboard  6) Show again, clear flag
  7) Sign out and block     8) Undo block
  9) Clear reports against them
  10) Remove their discoveries
  11) Delete pilot
M
  read -rp "Do what with $who? " a
  case $a in
    1) cli link "$who";;
    2) read -rp 'New name: ' new; [ -n "$new" ] && cli rename "$who" "$new";;
    3) cli mute "$who";; 4) cli unmute "$who";; 5) cli hide "$who";; 6) cli show "$who";;
    7) sure "Sign $who out everywhere and block them?" && cli revoke "$who";;
    8) cli restore "$who";; 9) cli handled "$who";;
    10) sure "Remove every discovery $who has claimed? This cannot be undone here." && cli undiscover "$who";;
    11) sure "Delete $who for good?" && cli delete "$who";;
    *) echo 'Nothing changed.';;
  esac
}
joins() { up || return; local a; read -rp 'New pilots: type open or closed (Enter to go back): ' a; case $a in open|closed) cli joins "$a";; *) echo 'Nothing changed.';; esac; }
prices() { up && sure 'Put every market back to normal prices?' && cli resetprices; }

backup() { up && cli backup; }
backups() { up && dc exec -T farhaul-server sh -c 'cd /data/backups 2>/dev/null && ls -lhr' </dev/null | awk 'BEGIN { print "Backup\tSize\tWritten (UTC)" } /\.db$/ { print $NF "\t" $5 "\t" $6 " " $7 " " $8 }' | box; }
start() { dc up -d --no-build && healthy; }
restart() { sure 'Restart the game server? Online features drop for a few seconds.' && dc restart farhaul-server && healthy; }
stop() { sure 'Stop the server and tunnel? The game still works, but online features go offline until you start it.' && dc stop; }
update() {
  echo "This builds the server from the code in this folder: $(git log -1 --format='%h %s' 2>/dev/null || echo unknown)"
  local br; br=$(git branch --show-current 2>/dev/null); [ "$br" = main ] || bad "You are on branch '${br:-unknown}', not main."
  [ -z "$(git status --porcelain . 2>/dev/null)" ] || bad 'This folder has changes that are not committed.'
  sure 'Back up, build and switch to it?' || return
  if up; then cli backup || { bad 'Backup failed, so nothing was updated.'; return 1; }; else sure 'Carry on without a backup?' || return; fi
  dc build farhaul-server && dc up -d && healthy
}

menu() {
  cat <<M

${B}Farhaul server${N}
 ${D}Look${N}                        ${D}Players${N}
  1) Overview                 6) Manage a pilot
  2) Pilots                   7) Allow or stop new pilots
  3) Reports and flags        8) Reset market prices
  4) Recent logs
  5) Follow logs

 ${D}Upkeep${N}
  9) Back up now             12) Restart
 10) List backups            13) Stop
 11) Start                   14) Update server
  0) Quit
M
}
command -v docker >/dev/null && docker compose version >/dev/null 2>&1 || { bad 'Docker Compose is needed.'; exit 1; }
case ${1:-} in
  '') ;;
  overview|pilots|moderation|logs|follow|pilot|joins|prices|backup|backups|start|restart|stop|update) "$1"; exit;;
  *) echo 'Usage: ./manage.sh [overview|pilots|moderation|logs|follow|pilot|joins|prices|backup|backups|start|restart|stop|update]'; [[ $1 == help || $1 == -h || $1 == --help ]]; exit;;
esac
T=(quit overview pilots moderation logs follow pilot joins prices backup backups start restart stop update)
while menu; do
  read -rp 'Choose: ' c || exit 0
  [[ $c == 0 || $c == q ]] && exit 0
  if [[ $c =~ ^[1-9][0-9]?$ ]] && ((c < ${#T[@]})); then echo; "${T[c]}"; else echo 'Pick a number from the list.'; continue; fi
  echo; read -rp 'Press Enter for the menu ' _ || exit 0
done
