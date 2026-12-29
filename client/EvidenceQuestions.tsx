import { useState } from 'react'
import type { Detail } from './grounding.ts'
import { originalQuestion, prompt, answerKey, oneLine, type Answer } from './answers.ts'
import { useCareer } from './Career.tsx'
import { useRecords } from './useRecords.ts'

export function SaveAnswer({ answer, question }: { answer: string; question: string }) {
  const { demo } = useCareer()
  const { rows, update, busy, message } = useRecords<Answer>('answers')
  if (rows.some((r) => answerKey(r.value.answer) === answerKey(answer)))
    return (
      <span className="answer-saved" role="status">
        ✓ Saved in <a href="#profile/answers">Profile</a>
        {demo ? ' until demo refresh' : ''}
      </span>
    )
  return (
    <>
      <button
        type="button"
        disabled={busy}
        onClick={() => update('', { question, answer: oneLine(answer), uses: {} })}
      >
        Save to Profile
      </button>
      {message && <p role="status">{message}</p>}
    </>
  )
}
export function EvidenceQuestions({
  topics,
  details,
  setDetails,
}: {
  topics: string[]
  details: Detail[]
  setDetails: (d: Detail[]) => void
}) {
  const [skipped, skip] = useState<string[]>([])
  const [answer, edit] = useState('')
  const next = topics.find(
    (topic) => !skipped.includes(topic) && !details.some((d) => d.topic === topic),
  )
  const topic = next ?? 'Another relevant example'
  return (
    <div className="evidence-question">
      <h3>{next ? 'Can you support this requirement?' : 'Additional evidence'}</h3>
      <p>Answers stay in this draft unless you save them to Profile for future applications.</p>
      {details.map((d) => (
        <div key={d.topic + d.answer}>
          <b>{d.topic}</b>
          <p>{d.answer}</p>
          <SaveAnswer answer={d.answer} question={originalQuestion(d.topic)} />
          <button
            onClick={() => {
              setDetails(details.filter((x) => x !== d))
              edit('')
            }}
          >
            Remove from draft
          </button>
        </div>
      ))}
      {next && <blockquote>{next}</blockquote>}
      <label>
        {prompt}
        <textarea
          maxLength={900}
          value={answer}
          onChange={(e) => edit(e.target.value)}
          placeholder="Write one factual sentence of at least three words."
        />
      </label>
      <button
        disabled={answer.trim().split(/\s+/).length < 3}
        onClick={() => {
          setDetails([...details, { topic, answer: answer.trim() }])
          edit('')
        }}
      >
        Use this answer
      </button>
      {next && (
        <button
          onClick={() => {
            skip([...skipped, next])
            edit('')
          }}
        >
          Skip this question
        </button>
      )}
      {!!skipped.length && (
        <button
          onClick={() => {
            skip([])
            edit('')
          }}
        >
          Revisit skipped questions
        </button>
      )}
      <p>Generate whenever you’re ready. Unanswered questions won’t add qualifications.</p>
    </div>
  )
}

export function SupplyFact({ question, use }: { question: string; use: (s: string) => void }) {
  const [answer, edit] = useState('')
  return (
    <div className="evidence-question">
      <label>
        {question}
        <textarea
          value={answer}
          maxLength={1200}
          onChange={(e) => edit(e.target.value)}
          placeholder="Enter one verified sentence of at least three words."
        />
      </label>
      <button
        disabled={answer.trim().split(/\s+/).length < 3}
        onClick={() => {
          use(answer.trim())
          edit('')
        }}
      >
        Use my answer instead
      </button>
      <p>You can save your answer to Profile after using it.</p>
    </div>
  )
}
