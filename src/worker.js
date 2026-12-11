// be free — API worker. Static files in /public are served by Cloudflare; only /api/* (and "/") run here.
// Place names never come from user text: every add is looked up in OpenStreetMap by id,
// and only real named places (cities, towns, islands, countries, continents...) are accepted.

import { cleanName, rudeText } from './names.js';

const UA = 'befree-site/1.0 (+https://befreeall.com)';
const PHOTON = 'https://photon.komoot.io';
const NOMINATIM = 'https://nominatim.openstreetmap.org';

// OSM values we accept: cities, towns, villages, islands, states and provinces. Never a country on its own.
const OK = new Set(['city', 'town', 'village', 'island', 'state', 'province']);
// city-states that exist in OpenStreetMap only as a country (Hong Kong, Macau, Singapore, Monaco are already cities/towns)
const CITY_STATES = new Set(['R36989']); // Vatican City
const okPlace = (kind, id) => OK.has(kind) || CITY_STATES.has(id);
// two places that aren't towns at all, each pinned at a fixed point
const SPECIAL = {
  'special:antarctica': { id: 'special:antarctica', name: 'Antarctica', kind: 'continent', label: 'the south pole', country: null, lat: -90, lon: 0 },
  'special:northpole': { id: 'special:northpole', name: 'North Pole', kind: 'pole', label: 'the top of the world', country: null, lat: 90, lon: 0 },
};
// the flag: OpenStreetMap files Hong Kong and Macau under China, so they're picked out by their own region
function ccOf(code, iso3, ...names) {
  let cc = String(code || '').toLowerCase();
  if (cc === 'cn') {
    const n = names.filter(Boolean).join(' ').toLowerCase();
    if (iso3 === 'CN-HK' || /hong kong/.test(n)) cc = 'hk';
    else if (iso3 === 'CN-MO' || /maca[uo]/.test(n)) cc = 'mo';
  }
  return /^[a-z]{2}$/.test(cc) ? cc : null;
}
// search text: letters in any language, spaces, hyphens and apostrophes (Saint-Denis, N'Djamena). nothing else
const SEARCHABLE = /^[\p{L}\p{M} '’-]*$/u;
const MAX_PER_IP = 5;    // people added from one internet address, ever
const SEED = 'seed:austin';
const TURNSTILE_TEST_SECRET = '1x0000000000000000000000000000000AA'; // Cloudflare's public always-pass test key, dev only
const MAX_SHAPE = 80_000; // bytes of GeoJSON kept per place

const json = (data, status = 200, extra = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...extra },
  });

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.hostname.startsWith('www.')) return Response.redirect(`https://${url.hostname.slice(4)}${url.pathname}${url.search}`, 301);
    try { // await each route, so a failure lands in the catch below instead of crashing the request
      if (url.pathname === '/api/places' && req.method === 'GET') return await listPlaces(env);
      if (url.pathname === '/api/shapes' && req.method === 'GET') return await listShapes(env);
      if (url.pathname === '/api/pins' && req.method === 'GET') return await listPins(env);
      if (url.pathname === '/api/places' && req.method === 'POST') return await addPlace(req, env);
      if (url.pathname === '/api/search') return await search(url, env, ctx);
      if (url.pathname === '/api/reverse') return await reverse(url, env, ctx);
      if (url.pathname === '/api/me') return await me(req, env);
      if (url.pathname === '/api/session' && req.method === 'GET') return await newSession(env);
      const people = url.pathname.match(/^\/api\/places\/([^/]{1,40})\/people$/);
      if (people && req.method === 'GET') return await listPeople(decodeURIComponent(people[1]), env);
      if (url.pathname.startsWith('/api/room/')) return await room(req, url, env);
      if (!env.VOICES && (url.pathname === '/api/voices' || url.pathname.startsWith('/api/voices/'))) return voicesOff(req, url);
      if (url.pathname === '/api/voices' && req.method === 'GET') return await listVoices(env);
      if (url.pathname === '/api/voices/live' && req.method === 'GET') return await liveVoices(url, env);
      if (url.pathname === '/api/voices' && req.method === 'POST') return await addVoice(req, env);
      const clip = url.pathname.match(/^\/api\/voices\/(\d{1,12})$/);
      if (clip && req.method === 'GET') return await voiceAudio(+clip[1], env, false);
      if (url.pathname.startsWith('/api/admin/')) return await admin(req, url, env);
      if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req); // "/" runs here first so www can redirect
      return json({ error: 'not found' }, 404);
    } catch (e) {
      console.error(e);
      return json({ error: 'something went wrong, try again' }, 500);
    }
  },
};

// Everyone gets a little heart pin at their place; the name shows under it when they gave one.
async function listPins(env) {
  const { results } = await env.DB.prepare(
    'SELECT pe.name, pe.place_id AS placeId, pl.name AS place, pl.cc, pl.lat, pl.lon FROM people pe JOIN places pl ON pl.id = pe.place_id ORDER BY pe.id DESC LIMIT 3000'
  ).all();
  return json(results, 200, { 'cache-control': 'public, max-age=15' });
}

async function listPlaces(env) {
  const { results } = await env.DB.prepare(
    'SELECT id, name, kind, country, cc, local, region, lat, lon, count, shape IS NOT NULL AS hasShape FROM places ORDER BY created_at, rowid'
  ).all();
  return json(results, 200, { 'cache-control': 'public, max-age=15' });
}

async function listShapes(env) {
  const { results } = await env.DB.prepare('SELECT id, shape FROM places WHERE shape IS NOT NULL').all();
  const out = {};
  for (const r of results) out[r.id] = JSON.parse(r.shape);
  return json(out, 200, { 'cache-control': 'public, max-age=30' });
}

