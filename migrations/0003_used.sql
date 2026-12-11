-- One-time things already spent, so they can't be replayed: add-flow session nonces and
-- Turnstile tokens (stored only as keyed hashes). Rows older than a day are cleared on the way.
CREATE TABLE IF NOT EXISTS used (
  k TEXT PRIMARY KEY,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS used_at ON used(at);
