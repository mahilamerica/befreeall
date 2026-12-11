// be free, every interaction. Runs on each project in playwright.config.mjs (Chromium + WebKit × 320/390/1440).
// Any console error or horizontal overflow fails the test.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { freeIp } from './setup.mjs';

const LINES = ['be kind be true', 'be silly be you', 'follow your passion', 'listen to your heart', 'spread love and make art <3'];
const MSG = JSON.parse(readFileSync(new URL('../public/i18n/messages.json', import.meta.url)));
const CODES = Object.keys(MSG).filter((k) => k[0] !== '_');
const NET = /Failed to load resource|ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|network connection was lost|Load failed|Failed to fetch|NetworkError|could not be found|offline/i;

// ---------- helpers ----------
function watch(page, { allowNet = false } = {}) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    // Cloudflare Turnstile's own iframe logs WebKit postMessage/blob notices about itself: third-party, not ours
    if (/^(blob:)?https:\/\/challenges\.cloudflare\.com\//.test(m.location()?.url || '')) return;
    if (allowNet && NET.test(m.text())) return;
    errors.push('console: ' + m.text() + ' @ ' + (m.location()?.url || '?'));
  });
  return errors;
}
async function noOverflow(page, where) {
  const o = await page.evaluate(() => {
    const d = document.documentElement, out = [];
    if (d.scrollWidth > innerWidth + 1) out.push(`page ${d.scrollWidth} > ${innerWidth}`);
    const dlg = document.querySelector('#add');
    if (dlg?.open && dlg.scrollWidth > dlg.clientWidth + 1) out.push(`dialog ${dlg.scrollWidth} > ${dlg.clientWidth}`);
    for (const el of document.querySelectorAll('#add [class], main *')) {
      const r = el.getBoundingClientRect();
      if (r.width && el.checkVisibility?.() !== false && (r.right > innerWidth + 1 || r.left < -1) && !el.closest('.globe-wrap')) out.push(`${el.tagName.toLowerCase()}#${el.id}.${el.className} ${Math.round(r.left)}..${Math.round(r.right)}`);
    }
    return out;
  });
  expect(o, `overflow at ${where}`).toEqual([]);
}
const isPhone = (page) => page.viewportSize().width < 1000;
async function outside(page) {
  await page.context().route(/instagram\.com/, (r) => r.fulfill({ contentType: 'text/html', body: '<title>instagram</title>' }));
}

async function openAdd(page) {
  await page.click('#place');
  await expect(page.locator('#add')).toBeVisible();
  await expect(page.locator('#globe')).toHaveAttribute('width', /\d+/);
  await page.waitForFunction(() => document.querySelector('#globe').width > 0 && !document.querySelector('#hint').textContent.includes('didn’t load'));
}
async function pick(page, q, name) {
  await page.locator('#q').fill(q);
  const first = page.locator('#results li').first();
  await expect(first).toContainText(name);
  await first.click();
  await expect(page.locator('#pick')).toBeVisible();
  await expect(page.locator('#pick-name')).toContainText(name);
}
async function paintHeart(page) {
  const box = await page.locator('#paint').boundingBox();
  let seed = 11; const r = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  for (let s = 0; s < 40 && await page.locator('#add-me').isDisabled(); s++) {
    const row = 0.06 + (s % 16) * 0.055;
    await page.mouse.move(box.x + box.width * (0.08 + r() * 0.2), box.y + box.height * row);
    await page.mouse.down();
    for (let i = 0; i < 12; i++) {
      await page.mouse.move(box.x + box.width * (0.06 + r() * 0.88), box.y + box.height * (row + r() * 0.06), { steps: 2 });
      await page.waitForTimeout(4 + Math.round(r() * 30));
    }
    await page.mouse.up();
    await page.waitForTimeout(40 + Math.round(r() * 120));
  }
  await expect(page.locator('#add-me')).toBeEnabled();
  await expect(page.locator('#paint-done')).toBeVisible();
}
async function hand(page) {
  const b = await page.locator('#globe').boundingBox();
  const H = Math.max(200, Math.floor(b.height));
  return { b, x: b.x + Math.max(200, Math.floor(b.width)) / 2, y: b.y + H - Math.max(56, Math.min(110, H * 0.15)) };
}
async function throwDart(page, how) {
  await expect(page.locator('#hint')).toHaveText('throw it ♥');
  await page.waitForTimeout(900); // the globe flies to the place
  const { x, y } = await hand(page);
  if (how === 'key') { await page.keyboard.press('Space'); return; }
  await page.mouse.move(x, y);
  await page.mouse.down();
  if (how === 'flick') for (let i = 1; i <= 5; i++) { await page.mouse.move(x - i * 5, y - i * 30); await page.waitForTimeout(8); }
  else { await page.mouse.move(x + 90, y - 70, { steps: 25 }); await page.waitForTimeout(300); }
  await page.mouse.up();
}
async function landed(page, place) {
  await expect(page.locator('#hint')).toContainText(`you’re on the map in`);
  await expect(page.locator('#hint')).toContainText(place);
  await expect(page.locator('#hint img.flag')).toHaveCount(1);
}

test.beforeEach(async ({ page }) => { await outside(page); });

// ---------- the main screen ----------
test('intro, still heart, hover and tap open instagram', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/classic');
  await expect(page.locator('.be [aria-hidden] span:not(.w)')).toHaveCount(7);
  await expect.poll(() => page.locator('#place').evaluate((el) => +getComputedStyle(el).opacity), { timeout: 26_000 }).toBe(1);
  await expect(page.locator('#place img')).toHaveCount(0);              // the main row shows no flag
  await expect(page.locator('#flap')).toContainText('Austin');
  // the heart stays still: no pulse, no glow
  await expect(page.locator('#heart .heart-glow')).toHaveCount(0);
  expect(await page.locator('.beatbox').evaluate((b) => b.getAnimations().length)).toBe(0);
  if (!isPhone(page)) { // hover: one lub-dub
    await page.hover('#heart');
    expect(await page.locator('.beatbox').evaluate((b) => b.getAnimations().length)).toBe(1);
    await page.waitForTimeout(700);
    expect(await page.locator('.beatbox').evaluate((b) => b.getAnimations().length)).toBe(0);
    await page.mouse.move(5, 5);
  }
  const pop = page.waitForEvent('popup');
  if (isPhone(page)) await page.tap('#heart'); else await page.click('#heart');
  await expect(page.locator('#heart')).toHaveClass(/beat/);
  const ig = await pop;
  expect(ig.url()).toContain('instagram.com/befree.austin');
  await noOverflow(page, 'main');
  expect(errors).toEqual([]);
});

