import { star, type Story } from './Stories.tsx'
import { useRecords } from './useRecords.ts'
import { prompts, debrief, appendNote } from './interview.ts'
import type { Round } from './rules.ts'
export function InterviewPrep({
  practice,
  round,
  jd,
  edit,
}: {
  practice: (text: string) => void
  round: Round
  jd: string
  edit: (notes: string) => void
}) {
  const { rows } = useRecords<Story>('stories')
  function add(text: string, label: string) {
    const next = appendNote(round.notes, text)
    return (
      <button
        type="button"
        disabled={next === null}
        onClick={() => {
          if (next !== null) edit(next)
        }}
      >
        {label}
      </button>
    )
  }
  return (
    <details className="prep">
      <summary>Interview prep and debrief</summary>
      <p>
        Practice for {round.kind}. For each answer, outline the situation, your action and a
        measurable result.
      </p>
      {prompts(round.kind, jd).map((q) => (
        <div key={q}>
          <p>{q}</p>
          {add(q + '\nAnswer: ', 'Add to notes')}
        </div>
      ))}
      <h4>Practice bank</h4>
      {!rows.length && <p>Save interview questions and STAR examples in Profile.</p>}
      {rows.map((r) => (
        <div key={r.id}>
          <p>{r.value.question}</p>
          {add(star(r.value), 'Use saved example')}
          <button type="button" onClick={() => practice(r.value.question)}>
            Schedule practice
          </button>
        </div>
      ))}
      <h4>After the interview</h4>
      {round.status === 'Completed' && (
        <>
          <label>
            Thank-you draft
            <textarea
              readOnly
              value={
                'Hello ' +
                (round.meeting?.interviewer || 'there') +
                ', thank you for the ' +
                round.kind +
                ' conversation. I appreciated learning more about the team. I look forward to hearing about next steps.'
              }
            />
          </label>
          <button type="button" onClick={() => practice(round.outcome || round.kind)}>
            Plan next practice
          </button>
        </>
      )}
      {add(debrief, 'Add debrief template')}
      <p>
        {4000 - round.notes.length} characters left. Edit the notes below and save details to keep
        them.
      </p>
    </details>
  )
}
