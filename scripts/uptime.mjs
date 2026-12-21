// Checks one deployed site the way a visitor uses it: the page, the database behind it and the
// function that receives balls. Usage: node scripts/uptime.mjs https://cricoraa.pages.dev
/* eslint-disable no-console -- command-line tool: printing is its output */

const site = process.argv[2]?.replace(/\/+$/, '');
if (!site) {
  console.error('Give the address of the site.');
  process.exit(2);
}

// A short hiccup isn't an outage: four tries over about a minute.
const TRIES = 4;
const PAUSE_MS = 15_000;
const TIMEOUT_MS = 20_000;

async function check(what, url, options, expected) {
  let problem = '';
  for (let attempt = 1; attempt <= TRIES; attempt++) {
    try {
      const response = await fetch(url, { ...options, signal: AbortSignal.timeout(TIMEOUT_MS) });
      const text = await response.text();
      if (response.ok && text.includes(expected)) {
        console.log(`✓ ${what}`);
        return text;
      }
      problem = response.ok ? 'answers with something else' : `answers ${response.status}`;
    } catch (error) {
      problem = `doesn't answer (${error.cause?.code ?? error.name})`;
    }
    if (attempt < TRIES) await new Promise((done) => setTimeout(done, PAUSE_MS));
  }
  // `::error::` puts the line on the run's page and in the email GitHub sends.
  console.log(`::error::${what} ${problem}`);
  process.exit(1);
}

await check('The site', `${site}/`, {}, '<div id="root">');
// The site tells its visitors where the database is; the key in it is public too.
const config = JSON.parse(
  await check('The site’s settings', `${site}/live-config.json`, {}, 'supabaseUrl'),
);
await check(
  'The database',
  `${config.supabaseUrl}/rest/v1/format_presets?select=key&limit=1`,
  { headers: { apikey: config.anonKey } },
  '[', // A list, also an empty one: presets come from the code, not from this table.
);
await check(
  'Scoring (submit-events)',
  `${config.supabaseUrl}/functions/v1/submit-events`,
  { method: 'OPTIONS' },
  'ok',
);