test('opening: five lines type one after another, then be free, the heart, the place; all on one screen', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/classic');
  // the moment each part first shows (and finishes), measured in the page
  const seen = await page.evaluate(() => new Promise((done) => {
    const op = (el) => +getComputedStyle(el).opacity;
    const chars = (i) => [...document.querySelectorAll('.tw')[i].querySelectorAll('[aria-hidden] span:not(.w)')];
    const parts = {};
    for (let i = 0; i < 5; i++) { parts[`l${i}`] = () => chars(i).some((c) => op(c) > 0.5); parts[`l${i}done`] = () => chars(i).every((c) => op(c) > 0.5); }
    parts.make = () => op(chars(4)[16]) > 0.5; // the "m" of "make": "spread love and " types in the first 0.8s
    Object.assign(parts, {
      befree: () => op(document.querySelector('.be [aria-hidden] span:not(.w)')) > 0.5,
      befreeDone: () => op([...document.querySelectorAll('.be [aria-hidden] span:not(.w)')].at(-1)) > 0.5,
      heart: () => op(document.querySelector('#heart')) > 0.5,
      place: () => op(document.querySelector('#place')) > 0.5,
    });
    const at = {}, t0 = performance.now();
    const f = () => {
      for (const [k, test] of Object.entries(parts)) if (at[k] == null && test()) at[k] = Math.round(performance.now() - t0);
      if (Object.keys(at).length === Object.keys(parts).length || performance.now() - t0 > 28000) done(at); else requestAnimationFrame(f);
    };
    f();
  }));
  const order = ['l0', 'l0done', 'l1', 'l1done', 'l2', 'l2done', 'l3', 'l3done', 'l4', 'make', 'l4done', 'befree', 'befreeDone', 'heart', 'place'];
  for (const k of order) expect(seen[k], k).toBeGreaterThanOrEqual(0);
  for (let i = 1; i < order.length; i++) expect(seen[order[i]], `${order[i - 1]} before ${order[i]}`).toBeGreaterThan(seen[order[i - 1]]);
  // config.js: 1s, 1.5s, 1.6s, 1.6s, then "spread love and" in 0.8s and "make art <3" in 1.2s; a 0.6s soak after each
  const MS = [1000, 1500, 1600, 1600, 2000];
  for (let i = 0; i < 5; i++) {
    const keys = await page.locator('.say').nth(i).locator('[aria-hidden] span:not(.w)').count();
    const span = seen[`l${i}done`] - seen[`l${i}`], want = MS[i] * (keys - 1) / keys; // first key to last key
    expect(span, `line ${i + 1} types over ~${MS[i]}ms`).toBeGreaterThan(want - 300);
    expect(span, `line ${i + 1} types over ~${MS[i]}ms`).toBeLessThan(want + 300);
  }
  // the soak: ~0.6s between one line's last letter and the next line's first
  for (let i = 1; i < 5; i++) {
    expect(seen[`l${i}`] - seen[`l${i - 1}done`], `a soak pause before line ${i + 1}`).toBeGreaterThan(450);
    expect(seen[`l${i}`] - seen[`l${i - 1}done`], `a soak pause before line ${i + 1}`).toBeLessThan(1000);
  }
  expect(seen.make - seen.l4, '"make art <3" starts ~0.8s in').toBeGreaterThan(700);
  expect(seen.make - seen.l4, '"make art <3" starts ~0.8s in').toBeLessThan(1150);
  expect(seen.befreeDone - seen.befree, '"be free" types over ~1s').toBeGreaterThan(600);
  expect(seen.befreeDone - seen.befree, '"be free" types over ~1s').toBeLessThan(1200);
  expect(seen.befree - seen.l4done, 'a soak pause before "be free"').toBeGreaterThan(450);
  expect(seen.befree - seen.l4done, 'a soak pause before "be free"').toBeLessThan(1000);
  expect(seen.heart - seen.befreeDone, 'a soak pause, then the heart fades in (1s)').toBeGreaterThan(600);
  expect(seen.place).toBeGreaterThan(12_800);                        // after the heart's 1s fade at 12.3s
  expect(seen.place).toBeLessThan(15_000);
  // the words: lowercase, no punctuation ("<3" is the one literal), all one size, Times New Roman, bone white
  await expect(page.locator('.says .say [aria-hidden]')).toHaveText(LINES);
  await expect(page.locator('.says .say .sr')).toHaveText(LINES);
  const text = await page.evaluate(() => [...document.querySelectorAll('.say [aria-hidden], .be [aria-hidden]')].map((e) => e.textContent.trim()));
  for (const t of text) expect(t).toMatch(/^[a-z ]+( <3)?$/);
  const looks = await page.evaluate(() => [...document.querySelectorAll('.say, .be')].map((e) => { const c = getComputedStyle(e); return [c.fontSize, c.color, c.fontFamily.includes('Times New Roman')]; }));
  for (const l of looks) expect(l).toEqual([looks[0][0], 'rgb(249, 246, 238)', true]);
  // moonlight: a soft, cool silver-blue glow close round the letters
  for (const sh of await page.evaluate(() => [...document.querySelectorAll('.say, .be')].map((e) => getComputedStyle(e).textShadow))) {
    const [r, g, b] = sh.match(/rgba?\(([^)]+)\)/)[1].split(',').map(Number);
    expect(b, `cool, blue-ish: ${sh}`).toBeGreaterThan(r);
    expect(sh).not.toContain('none');
  }
  // the gold guide light: every typed letter carries a gold copy that lights as it types and fades behind
  const light = await page.locator('.say').first().locator('[aria-hidden] span:not(.w)').first().evaluate((k) => {
    const a = getComputedStyle(k, '::after');
    return [a.content, a.color, a.animationName, a.opacity, getComputedStyle(k).position];
  });
  expect(light).toEqual(['"b"', 'rgb(255, 215, 0)', 'glint', '0', 'relative']);
  const fs = parseFloat(looks[0][0]);
  if (page.viewportSize().width === 320) expect(fs).toBeCloseTo(14.67, 1);  // 11pt on the smallest phone
  else expect(fs).toBeGreaterThan(14.67);                                   // larger on larger screens
  expect(parseFloat(await page.locator('#place').evaluate((e) => getComputedStyle(e).fontSize))).toBeCloseTo(fs, 0);
  // the main row comes last, under the five lines, the place right of the heart
  const row = await page.locator('.row').boundingBox(), last = await page.locator('.says .say').last().boundingBox();
  expect(row.y).toBeGreaterThan(last.y + last.height - 1);
  const h = await page.locator('#heart').boundingBox(), pl = await page.locator('#flap .lns').boundingBox();
  expect(pl.x).toBeGreaterThan(h.x + h.width / 2);
  await expect(page.locator('#flap .lns > .ln')).toHaveText('Austin');
  // one screen: no scrolling either way
  const fit = await page.evaluate(() => [document.documentElement.scrollHeight, innerHeight, document.documentElement.scrollWidth, innerWidth]);
  expect(fit[0]).toBeLessThanOrEqual(fit[1]);
  expect(fit[2]).toBeLessThanOrEqual(fit[3]);
  for (const el of await page.locator('.say, .row').all()) {
    const b = await el.boundingBox();
    expect(b.y).toBeGreaterThanOrEqual(0);
    expect(b.y + b.height).toBeLessThanOrEqual(fit[1]);
  }
  await noOverflow(page, 'opening');
  expect(errors).toEqual([]);
});

