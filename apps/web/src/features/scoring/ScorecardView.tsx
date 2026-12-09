import { useState } from 'react';
import { ballStyle } from './describe-ball';
import { extrasText, type InningsCard } from './scorecard';

type Tab = 'card' | 'overs';

/** Full scorecard and over-by-over list, one section per innings, the latest first. */
export function ScorecardView({
  cards,
  onEditBall,
}: {
  cards: InningsCard[];
  /** When given, balls in the Overs tab can be tapped to edit them (by event position). */
  onEditBall?: (index: number) => void;
}) {
  const [tab, setTab] = useState<Tab>('card');
  if (cards.length === 0) {
    return <p className="text-ink-muted">No balls scored yet.</p>;
  }
  return (
    <div className="flex flex-col gap-4">
      <div role="tablist" aria-label="Scorecard view" className="grid grid-cols-2 gap-2">
        {(
          [
            ['card', 'Scorecard'],
            ['overs', 'Overs'],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={`rounded-button min-h-11 border font-semibold ${
              tab === value ? 'bg-brand text-brand-ink border-brand' : 'bg-surface border-line'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      {tab === 'overs' && onEditBall && (
        <p className="text-ink-muted text-sm">Tap a ball to change or remove it.</p>
      )}
      {[...cards].reverse().map((card) => (
        <section
          key={card.title}
          aria-label={card.title}
          className="bg-surface border-line rounded-card flex flex-col gap-3 border p-3"
        >
          <header className="flex items-baseline justify-between">
            <h2 className="font-bold">{card.title}</h2>
            <p className="font-score text-score font-bold">
              {card.runs}/{card.wickets}{' '}
              <span className="text-ink-muted text-sm font-normal">({card.overs} ov)</span>
            </p>
          </header>
          {tab === 'card' ? <Card card={card} /> : <Overs card={card} onEditBall={onEditBall} />}
        </section>
      ))}
    </div>
  );
}

const th = 'text-ink-muted px-1 py-1 text-right text-xs font-semibold';
const td = 'px-1 py-1 text-right tabular-nums';

function Card({ card }: { card: InningsCard }) {
  return (
    <>
      <table className="w-full text-sm" aria-label={`${card.title} batting`}>
        <thead>
          <tr className="border-line border-b">
            <th className={`${th} text-left`}>Batter</th>
            <th className={th}>R</th>
            <th className={th}>B</th>
            <th className={th}>4s</th>
            <th className={th}>6s</th>
            <th className={th}>SR</th>
          </tr>
        </thead>
        <tbody>
          {card.batting.map((b) => (
            <tr key={b.playerId} className="border-line border-b last:border-0">
              <td className="px-1 py-1">
                <span className="font-semibold">{b.name}</span>
                <span className="text-ink-muted block text-xs">{b.howOut}</span>
              </td>
              <td className={`${td} font-bold`}>
                {b.runs}
                {b.notOut ? '*' : ''}
              </td>
              <td className={td}>{b.balls}</td>
              <td className={td}>{b.fours}</td>
              <td className={td}>{b.sixes}</td>
              <td className={td}>{b.strikeRate}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl className="flex flex-col gap-1 text-sm">
        <div className="flex justify-between gap-2">
          <dt className="font-semibold">Extras</dt>
          <dd>{extrasText(card)}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt className="font-semibold">Total</dt>
          <dd className="font-bold">
            {card.runs}/{card.wickets} ({card.overs} ov)
          </dd>
        </div>
        {card.didNotBat.length > 0 && (
          <div>
            <dt className="inline font-semibold">{card.closed ? 'Did not bat' : 'Yet to bat'}: </dt>
            <dd className="text-ink-muted inline">{card.didNotBat.join(', ')}</dd>
          </div>
        )}
        {card.fallOfWickets.length > 0 && (
          <div>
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
        <table className="w-full text-sm" aria-label={`${card.title} bowling`}>
          <thead>
            <tr className="border-line border-b">
              <th className={`${th} text-left`}>Bowler</th>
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
              <tr key={b.playerId} className="border-line border-b last:border-0">
                <td className="px-1 py-1 font-semibold">{b.name}</td>
                <td className={td}>{b.overs}</td>
                <td className={td}>{b.maidens}</td>
                <td className={td}>{b.runs}</td>
                <td className={`${td} font-bold`}>{b.wickets}</td>
                <td className={td}>{b.economy}</td>
                <td className={td}>{b.wides}</td>
                <td className={td}>{b.noBalls}</td>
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
          className="border-line flex flex-col gap-1 border-b py-2 last:border-0"
        >
          <p className="flex justify-between text-sm">
            <span>
              <strong>Over {over.number}</strong>{' '}
              <span className="text-ink-muted">{over.bowler}</span>
            </span>
            <span>
              <strong>{over.runs}</strong> run{over.runs === 1 ? '' : 's'} ·{' '}
              <span className="font-score">{over.score}</span>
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
