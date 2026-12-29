import { useContext } from 'react'
import { StageContext } from './StageOptions.tsx'
import { type Job } from './rules.ts'

export function Overview({
  customize,
  busy,
  skills,
  jobs,
  stage,
  skill,
  filter,
}: {
  customize: () => void
  busy: boolean
  skills: string[][]
  jobs: Job[]
  stage: string
  skill: string
  filter: (stage: string, skill: string) => void
}) {
  const stages = useContext(StageContext)
  const totals = stages.map((s) => jobs.filter((j) => j.stage === s.id).length)
  const counts = new Map<string, number>()
  for (const matches of skills) {
    for (const name of matches) counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  const top = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5)
  let angle = 0
  const wedges = totals.map((n, i) => {
    const start = angle
    angle += (360 * n) / (jobs.length || 1)
    return stages[i].color + ' ' + start + 'deg ' + angle + 'deg'
  })
  return (
    <section className="charts">
      <article>
        <header>
          <h2>Application stages</h2>
          <button className="customize" type="button" disabled={busy} onClick={customize}>
            Customize
          </button>
        </header>
        <div className="distribution">
          <button
            className="ring"
            aria-label="Clear chart filters"
            onClick={() => filter('', '')}
            style={{
              background: jobs.length ? 'conic-gradient(' + wedges.join(',') + ')' : '#eef1f2',
            }}
          >
            <span>
              <b>{jobs.length}</b>total
            </span>
          </button>
          <div className="legend">
            {stages.map((s, i) => (
              <button
                key={s.id}
                aria-pressed={stage === s.id}
                onClick={() => filter(stage === s.id ? '' : s.id, skill)}
              >
                <i style={{ background: stages[i].color }} />
                <span>{s.name}</span>
                <strong>{totals[i]}</strong>
              </button>
            ))}
          </div>
        </div>
      </article>
      <article>
        <h2>Most requested skills</h2>
        <p>All {jobs.length} board postings · Counted once per skill. Select a skill to filter.</p>
        {top.length === 0 && <p>Add a job description to see skill counts.</p>}
        {top.map(([s, n]) => (
          <button
            key={s}
            className="bar"
            aria-pressed={skill === s}
            onClick={() => filter(stage, skill === s ? '' : s)}
          >
            {s}
            <span>
              <i style={{ width: (100 * n) / top[0][1] + '%' }} />
            </span>
            <b>{n}</b>
          </button>
        ))}
      </article>
    </section>
  )
}
