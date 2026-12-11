-- one row per person who added themselves. no raw IPs, no device ids: only keyed hashes (HMAC with the SALT secret).
CREATE TABLE IF NOT EXISTS people (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  place_id TEXT NOT NULL,
  name TEXT,                    -- optional, 20 characters max, checked on the server
  device TEXT NOT NULL UNIQUE,  -- hash of a random token kept in the visitor's browser: 1 add per device
  ip TEXT NOT NULL,             -- hash of the IP address: at most 5 adds per IP
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS people_place ON people(place_id, created_at);
CREATE INDEX IF NOT EXISTS people_ip ON people(ip);
-- the old per-hour rate limit is replaced by the rules above
DROP TABLE IF EXISTS adds;
