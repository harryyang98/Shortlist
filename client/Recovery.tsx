import { useState } from 'react'
import type { Recovery } from './boardRead.ts'
import { jobIssues, stages, type Job } from './rules.ts'

const labels: Record<keyof Job, string> = {
  company: 'Company',
  role: 'Role',
  stage: 'Stage',
  until: 'Reapply from',
  url: 'Posting URL',
  notes: 'Notes',
  jd: 'Job description',
}

export function downloadJson(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}

export function BoardRecovery({
  snapshot,
  busy,
  notice,
  reload,
  save,
}: {
  snapshot: Recovery
  busy: boolean
  notice: string
  reload: () => Promise<boolean>
  save: (jobs: Job[]) => void
}) {
  const [drafts, setDrafts] = useState<Record<number, Job>>({})
  const original = snapshot.kind === 'repair' ? snapshot.board.jobs : []
  const jobs = original.map((job, index) => drafts[index] ?? job)
  const dirty = Object.keys(drafts).length > 0
  const affected =
    snapshot.kind === 'repair' ? snapshot.issues.filter((i) => Object.keys(i).length).length : 0
  const currentIssues =
    snapshot.kind === 'repair'
      ? snapshot.issues.map((issues, index) => (drafts[index] ? jobIssues(drafts[index]) : issues))
      : []
  const canSave = currentIssues.every((issues) => Object.keys(issues).length === 0)

  return (
    <main className="recovery" aria-busy={busy}>
      <header>
        <div>
          <strong>✓ Shortlist · My board</strong>
          <h1>Board recovery</h1>
        </div>
        <button onClick={() => downloadJson(snapshot.original, 'shortlist-original.json')}>
          Download original JSON
        </button>
      </header>
      {snapshot.kind === 'readonly' ? (
        <article>
          <h2>Unrecognized board data</h2>
          <p>
            Editing is disabled to protect your records. Download the original response before
            checking your server or reloading.
          </p>
        </article>
      ) : (
        <>
          <p>
            Review {affected} of {jobs.length} applications. Changes stay in this tab until you save
            all repairs together. Download the original first for a private backup.
          </p>
          {snapshot.issues.map((issues, index) => {
            const fields = Object.keys(issues) as (keyof Job)[]
            if (!fields.length) return null
            const job = jobs[index]
            const errors = currentIssues[index]
            return (
              <article key={index}>
                <h2>
                  Application {index + 1} · {original[index].company} / {original[index].role}
                </h2>
                {fields.map((field) => {
                  const id = 'repair-' + index + '-' + field
                  const props = {
                    id,
                    disabled: busy,
                    value: job[field],
                    'aria-invalid': !!errors[field],
                    'aria-describedby': errors[field] ? id + '-error' : undefined,
                    onChange: (e: React.ChangeEvent<HTMLTextAreaElement | HTMLSelectElement>) => {
                      setDrafts({ ...drafts, [index]: { ...job, [field]: e.target.value } })
                    },
                  }
                  return (
                    <div key={field}>
                      <label htmlFor={id}>{labels[field]}</label>
                      {field === 'stage' ? (
                        <select {...props}>
                          <option disabled value={original[index].stage}>
                            {original[index].stage || 'Unknown stage'}
                          </option>
                          {stages.map((stage) => (
                            <option key={stage}>{stage}</option>
                          ))}
                        </select>
                      ) : (
                        <textarea rows={field === 'notes' || field === 'jd' ? 4 : 2} {...props} />
                      )}
                      {errors[field] && (
                        <p className="alert" id={id + '-error'}>
                          {errors[field]}
                        </p>
                      )}
                    </div>
                  )
                })}
              </article>
            )
          })}
          <details>
            <summary>Review all {original.length} original applications</summary>
            <ol>
              {original.map((job, index) => (
                <li key={index}>
                  <details>
                    <summary>
                      {job.company} · {job.role}
                    </summary>
                    <dl>
                      {(Object.keys(labels) as (keyof Job)[]).map((field) => (
                        <div key={field}>
                          <dt>{labels[field]}</dt>
                          <dd>{job[field] || '—'}</dd>
                        </div>
                      ))}
                    </dl>
                  </details>
                </li>
              ))}
            </ol>
          </details>
        </>
      )}
      <div role="status">{busy ? 'Working…' : notice}</div>
      <footer>
        <button
          disabled={busy}
          onClick={async () => {
            if (dirty && !confirm('Discard unsaved repairs and reload My board?')) return
            if (await reload()) setDrafts({})
          }}
        >
          Reload My board
        </button>
        {snapshot.kind === 'repair' && (
          <button className="primary" disabled={busy || !canSave} onClick={() => save(jobs)}>
            Save repairs
          </button>
        )}
      </footer>
    </main>
  )
}
