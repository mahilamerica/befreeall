// Every interaction at 320, 390 and 1440 wide, in Chromium and WebKit, against the local preview only
// (`npm run dev`: mock places, local database). Never points at the live site.
import { defineConfig } from '@playwright/test';

const sizes = { 320: { width: 320, height: 640 }, 390: { width: 390, height: 844 }, 1440: { width: 1440, height: 900 } };
const phone = (w) => w < 1000;

export default defineConfig({
  testDir: 'tests',
  timeout: 120_000,
  expect: { timeout: 20_000 },
  retries: 0,
  workers: 3,
  reporter: [['list']],
  globalSetup: './tests/setup.mjs',
  globalTeardown: './tests/setup.mjs',
  use: { baseURL: 'http://localhost:8787', trace: 'retain-on-failure' },
  webServer: { command: 'npm run dev', url: 'http://localhost:8787', reuseExistingServer: true, timeout: 60_000 },
  projects: ['chromium', 'webkit'].flatMap((browserName) =>
    Object.entries(sizes).map(([w, viewport]) => ({
      name: `${browserName}-${w}`,
      use: { browserName, viewport, hasTouch: phone(+w), isMobile: phone(+w), deviceScaleFactor: phone(+w) ? 2 : 1 },
    }))),
});
