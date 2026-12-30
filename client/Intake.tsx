import { useState } from 'react'
import { extractPosting, postingJob, readMail, mailPlan, type MailUpdate } from './intake.ts'
import { limits, type ApplicationRow, type Plan } from './rules.ts'
import type { ScheduleProps } from './Today.tsx'
const labels = {
  company: 'Employer',
  role: 'Position',
  location: 'Location',
  salary: 'Salary',
  url: 'Posting link',
  deadline: 'Application deadline',
} as const
export function PostingImport({ busy, review }: Pick<ScheduleProps, 'busy' | 'review'>) {
  const [text, paste] = useState('')
  const [fields, set] = useState<ReturnType<typeof extractPosting>>()
  return (
    <details className="workbench">
      <summary>Paste a job posting</summary>
      <p>Extract details in this browser. Check the original wording before saving.</p>
      <div className="source-review">
        <div>
          <label>
            Posting text
            <textarea
              rows={fields ? 14 : 4}
              maxLength={limits.jd}
              value={text}
              onChange={(e) => {
                paste(e.target.value)
                set(undefined)
              }}
            />
          </label>
          <button type="button" disabled={!text.trim()} onClick={() => set(extractPosting(text))}>
            Extract details
          </button>
          {fields && (
            <button
              type="button"
              onClick={() => {
                paste('')
                set(undefined)
              }}
            >
              Clear posting
            </button>
          )}
        </div>
        {fields && (
          <div>
            {(Object.keys(labels) as (keyof typeof labels)[]).map((k) => (
              <label key={k}>
                {labels[k]}
                <input
                  type={k === 'deadline' ? 'date' : 'text'}
                  value={fields[k]}
                  onChange={(e) => set({ ...fields, [k]: e.target.value })}
                />
              </label>
            ))}
            <label>
              Key requirements
              <textarea
                rows={4}
                value={fields.requirements}
                onChange={(e) => set({ ...fields, requirements: e.target.value })}
              />
            </label>
            <p>
              Location, salary and requirements go in Notes. The full posting stays in the job
              description. Check the deadline here before continuing.
            </p>
            <button
              className="primary"
              type="button"
              disabled={busy || !fields.company.trim() || !fields.role.trim()}
              onClick={() => review(postingJob(fields, text), fields.deadline)}
            >
              Review application
            </button>
          </div>
        )}
      </div>
    </details>
  )
}
export function EmailImport({
  items,
  today,
  details,
  busy,
}: Pick<ScheduleProps, 'items' | 'today' | 'details' | 'busy'>) {
  const [text, paste] = useState('')
  const [id, choose] = useState('')
  const [proposal, set] = useState<MailUpdate>()
  const [dates, list] = useState<string[]>([])
  const index = items.findIndex((r) => r.id === id)
  return (
    <details className="workbench mail-in">
      <summary>Review a recruiter email</summary>
      <p>
        Paste the latest message only. The original stays in this tab until cleared or you leave
        Today. Only approved updates go on your board.
      </p>
      <div className="source-review">
        <div>
          <label>
            Recruiter message
            <textarea
              rows={proposal ? 9 : 4}
              maxLength={40000}
              value={text}
              onChange={(e) => {
                paste(e.target.value)
                set(undefined)
              }}
            />
          </label>
          <button
            type="button"
            disabled={!text.trim()}
            onClick={() => {
              const result = readMail(text, items)
              choose(items[result.index]?.id ?? '')
              list(result.dates)
              set({
                type: result.type,
                interview: result.dates.length === 1 ? result.dates[0] : '',
                day: today,
                note: '',
              })
            }}
          >
            Find application
          </button>
          <button
            type="button"
            onClick={() => {
              paste('')
              set(undefined)
            }}
          >
            Clear email
          </button>
        </div>
        {proposal && (
          <div>
            <label>
              Matched application
              <select value={id} onChange={(e) => choose(e.target.value)}>
                <option value="">Choose an application</option>
                {items.map((r) => (
                  <option value={r.id} key={r.id}>
                    {r.job.company} · {r.job.role} · {r.submitted || r.createdAt.slice(0, 10)}
                  </option>
                ))}
              </select>
            </label>
            {index < 0 && <p>No unique match. Select the application before continuing.</p>}
            <label>
              Proposed update
              <select
                value={proposal.type}
                onChange={(e) => set({ ...proposal, type: e.target.value as MailUpdate['type'] })}
              >
                <option value="Interview">Log reply and schedule interview</option>
                <option value="Rejection">Log reply and mark rejected</option>
                <option value="Reply">Log reply only</option>
                <option value="Receipt">Log automated receipt</option>
              </select>
            </label>
            {!!dates.length && <p>Dates found · {dates.join(', ')}</p>}
            <label>
              Received on
              <input
                type="date"
                max={today}
                value={proposal.day}
                onChange={(e) => set({ ...proposal, day: e.target.value })}
              />
            </label>
            {proposal.type === 'Interview' && (
              <label>
                Proposed interview date
                <input
                  type="date"
                  value={proposal.interview}
                  onChange={(e) => set({ ...proposal, interview: e.target.value })}
                />
              </label>
            )}
            <label>
              Note to keep
              <input
                maxLength={1000}
                placeholder={proposal.type}
                value={proposal.note}
                onChange={(e) => set({ ...proposal, note: e.target.value })}
              />
            </label>
            <button
              type="button"
              className="primary"
              disabled={
                busy ||
                index < 0 ||
                !proposal.day ||
                proposal.day > today ||
                (proposal.type === 'Interview' && !proposal.interview)
              }
              onClick={() =>
                details(index, {
                  index,
                  kind: 'Contact',
                  title: 'Email review',
                  day: proposal.day,
                  mail: proposal,
                })
              }
            >
              Review in Details
            </button>
          </div>
        )}
      </div>
    </details>
  )
}
export function EmailReview({
  row,
  plan,
  mail,
  set,
}: {
  row: ApplicationRow
  plan: Plan
  mail: MailUpdate
  set: (p: Plan) => void
}) {
  const [added, mark] = useState(false)
  const [error, warn] = useState('')
  return (
    <div className="workbench" data-mail="" tabIndex={-1}>
      <h3>Review email update</h3>
      <p>
        {mail.day} · {mail.type} · {mail.note || mail.type}
      </p>
      {mail.type === 'Interview' && (
        <p>
          Add a round on {mail.interview}. Check the time and type under Interviews. Your stage
          stays unchanged.
        </p>
      )}
      {mail.type === 'Rejection' && (
        <p>This will move the application to Rejected when you save.</p>
      )}
      {added ? (
        <p role="status">
          Added to the form. Review your changes and choose Save details to keep them.
        </p>
      ) : (
        <button
          type="button"
          onClick={() => {
            try {
              set(mailPlan(row, plan, mail))
              mark(true)
            } catch (e) {
              warn((e as Error).message)
            }
          }}
        >
          Add proposed update to form
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