test('the place changes every 9s; with only austin it stays', async ({ page }) => {
  const errors = watch(page);
  const austin = { id: 'seed:austin', name: 'Austin', kind: 'city', cc: 'us', lat: 30.27, lon: -97.74, count: 1 };
  let list = [austin];
  await page.route(/\/api\/places$/, (r) => r.fulfill({ json: list }));
  await page.clock.install();
  await page.goto('/classic');
  await page.clock.runFor(20_000);                       // the intro ends (19.4s), places load
  await page.waitForTimeout(300);
  await page.clock.runFor(40_000);
  await expect(page.locator('#flap .lns > .ln')).toHaveText('Austin');
  await expect(page.locator('#pause')).toBeHidden();
  // now with a second place
  list = [austin, { id: 'R2', name: 'Karachi', kind: 'city', cc: 'pk', lat: 24.86, lon: 67, count: 1 }];
  await page.reload();
  await page.clock.runFor(20_000);
  await page.waitForTimeout(300);
  await page.clock.runFor(8_000);                        // 8s in: still austin
  await expect(page.locator('#flap .lns > .ln')).toHaveText('Austin');
  await page.clock.runFor(1_600);                        // 9s: the soft change
  await expect(page.locator('#flap .lns > .ln')).toHaveText('Karachi');
  await expect(page.locator('#flap img')).toHaveCount(0);
  await page.clock.runFor(9_600);
  await expect(page.locator('#flap .lns > .ln')).toHaveText('Austin');
  expect(errors).toEqual([]);
});

test('sound: on from the start, quiet until the first tap; then a soft note per typed letter and a chord with the heart; ♪ turns it off; remembered', async ({ page }) => {
  const errors = watch(page);
  // count what the page asks Web Audio for (made in code: no sound files)
  await page.addInitScript(() => {
    window.audio = { contexts: 0, notes: 0, sines: 0, freqs: [] };
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const Wrapped = class extends AC { constructor(...a) { super(...a); window.audio.contexts++; } };
    const make = AC.prototype.createOscillator;
    AC.prototype.createOscillator = function () {
      const o = make.call(this), start = o.start.bind(o);
      o.start = (...a) => { window.audio.notes++; window.audio.freqs.push(o.frequency.value); return start(...a); };
      return o;
    };
    window.AudioContext = Wrapped;
    if (window.webkitAudioContext) window.webkitAudioContext = Wrapped;
  });
  const audio = () => page.evaluate(() => window.audio);
  await page.goto('/classic');
  const btn = page.locator('#sound');
  await expect(btn).toBeVisible();
  await expect(btn).toHaveText('♪');
  await expect(btn).toHaveAttribute('aria-pressed', 'true');
  const box = await btn.boundingBox();
  expect(box.width).toBeGreaterThanOrEqual(44); expect(box.height).toBeGreaterThanOrEqual(44);
  await page.waitForTimeout(1500);
  expect((await audio()).contexts, 'browsers keep it quiet until the first tap').toBe(0);
  await page.mouse.click(5, 5);
  const n0 = (await audio()).notes;
  await expect.poll(async () => (await audio()).notes, { timeout: 8_000 }).toBeGreaterThan(n0 + 20);
  const PENTA = [261.63, 293.66, 329.63, 392, 440, 523.25, 587.33, 659.25, 783.99, 880];
  const fundamentals = (await audio()).freqs.filter((f) => f >= 250 && f <= 900 && PENTA.some((p) => Math.abs(p - f) < 0.5));
  expect(fundamentals.length).toBeGreaterThan(10);
  await expect.poll(async () => (await audio()).freqs.some((f) => Math.abs(f - 130.81) < 0.5), { timeout: 15_000 }).toBe(true); // the heart's chord
  // off again: no more notes
  if (isPhone(page)) await btn.tap(); else await btn.click();
  await expect(btn).toHaveAttribute('aria-pressed', 'false');
  expect(await page.evaluate(() => localStorage.getItem('befree.sound'))).toBe('0');
  await page.reload();
  await expect(btn).toHaveAttribute('aria-pressed', 'false'); // off stays off
  // remembered: on again, reload, and it waits for the first tap before making a sound
  if (isPhone(page)) await btn.tap(); else await btn.click();
  await page.reload();
  await expect(page.locator('#sound')).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(800);
  expect((await audio()).contexts, 'quiet until the first tap').toBe(0);
  await page.mouse.click(5, 5);
  await expect.poll(async () => (await audio()).notes, { timeout: 8_000 }).toBeGreaterThan(5);
  expect(errors).toEqual([]);
});

