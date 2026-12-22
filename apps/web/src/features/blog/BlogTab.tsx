import { Link } from 'react-router';
import { useExcludedPlayers, useExcludePlayer, usePosts } from './api';
import { postState, type PostState } from './posts';

const STATE_LABEL: Record<PostState, string> = {
  draft: 'Draft',
  scheduled: 'Scheduled',
  published: 'Published',
};

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });

/** Admin → Blog: every post, newest change first (docs/plans/blog.md). */
export function BlogTab() {
  const posts = usePosts();
  const now = new Date();
  return (
    <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[2fr_1fr] lg:items-start">
      <section aria-labelledby="posts-heading" className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <h2 id="posts-heading" className="text-lg font-semibold">
            Posts
          </h2>
          <Link
            to="/admin/blog/new"
            className="bg-brand text-brand-ink rounded-button px-4 py-2 font-semibold"
          >
            New post
          </Link>
        </div>
        {posts.isPending && <p className="text-ink-muted">Loading…</p>}
        {posts.isError && (
          <p role="alert" className="text-wicket">
            Couldn’t load the posts. Check your connection.
          </p>
        )}
        {posts.data?.length === 0 && <p className="text-ink-muted">No posts yet.</p>}
        {posts.data && posts.data.length > 0 && (
          <ul
            aria-label="Posts"
            className="bg-surface border-line rounded-card divide-line divide-y border"
          >
            {posts.data.map((post) => {
              const state = postState(post, now);
              return (
                <li key={post.id}>
                  <Link
                    to={`/admin/blog/${post.id}`}
                    className="flex items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{post.title}</p>
                      <p className="text-ink-muted text-sm">
                        {state === 'draft'
                          ? `Changed ${when(post.updated_at)}`
                          : `${state === 'scheduled' ? 'Goes out' : 'Out since'} ${when(post.publish_at!)}`}
                      </p>
                    </div>
                    <span
                      className={`rounded-button shrink-0 border px-2 py-1 text-xs font-semibold ${
                        state === 'published'
                          ? 'border-boundary text-boundary'
                          : state === 'scheduled'
                            ? 'border-extra text-extra'
                            : 'border-line text-ink-muted'
                      }`}
                    >
                      {STATE_LABEL[state]}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <ExcludedPlayers />
    </div>
  );
}

/** Players who asked to be left out of stats blocks. Leaving out happens from a block's row. */
function ExcludedPlayers() {
  const excluded = useExcludedPlayers();
  const change = useExcludePlayer();
  return (
    <section aria-labelledby="excluded-heading" className="flex flex-col gap-2">
      <h2 id="excluded-heading" className="text-lg font-semibold">
        Left out of stats
      </h2>
      <p className="text-ink-muted text-sm">
        Players here never appear in a stats block. To leave someone out, choose “Leave out” next to
        their name in a block’s preview.
      </p>
      {excluded.isError && (
        <p role="alert" className="text-wicket text-sm">
          Couldn’t load the list.
        </p>
      )}
      {excluded.data?.length === 0 && <p className="text-sm">Nobody is left out.</p>}
      {excluded.data && excluded.data.length > 0 && (
        <ul aria-label="Left out of stats" className="divide-line divide-y">
          {excluded.data.map((player) => (
            <li key={player.player_id} className="flex items-center justify-between gap-3 py-2">
              <span>{player.name}</span>
              <button
                type="button"
                disabled={change.isPending}
                onClick={() => change.mutate({ playerId: player.player_id, excluded: false })}
                className="text-brand text-sm font-semibold disabled:opacity-60"
              >
                Put back
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
