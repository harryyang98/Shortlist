import { CheckCircle2, Circle, MinusCircle, ChevronDown } from 'lucide-react'
import { useState } from 'react'
import type { ApplicationRow, Readiness } from './rules.ts'
import { submission } from './tracking.ts'

const empty: Readiness = { evidence: false, resume: false, letter: 'pending', export: 'pending' }

export function ReadyToApply({
  row,
  gaps,
  saving,
  busy,
  dirty,
  changedResume,
  editJob,
  jump,
  documents,
  check,
  expanded,
  toggle,
}: {
  row: ApplicationRow
  gaps: number | null
  saving: boolean
  busy: boolean
  dirty: boolean
  changedResume: boolean
  editJob: () => void
  jump: (selector: string) => void
  documents: (hash: string) => void
  check: (next: Readiness) => Promise<void>
  expanded: boolean
  toggle: () => void
}) {
  const [error, warn] = useState('')
  const state = row.readiness ?? empty
  const date = submission(row).day
  const posting = !!row.job.jd.trim()
  const resume = () => jump('.resume summary')
  const version = row.resumeId ? 'documents/resumes/' + row.resumeId : 'documents'
  const steps = [
    {
      label: 'Job description',
      done: posting,
      action: posting ? () => jump('.posting-text summary') : editJob,
      disabled: !posting && dirty,
    },
    { label: 'Compare resume with posting', done: gaps !== null, action: resume },
    {
      label: 'Review supporting evidence',
      done: state.evidence,
      key: 'evidence',
      action: () => jump('.resume .results h3'),
      note: gaps
        ? gaps +
          (gaps === 1 ? ' required skill lacks' : ' required skills lack') +
          ' matching evidence'
        : '',
    },
    {
      label: 'Review tailored resume',
      done: state.resume,
      key: 'resume',
      action: () => documents(version),
      disabled: dirty,
    },
    {
      label: 'Review cover letter',
      done: state.letter === 'done',
      key: 'letter',
      action: () => documents('documents/letters'),
      disabled: dirty,
    },
    {
      label: 'Export final documents',
      done: state.export === 'done',
      key: 'export',
      action: () => documents(version),
      disabled: dirty,
    },
    {
      label: date ? 'Submitted · ' + date : 'Record submission date',
      done: !!date,
      action: () => jump('input[name=submitted]'),
    },
  ] as const
  const skipped = Number(state.letter === 'skipped') + Number(state.export === 'skipped')
  const count = steps.filter((s) => s.done).length
  const remaining = steps.length - skipped - count
  async function save(change: Partial<Readiness>) {
    warn('')
    try {
      await check({ ...state, ...change })
    } catch (e) {
      warn('Checklist not saved. ' + (e as Error).message)
    }
  }
  return (
    <section className="readiness">
      <button
        type="button"
        className="ready-heading"
        aria-expanded={expanded}
        aria-controls="ready-list"
        onClick={toggle}
      >
        <strong>{date ? 'Application submitted' : 'Ready to apply'}</strong>
        {expanded && (
          <span aria-live="polite">
            {count} of {steps.length - skipped} done
          </span>
        )}
        <ChevronDown size={17} aria-hidden />
      </button>
      <div id="ready-list" hidden={!expanded}>
        {steps.map((step) => {
          const key = 'key' in step ? step.key : null
          const optional = key === 'letter' || key === 'export'
          const skip = optional && state[key] === 'skipped'
          const Icon = skip ? MinusCircle : step.done ? CheckCircle2 : Circle
          return (
            <div key={step.label} className="ready-step" data-done={step.done}>
              <button
                type="button"
                className="ready-link"
                disabled={busy || ('disabled' in step && step.disabled)}
                onClick={step.action}
              >
                <Icon size={17} aria-label={skip ? 'Skipped' : step.done ? 'Done' : 'Pending'} />
                <span>
                  {step.label}
                  {'note' in step && step.note && <em>{step.note}</em>}
                </span>
              </button>
              {key && !skip && (
                <button
                  type="button"
                  disabled={busy || changedResume}
                  aria-label={(step.done ? 'Undo ' : 'Mark done · ') + step.label}
                  onClick={() =>
                    save({ [key]: optional ? (step.done ? 'pending' : 'done') : !step.done })
                  }
                >
                  {step.done ? 'Undo' : 'Done'}
                </button>
              )}
              {optional && !step.done && (
                <button
                  type="button"
                  disabled={busy || changedResume}
                  aria-label={(skip ? 'Restore ' : 'Skip ') + step.label}
                  onClick={() => save({ [key]: skip ? 'pending' : 'skipped' })}
                >
                  {skip ? 'Skipped · Restore' : 'Skip'}
                </button>
              )}
            </div>
          )
        })}
        <p aria-live="polite">
          {saving
            ? 'Saving checklist…'
            : changedResume
              ? 'Save the new resume link first. Changing versions resets your checklist.'
              : dirty
                ? 'Save or discard changes before leaving Details.'
                : date
                  ? 'Checklist choices save automatically.'
                  : remaining === 1
                    ? 'Preparation complete. Apply with the employer, then record the date here.'
                    : 'Checklist choices save automatically. Record the date after you apply.'}
        </p>
        {error && <p role="alert">{error}</p>}
      </div>
    </section>
  )
}