test('reduced motion: everything simply shows', async ({ page }) => {
  const errors = watch(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/classic');
  expect(await page.locator('#place').evaluate((el) => +getComputedStyle(el).opacity)).toBe(1);
  for (const el of await page.locator('.say, .be [aria-hidden] span:not(.w), #heart').all()) expect(await el.evaluate((e) => +getComputedStyle(e).opacity)).toBe(1);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  // no gold guide light: every letter's gold copy stays out
  expect(await page.evaluate(() => [...document.querySelectorAll('.tw [aria-hidden] span:not(.w)')].filter((k) => getComputedStyle(k, '::after').opacity !== '0').length)).toBe(0);
  const pop = page.waitForEvent('popup');
  await page.click('#heart');
  await pop;
  await openAdd(page);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  expect(errors).toEqual([]);
});

// ---------- language follows the place ----------
const PLACES = [
  { id: 'seed:austin', name: 'Austin', kind: 'city', cc: 'us', local: 'Austin', region: 'US-TX', lat: 30.27, lon: -97.74, count: 1 },
  { id: 'R2', name: 'Karachi', kind: 'city', cc: 'pk', local: 'کراچی', region: 'PK-SD', lat: 24.86, lon: 67, count: 1 },
  { id: 'R4', name: 'Tokyo', kind: 'city', cc: 'jp', local: '東京都', region: 'JP-13', lat: 35.68, lon: 139.69, count: 1 },
  { id: 'R15', name: 'Varanasi', kind: 'city', cc: 'in', local: 'वाराणसी', region: 'IN-UP', lat: 25.32, lon: 82.97, count: 1 },
];
const strip = (t) => t.replace(/[⁦-⁩]/g, '').trim();
// what's on screen: the six lines, their lang and dir, the faces they use, and whether it all fits one screen
async function onScreen(page) {
  return page.evaluate(() => {
    const says = document.querySelector('.says'), be = document.querySelector('.be');
    const d = document.documentElement;
    const boxes = [...document.querySelectorAll('.say, .row')].map((e) => e.getBoundingClientRect());
    return {
      lang: [says.lang, be.lang], dir: [says.dir, be.dir],
      lines: [...document.querySelectorAll('.say'), be].map((e) => (e.querySelector('.sr') || e).textContent),
      sizes: [...document.querySelectorAll('.say'), be].map((e) => getComputedStyle(e).fontSize),
      family: getComputedStyle(document.querySelector('.say')).fontFamily,
      faces: [...document.fonts].filter((f) => f.status === 'loaded' && f.family.includes('BF ')).map((f) => f.family.replace(/"/g, '')),
      fits: d.scrollHeight <= innerHeight && d.scrollWidth <= innerWidth && boxes.every((b) => b.top >= 0 && b.bottom <= innerHeight && b.left >= -1 && b.right <= innerWidth + 1),
      place: [...document.querySelectorAll('#flap .lns > .ln')].map((e) => [e.textContent, e.lang]),
    };
  });
}

// run the clock until the place shows (its Latin name, the last line)
async function until(page, name) {
  for (let i = 0; i < 40; i++) {
    if ((await page.locator('#flap .lns > .ln').last().textContent()) === name) return;
    await page.clock.runFor(500);
  }
  throw new Error(`${name} never showed`);
}

test('language follows the place: english, urdu (right to left), japanese, hindi', async ({ page }) => {
  const errors = watch(page);
  const fonts = [];
  page.on('request', (r) => { if (/vendor\/noto\//.test(r.url())) fonts.push(r.url().split('/').pop()); });
  await page.route(/\/api\/places$/, (r) => r.fulfill({ json: PLACES }));
  await page.clock.install();
  await page.goto('/classic');
  await page.clock.runFor(20_000);
  await page.waitForTimeout(300);
  // austin: english in Times New Roman, no script font fetched
  let s = await onScreen(page);
  expect(s.lang).toEqual(['en', 'en']);
  expect(s.lines.map(strip)).toEqual(MSG.en.lines);
  expect(s.family).toContain('Times New Roman');
  expect(fonts).toEqual([]);
  const want = [
    ['ur', 'rtl', 'bf-arab.woff2', 'BF arab', [['کراچی', 'ur'], ['Karachi', 'en']]],
    ['ja', 'ltr', 'bf-jpan.woff2', 'BF jpan', [['東京都', 'ja'], ['Tokyo', 'en']]],
    ['hi', 'ltr', 'bf-deva.woff2', 'BF deva', [['वाराणसी', 'hi'], ['Varanasi', 'en']]],
  ];
  // count the soft fades: the lines go out once per change of language
  await page.evaluate(() => { window.fades = 0; new MutationObserver(() => { if (document.querySelector('.says').classList.contains('swap')) window.fades++; }).observe(document.querySelector('.says'), { attributeFilter: ['class'] }); });
  for (const [i, [code, dir, file, face, place]] of want.entries()) {
    await until(page, place[1][0]);
    await page.clock.runFor(600);
    expect(await page.evaluate(() => window.fades), 'one soft fade').toBe(i + 1);
    await expect(page.locator('.says')).not.toHaveClass(/swap/);
    await expect.poll(async () => (await onScreen(page)).faces).toContain(face);
    s = await onScreen(page);
    expect(s.lang).toEqual([MSG[code].tag, MSG[code].tag]);
    expect(s.dir).toEqual([dir, dir]);
    expect(s.lines.map(strip)).toEqual(MSG[code].lines);
    expect(new Set(s.sizes).size, 'every line one size').toBe(1);
    expect(s.place).toEqual(place);                                         // its own name, Latin under it
    expect(s.fits, `${code} fits one screen`).toBe(true);
    expect(fonts).toContain(file);
    await noOverflow(page, code);
  }
  expect(fonts.length, 'only the fonts these places need').toBe(3);
  // right to left: "<3" still reads as a heart, left of the words
  await until(page, 'Austin');
  await page.clock.runFor(9_600);                                          // karachi again: urdu, right to left
  await page.clock.runFor(600);
  const heart = await page.evaluate(() => {
    const line = document.querySelectorAll('.say')[4], h = line.querySelector('.lt3'), t = h.firstChild;
    const x = (i) => { const r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + 1); return r.getBoundingClientRect().x; };
    return [x(0), x(1), line.querySelector('.w:not(.lt3)').getBoundingClientRect().x, getComputedStyle(h).color];
  });
  expect(heart[0], '"<" before "3"').toBeLessThan(heart[1]);
  expect(heart[1], 'the heart left of the words').toBeLessThan(heart[2]);
  expect(heart[3]).toBe('rgb(255, 215, 0)');
  expect(errors).toEqual([]);
});

// the picker: tap a line, type, choose
const picker = (page) => ({
  open: async () => { await page.locator('.say').first().click(); await expect(page.locator('#langs')).toBeVisible(); },
  rows: () => page.locator('#lang-list li').evaluateAll((li) => li.map((l) => l.querySelector('.nat').textContent)),
  choose: async (code) => {
    const m = MSG[code];
    await page.locator('#lq').fill(m.english);
    await page.locator('#lang-list li').filter({ has: page.locator('.nat', { hasText: new RegExp(`^${m.name.replace(/[()]/g, '\\$&')}$`) }) }).first().click();
    await expect(page.locator('#langs')).toBeHidden();
  },
});

test('floating panels: the picker and "add your Home!" float over the site; tap outside or Esc closes; the place glows forest green', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/classic');
  const vw = page.viewportSize().width, vh = page.viewportSize().height;
  const corner = async () => { await page.mouse.click(4, vh - 4); };
  // the language picker: small, see-through, search on top, the top five first and the rest scroll inside
  await picker(page).open();
  const lp = await page.locator('#langs').evaluate((d) => { const r = d.getBoundingClientRect(), c = getComputedStyle(d); return { w: r.width, h: r.height, top: r.top, bg: c.backgroundColor, radius: parseFloat(c.borderTopLeftRadius), q: document.querySelector('#lq').getBoundingClientRect().top - r.top, list: document.querySelector('#lang-list').scrollHeight > document.querySelector('#lang-list').clientHeight }; });
  expect(lp.w).toBeLessThanOrEqual(isPhone(page) ? vw * 0.85 + 1 : 321);
  expect(lp.h).toBeLessThanOrEqual(Math.max(vh * 0.4, 240) + 1);
  expect(lp.top, 'floats: the site shows above it').toBeGreaterThan(8);
  expect(lp.radius).toBeGreaterThan(4);
  expect(lp.bg, 'dark, see-through').toMatch(/rgba\(\d+, \d+, \d+, 0\.\d+\)/);
  expect(lp.q, 'the search box is at the top').toBeLessThan(20);
  expect(lp.list, 'the rest scroll inside').toBe(true);
  await corner();
  await expect(page.locator('#langs')).toBeHidden();
  await picker(page).open();
  await page.keyboard.press('Escape');
  await expect(page.locator('#langs')).toBeHidden();
  // the place: lime letters with a soft forest green glow
  await expect.poll(() => page.locator('#place').evaluate((el) => +getComputedStyle(el).opacity), { timeout: 26_000 }).toBe(1);
  const place = await page.locator('#place').evaluate((el) => [getComputedStyle(el).color, getComputedStyle(el).textShadow]);
  expect(place[0]).toBe('rgb(50, 205, 50)');
  expect(place[1]).toContain('rgb(34, 139, 34)');
  // add your Home!: a centered panel with the globe inside, the black site round it
  await openAdd(page);
  // centered (polled: the first frame of the panel rising in can still be placing it)
  await expect.poll(() => page.locator('#add').evaluate((d) => { const r = d.getBoundingClientRect(); return Math.abs(r.left - (innerWidth - r.right)) < 2 && Math.abs(r.top - (innerHeight - r.bottom)) < 2; })).toBe(true);
  const ap = await page.locator('#add').evaluate((d) => { const r = d.getBoundingClientRect(), g = document.querySelector('#globe').getBoundingClientRect(); return { l: r.left, r: innerWidth - r.right, t: r.top, b: innerHeight - r.bottom, w: r.width, h: r.height, gin: g.left >= r.left - 1 && g.right <= r.right + 1 && g.top >= r.top - 1 && g.bottom <= r.bottom + 1 }; });
  expect(ap.w).toBeLessThanOrEqual(Math.min(vw * 0.9, 720) + 1);
  expect(ap.h).toBeLessThanOrEqual(Math.min(vh * 0.7, 720) + 1);
  expect(ap.gin, 'the globe is inside the panel').toBe(true);
  await noOverflow(page, 'add panel');
  // a drag that starts on the globe and ends outside never closes it
  const g = await page.locator('#globe').boundingBox();
  await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await page.mouse.down(); await page.mouse.move(4, vh - 4, { steps: 4 }); await page.mouse.up();
  await expect(page.locator('#add')).toBeVisible();
  await corner();
  await expect(page.locator('#add')).toBeHidden();
  await openAdd(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('#add')).toBeHidden();
  expect(errors).toEqual([]);
});

test('language picker: a combobox, most spoken first, filters with every letter, ignores accents', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/classic');
  await expect(page.locator('#lang')).toHaveCount(0);                     // the corner menu is gone
  const p = picker(page);
  await p.open();
  const lq = page.locator('#lq');
  await expect(lq).toBeFocused();
  await expect(lq).toHaveAttribute('role', 'combobox');
  await expect(lq).toHaveAttribute('aria-controls', 'lang-list');
  await expect(page.locator('#lang-list')).toHaveAttribute('role', 'listbox');
  await expect(lq).not.toHaveAttribute('placeholder', /./);
  const rows = await p.rows();
  expect(rows.slice(0, 6)).toEqual(['English', '中文', 'हिन्दी', 'español', 'العربية', 'auto (follows the place)']);
  expect(rows.length).toBe(CODES.length + 1);
  // each row: a flag, its own name (in its own language), then English
  const first = page.locator('#lang-list li').nth(1);
  await expect(first.locator('img.flag')).toHaveAttribute('src', 'vendor/flags/cn.svg');
  await expect(first.locator('small')).toHaveText('Mandarin Chinese');
  await expect(first.locator('.nat')).toHaveAttribute('lang', 'zh-Hans');
  await expect(page.locator('#lang-list li.auto img.flag')).toHaveAttribute('src', 'globe-mark.svg');
  for (const li of await page.locator('#lang-list li').all()) expect((await li.boundingBox()).height).toBeGreaterThanOrEqual(44);
  // every letter filters
  let n = rows.length;
  for (const c of 'germ') {
    await lq.press(c);
    const now = (await p.rows()).length;
    expect(now).toBeLessThanOrEqual(n);
    n = now;
  }
  expect(await p.rows()).toEqual(['Deutsch']);
  // English or native names, accents ignored, starts-with first
  for (const [typed, top] of [['espanol', 'español'], ['FRANCAIS', 'français'], ['hin', 'हिन्दी'], ['日本', '日本語'], ['turkce', 'Türkçe'], ['urdu', 'اردو']]) {
    await lq.fill(typed);
    expect((await p.rows())[0], typed).toBe(top);
  }
  await lq.fill('zzzz');
  expect(await p.rows()).toEqual([]);
  // keyboard: arrows move the active option, enter chooses
  await lq.fill('');
  await lq.press('ArrowDown'); await lq.press('ArrowDown');
  await expect(lq).toHaveAttribute('aria-activedescendant', 'lg-2');
  await expect(page.locator('#lg-2')).toHaveAttribute('aria-selected', 'true');
  await lq.press('Enter');
  await expect(page.locator('#langs')).toBeHidden();
  await expect(page.locator('.says')).toHaveAttribute('lang', 'hi');
  expect(await page.evaluate(() => localStorage.getItem('befree.lang'))).toBe('hi');
  // escape closes without changing anything; the keyboard button opens it too
  await page.locator('#lang-open').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#langs')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#langs')).toBeHidden();
  await expect(page.locator('.says')).toHaveAttribute('lang', 'hi');
  await noOverflow(page, 'picker');
  expect(errors).toEqual([]);
});

test('choosing a language replays the typewriter intro in it; auto follows the place again', async ({ page }) => {
  const errors = watch(page);
  await page.route(/\/api\/places$/, (r) => r.fulfill({ json: PLACES }));
  await page.goto('/classic');
  await expect.poll(() => page.locator('#place').evaluate((el) => +getComputedStyle(el).opacity), { timeout: 26_000 }).toBe(1);
  const p = picker(page);
  await p.open();
  await p.choose('ja');
  // typing again from the first key: the first line types over ~3s, the last waits its turn
  const keys = (i) => page.locator('.say').nth(i).locator('[aria-hidden] span:not(.w)').evaluateAll((k) => k.map((x) => +getComputedStyle(x).opacity));
  await expect(page.locator('.say').first()).toHaveClass(/tw/);
  await expect(page.locator('.say .sr').first()).toHaveText(MSG.ja.lines[0]);
  expect((await keys(4)).every((o) => o === 0)).toBe(true);
  expect((await keys(0)).at(-1)).toBe(0);
  await expect.poll(async () => (await keys(0)).every((o) => o === 1), { timeout: 5_000 }).toBe(true);
  expect((await keys(4)).every((o) => o === 0)).toBe(true);
  await expect(page.locator('.says')).toHaveAttribute('lang', 'ja');
  // pinned: it stays through place changes and across visits (the intro types in it)
  await page.reload();
  await expect(page.locator('.say .sr').first()).toHaveText(MSG.ja.lines[0]);
  await expect(page.locator('.say').first()).toHaveClass(/tw/);
  // auto: back to the place's language (austin: english), typed again
  await p.open();
  await expect(page.locator('#lang-list li.on .nat')).toHaveText('日本語');
  await page.locator('#lang-list li.auto').click();
  await expect(page.locator('.says')).toHaveAttribute('lang', 'en');
  await expect(page.locator('.say .sr').first()).toHaveText('be kind be true');
  expect(await page.evaluate(() => localStorage.getItem('befree.lang'))).toBeNull();
  expect(errors).toEqual([]);
});

test('gold touch: a shimmer runs through a word; the <3 is always gold', async ({ page }) => {
  const errors = watch(page);
  await page.goto('/classic');
  const word = page.locator('.says .say').first().locator('.w').nth(1);   // "kind"
  await expect.poll(() => word.evaluate((w) => +getComputedStyle(w.querySelector('span')).opacity)).toBe(1);
  if (isPhone(page)) await word.tap({ noWaitAfter: true }).catch(() => {}); else await word.hover();
  await expect(word).toHaveClass(/gold/);
  const look = await word.evaluate((w) => { const c = getComputedStyle(w); return { img: c.backgroundImage, clip: c.backgroundClip || c.webkitBackgroundClip, fill: c.webkitTextFillColor, anims: w.getAnimations().map((a) => a.animationName) }; });
  expect(look.img).toContain('gradient');
  expect(look.img).toContain('rgb(255, 215, 0)');
  expect(look.clip).toBe('text');
  expect(look.anims).toContain('shimmer');
  await expect(word).not.toHaveClass(/gold/, { timeout: 3_000 });          // one pass, then back to bone white
  if (isPhone(page)) await page.keyboard.press('Escape');
  const h = page.locator('.lt3');
  await expect(h).toHaveCount(1);
  expect(await h.evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e).textShadow !== 'none'])).toEqual(['rgb(255, 215, 0)', true]);
  // reduced motion: the gold simply shows, still
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await page.locator('#langs').evaluate((d) => d.close());
  const w2 = page.locator('.says .say').first().locator('.w').nth(1);
  await w2.dispatchEvent('pointerdown');
  await expect(w2).toHaveClass(/gold/);
  expect(await w2.evaluate((w) => [getComputedStyle(w).color, w.getAnimations().length])).toEqual(['rgb(255, 215, 0)', 0]);
  expect(errors).toEqual([]);
});

