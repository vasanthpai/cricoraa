import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { FormError, PrimaryButton, TextAreaField } from '../teams/fields';
import { useAdminPage, useHiddenPages, useHidePage, useShowPage } from './api';
import { agoText } from './health';
import { pageIn, type AdminPageInfo, type PageKey } from './pages';

const BUTTON = 'rounded-button border px-4 py-2 font-semibold disabled:opacity-50';
const MAIN = `${BUTTON} bg-brand text-brand-ink border-brand`;
const CARD = 'bg-surface border-line rounded-card flex flex-col items-start gap-3 border px-4 py-3';

const linkOf = (page: { kind: PageKey['kind']; id: string }) =>
  page.kind === 'match' ? `/m/${page.id}` : `/tournaments/${page.id}`;

/** Someone reported a page: should it be public? */
export function PagesTab() {
  const [params, setParams] = useSearchParams();
  const found = pageIn(params.get('page') ?? '');
  const [text, setText] = useState(params.get('page') ?? '');
  const [unclear, setUnclear] = useState(false);
  const open = (link: string) => {
    setText(link);
    setUnclear(false);
    setParams({ page: link });
  };
  return (
    <>
      <form
        className="flex flex-col gap-2 lg:max-w-2xl"
        onSubmit={(event) => {
          event.preventDefault();
          if (pageIn(text)) open(text.trim());
          else setUnclear(true);
        }}
      >
        <label htmlFor="admin-page" className="font-semibold">
          Link to a match or tournament
        </label>
        <div className="flex gap-2">
          <input
            id="admin-page"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="Paste the link from the report"
            className="bg-surface border-line rounded-button min-w-0 flex-1 border px-3 py-2"
          />
          <button type="submit" className={MAIN}>
            Find
          </button>
        </div>
        {unclear && (
          <p role="alert" className="text-wicket text-sm">
            That isn’t a link to a match or a tournament. Player pages can’t be hidden here.
          </p>
        )}
      </form>
      {found && <Page key={`${found.kind}-${found.key}`} page={found} />}
      <HiddenList onOpen={open} />
    </>
  );
}

function Page({ page }: { page: PageKey }) {
  const info = useAdminPage(page);
  if (info.isPending) return <p className="text-ink-muted">Looking…</p>;
  if (info.data === undefined) {
    return (
      <p role="alert" className="text-wicket">
        Couldn’t load the page. Check your connection.
      </p>
    );
  }
  if (info.data === null) return <p>Nothing has this link. It may have been deleted.</p>;
  return <Found page={info.data} now={info.dataUpdatedAt} />;
}

function Found({ page, now }: { page: AdminPageInfo; now: number }) {
  const show = useShowPage();
  const what = page.kind;
  return (
    <section aria-label="Page" className={`${CARD} lg:max-w-2xl`}>
      <h2 className="text-lg font-semibold">{page.name ?? `Private ${what}`}</h2>
      {page.hidden ? (
        <>
          <p>
            <strong>Hidden</strong> {agoText(page.hidden.at, now)}: “{page.hidden.reason}”
          </p>
          <p className="text-ink-muted text-sm">
            Its own people still see it, with this reason.
            {what === 'tournament' && ' Its matches are hidden too.'}
          </p>
          {show.isError && <FormError message="Couldn’t show it again. Try again." />}
          <button
            type="button"
            className={MAIN}
            disabled={show.isPending}
            onClick={() => show.mutate(page)}
          >
            {show.isPending ? 'Saving…' : 'Show it again'}
          </button>
        </>
      ) : !page.public ? (
        <p>Only its own people can see it, so there is nothing to hide.</p>
      ) : (
        <>
          {page.tournamentHidden ? (
            <p>Hidden, because its tournament is hidden.</p>
          ) : (
            <a
              href={page.path ?? undefined}
              target="_blank"
              rel="noreferrer"
              className="text-brand font-semibold"
            >
              Open the public page
            </a>
          )}
          <HideForm page={page} />
        </>
      )}
      {page.actions.length > 0 && (
        <ul aria-label="What admins did" className="text-ink-muted flex flex-col gap-1 text-sm">
          {page.actions.map((a) => (
            <li key={`${a.action}-${a.at}`}>
              {a.action === 'hidePage' ? 'Hidden' : 'Shown again'} by{' '}
              {a.mine ? 'you' : 'another admin'}, {agoText(a.at, now)}
              {a.reason && `: “${a.reason}”`}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function HideForm({ page }: { page: AdminPageInfo }) {
  const hide = useHidePage();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (reason.trim().length < 3) return setError('Give a reason.');
    setError(null);
    hide.mutate(
      { page, reason: reason.trim() },
      { onError: () => setError('Couldn’t hide it. Try again.') },
    );
  };
  return (
    <form onSubmit={submit} className="flex w-full flex-col gap-3" noValidate>
      <TextAreaField
        label="Reason for hiding it"
        rows={2}
        maxLength={200}
        value={reason}
        placeholder="The rules show someone’s phone number"
        onChange={(event) => setReason(event.target.value)}
      />
      <p className="text-ink-muted text-sm">
        The {page.kind === 'match' ? 'organizer and scorer read' : 'organizer and the teams read'}{' '}
        this reason, so write it for them. Nothing is deleted, and you can show it again.
      </p>
      <FormError message={error} />
      <PrimaryButton type="submit" disabled={hide.isPending}>
        {hide.isPending
          ? 'Hiding…'
          : page.kind === 'match'
            ? 'Hide this match'
            : 'Hide this tournament and its matches'}
      </PrimaryButton>
    </form>
  );
}

function HiddenList({ onOpen }: { onOpen: (link: string) => void }) {
  const hidden = useHiddenPages();
  return (
    <section aria-label="Hidden now" className="flex flex-col gap-2 lg:max-w-2xl">
      <h2 className="font-semibold">Hidden now</h2>
      {hidden.isError ? (
        <p role="alert" className="text-wicket">
          Couldn’t load the list. Check your connection.
        </p>
      ) : !hidden.data ? (
        <p className="text-ink-muted">Loading…</p>
      ) : hidden.data.length === 0 ? (
        <p className="text-ink-muted">Nothing is hidden.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {hidden.data.map((row) => (
            <li key={row.id}>
              <button
                type="button"
                onClick={() => onOpen(linkOf(row))}
                className="bg-surface border-line rounded-card flex w-full flex-col border px-4 py-3 text-left"
              >
                <span className="text-brand font-semibold">
                  {row.name ?? `Private ${row.kind}`}
                </span>
                <span className="text-ink-muted text-sm">
                  {agoText(row.at, hidden.dataUpdatedAt)}: “{row.reason}”
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
