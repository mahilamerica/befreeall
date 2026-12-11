-- one voice can be the welcome: it plays once when sound starts, for everyone (Mahil's intro). set in /admin
ALTER TABLE voices ADD COLUMN featured INTEGER NOT NULL DEFAULT 0;
