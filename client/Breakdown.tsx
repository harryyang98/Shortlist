import { submission } from './tracking.ts'
import { postingHost, funnel } from './outcomes.ts'
import { breakdown } from './outcomes.ts'
import type { ApplicationRow } from './rules.ts'
import { useEffect, useState } from 'react'
import { exchange } from './api.ts'
type Props = { items: ApplicationRow[]; from: string; to: string }
export function Breakdown({
  items,
  from,
  to,
  group,
  labels = {},
}: Props & { group: (row: ApplicationRow) => string; labels?: Record<string, string> }) {
  const rows = breakdown(items, group, from, to)
  return (
    <div className="breakdown">
      {rows.map((r) => (
        <div key={r.id}>
          <strong>{Object.hasOwn(labels, r.id) ? labels[r.id] : r.id}</strong>
          <p>
            {r.submitted} submitted {r.submitted < 5 ? ' · Small sample' : ''}
          </p>
          <p>
            {Object.entries(r.metrics)
              .map(
                ([name, count]) =>
                  name + ' ' + count + ' (' + Math.round((100 * count) / r.submitted) + '%)',
              )
              .join(' · ')}
          </p>
        </div>
      ))}
    </div>
  )
}
export function ResumeOutcomes({ demo, ...props }: Props & { demo: boolean }) {
  const [labels, set] = useState<Record<string, string> | null>(
    demo ? { backend: 'Backend · v1', fullstack: 'Full stack · v2' } : null,
  )
  const [error, warn] = useState(false)
  useEffect(() => {
    if (demo) return
    let current = true
    exchange('/api/v1/resumes/labels')
      .then(({ bytes }) => {
        if (current) set(JSON.parse(new TextDecoder().decode(bytes)))
      })
      .catch(() => {
        if (current) warn(true)
      })
    return () => {
      current = false
    }
  }, [demo])
  return (
    <>
      <h3>Resume performance</h3>
      <p>
        First submission copy where available, otherwise the linked version. Only records without a
        copy change groups when relinked. Differences may reflect roles and timing. They do not
        establish cause.
      </p>
      {labels ? (
        <Breakdown
          {...props}
          group={(r) =>
            r.packets?.length
              ? (r.packets[0].resume ?? 'No linked resume')
              : (r.resumeId ?? 'No linked resume')
          }
          labels={labels}
        />
      ) : (
        <p>
          {error ? 'Version names unavailable. Reopen Outcomes to retry.' : 'Loading versions…'}
        </p>
      )}
    </>
  )
}

const groups: Record<string, (r: ApplicationRow) => string> = {
  'Submission month': (r) => submission(r).day.slice(0, 7),
  'Posting site': postingHost,
  'Application channel': (r) => (r.packets?.[0]?.channel ?? r.channel)?.trim() || 'Unrecorded',
  'Job title': (r) => r.job.role,
  Company: (r) => r.job.company,
}
export function Analytics(props: Props) {
  const [by, set] = useState('Submission month')
  const { interviewed, offers, waiting, earlyRejections } = funnel(
    props.items,
    props.from,
    props.to,
  )
  return (
    <section>
      <h3>Conversion analysis</h3>
      <p>
        {offers} offers after {interviewed} recorded interviews ·{' '}
        {interviewed ? Math.round((offers * 100) / interviewed) + '%' : 'No rate available'}
      </p>
      <p>
        {waiting} still applied without a recorded interview · {earlyRejections} rejected with no
        recorded interview.
      </p>
      <label>
        Compare by
        <select value={by} onChange={(e) => set(e.target.value)}>
          {Object.keys(groups).map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>
      {by === 'Posting site' && (
        <p>Based on the posting URL. It may differ from the referral source.</p>
      )}
      <Breakdown {...props} group={groups[by]} />
    </section>
  )
}
