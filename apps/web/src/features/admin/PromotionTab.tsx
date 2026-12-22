import { useState } from 'react';
import { useAdminHighlights } from './api';
import { highlights, postMarkdown, postText, totals, type AdminHighlights } from './promotion';

/** What can I post? Finished public matches only (docs/plans/admin-panel.md). */
export function PromotionTab() {
  const [thisMonth, setThisMonth] = useState(true);
  const found = useAdminHighlights(thisMonth);
  return (
    <>
      <div role="group" aria-label="Period" className="flex gap-2">
        {[true, false].map((month) => (
          <button
            key={String(month)}
            type="button"
            aria-pressed={month === thisMonth}
            onClick={() => setThisMonth(month)}
            className={`rounded-button border px-4 py-2 text-sm font-semibold ${
              month === thisMonth
                ? 'bg-brand text-brand-ink border-brand'
                : 'bg-surface border-line'
            }`}
          >
            {month ? 'This month' : 'All time'}
          </button>
        ))}
      </div>
      <p className="text-ink-muted text-sm">
        Finished public matches only. Private and hidden ones never count.
      </p>
      {found.isPending && <p className="text-ink-muted">Counting…</p>}
      {found.isError && (
        <p role="alert" className="text-wicket">
          Couldn’t load the figures. Check your connection.
        </p>
      )}
      {found.data &&
        (found.data.matches === 0 ? (
          <p>No public match has finished {thisMonth ? 'this month' : 'yet'}.</p>
        ) : (
          <Found key={String(thisMonth)} found={found.data} />
        ))}
    </>
  );
}

function Found({ found }: { found: AdminHighlights }) {
  const [withNames, setWithNames] = useState(false);
  const [copied, setCopied] = useState<boolean | null>(null);
  const text = postText(found, window.location.origin, withNames);
  const copy = (value: string) => {
    // Missing outside https; then the text can still be selected by hand.
    const copying = navigator.clipboard?.writeText(value) ?? Promise.reject(new Error());
    void copying.then(
      () => setCopied(true),
      () => setCopied(false),
    );
  };
  return (
    <div className="flex flex-col gap-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-8">
      <section aria-label="Highlights" className="flex flex-col gap-3">
        <p className="font-semibold">{totals(found).join(' · ')}</p>
        <ul className="bg-surface border-line rounded-card divide-line divide-y border">
          {highlights(found).map(({ label, figure, who, link }) => (
            <li key={label} className="flex items-center justify-between gap-3 px-4 py-3">
              <div>
                <p className="text-ink-muted text-sm">{label}</p>
                <p className="font-score text-xl font-semibold">{figure}</p>
                <p className="text-sm">{who}</p>
              </div>
              <a
                href={link}
                target="_blank"
                rel="noreferrer"
                aria-label={`See the page: ${label.toLowerCase()}`}
                className="text-brand shrink-0 text-sm font-semibold"
              >
                See the page
              </a>
            </li>
          ))}
        </ul>
        <p className="text-ink-muted text-sm">
          Look at each page before you post: a test match can hold a record too.
        </p>
      </section>
      <section aria-label="Post" className="flex flex-col gap-3">
        <h2 className="font-semibold">Ready to post</h2>
        <pre className="bg-surface border-line rounded-card border p-4 font-sans text-sm whitespace-pre-wrap">
          {text}
        </pre>
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            checked={withNames}
            onChange={(event) => {
              setWithNames(event.target.checked);
              setCopied(null);
            }}
            className="accent-brand mt-0.5 size-5 shrink-0"
          />
          <span>
            Add names. Only when the organizer agreed, and never someone who may be under 18.
          </span>
        </label>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => copy(text)}
            className="bg-brand text-brand-ink rounded-button px-4 py-3 font-semibold"
          >
            Copy the text
          </button>
          <button
            type="button"
            onClick={() => copy(postMarkdown(found, withNames))}
            className="bg-surface border-line rounded-button border px-4 py-3 font-semibold"
          >
            Copy as Markdown
          </button>
        </div>
        <p className="text-ink-muted text-sm">
          Markdown is for a blog post: paste it into a new post in Admin → Blog.
        </p>
        <p role="status" className="text-sm">
          {copied === true && 'Copied.'}
          {copied === false && 'Couldn’t copy. Select the text and copy it yourself.'}
        </p>
      </section>
    </div>
  );
}
