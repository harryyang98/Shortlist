import { useMemo, useState } from 'react'
import type { ApplicationRow } from './rules.ts'
import { dimensions, interviewReport, type Dimension } from './interviewReport.ts'
import { useLocalDay } from './useLocalDay.ts'
import { shiftDay } from './agenda.ts'

const percent = (value: number) => Math.round(value * 100) + '%'
export function InterviewReport({
  items,
  from,
  to,
  labels,
}: {
  items: ApplicationRow[]
  from: string
  to: string
  labels: Record<string, string>
}) {
  const today = useLocalDay()
  const [by, group] = useState<Dimension>('Resume version')
  const [mature, wait] = useState(false)
  const [minimum, filter] = useState(false)
  const [highest, rank] = useState(false)
  const [limit, show] = useState(8)
  const cutoff = shiftDay(today, -14)
  const end = mature && (!to || to > cutoff) ? cutoff : to
  const { groups, total, interviews } = useMemo(
    () => interviewReport(items, by, labels, from, end, today),
    [items, by, labels, from, end, today],
  )
  const visible = groups.filter((g) => !minimum || g.entries.length >= 5)
  if (highest) visible.sort((a, b) => b.rate - a.rate || b.entries.length - a.entries.length)
  return (
    <section className="interview-report">
      <h3>Which applications reached an interview?</h3>
      <div className="report-options">
        <label>
          Interview rates by
          <select
            value={by}
            onChange={(e) => {
              group(e.target.value as Dimension)
              show(8)
            }}
          >
            {dimensions.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </label>
        <label>
          Order groups
          <select
            value={highest ? 'rate' : 'volume'}
            onChange={(e) => rank(e.target.value === 'rate')}
          >
            <option value="volume">Most submissions</option>
            <option value="rate">Highest interview rate</option>
          </select>
        </label>
        <label>
          <input type="checkbox" checked={mature} onChange={(e) => wait(e.target.checked)} />{' '}
          Submitted at least 14 days ago
        </label>
        <label>
          <input type="checkbox" checked={minimum} onChange={(e) => filter(e.target.checked)} />{' '}
          Groups of 5 or more
        </label>
      </div>
      <p aria-live="polite">
        {total ? (
          <>
            <strong>
              {interviews} of {total} ({percent(interviews / total)})
            </strong>{' '}
            reached the interview stage or completed a round. Each application counts once in the
            overall rate.
          </>
        ) : (
          'No dated submissions match this period.'
        )}
      </p>
      {by === 'Posting skill' ? (
        <p>
          Skills come from current job descriptions. A role can appear under multiple skills. A
          posting mention does not show which skills you used.
        </p>
      ) : (
        <p>
          Uses the latest valid submission copy.{' '}
          {by === 'Cover letter'
            ? 'An empty attachment record may mean the letter was sent separately.'
            : 'Without a copy, the current board entry is used.'}
        </p>
      )}
      {total > 0 && !visible.length && (
        <p>No group has five submissions yet. Clear the group filter to see smaller samples.</p>
      )}
      <div key={by}>
        {visible.slice(0, limit).map((g) => (
          <details key={g.key} className="rate-group">
            <summary>
              <span className="rate-name">{g.label}</span>
              <progress max={1} value={g.rate} aria-label={g.label + ' interview rate'} />
              <span>
                {g.interviews} / {g.entries.length} · <b>{percent(g.rate)}</b>
              </span>
              {g.entries.length < 5 && <small>Small sample</small>}
            </summary>
            <p>
              Offers · {g.offers} ({percent(g.offers / g.entries.length)}) · Rejections ·{' '}
              {g.rejected} ({percent(g.rejected / g.entries.length)}).{' '}
              {g.rest !== null &&
                'Other submissions reached an interview ' +
                  percent(g.rest) +
                  ' of the time (' +
                  (total - g.entries.length) +
                  ' applications).'}
            </p>
            {g.entries.map((r) => (
              <p key={r.id}>
                <time>{r.day}</time> · {r.title} ·{' '}
                {r.interview ? 'Interview' : 'No recorded interview'}
                {r.offer ? ' · Offer' : ''}
                {r.rejected ? ' · Rejected' : ''}
              </p>
            ))}
          </details>
        ))}
      </div>
      {limit < visible.length && (
        <button type="button" onClick={() => show(limit + 8)}>
          Show more groups
        </button>
      )}
      <p>
        Role mix, timing and missing records can affect these rates. Use them to decide what to
        investigate. Small samples are especially uncertain.
      </p>
    </section>
  )
}
