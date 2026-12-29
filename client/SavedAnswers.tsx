import { useRecordPage } from './useRecordPage.ts'
import { answerKey, oneLine, type Answer } from './answers.ts'
import type { ApplicationRow } from './rules.ts'
const empty: Answer = { question: '', answer: '', uses: {} }
export function SavedAnswers({
  active,
  items,
  details,
}: {
  active: boolean
  items: ApplicationRow[]
  details: (i: number) => void
}) {
  const {
    rows,
    id,
    editing,
    draft,
    edit,
    save,
    visit,
    missing,
    cancel,
    busy,
    message,
    dirty,
    pending,
    remove,
  } = useRecordPage('answers', empty, 'profile/answers')
  if (!active) return null
  if (missing) return <a href="#profile/answers">Back to saved answers</a>
  const current = rows.find((r) => r.id === id)?.value
  const duplicate = rows.some(
    (r) => r.id !== id && answerKey(r.value.answer) === answerKey(draft.answer),
  )
  const valid = draft.question.trim() && draft.answer.trim().split(/\s+/).length >= 3 && !duplicate
  function history(answer: Answer) {
    const uses = Object.entries(answer.uses)
    if (!uses.length) return <small>No applications yet</small>
    return (
      <details>
        <summary>
          Used in {uses.length} {uses.length === 1 ? 'application' : 'applications'}
        </summary>
        {uses.map(([key, kind]) => {
          const i = items.findIndex((r) => r.id === key)
          const job = items[i]?.job
          return (
            <div className="answer-use" key={key}>
              {job ? (
                <button onClick={() => details(i)}>
                  {job.role} · {job.company}
                </button>
              ) : (
                <span>Application unavailable</span>
              )}
              <small>
                {kind === 'both'
                  ? 'Resume and cover letter'
                  : kind === 'letter'
                    ? 'Cover letter'
                    : 'Resume'}
              </small>
            </div>
          )
        })}
      </details>
    )
  }
  return (
    <article className="answer-library">
      {editing ? (
        <>
          <h2>{id ? 'Edit answer' : 'Add an answer'}</h2>
          <form
            onSubmit={async (e) => {
              e.preventDefault()
              if (valid)
                await save({
                  question: draft.question.trim(),
                  answer: oneLine(draft.answer),
                  uses: current?.uses ?? {},
                })
            }}
          >
            <fieldset disabled={busy}>
              {id ? (
                <>
                  <strong>Original question</strong>
                  <p className="copy">{draft.question}</p>
                </>
              ) : (
                <label>
                  Original question
                  <textarea
                    required
                    maxLength={40000}
                    value={draft.question}
                    onChange={(e) => edit({ ...draft, question: e.target.value })}
                  />
                </label>
              )}
              <label>
                Answer
                <textarea
                  required
                  rows={5}
                  maxLength={1200}
                  value={draft.answer}
                  onChange={(e) => edit({ ...draft, answer: e.target.value })}
                />
              </label>
              <p>
                {duplicate
                  ? 'This answer is already saved.'
                  : 'Write at least three words. Changes affect future drafts only.'}
              </p>
              <button className="primary" disabled={!dirty || !valid}>
                Save answer
              </button>{' '}
              <button type="button" onClick={cancel}>
                Cancel
              </button>
            </fieldset>
          </form>
          {current && history(current)}
        </>
      ) : (
        <>
          <div className="answer-head">
            <h2>
              {rows.length} saved {rows.length === 1 ? 'answer' : 'answers'}
            </h2>
            <button onClick={() => visit()} disabled={busy}>
              {pending('new') ? 'Resume draft' : '+ Add answer'}
            </button>
          </div>
          <p>
            Usage starts when you apply an answer to a resume or cover letter. It includes earlier
            wording and doesn’t indicate submission.
          </p>
          {!rows.length && (
            <p>
              Choose <b>Save to Profile</b> while tailoring a document, or add a question and answer
              here. Earlier answers saved as achievements remain in{' '}
              <a href="#profile">Career profile</a>.
            </p>
          )}
          {rows.map(({ id: key, value }) => (
            <section key={key}>
              <h3>{value.question}</h3>
              <p>{value.answer}</p>
              {history(value)}
              <div className="answer-tools">
                <button disabled={busy} onClick={() => visit(key)}>
                  {pending(key) ? 'Resume edits' : 'Edit answer'}
                </button>
                <button className="danger" disabled={busy} onClick={() => remove(key)}>
                  Delete answer
                </button>
              </div>
            </section>
          ))}
        </>
      )}
      <p role="status">{message}</p>
    </article>
  )
}
