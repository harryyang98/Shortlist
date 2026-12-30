import { useState, useEffect, useRef } from 'react'
import { preferences } from './aiPreferences.ts'
import { ask } from './semanticReview.ts'
import { useCareer } from './Career.tsx'
import { type Answer, answerKey, oneLine } from './answers.ts'
import { evidenceFor, composeAnswer, reviewTurn } from './coaching.ts'
import { appendNote } from './interview.ts'
import type { AnalysisInput } from '../local-ai/analysis.ts'

function useAssistant() {
  const [message, say] = useState('')
  const [pending, set] = useState(false)
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])
  function stop() {
    controller.current?.abort()
    set(false)
  }
  async function run(input: AnalysisInput, apply: (data: Record<string, string>) => void) {
    const request = new AbortController()
    controller.current = request
    set(true)
    say('')
    try {
      const result = await ask(
        input,
        preferences(),
        AbortSignal.any([request.signal, AbortSignal.timeout(90000)]),
      )
      if (!request.signal.aborted) apply(result)
    } catch (e) {
      if (!request.signal.aborted)
        say((e as Error).message + ' Check your local model and restart an older helper.')
    } finally {
      if (!request.signal.aborted) set(false)
    }
  }
  return {
    pending,
    run,
    say,
    status: (
      <>
        {pending && (
          <button type="button" onClick={stop}>
            Stop generation
          </button>
        )}
        <p role="status">{message}</p>
      </>
    ),
  }
}
export function Screening({ resume }: { resume: string }) {
  const { data, busy, save } = useCareer()
  const [question, askFor] = useState('')
  const [limit, cap] = useState('500')
  const [draft, edit] = useState('')
  const [picked, pick] = useState<string[]>([])
  const { run, say, pending, status } = useAssistant()
  const values = data.answers?.values ?? {}
  const answers = Object.values(values).map((v) => JSON.parse(v) as Answer)
  const sources = evidenceFor(question, resume, data.profile?.values ?? {}, answers)
  const selected = sources.flatMap((s, i) => (picked.includes(s.text) ? ['E' + (i + 1)] : []))
  const valid = Number.isInteger(+limit) && +limit >= 1 && +limit <= 1200
  const canUse = valid && draft.trim() && draft.length <= +limit && question.trim()
  const duplicate = answers.some((a) => answerKey(a.answer) === answerKey(draft))
  const ai = preferences().engine
  function compose(ids: string[]) {
    const result = composeAnswer(sources, ids, +limit)
    edit(result)
    pick(result.split('\n'))
    say('Draft assembled from the checked passages. Edit for tone and accuracy.')
  }
  return (
    <details className="workbench screening">
      <summary>Answer a screening question</summary>
      <p>
        Use this resume, Profile and saved answers. Drafts use exact passages. Check that every line
        answers the question before copying.
      </p>
      <label>
        Screening question
        <textarea
          rows={2}
          maxLength={1200}
          disabled={pending}
          value={question}
          onChange={(e) => {
            askFor(e.target.value)
            say('')
            pick([])
          }}
        />
      </label>
      <label>
        Character limit
        <input
          type="number"
          min="1"
          max="1200"
          value={limit}
          disabled={pending}
          onChange={(e) => cap(e.target.value)}
        />
      </label>
      {question.trim() && (
        <>
          <h4>Supporting evidence</h4>
          {!sources.length && (
            <p>Paste resume text above or save specific achievements in Profile.</p>
          )}
          {sources.map((s, i) => (
            <label key={i} className="source-choice">
              <input
                type="checkbox"
                checked={picked.includes(s.text)}
                disabled={pending}
                onChange={(e) =>
                  pick(e.target.checked ? [...picked, s.text] : picked.filter((t) => t !== s.text))
                }
              />
              <span>
                <b>{s.source}</b> {s.text}
              </span>
            </label>
          ))}
          <button
            type="button"
            disabled={pending || !valid || !selected.length}
            onClick={() => {
              try {
                compose(selected)
              } catch (e) {
                say((e as Error).message)
              }
            }}
          >
            {draft ? 'Replace draft with selection' : 'Draft from selection'}
          </button>
          {ai && ai !== 'off' && !!sources.length && (
            <>
              <p>
                Local AI receives the question and all excerpts above. It selects one passage.
                Drafting stops if it exceeds the limit.
              </p>
              <button
                type="button"
                disabled={pending || !valid}
                onClick={() =>
                  run(
                    {
                      screening: question,
                      sources: Object.fromEntries(sources.map((s, i) => ['E' + (i + 1), s.text])),
                    },
                    (result) => compose([result.first]),
                  )
                }
              >
                {pending
                  ? 'Selecting evidence…'
                  : draft
                    ? 'Replace draft with local AI'
                    : 'Draft with local AI'}
              </button>
            </>
          )}
        </>
      )}
      <label>
        Screening answer
        <textarea
          rows={5}
          maxLength={1200}
          disabled={pending}
          value={draft}
          onChange={(e) => {
            edit(e.target.value)
            say('')
          }}
        />
      </label>
      <p className={valid && draft.length <= +limit ? '' : 'alert'}>
        {valid ? draft.length + ' / ' + limit + ' characters' : 'Choose a limit from 1 to 1,200.'} ·
        Unsaved text clears when Details closes.
      </p>
      <button
        type="button"
        disabled={!canUse || pending}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(draft)
            say('Copied.')
          } catch {
            say('Select and copy your answer manually.')
          }
        }}
      >
        Copy answer
      </button>
      <button
        type="button"
        disabled={
          busy ||
          pending ||
          !canUse ||
          duplicate ||
          oneLine(draft).split(/\s+/).length < 3 ||
          answers.length >= 50
        }
        onClick={async () =>
          say(
            (await save('answers', {
              ...values,
              [crypto.randomUUID()]: JSON.stringify({
                question: question.trim(),
                answer: oneLine(draft),
                uses: {},
              }),
            }))
              ? 'Saved in Profile.'
              : 'Could not save. Check your board.',
          )
        }
      >
        {duplicate ? 'Already in Profile' : 'Save answer to Profile'}
      </button>
      {status}
    </details>
  )
}

