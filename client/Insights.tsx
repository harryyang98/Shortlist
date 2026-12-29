import { useState } from 'react'
import { cohort } from './tracking.ts'
import type { ApplicationRow } from './rules.ts'

export function Insights({ items }: { items: ApplicationRow[] }) {
  const [from, start] = useState(''),
    [to, end] = useState('')
  const { submitted, unknown, metrics } = cohort(items, from, to)
  return (
    <details className="insights">
      <summary>Submission outcomes</summary>
      <p>
        First recorded Applied date · UTC · inclusive dates. Each application counts once per later
        stage through today. Closed applications stay in the cohort.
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
            {submitted} submissions in range · {unknown} without a recorded submission excluded.
          </p>
          {Object.entries(metrics).map(([key, count]) => (
            <div className="metric" key={key}>
              <strong>{key}</strong>
              <progress value={count} max={submitted || 1} aria-label={key + ' count'} />
              <span>
                {count} / {submitted} ·{' '}
                {submitted ? Math.round((100 * count) / submitted) + '%' : '—'}
              </span>
            </div>
          ))}
        </>
      )}
    </details>
  )
}
