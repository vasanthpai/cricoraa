import { execFileSync } from 'node:child_process';

/** Runs SQL on the local database as its owner, for what the app itself can't do. */
export function psql(sql: string): string {
  return execFileSync(
    'docker',
    [
      'exec',
      'supabase_db_cricoraa',
      'psql',
      '-U',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
      '-qAtc',
      sql,
    ],
    { encoding: 'utf8' },
  ).trim();
}
