import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ModeSwitch } from '../../components/ModeSwitch';
import { Logo } from '../../components/TopMenu';
import { contactEmail, pageEmail } from '../../lib/contact';
import { env } from '../../lib/env';
import { imageUrl } from '../../lib/images';
import { usePublishedPosts } from '../blog/api';

/**
 * The pieces every signed-out home page shares (ADR 0026): the header, questions, the blog and
 * the footer, and the styles of their sections. Each home page puts its own story between them.
 */

export const WRAP = 'mx-auto w-full max-w-[85rem] px-6 lg:px-10';
export const SECTION_TITLE =
  'font-display text-4xl leading-none font-extrabold uppercase lg:text-5xl';
export const MAIN_ACTION =
  'bg-brand text-brand-ink cut font-display w-full px-6 py-3 text-center text-xl font-extrabold tracking-wide uppercase sm:w-auto';
export const SECOND_ACTION =
  'border-ink font-display w-full border-2 px-5 py-2.5 text-center text-xl font-bold tracking-wide uppercase sm:w-auto';
export const CHIP =
  'bg-accent text-accent-ink font-display self-start px-3 py-1 text-sm font-bold tracking-widest uppercase';
/** The faint slanted band behind a hero, as on the app's panels. */
export const STRIPE =
  'bg-brand pointer-events-none absolute inset-y-0 -right-[10%] w-1/2 -skew-x-[18deg] opacity-(--cr-panel-stripe)';

export function HomeHeader({ links }: { links: [href: string, label: string][] }) {
  return (
    <header className="bg-surface border-line border-b">
      <div className={`${WRAP} flex min-h-16 items-center gap-6`}>
        <Logo />
        <nav aria-label="Home page" className="hidden gap-1 lg:flex">
          {links.map(([href, label]) => (
            <a
              key={href}
              href={href}
              className="text-ink-muted hover:text-ink px-2 py-2 font-semibold"
            >
              {label}
            </a>
          ))}
          <Link to="/blog" className="text-ink-muted hover:text-ink px-2 py-2 font-semibold">
            Blog
          </Link>
        </nav>
        <div className="ml-auto flex items-center gap-3">
          <ModeSwitch />
          <Link
            to="/sign-in"
            className="bg-brand text-brand-ink cut font-display px-4 py-1.5 text-lg font-bold tracking-wide uppercase"
          >
            Sign in
          </Link>
        </div>
      </div>
    </header>
  );
}

export function Tick() {
  return (
    <svg
      aria-hidden="true"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      className="text-brand shrink-0"
    >
      <path d="M5 12l5 5L20 7" />
    </svg>
  );
}

export function Checks({ items }: { items: string[] }) {
  return (
    <ul className="text-ink-muted flex flex-wrap gap-x-6 gap-y-2 font-medium">
      {items.map((item) => (
        <li key={item} className="flex items-center gap-2">
          <Tick />
          {item}
        </li>
      ))}
    </ul>
  );
}

