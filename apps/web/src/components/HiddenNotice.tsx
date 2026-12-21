import { contactEmail, pageEmail } from '../lib/contact';

export type HiddenPage = { reason: string; hidden_at: string };

/** For the people of a tournament or match that an admin took off the public pages. */
export function HiddenNotice({ page, what }: { page: HiddenPage; what: 'match' | 'tournament' }) {
  return (
    <section
      aria-label="Hidden by Cricoraa"
      className="border-extra rounded-card flex flex-col gap-1 border-2 p-4 text-sm md:max-w-xl"
    >
      <p className="font-semibold">Cricoraa has hidden this {what} from the public</p>
      <p>“{page.reason}”</p>
      <p className="text-ink-muted">
        Hidden on {new Date(page.hidden_at).toLocaleDateString()}. Its people can still open it, and
        scoring works as before. Nothing was deleted.
        {what === 'tournament' && ' Its matches are hidden too.'}
      </p>
      {contactEmail && (
        <a
          href={pageEmail(
            contactEmail,
            `About a hidden ${what}`,
            window.location.href,
            'What did you change, or why should it be shown?',
          )}
          className="text-brand font-semibold"
        >
          Write to us about it
        </a>
      )}
    </section>
  );
}
