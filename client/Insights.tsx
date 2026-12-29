import { Analytics, ResumeOutcomes } from './Breakdown.tsx'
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
  const name = useStageName()
  const [from, start] = useState(''),
    [to, end] = useState('')
  const { submitted, unknown, metrics } = cohort(items, from, to)
  return (
    <article hidden={!active} className="insights outcomes">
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
          {active && submitted > 0 && <Analytics {...{ items, from, to }} />}
          {active && submitted > 0 && <ResumeOutcomes {...{ items, from, to, demo }} />}
        </>
      )}
    </article>
  )
}
