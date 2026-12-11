// The mic: 9 seconds, any language, no instructions; then it's on the site. Voices play together when their country
// shows, their words softly under the row. Local preview only.
import { test, expect } from '@playwright/test';
import { freeVoiceIp } from './setup.mjs';

const tap = async (page, sel) => { const l = page.locator(sel); if (page.viewportSize().width < 1000) await l.tap(); else await l.click(); };
function watch(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/challenges\.cloudflare\.com/.test(m.location()?.url || '')) errors.push('console: ' + m.text()); });
  return errors;
}
// the person check, stood in for (the real one loads from Cloudflare)
const fakeTurnstile = () => { window.turnstile = { render: (el, o) => { setTimeout(() => o.callback('x'), 10); return 1; }, remove() {} }; };
// a WAV made in the page: 2s of a soft tone, posted the way the mic does
const upload = (page) => page.evaluate(async () => {
  const s = (await (await fetch('/api/session')).json()).session;
  await new Promise((r) => setTimeout(r, 5200)); // a session is good from 5s on
  const RATE = 22050, n = RATE * 2, buf = new ArrayBuffer(44 + n * 2), d = new DataView(buf);
  const str = (a, t) => { for (let i = 0; i < 4; i++) d.setUint8(a + i, t.charCodeAt(i)); };
  str(0, 'RIFF'); d.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
  d.setUint32(24, RATE, true); d.setUint32(28, RATE * 2, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true); str(36, 'data'); d.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) d.setInt16(44 + i * 2, Math.sin((i * 2 * Math.PI * 220) / RATE) * 8000, true);
  const fd = new FormData();
  fd.append('meta', JSON.stringify({ device: crypto.randomUUID(), session: s, token: 'x' }));
  fd.append('audio', new Blob([buf], { type: 'audio/wav' }), 'v.wav');
  const r = await fetch('/api/voices', { method: 'POST', body: fd });
  return { status: r.status, body: await r.json() };
});

test('mic: just the icon, no words, a 44px target that never covers ♪', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/classic');
  const mic = page.locator('#mic');
  await expect(mic).toBeVisible();
  expect((await mic.innerText()).trim()).toBe('');
  const b = await mic.boundingBox(), s = await page.locator('#sound').boundingBox();
  expect(b.width).toBeGreaterThanOrEqual(44); expect(b.height).toBeGreaterThanOrEqual(44);
  expect(b.x >= s.x + s.width).toBe(true);
  await expect(page.locator('#voice')).toHaveCount(0); // no steps, no picking
  expect(errors).toEqual([]);
});

test('mic: press, 9 seconds always (tapping mutes, the clock keeps going), then it’s on the site', async ({ playwright, browserName }, info) => {
  test.skip(browserName !== 'chromium' || !info.project.name.endsWith('390'), 'needs Chromium’s fake microphone; once is enough');
  test.setTimeout(60_000);
  freeVoiceIp();
  const browser = await playwright.chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, baseURL: 'http://localhost:8787', permissions: ['microphone'] });
  const page = await ctx.newPage();
  await page.addInitScript(fakeTurnstile);
  const errors = watch(page);
  await page.goto('/classic');
  const posted = page.waitForRequest((r) => r.url().endsWith('/api/voices') && r.method() === 'POST', { timeout: 20_000 });
  const t0 = Date.now();
  await page.click('#mic');
  await expect(page.locator('#mic')).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(2000);
  await page.click('#mic');                                   // mute
  await expect(page.locator('#mic')).toHaveClass(/muted/);
  await expect(page.locator('#mic')).toHaveAttribute('aria-pressed', 'true'); // still recording
  await expect(page.locator('#mic')).toHaveAttribute('aria-pressed', 'false', { timeout: 12_000 });
  expect(Date.now() - t0).toBeGreaterThanOrEqual(8500);       // the full 9 seconds
  const req = await posted;
  const res = await req.response();
  expect(res.status()).toBe(200);
  const v = await res.json();
  expect(v).toMatchObject({ cc: 'us', lang: 'en', text: 'hello world', status: 'ok' }); // heard, no picking
  await expect(page.locator('#mic')).toHaveClass(/sent/);
  expect(errors).toEqual([]);
  await browser.close();
});

test('stage: a new voice plays once, live, for everyone here (several together, with their words), then never again; the welcome first', async ({ page }, info) => {
  test.skip(!info.project.name.endsWith('390'), 'once per browser is enough');
  test.setTimeout(90_000);
  const errors = watch(page);
  await page.addInitScript(() => {
    window.started = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when, ...a) { window.started.push(when); return start.call(this, when, ...a); };
  });
  await page.goto('/classic');
  freeVoiceIp();
  const bad = await page.evaluate(async () => {
    const fd = new FormData();
    fd.append('meta', JSON.stringify({ device: crypto.randomUUID() }));
    fd.append('audio', new Blob(['not a wav']), 'v.wav');
    return (await fetch('/api/voices', { method: 'POST', body: fd })).status;
  });
  expect(bad).toBe(400);
  errors.length = 0; // (that refusal logs a 400 on purpose)
  // the welcome (set in /admin) opens the site, alone
  const w = await upload(page);
  expect(w.status).toBe(200);
  const f = await page.evaluate((id) => fetch(`/api/admin/voices/${id}/feature`, { method: 'POST', headers: { authorization: 'Bearer local-admin' } }).then((r) => r.json()), w.body.id);
  expect(f.featured).toBe(true);
  await page.reload();
  await expect(page.locator('#welcome')).toBeVisible();
  await page.mouse.click(5, 5); // the first tap: sound (on by default) starts
  await expect.poll(() => page.evaluate(() => window.started.length), { timeout: 5_000 }).toBe(1);
  await expect(page.locator('#said')).toContainText('hello world');
  await page.waitForTimeout(2500); // (the welcome is 2s)
  // two people speak: everyone here hears them, together, live
  const [a, b] = await Promise.all([upload(page), upload(page)]);
  expect([a.status, b.status]).toEqual([200, 200]);
  await expect.poll(() => page.evaluate(() => window.started.length), { timeout: 10_000 }).toBeGreaterThanOrEqual(3);
  const when = (await page.evaluate(() => window.started)).slice(1);
  expect(when.filter((t) => t === when[0]).length, 'at the same moment').toBeGreaterThanOrEqual(2);
  // never again: wait, then come back: only the welcome plays
  await page.waitForTimeout(9000);
  const n = await page.evaluate(() => window.started.length);
  expect(n).toBe(3);
  await page.reload();
  await page.mouse.click(5, 5);
  await page.waitForTimeout(6000);
  expect(await page.evaluate(() => window.started.length)).toBe(1); // the welcome, nothing else
  // the welcome's own toggle
  await tap(page, '#welcome');
  await expect(page.locator('#welcome')).toHaveAttribute('aria-pressed', 'false');
  expect(errors).toEqual([]);
});
