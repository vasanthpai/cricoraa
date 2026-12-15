// Cricsheet → golden cases. Data: https://cricsheet.org/downloads (ODC-By, credit Cricsheet).
//
//   pnpm golden:import survey <dir>             convert + replay every match, summarise results
//   pnpm golden:import add <file.json> [...]    write golden cases to packages/engine/test/golden
//   pnpm golden:import season <dir> <season> <name>
//                                               league matches of one season → golden/seasons/<name>.json
//                                               (keeps the file's published table and added matches)
//   pnpm golden:import stats <dir> <name>       every match in <dir> (one season, all must convert)
//                                               → golden/season-stats/<name>.json, events included
//                                               (keeps the file's published leaderboards)
//
// The converter is TypeScript (packages/engine/test/golden/cricsheet.ts); esbuild bundles it in
// memory so this script runs on plain Node.
/* eslint-disable no-console -- command-line tool: printing is its output */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url));
const goldenDir = join(root, 'packages/engine/test/golden');

const bundle = await build({
  stdin: {
    contents: `
      export { convertCricsheet, diffGolden } from './cricsheet';
      export { summariseMatch } from './seasons';
      export { nrrOf } from '../../src/nrr';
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
} else if (command === 'season') {
  const [dir, season, name] = args;
  const out = join(goldenDir, 'seasons', `${name}.json`);
  const existing = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : null;
  const matches = [];
  let crossChecked = 0;
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
    const { id, match } = load(join(dir, f));
    if (String(match.info.season) !== season) continue;
    const summary = mod.summariseMatch(match, id);
    if (!summary) continue;
    matches.push(summary);
    // Where the engine can replay the match, its NRR figures must agree with the summary.
    const c = mod.convertCricsheet(match, id);
    if (!c.ok) continue;
    const r = mod.replay(
      mod.parsePlayingConditions(c.golden.conditions),
      c.golden.events.map(mod.parseMatchEvent),
    );
    if (!r.ok) continue;
    const [first, second] = match.innings.map((i) => i.team);
    for (const [side, team] of [
      ['home', first],
      ['away', second],
    ]) {
      const ours = mod.nrrOf(r.value, side);
      const theirs = summary.nrr[team];
      const strip = (x) =>
        x && { batting: { ...x.batting, quotaBalls: x.batting.quotaBalls }, bowling: x.bowling };
      if (
        JSON.stringify(ours && { batting: ours.batting, bowling: ours.bowling }) !==
        JSON.stringify(strip(theirs) ?? null)
      ) {
        console.error(
          `nrrOf disagrees for ${id} ${team}:`,
          JSON.stringify(ours),
          JSON.stringify(theirs),
        );
        process.exitCode = 1;
      }
    }
    crossChecked += 1;
  }
  const added = (existing?.matches ?? []).filter((m) => m.source === 'added');
  matches.push(...added);
  matches.sort((a, b) => a.date.localeCompare(b.date) || a.source.localeCompare(b.source));
  const data = {
    name: existing?.name ?? name,
    published: existing?.published ?? { source: 'TODO', table: [] },
    ballsPerOver: 6,
    matches: '@@MATCHES@@',
  };
  const lines = matches.map((m) => `    ${JSON.stringify(m)}`).join(',\n');
  const pretty = JSON.stringify(data, null, 2).replace('"@@MATCHES@@"', `[\n${lines}\n  ]`);
  writeFileSync(out, `${pretty}\n`);
  console.log(
    `wrote ${basename(out)}: ${matches.length} matches (${added.length} added by hand), nrrOf cross-checked on ${crossChecked}`,
  );
} else if (command === 'stats') {
  const [dir, name] = args;
  const out = join(goldenDir, 'season-stats', `${name}.json`);
  const existing = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : null;
  const matches = [];
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.json'))) {
    const { id, match } = load(join(dir, f));
    const c = mod.convertCricsheet(match, id);
    // A leaderboard needs every match of the season: one missing changes the totals.
    if (!c.ok) throw new Error(`can't convert ${id}: ${c.reason}`);
    const diff = check(c.golden);
    if (diff) throw new Error(`engine disagrees on ${id}: ${diff}`);
    const home = match.innings[0].team;
    const away = match.info.teams.find((t) => t !== home);
    matches.push({
      source: c.golden.source,
      date: match.info.dates[0],
      teams: { home, away },
      conditions: c.golden.conditions,
      events: c.golden.events,
    });
  }
  matches.sort((a, b) => a.date.localeCompare(b.date) || a.source.localeCompare(b.source));
  const data = {
    name: existing?.name ?? name,
    published: existing?.published ?? { source: 'TODO', mostRuns: [], mostWickets: [] },
    matches: '@@MATCHES@@',
  };
  const lines = matches.map((m) => `    ${JSON.stringify(m)}`).join(',\n');
  const pretty = JSON.stringify(data, null, 2).replace('"@@MATCHES@@"', `[\n${lines}\n  ]`);
  writeFileSync(out, `${pretty}\n`);
  console.log(`wrote ${basename(out)}: ${matches.length} matches`);
} else {
  console.error(
    'usage: golden-import.mjs survey <dir> | add <file.json> [...] | season <dir> <season> <name> | stats <dir> <name>',
  );
  process.exitCode = 2;
}
