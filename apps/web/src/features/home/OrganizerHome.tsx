import { Link } from 'react-router';
import { LiveAndRecent } from './LiveAndRecent';
import {
  CHIP,
  Checks,
  ExampleScore,
  FromTheBlog,
  HomeFooter,
  HomeHeader,
  MAIN_ACTION,
  Questions,
  SECOND_ACTION,
  SECTION_TITLE,
  STRIPE,
  WRAP,
  type Question,
} from './parts';

/**
 * Home page L, "Run the whole tournament" (ADR 0026): for the organizers Cricoraa is built
 * for. Leads with a tournament page, then the organizer's whole job, today and with Cricoraa.
 * Only what the app already does; examples are marked as examples.
 */
export function OrganizerHome() {
  return (
    <div className="bg-bg text-ink min-h-dvh">
      <HomeHeader
        links={[
          ['#job', 'The whole job'],
          ['#season', 'How a season runs'],
          ['#questions', 'Questions'],
        ]}
      />
      <main>
        <Hero />
        <LiveAndRecent />
        <WholeJob />
        <Season />
        <WhatEveryoneSees />
        <div className={`${WRAP} grid gap-12 py-14 lg:grid-cols-2`}>
          <AlsoFor />
          <Questions items={QUESTIONS} />
        </div>
        <FromTheBlog />
      </main>
      <HomeFooter
        action={
          <Link
            to="/tournaments/new"
            className="bg-accent text-accent-ink cut font-display px-6 py-3 text-xl font-extrabold tracking-wide uppercase"
          >
            Create a tournament
          </Link>
        }
      />
    </div>
  );
}

function Hero() {
  return (
    <section aria-label="Cricoraa" className="relative overflow-hidden">
      <span aria-hidden="true" className={STRIPE} />
      <div
        className={`${WRAP} relative grid items-center gap-10 py-12 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:py-20`}
      >
        <div className="flex flex-col gap-5">
          <p className={CHIP}>For tournament organizers</p>
          <h1 className="font-display text-5xl leading-[0.94] font-extrabold uppercase lg:text-7xl">
            <span className="sr-only">Cricoraa: </span>
            Run the whole tournament <span className="text-brand">from one phone.</span>
          </h1>
          <p className="text-ink-muted max-w-xl text-lg leading-relaxed">
            Fixtures, scorers, the points table with NRR, who goes through and the awards. Your
            teams and their fans follow it all from one link.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link to="/tournaments/new" className={MAIN_ACTION}>
              Create a tournament
            </Link>
            <Link to="/demo" className={SECOND_ACTION}>
              Try the demo scorer
            </Link>
          </div>
          <Checks items={['Free', 'Works without internet', 'Any format, any local rule']} />
        </div>
        <ExampleTournament />
      </div>
    </section>
  );
}

const TABLE = [
  { team: 'Lions', points: 10, nrr: '+1.84' },
  { team: 'Tigers', points: 8, nrr: '+0.61' },
  { team: 'Eagles', points: 8, nrr: '+0.20' },
  { team: 'Royals', points: 6, nrr: '−0.32' },
];

