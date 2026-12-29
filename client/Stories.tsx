import { useRecordPage } from './useRecordPage.ts'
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
  const {
    rows,
    draft,
    dirty,
    busy,
    edit,
    visit,
    save,
    cancel,
    message,
    editing,
    missing,
    pending,
    remove,
  } = useRecordPage('stories', empty, 'profile/questions')
  if (!active) return null
  if (missing) return <a href="#profile/questions">Question unavailable · Back to question bank</a>
  return (
    <article>
      <h2>Interview question bank · {rows.length}</h2>
      <p>
        Capture questions or prepare a STAR story. Add saved answers to a specific round under
        Interview prep. Leave the answer blank to track a skill to practice.
      </p>
      {editing ? (
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            await save(draft)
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
                    edit({ ...draft, [k]: e.target.value })
                  }}
                />
              </label>
            ))}
            <button className="primary" disabled={!dirty || !draft.question.trim()}>
              Save practice question
            </button>{' '}
            <button type="button" onClick={cancel}>
              Cancel
            </button>
          </fieldset>
        </form>
      ) : (
        <button className="primary" onClick={() => visit()}>
          {pending('new') ? 'Resume question draft' : '+ Add question'}
        </button>
      )}
      <p role="status">{message}</p>
      {!editing &&
        rows.map((r) => (
          <details key={r.id}>
            <summary>
              {r.value.question} · {r.value.skill}
              {pending(r.id) && ' · Unsaved draft'}
            </summary>
            <p className="copy">{star(r.value)}</p>
            <button disabled={dirty || busy} onClick={() => visit(r.id)}>
              Edit answer
            </button>
            <button disabled={busy || dirty} onClick={() => remove(r.id)}>
              Delete question
            </button>
          </details>
        ))}
    </article>
  )
}
