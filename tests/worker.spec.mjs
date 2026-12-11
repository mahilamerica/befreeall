// The Worker's search and reverse, called directly with the map services stubbed (no network, no database).
// Runs once (in the chromium-390 project): it doesn't use a browser.
import { test, expect } from '@playwright/test';
import mod from '../src/worker.js';
const worker = mod.fetch ? mod : mod.default; // loaded as CommonJS by the test runner, or as a module

test.beforeEach(({}, info) => test.skip(info.project.name !== 'chromium-390', 'browserless: once is enough'));

const env = {};
const ctx = { waitUntil() {} };
globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
let photon, nominatim, calls;
const realFetch = globalThis.fetch;
test.beforeEach(() => {
  calls = [];
  globalThis.fetch = (req, init) => {
    const url = String(req.url || req);
    calls.push(url);
    const reply = url.includes('photon') ? photon : nominatim;
    return reply(url, init?.signal);
  };
});
test.afterAll(() => { globalThis.fetch = realFetch; });
const ok = (data) => async () => new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } });
const fail = async () => new Response('busy', { status: 503 });
const hang = (url, signal) => new Promise((_, no) => signal?.addEventListener('abort', () => no(signal.reason)));
const get = (path) => worker.fetch(new Request(`https://befreeaustin.com${path}`), env, ctx);

const KARACHI_N = [{ osm_type: 'relation', osm_id: 6080948, name: 'Karachi', addresstype: 'city', type: 'administrative', lat: '24.86', lon: '67.0', address: { state: 'Sindh', country: 'Pakistan', country_code: 'pk' }, namedetails: { name: 'کراچی' } },
  { osm_type: 'way', osm_id: 1, name: 'Karachi Road', addresstype: 'road', lat: '1', lon: '1', address: {} }];

test('search: Photon slow (over 4s) → Nominatim, same kinds and flags', async () => {
  photon = hang;
  nominatim = ok(KARACHI_N);
  const t = Date.now();
  const r = await get('/api/search?q=karachi');
  expect(Date.now() - t).toBeLessThan(6000);
  expect(r.status).toBe(200);
  const list = await r.json();
  expect(list).toEqual([{ id: 'R6080948', name: 'Karachi', kind: 'city', cc: 'pk', label: 'Sindh, Pakistan', lat: 24.86, lon: 67 }]); // the road is left out
  expect(calls.some((u) => u.includes('nominatim') && u.includes('format=jsonv2') && u.includes('namedetails=1') && u.includes('addressdetails=1'))).toBe(true);
});

test('search: Photon down → Nominatim; both down → an empty list, 200, never a 500', async () => {
  photon = fail;
  nominatim = ok(KARACHI_N);
  expect((await (await get('/api/search?q=karachi')).json())[0].name).toBe('Karachi');
  nominatim = fail;
  const r = await get('/api/search?q=karachi');
  expect(r.status).toBe(200);
  expect(r.headers.get('x-search')).toBe('resting');
  expect(await r.json()).toEqual([]);
  nominatim = async () => { throw new TypeError('network down'); };
  photon = async () => { throw new TypeError('network down'); };
  const r2 = await get('/api/search?q=antarc');
  expect(r2.status).toBe(200);
  expect((await r2.json()).map((p) => p.name)).toEqual(['Antarctica']); // the fixed points still answer
});

test('reverse: a town or city before a state; open ocean is a 200 with nothing', async () => {
  // no town under the tap: the nearest town (Photon, within 40km) wins over the state
  nominatim = async (url) => {
    const zoom = +new URL(url).searchParams.get('zoom');
    if (zoom === 5) return ok({ osm_type: 'relation', osm_id: 9, name: 'Texas', addresstype: 'state', lat: '31', lon: '-99', address: { country_code: 'us' } })();
    return ok({ osm_type: 'way', osm_id: 7, name: 'Ranch Road 1', addresstype: 'road', lat: '30.3', lon: '-104', address: { country_code: 'us' } })();
  };
  photon = ok({ features: [{ properties: { osm_type: 'N', osm_id: 42, osm_value: 'town', name: 'Marfa', countrycode: 'US', state: 'Texas', country: 'United States' }, geometry: { coordinates: [-104.02, 30.31] } }] });
  let r = await get('/api/reverse?lat=30.3&lon=-104.1');
  expect(r.status).toBe(200);
  expect(await r.json()).toMatchObject({ id: 'N42', name: 'Marfa', kind: 'town', cc: 'us' });
  expect(calls.some((u) => u.includes('zoom=5'))).toBe(false);
  // nothing near at all: the state
  photon = ok({ features: [] });
  expect((await (await get('/api/reverse?lat=31&lon=-100')).json()).name).toBe('Texas');
  // open ocean: nothing anywhere
  nominatim = ok({ error: 'Unable to geocode' });
  r = await get('/api/reverse?lat=-40&lon=-130');
  expect(r.status).toBe(200);
  expect(await r.json()).toEqual({});
  // both services down: still a 200 with nothing
  nominatim = fail; photon = fail;
  r = await get('/api/reverse?lat=10&lon=10');
  expect(r.status).toBe(200);
  expect(await r.json()).toEqual({});
});

// ---- two sites, one worker; voice checks ----
import { wavInfo, okCountry, okLang } from '../src/worker.js';
test('hosts: www goes to the bare domain', async () => {
  const assets = { ASSETS: { fetch: async () => new Response('ok') } };
  const r = await worker.fetch(new Request('https://www.befreeall.com/privacy?x=1'), assets, ctx);
  expect(r.status).toBe(301); expect(r.headers.get('location')).toBe('https://befreeall.com/privacy?x=1');
});
test('voices: only real countries and languages, only short plain WAVs that aren’t silence', () => {
  expect(okCountry('us')).toBe(true); expect(okCountry('hk')).toBe(true);
  for (const c of ['zz', 'eu', 'un', 'xa', 'qo', 'USA', '']) expect(okCountry(c)).toBe(false);
  expect(okLang('ur')).toBe(true); expect(okLang('yue')).toBe(true);
  for (const l of ['xx', 'english', '', 'e1']) expect(okLang(l)).toBe(false);
  const make = (secs, amp, rate = 22050) => {
    const n = Math.round(rate * secs), buf = new ArrayBuffer(44 + n * 2), d = new DataView(buf);
    const str = (a, t) => { for (let i = 0; i < 4; i++) d.setUint8(a + i, t.charCodeAt(i)); };
    str(0, 'RIFF'); d.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
    d.setUint32(24, rate, true); d.setUint32(28, rate * 2, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true); str(36, 'data'); d.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) d.setInt16(44 + i * 2, Math.sin(i / 10) * amp, true);
    return buf;
  };
  expect(wavInfo(make(3, 8000))).toEqual({ ms: 3000, rate: 22050 });
  expect(wavInfo(make(3, 0))).toBe(null);       // silence
  expect(wavInfo(make(12, 8000))).toBe(null);   // too long
  expect(wavInfo(make(0.3, 8000))).toBe(null);  // too short
  expect(wavInfo(new TextEncoder().encode('RIFF....WAVEjunk').buffer)).toBe(null);
});