// Typing helper: suggestions as you type, real places only.
async function search(url, env, ctx) {
  const raw = url.searchParams.get('q') || '';
  if (raw.length > 80 || !SEARCHABLE.test(raw)) return json({ error: 'letters only, please' }, 400);
  const q = raw.trim();
  if (q.length < 2) return json([]);
  const ql = q.toLowerCase();
  const special = Object.values(SPECIAL).filter((p) => p.name.toLowerCase().startsWith(ql) || (ql.length > 3 && p.name.toLowerCase().includes(ql)));
  if (env.MOCK) return json([...special, ...mockSearch(q)]);
  let found = await photonSearch(q, ctx).catch(() => null);           // Photon first, 4s at most
  if (!found) found = await nominatimSearch(q, ctx).catch(() => null); // then Nominatim
  if (!found) return json(special, 200, RESTING);                    // both resting: an empty list, never a 500
  const seen = new Set();
  const out = [...special];
  for (const p of found) if (!seen.has(p.id)) { seen.add(p.id); out.push(p); }
  return json(out.slice(0, 7));
}
const RESTING = { 'x-search': 'resting', 'cache-control': 'no-store' };
const asKind = (kind, id) => (CITY_STATES.has(id) ? 'city-state' : kind);
async function photonSearch(q, ctx) {
  const tags = ['city', 'town', 'village', 'island', 'state', 'province', 'country'].map((t) => `&osm_tag=place:${t}`).join('');
  const data = await cachedFetch(`${PHOTON}/api/?q=${encodeURIComponent(q)}&limit=12&lang=en${tags}`, ctx, 86400, 4000);
  const out = [];
  for (const f of data.features || []) {
    const p = f.properties;
    const id = p.osm_type + p.osm_id;
    if (!okPlace(p.osm_value, id) || !p.name) continue;
    const [lon, lat] = f.geometry.coordinates;
    out.push({ id, name: p.name, kind: asKind(p.osm_value, id), cc: ccOf(p.countrycode, null, p.name, p.state, p.city), label: [p.state, p.country].filter((x) => x && x !== p.name).join(', '), lat, lon });
  }
  return out;
}
async function nominatimSearch(q, ctx) {
  const data = await cachedFetch(`${NOMINATIM}/search?q=${encodeURIComponent(q)}&format=jsonv2&addressdetails=1&namedetails=1&limit=20&accept-language=en`, ctx, 86400, 5000);
  const out = [];
  for (const r of Array.isArray(data) ? data : []) {
    if (!r.osm_id || !r.name) continue;
    const id = r.osm_type[0].toUpperCase() + r.osm_id;
    const kind = r.addresstype || r.type;
    if (!okPlace(kind, id)) continue;
    const a = r.address || {};
    out.push({ id, name: r.name, kind: asKind(kind, id), cc: ccOf(a.country_code, a['ISO3166-2-lvl3'], r.name, a.state, a.city), label: [a.state, a.country].filter((x) => x && x !== r.name).join(', '), lat: +r.lat, lon: +r.lon });
  }
  return out;
}

// Tapping the globe: the village or town there (zoom 13), else the city around it (zoom 10).
async function reverse(url, env, ctx) {
  const lat = clamp(+url.searchParams.get('lat'), -90, 90);
  const lon = clamp(+url.searchParams.get('lon'), -180, 180);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return json({ error: 'bad point' }, 400);
  const ice = lat <= -60 ? SPECIAL['special:antarctica'] : lat >= 84 ? SPECIAL['special:northpole'] : null;
  if (env.MOCK) return json(ice || mockReverse(lat, lon));
  // the village, town or city there; else the nearest town within 40km; the state or province only after that
  const at = (zoom) => cachedFetch(`${NOMINATIM}/reverse?format=jsonv2&lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}&zoom=${zoom}&accept-language=en`, ctx, 86400).catch(() => null);
  const ok = (r) => r && !r.error && r.osm_id && r.name && okPlace(r.addresstype || r.type, r.osm_type[0].toUpperCase() + r.osm_id);
  for (const zoom of [13, 10]) {
    const r = await at(zoom);
    if (ok(r)) return town(r);
  }
  const near = await nearestTown(lat, lon, ctx).catch(() => null);
  if (near) return json(near);
  const r = await at(5);
  if (ok(r)) return town(r);
  return json(ice || {}); // open ocean (or the map services resting): nothing there, and that's fine
}
async function nearestTown(lat, lon, ctx) {
  const tags = ['city', 'town', 'village'].map((t) => `&osm_tag=place:${t}`).join('');
  const data = await cachedFetch(`${PHOTON}/reverse?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}&radius=40&limit=1&lang=en${tags}`, ctx, 86400, 4000);
  const f = (data.features || [])[0];
  const p = f?.properties;
  if (!p?.name) return null;
  const id = p.osm_type + p.osm_id;
  if (!okPlace(p.osm_value, id)) return null;
  const [plon, plat] = f.geometry.coordinates;
  return { id, name: p.name, kind: asKind(p.osm_value, id), cc: ccOf(p.countrycode, null, p.name, p.state, p.city), label: [p.state, p.country].filter((x) => x && x !== p.name).join(', '), lat: plat, lon: plon };
}
function town(r) {
  const a = r.address || {};
  const id = r.osm_type[0].toUpperCase() + r.osm_id;
  return json({
    id,
    name: r.name,
    kind: asKind(r.addresstype || r.type, id),
    cc: ccOf(a.country_code, a['ISO3166-2-lvl3'], r.name, a.state, a.city),
    label: [a.state, a.country].filter((x) => x && x !== r.name).join(', '),
    lat: +r.lat,
    lon: +r.lon,
  });
}

// Adding yourself: a real OSM place, an optional kind name, one add per device, five per IP, Turnstile-checked.
const title = (s) => String(s).replace(/(^|\s)(\p{L})/gu, (m, a, b) => a + b.toLocaleUpperCase()); // Rio De Janeiro

