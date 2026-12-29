import type { ApplicationRow } from './rules.ts'
import { shiftDay } from './agenda.ts'
import { submission, attended } from './tracking.ts'
import { kindOf } from './stages.ts'
export function weekly(rows: ApplicationRow[], today: string, from = '', to = '') {
  const first = shiftDay(today, -6)
  const inWeek = (day: string) => day >= first && day <= today
  const days = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86400000
  const replies: number[] = [],
    interviews: number[] = [],
    offers: number[] = []
  let submissions = 0,
    recent = 0,
    received = 0,
    recentReplies = 0,
    rounds = 0,
    receipts = 0,
    offersThisWeek = 0
  for (const r of rows) {
    const { day, later } = submission(r)
    const human = (r.communications ?? [])
      .filter((c) => ['Call', 'Reply'].includes(c.kind) && c.day <= today)
      .map((c) => c.day)
      .sort()
    received += human.filter(inWeek).length
    receipts += (r.communications ?? []).filter((c) => c.kind === 'Receipt' && inWeek(c.day)).length
    const dates = r.rounds
      .filter((m) => attended(m, today))
      .map((m) => m.date)
      .sort()
    rounds += dates.filter(inWeek).length
    const offer = later
      .filter((e) => kindOf(e.stage) === 'Offer')
      .map((e) => e.at!.slice(0, 10))
      .sort()[0]
    if (offer && inWeek(offer)) offersThisWeek++
    if (!day || day > today) continue
    const reply = human.find((d) => d >= day)
    if (inWeek(day)) {
      recent++
      if (reply) recentReplies++
    }
    if ((from && day < from) || (to && day > to)) continue
    submissions++
    if (reply) replies.push(days(day, reply))
    const interview = dates.find((d) => d >= day)
    if (interview) interviews.push(days(day, interview))
    if (offer && offer <= today && offer >= day) offers.push(days(day, offer))
  }
  return {
    first,
    submissions,
    recent,
    received,
    recentReplies,
    rounds,
    receipts,
    offersThisWeek,
    replies,
    interviews,
    offers,
  }
}
export function average(values: number[]) {
  return values.length
    ? (values.reduce((a, b) => a + b, 0) / values.length).toFixed(1) + ' days'
    : 'No dated events'
}

export function progression(rows: ApplicationRow[], today: string, from: string, to: string) {
  const stages = new Map<string, { completed: number; progressed: number }>()
  for (const row of rows) {
    const { day, later } = submission(row)
    if (!day || day > today || (from && day < from) || (to && day > to)) continue
    const completed = row.rounds
      .filter((r) => r.date >= day && attended(r, today))
      .sort((a, b) => a.date.localeCompare(b.date))
    const seen = new Set<string>()
    for (const [index, r] of completed.entries()) {
      if (seen.has(r.kind)) continue
      seen.add(r.kind)
      const stage = stages.get(r.kind) ?? { completed: 0, progressed: 0 }
      stage.completed++
      if (
        completed.slice(index + 1).some((m) => m.kind !== r.kind) ||
        later.some(
          (h) =>
            kindOf(h.stage) === 'Offer' &&
            h.at!.slice(0, 10) >= r.date &&
            h.at!.slice(0, 10) <= today,
        )
      )
        stage.progressed++
      stages.set(r.kind, stage)
    }
  }
  return stages
}
