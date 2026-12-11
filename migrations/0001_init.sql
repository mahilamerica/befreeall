-- places people have added. id = OSM id (e.g. R113314) so the same place is never stored twice.
CREATE TABLE IF NOT EXISTS places (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  country TEXT,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  shape TEXT,              -- simplified GeoJSON border, or NULL for a dot
  count INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS places_created ON places(created_at);
-- rate limit: hashed IP + time of each add, nothing else.
CREATE TABLE IF NOT EXISTS adds (ip TEXT NOT NULL, ts INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS adds_ip_ts ON adds(ip, ts);
INSERT OR IGNORE INTO places (id, name, kind, country, lat, lon, shape, count, created_at)
VALUES ('seed:austin', 'Austin', 'city', 'United States', 30.2711, -97.7437, NULL, 1, 0);
