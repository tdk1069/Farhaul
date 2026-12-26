-- A pilot's flight record. One row per game started, so beginning again adds to the record instead of replacing it.
CREATE TABLE records (
  pilot_id INTEGER NOT NULL REFERENCES pilots(id) ON DELETE CASCADE,
  run TEXT NOT NULL, data TEXT NOT NULL, -- JSON: counter name -> value, kept at its highest
  PRIMARY KEY (pilot_id, run)
) WITHOUT ROWID;
-- Lasting market totals, holding no pilot. The trades they come from are deleted after a week.
CREATE TABLE goods_total (good INTEGER PRIMARY KEY, bought INTEGER NOT NULL, sold INTEGER NOT NULL);
CREATE TABLE sys_total (sys TEXT PRIMARY KEY, trades INTEGER NOT NULL, tonnes INTEGER NOT NULL) WITHOUT ROWID;
CREATE TABLE daily (
  day TEXT PRIMARY KEY, -- UTC, 2026-12-26
  pilots INTEGER NOT NULL DEFAULT 0, kills INTEGER NOT NULL DEFAULT 0, jumps INTEGER NOT NULL DEFAULT 0,
  trades INTEGER NOT NULL DEFAULT 0, tonnes INTEGER NOT NULL DEFAULT 0, finds INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;
-- Start from the trades and discoveries already here.
INSERT INTO goods_total SELECT CAST(g.key AS INTEGER), sum(max(g.value, 0)), sum(max(-g.value, 0)) FROM trades t, json_each(t.goods) g GROUP BY 1;
INSERT INTO sys_total SELECT t.sys, count(DISTINCT t.pilot_id || ':' || t.id), sum(abs(g.value)) FROM trades t, json_each(t.goods) g GROUP BY 1;
INSERT INTO daily (day, trades, tonnes) SELECT date(t.at / 1000, 'unixepoch'), count(DISTINCT t.pilot_id || ':' || t.id), sum(abs(g.value)) FROM trades t, json_each(t.goods) g GROUP BY 1;
INSERT INTO daily (day, finds) SELECT date(at / 1000, 'unixepoch'), count(*) FROM discoveries WHERE true GROUP BY 1 ON CONFLICT DO UPDATE SET finds = excluded.finds;