test(`all ${CODES.length} languages fit on one screen`, async ({ page }) => {
  const errors = watch(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/classic');
  const p = picker(page);
  const bad = [];
  for (const code of CODES) {
    await p.open();
    await p.choose(code);
    const s = await onScreen(page);
    if (!s.fits || s.lines.map(strip).join('|') !== MSG[code].lines.join('|') || s.lang[0] !== MSG[code].tag) bad.push(code);
  }
  expect(bad).toEqual([]);
  await noOverflow(page, 'every language');
  expect(errors).toEqual([]);
});

// ---------- add your home ----------
test('search takes letters only, in any language', async ({ page, request }) => {
  const errors = watch(page);
  await page.goto('/classic');
  await openAdd(page);
  const q = page.locator('#q');
  await q.click();
  await page.keyboard.type('Kar4ach!i#');
  await expect(q).toHaveValue('Karachi');
  await expect(page.locator('#results li').first()).toContainText('Karachi');
  await expect(page.locator('#results li img.flag').first()).toHaveAttribute('src', 'vendor/flags/pk.svg');
  await q.fill('');
  await page.keyboard.insertText('Saint-Denis 93!$');
  await expect(q).toHaveValue('Saint-Denis ');
  await expect(page.locator('#results li img.flag').first()).toHaveAttribute('src', 'vendor/flags/fr.svg');
  await q.fill('');
  await page.keyboard.insertText("N'Djamena");
  await expect(q).toHaveValue("N'Djamena");
  await expect(page.locator('#results li img.flag').first()).toHaveAttribute('src', 'vendor/flags/td.svg');
  await q.fill('');
  await page.keyboard.insertText('東京 2024 €');
  await expect(q).toHaveValue('東京  ');
  await q.fill('hong');
  await expect(page.locator('#results li img.flag').first()).toHaveAttribute('src', 'vendor/flags/hk.svg');
  await q.fill('antarc');
  await expect(page.locator('#results li img.flag').first()).toHaveAttribute('src', 'globe-mark.svg');
  // the server refuses the same
  for (const bad of ['kar1', 'a$b', '<script>', 'x'.repeat(81)]) {
    const r = await request.get('/api/search?q=' + encodeURIComponent(bad));
    expect(r.status(), bad).toBe(400);
  }
  expect((await request.get('/api/search?q=' + encodeURIComponent("n'dj"))).status()).toBe(200);
  await noOverflow(page, 'search');
  expect(errors).toEqual([]);
});

test('globe: drag, zoom, tap a place', async ({ page }) => {
  const errors = watch(page);
  await page.route(/\/api\/pins$/, (r) => r.fulfill({ json: [] })); // no beating hearts, so a still globe is a still canvas
  await page.goto('/classic');
  await openAdd(page);
  const g = page.locator('#globe');
  // how many pixels clearly moved since the last look. the water shimmers on its own (and shows faintly through the
  // coastlines' soft edges), so only big changes in solid pixels count
  const shot = () => g.evaluate((c) => {
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, p = window.lastShot;
    let moved = 0;
    if (p && p.length === d.length) for (let i = 0; i < d.length; i += 4) if ((d[i + 3] === 255 || p[i + 3] === 255) && Math.abs(d[i] - p[i]) + Math.abs(d[i + 1] - p[i + 1]) + Math.abs(d[i + 2] - p[i + 2]) > 90) moved++;
    window.lastShot = d;
    return moved;
  });
  const b = await g.boundingBox();
  const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
  // drag: it turns, then stays where you left it
  await page.mouse.move(cx, cy); await page.mouse.down();
  await page.mouse.move(cx + 80, cy + 20, { steps: 8 }); await page.waitForTimeout(150); await page.mouse.up();
  await page.waitForTimeout(400);
  await shot(); await page.waitForTimeout(300);
  expect(await shot(), 'still after a drag').toBeLessThan(25);
  // zoom: wheel on desktop, pinch on phones
  if (isPhone(page)) {
    await g.evaluate((c) => {
      const r = c.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      const ev = (type, id, dx) => c.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x + dx, clientY: y, bubbles: true, isPrimary: id === 11 }));
      ev('pointerdown', 11, -20); ev('pointerdown', 12, 20);
      for (let i = 1; i <= 8; i++) { ev('pointermove', 11, -20 - i * 8); ev('pointermove', 12, 20 + i * 8); }
      ev('pointerup', 11, -84); ev('pointerup', 12, 84);
    });
  } else {
    await page.mouse.move(cx, cy);
    for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, -200); await page.waitForTimeout(60); }
  }
  await page.waitForTimeout(900);
  expect(await shot(), 'zoomed').toBeGreaterThan(500);
  // tap: the nearest place, with its flag
  await page.mouse.click(cx, cy);
  await expect(page.locator('#pick')).toBeVisible();
  await expect(page.locator('#pick-name img.flag')).toHaveCount(1);
  await noOverflow(page, 'globe tap');
  await page.click('#pick-no');
  await expect(page.locator('#pick')).toBeHidden();
  expect(errors).toEqual([]);
});

