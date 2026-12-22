import { useEffect, useMemo } from 'react';
import { Link, useParams } from 'react-router';
import { PageNotAvailable } from '../../components/PageNotAvailable';
import { PublicFooter } from '../../components/PublicFooter';
import { imageUrl } from '../../lib/images';
import { ShareLink } from '../live/ShareLiveLink';
import { usePostBySlug, usePublishedPosts } from './api';
import { mentionedPages, parseMarkdown } from './markdown';
import { PostBody } from './PostBody';
import { postState, type Post } from './posts';

/** Reading width: long lines are hard to follow, even on a computer. */
const READING = 'mx-auto flex min-h-dvh max-w-2xl flex-col gap-6 p-6 lg:py-10';

const postDate = (post: Post) =>
  new Date(post.publish_at ?? post.updated_at).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

export const postUrl = (slug: string) => `${window.location.origin}/blog/${slug}`;

/** The tab's title while the page is open; the Pages Function sets it for link previews. */
function useTitle(title: string | null) {
  useEffect(() => {
    if (!title) return;
    const before = document.title;
    document.title = title;
    return () => {
      document.title = before;
    };
  }, [title]);
}

/** `/blog`: the newest posts. Public, no sign-in. */
export function BlogIndex() {
  const posts = usePublishedPosts();
  useTitle('Blog · Cricoraa');
  return (
    <main className={READING}>
      <header>
        <h1 className="text-3xl font-bold">Blog</h1>
        <p className="text-ink-muted">Match stories and figures from grassroots cricket.</p>
      </header>
      {posts.isPending && <p className="text-ink-muted">Loading posts…</p>}
      {posts.isError && (
        <p role="alert" className="text-wicket">
          Couldn’t load the posts. Check your connection and try again.
        </p>
      )}
      {posts.data?.length === 0 && <p>No posts yet. The first stories are on their way.</p>}
      {posts.data && posts.data.length > 0 && (
        <ul aria-label="Posts" className="flex flex-col gap-4">
          {posts.data.map((post) => (
            <li key={post.id}>
              <Link
                to={`/blog/${post.slug}`}
                className="bg-surface border-line rounded-card flex flex-col overflow-hidden border"
              >
                {post.cover_path && (
                  <img
                    src={imageUrl(post.cover_path)}
                    alt=""
                    loading="lazy"
                    className="aspect-[1200/630] w-full object-cover"
                  />
                )}
                <div className="flex flex-col gap-1 p-4">
                  <h2 className="text-xl font-bold">{post.title}</h2>
                  {post.summary && <p className="text-ink-muted line-clamp-2">{post.summary}</p>}
                  <p className="text-ink-muted text-sm">{postDate(post)}</p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <PublicFooter>Stories from</PublicFooter>
    </main>
  );
}

/** `/blog/<slug>`: one post, its stats blocks counted live. */
export function BlogPost() {
  const { slug = '' } = useParams();
  const post = usePostBySlug(slug);
  useTitle(post.data ? `${post.data.title} · Cricoraa` : null);
  const blocks = useMemo(() => parseMarkdown(post.data?.body ?? ''), [post.data?.body]);

  if (post.isPending) return <p className="text-ink-muted mx-auto max-w-2xl p-6">Loading…</p>;
  if (post.data === null) return <PageNotAvailable />;
  if (!post.data) {
    return (
      <main className="mx-auto flex max-w-md flex-col gap-4 p-6">
        <h1 className="text-xl font-bold">Couldn’t load this post</h1>
        <p className="text-ink-muted">Check your connection and try again.</p>
        <Link to="/blog" className="text-brand font-semibold">
          All posts
        </Link>
      </main>
    );
  }

  const p = post.data;
  // Only admins can open a post that isn't out yet (RLS); they see what readers will.
  const state = postState(p, new Date());
  const mentioned = mentionedPages(blocks);
  return (
    <main className={READING}>
      <Link to="/blog" className="text-brand text-sm font-semibold">
        ← All posts
      </Link>
      {state !== 'published' && (
        <p role="status" className="border-extra rounded-card border p-3 text-sm">
          {state === 'draft' ? 'A draft' : 'Scheduled'}: only admins can see this page.{' '}
          <Link to={`/admin/blog/${p.id}`} className="text-brand font-semibold">
            Edit
          </Link>
        </p>
      )}
      <article className="flex flex-col gap-5">
        <header className="flex flex-col gap-3">
          <h1 className="text-3xl font-bold lg:text-4xl">{p.title}</h1>
          {p.summary && <p className="text-ink-muted text-lg">{p.summary}</p>}
          <p className="text-ink-muted text-sm">{postDate(p)}</p>
        </header>
        {p.cover_path && (
          <img
            src={imageUrl(p.cover_path)}
            alt=""
            className="rounded-card aspect-[1200/630] w-full object-cover"
          />
        )}
        <PostBody blocks={blocks} />
      </article>
      {mentioned.length > 0 && (
        <nav aria-label="In this post" className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">In this post</h2>
          <ul className="flex flex-col gap-1">
            {mentioned.map((page) => (
              <li key={page.href}>
                <Link to={page.href} className="text-brand font-semibold">
                  {page.text}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <ShareLink
        url={postUrl(p.slug)}
        what="blogPost"
        text={p.title}
        label="Share this post"
        className="bg-brand text-brand-ink rounded-button self-start px-4 py-2 text-sm font-semibold"
      />
      <PublicFooter>Stories from</PublicFooter>
    </main>
  );
}
