# be free

the site for **befreeall.com**: one live voice room for the whole world. black, the heart, and the heart is the mic. press it and everyone on the site hears you, live; press again to stop. nothing is recorded. (the earlier one-screen site with places, languages and the globe is kept at `/classic`.) one black screen, a red heart, "be free", and a place in lime green that softly changes every 9s: it always starts at austin, then shows every place people have added. five lines type on, 3s each: "be kind be true", "be silly be you", "follow your passion", "listen to your heart", "spread love and make art <3". then "be free" types on, the heart fades in (it stays still; hover or tap and it beats once, then opens instagram), then the place appears (no flag in that row). tap any line to pick your language; hover or press a word and gold runs through it, and the "<3" is always gold. all one screen, every line the same size (11pt on a small phone, larger on bigger screens). tap the place to spin the globe and add yours.

## run it on your computer

needs [Node.js](https://nodejs.org) 20 or newer.

```sh
npm install
npm run db:local     # makes the local database (once)
npm run dev          # open http://localhost:8787 — uses sample places, works offline
npm run dev:live     # same, but search and globe taps use real OpenStreetMap
npm test             # every interaction, Chromium + WebKit at 320/390/1440 (local only, needs npm run dev)
```

## change things without code

`public/config.js` holds the start place, how long each place shows, and the meetup spot (hidden until you fill it in).

## put it live on Cloudflare (you do this, once)

everything runs on Cloudflare's free plan: the page, the place list (a D1 database), voices (R2) and speech to text (Workers AI). the worker is called `befreeall`.

1. **sign in from the terminal**: `npx wrangler login` (a browser window opens; you log in there, never paste passwords anywhere else).
2. **make the database**: `npx wrangler d1 create befreeall`. it prints a `database_id`. paste it into `wrangler.jsonc` in place of `REPLACE_WITH_YOUR_D1_ID`.
3. **set up the tables**: `npm run db:remote` (applies everything in `migrations/` that isn't applied yet; run it again after adding a migration).
4. **voices**: `npx wrangler r2 bucket create befreeall-voices`.
5. **bot check**: Cloudflare dashboard → Turnstile → your widget → hostnames include `befreeall.com`, `www.befreeall.com` and `befreeall.<you>.workers.dev`, mode **Invisible**. its **site key** is in `public/config.js`. the **secret key** goes in step 6, never in a file or a chat.
6. **secrets** (in your own terminal, one at a time; each asks for the value):
   - `npx wrangler secret put TURNSTILE_SECRET` and paste the Turnstile secret key.
   - `openssl rand -hex 32 | npx wrangler secret put SALT` (scrambles IPs and device codes; nobody needs to know it).
   - `openssl rand -hex 32 | tee /dev/tty | npx wrangler secret put ADMIN_KEY` and save the key it shows in your password manager. it opens `/admin`.
   adding people and voices stays switched off until `SALT` and `TURNSTILE_SECRET` are set.
7. **the live room** (Cloudflare Realtime): dashboard → Realtime → SFU → create an app. put its **App ID** in `wrangler.jsonc` (`CALLS_APP_ID`) and run `npx wrangler secret put CALLS_APP_TOKEN` with its **token**. audio: the first 1,000 GB a month are free, then $0.05/GB (a voice is roughly 20 MB an hour per listener).
8. **publish**: `npm run deploy`. befreeall.com and www are custom domains in `wrangler.jsonc`, so deploy connects them; Cloudflare makes the DNS records for you.

after that, every change is just `npm run deploy` again. (or in the dashboard: `befreeall` → Settings → Builds → connect this GitHub repo, and it deploys on every push.)

## voices: the stage

- one mic at the bottom, no words. press it and you have 9 seconds to say anything, in any language. tap it again to mute; the 9 seconds keep going. then it's on the site, no undo button.
- the language is heard and the words are written out in their own script (Cloudflare Workers AI, whisper). the country comes from the connection.
- it plays once, live, for everyone on the site right then, with its words softly under the row, and never again. several at once play together. if nobody speaks, the site is silent.
- the welcome: in `/admin`, "make it the welcome" on any voice (Mahil's). it opens the site on the first tap; a tiny mic beside ♪ turns just the welcome off.
- `/admin` keeps every clip with its words, to take down anything illegal or harmful. unkind words wait there instead of playing. limits: one voice per device every 10 minutes, ten per internet address a day.

## how adding a place works

- "add your home" asks where you were born. only cities, towns and villages can be picked, by typing (OpenStreetMap via Photon) or by tapping the globe.
- the globe is vector Natural Earth (public domain): 110m far out, 50m, then 10m with state/province lines up close, bone white with crisp black borders, on blocky pixel-art water (an original 16×16 texture made in code from three blues, nearest-neighbour, stepped every 260ms, slightly see-through). the land is drawn into a cached layer and redrawn only when it turns or zooms.
- places show their flag first in search, the tap cards and the language picker (self-hosted flag-icons SVGs, MIT; Hong Kong and Macau get their own; Antarctica and the North Pole a small globe). search takes letters in any language, spaces, - and ' only, checked again on the server.
- language follows the place: every 9s, as the place changes, the six lines fade once into the language spoken there (`public/lang.js`: city, then region like CA-QC/GB-WLS/PK-SD, then country, then English; 124 languages in `public/i18n/messages.json`, all `reviewed:false` until a native speaker checks them). the place shows its own name (کراچی) with the Latin one under it. lang and dir change with it; Urdu, Arabic, Persian and Hebrew run right to left. Latin, Greek and Cyrillic stay Times New Roman; other scripts use self-hosted Noto Serif cut to one script each (`public/vendor/noto/`, OFL), downloaded only when shown. tap any line for the language picker (a combobox: English, Mandarin Chinese, Hindi, Spanish, Arabic first, then "auto (follows the place)", then the rest; every letter filters, native or English names, accents ignored). choosing one replays the typewriter intro in it and keeps it in this browser.
- the server looks the place up in OpenStreetMap by its id before saving, so only real place names can ever show on the site, never typed text.
- added places get a green border on the globe. adding a place that's already there adds +1 to its count.
- pick a place on the globe or by search (cities, towns, villages, islands, states/provinces, Vatican City, Antarctica, North Pole; never a country alone), an optional name (20 characters, letters/spaces/emoji/'/-, checked for kindness on the server), then "are you human? prove it ♥": paint the heart (mouse, finger, stylus or keyboard). then they throw a dart that lands on the place and becomes a tiny beating heart. on submit the server checks a signed session (5s–15min old, single use), a short summary of the drawing and throw, and Turnstile (hostname, action, tied to the session, single use).
- everyone who gives a name gets a lime pin at their place that bobs gently; pins spread round a busy city and cluster when zoomed out. tap one to see the name.
- one add per device and at most five per internet address. only keyed hashes are stored, never the address itself.
- tapping a green place or a heart pin shows its flag and name, then the names, newest first. `/admin` (with the `ADMIN_KEY`) deletes entries.

map data © OpenStreetMap contributors. search by [Photon](https://photon.komoot.io), place lookups by [Nominatim](https://nominatim.org) (fine for a small site; if it gets very busy, move to a paid geocoder).
