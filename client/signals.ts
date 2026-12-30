import { hits, type ApplicationRow, type Job } from './rules.ts'
import { kindOf } from './stages.ts'
import type { Match } from './agenda.ts'
import { identity } from './feedback.ts'

export function signals(job: Job) {
  const words = job.role.toLowerCase().match(/[\p{L}0-9+#]+/gu) ?? []
  return [
    ...new Set([
      ...words.filter(
        (w) =>
          w.length >= 3 &&
          !/^(the|and|for|with|senior|junior|remote|lead|staff|iii|level|manager|developer|engineer|specialist|intern)$/.test(
            w,
          ),
      ),
      ...hits(job.jd).map((s) => s.toLowerCase()),
    ]),
  ]
}
export function learn(items: ApplicationRow[], matches: Match[], feedback: Record<string, string>) {
  const scores = new Map<string, { points: number; counts: Record<string, number> }>()
  function record(job: Job, type: string, points: number) {
    for (const term of signals(job)) {
      const state = scores.get(term) ?? { points: 0, counts: {} as Record<string, number> }
      state.points += points
      state.counts[type] = (state.counts[type] ?? 0) + 1
      scores.set(term, state)
    }
  }
  for (const row of items) {
    const stages = [row.job.stage, ...row.history.map((h) => h.stage)].map(kindOf)
    if (
      stages.includes('Interview') ||
      stages.includes('Offer') ||
      row.rounds.some((r) => r.status === 'Completed')
    )
      record(row.job, 'interview or offer', 3)
    else if (row.submitted || stages.includes('Applied')) record(row.job, 'applied', 2)
    else if (kindOf(row.job.stage) === 'Saved') record(row.job, 'saved', 1)
  }
  for (const m of matches) {
    const value = feedback[identity(m)]
    if (value && value !== 'favorite') record(m.job, 'dismissed', -2)
    else if (value === 'favorite' && !m.tracked) record(m.job, 'favorite', 1)
  }
  return scores
}
export function adapt(
  matches: Match[],
  items: ApplicationRow[],
  feedback: Record<string, string>,
  mode: string,
) {
  if (!['Light', 'Standard'].includes(mode)) return matches
  const weights = learn(items, matches, feedback)
  return matches.map((m) => {
    if (m.tracked || m.until || m.expired || m.excluded || m.reviewRequired) return m
    const own = feedback[identity(m)] === 'favorite'
    const factors = signals(m.job)
      .flatMap((term) => {
        const value = weights.get(term)
        if (!value) return []
        const points = value.points - Number(own)
        if (!points) return []
        const reasons = Object.entries(value.counts)
          .map(([label, count]) => [label, count - Number(own && label === 'favorite')] as const)
          .filter(([, n]) => n)
          .map(([k, n]) => n + ' ' + k)
        return [
          {
            points: Math.sign(points) * Math.min(2, Math.abs(points)),
            term,
            reason: term + ' (' + reasons.join(', ') + ')',
          },
        ]
      })
      .sort((a, b) => Math.abs(b.points) - Math.abs(a.points) || a.term.localeCompare(b.term))
      .slice(0, 3)
    const limit = mode === 'Light' ? 1 : 3
    const adjustment = Math.max(
      -limit,
      Math.min(
        limit,
        factors.reduce((sum, x) => sum + x.points, 0),
      ),
    )
    return {
      ...m,
      adjustment,
      patterns: factors.map((x) => (x.points > 0 ? '+' : '−') + ' ' + x.reason),
    }
  })
}
