import type { Communication, Plan, Job } from './rules.ts'
export function CommunicationLog({
  job,
  plan,
  set,
  today,
}: {
  job: Job
  plan: Plan
  set: (p: Plan) => void
  today: string
}) {
  const list = plan.communications ?? []
  function change(i: number, patch: Partial<Communication>) {
    set({ ...plan, communications: list.map((c, k) => (k === i ? { ...c, ...patch } : c)) })
  }
  const last = list
    .map((c) => c.day)
    .sort()
    .at(-1)
  return (
    <details className="log">
      <summary>
        Communication history · {list.length} {last && ' · ' + last}
      </summary>
      <p>
        Record messages manually. A human reply or conversation ends the initial wait. Automated
        receipts do not.
      </p>
      {list.map((c, i) => (
        <fieldset key={i}>
          <div className="pair">
            <label>
              Date of contact
              <input
                type="date"
                required
                max={today}
                value={c.day}
                onChange={(e) => change(i, { day: e.target.value })}
              />
            </label>
            <label>
              Communication type
              <select value={c.kind} onChange={(e) => change(i, { kind: e.target.value })}>
                {['Sent', 'Reply', 'Receipt', 'Call', 'Referral'].map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
          </div>
          <label>
            Person or team
            <input
              maxLength={120}
              value={c.person}
              onChange={(e) => change(i, { person: e.target.value })}
            />
          </label>
          <label>
            Conversation notes
            <textarea
              maxLength={1000}
              value={c.note}
              onChange={(e) => change(i, { note: e.target.value })}
            />
          </label>
          <button
            type="button"
            onClick={() => set({ ...plan, communications: list.filter((x) => x !== c) })}
          >
            Remove entry
          </button>
        </fieldset>
      ))}
      <button
        type="button"
        disabled={list.length >= 100}
        onClick={() =>
          set({
            ...plan,
            communications: [...list, { day: today, kind: 'Sent', person: '', note: '' }],
          })
        }
      >
        Log communication
      </button>
      <button
        type="button"
        disabled={plan.tasks.length >= 30}
        onClick={() =>
          set({
            ...plan,
            tasks: [
              ...plan.tasks,
              { title: 'Follow up with ' + job.company, due: today, done: false },
            ],
          })
        }
      >
        Add follow-up task
      </button>
      <label>
        Follow-up draft · copy and edit before sending
        <textarea
          readOnly
          rows={4}
          value={
            'Hello, I’m following up on my application for ' +
            job.role +
            ' at ' +
            job.company +
            '. Could you share any updates on next steps? Thank you.'
          }
        />
      </label>
    </details>
  )
}
