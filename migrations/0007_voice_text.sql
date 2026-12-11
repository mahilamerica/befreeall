-- what each voice says, written out by speech-to-text (Cloudflare Workers AI, whisper), for /admin
ALTER TABLE voices ADD COLUMN text TEXT;
