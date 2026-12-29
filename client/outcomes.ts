import { kindOf } from './stages.ts'
import { submission } from './tracking.ts'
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
    if (interview >= 0) {
      interviewed++
      if (stages.slice(interview + 1).includes('Offer')) offers++
    } else if (stages.includes('Rejected')) earlyRejections++
    else if (kindOf(row.job.stage) === 'Applied') waiting++
  }
  return { interviewed, offers, waiting, earlyRejections }
}
