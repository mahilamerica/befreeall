// Clears test rows from the LOCAL database (.wrangler/state) before and after a run. Never the live one.
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const DIR = '.wrangler/state/v3/d1/miniflare-D1DatabaseObject';
export function localDb() {
  for (const f of readdirSync(DIR)) {
    if (!f.endsWith('.sqlite') || f === 'metadata.sqlite') continue;
    const file = join(DIR, f);
    try { if (sql(file, "SELECT COUNT(*) FROM pragma_table_info('places') WHERE name = 'cc'").trim() === '1') return file; } catch { /* not ours */ }
  }
  throw new Error('no local database: run npm run db:local');
}
export function sql(file, q) {
  if (!file.includes('.wrangler/state/')) throw new Error('local database only');
  return execFileSync('sqlite3', ['-cmd', '.timeout 8000', file, q], { encoding: 'utf8' });
}
// people added by earlier tests stop counting toward this connection's five-add limit (their rows stay)
export const freeIp = () => sql(localDb(), "UPDATE people SET ip = 'done-' || id WHERE ip NOT LIKE 'done-%'");
// voices added by earlier tests stop counting toward this connection's three-voice limit
export const freeVoiceIp = () => sql(localDb(), "UPDATE voices SET ip = 'done-' || id WHERE ip NOT LIKE 'done-%'");
export default async function clean() {
  sql(localDb(), "DELETE FROM voices; DELETE FROM people; DELETE FROM used; DELETE FROM places WHERE id != 'seed:austin'; UPDATE places SET count = 1;");
}