test('add: paint the heart, flick the dart, tap your heart pin, close and reopen', async ({ page }) => {
  freeIp();
  const errors = watch(page);
  await page.goto('/classic');
  await openAdd(page);
  await pick(page, 'kar', 'Karachi');
  await page.fill('#nm', "o'neil");
  await page.click('#next');
  await expect(page.locator('#prove-title')).toHaveText('are you human? prove it ♥');
  await noOverflow(page, 'prove');
  await paintHeart(page);
  await page.waitForTimeout(3500); // the session must be at least 5s old
  await page.click('#add-me');
  await throwDart(page, 'flick');
  await landed(page, 'Karachi');
  await page.waitForTimeout(800);
  // your heart pin sits on the place, in the middle of the globe
  const { b } = await hand(page);
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2 - 7);
  await expect(page.locator('#card')).toBeVisible();
  await expect(page.locator('#card-name img.flag')).toHaveAttribute('src', 'vendor/flags/pk.svg');
  await expect(page.locator('#card-name')).toHaveText('Karachi');
  await expect(page.locator('#card-names li').first()).toHaveText("o'neil");
  await expect(page.locator('#card-names li').first()).toHaveClass(/picked/);
  await noOverflow(page, 'card');
  await page.click('#card-close');
  await page.click('#close');
  await expect(page.locator('#add')).toBeHidden();
  await openAdd(page);
  await expect(page.locator('#hint')).toContainText('already on the map in');
  await expect(page.locator('#hint img.flag')).toHaveAttribute('src', 'vendor/flags/pk.svg');
  expect(errors).toEqual([]);
});

