import type { Finding } from './semanticReview.ts'
import { gapReview } from './requirements.ts'

export function GapReview({
  posting,
  findings,
  body,
  experience,
  selected,
  select,
  focus,
  prioritize,
}: {
  findings?: Finding[]
  posting: string
  body: string
  experience: string[]
  selected: string[]
  select: (s: string[]) => void
  focus: string[]
  prioritize: (s: string[]) => void
}) {
  const rows = findings
    ? findings.map((f) => ({
        ...f,
        goal: { text: f.quote },
        best: f.resume
          ? { line: f.resume, tasks: [] as string[], missing: [] as string[] }
          : undefined,
        suggestions:
          f.profile && experience.includes(f.profile)
            ? [{ line: f.profile, missing: [] as string[] }]
            : [],
      }))
    : gapReview(posting, body, experience)
  const gaps = rows.filter((r) => r.label !== 'Evidence found')
  if (!rows.length)
    return (
      <p>
        No clear requirements found. Add responsibilities and qualifications to the job description.
      </p>
    )
  return (
    <div className="gap-review">
      <h3>{findings ? 'Local AI review' : 'Job requirements'}</h3>
      <p>
        {gaps.length} to review · {rows.length - gaps.length} with evidence
      </p>
      <p>
        Estimates from the posting and resume. A missing example means we couldn’t find evidence in
        the text. Choose priorities to guide AI suggestions.
      </p>
      {rows.every((r) => r.priority === 'Posting skill') && (
        <p>
          This posting only lists skills. Add the full description to compare duties and
          qualifications.
        </p>
      )}
      {rows.map(({ quote, index, priority, goal, label, best, suggestions }, i) => {
        const target = priority === 'Posting skill' ? goal.text : quote
        return (
          <details key={index + ':' + i} open={i < 2 && label !== 'Evidence found'}>
            <summary>
              <span className="gap-level" data-state={label}>
                {label}
              </span>{' '}
              {target}
            </summary>
            <p>
              {priority}
              {best?.tasks.length ? ' · ' + best.tasks.join(', ') : ''}
            </p>
            {findings && <p>{findings[i].reason}</p>}
            {best ? (
              <>
                <b>Resume evidence</b>
                <blockquote>{best.line}</blockquote>
                {!!best.missing.length && <p>Still unclear · {best.missing.join(', ')}</p>}
              </>
            ) : (
              <p>No matching resume passage found.</p>
            )}
            {(label !== 'Evidence found' || !!suggestions.length) &&
              (suggestions.length ? (
                <>
                  <b>Possible Profile evidence</b>
                  {suggestions.map((m) => (
                    <div key={m.line}>
                      <blockquote>{m.line}</blockquote>
                      {!!m.missing.length && <p>Still verify · {m.missing.join(', ')}</p>}
                      <button
                        type="button"
                        aria-pressed={selected.includes(m.line)}
                        onClick={() =>
                          select(
                            selected.includes(m.line)
                              ? selected.filter((t) => t !== m.line)
                              : [...selected, m.line],
                          )
                        }
                      >
                        {selected.includes(m.line)
                          ? 'Selected from Profile'
                          : findings
                            ? 'Use Profile example'
                            : 'Use this experience'}
                      </button>
                    </div>
                  ))}
                </>
              ) : (
                <p>
                  No additional Profile example found. <a href="#profile">Add experience</a> if you
                  have a relevant example.
                </p>
              ))}
            <button
              type="button"
              aria-pressed={focus.includes(target)}
              onClick={() =>
                prioritize(
                  focus.includes(target) ? focus.filter((t) => t !== target) : [...focus, target],
                )
              }
            >
              {focus.includes(target) ? 'Prioritized' : 'Prioritize for AI'}
            </button>
          </details>
        )
      })}
    </div>
  )
}
