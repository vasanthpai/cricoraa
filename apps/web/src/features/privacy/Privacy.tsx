import { Link } from 'react-router';
import { contactEmail } from '../../lib/contact';

/** What Cricoraa collects. Keep in step with lib/telemetry.ts and docs/environments.md. */
export function Privacy() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-4 p-6 md:max-w-2xl lg:py-10">
      <h1 className="text-2xl font-bold">Privacy</h1>
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">What you enter</h2>
        <p>
          Your teams, players and matches are stored with our database provider so you can reach
          them from any phone. Public matches can be seen by anyone with the link; private ones only
          by you. Team names, logos, home grounds and squads, with players’ roles, styles and jersey
          numbers, can be seen by anyone.
        </p>
        <p>
          A team’s contact name and phone number are kept apart and only the team’s owner and
          captain can see them. Pictures are made smaller on your phone before they are saved, which
          also removes hidden details such as where a photo was taken.
        </p>
        <p>
          When you join a team with its invite link, your player record is linked to your account.
          Others see only your name in the squad, never your email. We note that you confirmed you
          are 18 or older; younger players are added by their team, without an account. You can
          leave a team at any time, and the team can unlink an account that claimed the wrong name.
          The balls you played stay in the scorecards.
        </p>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Deleting your account</h2>
        <p>
          On the Account page, “Delete my account” removes your name, email, picture and sign-in,
          your teams’ contact details, and the matches, teams and tournaments nobody else is part
          of. It happens at once and can’t be undone. Public matches stay, because they belong to
          everyone who played in them; you choose whether they keep your name or show “Former
          player”. What is left of your account is a random number that says nothing about you.
        </p>
        <p>
          Copies we keep in case our database breaks can hold your details for a while longer, until
          newer copies replace them. If we ever need such a copy, we delete your account from it
          again.
        </p>
        {contactEmail && (
          <p>
            If you can’t sign in, or someone else wrote something about you, write to{' '}
            <a href={`mailto:${contactEmail}`} className="text-brand font-semibold">
              {contactEmail}
            </a>
            .
          </p>
        )}
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Public pages</h2>
        <p>
          We can take a public match or tournament off the public pages, for example when it shows
          someone’s phone number. Its organizer still sees it and the reason, nothing is deleted,
          and we can show it again. We keep a record of what we hid, when and why.
        </p>
        {contactEmail && (
          <p>
            If a page shows something it shouldn’t, tap “Report this page” at the bottom of it, or
            write to{' '}
            <a href={`mailto:${contactEmail}`} className="text-brand font-semibold">
              {contactEmail}
            </a>
            .
          </p>
        )}
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Error reports</h2>
        <p>
          When something breaks, the app sends an error report to Sentry: what went wrong, where in
          the app, the app version, the browser, and the match ID if it happened during a match. It
          doesn’t include your name, email, players’ names or the contents of your requests.
        </p>
        <p>
          When our server refuses a ball, it keeps the match ID, the reason and the time for 30
          days, but not the ball or who sent it. To fix a match that is stuck, we can see its
          technical details, such as when the last ball arrived. We don’t see the teams or the score
          of a private match, unless its organizer or scorer taps “Get help”. Support can then open
          that match and its tournament for 24 hours, and everyone who can see the match sees what
          support corrected.
        </p>
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-lg font-semibold">Usage counts</h2>
        <p>
          To learn which features help, the app counts a few actions with PostHog: a match created,
          an over scored, a match finished, a share, and a sync that failed. Each count carries the
          format (such as “5 overs, 6 a side”), never names or emails. To count returning phones, it
          keeps a random ID in your browser’s storage that isn’t linked to your account. There are
          no ads, no cookies and no recordings of your screen.
        </p>
        <p>
          It also measures how fast pages load and respond on your phone: a few timings, the kind of
          page (such as “a live match”, never which one) and your browser’s guess of the network
          (such as “4g”).
        </p>
        <p>
          If your browser sends Do Not Track or Global Privacy Control, no usage counts are sent.
        </p>
      </section>
      <Link to="/" className="text-brand font-semibold">
        Back to Cricoraa
      </Link>
    </main>
  );
}
