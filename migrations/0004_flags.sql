-- the country each place is in (ISO two-letter, lowercase; hk and mo for Hong Kong and Macau), for its flag
ALTER TABLE places ADD COLUMN cc TEXT;
UPDATE places SET cc = 'us' WHERE id = 'seed:austin';