async function addPlace(req, env) {
  const body = await req.json().catch(() => ({}));
  const id = String(body.id || '');
  if (id !== SEED && !SPECIAL[id] && !/^[NWR]\d{1,12}$/.test(id)) return json({ error: 'pick a place on the globe or from the list' }, 400);
  const device = String(body.device || '');
  if (!/^[0-9a-f-]{36}$/.test(device)) return json({ error: 'something went wrong, try again' }, 400);
  const { name, error } = cleanName(body.name);
  if (error) return json({ error, field: 'name' }, 400);

  const salt = env.SALT || (env.MOCK ? 'local-dev-salt' : null);
  if (!salt || !(env.TURNSTILE_SECRET || env.MOCK)) return json({ error: 'adding opens very soon. come back in a bit' }, 503);
  // bot checks. the page is never trusted: a signed session from when the add flow opened (5s–15min ago),
  // a believable drawing and throw, then Turnstile (hostname, action, tied to this session), each used once
  const session = await checkSession(body.session, salt);
  if (session.error) return json({ error: session.error, again: session.again }, 403);
  if (!plausible(body.proof, session.age)) return json({ error: 'that didn’t look like a person. paint the heart again', again: 'prove' }, 403);
  const rawIp = req.headers.get('cf-connecting-ip');
  const dev = await hmac(salt, 'device:' + device);
  const ip = await hmac(salt, 'ip:' + (rawIp || 'local')); // the raw IP is never stored

  const mine = await placeOf(env, dev);
  if (mine) return json({ error: `you’re already on the map in ${title(mine.name)}`, me: mine }, 409);
  const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM people WHERE ip = ?').bind(ip).first();
  if (n >= MAX_PER_IP) return json({ error: 'this connection has already added five people. that’s the limit' }, 429);
  if (!(await isHuman(body.token, rawIp, env, session.nonce))) return json({ error: 'we couldn’t check you’re a person. throw again', again: 'throw' }, 403);
  // (the Turnstile test key hands out the same dummy token every time, so locally only the session is spent)
  if (!(await spend(env, ['s:' + session.nonce, ...(env.MOCK ? [] : ['t:' + (await hmac(salt, 'turnstile:' + body.token))])]))) {
    return json({ error: 'that was already used. throw again', again: 'session' }, 403);
  }

  const now = Date.now();
  let placeId = id;
  let existing = await env.DB.prepare('SELECT id, name, kind, country, cc, local, region, lat, lon, count FROM places WHERE id = ?').bind(id).first();
  let found = null;
  if (!existing) {
    found = SPECIAL[id] ? { ...SPECIAL[id], shape: null } : env.MOCK ? mockLookup(id) : await lookup(id);
    if (!found) return json({ error: 'we couldn’t find that place on the map' }, 400);
    // austin is already on the board as the starting place: count it there
    if (found.name === 'Austin' && found.cc === 'us' && found.kind === 'city') {
      placeId = SEED;
      existing = await env.DB.prepare('SELECT id, name, kind, country, cc, local, region, lat, lon, count FROM places WHERE id = ?').bind(SEED).first();
      found = null;
    }
  }
  const person = env.DB.prepare('INSERT INTO people (place_id, name, device, ip, created_at) VALUES (?, ?, ?, ?, ?)').bind(placeId, name, dev, ip, now);
  try {
    if (existing) {
      await env.DB.batch([person, env.DB.prepare('UPDATE places SET count = count + 1 WHERE id = ?').bind(placeId)]);
    } else {
      await env.DB.batch([
        env.DB.prepare('INSERT INTO places (id, name, kind, country, cc, local, region, lat, lon, shape, count, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)')
          .bind(id, found.name, found.kind, found.country, found.cc ?? null, found.local ?? null, found.region ?? null, found.lat, found.lon, found.shape, now),
        person,
      ]);
    }
  } catch (e) {
    // two taps at once from the same device: the UNIQUE device column stops the second one
    if (String(e).includes('UNIQUE')) return json({ error: 'you’re already on the map', me: await placeOf(env, dev) }, 409);
    throw e;
  }
  const place = existing ? { ...existing, count: existing.count + 1 } : { id, name: found.name, kind: found.kind, country: found.country, cc: found.cc ?? null, local: found.local ?? null, region: found.region ?? null, lat: found.lat, lon: found.lon, count: 1 };
  return json({ place, shape: found?.shape ? JSON.parse(found.shape) : null, isNew: !existing, me: { id: place.id, name: place.name, cc: place.cc } });
}

async function placeOf(env, dev) {
  return env.DB.prepare('SELECT pl.id, pl.name, pl.cc FROM people pe JOIN places pl ON pl.id = pe.place_id WHERE pe.device = ?').bind(dev).first();
}

// "you're already on the map in …": the device token comes in a header, never in the URL.
async function me(req, env) {
  const device = req.headers.get('x-device') || '';
  const salt = env.SALT || (env.MOCK ? 'local-dev-salt' : null);
  if (!salt || !/^[0-9a-f-]{36}$/.test(device)) return json({ me: null }, 200, { 'cache-control': 'no-store' });
  return json({ me: await placeOf(env, await hmac(salt, 'device:' + device)) }, 200, { 'cache-control': 'no-store' });
}

// Names for one place, newest first. Only the names: no times, no hashes.
async function listPeople(id, env) {
  const place = await env.DB.prepare('SELECT count FROM places WHERE id = ?').bind(id).first();
  if (!place) return json({ error: 'not found' }, 404);
  const { results } = await env.DB.prepare(
    'SELECT name FROM people WHERE place_id = ? AND name IS NOT NULL ORDER BY created_at DESC, id DESC LIMIT 300'
  ).bind(id).all();
  return json({ count: place.count, names: results.map((r) => r.name) }, 200, { 'cache-control': 'public, max-age=15' });
}

async function isHuman(token, ip, env, nonce, action = 'add') {
  if (typeof token !== 'string' || !token || token.length > 2048) return false;
  const secret = env.TURNSTILE_SECRET || TURNSTILE_TEST_SECRET; // test key only reachable in MOCK (checked above)
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({ secret, response: token, ...(ip ? { remoteip: ip } : {}) }),
    });
    const r = await res.json();
    if (r.success !== true) return false;           // Cloudflare also refuses a token it has seen before
    if (secret === TURNSTILE_TEST_SECRET) return !!env.MOCK; // the test key reports example.com and no action
    return HOSTS.has(r.hostname) && r.action === action && r.cdata === nonce;
  } catch {
    return !!env.MOCK; // offline local preview
  }
}

