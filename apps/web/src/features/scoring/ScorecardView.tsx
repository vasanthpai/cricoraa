import { parsePlayingConditions } from '@cricoraa/schema';
import { useState } from 'react';
import { Link } from 'react-router';
import type { InningsChart } from '../charts/charts';
import { MatchCharts } from '../charts/MatchCharts';
import { CommentaryFeed } from '../commentary/CommentaryFeed';
import type { CommentaryLine } from '../commentary/commentary';
import type { MatchDetails } from '../matches/api';
import type { ScoringChange } from '../matches/change-history';
import { corrections } from '../matches/fix-match';
import { battingFirst, describeConditions } from '../matches/setup';
import { ballStyle } from './describe-ball';
import { extrasText, type InningsCard } from './scorecard';
import type { DismissalPart } from './session';

type Tab = 'card' | 'comms' | 'overs' | 'charts' | 'squads' | 'info' | 'changes';

/**
 * The scorecard (one collapsible section per innings, the latest first and open), the overs,
 * and, when the match is given, both squads and the match details. Every number comes from
 * `scorecard()`; this file only lays it out, in the active theme.
 */
export function ScorecardView({
  cards,
  onEditBall,
  match,
  commentary,
  startOnCommentary = false,
  linkPlayers = false,
  changes = [],
  charts,
}: {
  cards: InningsCard[];
  /** When given, balls in the Overs tab can be tapped to edit them (by event position). */
  onEditBall?: (index: number) => void;
  /** Adds the Squads and Info tabs. */
  match?: MatchDetails;
  /** Adds the Commentary tab, first. */
  commentary?: CommentaryLine[];
  /** Opens on the commentary (match and live pages); the scorer's own card opens on the card. */
  startOnCommentary?: boolean;
  /** Links names to player pages. Never while scoring: a stray tap would leave the match. */
  linkPlayers?: boolean;
  /** Balls edited or taken back while scoring; with the match's own fixes, the Changes tab. */
  changes?: ScoringChange[];
  /** Adds the Charts tab (#68), after Overs. */
  charts?: { innings: InningsChart[]; ballsPerOver: number };
}) {
  const [tab, setTab] = useState<Tab>(startOnCommentary && commentary ? 'comms' : 'card');
  // Innings the viewer opened or closed; the rest follow the default (only the latest open).
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const latest = cards.at(-1)?.title;
  const isOpen = (title: string) => toggled[title] ?? title === latest;

  // Commentary in its own tab, never beside the card: a long match makes it very long.
  const tabs: [Tab, string][] = [
    ...(commentary ? ([['comms', 'Commentary']] as [Tab, string][]) : []),
    ['card', 'Scorecard'],
    ['overs', 'Overs'],
    ...(charts ? ([['charts', 'Charts']] as [Tab, string][]) : []),
    ...(match
      ? ([
          ['squads', 'Squads'],
          ['info', 'Info'],
        ] as [Tab, string][])
      : []),
    // Only when something changed: most matches never need it.
    ...(match && (changes.length > 0 || corrections(match).length > 0)
      ? ([['changes', 'Changes']] as [Tab, string][])
      : []),
  ];

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div
        role="tablist"
        aria-label="Scorecard view"
        className="border-line flex gap-1 overflow-x-auto border-b pb-2"
      >
        {tabs.map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={`rounded-tab font-display min-h-11 flex-1 shrink-0 border-b-[3px] px-3 lg:flex-none lg:px-5 text-base font-bold tracking-wide whitespace-nowrap uppercase ${
              tab === value
                ? 'bg-tab-on text-tab-on-ink border-tab-on-line'
                : 'text-ink-muted border-transparent'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {(tab === 'card' || tab === 'overs') &&
        (cards.length === 0 ? (
          <p className="text-ink-muted">No balls scored yet.</p>
        ) : (
          <>
            {tab === 'overs' && onEditBall && (
              <p className="text-ink-muted text-sm">Tap a ball to change or remove it.</p>
            )}
            {[...cards].reverse().map((card) => (
              <InningsSection
                key={card.title}
                card={card}
                open={isOpen(card.title)}
                onToggle={() => setToggled({ ...toggled, [card.title]: !isOpen(card.title) })}
              >
                {tab === 'card' ? (
                  <Card card={card} linkPlayers={linkPlayers} />
                ) : (
                  <Overs card={card} onEditBall={onEditBall} />
                )}
              </InningsSection>
            ))}
          </>
        ))}

      {tab === 'comms' && commentary && <CommentaryFeed lines={commentary} />}
      {tab === 'charts' && charts && (
        <MatchCharts innings={charts.innings} ballsPerOver={charts.ballsPerOver} />
      )}
      {tab === 'squads' && match && <Squads match={match} />}
      {tab === 'info' && match && <Info match={match} />}
      {tab === 'changes' && match && <Changes match={match} changes={changes} />}
    </div>
  );
}

function InningsSection({
  card,
  open,
  onToggle,
  children,
}: {
  card: InningsCard;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-label={card.title}
      className="bg-surface border-line rounded-card overflow-hidden border"
    >
      <h2>
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          className="bg-surface-muted flex min-h-14 w-full items-center justify-between gap-3 px-4 py-3 text-left"
        >
          <span className="font-display text-lg font-bold">{card.title}</span>
          <span className="flex items-center gap-2">
            <span className="font-score text-score text-xl font-bold">
              {card.runs}/{card.wickets}
            </span>
            <span className="text-ink-muted text-sm">({card.overs})</span>
            <svg
              aria-hidden="true"
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              className={`transition-transform ${open ? 'rotate-180' : ''}`}
            >
              <path d="M6 9l6 6 6-6" />
            </svg>
          </span>
        </button>
      </h2>
      {open && <div className="flex flex-col gap-3 px-3 pt-1 pb-4">{children}</div>}
    </section>
  );
}

const heading = 'text-ink-muted px-1 py-2 text-xs font-semibold uppercase tracking-wide';
const th = `${heading} text-right`;
const thLeft = `${heading} text-left`;
const td = 'px-1 py-2 text-right font-score';

function HowOut({ parts }: { parts: DismissalPart[] }) {
  return (
    <span className="block text-xs">
      {parts.map((part, i) => (
        <span
          key={i}
          className={
            part.role === 'fielder'
              ? 'text-fielder font-semibold'
              : part.role === 'bowler'
                ? 'text-bowler font-semibold'
                : 'text-ink-muted'
          }
        >
          {part.text}
        </span>
      ))}
    </span>
  );
}

function PlayerName({ id, name, link }: { id: string; name: string; link: boolean }) {
  if (!link) return name;
  return (
    <Link to={`/p/${id}`} className="hover:underline">
      {name}
    </Link>
  );
}

function Card({ card, linkPlayers }: { card: InningsCard; linkPlayers: boolean }) {
  return (
    <>
      <table className="w-full text-sm" aria-label={`${card.title} batting`}>
        <thead>
          <tr>
            <th className={thLeft}>Batter</th>
            <th className={th}>R</th>
            <th className={th}>B</th>
            <th className={th}>4s</th>
            <th className={th}>6s</th>
            <th className={th}>SR</th>
          </tr>
        </thead>
        <tbody>
          {card.batting.map((b) => (
            <tr key={b.playerId} className="border-line border-t">
              <td className="px-1 py-2 align-top">
                <span className="font-semibold">
                  <PlayerName id={b.playerId} name={b.name} link={linkPlayers} />
                </span>
                <HowOut parts={b.howOutParts} />
              </td>
              <td className={`${td} text-base font-bold`}>
                {b.runs}
                {b.notOut ? '*' : ''}
              </td>
              <td className={td}>{b.balls}</td>
              <td className={td}>{b.fours}</td>
              <td className={td}>{b.sixes}</td>
              <td className={`${td} text-ink-muted`}>{b.strikeRate}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl className="flex flex-col text-sm">
        <div className="border-line flex justify-between gap-2 border-t px-1 py-2">
          <dt className="text-extra font-semibold">Extras</dt>
          <dd className="text-extra font-score">{extrasText(card)}</dd>
        </div>
        <div className="bg-surface-muted rounded-button flex items-baseline justify-between gap-2 px-2 py-2">
          <dt className="font-display text-base font-bold">Total</dt>
          <dd>
            <span className="font-score text-base font-bold">
              {card.runs}/{card.wickets}
            </span>{' '}
            <span className="text-ink-muted text-xs">
              ({card.overs} ov, RR {card.runRate})
            </span>
          </dd>
        </div>
        {card.didNotBat.length > 0 && (
          <div className="px-1 pt-3">
            <dt className="inline font-semibold">{card.closed ? 'Did not bat' : 'Yet to bat'}: </dt>
            <dd className="text-ink-muted inline">{card.didNotBat.join(', ')}</dd>
          </div>
        )}
        {card.fallOfWickets.length > 0 && (
          <div className="px-1 pt-2">
            <dt className="inline font-semibold">Fall of wickets: </dt>
            <dd className="text-ink-muted inline">
              {card.fallOfWickets
                .map((f) => `${f.wicket}-${f.runs} (${f.name}, ${f.overs})`)
                .join(', ')}
            </dd>
          </div>
        )}
      </dl>

      {card.bowling.length > 0 && (
        <table className="mt-1 w-full text-sm" aria-label={`${card.title} bowling`}>
          <thead>
            <tr>
              <th className={thLeft}>Bowler</th>
              <th className={th}>O</th>
              <th className={th}>M</th>
              <th className={th}>R</th>
              <th className={th}>W</th>
              <th className={th}>Econ</th>
              <th className={th}>Wd</th>
              <th className={th}>Nb</th>
            </tr>
          </thead>
          <tbody>
            {card.bowling.map((b) => (
              <tr key={b.playerId} className="border-line border-t">
                <td className="text-bowler px-1 py-2 font-semibold">
                  <PlayerName id={b.playerId} name={b.name} link={linkPlayers} />
                </td>
                <td className={td}>{b.overs}</td>
                <td className={td}>{b.maidens}</td>
                <td className={td}>{b.runs}</td>
                <td className={`${td} text-wicket font-bold`}>{b.wickets}</td>
                <td className={`${td} text-ink-muted`}>{b.economy}</td>
                <td className={`${td} text-ink-muted`}>{b.wides}</td>
                <td className={`${td} text-ink-muted`}>{b.noBalls}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

function Overs({
  card,
  onEditBall,
}: {
  card: InningsCard;
  onEditBall?: ((index: number) => void) | undefined;
}) {
  if (card.overList.length === 0) return <p className="text-ink-muted text-sm">No balls yet.</p>;
  return (
    <ol className="flex flex-col" aria-label={`${card.title} overs`}>
      {[...card.overList].reverse().map((over) => (
        <li
          key={over.number}
          aria-label={`Over ${over.number}`}
          className="border-line flex flex-col gap-2 border-t py-3 first:border-0"
        >
          <p className="flex justify-between text-sm">
            <span>
              <strong className="font-display">Over {over.number}</strong>{' '}
              <span className="text-bowler font-semibold">{over.bowler}</span>
            </span>
            <span>
              <strong className="font-score">{over.runs}</strong> run{over.runs === 1 ? '' : 's'} ·{' '}
              <span className="font-score text-ink-muted">{over.score}</span>
            </span>
          </p>
          <ol className="flex flex-wrap gap-1.5">
            {over.balls.map((label, i) => {
              const style = `rounded-button flex h-8 min-w-8 items-center justify-center border-2 px-1 text-xs font-bold ${ballStyle(label)}`;
              const index = over.ballIndexes[i];
              return (
                <li key={i}>
                  {onEditBall && index !== undefined ? (
                    <button
                      type="button"
                      onClick={() => onEditBall(index)}
                      aria-label={`Edit over ${over.number} delivery ${i + 1}: ${label}`}
                      className={`${style} min-h-11 min-w-11`}
                    >
                      {label}
                    </button>
                  ) : (
                    <span className={style}>{label}</span>
                  )}
                </li>
              );
            })}
          </ol>
        </li>
      ))}
    </ol>
  );
}

/** Playing XI (as scored) and the rest of the squad on the bench, for each team. */
function Squads({ match }: { match: MatchDetails }) {
  const sides = [match.home, match.away].map((team) => {
    const xi = match.match_players
      .filter((entry) => entry.team_id === team.id)
      .sort((a, b) => a.players.name.localeCompare(b.players.name));
    const inXi = new Set(xi.map((entry) => entry.players.id));
    // Older saved copies of a match have no squad: the bench is then simply not shown.
    const squad = 'team_players' in team ? (team.team_players ?? []) : [];
    // Past players aren't on the bench. Older saved copies have no `left_at`: all are current.
    const bench = squad
      .filter((entry) => !('left_at' in entry && entry.left_at))
      .map((entry) => entry.players)
      .filter((player): player is { id: string; name: string } => !!player && !inXi.has(player.id))
      .sort((a, b) => a.name.localeCompare(b.name));
    return { team, xi, bench };
  });
  return (
    <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
      {sides.map(({ team, xi, bench }) => (
        <section
          key={team.id}
          aria-label={`${team.name} squad`}
          className="bg-surface border-line rounded-card flex flex-col gap-2 border p-4"
        >
          <h2 className="font-display text-lg font-bold">{team.name}</h2>
          <table className="w-full text-sm" aria-label={`${team.name} playing XI`}>
            <thead>
              <tr>
                <th className={`${thLeft} w-8`}>#</th>
                <th className={thLeft}>Playing XI</th>
              </tr>
            </thead>
            <tbody>
              {xi.map((entry, i) => (
                <tr key={entry.players.id} className="border-line border-t">
                  <td className="text-ink-muted font-score px-1 py-2">{i + 1}</td>
                  <td className="px-1 py-2 font-medium">
                    {entry.players.name}
                    {entry.is_captain && <span className="text-ink-muted"> (c)</span>}
                    {entry.is_keeper && <span className="text-ink-muted"> (wk)</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {bench.length > 0 && (
            <>
              <h3 className="text-ink-muted mt-2 text-xs font-semibold tracking-wide uppercase">
                Bench
              </h3>
              <ul className="flex flex-wrap gap-2" aria-label={`${team.name} bench`}>
                {bench.map((player) => (
                  <li
                    key={player.id}
                    className="bg-surface-muted rounded-tab px-3 py-1.5 text-sm font-semibold"
                  >
                    {player.name}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      ))}
    </div>
  );
}

/** Format, local rules, toss, ground and date. */
function Info({ match }: { match: MatchDetails }) {
  const conditions = parsePlayingConditions(match.playing_conditions);
  const team = { home: match.home, away: match.away };
  const rows: [string, string][] = [
    ['Format', conditions.name],
    ['Rules', describeConditions(conditions)],
    ...(match.toss
      ? ([
          [
            'Toss',
            `${team[match.toss.winner].name} won and chose to ${match.toss.choice}; ${team[battingFirst(match.toss)].name} batted first`,
          ],
        ] as [string, string][])
      : []),
    ...(match.ground ? ([['Ground', match.ground]] as [string, string][]) : []),
    [
      'Date',
      new Date(match.created_at).toLocaleDateString('en-IN', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }),
    ],
  ];
  return (
    <section
      aria-label="Match info"
      className="bg-surface border-line rounded-card flex max-w-3xl flex-col gap-3 border p-4"
    >
      <h2 className="font-display text-lg font-bold">Match info</h2>
      <dl className="grid grid-cols-[6rem_1fr] gap-x-3 gap-y-2 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-ink-muted">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

const when = (at: string) =>
  new Date(at).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });

/**
 * Everything changed after the fact, so anyone can see the record was not quietly rewritten:
 * the toss, the XIs and support fixes (with when), then balls edited or taken back.
 */
function Changes({ match, changes }: { match: MatchDetails; changes: ScoringChange[] }) {
  const setup = corrections(match);
  return (
    <section aria-label="Changes" className="flex max-w-3xl flex-col gap-5 text-sm">
      {setup.length > 0 && (
        <div>
          <h3 className="font-semibold">Toss, teams and support fixes</h3>
          <ul className="text-ink-muted mt-1 flex flex-col gap-1">
            {setup.map((correction) => (
              <li key={correction.key}>
                {correction.text} · {when(correction.at)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {changes.length > 0 && (
        <div>
          <h3 className="font-semibold">While scoring</h3>
          <ol className="text-ink-muted mt-1 flex flex-col gap-1">
            {changes.map((change) => (
              <li key={change.key}>{change.text}</li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
