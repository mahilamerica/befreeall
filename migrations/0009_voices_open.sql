-- voices are open: press the mic, 9 seconds, it's on the site. no language or country picking: the language is
-- heard (speech to text) and the country comes from the connection. a device can add more than one voice now,
-- so the device column is no longer unique (limits are per time, in worker.js).
CREATE TABLE voices_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cc TEXT NOT NULL,
  lang TEXT NOT NULL,
  key TEXT NOT NULL UNIQUE,
  ms INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'ok',
  device TEXT NOT NULL,
  ip TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  text TEXT,
  featured INTEGER NOT NULL DEFAULT 0
);
INSERT INTO voices_new (id, cc, lang, key, ms, status, device, ip, created_at, text, featured)
  SELECT id, cc, lang, key, ms, status, device, ip, created_at, text, featured FROM voices;
DROP TABLE voices;
ALTER TABLE voices_new RENAME TO voices;
CREATE INDEX IF NOT EXISTS voices_cc ON voices(status, cc, lang);
CREATE INDEX IF NOT EXISTS voices_ip ON voices(ip, created_at);
CREATE INDEX IF NOT EXISTS voices_device ON voices(device, created_at);
