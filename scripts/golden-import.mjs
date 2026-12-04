// Cricsheet → golden cases. Data: https://cricsheet.org/downloads (ODC-By, credit Cricsheet).
//
//   pnpm golden:import survey <dir>             convert + replay every match, summarise results
//   pnpm golden:import add <file.json> [...]    write golden cases to packages/engine/test/golden
//
// The converter is TypeScript (packages/engine/test/golden/cricsheet.ts); esbuild bundles it in
// memory so this script runs on plain Node.
/* eslint-disable no-console -- command-line tool: printing is its output */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const goldenDir = join(root, 'packages/engine/test/golden');

const bundle = await build({
  stdin: {
    contents: `
      export { convertCricsheet, diffGolden } from './cricsheet';
      export { replay } from '../../src/replay';
      export { parseMatchEvent, parsePlayingConditions } from '@cricoraa/schema';
    `,
    resolveDir: goldenDir,
    loader: 'ts',
  },
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
  logLevel: 'error',
});
const mod = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString('base64')}`
);

const [command, ...args] = process.argv.slice(2);

/** Pretty JSON, but one event per line so a match stays readable and diffs stay small. */
function formatCase(golden) {
  const events = golden.events.map((e) => `    ${JSON.stringify(e)}`).join(',\n');
  const pretty = JSON.stringify({ ...golden, events: '@@EVENTS@@' }, null, 2);
  return `${pretty.replace('"@@EVENTS@@"', `[\n${events}\n  ]`)}\n`;
}

function load(file) {
  const id = basename(file, '.json');
  return { id, match: JSON.parse(readFileSync(file, 'utf8')) };
}

function check(golden) {
  const r = mod.replay(
    mod.parsePlayingConditions(golden.conditions),
    golden.events.map(mod.parseMatchEvent),
  );
  if (!r.ok) return `replay failed: ${r.error.message}`;
  return mod.diffGolden(r.value, golden.expected);
}

if (command === 'survey') {
  const dir = args[0];
  const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
  const skipped = new Map();
  const mismatches = [];
  const passing = [];
  for (const f of files) {
    const { id, match } = load(join(dir, f));
    const c = mod.convertCricsheet(match, id);
    if (!c.ok) {
      const key = c.reason.replace(/ at innings.*$/, '').replace(/^\d+ /, 'N ');
      skipped.set(key, (skipped.get(key) ?? []).concat(`${id}: ${c.reason}`));
      continue;
    }
    const diff = check(c.golden);
    if (diff) mismatches.push(`${id}: ${diff}`);
    else passing.push(`${id}\t${match.info.dates[0]}\t${c.golden.description}`);
  }
  console.log(
    `files: ${files.length}  passing: ${passing.length}  mismatches: ${mismatches.length}`,
  );
  console.log('\nskipped:');
  for (const [reason, list] of [...skipped].sort((a, b) => b[1].length - a[1].length)) {
    console.log(`  ${String(list.length).padStart(5)}  ${reason}`);
    if (
      reason.startsWith('engine') ||
      reason.startsWith('strike') ||
      reason.startsWith('innings closed')
    ) {
      for (const x of list.slice(0, 3)) console.log(`           e.g. ${x}`);
    }
  }
  console.log('\nmismatches (engine disagrees with Cricsheet):');
  for (const x of mismatches.slice(0, 20)) console.log(`  ${x}`);
  writeFileSync(join(dir, '..', `passing-${basename(dir)}.tsv`), passing.join('\n'));
} else if (command === 'add') {
  for (const file of args) {
    const { id, match } = load(file);
    const c = mod.convertCricsheet(match, id);
    if (!c.ok) {
      console.error(`skip ${id}: ${c.reason}`);
      process.exitCode = 1;
      continue;
    }
    const diff = check(c.golden);
    if (diff) {
      console.error(`mismatch ${id}: ${diff}`);
      process.exitCode = 1;
      continue;
    }
    const [a, b] = match.innings.map((i) => i.team.toLowerCase().replace(/[^a-z]+/g, '-'));
    const out = join(goldenDir, `cricsheet-${id}-${a}-v-${b}.json`);
    writeFileSync(out, formatCase(c.golden));
    console.log(`wrote ${basename(out)}`);
  }
} else {
  console.error('usage: golden-import.mjs survey <dir> | add <file.json> [...]');
  process.exitCode = 2;
}
