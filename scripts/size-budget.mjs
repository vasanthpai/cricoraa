/* eslint-disable no-console -- command-line tool: printing is its output */
// Fails when the app's downloads grow past their budgets (compressed sizes, as phones receive
// them). Run after `pnpm build`. Raise a budget only on purpose, in the same PR, and say why.
import { readFileSync, readdirSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';

const KB = 1024;
const BUDGETS = {
  // What the first page needs before it shows: the entry script, its preloads and the CSS.
  firstScripts: 200 * KB,
  firstStyles: 15 * KB,
  // Everything the offline copy stores, which a phone downloads in the background.
  offlineCopy: 750 * KB,
};
// Pages the offline copy leaves out (vite.config globIgnores).
const NOT_OFFLINE = [/^AdminPage-/, /^BlogPages-/, /^PostBody-/];

const dist = join(import.meta.dirname, '../apps/web/dist');
const html = readFileSync(join(dist, 'index.html'), 'utf8');
const size = (path) => gzipSync(readFileSync(join(dist, path))).length;
const linked = (pattern) => [...html.matchAll(pattern)].map((m) => m[1].replace(/^\//, ''));

const firstScripts = [
  ...linked(/<script type="module"[^>]*src="([^"]+)"/g),
  ...linked(/<link rel="modulepreload"[^>]*href="([^"]+)"/g),
];
const firstStyles = linked(/<link rel="stylesheet"[^>]*href="([^"]+)"/g);
const assets = readdirSync(join(dist, 'assets')).filter((f) => /\.(js|css)$/.test(f));
const offline = assets.filter((f) => !NOT_OFFLINE.some((p) => p.test(f)));

const measured = {
  firstScripts: firstScripts.reduce((sum, f) => sum + size(f), 0),
  firstStyles: firstStyles.reduce((sum, f) => sum + size(f), 0),
  offlineCopy: offline.reduce((sum, f) => sum + size(join('assets', f)), 0),
};

let failed = false;
for (const [name, budget] of Object.entries(BUDGETS)) {
  const over = measured[name] > budget;
  failed ||= over;
  const kb = (n) => `${(n / KB).toFixed(1)} KB`;
  console.log(`${over ? '✗' : '✓'} ${name}: ${kb(measured[name])} of ${kb(budget)}`);
}
if (firstScripts.length === 0) {
  console.log('✗ No entry script found in dist/index.html');
  failed = true;
}
process.exit(failed ? 1 : 0);
