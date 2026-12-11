// befreeall.com: the live room. Black, the heart (which is the mic), no words. Who's speaking comes over a WebSocket from the
// Room Durable Object. The audio itself needs Cloudflare Realtime (not in the offline preview), so here the heart
// answers "not ready" and the page stays calmly silent.
import { test, expect } from '@playwright/test';

function watch(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  return errors;
}

test('room: all black, the heart in the middle is the mic, no words, nothing scrolls', async ({ page, browserName }) => {
  const errors = watch(page);
  await page.goto('/');
  // no visible words (screen readers still get a name, in .sr and the heart's label)
  expect((await page.evaluate(() => { const b = document.body.cloneNode(true); b.querySelectorAll('.sr, script').forEach((x) => x.remove()); return b.textContent; })).trim()).toBe('');
  const vw = page.viewportSize();
  const heart = page.locator('#room-heart');
  const h = await heart.boundingBox();
  expect(Math.abs(h.x + h.width / 2 - vw.width / 2)).toBeLessThan(2);   // centered
  expect(Math.abs(h.y + h.height / 2 - vw.height / 2)).toBeLessThan(vw.height * 0.1);
  expect(h.width).toBeGreaterThanOrEqual(44); expect(h.height).toBeGreaterThanOrEqual(44);
  expect(await page.locator('#room-mic').count()).toBe(0);              // no separate mic button
  expect(await heart.evaluate((b) => b.tagName)).toBe('BUTTON');        // finger, mouse, pen, keyboard
  await expect(heart).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight + 1 && document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(0, 0, 0)');
  // keyboard reaches it
  // (Safari on a Mac moves to buttons with Option+Tab; plain Tab only visits text fields unless the user turns it on)
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  expect(await page.evaluate(() => document.activeElement?.id)).toBe('room-heart');
  expect(errors).toEqual([]);
});

test('room: the speakers list arrives over the WebSocket; the handshakes wait calmly until Realtime is set up', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/');
  const first = await page.evaluate(() => new Promise((ok, no) => {
    const ws = new WebSocket(`ws://${location.host}/api/room/ws`);
    ws.onmessage = (e) => { ok(JSON.parse(e.data)); ws.close(); };
    ws.onerror = () => no(new Error('ws'));
    setTimeout(() => no(new Error('slow')), 8000);
  }));
  expect(first).toEqual({ t: 'speakers', list: [] });
  const r = await page.evaluate(() => fetch('/api/room/listen', { method: 'POST' }).then((x) => x.json()));
  expect(r).toEqual({ ready: false });
  // a stop for someone who isn't there is fine
  expect(await page.evaluate(() => fetch('/api/room/stop', { method: 'POST', body: '{}' }).then((x) => x.status))).toBe(200);
  // admin sees the room
  const list = await page.evaluate(() => fetch('/api/admin/room', { headers: { authorization: 'Bearer local-admin' } }).then((x) => x.json()));
  expect(list).toEqual([]);
  expect(errors).toEqual([]);
});

test('room: pressing the heart asks for the mic; before Realtime is set up it just shakes, no errors', async ({ playwright, browserName }, info) => {
  test.skip(browserName !== 'chromium' || !info.project.name.endsWith('390'), 'needs Chromium’s fake microphone; once is enough');
  test.setTimeout(60_000);
  const browser = await playwright.chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined, args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, baseURL: 'http://localhost:8787', permissions: ['microphone'], hasTouch: true });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    window.turnstile = { render: (el, o) => { setTimeout(() => o.callback('x'), 10); return 1; }, remove() {} };
    const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    window.__asked = 0;
    navigator.mediaDevices.getUserMedia = (c) => { window.__asked++; return gum(c); };
  });
  const errors = watch(page);
  await page.goto('/');
  await page.tap('#room-heart');                                         // a finger
  await expect(page.locator('#room-heart')).toHaveClass(/no/, { timeout: 15_000 });
  await expect(page.locator('#room-heart')).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => window.__asked)).toBe(1);             // one tap, one ask, never twice
  await page.focus('#room-heart'); await page.keyboard.press('Enter');   // a keyboard
  await expect.poll(() => page.evaluate(() => window.__asked), { timeout: 15_000 }).toBe(2);
  expect(errors).toEqual([]);
  await browser.close();
});

test('room: the heart breathes while anyone is speaking', async ({ page }) => {
  await page.goto('/');
  const heart = page.locator('#room-heart');
  await expect(heart).not.toHaveClass(/live/);
  await page.evaluate(() => document.querySelector('#room-heart').classList.add('live'));
  if (!(await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)))
    expect(await page.evaluate(() => getComputedStyle(document.querySelector('#room-heart picture')).animationName)).toBe('breathe-heart');
});