test('add: no name, drag and let go', async ({ page }) => {
  freeIp();
  const errors = watch(page);
  await page.goto('/classic');
  await openAdd(page);
  await pick(page, 'tok', 'Tokyo');
  await page.click('#next');
  await paintHeart(page);
  await page.waitForTimeout(3500);
  await page.click('#add-me');
  await throwDart(page, 'drag');
  await landed(page, 'Tokyo');
  await noOverflow(page, 'landed');
  expect(errors).toEqual([]);
});

test('add: keyboard only, paint with keys, throw with space', async ({ page }) => {
  freeIp();
  const errors = watch(page);
  await page.goto('/classic');
  await openAdd(page);
  await page.focus('#q');
  await page.keyboard.type('lond');
  await expect(page.locator('#results li').first()).toContainText('London');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.locator('#pick')).toBeVisible();
  await page.focus('#nm');
  await page.keyboard.type('kit');
  await page.keyboard.press('Enter');
  await expect(page.locator('#prove')).toBeVisible();
  await page.focus('#paint');
  for (const k of ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowDown', 'ArrowRight']) { await page.keyboard.press(k); await page.waitForTimeout(250); }
  await page.waitForTimeout(800);
  await page.keyboard.press('f');
  await expect(page.locator('#add-me')).toBeEnabled();
  await expect(page.locator('#add-me')).toBeFocused();
  await page.waitForTimeout(3000);
  await page.keyboard.press('Enter');
  await throwDart(page, 'key');
  await landed(page, 'London');
  expect(errors).toEqual([]);
});

test('drawing the heart is the only check: no smile, no camera, no MediaPipe', async ({ page, request }) => {
  const errors = watch(page);
  const asked = [];
  page.on('request', (r) => asked.push(r.url()));
  await page.goto('/classic');
  await openAdd(page);
  await pick(page, 'hou', 'Houston');
  await page.click('#next');
  await expect(page.locator('#paint-wrap')).toBeVisible();
  await expect(page.locator('#prove')).not.toContainText(/smile/i);
  await expect(page.locator('#mode, #cam, #smile-view, #cam-note, #meter, video')).toHaveCount(0);
  expect(asked.filter((u) => /smile|mediapipe|wasm|tflite|task/i.test(u))).toEqual([]);
  for (const f of ['/smile.js', '/vendor/mediapipe/vision_bundle.mjs']) expect((await request.get(f)).status(), f).toBe(404);
  const src = await (await request.get('/app.js')).text();
  expect(src).not.toMatch(/smile|getUserMedia|mediapipe/i);
  // the content security policy: this site, plus only Cloudflare Turnstile
  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain('script-src \'self\' https://challenges.cloudflare.com');
  expect(csp).toContain('frame-src https://challenges.cloudflare.com');
  expect(csp).not.toMatch(/google|mediapipe|jsdelivr/);
  // google: "be free", no "movement"
  await expect(page).toHaveTitle('be free');
  expect(await page.locator('meta[name=description]').getAttribute('content')).toBe('be kind be true be silly be you');
  expect(await page.locator('meta[property="og:description"]').getAttribute('content')).toBe('be kind be true be silly be you');
  expect(await page.content()).not.toMatch(/movement/i);
  expect(errors).toEqual([]);
});

