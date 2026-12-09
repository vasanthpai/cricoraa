import { useEffect } from 'react';
import { Link, useRouteError } from 'react-router';
import { reportError } from '../lib/telemetry';

/** Shown when a screen crashes. The balls are safe in the outbox, so a reload loses nothing. */
export function ErrorScreen() {
  const error = useRouteError();
  useEffect(() => reportError(error, { where: 'screen' }), [error]);
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-bold">Something went wrong</h1>
      <p className="text-ink-muted">
        Every ball you scored is saved on this phone. Reload to carry on; we’ve been told about the
        problem.
      </p>
      <button
        type="button"
        onClick={() => window.location.reload()}
        className="bg-brand text-brand-ink rounded-button px-4 py-3 font-semibold"
      >
        Reload
      </button>
      <Link to="/" className="text-brand text-center font-semibold">
        Go to the home screen
      </Link>
    </main>
  );
}
