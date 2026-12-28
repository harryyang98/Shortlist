import { type Job, stages } from './rules.ts'
export const colors = ['#6774ce', '#238676', '#e49c43', '#95ba53', '#cb6870', '#98a3ad']
export function Overview({
  skills,
  jobs,
  stage,
  skill,
  filter,
}: {
  skills: string[][]
  jobs: Job[]
  stage: string
  skill: string
  filter: (stage: string, skill: string) => void
}) {
  const totals = stages.map((s) => jobs.filter((j) => j.stage === s).length)
  const counts = new Map<string, number>()
  for (const matches of skills) {
    for (const name of matches) counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  const top = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5)
  let angle = 0
  const wedges = totals.map((n, i) => {
    const start = angle
    angle += (360 * n) / (jobs.length || 1)
    return colors[i] + ' ' + start + 'deg ' + angle + 'deg'
  })
  return (
    <section className="charts">
      <article>
        <h2>Application stages</h2>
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
                key={s}
                aria-pressed={stage === s}
                onClick={() => filter(stage === s ? '' : s, skill)}
              >
                <i style={{ background: colors[i] }} />
                {s}
                <strong>{totals[i]}</strong>
              </button>
            ))}
          </div>
        </div>
      </article>
      <article>
        <h2>Most requested skills</h2>
        <p>Number of postings mentioning each skill</p>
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
