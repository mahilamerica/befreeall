// Voice clips (the old /classic mic) are off on befreeall.com: the live room stores no audio, so there is no R2
// bucket. Without it the worker answers every /api/voices call "off" and /classic hides its mic and stops polling.
// (The clip tests themselves are in git history before this change; they come back with the bucket.)
import { test, expect } from '@playwright/test';

function watch(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/challenges\.cloudflare\.com/.test(m.location()?.url || '')) errors.push('console: ' + m.text()); });
  return errors;
}

test('voices off: /classic shows no mic, keeps ♪, and stops asking for voices, with no errors', async ({ page }) => {
  const errors = watch(page);
  const asked = [];
  page.on('request', (r) => { if (/\/api\/voices/.test(r.url())) asked.push(r.url()); });
  await page.goto('/classic');
  await expect(page.locator('#sound')).toBeVisible();
  await expect(page.locator('#mic')).toBeHidden();
  await expect(page.locator('#welcome')).toBeHidden();
  await page.waitForTimeout(5000);                    // (the stage polled every 4s when voices were on)
  const n = asked.length;
  await page.waitForTimeout(5000);
  expect(asked.length).toBe(n);                       // no more polling
  expect(errors).toEqual([]);
});

test('voices off: the API says so, takes nothing and serves nothing', async ({ request }, info) => {
  test.skip(!info.project.name.endsWith('390'), 'once per browser is enough');
  const list = await request.get('/api/voices');
  expect(list.status()).toBe(200);
  expect(list.headers()['x-voices']).toBe('off');
  expect(await list.json()).toEqual([]);
  const live = await request.get('/api/voices/live?after=0');
  expect(live.headers()['x-voices']).toBe('off');
  expect(await live.json()).toEqual({ last: 0, voices: [] });
  const add = await request.post('/api/voices', { multipart: { meta: '{}', audio: { name: 'v.wav', mimeType: 'audio/wav', buffer: Buffer.from('RIFF') } } });
  expect(add.status()).toBe(410);
  expect((await request.get('/api/voices/1')).status()).toBe(404);
});
