import { useEffect, useMemo } from 'react';
import { Link, useParams } from 'react-router';
import { PageNotAvailable } from '../../components/PageNotAvailable';
import { PublicFooter } from '../../components/PublicFooter';
import { imageUrl } from '../../lib/images';
import { ShareLink } from '../live/ShareLiveLink';
import { usePostBySlug, usePublishedPosts } from './api';
import { mentionedPages, parseMarkdown } from './markdown';
import { PostBody } from './PostBody';
import { postState, readingMinutes, type Post } from './posts';

/** The blog's pages: wide for the list and the post with its side column. */
const BLOG_PAGE =
  'mx-auto flex min-h-dvh max-w-md flex-col gap-6 p-6 md:max-w-3xl lg:max-w-6xl lg:py-10';

/** The navy stripe on panels. */
const STRIPE =
  'bg-brand pointer-events-none absolute inset-y-0 -right-16 w-1/3 -skew-x-[18deg] opacity-(--cr-panel-stripe)';

const postDate = (post: Post) =>
  new Date(post.publish_at ?? post.updated_at).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

/** "21 December 2026 · 4 min read". */
const postMeta = (post: Post) => `${postDate(post)} · ${readingMinutes(post.body)} min read`;

/** The cover, or a navy panel with the date when the post has none. */
function Cover({
  post,
  className = '',
  hideOnPhone = false,
}: {
  post: Post;
  className?: string;
  /** For a panel only: it adds length on a phone without telling anything. */
  hideOnPhone?: boolean;
}) {
  if (post.cover_path) {
    return (
      <img
        src={imageUrl(post.cover_path)}
        alt=""
        loading="lazy"
        className={`aspect-[1200/630] w-full object-cover ${className}`}
      />
    );
  }
  const date = new Date(post.publish_at ?? post.updated_at);
  return (
    <div
      aria-hidden="true"
      className={`bg-panel text-panel-ink relative ${hideOnPhone ? 'hidden md:flex' : 'flex'} aspect-[1200/630] w-full flex-col justify-end overflow-hidden p-4 ${className}`}
    >
      <span className={STRIPE} />
      <span className="text-panel-muted font-display relative text-sm font-bold tracking-wider uppercase">
        Cricoraa blog
      </span>
      <span className="font-display relative text-4xl leading-none font-extrabold uppercase">
        {date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
      </span>
    </div>
  );
}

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
    <main className={BLOG_PAGE}>
      <header className="bg-panel text-panel-ink p-panel rounded-card relative flex flex-col gap-2 overflow-hidden">
        <span className={STRIPE} />
        <p className="bg-accent text-accent-ink font-display relative self-start px-2 py-0.5 text-sm font-bold tracking-wider uppercase">
          Match stories · stats
        </p>
        <h1 className="font-display relative text-4xl leading-none font-extrabold tracking-wide uppercase lg:text-5xl">
          The Cricoraa blog
        </h1>
        <p className="text-panel-muted relative">
          Stories from grassroots cricket, worked out from every ball scored.
        </p>
      </header>
      {posts.isPending && <p className="text-ink-muted">Loading posts…</p>}
      {posts.isError && (
        <p role="alert" className="text-wicket">
          Couldn’t load the posts. Check your connection and try again.
        </p>
      )}
      {posts.data?.length === 0 && <p>No posts yet. The first stories are on their way.</p>}
      {posts.data && posts.data.length > 0 && (
        <ul aria-label="Posts" className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {posts.data.map((post, index) => (
            // The newest post is the featured one: across the whole row, cover beside the text.
            <li key={post.id} className={index === 0 ? 'md:col-span-2 lg:col-span-3' : ''}>
              <Link
                to={`/blog/${post.slug}`}
                className={`bg-surface border-line rounded-card flex h-full flex-col overflow-hidden border ${
                  index === 0 ? 'lg:flex-row' : ''
                }`}
              >
                <Cover
                  post={post}
                  className={index === 0 ? 'lg:w-3/5' : ''}
                  hideOnPhone={index > 0}
                />
                <div
                  className={`flex flex-col gap-2 p-4 ${index === 0 ? 'lg:flex-1 lg:justify-center lg:p-8' : ''}`}
                >
                  {index === 0 && (
                    <p className="text-ink-muted font-display text-sm font-bold tracking-wider uppercase">
                      Newest
                    </p>
                  )}
                  <h2
                    className={`font-display leading-tight font-bold ${index === 0 ? 'text-3xl lg:text-4xl' : 'text-xl'}`}
                  >
                    {post.title}
                  </h2>
                  {post.summary && <p className="text-ink-muted line-clamp-3">{post.summary}</p>}
                  <p className="text-ink-muted text-sm">{postMeta(post)}</p>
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
  const others = usePublishedPosts();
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
  const readNext = (others.data ?? []).filter((other) => other.id !== p.id).slice(0, 3);
  const asideList = 'bg-surface border-line rounded-card divide-line divide-y border';
  return (
    <main className={BLOG_PAGE}>
      <Link to="/blog" className="text-brand self-start text-sm font-semibold">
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
      <div className="flex flex-col gap-8 lg:grid lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-start lg:gap-12">
        <article className="flex flex-col gap-5">
          <header className="flex flex-col gap-3">
            <h1 className="font-display text-4xl leading-none font-extrabold tracking-wide uppercase lg:text-5xl">
              {p.title}
            </h1>
            {p.summary && <p className="text-ink-muted text-lg">{p.summary}</p>}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-ink-muted text-sm">{postMeta(p)}</p>
              <ShareLink
                url={postUrl(p.slug)}
                what="blogPost"
                text={p.title}
                label="Share this post"
                className="bg-brand text-brand-ink cut font-display px-4 py-2 font-bold tracking-wide uppercase"
              />
            </div>
          </header>
          {p.cover_path && <Cover post={p} className="rounded-card" />}
          <div className="max-w-[68ch]">
            <PostBody blocks={blocks} />
          </div>
        </article>
        <aside className="flex flex-col gap-6">
          {mentioned.length > 0 && (
            <nav aria-label="In this post" className="flex flex-col gap-3">
              <h2 className="text-lg font-bold">In this post</h2>
              <ul className={asideList}>
                {mentioned.map((page) => (
                  <li key={page.href}>
                    <Link to={page.href} className="block px-4 py-3 font-semibold">
                      {page.text}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}
          {readNext.length > 0 && (
            <nav aria-label="Read next" className="flex flex-col gap-3">
              <h2 className="text-lg font-bold">Read next</h2>
              <ul className={asideList}>
                {readNext.map((other) => (
                  <li key={other.id}>
                    <Link to={`/blog/${other.slug}`} className="block px-4 py-3">
                      <span className="block font-semibold">{other.title}</span>
                      <span className="text-ink-muted text-sm">{postDate(other)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </aside>
      </div>
      <PublicFooter>Stories from</PublicFooter>
    </main>
  );
}
