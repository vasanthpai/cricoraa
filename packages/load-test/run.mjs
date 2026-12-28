// Bundles the TypeScript load test (and the engine it checks scores with), then runs it on plain
// Node. supabase-js stays a normal import.
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

await build({
  entryPoints: [fileURLToPath(new URL('src/main.ts', import.meta.url))],
  bundle: true,
  format: 'esm',
  platform: 'node',
  external: ['@supabase/supabase-js'],
  // Next to node_modules, so the bundle finds supabase-js. dist/ is ignored by git.
  outfile: fileURLToPath(new URL('dist/main.mjs', import.meta.url)),
  logLevel: 'error',
});
await import('./dist/main.mjs');
