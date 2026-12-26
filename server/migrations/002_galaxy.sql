-- How far each pilot has pushed each market, in tonnes (above 0 = bought). Fades with a 12 hour half-life, worked out on read.
CREATE TABLE pressure (
  sys TEXT NOT NULL, good INTEGER NOT NULL,
  pilot_id INTEGER NOT NULL REFERENCES pilots(id) ON DELETE CASCADE,
  tonnes REAL NOT NULL, at INTEGER NOT NULL,
  PRIMARY KEY (sys, good, pilot_id)
) WITHOUT ROWID;
CREATE INDEX pressure_pilot ON pressure(pilot_id);
-- Kept for a week so that a retried trade is not counted twice.
CREATE TABLE trades (
  pilot_id INTEGER NOT NULL REFERENCES pilots(id) ON DELETE CASCADE,
  id TEXT NOT NULL, sys TEXT NOT NULL, goods TEXT NOT NULL, at INTEGER NOT NULL,
  PRIMARY KEY (pilot_id, id)
) WITHOUT ROWID;
CREATE TABLE discoveries (
  sys TEXT PRIMARY KEY,
  pilot_id INTEGER NOT NULL REFERENCES pilots(id) ON DELETE CASCADE,
  at INTEGER NOT NULL
);
CREATE INDEX discoveries_pilot ON discoveries(pilot_id);
CREATE TABLE messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  from_id INTEGER NOT NULL REFERENCES pilots(id) ON DELETE CASCADE,
  to_id INTEGER NOT NULL REFERENCES pilots(id) ON DELETE CASCADE,
  body TEXT NOT NULL, at INTEGER NOT NULL, read_at INTEGER, reported_at INTEGER
);
CREATE INDEX messages_to ON messages(to_id, from_id, at);
CREATE INDEX messages_from ON messages(from_id, to_id, at);
CREATE TABLE blocks (
  pilot_id INTEGER NOT NULL REFERENCES pilots(id) ON DELETE CASCADE,
  blocked_id INTEGER NOT NULL REFERENCES pilots(id) ON DELETE CASCADE,
  PRIMARY KEY (pilot_id, blocked_id)
) WITHOUT ROWID;
CREATE INDEX blocks_blocked ON blocks(blocked_id);
ALTER TABLE pilots ADD COLUMN inbox INTEGER NOT NULL DEFAULT 1; -- 0 = takes no messages
ALTER TABLE pilots ADD COLUMN muted INTEGER NOT NULL DEFAULT 0; -- set by the owner: may not send
