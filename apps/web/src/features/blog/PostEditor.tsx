import { useDeferredValue, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { ImageField } from '../../components/ImageField';
import { imageUrl } from '../../lib/images';
import { useOnline } from '../../lib/use-online';
import { TextField } from '../teams/fields';
import {
  isSlugTaken,
  useDeletePost,
  useExcludePlayer,
  usePost,
  useSaveCover,
  useSavePost,
  type PostChange,
} from './api';
import { parseMarkdown } from './markdown';
import { PostBody } from './PostBody';
import {
  bettingWords,
  draftProblem,
  postState,
  slugFor,
  SUMMARY_MAX,
  TITLE_MAX,
  toLocalInput,
  type Post,
  type PostDraft,
} from './posts';

const AREA = 'bg-surface border-line rounded-button border px-3 py-3 text-base font-normal';

const STATS_TEMPLATE = (now: Date) =>
  [
    '```stats',
    'leaderboard: runs',
    `period: ${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`,
    'limit: 5',
    '```',
  ].join('\n');

/** Admin → Blog → one post. `id` is null for a new one. */
export function PostEditor({ id }: { id: string | null }) {
  const post = usePost(id);
  if (id && post.isPending) return <p className="text-ink-muted">Loading…</p>;
  if (id && post.isError) {
    return (
      <p role="alert" className="text-wicket">
        Couldn’t load the post. Check your connection.
      </p>
    );
  }
  if (id && !post.data) {
    return (
      <p>
        This post doesn’t exist any more.{' '}
        <Link to="/admin/blog" className="text-brand font-semibold">
          Back to the posts
        </Link>
      </p>
    );
  }
  // A fresh form for each post, filled from what is saved.
  return <Editor key={id ?? 'new'} saved={post.data ?? null} />;
}

function Editor({ saved }: { saved: Post | null }) {
  const navigate = useNavigate();
  const online = useOnline();
  const save = useSavePost();
  const [draft, setDraft] = useState<PostDraft>(
    saved ?? { title: '', slug: '', summary: '', body: '' },
  );
  // The link follows the title until the writer changes it, or the post has gone out once.
  const [slugTouched, setSlugTouched] = useState(Boolean(saved?.publish_at));
  const [error, setError] = useState<string | null>(null);
  const body = useRef<HTMLTextAreaElement>(null);
  const summaryHint = useId();
  const preview = useDeferredValue(draft.body);
  const blocks = useMemo(() => parseMarkdown(preview), [preview]);

  const dirty =
    saved === null ||
    (['title', 'slug', 'summary', 'body'] as const).some((key) => draft[key] !== saved[key]);

  const set = (change: Partial<PostDraft>) => {
    setError(null);
    setDraft((current) => ({ ...current, ...change }));
  };

  const persist = async (change: PostChange = {}) => {
    const problem = draftProblem(draft);
    if (problem) {
      setError(problem);
      return null;
    }
    setError(null);
    try {
      const result = await save.mutateAsync({
        id: saved?.id ?? null,
        change: {
          title: draft.title.trim(),
          slug: draft.slug,
          summary: draft.summary.trim(),
          body: draft.body,
          ...change,
        },
      });
      if (!saved) void navigate(`/admin/blog/${result.id}`, { replace: true });
      return result;
    } catch (cause) {
      setError(
        isSlugTaken(cause)
          ? 'Another post has this link. Change the link.'
          : 'Couldn’t save the post. Check your connection and try again.',
      );
      return null;
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void persist();
  };

  const insertStats = () => {
    const area = body.current;
    const at = area ? area.selectionStart : draft.body.length;
    const before = draft.body.slice(0, at);
    const block = `${before && !before.endsWith('\n\n') ? (before.endsWith('\n') ? '\n' : '\n\n') : ''}${STATS_TEMPLATE(new Date())}\n\n`;
    set({ body: before + block + draft.body.slice(at) });
  };

  return (
    <div className="flex flex-col gap-6">
      <Link to="/admin/blog" className="text-brand text-sm font-semibold">
        ← All posts
      </Link>
      <div className="flex flex-col gap-8 lg:grid lg:grid-cols-2 lg:items-start">
        <section aria-label="Write" className="flex flex-col gap-5">
          <form onSubmit={submit} aria-label="Post" className="flex flex-col gap-3" noValidate>
            <TextField
              label="Title"
              value={draft.title}
              maxLength={TITLE_MAX}
              onChange={(e) =>
                set({
                  title: e.target.value,
                  ...(slugTouched ? {} : { slug: slugFor(e.target.value) }),
                })
              }
            />
            <TextField
              label="Link"
              value={draft.slug}
              onChange={(e) => {
                setSlugTouched(true);
                set({ slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-') });
              }}
            />
            <p className="text-ink-muted -mt-2 text-sm">
              /blog/{draft.slug || '…'}
              {Boolean(saved?.publish_at) && ' · Changing it breaks links already shared.'}
            </p>
            <label className="flex flex-col gap-1 text-sm font-semibold">
              Summary
              <textarea
                value={draft.summary}
                maxLength={SUMMARY_MAX}
                rows={2}
                aria-describedby={summaryHint}
                onChange={(e) => set({ summary: e.target.value })}
                className={AREA}
              />
            </label>
            <p id={summaryHint} className="text-ink-muted -mt-2 text-sm">
              One or two lines for the list of posts and link previews.
            </p>
            <label className="flex flex-col gap-1 text-sm font-semibold">
              Post
              <textarea
                ref={body}
                value={draft.body}
                rows={18}
                onChange={(e) => set({ body: e.target.value })}
                className={`${AREA} font-mono text-sm`}
              />
            </label>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <button
                type="button"
                onClick={insertStats}
                className="text-brand text-sm font-semibold"
              >
                Add a stats block
              </button>
              <MarkdownHelp />
            </div>
            {error && (
              <p role="alert" className="text-wicket">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={!online || save.isPending || !dirty}
              className="bg-surface border-line rounded-button border px-4 py-3 font-semibold disabled:opacity-60"
            >
              {save.isPending ? 'Saving…' : dirty ? 'Save' : 'Saved'}
            </button>
          </form>
          {saved ? (
            <>
              <Cover post={saved} />
              <Publish post={saved} draft={draft} dirty={dirty} persist={persist} />
              <DeletePost post={saved} />
            </>
          ) : (
            <p className="text-ink-muted text-sm">
              Save the post to add a cover picture and publish it.
            </p>
          )}
        </section>
        <Preview draft={draft} saved={saved} blocks={blocks} />
      </div>
    </div>
  );
}

function MarkdownHelp() {
  return (
    <details className="text-sm">
      <summary className="text-ink-muted cursor-pointer font-semibold">How to write</summary>
      <ul className="text-ink-muted mt-2 flex flex-col gap-1">
        <li>## Heading, ### Smaller heading</li>
        <li>**bold**, *italic*, [link text](https://…) or [a match](/m/…)</li>
        <li>- a list item, 1. a numbered item, &gt; a quote</li>
        <li>![what it shows](https://…) for a picture on its own line</li>
        <li>
          Stats blocks: leaderboard (runs, wickets, sixes, fours), records (highestScores,
          bestBowling, highestTotals, biggestChases) or stat (matches, runs, wickets, sixes, fours,
          balls). Then title, tournament (its link), format (overs, such as 10), period (2026-12,
          2026 or all) and limit (1 to 20).
        </li>
        <li>No HTML: it shows as plain text.</li>
      </ul>
    </details>
  );
}

function Cover({ post }: { post: Post }) {
  const saveCover = useSaveCover(post);
  return (
    <ImageField
      label="Cover"
      hint="Cut to 1200 × 630, the size of a link preview. Keep faces near the middle."
      hasImage={post.cover_path !== null}
      onSave={(file) => saveCover.mutateAsync(file)}
    >
      {post.cover_path ? (
        <img
          src={imageUrl(post.cover_path)}
          alt="Cover"
          className="rounded-card aspect-[1200/630] w-full object-cover"
        />
      ) : (
        <div className="bg-surface-muted rounded-card border-line text-ink-muted flex aspect-[1200/630] w-full items-center justify-center border border-dashed text-sm">
          No cover
        </div>
      )}
    </ImageField>
  );
}

/** Publish now, at a time, or take it down. Never odds, betting or fantasy tips. */
function Publish({
  post,
  draft,
  dirty,
  persist,
}: {
  post: Post;
  draft: PostDraft;
  dirty: boolean;
  persist: (change?: PostChange) => Promise<Post | null>;
}) {
  const online = useOnline();
  const save = useSavePost();
  const state = postState(post, new Date());
  const [at, setAt] = useState(post.publish_at ? toLocalInput(post.publish_at) : '');
  const [confirmed, setConfirmed] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const words = bettingWords(`${draft.title} ${draft.summary} ${draft.body}`);

  const publish = async (when: 'now' | 'later') => {
    setProblem(null);
    const time = when === 'now' ? new Date() : new Date(at);
    if (when === 'later' && (!at || Number.isNaN(time.getTime()) || time <= new Date())) {
      setProblem('Choose a time in the future.');
      return;
    }
    if (!confirmed) {
      setProblem('Confirm the post has no betting or fantasy tips.');
      return;
    }
    const result = await persist({ status: 'published', publish_at: time.toISOString() });
    if (result) setConfirmed(false);
  };

  const unpublish = () => {
    setProblem(null);
    save.mutate(
      { id: post.id, change: { status: 'draft' } },
      { onError: () => setProblem('Couldn’t take the post down. Check your connection.') },
    );
  };

  return (
    <section aria-labelledby="publish-heading" className="flex flex-col gap-3">
      <h2 id="publish-heading" className="text-lg font-semibold">
        {state === 'draft' ? 'Publish' : state === 'scheduled' ? 'Scheduled' : 'Published'}
      </h2>
      {state !== 'draft' && (
        <p className="text-sm">
          {state === 'scheduled' ? 'Goes out on' : 'Out since'}{' '}
          {new Date(post.publish_at!).toLocaleString('en-IN', {
            dateStyle: 'medium',
            timeStyle: 'short',
          })}
          .
        </p>
      )}
      {state === 'published' && dirty && (
        <p className="text-sm">Readers see your changes as soon as you save them.</p>
      )}
      {state !== 'published' && (
        <>
          {words.length > 0 && (
            <p role="alert" className="border-extra rounded-card border p-3 text-sm">
              This post mentions {words.map((w) => `“${w}”`).join(', ')}. Cricoraa never publishes
              odds, predictions, betting or fantasy tips. Read it again before you publish.
            </p>
          )}
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              className="mt-1"
            />
            This post has no odds, predictions, betting or fantasy tips, and names no player who
            asked to be left out.
          </label>
          <div className="flex flex-wrap items-end gap-3">
            {state === 'draft' && (
              <button
                type="button"
                disabled={!online || save.isPending}
                onClick={() => void publish('now')}
                className="bg-brand text-brand-ink rounded-button px-4 py-3 font-semibold disabled:opacity-60"
              >
                Publish now
              </button>
            )}
            <label className="flex flex-col gap-1 text-sm font-semibold">
              Or at
              <input
                type="datetime-local"
                value={at}
                onChange={(e) => setAt(e.target.value)}
                className={AREA}
              />
            </label>
            <button
              type="button"
              disabled={!online || save.isPending}
              onClick={() => void publish('later')}
              className="bg-surface border-line rounded-button border px-4 py-3 font-semibold disabled:opacity-60"
            >
              {state === 'scheduled' ? 'Change the time' : 'Schedule'}
            </button>
          </div>
        </>
      )}
      {state !== 'draft' && (
        <button
          type="button"
          disabled={!online || save.isPending}
          onClick={unpublish}
          className="text-wicket self-start font-semibold disabled:opacity-60"
        >
          {state === 'scheduled' ? 'Cancel the schedule' : 'Unpublish'}
        </button>
      )}
      {problem && (
        <p role="alert" className="text-wicket text-sm">
          {problem}
        </p>
      )}
    </section>
  );
}

function DeletePost({ post }: { post: Post }) {
  const navigate = useNavigate();
  const remove = useDeletePost();
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button
        type="button"
        onClick={() => setAsking(true)}
        className="text-ink-muted self-start text-sm font-semibold"
      >
        Delete post
      </button>
    );
  }
  return (
    <div role="group" aria-label="Delete post" className="flex flex-col gap-2">
      <p className="text-sm">Delete “{post.title}” for good? Its link stops working.</p>
      <div className="flex gap-4">
        <button
          type="button"
          disabled={remove.isPending}
          onClick={() =>
            remove.mutate(post, {
              onSuccess: () => void navigate('/admin/blog', { replace: true }),
            })
          }
          className="text-wicket font-semibold disabled:opacity-60"
        >
          Yes, delete
        </button>
        <button type="button" onClick={() => setAsking(false)} className="font-semibold">
          Keep it
        </button>
      </div>
      {remove.isError && (
        <p role="alert" className="text-wicket text-sm">
          Couldn’t delete the post. Check your connection.
        </p>
      )}
    </div>
  );
}

function Preview({
  draft,
  saved,
  blocks,
}: {
  draft: PostDraft;
  saved: Post | null;
  blocks: ReturnType<typeof parseMarkdown>;
}) {
  const exclude = useExcludePlayer();
  return (
    <section
      aria-label="Preview"
      className="border-line rounded-card flex flex-col gap-4 border p-4 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto"
    >
      <p className="text-ink-muted text-xs font-semibold uppercase tracking-wide">Preview</p>
      {saved?.cover_path && (
        <img
          src={imageUrl(saved.cover_path)}
          alt=""
          className="rounded-card aspect-[1200/630] w-full object-cover"
        />
      )}
      <h1 className="text-3xl font-bold">{draft.title || 'Untitled post'}</h1>
      {draft.summary && <p className="text-ink-muted text-lg">{draft.summary}</p>}
      <PostBody
        blocks={blocks}
        writer
        renderRowAction={(row) =>
          row.playerId ? (
            <button
              type="button"
              disabled={exclude.isPending}
              onClick={() => exclude.mutate({ playerId: row.playerId!, excluded: true })}
              className="text-ink-muted text-xs font-semibold disabled:opacity-60"
            >
              Leave out
            </button>
          ) : null
        }
      />
    </section>
  );
}
