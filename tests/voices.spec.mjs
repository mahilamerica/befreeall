// "add your Language!" · "add YOUR Voice": the steps, recording (Chromium's fake microphone), and voices playing
// together when their country's place shows. Local preview only.
import { test, expect } from '@playwright/test';
import { freeVoiceIp } from './setup.mjs';

const tap = async (page, sel) => { const l = page.locator(sel); if (page.viewportSize().width < 1000) await l.tap(); else await l.click(); };
function watch(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/challenges\.cloudflare\.com/.test(m.location()?.url || '')) errors.push('console: ' + m.text()); });
  return errors;
}
// a WAV made in the page: 2s of a soft tone
const upload = (page, { cc, lang }) => page.evaluate(async ({ cc, lang }) => {
  const s = (await (await fetch('/api/session')).json()).session;
  await new Promise((r) => setTimeout(r, 5200)); // a session is good from 5s on
  const RATE = 22050, n = RATE * 2, buf = new ArrayBuffer(44 + n * 2), d = new DataView(buf);
  const str = (a, t) => { for (let i = 0; i < 4; i++) d.setUint8(a + i, t.charCodeAt(i)); };
  str(0, 'RIFF'); d.setUint32(4, 36 + n * 2, true); str(8, 'WAVE'); str(12, 'fmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
  d.setUint32(24, RATE, true); d.setUint32(28, RATE * 2, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true); str(36, 'data'); d.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) d.setInt16(44 + i * 2, Math.sin((i * 2 * Math.PI * 220) / RATE) * 8000, true);
  const fd = new FormData();
  fd.append('meta', JSON.stringify({ cc, lang, device: crypto.randomUUID(), session: s, token: 'x', proof: { mode: 'paint', strokes: 4, points: 300, coverage: 0.75, ms: 4000, tCv: 0.4, vCv: 0.6 } }));
  fd.append('audio', new Blob([buf], { type: 'audio/wav' }), 'v.wav');
  const r = await fetch('/api/voices', { method: 'POST', body: fd });
  return { status: r.status, body: await r.json() };
}, { cc, lang });

test('voice: the two buttons, then language (top five first), country, and the microphone step', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/');
  for (const sel of ['#add-lang', '#add-voice']) {
    const b = await page.locator(sel).boundingBox();
    expect(b.height).toBeGreaterThanOrEqual(44);
    expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(page.viewportSize().width);
  }
  const sound = await page.locator('#sound').boundingBox(), lang = await page.locator('#add-lang').boundingBox();
  expect(lang.x >= sound.x + sound.width || lang.y + lang.height <= sound.y, '♪ and the buttons never overlap').toBe(true);
  await tap(page, '#add-lang');
  await expect(page.locator('#voice')).toHaveAttribute('open', '');
  await expect(page.locator('#voice-title')).toHaveText('add your Language!');
  const top = await page.locator('#vl-list li').evaluateAll((li) => li.slice(0, 5).map((x) => x.textContent));
  ['English', 'Mandarin Chinese', 'Hindi', 'Spanish', 'Arabic'].forEach((n, i) => expect(top[i]).toContain(n));
  await page.locator('#vl').fill('fren');
  await expect(page.locator('#vl-list li').first()).toContainText('French');
  await page.locator('#vl').press('Enter');
  await expect(page.locator('#voice-title')).toHaveText('add YOUR Voice');
  await page.locator('#vc').fill('fran');
  await expect(page.locator('#vc-list li').first()).toContainText('France');
  await page.locator('#vc-list li').first().click();
  await expect(page.locator('#v-chosen')).toContainText('France');
  await expect(page.locator('#v-mic')).toBeVisible();
  expect((await page.locator('#v-mic').boundingBox()).width).toBeGreaterThanOrEqual(44);
  await expect(page.locator('#v-next')).toBeDisabled();
  await page.keyboard.press('Escape');
  // the mic button goes straight back to recording, the choices kept
  await tap(page, '#add-voice');
  await expect(page.locator('#v-chosen')).toContainText('France');
  expect(errors).toEqual([]);
});

