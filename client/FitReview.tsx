import { useState, useMemo } from 'react'
import { fit, compareFit } from './fit.ts'
import { useCareer } from './Career.tsx'
export function FitReview({
  posting,
  resume,
  hold,
  discovery = false,
}: {
  posting: string
  resume: string
  hold?: string
  discovery?: boolean
}) {
  const [open, toggle] = useState(false)
  const profile = useCareer().data.profile?.values
  const body = resume.trim()
    ? resume
    : discovery
      ? [profile?.experience, profile?.skills].filter(Boolean).join('\n')
      : ''
  const report = useMemo(() => (open ? fit(posting, body) : null), [posting, body, open])
  return (
    <details className="workbench fit-review" onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>Should I apply?</summary>
      {report && (
        <>
          <h4>{hold || report.advice}</h4>
          {report.incomplete && (
            <p>
              This posting is incomplete or combines several duties. Check the original listing for
              requirements that could not be assessed.
            </p>
          )}
          <p>
            {body.trim()
              ? resume.trim()
                ? 'Using resume text'
                : 'Using your Profile'
              : discovery
                ? 'Choose a resume in ranking preferences or add Profile experience.'
                : 'Enter resume text above.'}{' '}
            Check location, authorization and qualifications yourself. Matches reflect wording in
            your materials. They cannot predict a hiring decision.
          </p>
          {(['Required', 'Preferred', 'Mentioned'] as const).map((level) => {
            const rows = (level === 'Required' ? report.required : report.other).filter(
              (r) => r.level === level,
            )
            return rows.length ? (
              <div key={level}>
                <h4>
                  {level} skills · {rows.filter((r) => r.line).length} of {rows.length} mentioned in
                  your evidence
                </h4>
                {rows.map((r) => (
                  <details key={r.skill}>
                    <summary>
                      {r.skill} · {r.line ? 'Mention found' : 'No match'}
                    </summary>
                    <p>Posting · {r.excerpt}</p>
                    {r.line && <p>Your evidence · {r.line}</p>}
                  </details>
                ))}
              </div>
            ) : null
          })}
          {report.duties.map((r, i) => (
            <div key={i}>
              <b>
                {r.priority} · {r.label}
              </b>
              <p>{r.quote}</p>
              {r.best && <p>Your evidence · {r.best.line}</p>}
              {!!r.best?.missing.length && <p>Verify · {r.best.missing.join(', ')}</p>}
            </div>
          ))}
        </>
      )}
    </details>
  )
}
export function FitChange({
  posting,
  body,
  edited,
  draft = false,
}: {
  posting: string
  body: string
  edited: string
  draft?: boolean
}) {
  const { before, after, gained, lost } = useMemo(
    () => compareFit(posting, body, edited),
    [posting, body, edited],
  )
  return (
    <div className="fit-change" aria-live="polite">
      <h4>{draft ? 'Evidence in the draft' : 'Evidence after accepted edits'}</h4>
      <p>
        Required skills mentioned · {before.required.length - before.missing.length} →{' '}
        {after.required.length - after.missing.length} of {after.required.length}
      </p>
      <p>
        Supported duties and qualifications · {before.supported.length} → {after.supported.length}{' '}
        of {after.duties.length}
      </p>
      {!!gained.length && <p>New matches · {gained.join(' · ')}</p>}
      {!!lost.length && <p className="alert">Check lost evidence · {lost.join(' · ')}</p>}
      {!!after.missing.length && (
        <p>Still missing · {after.missing.map((r) => r.skill).join(', ')}</p>
      )}
      {!gained.length && !lost.length && <p>Coverage unchanged. Check clarity and accuracy.</p>}
    </div>
  )
}
