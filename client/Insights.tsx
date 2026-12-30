import { progression } from './weekly.ts'
import { weekly, average } from './weekly.ts'
import { useLocalDay } from './useLocalDay.ts'
import { Analytics, InterviewOutcomes } from './Breakdown.tsx'
import { useStageName } from './StageOptions.tsx'
import { useState } from 'react'
import { cohort } from './tracking.ts'
import type { ApplicationRow } from './rules.ts'

export function Insights({
  demo,
  active,
  items,
}: {
  demo: boolean
  active: boolean
  items: ApplicationRow[]
}) {
  const today = useLocalDay()

  const name = useStageName()
  const [from, start] = useState(''),
    [to, end] = useState('')
  const stages = progression(items, today, from, to)
  const w = weekly(items, today, from, to)
  const { submitted, unknown, metrics } = cohort(items, from, to)
  return (
    <article hidden={!active} className="insights outcomes">
      <h2>Last seven days</h2>
      <div className="week-metrics">
        {[
          [w.recent, 'Submitted'],
          [w.received, 'Human replies'],
          [w.rounds, 'Rounds attended'],
          [w.offersThisWeek, 'New offers'],
        ].map(([count, label]) => (
          <div key={label}>
            <span>{label}</span>
            <b>{count}</b>
          </div>
        ))}
      </div>
      <details>
        <summary>
          Weekly review · {w.first} to {today}
        </summary>
        <p>
          Activity across the board · {w.received} human replies or calls · {w.receipts} automated
          receipts · {w.rounds} attended rounds · {w.offersThisWeek} first offers after submission
        </p>
        <p>
          {w.recent} new submissions in seven days · {w.recentReplies} already received a human
          response. Recent applications have had less time to convert.
        </p>
        <p>
          Log messages manually in application details. Missing communication records can lower the
          apparent rate.
        </p>
      </details>
      <h2>Submission history</h2>
      <p>
        Actual submission date or first recorded {name('Applied')} date (UTC). Dates are inclusive.
        Each application counts once per later stage through today. Custom stages count under their
        type.
      </p>
      <div className="pair">
        <label>
          From
          <input type="date" value={from} onChange={(e) => start(e.target.value)} />
        </label>
        <label>
          Through
          <input type="date" value={to} onChange={(e) => end(e.target.value)} />
        </label>
      </div>
      {(from || to) && (
        <button
          className="reset-filters"
          onClick={() => {
            start('')
            end('')
          }}
        >
          Reset filters
        </button>
      )}
      {from && to && from > to ? (
        <p role="alert">Choose an end date on or after the start date.</p>
      ) : (
        <>
          <p>
            {submitted} submissions in range · {unknown} without a recorded submission excluded. Add
            missing dates in application details.
          </p>
          {submitted === 0 && <p>No submissions in this range. Rates are unavailable.</p>}
          {Object.entries(metrics).map(([key, count]) => (
            <div className="metric" key={key}>
              <strong>{name(key)}</strong>
              <progress value={count} max={submitted || 1} aria-label={name(key) + ' count'} />
              <span>
                {count} / {submitted} ·{' '}
                {submitted ? Math.round((100 * count) / submitted) + '%' : '—'}
              </span>
            </div>
          ))}
          {w.submissions > 0 && (
            <details>
              <summary>
                Human response rate · {w.replies.length} / {w.submissions} (
                {Math.round((w.replies.length * 100) / w.submissions)}%)
              </summary>
              <p>
                Based on actual submission dates or recorded Applied dates within the selected
                range. Calls and replies count once per application. Automated receipts are
                excluded.
              </p>
              {[
                ['First reply', w.replies],
                ['First attended interview', w.interviews],
                ['First offer', w.offers],
              ].map(([label, values]) => (
                <p key={String(label)}>
                  {String(label)} · average {average(values as number[])} from submission · n ={' '}
                  {values.length}
                </p>
              ))}
              {w.submissions < 5 && (
                <p>Small sample. Avoid changing your resume based on these outcomes alone.</p>
              )}
            </details>
          )}
          {stages.size > 0 && (
            <details>
              <summary>Progress after completed rounds</summary>
              <p>
                Distinct applications with a later completed round of a different type or an offer,
                divided by those attending each type. Same-day rounds follow entry order. Pending
                outcomes remain in the denominator.
              </p>
              {[...stages].map(([name, r]) => (
                <p key={name}>
                  {name} · {r.progressed} / {r.completed} (
                  {Math.round((100 * r.progressed) / r.completed)}%){' '}
                  {r.completed < 5 ? '· Small sample' : ''}
                </p>
              ))}
            </details>
          )}
          {active && submitted > 0 && <InterviewOutcomes {...{ items, from, to, demo }} />}
          {active && submitted > 0 && <Analytics {...{ items, from, to }} />}
        </>
      )}
    </article>
  )
}
