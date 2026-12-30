import { InterviewCoach } from './InterviewCoach.tsx'
import { useState } from 'react'
import { hits } from './rules.ts'
import { requirements, practice as exercise } from './skillDemand.ts'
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
  const [choice, choose] = useState('')
  const [focus, target] = useState('')
  const skills = [...requirements(jd)].sort(
    (a, b) => Number(b[1].level === 'Required') - Number(a[1].level === 'Required'),
  )
  const skill = skills.find(([name]) => name === focus) ?? skills[0]
  const questions = prompts(round.kind, jd)
  const question = questions.includes(choice) ? choice : questions[0]
  const relevant = rows.filter((r) => skill && hits(r.value.skill).includes(skill[0]))
  function add(text: string, label: string) {
    const next = appendNote(round.notes, text)
    return (
      <button
        type="button"
        disabled={next === null || round.notes.includes(text)}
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
      <InterviewCoach
        key={round.kind}
        jd={jd}
        kind={round.kind}
        practice={practice}
        notes={round.notes}
        edit={edit}
      />
      <div className="prompt">
        <h4>{round.kind} · Practice a question</h4>
        <label>
          Choose a prompt
          <select value={question} onChange={(e) => choose(e.target.value)}>
            {questions.map((q, i) => (
              <option key={q} value={q}>
                {i + 1}. {q}
              </option>
            ))}
          </select>
        </label>
        <strong>{question}</strong>
        <p>
          Give a specific example. Explain your choice, an alternative and how you measured the
          result.
        </p>
        <div className="prep-tools">
          {add(question + '\nAnswer: ', 'Add to notes')}
          <button type="button" onClick={() => practice(question)}>
            Schedule practice
          </button>
        </div>
      </div>
      {skill && (
        <div className="prompt">
          <label>
            Practice from this posting
            <select value={skill[0]} onChange={(e) => target(e.target.value)}>
              {skills.map(([name, r]) => (
                <option key={name} value={name}>
                  {name} · {r.level}
                </option>
              ))}
            </select>
          </label>
          <blockquote>{skill[1].excerpt}</blockquote>
          <strong>{exercise(skill[0])}</strong>
          <button type="button" onClick={() => practice(skill[0] + ' · ' + exercise(skill[0]))}>
            Create practice task
          </button>
          {relevant.length > 0 && <p>{relevant.length} matching examples in your practice bank</p>}
        </div>
      )}
      <details>
        <summary>Practice bank · {rows.length}</summary>
        {!rows.length && <p>Save interview questions and STAR examples in Profile.</p>}
        {[...relevant, ...rows.filter((r) => !relevant.includes(r))].map((r) => (
          <div key={r.id}>
            <p>{r.value.question}</p>
            {add(star(r.value), 'Use saved example')}
            <button type="button" onClick={() => practice(r.value.question)}>
              Schedule practice
            </button>
          </div>
        ))}
      </details>
      <h4>After the interview</h4>
      <p>
        Capture the questions while they’re fresh. Mark the round completed for a thank-you draft.
      </p>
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
