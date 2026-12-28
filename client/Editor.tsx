import * as React from 'react'
import { useEffect, useRef, useState } from 'react'
import {
  type Field,
  type Job,
  cooldown,
  duplicate,
  fieldError,
  hits,
  limits,
  stages,
  validate,
} from './rules.ts'
export function Editor({
  busy,
  failure,
  initial,
  others,
  close,
  submit,
  remove,
}: {
  busy: boolean
  failure: string
  initial: Job
  others: Job[]
  close: () => void
  submit: (j: Job) => void
  remove?: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const [job, set] = useState(initial)
  const [touched, touch] = useState<Partial<Record<Field, boolean>>>({})
  const [error, warn] = useState('')
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  const props = (k: keyof Job) => ({
    value: job[k],
    onChange: (
      e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>,
    ) => {
      set({ ...job, [k]: e.target.value })
      warn('')
    },
  })
  function input(field: Field, label: string, limit: number) {
    const message = touched[field] ? fieldError(job, field) : ''
    return (
      <div>
        <label htmlFor={field} style={{ display: 'block' }}>
          {label}
        </label>
        <input
          id={field}
          name={field}
          style={{ width: '100%' }}
          {...props(field)}
          required={field !== 'url'}
          maxLength={limit}
          type={field === 'url' ? 'url' : 'text'}
          placeholder={field === 'url' ? 'https://example.org/jobs/123' : undefined}
          aria-invalid={!!message}
          aria-describedby={message ? field + '-error' : undefined}
          onBlur={() => touch((previous) => ({ ...previous, [field]: true }))}
        />
        {message && (
          <p id={field + '-error'} className="alert" role="alert">
            {message}
          </p>
        )}
      </div>
    )
  }
  const until = cooldown(others, job.company)
  return (
    <dialog
      ref={ref}
      onCancel={(e) => (busy ? e.preventDefault() : close())}
      aria-label="Application editor"
    >
      <form
        inert={busy}
        noValidate
        onSubmit={(e) => {
          e.preventDefault()
          touch({ company: true, role: true, url: true })
          const invalid = (['company', 'role', 'url'] as const).find((field) =>
            fieldError(job, field),
          )
          if (invalid) {
            ref.current?.querySelector<HTMLInputElement>('#' + invalid)?.focus()
            return
          }
          const date = e.currentTarget.querySelector<HTMLInputElement>('input[type=date]')
          if (date && !date.reportValidity()) return
          try {
            const next = {
              ...job,
              company: job.company.trim(),
              role: job.role.trim(),
              url: job.url.trim(),
            }
            validate(next)
            if (others.some((j) => duplicate(j, next)))
              throw Error('Already tracked. Check the original posting.')
            submit(next)
          } catch (err) {
            warn((err as Error).message)
          }
        }}
      >
        <header>
          <h2>{remove ? 'Edit application' : 'New application'}</h2>
          <button type="button" onClick={close}>
            Cancel
          </button>
        </header>
        {input('company', 'Company', limits.company)}
        {until && <p className="alert">Company cooldown until {until}</p>}
        {input('role', 'Role', limits.role)}
        {input('url', 'Posting URL', limits.url)}
        <div className="pair">
          <label>
            Stage
            <select {...props('stage')}>
              {stages.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            Reapply from
            <input type="date" {...props('until')} />
          </label>
        </div>
        <label>
          Job description
          <textarea maxLength={limits.jd} rows={4} {...props('jd')} />
        </label>
        <p>{hits(job.jd).join(' · ') || 'Paste a description to identify skill keywords.'}</p>
        <label>
          Notes
          <textarea maxLength={limits.notes} rows={2} {...props('notes')} />
        </label>
        <p className="alert" role="alert">
          {error || failure}
        </p>
        <footer>
          {remove && (
            <button type="button" className="alert" onClick={remove}>
              Delete
            </button>
          )}
          <button className="primary">Save application</button>
        </footer>
      </form>
    </dialog>
  )
}
