import { useState } from 'react'
import { useCareer } from './Career.tsx'
import { progressFor, type Goals } from './coaching.ts'
import type { ApplicationRow } from './rules.ts'
const labels = { applications: 'Applications submitted', messages: 'Messages sent' }
const keys = Object.keys(labels) as (keyof Goals)[]
export function WeeklyGoals({ items, today }: { items: ApplicationRow[]; today: string }) {
  const { data, busy, save } = useCareer()
  const goals = data.goals?.values as Goals | undefined
  const [draft, set] = useState<Goals>()
  const [message, say] = useState('')
  const result = goals && progressFor(items, today, goals)
  async function store() {
    if (!draft) return
    const ok = await save('goals', {
      applications: String(+draft.applications),
      messages: String(+draft.messages),
    })
    if (ok) set(undefined)
    say(ok ? 'Weekly goals saved.' : 'Could not save goals. Check your board.')
  }
  return (
    <section className="goal-plan">
      <h3>Weekly goals</h3>
      {result && goals && (
        <>
          {keys.map((key) => {
            const count = key === 'applications' ? result.recent : result.sent
            return (
              <div className="goal" key={key}>
                <span>{labels[key]}</span>
                <b>
                  {count} / {goals[key]}
                </b>
                <progress aria-label={labels[key]} value={count} max={goals[key]} />
              </div>
            )
          })}
          <h4>Suggested plan</h4>
          <ol>
            {result.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </>
      )}
      {!draft ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            set(goals ?? { applications: '5', messages: '2' })
            say('')
          }}
        >
          {goals ? 'Edit goals' : 'Set weekly goals'}
        </button>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void store()
          }}
        >
          <p>
            Targets roll forward daily. Progress counts submissions and messages logged as Sent over
            the last seven days.
          </p>
          <div className="pair">
            {keys.map((k) => (
              <label key={k}>
                {labels[k]}
                <input
                  type="number"
                  required
                  min={1}
                  max={100}
                  value={draft[k]}
                  onChange={(e) => set({ ...draft, [k]: e.target.value })}
                />
              </label>
            ))}
          </div>
          <button disabled={busy} className="primary">
            Save weekly goals
          </button>
          <button disabled={busy} type="button" onClick={() => set(undefined)}>
            Cancel
          </button>
        </form>
      )}
      <div role="status">{message}</div>
    </section>
  )
}
