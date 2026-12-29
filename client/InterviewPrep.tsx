import { prompts, debrief, appendNote } from './interview.ts'
import type { Round } from './rules.ts'
export function InterviewPrep({
  round,
  jd,
  edit,
}: {
  round: Round
  jd: string
  edit: (notes: string) => void
}) {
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
      <h4>After the interview</h4>
      {add(debrief, 'Add debrief template')}
      <p>
        {4000 - round.notes.length} characters left. Edit the notes below and save details to keep
        them.
      </p>
    </details>
  )
}