/** A score as the live page shows it. Marked as an example: it isn't a real match. */
export function ExampleScore() {
  const ball = 'flex size-8 items-center justify-center font-bold';
  return (
    <figure
      aria-label="An example of a live score"
      className="font-display bg-panel text-panel-ink rounded-card flex flex-col overflow-hidden shadow-xl"
    >
      <div className="flex items-center justify-between gap-3 px-4 py-2.5 font-bold tracking-wider">
        <span>EXAMPLE · SUNDAY LEAGUE</span>
        <span className="text-panel-muted">T8 · 8 A SIDE</span>
      </div>
      <div className="flex min-h-[72px] items-stretch">
        <span className="bg-brand text-brand-ink flex items-center px-4 text-3xl font-extrabold">
          LIO
        </span>
        <span className="bg-panel-row flex flex-1 items-center justify-between gap-3 px-4">
          <span className="font-score text-5xl leading-none font-extrabold">64-2</span>
          <span className="text-panel-muted text-xl font-semibold">6.3 OV</span>
        </span>
        <span className="text-panel-muted hidden items-center px-4 text-xl font-bold sm:flex">
          v TIG 81-7
        </span>
      </div>
      <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 px-4 py-2.5 text-lg font-semibold">
        <span>RAVI K. 38* (22)</span>
        <span>ARJUN S. 12 (9)</span>
        <span className="text-panel-muted">TEJAS M. 1.3-0-14-1</span>
      </div>
      <div className="bg-panel-row flex items-center gap-2 px-4 py-2.5 text-lg font-bold">
        <span className="text-panel-muted mr-1 font-semibold">THIS OVER</span>
        <span className={`${ball} border-panel-muted border-2`}>1</span>
        <span className={`${ball} bg-panel-four text-panel`}>4</span>
        <span className={`${ball} border-panel-muted border-2`}>•</span>
        <span className="text-panel-brand flex-1 text-right">NEED 18 OFF 9</span>
      </div>
      <figcaption className="bg-surface text-ink border-line border-x border-b px-4 py-3 font-sans text-base normal-case">
        Tejas to Ravi, <strong>FOUR!</strong> Driven hard through the covers.
      </figcaption>
    </figure>
  );
}

export type Question = { q: string; a: string };

export function Questions({ items }: { items: Question[] }) {
  return (
    <section id="questions" aria-labelledby="questions-title" className="flex flex-col">
      <h2 id="questions-title" className="font-display mb-4 text-4xl font-extrabold uppercase">
        Questions
      </h2>
      {items.map((item) => (
        <details key={item.q} className="border-line border-t py-3.5">
          <summary className="cursor-pointer text-lg font-bold">{item.q}</summary>
          <p className="text-ink-muted mt-2 leading-relaxed">{item.a}</p>
        </details>
      ))}
    </section>
  );
}

/** The three newest posts; nothing at all until the first one is out. */
export function FromTheBlog() {
  const posts = usePublishedPosts();
  const newest = posts.data?.slice(0, 3) ?? [];
  if (newest.length === 0) return null;
  return (
    <section aria-labelledby="blog-title" className={`${WRAP} flex flex-col gap-4 pb-14`}>
      <div className="flex items-baseline justify-between gap-4">
        <h2 id="blog-title" className="font-display text-4xl font-extrabold uppercase">
          From the blog
        </h2>
        <Link to="/blog" className="text-brand font-display font-bold tracking-wide uppercase">
          All posts
        </Link>
      </div>
      <ul className="grid gap-4 md:grid-cols-3">
        {newest.map((post) => (
          <li key={post.id}>
            <Link
              to={`/blog/${post.slug}`}
              className="bg-surface border-line rounded-card flex h-full flex-col overflow-hidden border"
            >
              {post.cover_path ? (
                <img
                  src={imageUrl(post.cover_path)}
                  alt=""
                  loading="lazy"
                  className="aspect-[1200/630] w-full object-cover"
                />
              ) : (
                <span aria-hidden="true" className="bg-panel aspect-[1200/630] w-full" />
              )}
              <span className="font-display p-4 text-xl font-bold">{post.title}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function HomeFooter({ action }: { action: ReactNode }) {
  return (
    <footer className="bg-panel text-panel-ink">
      <div className={`${WRAP} flex flex-wrap items-center justify-between gap-5 py-11`}>
        <p className="font-display text-4xl leading-none font-extrabold uppercase">
          Your next match, scored properly.
        </p>
        {action}
        <p className="text-panel-muted flex basis-full flex-wrap gap-x-6 gap-y-2 text-sm">
          <span className="font-display font-bold tracking-wider">CRICORAA</span>
          <Link to="/blog" className="underline">
            Blog
          </Link>
          <Link to="/privacy" className="underline">
            Privacy
          </Link>
          {contactEmail && (
            <a
              href={pageEmail(contactEmail, 'About Cricoraa', window.location.href, '')}
              className="underline"
            >
              Contact
            </a>
          )}
          <span>No betting. No fantasy.</span>
          {env.appEnv !== 'production' && <span>Environment: {env.appEnv}</span>}
        </p>
      </div>
    </footer>
  );
}
