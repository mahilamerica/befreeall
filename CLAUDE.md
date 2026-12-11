# be free — befreeall.com

The universal be free site. (befreeaustin.com is Mahil's own personal austin site, separate from this repo: each city builds its own.) www redirects to the bare domain.


One black screen, no scrolling: five lines type on ("be kind be true" / "be silly be you" / "follow your passion" / "listen to your heart" / "spread love and make art <3", lowercase, no punctuation, `<3` escaped), then the main row last: "be free" types, the heart fades in, the place appears; every timing (and a soak pause after each line) is in `config.js`. As each letter types a gold guide light runs through it and fades behind; bone text has a soft silver-blue moonlight glow. Sound (`sound.js`, Web Audio) is on by default (browsers start it on the first tap; "♪" turns it off): a pentatonic note per typed letter, a low chord with the heart, remembered in localStorage, ambient audio (mute switch respected). Every line one size: 11pt on a 320px phone, growing with the screen. A still red heart (hover/tap: one lub-dub, then Instagram), bone-white "be free" that types on, and a lime (#32CD32) place name with its flag and a soft forest green (#228B22) glow (plain Times New Roman, Every Word Capitalized, everywhere a place is shown) that starts at "Austin" and fades to the next place every 9s (stays on Austin if it is the only place). The six lines speak the shown place's language (one soft fade with each change, lang/dir set, RTL for Arabic script and Hebrew) and the place shows its own name with its Latin name under it; tapping any line opens the language picker (combobox; English, Mandarin Chinese, Hindi, Spanish, Arabic, then auto, then the rest; choosing replays the typewriter intro). Hover or press a word: a gold shimmer (background-clip:text; static gold with reduced motion); "<3" is always #FFD700 with a soft glow. The main row shows no flag. Tapping the place glows brighter lime and opens "add your Home!": pick a place on the globe or by search (the globe flies there), an optional name and "next", then "are you human? prove it ♥": paint the heart (the only human check; no camera anywhere), then "add me": the visitor throws a dart (flick, drag, click, Space/Enter) that always lands on the place and becomes a tiny beating logo heart pin (name under it if given). Bot checks run on the server only: signed 5s–15min session, drawing/throw summary sanity check, Turnstile with hostname + action + session cData, session and token single-use (`used` table), 1 per device, 5 per IP hash. Places: cities, towns, villages, islands, states/provinces, Vatican City, plus Antarctica and North Pole as fixed points; never a country alone.

## Map of the repo
- `public/index.html` markup · `public/style.css` all styles · `public/config.js` editable settings (start place, timing, meetup spot)
- `public/lang.js` place → language (city, then ISO 3166-2 region, then country, then English) · `public/i18n/messages.json` the six lines in 124 languages (`reviewed:false` until a native speaker checks; keep lowercase, no punctuation, `<3` as is) · `public/vendor/noto/` Noto Serif subsets, one script each, loaded only when shown
- `public/app.js` place name + add-place screen · `public/globe.js` vector globe (Natural Earth 110m/50m/10m + state lines in `public/data/`, cached base layer, culled pieces; bone #F9F6EE land, black borders, original pixel water texture made in code, 6 deep blues, frame-stepped) · `public/flags.js` flag next to every place (`public/vendor/flags/`, flag-icons MIT; HK/MO from the Worker's `ccOf`; specials get `globe-mark.svg`) · `public/motion.js` the one easing curve + timing scale (mirrors `--ease`/`--t1…--t4` in style.css)
- `src/worker.js` Cloudflare Worker: `/api/places` (GET, POST), `/api/places/:id/people`, `/api/pins` (everyone's heart pin), `/api/session` (signed add-flow session), `/api/me`, `/api/admin/*`, `/api/shapes`, `/api/search` (Photon, 4s, then Nominatim; [] + `x-search: resting` if both fail, never 500), `/api/reverse` (Nominatim); www → apex redirect
- `public/heart.png` / `heart.webp` are Mahil's original heart image, cropped only. Never redraw, trace or recolor it. (The only exception, at Mahil's request: `public/paint.js` finds its outline in the browser as a faint painting guide, then always shows the real image.)
- `public/sound.js` the opening's piano notes (Web Audio, made in code; on by default, starts on first tap, ♪ turns off)
- `public/voices.js` "add your Language!" / "add YOUR Voice" (bottom center): language combobox (top 5 first, ISO 639 via Intl), country, record ≤9s as WAV in the browser, paint the heart, Turnstile action `voice`. Approved voices for the shown place's country play together (same start, the shown language's group, else the biggest) every 9s. `/api/voices` (GET list, POST multipart), `/api/voices/:id` (audio from R2 `VOICES`), 1 per device, 3 per IP hash; plays right away (set var `VOICES_HOLD=1` to hold for /admin). Speech to text (Workers AI whisper, binding `AI`): `/api/voices/hear` shows "we heard …" while recording and, if it hears "be kind be true be silly be you", the clip is trimmed to just that; the text is stored for /admin. `npm run dev` uses `wrangler.dev.jsonc` (made from wrangler.jsonc without `ai`, so it runs offline; MOCK pretends to hear the slogan)
- `public/paint.js` the "prove it ♥" heart painting (pointer + keyboard) · `src/names.js` optional visitor names: allowed characters + kindness filter
- `public/admin.html` hidden delete page (needs the `ADMIN_KEY` secret) · `public/privacy.html` (required by invisible Turnstile; keep it true)
- `migrations/` D1 schema: add a new numbered file for every change, never edit an applied one · `wrangler.jsonc` config · `public/vendor`, `public/data` third-party files: never edit, never read

## Commands
- `npm run db:local` once, then `npm run dev` (offline mock places) or `npm run dev:live` (real OpenStreetMap)
- `npm test`: Playwright, every interaction in Chromium + WebKit at 320/390/1440 against the local preview; fails on any console error or overflow. Only touches the local DB (`tests/setup.mjs`)
- Deploy is Mahil's call only: `npm run deploy`

## Rules
- Public copy is lowercase, warm, short. No navbars, sign-ups, trackers, donation links, cookie banners.
- Place names must come from OpenStreetMap by id, never from typed text. Keep the `OK` kind list in worker.js.
- Respect `prefers-reduced-motion`, 44px tap targets, works on iPhone Safari.
- No build step, no frameworks. Plain HTML/CSS/JS modules.
- Keep the CSP `<meta>` in index.html: everything from this site, only Cloudflare Turnstile (script + frame) from outside.
- Secrets (`SALT`, `TURNSTILE_SECRET`, `ADMIN_KEY`) are set by Mahil with `wrangler secret put` in a separate terminal. Never in files or chat.
- Never touch DNS, Cloudflare settings or secrets; never ask for passwords or tokens.

## Working cheaply
- Read only the file you're changing. Don't open vendor/ or data/.
- Make the smallest edit; don't reformat or rewrite whole files.
- Don't re-run checks that already passed. Summarize in 3 lines max.
