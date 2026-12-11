// `npm run dev` works offline: the same wrangler.jsonc without the Workers AI binding (it only runs on Cloudflare,
// and needs a login). The offline preview pretends to hear "be kind be true be silly be you" (worker.js MOCK).
import { readFileSync, writeFileSync } from 'node:fs';
const src = readFileSync('wrangler.jsonc', 'utf8').split('\n').filter((l) => !/^\s*"ai"\s*:/.test(l)).join('\n');
writeFileSync('wrangler.dev.jsonc', '// made by scripts/dev-config.mjs from wrangler.jsonc. edit that one, not this.\n' + src);
