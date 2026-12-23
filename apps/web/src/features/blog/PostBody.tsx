import { Fragment, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useBlogStat } from './api';
import { type Block, type Inline, type StatsQuery } from './markdown';
import { rowText, statsTitle, type StatsRow } from './stats';

/** A post's body, from its Markdown blocks. Shared by the editor preview and the blog pages. */
export function PostBody({
  blocks,
  writer = false,
  renderRowAction,
}: {
  blocks: Block[];
  /** The editor shows what is wrong with a block; readers never see a broken one. */
  writer?: boolean;
  renderRowAction?: (row: StatsRow) => ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 leading-relaxed">
      {blocks.map((block, i) => (
        <BlockView key={i} block={block} writer={writer} renderRowAction={renderRowAction} />
      ))}
    </div>
  );
}

function BlockView({
  block,
  writer,
  renderRowAction,
}: {
  block: Block;
  writer: boolean;
  renderRowAction?: (row: StatsRow) => ReactNode;
}) {
  switch (block.type) {
    case 'heading':
      return block.level === 2 ? (
        <h2 className="font-display mt-2 text-2xl font-bold uppercase">
          <Inlines nodes={block.children} />
        </h2>
      ) : (
        <h3 className="text-lg font-semibold">
          <Inlines nodes={block.children} />
        </h3>
      );
    case 'paragraph':
      return (
        <p>
          <Inlines nodes={block.children} />
        </p>
      );
    case 'quote':
      return (
        <blockquote className="bg-surface border-accent font-display border-l-4 px-4 py-3 text-xl font-bold">
          <Inlines nodes={block.children} />
        </blockquote>
      );
    case 'list': {
      const items = block.items.map((item, i) => (
        <li key={i}>
          <Inlines nodes={item} />
        </li>
      ));
      return block.ordered ? (
        <ol className="list-decimal pl-6">{items}</ol>
      ) : (
        <ul className="list-disc pl-6">{items}</ul>
      );
    }
    case 'image':
      return <img src={block.src} alt={block.alt} loading="lazy" className="rounded-card w-full" />;
    case 'code':
      return (
        <pre className="bg-surface-muted rounded-card overflow-x-auto p-3 text-sm">
          <code>{block.text}</code>
        </pre>
      );
    case 'stats':
      return <StatsBlock query={block.query} writer={writer} renderRowAction={renderRowAction} />;
    case 'statsError':
      return writer ? (
        <p role="alert" className="border-wicket text-wicket rounded-card border p-3 text-sm">
          Stats block: {block.message}
        </p>
      ) : null;
  }
}

function Inlines({ nodes }: { nodes: Inline[] }) {
  return (
    <>
      {nodes.map((node, i) => {
        switch (node.type) {
          case 'text':
            return <Fragment key={i}>{node.text}</Fragment>;
          case 'code':
            return (
              <code key={i} className="bg-surface-muted rounded px-1 text-sm">
                {node.text}
              </code>
            );
          case 'strong':
            return (
              <strong key={i}>
                <Inlines nodes={node.children} />
              </strong>
            );
          case 'em':
            return (
              <em key={i}>
                <Inlines nodes={node.children} />
              </em>
            );
          case 'link':
            return node.href.startsWith('/') ? (
              <Link key={i} to={node.href} className="text-brand font-semibold underline">
                <Inlines nodes={node.children} />
              </Link>
            ) : (
              <a
                key={i}
                href={node.href}
                rel="noopener noreferrer nofollow"
                className="text-brand font-semibold underline"
              >
                <Inlines nodes={node.children} />
              </a>
            );
        }
      })}
    </>
  );
}

/** Live figures from public matches, as `blog_stat` counts them. */
export function StatsBlock({
  query,
  writer,
  renderRowAction,
}: {
  query: StatsQuery;
  writer: boolean;
  renderRowAction?: (row: StatsRow) => ReactNode;
}) {
  const answer = useBlogStat(query);
  const title = statsTitle(query);
  return (
    <section aria-label={title} className="bg-surface border-line rounded-card border p-4">
      <h3 className="text-ink-muted text-sm font-semibold">{title}</h3>
      {answer.isPending && <p className="text-ink-muted text-sm">Counting…</p>}
      {answer.isError &&
        (writer ? (
          <p role="alert" className="text-wicket text-sm">
            {answer.error instanceof Error && answer.error.message
              ? answer.error.message
              : 'Couldn’t count these figures.'}
          </p>
        ) : (
          <p className="text-ink-muted text-sm">These figures aren’t available right now.</p>
        ))}
      {answer.data &&
        ('value' in answer.data ? (
          <p className="font-score text-score text-4xl font-bold">
            {answer.data.value.toLocaleString('en-IN')}
          </p>
        ) : answer.data.rows.length === 0 ? (
          <p className="text-ink-muted text-sm">No matches count for this yet.</p>
        ) : (
          <ol className="divide-line mt-2 divide-y">
            {answer.data.rows.map((row, i) => {
              const text = rowText(query, row);
              return (
                <li key={i} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className="font-semibold">
                      {i + 1}.{' '}
                      {row.player && row.playerId ? (
                        <Link to={`/p/${row.playerId}`} className="underline">
                          {text.who}
                        </Link>
                      ) : (
                        text.who
                      )}
                    </p>
                    <p className="text-ink-muted text-sm">
                      {row.matchId ? (
                        <Link to={`/m/${row.matchId}`} className="underline">
                          {text.detail}
                        </Link>
                      ) : (
                        text.detail
                      )}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <p className="font-score text-lg font-semibold">{text.figure}</p>
                    {renderRowAction?.(row)}
                  </div>
                </li>
              );
            })}
          </ol>
        ))}
    </section>
  );
}
