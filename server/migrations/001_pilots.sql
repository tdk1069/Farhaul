CREATE TABLE pilots (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL UNIQUE,   -- lower case, no punctuation: stops lookalike names
  created_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL,
  revoked INTEGER NOT NULL DEFAULT 0,
  hidden INTEGER NOT NULL DEFAULT 0,
  flag TEXT,                       -- why the last odd report looked odd
  flagged_at INTEGER
);
CREATE TABLE tokens (
  token_hash TEXT PRIMARY KEY,
  pilot_id INTEGER NOT NULL REFERENCES pilots(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL
);
CREATE INDEX tokens_pilot ON tokens(pilot_id);
CREATE TABLE link_codes (
  code_hash TEXT PRIMARY KEY,
  pilot_id INTEGER NOT NULL REFERENCES pilots(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE TABLE stats (
  pilot_id INTEGER PRIMARY KEY REFERENCES pilots(id) ON DELETE CASCADE,
  credits INTEGER NOT NULL,
  kills INTEGER NOT NULL,
  systems INTEGER NOT NULL,
  jumps INTEGER NOT NULL,
  ship TEXT NOT NULL,
  sys TEXT NOT NULL,
  best_credits INTEGER NOT NULL,
  best_kills INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX stats_board ON stats(best_credits DESC, best_kills DESC);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
