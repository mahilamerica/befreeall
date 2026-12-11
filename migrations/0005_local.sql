-- each place's own name in its own script (OpenStreetMap "name") and its region (ISO 3166-2), for its language
ALTER TABLE places ADD COLUMN local TEXT;
ALTER TABLE places ADD COLUMN region TEXT;
UPDATE places SET local = 'Austin', region = 'US-TX' WHERE id = 'seed:austin';
