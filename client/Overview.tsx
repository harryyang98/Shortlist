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
  const toggle = (id: string) => filter(stage === id ? '' : id, skill)
  let offset = 0
  const slices = totals.map((count, i) => {
    if (!count) return null
    const s = stages[i]
    const length = (count / jobs.length) * 100
    const start = offset
    offset += length
    return (
      <circle
        key={s.id}
        cx="50"
        cy="50"
        r="43.5"
        pathLength="100"
        fill="none"
        stroke={s.color}
        strokeWidth={12.5}
        strokeDasharray={length + ' ' + (100 - length)}
        strokeDashoffset={-start}
        opacity={stage && stage !== s.id ? 0.32 : 1}
        data-stage={s.id}
        onClick={() => toggle(s.id)}
      >
        <title>
          {s.name} · {count}
        </title>
      </circle>
    )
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
          <div className="ring">
            <svg viewBox="0 0 100 100" aria-hidden="true">
              <g transform="rotate(-90 50 50)">{slices}</g>
            </svg>
            <button
              aria-label="Clear chart filters"
              title="Clear chart filters"
              onClick={() => filter('', '')}
            >
              <b>{jobs.length}</b>
              {skill || stage ? 'Clear' : 'total'}
            </button>
          </div>
          <div className="legend">
            {stages.map((s, i) => (
              <button key={s.id} aria-pressed={stage === s.id} onClick={() => toggle(s.id)}>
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
