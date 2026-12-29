import { useState } from 'react'
import { useRecords } from './useRecords.ts'
import { useDraftGuard } from './useDraftGuard.ts'
const empty = { question: '', skill: '', situation: '', task: '', action: '', result: '' }
export type Story = typeof empty
export function star(s: Story) {
  return [
    s.question,
    'Situation: ' + s.situation,
    'Task: ' + s.task,
    'Action: ' + s.action,
    'Result: ' + s.result,
  ].join('\n')
}
export function Stories({ active }: { active: boolean }) {
  const { rows, update, message, busy } = useRecords<Story>('stories')
  const [id, select] = useState('')
  const [draft, edit] = useState(empty)
  const [dirty, mark] = useState(false)
  useDraftGuard(dirty)
  if (!active) return null
  function reset() {
    select('')
    edit(empty)
    mark(false)
  }
  return (
    <article>
      <h2>Interview question bank · {rows.length}</h2>
      <p>
        Capture questions or prepare a STAR story. Add saved answers to a specific round under
        Interview prep. Leave the answer blank to track a skill to practice.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (await update(id, draft)) reset()
        }}
      >
        <fieldset disabled={busy}>
          {(Object.keys(empty) as (keyof Story)[]).map((k, i) => (
            <label key={k}>
              {
                [
                  'Interview question',
                  'Skill to practice',
                  'Situation',
                  'Task',
                  'Action',
                  'Result',
                ][i]
              }
              <textarea
                rows={i < 2 ? 1 : 2}
                maxLength={i === 0 ? 300 : i === 1 ? 100 : 750}
                required={!i}
                value={draft[k]}
                onChange={(e) => {
                  mark(true)
                  edit({ ...draft, [k]: e.target.value })
                }}
              />
            </label>
          ))}
          <button disabled={!dirty || !draft.question.trim()}>Save practice question</button>{' '}
          <button type="button" onClick={reset}>
            Clear practice form
          </button>
        </fieldset>
      </form>
      <p role="status">{message}</p>
      {rows.map((r) => (
        <details key={r.id}>
          <summary>
            {r.value.question} · {r.value.skill}
          </summary>
          <p className="copy">{star(r.value)}</p>
          <button
            disabled={dirty || busy}
            onClick={() => {
              select(r.id)
              edit(r.value)
            }}
          >
            Edit answer
          </button>
          <button
            disabled={busy || dirty}
            onClick={async () => {
              if (await update(r.id, null)) reset()
            }}
          >
            Delete question
          </button>
        </details>
      ))}
    </article>
  )
}
