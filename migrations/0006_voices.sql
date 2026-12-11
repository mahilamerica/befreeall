-- "add YOUR Voice": one short recording per device, tied to a language and a country. the audio itself lives in
-- R2 (binding VOICES) under key; only keyed hashes of the device and IP, never the raw values.
CREATE TABLE IF NOT EXISTS voices (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cc TEXT NOT NULL,             -- country, ISO two-letter lowercase (hk, mo too)
  lang TEXT NOT NULL,           -- language, ISO 639 code
  key TEXT NOT NULL UNIQUE,     -- the R2 object
  ms INTEGER NOT NULL,          -- length of the clip
  status TEXT NOT NULL DEFAULT 'ok', -- 'ok' plays; 'pending' waits for /admin (only when VOICES_HOLD is set)
  device TEXT NOT NULL UNIQUE,  -- 1 voice per device
  ip TEXT NOT NULL,             -- at most 3 voices per IP
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS voices_cc ON voices(status, cc, lang);
CREATE INDEX IF NOT EXISTS voices_ip ON voices(ip);
