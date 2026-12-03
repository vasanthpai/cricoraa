import { Link } from 'react-router';
import { env } from '../lib/env';
import { supabase } from '../lib/supabase';

export function Home() {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-6 p-6">
      <div>
        <h1 className="text-brand text-3xl font-bold">Cricoraa</h1>
        <p className="text-ink-muted mt-1">
          Score matches and run cricket tournaments — even offline.
        </p>
      </div>
      <Link
        to="/demo"
        className="bg-brand text-brand-ink rounded-button px-4 py-3 text-center font-semibold"
      >
        Try the demo scorer
      </Link>
      <dl className="text-ink-muted grid grid-cols-2 gap-1 text-sm">
        <dt>Environment</dt>
        <dd className="text-ink">{env.appEnv}</dd>
        <dt>Backend</dt>
        <dd className="text-ink">{supabase ? 'Supabase connected' : 'Not configured'}</dd>
      </dl>
    </main>
  );
}
