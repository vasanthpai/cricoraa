import { Link } from 'react-router';

/** A public link that shows nothing. It can't say why: that would tell about a private page. */
export function PageNotAvailable() {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 p-6">
      <h1 className="text-xl font-bold">This page isn’t available</h1>
      <p className="text-ink-muted">
        The link may be wrong, or the page is private or was taken down.
      </p>
      <Link to="/" className="text-brand font-semibold">
        Go to Cricoraa
      </Link>
    </main>
  );
}