test('search resting: an empty list and a quiet note, the globe still works', async ({ page }) => {
  const errors = watch(page, { allowNet: true });
  let mode = 'resting';
  await page.route(/\/api\/search/, (r) => (mode === 'resting' ? r.fulfill({ json: [], headers: { 'x-search': 'resting' } }) : mode === 'down' ? r.abort() : r.continue()));
  await page.goto('/classic');
  await openAdd(page);
  await expect(page.locator('#q')).toHaveValue('');
  await expect(page.locator('#q')).not.toHaveAttribute('placeholder', /./);
  await page.locator('#q').fill('karachi');
  await expect(page.locator('#hint')).toHaveText('search is resting, tap the globe instead');
  await expect(page.locator('#results li')).toHaveCount(0);
  mode = 'down';
  await page.locator('#q').fill('karach');
  await expect(page.locator('#hint')).toHaveText('search is resting, tap the globe instead');
  mode = 'ok';
  await page.locator('#q').fill('karachi');
  await expect(page.locator('#results li').first()).toContainText('Karachi');
  await expect(page.locator('#hint')).toHaveText('');
  // (open ocean returning a 200 with nothing is checked against the Worker itself in worker.spec.mjs)
  expect(errors).toEqual([]);
});

test('globe: bone white land, black borders, deep pixel water that shimmers', async ({ page }) => {
  const errors = watch(page);
  await page.route(/\/api\/pins$/, (r) => r.fulfill({ json: [] }));
  await page.goto('/classic');
  await openAdd(page);
  await page.waitForTimeout(800);
  const sample = () => page.locator('#globe').evaluate((c) => {
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    const NAMES = ['#061d36', '#08233f', '#0b2a49', '#0f3153', '#13385d', '#184068'];
    const BLUES = NAMES.map((h) => [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16)));
    // see-through water comes back within a unit or two of its colour (alpha rounding): snap it to the nearest blue
    const near = (i) => BLUES.findIndex((b) => Math.abs(d[i] - b[0]) + Math.abs(d[i + 1] - b[1]) + Math.abs(d[i + 2] - b[2]) <= 6);
    const hex = (i) => { const k = d[i + 3] < 255 ? near(i) : -1; return k >= 0 ? NAMES[k] : '#' + [d[i], d[i + 1], d[i + 2]].map((v) => v.toString(16).padStart(2, '0')).join(''); };
    const count = {}, water = new Int8Array(d.length / 4).fill(-1);
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      const h = d[i + 3] === 255 && d[i] < 40 && d[i + 1] < 40 && d[i + 2] < 40 ? 'black' : hex(i);
      count[h] = (count[h] || 0) + 1;
      water[i / 4] = NAMES.indexOf(hex(i));
    }
    let alpha = 255;
    for (let i = 0; i < d.length; i += 4) if (near(i) >= 0 && d[i + 3] > 200) { alpha = d[i + 3]; break; }
    // the shimmer: where it's water now and in the first look, the share of squares that changed colour
    let both = 0, changed = 0;
    const first = (window.firstWater ??= water);
    for (let i = 0; i < water.length; i++) if (d[i * 4 + 3] && first[i] >= 0 && water[i] >= 0) { both++; if (first[i] !== water[i]) changed++; }
    return { count, alpha, shimmer: both > 1000 ? changed / both : 0, names: NAMES };
  });
  const a = await sample();
  const total = Object.values(a.count).reduce((x, y) => x + y, 0);
  expect(a.count['#f9f6ee'] / total, 'bone white land').toBeGreaterThan(0.05);
  expect(a.count.black, 'black borders').toBeGreaterThan(50);
  // five or six deep, natural blues, none of them bright
  expect(a.names.filter((b) => a.count[b] / total > 0.005).length, 'deep blues on show').toBeGreaterThanOrEqual(5);
  for (const old of ['#2b4fd8', '#3f76e4', '#5a8cf0']) expect(a.count[old] || 0, `the old cartoon blue ${old} is gone`).toBe(0);
  expect(a.alpha, 'the water is a little see-through').toBeLessThan(255);
  expect(a.count['#cdc6ad'] || 0, 'the old land colour is gone').toBe(0);
  // the shimmer steps on (every 420ms), slow and subtle: where it's water both times, some squares change shade
  await expect.poll(async () => (await sample()).shimmer, { timeout: 10_000 }).toBeGreaterThan(0.02);
  expect(errors).toEqual([]);
});

test('slow network: everything still arrives', async ({ page }) => {
  const errors = watch(page);
  await page.route(/\/(api|data|vendor)\//, async (r) => { await new Promise((ok) => setTimeout(ok, 1200)); await r.continue(); });
  await page.goto('/classic');
  await openAdd(page);
  await page.locator('#q').fill('mar');
  await expect(page.locator('#results li').first()).toContainText('Marfa', { timeout: 30_000 });
  await page.locator('#results li').first().click();
  await expect(page.locator('#pick-name img.flag')).toHaveAttribute('src', 'vendor/flags/us.svg');
  await noOverflow(page, 'slow');
  expect(errors).toEqual([]);
});

test('offline: says so kindly, then works again', async ({ page, context }) => {
  const errors = watch(page, { allowNet: true });
  await page.goto('/classic');
  await context.setOffline(true);
  await page.click('#place');
  await expect(page.locator('#hint')).toContainText('didn’t load', { timeout: 30_000 });
  await page.locator('#q').fill('kar');
  await page.waitForTimeout(800);
  await expect(page.locator('#results li')).toHaveCount(0);
  await noOverflow(page, 'offline');
  await context.setOffline(false);
  await page.click('#close');
  await openAdd(page);
  await pick(page, 'kar', 'Karachi');
  expect(errors).toEqual([]);
});
