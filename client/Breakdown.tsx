import { useLocalDay } from './useLocalDay.ts'
import { milestones } from './outcomes.ts'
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
        Latest confirmed submission copy where available, otherwise the linked version. Only records
        without a copy change groups when relinked. Differences may reflect roles and timing. They
        do not establish cause.
      </p>
      {labels ? (
        <Breakdown
          {...props}
          group={(r) =>
            r.packets?.some((p) => !p.voided)
              ? (r.packets.findLast((p) => !p.voided)?.resume ?? 'No linked resume')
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
  'Application channel': (r) =>
    (r.packets?.findLast((p) => !p.voided)?.channel ?? r.channel)?.trim() || 'Unrecorded',
  'Job title': (r) => r.job.role,
  Company: (r) => r.job.company,
}
export function Analytics(props: Props) {
  const { counts, total } = milestones(props.items, props.from, props.to, useLocalDay())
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
        {waiting} waiting without a recorded interview or outcome · {earlyRejections} rejected with
        no recorded interview.
      </p>
      <h3>Progress by submission date</h3>
      <p>
        {total} dated applications in this range. Each row counts an application once. Groups
        overlap. Waiting excludes scheduled interviews and known outcomes.
      </p>
      {total > 0 &&
        [...counts].map(([name, rows]) => (
          <details key={name}>
            <summary>
              {name} · {rows.length} / {total} ({Math.round((rows.length * 100) / total)}%)
            </summary>
            {rows.map((r) => (
              <p key={r.id}>
                {submission(r).day} · {r.job.company} · {r.job.role}
              </p>
            ))}
          </details>
        ))}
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
