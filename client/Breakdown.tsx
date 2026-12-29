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
          <strong>{labels[r.id] ?? r.id}</strong>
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
        Grouped by currently linked version. Changing a link moves the application. Differences may
        reflect roles and timing. They do not establish cause.
      </p>
      {labels ? (
        <Breakdown {...props} group={(r) => r.resumeId ?? 'No linked resume'} labels={labels} />
      ) : (
        <p>
          {error ? 'Version names unavailable. Reopen Outcomes to retry.' : 'Loading versions…'}
        </p>
      )}
    </>
  )
}
