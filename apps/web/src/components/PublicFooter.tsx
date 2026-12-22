import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { contactEmail, pageEmail } from '../lib/contact';

/** Under every public page: where it comes from, and how to say that something is wrong. */
export function PublicFooter({ children }: { children: ReactNode }) {
  return (
    <footer className="text-ink-muted flex flex-col items-center gap-1 px-4 text-center text-xs">
      <p>
        {children}{' '}
        <Link to="/" className="text-brand font-semibold">
          Cricoraa
        </Link>
      </p>
      <p className="flex flex-wrap justify-center gap-x-4">
        {contactEmail && (
          <a
            href={pageEmail(
              contactEmail,
              'Report a Cricoraa page',
              window.location.href,
              'What is wrong with this page?',
            )}
            className="py-2 underline"
          >
            Report this page
          </a>
        )}
        <Link to="/blog" className="py-2 underline">
          Blog
        </Link>
        <Link to="/privacy" className="py-2 underline">
          Privacy
        </Link>
      </p>
    </footer>
  );
}