/** A tournament page as the app shows it. Marked as an example: it isn't a real tournament. */
function ExampleTournament() {
  return (
    <figure
      aria-label="An example of a tournament page"
      className="bg-surface border-line rounded-card flex flex-col overflow-hidden border shadow-xl"
    >
      <div className="bg-panel text-panel-ink flex items-center gap-4 px-5 py-4">
        <span
          aria-hidden="true"
          className="bg-accent text-accent-ink cut font-display flex size-13 shrink-0 items-center justify-center text-xl font-extrabold"
        >
          SL
        </span>
        <span className="flex flex-col">
          <span className="text-panel-brand font-display text-sm font-bold tracking-wider">
            EXAMPLE · MATCH 19 OF 28
          </span>
          <span className="font-display text-3xl leading-none font-extrabold uppercase">
            Sunday League 2026
          </span>
        </span>
      </div>
      <div className="divide-line grid sm:grid-cols-[1.3fr_1fr] sm:divide-x">
        <div className="flex flex-col px-5 py-4">
          <span className="font-display font-bold uppercase">Table</span>
          <table className="mt-1 w-full text-sm">
            <caption className="sr-only">Points and net run rate</caption>
            <tbody>
              {TABLE.map((row, index) => (
                <tr
                  key={row.team}
                  className={`border-line border-t ${index < 2 ? 'font-bold' : ''} ${
                    index === 1 ? 'border-b-brand border-b-2 border-dashed' : ''
                  }`}
                >
                  <td className="py-1.5">
                    {index + 1} {row.team}
                  </td>
                  <td className="py-1.5 text-right tabular-nums">
                    {row.points} · {row.nrr}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <span className="text-ink-muted mt-2 text-xs">The top 2 go to the final</span>
        </div>
        <div className="border-line flex flex-col gap-2 border-t px-5 py-4 text-sm sm:border-t-0">
          <span className="font-display text-base font-bold uppercase">Next</span>
          <span>
            <strong>Royals v Eagles</strong>
            <span className="text-ink-muted block">Sun 8:00 · scorer Kiran</span>
          </span>
          <span>
            <strong>Tigers v Lions</strong>
            <span className="text-ink-muted block">Sun 10:30 · Maidan</span>
          </span>
        </div>
      </div>
    </figure>
  );
}

const JOBS = [
  {
    job: 'Local rules',
    today: 'Argued on the ground',
    cricoraa: 'Set once for the tournament; every ball follows them',
  },
  {
    job: 'Fixtures and groups',
    today: 'A notebook or a spreadsheet',
    cricoraa: 'Round robin, groups, knockouts and playoffs, made for you',
  },
  {
    job: 'Scoring every match',
    today: 'Paper scorebooks, lost pages',
    cricoraa: 'A scorer link per match, ball by ball, even with no signal',
  },
  {
    job: 'Points table and NRR',
    today: 'Calculators and arguments',
    cricoraa: 'Updated after every ball, tie-breakers included',
  },
  {
    job: 'Who goes through',
    today: '“What do we need?” on WhatsApp',
    cricoraa: 'The match calculator shows what each team needs',
  },
  {
    job: 'Awards and the summary',
    today: 'Counted by hand at the end',
    cricoraa: 'Suggested from the stats; one card to share',
  },
];

function WholeJob() {
  const head = 'font-display px-4 py-3 text-left text-sm tracking-wider uppercase';
  return (
    <section id="job" aria-labelledby="job-title" className={`${WRAP} flex flex-col gap-6 pt-14`}>
      <h2 id="job-title" className={SECTION_TITLE}>
        The organizer’s whole job, in one place
      </h2>
      <table className="bg-surface border-line rounded-card w-full border">
        <thead>
          <tr className="border-line border-b">
            <th scope="col" className={`${head} text-ink-muted`}>
              The job
            </th>
            <th scope="col" className={`${head} text-ink-muted hidden md:table-cell`}>
              How it’s done today
            </th>
            <th scope="col" className={`${head} text-brand border-l-brand border-l-4`}>
              With Cricoraa
            </th>
          </tr>
        </thead>
        <tbody>
          {JOBS.map((row) => (
            <tr key={row.job} className="border-line border-b last:border-b-0">
              <th scope="row" className="px-4 py-3.5 text-left align-top font-bold">
                {row.job}
              </th>
              <td className="text-ink-muted hidden px-4 py-3.5 align-top md:table-cell">
                {row.today}
              </td>
              <td className="border-l-brand border-l-4 px-4 py-3.5 align-top font-semibold">
                {row.cricoraa}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

const SEASON = [
  {
    when: 'Day 1',
    title: 'Create it',
    text: 'Name, format, points and the structure: a league, groups or knockouts.',
  },
  {
    when: 'That week',
    title: 'Teams join',
    text: 'Send each captain a link. They add their own squads.',
  },
  {
    when: 'Match days',
    title: 'Score and share',
    text: 'A scorer link per match. The table moves after every ball.',
  },
  {
    when: 'The final',
    title: 'Crown them',
    text: 'Awards from the stats and one summary card for the group.',
  },
];

function Season() {
  return (
    <section
      id="season"
      aria-labelledby="season-title"
      className={`${WRAP} flex flex-col gap-6 py-14`}
    >
      <h2 id="season-title" className={SECTION_TITLE}>
        From first message to the final
      </h2>
      <ol className="bg-surface border-line rounded-card divide-line grid divide-y border md:grid-cols-4 md:divide-x md:divide-y-0">
        {SEASON.map((step) => (
          <li key={step.title} className="flex flex-col gap-2 p-5">
            <span className="text-brand font-display text-sm font-extrabold tracking-widest uppercase">
              {step.when}
            </span>
            <h3 className="font-display text-2xl leading-none font-extrabold uppercase">
              {step.title}
            </h3>
            <p className="text-ink-muted leading-relaxed">{step.text}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

const SEEN = [
  'The live score and commentary, ball by ball',
  'Scorecards with every dismissal and extra',
  'The points table, and what each team needs',
  'Player pages, leaderboards and awards',
];

/** What the teams and fans get, without signing in. */
function WhatEveryoneSees() {
  return (
    <section aria-labelledby="seen-title" className="bg-panel text-panel-ink">
      <div className={`${WRAP} grid items-center gap-10 py-14 lg:grid-cols-2`}>
        <div className="flex flex-col gap-5">
          <h2 id="seen-title" className={SECTION_TITLE}>
            One link for every team and fan
          </h2>
          <p className="text-panel-muted max-w-xl text-lg leading-relaxed">
            Share the tournament page in the WhatsApp groups. Nobody needs the app or an account to
            follow.
          </p>
          <ul className="flex flex-col gap-2 text-lg font-medium">
            {SEEN.map((item) => (
              <li key={item} className="flex items-center gap-3">
                <span aria-hidden="true" className="bg-accent h-2 w-5 shrink-0 -skew-x-[18deg]" />
                {item}
              </li>
            ))}
          </ul>
        </div>
        <ExampleScore />
      </div>
    </section>
  );
}

function AlsoFor() {
  return (
    <section aria-labelledby="also-title" className="flex flex-col gap-3">
      <h2 id="also-title" className="font-display text-4xl font-extrabold uppercase">
        Players and fans come too
      </h2>
      {[
        {
          who: 'Players and captains',
          text: 'Join a squad with a link and keep your stats across every team and tournament.',
        },
        {
          who: 'Scoring a friendly?',
          text: 'Quick matches are free too: pick a format, change any rule and start scoring.',
        },
        { who: 'Fans and families', text: 'Every ball from the live link, no sign-in.' },
      ].map((card) => (
        <div key={card.who} className="bg-surface border-line rounded-card border px-5 py-4">
          <h3 className="font-display text-xl font-bold uppercase">{card.who}</h3>
          <p className="text-ink-muted mt-1 leading-relaxed">{card.text}</p>
        </div>
      ))}
    </section>
  );
}

const QUESTIONS: Question[] = [
  {
    q: 'Is it free?',
    a: 'Yes. Tournaments, scoring, live links, points tables and stats are free, with no ads on scorecards.',
  },
  {
    q: 'Can I run groups and knockouts?',
    a: 'Yes: a league, groups, knockouts, a second group round and playoffs. Pick a ready-made structure or build your own.',
  },
  {
    q: 'Can I use our local rules?',
    a: 'Overs, players, extras, free hits, last man standing, retirements, points for a win or a tie and the tie-breakers, set once for the tournament.',
  },
  {
    q: 'Does it work without internet?',
    a: 'Yes. Every ball is saved on the scorer’s phone first and sent when the signal comes back.',
  },
  {
    q: 'Do teams and fans need the app?',
    a: 'No. The tournament page and live links open in any browser and show a preview on WhatsApp.',
  },
];
