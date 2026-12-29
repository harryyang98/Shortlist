import { waitingSince } from './actions.ts'
import { shiftDay } from './agenda.ts'
import { kindOf } from './stages.ts'
import { submission, attended as isCompleted } from './tracking.ts'
import { cohort } from './tracking.ts'
import type { ApplicationRow } from './rules.ts'
export function breakdown(
  rows: ApplicationRow[],
  key: (row: ApplicationRow) => string,
  from: string,
  to: string,
) {
  const groups = new Map<string, ApplicationRow[]>()
  for (const r of rows) {
    const id = key(r)
    if (!groups.has(id)) groups.set(id, [])
    groups.get(id)!.push(r)
  }
  return [...groups]
    .map(([id, group]) => ({ id, ...cohort(group, from, to) }))
    .filter((g) => g.submitted)
    .sort((a, b) => b.submitted - a.submitted)
}

export function postingHost(row: ApplicationRow) {
  try {
    return new URL(row.job.url).hostname.replace(/^www[.]/, '') || 'Unknown site'
  } catch {
    return 'Unknown site'
  }
}
export function funnel(items: ApplicationRow[], from: string, to: string) {
  let interviewed = 0,
    offers = 0,
    waiting = 0,
    earlyRejections = 0
  for (const row of items) {
    const { day, later } = submission(row)
    if (!day || (from && day < from) || (to && day > to)) continue
    const stages = later.map((e) => kindOf(e.stage))
    const interview = stages.indexOf('Interview')
    const attended = row.rounds
      ?.filter((r) => isCompleted(r) && r.date >= day)
      .map((r) => r.date)
      .sort()[0]
    if (interview >= 0 || attended) {
      interviewed++
      if (
        (interview >= 0 && stages.slice(interview + 1).includes('Offer')) ||
        (attended &&
          later.some((h) => kindOf(h.stage) === 'Offer' && h.at!.slice(0, 10) >= attended))
      )
        offers++
    } else if (stages.includes('Rejected')) earlyRejections++
    else if (waitingSince(row)) waiting++
  }
  return { interviewed, offers, waiting, earlyRejections }
}

export function milestones(items: ApplicationRow[], from: string, to: string, today: string) {
  const rows = items.filter((r) => {
    const { day } = submission(r)
    return day && (!from || day >= from) && (!to || day <= to)
  })
  const counts = new Map<string, ApplicationRow[]>()
  const add = (name: string, predicate: (r: ApplicationRow) => boolean) =>
    counts.set(name, rows.filter(predicate))
  const completed = (r: ApplicationRow) =>
    r.rounds?.filter((m) => m.date >= submission(r).day && isCompleted(m, today)) ?? []
  add('Upcoming interview', (r) =>
    r.rounds?.some(
      (m) => m.status === 'Scheduled' && m.date >= today && m.date >= submission(r).day,
    ),
  )
  add('Screen completed', (r) => completed(r).some((m) => m.kind === 'Recruiter screen'))
  add('Attended interview', (r) => completed(r).length > 0)
  add('Multiple rounds completed', (r) => completed(r).length > 1)
  add('Final completed', (r) => completed(r).some((m) => m.kind === 'Final'))
  add('Reached offer', (r) => submission(r).later.some((h) => kindOf(h.stage) === 'Offer'))
  for (const days of [7, 14, 30])
    add(
      'Waiting ' + days + '+ days',
      (r) => !!waitingSince(r) && waitingSince(r) <= shiftDay(today, -days),
    )
  return { total: rows.length, counts }
}