// ---- the add-flow session: signed, short-lived, used once ----
const HOSTS = new Set(['befreeall.com', 'www.befreeall.com', 'befreeaustin.com', 'www.befreeaustin.com', 'befree.mahilhussain01.workers.dev', 'befreeall.mahilhussain01.workers.dev']);
const SESSION_MIN = 5000, SESSION_MAX = 15 * 60 * 1000;
async function newSession(env) {
  const salt = env.SALT || (env.MOCK ? 'local-dev-salt' : null);
  if (!salt) return json({ error: 'adding opens very soon. come back in a bit' }, 503);
  const t = Date.now();
  const nonce = [...crypto.getRandomValues(new Uint8Array(12))].map((x) => x.toString(16).padStart(2, '0')).join('');
  return json({ session: `${t}.${nonce}.${await hmac(salt, `session:${t}.${nonce}`)}` }, 200, { 'cache-control': 'no-store' });
}
async function checkSession(s, salt, min = SESSION_MIN) {
  const m = /^(\d{13})\.([0-9a-f]{24})\.([0-9a-f]{64})$/.exec(typeof s === 'string' ? s : '');
  if (!m || !(await sameSecret(await hmac(salt, `session:${m[1]}.${m[2]}`), m[3]))) return { error: 'something went wrong. throw again', again: 'session' };
  const age = Date.now() - Number(m[1]);
  if (age < min) return { error: 'that was very fast. take a breath and throw again', again: 'wait' };
  if (age > SESSION_MAX) return { error: 'that took a while. throw again', again: 'session' };
  return { nonce: m[2], age };
}
// a short summary of how the heart was painted (by pointer or keyboard) and how the dart was thrown
const num = (v, lo, hi) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi;
function plausible(p, age) {
  if (!p || typeof p !== 'object') return false;
  const t = p.throw;
  if (!t || !['flick', 'drag', 'click', 'key'].includes(t.kind) || !num(t.ms, 0, 600000) || !num(t.dist, 0, 20000)) return false;
  if ((t.kind === 'flick' || t.kind === 'drag') && t.dist < 8) return false;
  return painted(p, age);
}
function painted(p, age) { // the heart alone (adding a voice has no dart)
  if (!p || typeof p !== 'object') return false;
  if (!num(p.ms, 1500, SESSION_MAX) || p.ms > age + 2000) return false; // under ~1.5s, or longer than the session itself
  if (p.mode === 'paint') {
    if (!num(p.strokes, 1, 5000) || !num(p.points, 12, 1e6) || !num(p.coverage, 0.6, 1)) return false;
    if (!num(p.tCv, 0, 1000) || !num(p.vCv, 0, 1000)) return false;
    return !(p.tCv < 0.02 && p.vCv < 0.05); // perfectly even timing and speed: a script
  }
  if (p.mode === 'keys') return num(p.keys, 1, 5000);
  return false;
}
// mark one-time keys as spent; false if any was already spent
async function spend(env, keys) {
  const now = Date.now();
  try {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM used WHERE at < ?').bind(now - 86400000),
      ...keys.map((k) => env.DB.prepare('INSERT INTO used (k, at) VALUES (?, ?)').bind(k, now)),
    ]);
    return true;
  } catch (e) {
    if (String(e).includes('UNIQUE')) return false;
    throw e;
  }
}

// /admin: list and delete people. Needs the ADMIN_KEY secret as a Bearer token.
async function admin(req, url, env) {
  const key = env.ADMIN_KEY || (env.MOCK ? 'local-admin' : null);
  const given = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
  if (!key || !given || !(await sameSecret(given, key))) return json({ error: 'wrong key' }, 401, { 'cache-control': 'no-store' });
  const nostore = { 'cache-control': 'no-store' };
  if (url.pathname === '/api/admin/people' && req.method === 'GET') {
    const before = Number(url.searchParams.get('before')) || Number.MAX_SAFE_INTEGER;
    const { results } = await env.DB.prepare(
      'SELECT pe.id, pe.name, pe.created_at, pl.name AS place FROM people pe JOIN places pl ON pl.id = pe.place_id WHERE pe.id < ? ORDER BY pe.id DESC LIMIT 100'
    ).bind(before).all();
    return json(results, 200, nostore);
  }
  const del = url.pathname.match(/^\/api\/admin\/people\/(\d{1,12})$/);
  if (del && req.method === 'DELETE') {
    const row = await env.DB.prepare('SELECT place_id FROM people WHERE id = ?').bind(+del[1]).first();
    if (!row) return json({ error: 'already gone' }, 404, nostore);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM people WHERE id = ?').bind(+del[1]),
      env.DB.prepare('UPDATE places SET count = count - 1 WHERE id = ? AND count > 0').bind(row.place_id),
      env.DB.prepare('DELETE FROM places WHERE id = ? AND count <= 0 AND id != ?').bind(row.place_id, SEED),
    ]);
    return json({ ok: true }, 200, nostore);
  }
  if (url.pathname === '/api/admin/room' && req.method === 'GET') return roomDo(env).fetch('https://room/list');
  if (url.pathname === '/api/admin/room/kick' && req.method === 'POST') {
    const { id } = await req.json().catch(() => ({}));
    const r = await (await roomDo(env).fetch('https://room/kick', { method: 'POST', body: JSON.stringify({ id }) })).json();
    if (r.sessionId && r.mid) await calls(env, `/sessions/${r.sessionId}/tracks/close`, 'PUT', { tracks: [{ mid: r.mid }], force: true }).catch(() => {});
    return json({ ok: !!r.ok }, 200, nostore);
  }
  if (url.pathname === '/api/admin/voices' && req.method === 'GET') {
    const before = Number(url.searchParams.get('before')) || Number.MAX_SAFE_INTEGER;
    const { results } = await env.DB.prepare('SELECT id, cc, lang, ms, status, created_at, text, featured FROM voices WHERE id < ? ORDER BY id DESC LIMIT 100').bind(before).all();
    return json(results, 200, nostore);
  }
  const v = url.pathname.match(/^\/api\/admin\/voices\/(\d{1,12})(\/audio|\/approve|\/feature)?$/);
  if (v && v[2] === '/feature' && req.method === 'POST') { // the welcome voice: only one at a time (again to unset)
    const row = await env.DB.prepare('SELECT featured FROM voices WHERE id = ?').bind(+v[1]).first();
    if (!row) return json({ error: 'already gone' }, 404, nostore);
    await env.DB.batch([
      env.DB.prepare('UPDATE voices SET featured = 0'),
      ...(row.featured ? [] : [env.DB.prepare("UPDATE voices SET featured = 1, status = 'ok' WHERE id = ?").bind(+v[1])]),
    ]);
    return json({ featured: !row.featured }, 200, nostore);
  }
  if (v && v[2] === '/audio' && req.method === 'GET') return voiceAudio(+v[1], env, true);
  if (v && v[2] === '/approve' && req.method === 'POST') {
    await env.DB.prepare("UPDATE voices SET status = 'ok' WHERE id = ?").bind(+v[1]).run();
    return json({ ok: true }, 200, nostore);
  }
  if (v && !v[2] && req.method === 'DELETE') {
    const row = await env.DB.prepare('SELECT key FROM voices WHERE id = ?').bind(+v[1]).first();
    if (!row) return json({ error: 'already gone' }, 404, nostore);
    await env.VOICES?.delete(row.key);
    await env.DB.prepare('DELETE FROM voices WHERE id = ?').bind(+v[1]).run();
    return json({ ok: true }, 200, nostore);
  }
  return json({ error: 'not found' }, 404, nostore);
}

