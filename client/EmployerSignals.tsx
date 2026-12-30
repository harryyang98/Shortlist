import { useState } from 'react'
import { marketSignals } from './network.ts'
import { useRecords } from './useRecords.ts'
import { sourceUrl, type Research } from './research.ts'
import { ResearchDesk } from './Research.tsx'
import { norm } from './rules.ts'
import type { Listing } from './discovery.ts'
export function EmployerSignals({ jobs, today }: { jobs: Listing[]; today: string }) {
  const [filter, set] = useState('')
  const [selected, choose] = useState('')
  const research = useRecords<Research>('research').rows.map((r) => r.value)
  const signals = marketSignals(jobs, today, research)
  return (
    <details className="workbench employer-signals">
      <summary>Hiring signals · {signals.length} employers</summary>
      <p>
        Current openings published in the last seven days compared with the prior seven, using first
        seen dates when needed. Coverage depends on sync health. These figures don’t prove headcount
        growth.
      </p>
      <label>
        Filter employers
        <input value={filter} onChange={(e) => set(e.target.value)} />
      </label>
      {!signals.length && <p>Follow a board or save recent hiring news in company research.</p>}
      {signals
        .filter((c) => norm(c.company).includes(norm(filter)))
        .map((c) => (
          <div className="research-lead" key={c.company}>
            <strong>{c.company}</strong> · {c.recent} this week · {c.previous} prior week
            {c.stories
              .filter((s) => sourceUrl(s.url))
              .map((s, i) => (
                <p key={i}>
                  <a target="_blank" rel="noreferrer" href={s.url}>
                    {s.published || 'Checked ' + s.checked} ↗
                  </a>{' '}
                  {s.quote}
                </p>
              ))}
            <button
              type="button"
              aria-expanded={selected === c.company}
              onClick={() => choose(selected === c.company ? '' : c.company)}
            >
              Explore employer
            </button>
            {selected === c.company && (
              <>
                {jobs
                  .filter(
                    (j) =>
                      norm(j.opening.company) === norm(c.company) &&
                      sourceUrl(j.opening.url) &&
                      (!j.opening.expires || j.opening.expires.slice(0, 10) >= today),
                  )
                  .map((j, i) => (
                    <p key={i}>
                      <a href={j.opening.url} target="_blank" rel="noreferrer">
                        {j.opening.role} · {j.opening.location} ↗
                      </a>
                    </p>
                  ))}
                <ResearchDesk company={c.company} />
              </>
            )}
          </div>
        ))}
    </details>
  )
}
