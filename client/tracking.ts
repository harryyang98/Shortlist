import type { ApplicationRow, Job } from './rules.ts'

export function exampleRow(job: Job, previous?: ApplicationRow, seed = false): ApplicationRow {
  const now = new Date().toISOString()
  const history = previous?.history ?? []
  return {
    job,
    id: previous?.id ?? crypto.randomUUID(),
    version: (previous?.version ?? 0) + 1,
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
    rejected: previous?.rejected ?? null,
    roleOnly: previous?.roleOnly ?? false,
    rounds: previous?.rounds ?? [],
    history:
      previous?.job.stage === job.stage
        ? history
        : [...history, { stage: job.stage, at: seed ? null : now }],
  }
}

export function cohort(rows: Pick<ApplicationRow, 'history'>[], from: string, to: string) {
  const metrics = { Interview: 0, Offer: 0, Rejected: 0 }
  let submitted = 0,
    unknown = 0
  for (const { history } of rows) {
    const i = history.findIndex((e) => e.stage === 'Applied' && e.at)
    const at = history[i]?.at
    if (!at) {
      unknown++
      continue
    }
    const day = new Date(at).toISOString().slice(0, 10)
    if ((from && day < from) || (to && day > to)) continue
    submitted++
    const later = new Set(
      history
        .slice(i + 1)
        .filter((e) => e.at)
        .map((e) => e.stage),
    )
    for (const stage of Object.keys(metrics) as (keyof typeof metrics)[])
      if (later.has(stage)) metrics[stage]++
  }
  return { submitted, unknown, metrics }
}

export function afterMonths(date: string, months: number) {
  const d = new Date(date + 'T00:00:00Z')
  const day = d.getUTCDate()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() + months)
  const end = new Date(d)
  end.setUTCMonth(d.getUTCMonth() + 1, 0)
  d.setUTCDate(Math.min(day, end.getUTCDate()))
  return d.toISOString().slice(0, 10)
}