type Turn = ReturnType<typeof reviewTurn> & { question: string; answer: string }
export function MockInterview({
  passage,
  first,
  notes,
  edit,
}: {
  passage: string
  first: string
  notes?: string
  edit?: (s: string) => void
}) {
  const [turns, record] = useState<Turn[]>([])
  const [answer, type] = useState('')
  const { run, pending, status, say } = useAssistant()
  const question = turns.at(-1)?.next ?? first
  const summary =
    'Mock interview · ' +
    turns.length +
    '/3 completed\n' +
    turns
      .map((t, i) => i + 1 + '. ' + t.question.slice(0, 180) + '\n' + t.star.slice(0, 280))
      .join('\n')
  const next = appendNote(notes ?? '', summary)
  return (
    <details className="workbench mock">
      <summary>Mock interview · {turns.length}/3 answered</summary>
      <progress aria-label="Questions answered" value={turns.length} max={3} />
      {turns.map((t, i) => (
        <section key={i}>
          <strong>{t.question}</strong>
          <p>{t.answer}</p>
          <p>
            <b>Feedback</b> {t.feedback}
          </p>
          <p>
            <b>STAR coaching</b> {t.star}
          </p>
        </section>
      ))}
      {turns.length < 3 ? (
        <>
          {turns.at(-1)?.generated === false && <p>Built-in STAR follow-up</p>}
          <h4>{question}</h4>
          <p>
            Describe the situation, your task, the action you took and the result. Feedback sends
            the selected excerpt, this question and your answer to your local model.
          </p>
          <label>
            Your practice answer
            <textarea
              maxLength={1800}
              rows={5}
              value={answer}
              disabled={pending}
              onChange={(e) => type(e.target.value)}
            />
          </label>
          <button
            type="button"
            disabled={pending || !answer.trim()}
            onClick={() =>
              run({ mock: passage, question, answer }, (data) => {
                const result = reviewTurn(data, [...turns.map((t) => t.question), question])
                record([...turns, { question, answer, ...result }])
                type('')
                say('Feedback ready for question ' + (turns.length + 1) + '.')
              })
            }
          >
            {pending ? 'Reviewing answer…' : 'Get feedback'}
          </button>
        </>
      ) : (
        <h4>Practice complete. Pick one improvement for next time.</h4>
      )}
      {status}
      <p>
        Changing the prompt or closing Details clears this session. Add the question and STAR
        summaries to notes, then Save details to keep your progress.
      </p>
      {turns.length > 0 && edit && (
        <button
          type="button"
          disabled={pending || !next || notes?.includes(summary)}
          onClick={() => next && edit(next)}
        >
          Add practice summary to notes
        </button>
      )}
      {!next && <p>Make space in your round notes to keep this summary.</p>}
      {turns.length === 3 && (
        <button
          type="button"
          onClick={() => {
            record([])
            say('')
          }}
        >
          Practice again
        </button>
      )}
    </details>
  )
}
