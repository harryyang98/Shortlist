import { kindOf } from './stages.ts'
import { postingDraft, changeLines } from './posting.ts'
import { StageChoices } from './StageOptions.tsx'
import { SuggestionInput } from './SuggestionInput.tsx'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { BoardFieldError } from './api.ts'
import { EditorConfirmation } from './EditorConfirmation.tsx'
import {
  type Field,
  type Job,
  eligible,
  norm,
  duplicate,
  fieldError,
  hits,
  limits,
  validate,
} from './rules.ts'

type SaveResult = Promise<Error | undefined>

export function Editor({
  dates,
  busy,
  initial,
  index,
  jobs,
  close,
  submit,
  remove,
  row,
}: {
  dates: ReadonlyMap<string, string>
  busy: boolean
  initial: Job
  index: number
  jobs: Job[]
  close: () => void
  submit: (job: Job) => SaveResult
  row?: import('./rules.ts').ApplicationRow
  remove?: () => SaveResult
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const feedback = useRef<HTMLParagraphElement>(null)
  const [job, set] = useState(initial)
  const [report, feedbackText] = useState('')
  const closed = ['Rejected', 'Closed'].includes(kindOf(job.stage))
  const [touched, touch] = useState<Partial<Record<Field, boolean>>>({})
  const [failure, warn] = useState<Error | null>(null)
  const [prompt, ask] = useState<'discard' | 'delete' | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [partialDate, setPartialDate] = useState(false)
  const dirty =
    partialDate || (Object.keys(initial) as (keyof Job)[]).some((key) => initial[key] !== job[key])
  const field =
    failure instanceof BoardFieldError && failure.index === Math.max(0, index)
      ? failure.field
      : null

  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    dialog.querySelector<HTMLInputElement>('#company')?.focus()
    return () => dialog.close()
  }, [])

  useEffect(() => {
    if (!dirty && !busy) return
    function guard(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [dirty, busy])

  useLayoutEffect(() => {
    if (busy || !failure) return
    const target = field ? ref.current?.querySelector<HTMLElement>('#' + field) : feedback.current
    target?.focus()
  }, [busy, failure, field])

  function requestClose() {
    if (busy || prompt) return
    if (dirty) ask('discard')
    else close()
  }

  function update(key: keyof Job, value: string) {
    feedbackText('')
    set({ ...job, [key]: value })
    if (!field || field === key) warn(null)
  }
  const props = (key: keyof Job) => ({
    id: key,
    name: key,
    value: job[key],
    'aria-invalid': field === key,
    'aria-describedby': field === key ? 'editor-error' : undefined,
    onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      if (key === 'until') setPartialDate(event.target.validity.badInput)
      update(key, event.target.value)
    },
  })

  function serverError(key: keyof Job) {
    return field === key && failure instanceof BoardFieldError ? (
      <span className="alert" id="editor-error" role="alert">
        {failure.detail}
      </span>
    ) : null
  }

  const related = jobs.filter(
    (j, i) =>
      i !== index &&
      (duplicate(j, job) ||
        (!!job.company &&
          !!job.role &&
          norm(j.company) === norm(job.company) &&
          norm(j.role) === norm(job.role))),
  )
  function input(key: Field, label: string, limit: number) {
    const message = touched[key] ? fieldError(job, key) : ''
    const control = props(key)
    const common = {
      ...control,
      maxLength: limit,
      'aria-invalid': !!message || control['aria-invalid'],
      'aria-describedby': message ? key + '-error' : control['aria-describedby'],
      onBlur: () => touch((previous) => ({ ...previous, [key]: true })),
    }
    return (
      <div className="editor-field">
        <label htmlFor={key}>{label}</label>
        {key === 'url' ? (
          <input {...common} type="url" placeholder="https://example.org/jobs/123" />
        ) : (
          <SuggestionInput
            {...common}
            required
            id={key}
            label={label}
            jobs={jobs}
            choose={(text) => update(key, text)}
          />
        )}
        {serverError(key)}
        {message && (
          <p id={key + '-error'} className="alert" role="alert">
            {message}
          </p>
        )}
      </div>
    )
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || prompt) return
    touch({ company: true, role: true, url: true })
    const invalid = (['company', 'role', 'url'] as const).find((key) => fieldError(job, key))
    if (invalid) {
      ref.current?.querySelector<HTMLInputElement>('#' + invalid)?.focus()
      return
    }
    if (closed && !event.currentTarget.querySelector<HTMLInputElement>('#until')?.reportValidity())
      return
    const next = {
      ...job,
      until: closed ? job.until : initial.until,
      company: job.company.trim(),
      role: job.role.trim(),
      url: job.url.trim(),
    }
    try {
      validate(next)
      if (jobs.some((other, i) => i !== index && duplicate(other, next)))
        throw Error('Already tracked. Check the original posting.')
      warn(null)
      const error = await submit(next)
      if (error) warn(error)
    } catch (error) {
      warn(error as Error)
    }
  }

  async function confirm() {
    ask(null)
    if (prompt === 'discard') {
      close()
      return
    }
    if (!remove) return
    warn(null)
    setDeleting(true)
    const error = await remove()
    if (error) {
      setDeleting(false)
      // The failed delete validated the remaining board, whose row indexes have shifted.
      warn(new Error(error.message))
    }
  }

  const until = eligible(dates, job)
  return (
    <>
      <dialog
        className="editor"
        ref={ref}
        aria-label="Application editor"
        onCancel={(event) => {
          event.preventDefault()
          requestClose()
        }}
      >
        <form noValidate onSubmit={save} aria-busy={busy}>
          <fieldset disabled={busy}>
            <header>
              <h2>{remove ? 'Edit application' : 'New application'}</h2>
              <button type="button" onClick={requestClose}>
                Cancel
              </button>
            </header>
            {input('company', 'Company', limits.company)}
            {until && (
              <p className="alert">
                {dates.has(norm(job.company) + '\n' + norm(job.role))
                  ? 'Role or company'
                  : 'Company'}{' '}
                cooldown until {until}
              </p>
            )}
            {input('role', 'Role', limits.role)}
            {input('url', 'Posting URL', limits.url)}
            <div className="pair">
              <label>
                Stage
                <select {...props('stage')}>
                  <StageChoices />
                </select>
                {serverError('stage')}
              </label>
              {closed && (
                <label>
                  Reapply from
                  <input type="date" {...props('until')} />
                  {serverError('until')}
                </label>
              )}
            </div>
            {closed && job.until && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setPartialDate(false)
                  update('until', '')
                }}
              >
                Clear reapply date
              </button>
            )}
            <label>
              Job description
              <textarea maxLength={limits.jd} rows={4} {...props('jd')} />
            </label>
            {serverError('jd')}
            <details>
              <summary>Fill from pasted posting</summary>
              <p>
                Paste a posting above. Try “Frontend Developer at Acme” or separate company and
                title lines. Review the results before saving. Existing fields are kept.
              </p>
              <button
                type="button"
                disabled={!job.jd}
                onClick={() => {
                  const next = postingDraft(job)
                  const filled = (['company', 'role', 'url', 'notes'] as const).filter(
                    (k) => next[k] !== job[k],
                  )
                  feedbackText(
                    filled.length
                      ? 'Updated ' + filled.join(', ') + '. Review above before saving.'
                      : 'No new fields found. Try Company: Acme and Title: Developer on separate lines.',
                  )
                  set(next)
                }}
              >
                Fill missing fields
              </button>
              {report && <p role="status">{report}</p>}
            </details>
            {related.map((r, i) => {
              const diff = changeLines(r.jd, job.jd)
              return (
                <details key={i}>
                  <summary>
                    Compare with {r.company} · {r.role} · {r.stage}
                  </summary>
                  <p>{r.url}</p>
                  <p>{r.notes}</p>
                  <p>Removed · {diff.removed.join(' · ') || 'None'}</p>
                  <p>Added · {diff.added.join(' · ') || 'None'}</p>
                </details>
              )
            })}
            <p>{hits(job.jd).join(' · ') || 'Paste a description to identify skill keywords.'}</p>
            <label>
              Notes
              <textarea maxLength={limits.notes} rows={2} {...props('notes')} />
            </label>
            {serverError('notes')}
            {failure && !field && (
              <p className="alert" ref={feedback} role="alert" tabIndex={-1}>
                {failure.message}
              </p>
            )}
            <footer>
              {remove && (
                <button type="button" className="alert" onClick={() => ask('delete')}>
                  Delete
                </button>
              )}
              <button className="primary">Save application</button>
            </footer>
          </fieldset>
        </form>
        <div role="status">{busy ? (deleting ? 'Deleting…' : 'Saving…') : ''}</div>
      </dialog>
      {prompt && (
        <EditorConfirmation
          action={prompt}
          row={row}
          initial={initial}
          keep={() => ask(null)}
          confirm={confirm}
        />
      )}
    </>
  )
}
