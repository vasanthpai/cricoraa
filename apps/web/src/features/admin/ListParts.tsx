import { useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import { pageCount, pageNumbers, showingText, type AdminList } from './lists';

const FIELD = 'bg-surface border-line rounded-button border px-3 py-2 font-normal';

/** Changes some of the address's filters; any change but the page goes back to page 1. */
export function useListParams() {
  const [params, setParams] = useSearchParams();
  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value === null || value === '') next.delete(key);
      else next.set(key, value);
    }
    if (!('page' in changes)) next.delete('page');
    setParams(next);
  };
  return { params, update };
}

/** The search box: it searches when the admin presses Find, not on every key. */
export function ListSearch({
  id,
  label,
  placeholder,
  initial,
  onFind,
}: {
  id: string;
  label: string;
  placeholder: string;
  initial: string;
  onFind: (text: string) => void;
}) {
  const [text, setText] = useState(initial);
  return (
    <form
      role="search"
      className="flex min-w-0 flex-1 flex-col gap-1 lg:min-w-80"
      onSubmit={(event) => {
        event.preventDefault();
        onFind(text.trim());
      }}
    >
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          type="search"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={placeholder}
          className={`${FIELD} min-w-0 flex-1`}
        />
        <button
          type="submit"
          className="rounded-button bg-brand text-brand-ink border-brand border px-4 py-2 font-semibold"
        >
          Find
        </button>
      </div>
    </form>
  );
}

export function FilterSelect<T extends string>({
  label,
  any,
  choices,
  value,
  onChange,
}: {
  label: string;
  any: string;
  choices: [T, string][];
  value: T | null;
  onChange: (value: T | null) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm font-semibold">
      {label}
      <select
        value={value ?? ''}
        onChange={(event) =>
          onChange(choices.find(([choice]) => choice === event.target.value)?.[0] ?? null)
        }
        className={FIELD}
      >
        <option value="">{any}</option>
        {choices.map(([choice, text]) => (
          <option key={choice} value={choice}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}

/** A table that scrolls sideways on a phone, with "Showing …" and page numbers under it. */
export function ListTable({
  label,
  list,
  page,
  words,
  loading,
  failed,
  empty,
  children,
}: {
  label: string;
  list: AdminList<unknown> | undefined;
  page: number;
  words: [string, string];
  loading: boolean;
  failed: boolean;
  empty: string;
  children: ReactNode;
}) {
  if (failed && !list) {
    return (
      <p role="alert" className="text-wicket">
        Couldn’t load the list. Check your connection.
      </p>
    );
  }
  if (!list) return <p className="text-ink-muted">Loading…</p>;
  if (list.rows.length === 0 && page === 1) return <p className="text-ink-muted">{empty}</p>;
  return (
    <section aria-label={label} aria-busy={loading} className="flex flex-col gap-3">
      <div className="border-line rounded-card overflow-x-auto border">
        <table className="w-full text-sm">{children}</table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p role="status" className="text-ink-muted text-sm">
          {showingText(list, page, words)}
        </p>
        <Pager page={page} pages={pageCount(list)} />
      </div>
    </section>
  );
}

function Pager({ page, pages }: { page: number; pages: number }) {
  const { params } = useListParams();
  if (pages <= 1) return null;
  const to = (n: number) => {
    const next = new URLSearchParams(params);
    if (n === 1) next.delete('page');
    else next.set('page', String(n));
    return { search: `?${next}` };
  };
  const link = 'rounded-button border-line min-w-9 border px-2 py-1 text-center font-semibold';
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center gap-1">
      {page > 1 && (
        <Link to={to(page - 1)} className={link}>
          Previous
        </Link>
      )}
      {pageNumbers(page, pages).map((n, i) =>
        n === null ? (
          <span key={`gap-${i}`} aria-hidden="true" className="text-ink-muted px-1">
            …
          </span>
        ) : (
          <Link
            key={n}
            to={to(n)}
            aria-label={`Page ${n}`}
            aria-current={n === page ? 'page' : undefined}
            className={`${link} ${n === page ? 'bg-brand text-brand-ink border-brand' : 'bg-surface'}`}
          >
            {n}
          </Link>
        ),
      )}
      {page < pages && (
        <Link to={to(page + 1)} className={link}>
          Next
        </Link>
      )}
    </nav>
  );
}

export const TH = 'text-ink-muted bg-surface px-3 py-2 text-left font-semibold whitespace-nowrap';
export const TD = 'border-line border-t px-3 py-2 align-top';
