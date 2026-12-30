import { MockInterview } from './Assistant.tsx'
import { useEffect, useRef, useState } from 'react'
import { preferences } from './aiPreferences.ts'
import { practiceTopics, practiceQuestions } from './practiceQuestions.ts'
import { appendNote } from './interview.ts'

export function InterviewCoach({
  jd,
  kind,
  practice,
  notes,
  edit,
}: {
  jd: string
  kind: string
  practice: (text: string) => void
  notes?: string
  edit?: (notes: string) => void
}) {
  const [opened, toggle] = useState(false)
  return (
    <details
      className="coach"
      onToggle={(e) => {
        if (e.currentTarget.open) toggle(true)
      }}
    >
      <summary>Practice with local AI</summary>
      {opened && <QuestionSet {...{ jd, kind, practice, notes, edit }} />}
    </details>
  )
}

function QuestionSet({ jd, kind, practice, notes, edit }: Parameters<typeof InterviewCoach>[0]) {
  const topics = practiceTopics(jd)
  const [index, choose] = useState(0)
  const passage = topics[index]
  const [result, show] = useState<Awaited<ReturnType<typeof practiceQuestions>>>()
  const [message, say] = useState('')
  const [busy, lock] = useState(false)
  const active = useRef<AbortController | null>(null)
  useEffect(() => () => active.current?.abort(), [])
  const settings = preferences()
  if (!passage) return <p>Add a job description first to practice from the posting.</p>
  if (!settings.engine || settings.engine === 'off')
    return <p>Enable a local model in Profile → AI settings or use the built-in questions below.</p>
  async function generate() {
    const request = new AbortController()
    active.current = request
    lock(true)
    say('')
    try {
      const next = await practiceQuestions(
        kind,
        passage,
        settings,
        AbortSignal.any([request.signal, AbortSignal.timeout(90000)]),
      )
      if (!request.signal.aborted) show(next)
    } catch {
      if (!request.signal.aborted)
        say(
          'No practice set returned. Check your local model, restart an older Shortlist helper or use the built-in questions.',
        )
    } finally {
      if (!request.signal.aborted) lock(false)
    }
  }
  const addition = result && [result.question, result.followUp].join('\n')
  const next = addition && notes !== undefined ? appendNote(notes, addition) : null
  return (
    <div className="prompt">
      <label>
        Posting excerpt for practice
        <select
          value={index}
          disabled={busy}
          onChange={(e) => {
            choose(Number(e.target.value))
            show(undefined)
            say('')
          }}
        >
          {topics.map((t, i) => (
            <option value={i} key={t}>
              {i + 1}. {t.slice(0, 85)}
            </option>
          ))}
        </select>
      </label>
      <blockquote>{passage}</blockquote>
      <p>
        Generate sends only this excerpt and the interview type to your selected local model.
        Questions are practice examples.
      </p>
      <button type="button" onClick={generate} disabled={busy}>
        {busy ? 'Generating questions…' : 'Generate practice questions'}
      </button>
      {busy && (
        <button
          type="button"
          onClick={() => {
            active.current?.abort()
            lock(false)
          }}
        >
          Stop generation
        </button>
      )}
      {message && <p role="alert">{message}</p>}
      {result && (
        <div aria-live="polite">
          <h4>{result.question}</h4>
          <MockInterview
            key={result.question}
            first={result.question}
            {...{ passage, notes, edit }}
          />
          <p>Follow-up · {result.followUp}</p>
          <details>
            <summary>What to cover in your answer</summary>
            <p>{result.guidance}</p>
          </details>
          <button type="button" onClick={() => practice(result.question)}>
            Schedule this question
          </button>
          {edit && (
            <button
              type="button"
              disabled={!next || (!!addition && notes?.includes(addition))}
              onClick={() => next && edit(next)}
            >
              Add questions to notes
            </button>
          )}
        </div>
      )}
    </div>
  )
}