// ---- "add YOUR Voice": a short clip in a language, from a country. it plays when that country's place comes up ----
const MAX_VOICES_PER_IP = 3;
const MAX_WAV = 500_000;                 // 9s of 16-bit mono at 22,050 Hz is ~400 KB
const regionName = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'code' });
const langName = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'code' });
const NOT_A_COUNTRY = /^(Q[M-Z]|X[A-JL-Z]|ZZ|EU|EZ|UN|AA)$/;
export const okCountry = (cc) => /^[a-z]{2}$/.test(cc) && !NOT_A_COUNTRY.test(cc.toUpperCase()) && regionName.of(cc.toUpperCase()) !== cc.toUpperCase();
export const okLang = (l) => /^[a-z]{2,3}$/.test(l) && langName.of(l) !== l;
// a plain WAV the page made: PCM, 16-bit, mono, 8–48 kHz, 0.8–9.5 s, and not silence
export function wavInfo(buf) {
  const d = new DataView(buf);
  const tag = (o) => String.fromCharCode(...new Uint8Array(buf, o, 4));
  if (buf.byteLength < 44 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return null;
  let o = 12, fmt = null, data = null;
  while (o + 8 <= buf.byteLength) {
    const id = tag(o), size = d.getUint32(o + 4, true);
    if (id === 'fmt ') fmt = { format: d.getUint16(o + 8, true), ch: d.getUint16(o + 10, true), rate: d.getUint32(o + 12, true), bits: d.getUint16(o + 22, true) };
    if (id === 'data') { data = { at: o + 8, size: Math.min(size, buf.byteLength - o - 8) }; break; }
    o += 8 + size + (size & 1);
  }
  if (!fmt || !data || fmt.format !== 1 || fmt.ch !== 1 || fmt.bits !== 16 || fmt.rate < 8000 || fmt.rate > 48000) return null;
  const n = data.size >> 1, ms = Math.round((n / fmt.rate) * 1000);
  if (ms < 800 || ms > 9500) return null;
  let sum = 0;
  for (let i = 0; i < n; i += 8) { const v = d.getInt16(data.at + i * 2, true) / 32768; sum += v * v; }
  if (Math.sqrt(sum / Math.ceil(n / 8)) < 0.003) return null; // silence
  return { ms, rate: fmt.rate };
}

// speech to text, inside Cloudflare (Workers AI whisper large v3 turbo: every language, written in its own script,
// and it says which language it heard). nothing is kept by it
async function transcribe(env, buf) {
  if (env.MOCK) return { text: 'hello world', lang: 'en' }; // offline preview
  if (!env.AI) return null;
  try {
    let bin = '';
    const u = new Uint8Array(buf);
    for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode(...u.subarray(i, i + 0x8000));
    const r = await env.AI.run('@cf/openai/whisper-large-v3-turbo', { audio: btoa(bin), task: 'transcribe' });
    const lang = String(r?.transcription_info?.language || '').toLowerCase();
    return { text: String(r?.text || '').trim().slice(0, 400), lang: /^[a-z]{2,3}$/.test(lang) ? lang : 'und' };
  } catch (e) { console.error('whisper', e); return null; }
}

// no R2 bucket (befreeall.com): the live room stores no audio, so the /classic voice clips are off. the list and the
// stage answer empty with x-voices: off (classic.html then hides its mic), adding one is 410, a clip is 404
function voicesOff(req, url) {
  const off = { 'cache-control': 'no-store', 'x-voices': 'off' };
  if (req.method !== 'GET') return json({ error: 'voices are closed' }, 410, off);
  if (url.pathname === '/api/voices') return json([], 200, off);
  if (url.pathname === '/api/voices/live') return json({ last: 0, voices: [] }, 200, off);
  return json({ error: 'not found' }, 404, off);
}
// the welcome only: every other voice is live, once (below)
async function listVoices(env) {
  const { results } = await env.DB.prepare("SELECT id, cc, lang, text, featured AS f FROM voices WHERE status = 'ok' AND featured = 1 LIMIT 1").all();
  return json(results, 200, { 'cache-control': 'public, max-age=20' });
}
// the stage: voices from the last 20 seconds that this page hasn't had yet. each plays once, live, then never again.
// without ?after it just says where "now" is, so a new visitor starts from here
const LIVE_MS = 20_000;
async function liveVoices(url, env) {
  const after = Number(url.searchParams.get('after'));
  const nostore = { 'cache-control': 'no-store' };
  if (!Number.isInteger(after) || after < 0) {
    const { last } = await env.DB.prepare('SELECT COALESCE(MAX(id), 0) AS last FROM voices').first();
    return json({ last, voices: [] }, 200, nostore);
  }
  const { results } = await env.DB.prepare(
    "SELECT id, cc, lang, text FROM voices WHERE id > ? AND status = 'ok' AND featured = 0 AND created_at > ? ORDER BY id LIMIT 12"
  ).bind(after, Date.now() - LIVE_MS).all();
  const { last } = await env.DB.prepare('SELECT COALESCE(MAX(id), 0) AS last FROM voices').first();
  return json({ last: Math.max(after, last), voices: results }, 200, nostore);
}
async function voiceAudio(id, env, adminView) {
  const row = await env.DB.prepare('SELECT key, status FROM voices WHERE id = ?').bind(id).first();
  if (!row || (!adminView && row.status !== 'ok') || !env.VOICES) return json({ error: 'not found' }, 404);
  const obj = await env.VOICES.get(row.key);
  if (!obj) return json({ error: 'not found' }, 404);
  return new Response(obj.body, { headers: { 'content-type': 'audio/wav', 'cache-control': adminView ? 'no-store' : 'public, max-age=86400', 'x-content-type-options': 'nosniff' } });
}
// press the mic: 9 seconds, then it's on the site. no picking: the language is heard, the country is the connection's
const VOICE_GAP = 10 * 60 * 1000, VOICES_PER_IP_DAY = 10;
async function addVoice(req, env) {
  const salt = env.SALT || (env.MOCK ? 'local-dev-salt' : null);
  if (!env.VOICES || !salt || !(env.TURNSTILE_SECRET || env.MOCK)) return json({ error: 'voices open very soon' }, 503);
  if (Number(req.headers.get('content-length') || 0) > MAX_WAV + 20_000) return json({ error: 'too long' }, 413);
  const form = await req.formData().catch(() => null);
  const audio = form?.get('audio');
  let meta = {};
  try { meta = JSON.parse(String(form?.get('meta') || '{}')); } catch { /* checked below */ }
  const device = String(meta.device || '');
  if (!/^[0-9a-f-]{36}$/.test(device)) return json({ error: 'something went wrong' }, 400);
  if (!audio || typeof audio.arrayBuffer !== 'function' || audio.size > MAX_WAV) return json({ error: 'too long' }, 400);
  const buf = await audio.arrayBuffer();
  const wav = wavInfo(buf);
  if (!wav) return json({ error: 'silence' }, 400);

  const session = await checkSession(meta.session, salt);
  if (session.error) return json({ error: session.error }, 403);
  const rawIp = req.headers.get('cf-connecting-ip');
  const dev = await hmac(salt, 'voice:' + device);
  const ip = await hmac(salt, 'ip:' + (rawIp || 'local'));
  const now = Date.now();
  if (await env.DB.prepare('SELECT id FROM voices WHERE device = ? AND created_at > ?').bind(dev, now - VOICE_GAP).first()) return json({ error: 'one voice every ten minutes' }, 429);
  const { n } = await env.DB.prepare('SELECT COUNT(*) AS n FROM voices WHERE ip = ? AND created_at > ?').bind(ip, now - 86400000).first();
  if (n >= VOICES_PER_IP_DAY) return json({ error: 'that’s a lot of voices today. come back tomorrow' }, 429);
  if (!(await isHuman(meta.token, rawIp, env, session.nonce, 'voice'))) return json({ error: 'we couldn’t check you’re a person' }, 403);
  if (!(await spend(env, ['s:' + session.nonce, ...(env.MOCK ? [] : ['t:' + (await hmac(salt, 'turnstile:' + meta.token))])]))) return json({ error: 'already used' }, 403);

  const heard = await transcribe(env, buf);
  const lang = heard?.lang || 'und', text = heard?.text || null;
  const where = String(req.cf?.country || (env.MOCK ? 'US' : '')).toLowerCase();
  const cc = okCountry(where) ? where : 'zz';
  const key = `v/${cc}/${crypto.randomUUID()}.wav`;
  await env.VOICES.put(key, buf, { httpMetadata: { contentType: 'audio/wav' } });
  const status = env.VOICES_HOLD === '1' || rudeText(text) ? 'pending' : 'ok'; // unkind words wait for /admin
  const row = await env.DB.prepare('INSERT INTO voices (cc, lang, key, ms, status, device, ip, created_at, text) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id')
    .bind(cc, lang, key, wav.ms, status, dev, ip, now, text).first();
  return json({ id: row.id, cc, lang, text: status === 'ok' ? text : null, status });
}

// Authoritative check: the name, kind and border come from OpenStreetMap, not from the visitor.
async function lookup(id) {
  const api = `${NOMINATIM}/lookup?format=jsonv2&osm_ids=${id}&accept-language=en&addressdetails=1&namedetails=1&polygon_geojson=1&polygon_threshold=0.01`;
  const res = await fetch(api, { headers: { 'user-agent': UA } });
  if (!res.ok) return null;
  const [r] = await res.json();
  if (!r || !r.name) return null;
  const kind = CITY_STATES.has(id) ? 'city-state' : r.addresstype || r.type;
  if (!okPlace(kind, id) && !OK.has(r.type)) return null;
  let shape = null;
  const g = r.geojson;
  if (g && (g.type === 'Polygon' || g.type === 'MultiPolygon')) {
    const s = JSON.stringify({ type: g.type, coordinates: round(g.coordinates) });
    if (s.length <= MAX_SHAPE) shape = s;
  }
  const a = r.address || {};
  return { name: r.name, kind, country: a.country || null, cc: ccOf(a.country_code, a['ISO3166-2-lvl3'], r.name, a.state, a.city), ...localOf(r), lat: +r.lat, lon: +r.lon, shape };
}
// the place's own name in its own script (OSM "name", e.g. کراچی) and its region code (CA-QC, GB-WLS), for its language
function localOf(r) {
  const a = r.address || {};
  const local = String(r.namedetails?.name || '').trim().slice(0, 120) || null;
  const region = [a['ISO3166-2-lvl4'], a['ISO3166-2-lvl3'], a['ISO3166-2-lvl5']].find((x) => /^[A-Z]{2}-[A-Z0-9]{1,3}$/.test(x || '')) || null;
  return { local, region };
}

async function cachedFetch(api, ctx, ttl, wait = 8000) {
  const cache = caches.default;
  const key = new Request(api);
  let res = await cache.match(key);
  if (!res) {
    res = await fetch(api, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(wait) }); // a slow map service can't hang a search
    if (!res.ok) throw new Error(`upstream ${res.status}`);
    res = new Response(res.body, res);
    res.headers.set('cache-control', `public, max-age=${ttl}`);
    ctx.waitUntil(cache.put(key, res.clone()));
  }
  return res.json();
}

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const round = (c) => (Array.isArray(c[0]) ? c.map(round) : [Math.round(c[0] * 1e3) / 1e3, Math.round(c[1] * 1e3) / 1e3]);
const enc = new TextEncoder();
async function hmac(secret, s) {
  const k = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const b = await crypto.subtle.sign('HMAC', k, enc.encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
// constant-time compare: hash both sides to equal length first
async function sameSecret(a, b) {
  const [x, y] = await Promise.all([a, b].map((v) => crypto.subtle.digest('SHA-256', enc.encode(v))));
  return crypto.subtle.timingSafeEqual(x, y);
}

// ---- local preview without internet (wrangler dev --var MOCK:1) ----
const MOCK_PLACES = [
  ['R1', 'Houston', 'city', 'Texas, United States', 29.76, -95.37, 'US', 'Houston', 'US-TX'],
  ['R2', 'Karachi', 'city', 'Sindh, Pakistan', 24.86, 67.0, 'PK', 'کراچی', 'PK-SD'],
  ['R3', 'London', 'city', 'England, United Kingdom', 51.5, -0.12, 'GB', 'London', 'GB-ENG'],
  ['R4', 'Tokyo', 'city', 'Japan', 35.68, 139.69, 'JP', '東京都', 'JP-13'],
  ['R5', 'Iceland', 'country', '', 64.9, -18.6, 'IS'],
  ['R6', 'Bali', 'island', 'Indonesia', -8.4, 115.2, 'ID'],
  ['R7', 'Africa', 'continent', '', 7.2, 21.1, null],
  ['R8', 'São Paulo', 'city', 'Brazil', -23.55, -46.63, 'BR', 'São Paulo', 'BR-SP'],
  ['R9', 'Marfa', 'town', 'Texas, United States', 30.31, -104.02, 'US'],
  ['R10', 'Texas', 'state', 'United States', 31.26, -98.55, 'US'],
  ['R36989', 'Vatican City', 'country', '', 41.9034, 12.4529, 'VA'],
  ['R11', 'Pyongyang', 'city', 'North Korea', 39.0197, 125.7526, 'KP'],
  ['R12', 'Hong Kong', 'city', 'China', 22.2793, 114.1628, 'CN', '香港', 'CN-HK'],
  ['R13', "N'Djamena", 'city', 'Chad', 12.1067, 15.0444, 'TD'],
  ['R14', 'Saint-Denis', 'city', 'Île-de-France, France', 48.9356, 2.3539, 'FR', 'Saint-Denis', 'FR-IDF'],
  ['R15', 'Varanasi', 'city', 'Uttar Pradesh, India', 25.3176, 82.9739, 'IN', 'वाराणसी', 'IN-UP'],
  ['R16', 'Montreal', 'city', 'Quebec, Canada', 45.5089, -73.5617, 'CA', 'Montréal', 'CA-QC'],
].map(([id, name, kind, label, lat, lon, code, local = name, region = null]) => ({ id, name, kind, label, lat, lon, cc: ccOf(code, null, name), local, region }));
function mockSearch(q) {
  q = q.toLowerCase();
  return MOCK_PLACES.filter((p) => okPlace(p.kind, p.id) && p.name.toLowerCase().replace(/[’']/g, "'").includes(q.replace(/[’']/g, "'"))).map((p) => (CITY_STATES.has(p.id) ? { ...p, kind: 'city-state' } : p));
}
function mockReverse(lat, lon) {
  let best = null, d = Infinity;
  for (const p of MOCK_PLACES) {
    if (!okPlace(p.kind, p.id)) continue;
    const dd = (p.lat - lat) ** 2 + (p.lon - lon) ** 2;
    if (dd < d) (d = dd), (best = p);
  }
  return best;
}
function mockLookup(id) {
  const p = MOCK_PLACES.find((x) => x.id === id);
  if (!p || !okPlace(p.kind, p.id)) return null;
  const s = p.kind === 'country' || p.kind === 'island' ? 3 : 0.6;
  const ring = Array.from({ length: 13 }, (_, i) => [p.lon + s * Math.cos(i / 6 * Math.PI) * 1.4, p.lat + s * Math.sin(i / 6 * Math.PI)]);
  return { name: p.name, kind: p.kind, country: p.label, cc: p.cc, local: p.local, region: p.region, lat: p.lat, lon: p.lon, shape: JSON.stringify({ type: 'Polygon', coordinates: [ring] }) };
}


// ---------- the room: one live voice call for the whole world (befreeall.com) ----------
// Audio travels over WebRTC through Cloudflare Realtime (SFU); this Worker only does the handshakes, with the app
// token kept here. Who is speaking lives in one Durable Object (Room), which tells every open page over a WebSocket.
const CALLS = 'https://rtc.live.cloudflare.com/v1/apps/';
const roomReady = (env) => !!(env.CALLS_APP_ID && !env.CALLS_APP_ID.startsWith('REPLACE') && env.CALLS_APP_TOKEN);
const roomDo = (env) => env.ROOM.get(env.ROOM.idFromName('world'));
async function calls(env, path, method = 'POST', body) {
  const r = await fetch(CALLS + env.CALLS_APP_ID + path, {
    method, headers: { authorization: `Bearer ${env.CALLS_APP_TOKEN}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10000),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.errorCode) throw new Error(`realtime: ${j.errorDescription || r.status}`);
  return j;
}
const SID = /^[A-Za-z0-9_-]{8,128}$/;
// a listen session is only steered by the page that made it: /listen hands back a signed capability for it, and
// /pull and /renegotiate refuse a sessionId without it (speakers' sessionIds are public over the WebSocket)
const listenCap = (env, sid) => hmac(env.SALT || env.CALLS_APP_TOKEN, 'listen:' + sid);
const capOk = async (env, b) => typeof b.cap === 'string' && sameSecret(b.cap, await listenCap(env, b.sessionId));
async function room(req, url, env) {
  const nostore = { 'cache-control': 'no-store' };
  if (url.pathname === '/api/room/ws') {
    if (req.headers.get('upgrade') !== 'websocket') return json({ error: 'websocket only' }, 426);
    return roomDo(env).fetch('https://room/ws', req);
  }
  if (req.method !== 'POST') return json({ error: 'not found' }, 404);
  const body = await req.json().catch(() => ({}));
  if (url.pathname === '/api/room/stop') {
    await roomDo(env).fetch('https://room/remove', { method: 'POST', body: JSON.stringify({ id: String(body.id || ''), key: String(body.key || '') }) });
    return json({ ok: true }, 200, nostore);
  }
  if (!roomReady(env)) return json({ ready: false }, 200, nostore); // not set up yet (or the offline preview): silent
  if (url.pathname === '/api/room/listen') {
    const r = await calls(env, '/sessions/new');
    return json({ sessionId: r.sessionId, cap: await listenCap(env, r.sessionId) }, 200, nostore);
  }
  if (url.pathname === '/api/room/pull') {
    if (!SID.test(body.sessionId || '') || !Array.isArray(body.tracks) || body.tracks.length > 16) return json({ error: 'bad' }, 400);
    if (!(await capOk(env, body))) return json({ error: 'not yours' }, 403);
    const live = await (await roomDo(env).fetch('https://room/names')).json(); // only voices that are live right now
    const tracks = body.tracks.filter((t) => live.includes(t.trackName) && SID.test(t.sessionId || '')).map((t) => ({ location: 'remote', sessionId: t.sessionId, trackName: t.trackName }));
    if (!tracks.length) return json({ tracks: [] }, 200, nostore);
    return json(await calls(env, `/sessions/${body.sessionId}/tracks/new`, 'POST', { tracks }), 200, nostore);
  }
  if (url.pathname === '/api/room/renegotiate') {
    if (!SID.test(body.sessionId || '') || typeof body.sdp !== 'string' || body.sdp.length > 20000) return json({ error: 'bad' }, 400);
    if (!(await capOk(env, body))) return json({ error: 'not yours' }, 403);
    await calls(env, `/sessions/${body.sessionId}/renegotiate`, 'PUT', { sessionDescription: { type: 'answer', sdp: body.sdp } });
    return json({ ok: true }, 200, nostore);
  }
  if (url.pathname === '/api/room/speak') {
    const salt = env.SALT || (env.MOCK ? 'local-dev-salt' : null);
    if (!salt || typeof body.sdp !== 'string' || body.sdp.length > 20000 || typeof body.mid !== 'string') return json({ error: 'bad' }, 400);
    const session = await checkSession(body.session, salt);
    if (session.error) return json({ error: session.error }, 403);
    const rawIp = req.headers.get('cf-connecting-ip');
    const ip = await hmac(salt, 'ip:' + (rawIp || 'local'));
    const may = await (await roomDo(env).fetch('https://room/may', { method: 'POST', body: JSON.stringify({ ip }) })).json();
    if (!may.ok) return json({ error: may.error }, 429, nostore);
    if (!(await isHuman(body.token, rawIp, env, session.nonce, 'speak'))) return json({ error: 'we couldn’t check you’re a person' }, 403);
    if (!(await spend(env, ['s:' + session.nonce, ...(env.MOCK ? [] : ['t:' + (await hmac(salt, 'turnstile:' + body.token))])]))) return json({ error: 'already used' }, 403);
    const trackName = crypto.randomUUID();
    const { sessionId } = await calls(env, '/sessions/new');
    const r = await calls(env, `/sessions/${sessionId}/tracks/new`, 'POST', {
      sessionDescription: { type: 'offer', sdp: body.sdp }, tracks: [{ location: 'local', mid: body.mid, trackName }],
    });
    const id = crypto.randomUUID(), key = crypto.randomUUID();
    await roomDo(env).fetch('https://room/add', { method: 'POST', body: JSON.stringify({ id, key, ip, sessionId, trackName, mid: body.mid }) });
    return json({ sdp: r.sessionDescription?.sdp, id, key, trackName }, 200, nostore);
  }
  return json({ error: 'not found' }, 404);
}

// One room for the world. Speakers: { id, key, ip, sessionId, trackName, mid, since, linked }. A speaker's page
// links its WebSocket with { t: 'me', id, key }; when that socket closes (tab closed, phone asleep) they stop.
// Kicked internet addresses wait a day. Pages only ever see sessionId + trackName (to listen), never ip or key.
const MAX_SPEAKERS = 50, PER_IP = 2, BAN_MS = 86_400_000, LINK_MS = 30_000;
export class Room {
  constructor(state, env) { this.state = state; this.env = env; }
  async speakers() { return (await this.state.storage.get('speakers')) || []; }
  async save(list) { await this.state.storage.put('speakers', list); this.tell({ t: 'speakers', list: list.map(({ sessionId, trackName }) => ({ sessionId, trackName })) }); }
  tell(m) { const s = JSON.stringify(m); for (const ws of this.state.getWebSockets()) { try { ws.send(s); } catch { /* gone */ } } }
  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === '/ws') {
      const [client, server] = Object.values(new WebSocketPair());
      this.state.acceptWebSocket(server);
      server.send(JSON.stringify({ t: 'speakers', list: (await this.speakers()).map(({ sessionId, trackName }) => ({ sessionId, trackName })) }));
      return new Response(null, { status: 101, webSocket: client });
    }
    if (url.pathname === '/names') return Response.json((await this.speakers()).map((x) => x.trackName));
    if (url.pathname === '/list') return Response.json((await this.speakers()).map(({ id, ip, since, linked }) => ({ id, from: ip.slice(0, 6), since, linked })));
    const body = await req.json().catch(() => ({}));
    const list = await this.speakers();
    if (url.pathname === '/may') {
      const until = await this.state.storage.get('ban:' + body.ip);
      if (until && until > Date.now()) return Response.json({ ok: false, error: 'not today' });
      if (list.length >= MAX_SPEAKERS) return Response.json({ ok: false, error: 'the room is full of voices. listen a while' });
      if (list.filter((x) => x.ip === body.ip).length >= PER_IP) return Response.json({ ok: false, error: 'already speaking' });
      return Response.json({ ok: true });
    }
    if (url.pathname === '/add') {
      list.push({ ...body, since: Date.now(), linked: false });
      await this.save(list);
      await this.state.storage.setAlarm(Date.now() + LINK_MS);
      return Response.json({ ok: true });
    }
    if (url.pathname === '/remove') {
      const next = list.filter((x) => !(x.id === body.id && x.key === body.key));
      if (next.length !== list.length) await this.save(next);
      return Response.json({ ok: true });
    }
    if (url.pathname === '/kick') {
      const who = list.find((x) => x.id === body.id);
      if (!who) return Response.json({ ok: false });
      await this.state.storage.put('ban:' + who.ip, Date.now() + BAN_MS);
      await this.save(list.filter((x) => x.ip !== who.ip));
      this.tell({ t: 'kicked', id: who.id });
      return Response.json({ ok: true, sessionId: who.sessionId, mid: who.mid });
    }
    return new Response('not found', { status: 404 });
  }
  async webSocketMessage(ws, msg) {
    let m; try { m = JSON.parse(msg); } catch { return; }
    if (m.t !== 'me') return;
    const list = await this.speakers();
    const who = list.find((x) => x.id === m.id && x.key === m.key);
    if (!who) return;
    who.linked = true;
    ws.serializeAttachment({ id: who.id });
    await this.state.storage.put('speakers', list);
  }
  async webSocketClose(ws) { await this.gone(ws); }
  async webSocketError(ws) { await this.gone(ws); }
  async gone(ws) {
    const id = ws.deserializeAttachment()?.id;
    if (!id) return;
    const list = await this.speakers();
    if (list.some((x) => x.id === id)) await this.save(list.filter((x) => x.id !== id));
  }
  async alarm() { // a speaker whose page never linked its socket (or lost it) is gone
    const now = Date.now(), list = await this.speakers();
    const alive = new Set(this.state.getWebSockets().map((ws) => ws.deserializeAttachment()?.id).filter(Boolean));
    const next = list.filter((x) => alive.has(x.id) || (!x.linked && now - x.since < LINK_MS));
    if (next.length !== list.length) await this.save(next);
    if (next.length) await this.state.storage.setAlarm(now + LINK_MS);
  }
}