test('voice: record with the microphone (fake), listen, then paint the heart', async ({ playwright, browserName }, info) => {
  test.skip(browserName !== 'chromium' || !info.project.name.endsWith('390'), 'needs Chromium’s fake microphone; once is enough');
  const browser = await playwright.chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, baseURL: 'http://localhost:8787', permissions: ['microphone'] });
  const page = await ctx.newPage();
  const errors = watch(page);
  await page.goto('/');
  await page.click('#add-voice');
  await page.locator('#vl').fill('english'); await page.locator('#vl').press('Enter');
  await page.locator('#vc').fill('united states'); await page.locator('#vc').press('Enter');
  await page.click('#v-mic');
  await expect(page.locator('#v-mic')).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(2500);
  await page.click('#v-mic');
  await expect(page.locator('#v-mic')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#v-next')).toBeEnabled();
  await expect(page.locator('#v-play')).toBeVisible();
  // speech to text (the offline preview pretends to hear the first two lines): only that part is kept
  await expect(page.locator('#v-heard')).toContainText('we kept just that');
  const found = await page.evaluate(async () => {
    const { findSlogan } = await import('/voices.js');
    const w = (t) => t.split(' ').map((word, i) => ({ word, start: i, end: i + 0.5 }));
    return [findSlogan(w('hi everyone Be kind, be true. Be silly, be you! bye')), findSlogan(w('hello from austin'))];
  });
  expect(found[0]).toMatchObject({ start: 2, end: 9.5 });
  expect(found[1]).toBe(null);
  await page.click('#v-next');
  await expect(page.locator('#v-paint')).toBeVisible();
  await expect(page.locator('#v-send')).toBeDisabled();
  await page.waitForTimeout(800);   // the heart loads
  await page.locator('#v-paint').focus();
  for (const k of ['ArrowRight', 'ArrowDown', 'ArrowLeft']) { await page.keyboard.press(k); await page.waitForTimeout(250); }
  await page.keyboard.press('f');   // fills the heart
  await expect(page.locator('#v-send')).toBeEnabled();
  expect(errors).toEqual([]);
  await browser.close();
});

test('voices: the server checks every clip, and voices in one country and language play together', async ({ page }, info) => {
  test.skip(!info.project.name.endsWith('390'), 'once per browser is enough');
  const errors = watch(page);
  await page.addInitScript(() => {
    window.started = [];
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when, ...a) { window.started.push(when); return start.call(this, when, ...a); };
  });
  await page.emulateMedia({ reducedMotion: 'reduce' }); // austin straight away
  await page.goto('/');
  freeVoiceIp();
  const bad = await page.evaluate(async () => {
    const fd = new FormData();
    fd.append('meta', JSON.stringify({ cc: 'zz', lang: 'en' }));
    fd.append('audio', new Blob(['not a wav']), 'v.wav');
    return (await fetch('/api/voices', { method: 'POST', body: fd })).status;
  });
  expect(bad).toBe(400);
  errors.length = 0; // (that refusal logs a 400 on purpose)
  const [a, b] = await Promise.all([upload(page, { cc: 'us', lang: 'en' }), upload(page, { cc: 'us', lang: 'en' })]);
  expect([a.status, b.status]).toEqual([200, 200]);
  expect(a.body.status).toBe('ok');
  await page.reload();
  await page.mouse.click(5, 5); // the first tap: sound (on by default) starts
  await expect.poll(() => page.evaluate(() => window.started.length), { timeout: 15_000 }).toBeGreaterThanOrEqual(2);
  const when = await page.evaluate(() => window.started);
  expect(when.filter((t) => t === when[0]).length, 'all at the same moment').toBeGreaterThanOrEqual(2);
  // ♪ off: they stop, and nothing new starts
  await tap(page, '#sound');
  const n = await page.evaluate(() => window.started.length);
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => window.started.length)).toBe(n);
  expect(errors).toEqual([]);
});
