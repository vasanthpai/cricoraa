import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { LiveAndRecent } from './LiveAndRecent';
import {
  CHIP,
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
 * Home page M, "Score it. Share it. Settle it." (ADR 0026): a tour of the app on a phone for
 * someone who has never seen it. Every screen drawn here is an example and says so.
 */
export function TourHome() {
  return (
    <div className="bg-bg text-ink min-h-dvh">
      <HomeHeader
        links={[
          ['#score', 'Score'],
          ['#share', 'Share'],
          ['#settle', 'Settle'],
          ['#questions', 'Questions'],
        ]}
      />
      <main>
        <Hero />
        <LiveAndRecent />
        <div className={WRAP}>
          <Stop
            id="score"
            kicker="01 · Score"
            title="Big buttons. Every rule."
            picture={<ExampleRules />}
          >
            <p>
              One tap a ball, made for bright sun and a phone in one hand. Wides worth two, last man
              stands, retire at 30: set once, followed every ball.
            </p>
            <ul className="list-disc pl-5 text-base">
              <li>Every extra and every dismissal</li>
              <li>Undo, or fix an earlier ball</li>
              <li>Saved on the phone first, even with no signal</li>
            </ul>
          </Stop>
          <Stop
            id="share"
            kicker="02 · Share"
            title="One link for the whole group"
            picture={<ExampleShare />}
            flip
          >
            <p>
              Drop it in WhatsApp. Everyone sees the score, the commentary and the scorecard as it
              happens, with no app and no sign-in.
            </p>
          </Stop>
          <Stop
            id="settle"
            kicker="03 · Settle"
            title="No more NRR arguments"
            picture={<ExampleCalculator />}
          >
            <p>
              The points table updates after every ball, with tie-breakers. The match calculator
              answers “what do we need?” before anyone asks.
            </p>
          </Stop>
          <Stop
            id="remember"
            kicker="04 · Remember"
            title="Stats that follow the player"
            picture={<ExamplePlayer />}
            flip
          >
            <p>
              Every run and wicket adds up on a player page, across every team and tournament.
              Leaderboards and awards at the end, all free.
            </p>
          </Stop>
        </div>
        <Organizers />
        <div className={`${WRAP} py-14 lg:max-w-4xl`}>
          <Questions items={QUESTIONS} />
        </div>
        <FromTheBlog />
      </main>
      <HomeFooter
        action={
          <Link
            to="/matches/new"
            className="bg-accent text-accent-ink cut font-display px-6 py-3 text-xl font-extrabold tracking-wide uppercase"
          >
            Start scoring free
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
        className={`${WRAP} relative grid items-center gap-10 py-12 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:py-16`}
      >
        <div className="flex flex-col gap-5">
          <p className={CHIP}>Free · works offline</p>
          <h1 className="font-display text-6xl leading-[0.92] font-extrabold uppercase lg:text-8xl">
            <span className="sr-only">Cricoraa: </span>
            Score it. <br aria-hidden="true" />
            Share it. <br aria-hidden="true" />
            <span className="text-brand">Settle it.</span>
          </h1>
          <p className="text-ink-muted max-w-xl text-lg leading-relaxed">
            Cricket scoring for grassroots matches and tournaments, with every local rule and a live
            link for the whole group.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link to="/matches/new" className={MAIN_ACTION}>
              Start scoring free
            </Link>
            <Link to="/demo" className={SECOND_ACTION}>
              Try the demo scorer
            </Link>
          </div>
        </div>
        <div className="flex justify-center">
          <ExampleScoring />
        </div>
      </div>
    </section>
  );
}

/** One stop on the tour: words on one side, an example screen on the other. */
function Stop({
  id,
  kicker,
  title,
  picture,
  flip = false,
  children,
}: {
  id: string;
  kicker: string;
  title: string;
  picture: ReactNode;
  flip?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="border-line grid items-center gap-10 border-t py-12 lg:grid-cols-2 lg:gap-14 lg:py-16"
    >
      <div className={`flex flex-col gap-4 ${flip ? 'lg:order-last' : ''}`}>
        <p className="text-brand font-display text-lg font-extrabold tracking-widest uppercase">
          {kicker}
        </p>
        <h2 id={`${id}-title`} className={SECTION_TITLE}>
          {title}
        </h2>
        <div className="text-ink-muted flex max-w-xl flex-col gap-3 text-lg leading-relaxed">
          {children}
        </div>
      </div>
      <div className="flex justify-center">{picture}</div>
    </section>
  );
}

const PHONE =
  'border-panel bg-bg ring-line w-full max-w-[19rem] shrink-0 overflow-hidden rounded-[2.4rem] border-[10px] shadow-2xl ring-2';
const CARD = 'bg-surface border-line rounded-card w-full max-w-sm overflow-hidden border shadow-xl';
const CARD_HEAD =
  'bg-panel text-panel-ink font-display px-4 py-3 text-lg font-extrabold tracking-wide uppercase';

/** The scoring screen. */
function ExampleScoring() {
  const key = 'font-display flex h-14 items-center justify-center text-2xl font-extrabold';
  const plain = `${key} bg-surface border-line border-2`;
  return (
    <figure aria-label="An example of the scoring screen" className={PHONE}>
      <div className="bg-panel text-panel-ink font-display px-4 pt-4 pb-3">
        <p className="text-panel-muted text-sm font-bold tracking-wider">
          EXAMPLE · LIONS v TIGERS
        </p>
        <p className="mt-1 flex items-end justify-between gap-2">
          <span className="font-score text-5xl leading-none font-extrabold">64-2</span>
          <span className="text-panel-muted text-lg font-semibold">6.3 OV · NEED 18 OFF 9</span>
        </p>
      </div>
      <p className="border-line flex justify-between border-b px-4 py-2 text-sm">
        <strong>Ravi K. 38* (22)</strong>
        <span className="text-ink-muted">Arjun S. 12 (9)</span>
      </p>
      <div aria-hidden="true" className="grid grid-cols-3 gap-2 p-3">
        <span className={plain}>0</span>
        <span className={plain}>1</span>
        <span className={plain}>2</span>
        <span className={plain}>3</span>
        <span className={`${key} bg-panel-four text-panel`}>4</span>
        <span className={`${key} bg-accent text-accent-ink`}>6</span>
        <span className={`${plain} text-base`}>WIDE</span>
        <span className={`${plain} text-base`}>NO-BALL</span>
        <span className={`${key} bg-panel-wicket text-panel text-base`}>WICKET</span>
      </div>
      <figcaption className="sr-only">
        Big buttons for runs, extras and wickets, one tap a ball.
      </figcaption>
    </figure>
  );
}

const RULES: [rule: string, value: ReactNode][] = [
  ['Overs per innings', '8'],
  ['Runs for a wide', '2'],
  ['Last man stands', 'On'],
  ['Free hit after a no-ball', 'On'],
  ['A batter retires at', '30'],
];

function ExampleRules() {
  return (
    <figure aria-label="An example of a match's rules" className={CARD}>
      <p className={CARD_HEAD}>Example · T8 tennis-ball rules</p>
      <dl className="divide-line divide-y px-4">
        {RULES.map(([rule, value]) => (
          <div key={rule} className="flex items-center justify-between gap-4 py-2.5">
            <dt className="font-semibold">{rule}</dt>
            <dd>
              {value === 'On' ? (
                <span className="bg-brand text-brand-ink rounded-full px-3 py-0.5 text-sm font-bold">
                  On
                </span>
              ) : (
                <span className="font-display text-2xl font-extrabold">{value}</span>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </figure>
  );
}

/** The live link as it lands in a WhatsApp group. */
function ExampleShare() {
  return (
    <figure
      aria-label="An example of a live link shared in a group chat"
      className="bg-surface-muted rounded-card w-full max-w-sm p-4 shadow-xl"
    >
      <div className="bg-surface rounded-card overflow-hidden">
        <div className="bg-panel text-panel-ink font-display px-4 py-3">
          <p className="text-panel-brand text-sm font-bold tracking-wider">
            EXAMPLE · SUNDAY LEAGUE
          </p>
          <p className="text-3xl leading-none font-extrabold">LIONS 64-2 (6.3)</p>
          <p className="text-panel-muted">v Tigers 81-7 · need 18 off 9</p>
        </div>
        <p className="px-4 py-3 text-sm">
          Final over coming up! <span className="text-brand font-semibold">Follow it live</span>
        </p>
      </div>
      <figcaption className="text-ink-muted mt-3 text-sm">
        Opens in any browser, with a score card in the preview.
      </figcaption>
    </figure>
  );
}

const TABLE = [
  { team: 'Lions', points: 10, nrr: '+1.84' },
  { team: 'Tigers', points: 8, nrr: '+0.61' },
  { team: 'Eagles', points: 8, nrr: '+0.20' },
];

function ExampleCalculator() {
  return (
    <figure aria-label="An example of the match calculator" className={CARD}>
      <p className={CARD_HEAD}>Example · what Eagles need</p>
      <div className="flex flex-col gap-3 px-4 py-4">
        <p className="text-ink-muted text-sm">To finish above Tigers, batting first:</p>
        <p className="border-l-accent bg-surface-muted border-l-[5px] px-3 py-2 font-bold">
          Win by 23 runs or more
        </p>
        <p className="text-ink-muted text-sm">Chasing: reach the target in 6.2 overs</p>
        <table className="w-full text-sm">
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
      </div>
    </figure>
  );
}

const STATS = [
  { value: '412', label: 'Runs' },
  { value: '14', label: 'Matches' },
  { value: '151', label: 'Strike rate' },
];
// Runs in the example's last eight innings, for the little bars.
const LAST_EIGHT = [16, 28, 10, 36, 22, 14, 40, 24];

function ExamplePlayer() {
  const most = Math.max(...LAST_EIGHT);
  return (
    <figure aria-label="An example of a player page" className={PHONE}>
      <div className="bg-panel text-panel-ink font-display px-4 pt-4 pb-3">
        <p className="text-panel-muted text-sm font-bold tracking-wider">
          EXAMPLE · BATTER · LIONS
        </p>
        <p className="mt-1 text-4xl leading-none font-extrabold uppercase">Ravi Kumar</p>
      </div>
      <dl className="grid grid-cols-3 gap-2 p-3">
        {STATS.map((stat) => (
          <div
            key={stat.label}
            className="bg-surface border-line border-l-brand flex flex-col-reverse border border-l-4 px-2.5 py-2"
          >
            <dt className="text-ink-muted text-xs font-bold tracking-wide uppercase">
              {stat.label}
            </dt>
            <dd className="font-score text-2xl leading-none font-extrabold">{stat.value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-ink-muted font-display px-4 text-sm font-bold">LAST 8 INNINGS</p>
      <div aria-hidden="true" className="flex h-20 items-end gap-1.5 px-4 pt-2 pb-4">
        {LAST_EIGHT.map((runs, index) => (
          <span
            key={index}
            className="bg-brand flex-1 rounded-t-sm"
            style={{ height: `${(runs / most) * 100}%` }}
          />
        ))}
      </div>
    </figure>
  );
}

/** A short way across to the organizer's side. */
function Organizers() {
  return (
    <section aria-labelledby="organizers-title" className="bg-panel text-panel-ink">
      <div
        className={`${WRAP} flex flex-wrap items-center justify-between gap-6 py-12 lg:flex-nowrap`}
      >
        <div className="flex max-w-2xl flex-col gap-3">
          <h2 id="organizers-title" className={SECTION_TITLE}>
            Running a tournament?
          </h2>
          <p className="text-panel-muted text-lg leading-relaxed">
            Fixtures, groups and knockouts, a scorer link per match, the points table with NRR, who
            goes through and the awards. Free too.
          </p>
        </div>
        <Link
          to="/tournaments/new"
          className="bg-accent text-accent-ink cut font-display w-full px-6 py-3 text-center text-xl font-extrabold tracking-wide uppercase sm:w-auto"
        >
          Create a tournament
        </Link>
      </div>
    </section>
  );
}

const QUESTIONS: Question[] = [
  {
    q: 'Is it free?',
    a: 'Yes. Scoring, live links, scorecards, points tables and stats are free, with no ads on scorecards.',
  },
  {
    q: 'Does it work without internet?',
    a: 'Yes. Every ball is saved on the phone first and sent when the signal comes back.',
  },
  {
    q: 'Can I use our local rules?',
    a: 'Overs, players, extras, free hits, last man standing, retirements and more, set once per match or tournament.',
  },
  {
    q: 'Do people need the app to follow a match?',
    a: 'No. The live link opens in any browser and shows a preview on WhatsApp.',
  },
  {
    q: 'Is there a dark mode?',
    a: 'Yes. Cricoraa follows your phone’s setting, and you can switch it any time.',
  },
];
