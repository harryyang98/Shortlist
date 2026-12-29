import { hits, norm, type ApplicationRow } from './rules.ts'
import { submission, attended } from './tracking.ts'
import { kindOf } from './stages.ts'

export const dimensions = [
  'Resume version',
  'Posting skill',
  'Application channel',
  'Cover letter',
] as const
export type Dimension = (typeof dimensions)[number]

function categories(row: ApplicationRow, by: Dimension, labels: Record<string, string>) {
  const copy = row.packets?.findLast((p) => !p.voided)
  switch (by) {
    case 'Resume version': {
      const id = copy ? copy.resumeId : row.resumeId
      const label = copy?.resume || (id && Object.hasOwn(labels, id) ? labels[id] : '')
      return [
        {
          key: id || label || 'none',
          label: label || (id ? 'Unavailable version' : 'No recorded resume'),
        },
      ]
    }
    case 'Posting skill': {
      const skills = hits(row.job.jd)
      return (skills.length ? skills : ['No recognized skills']).map((label) => ({
        key: label,
        label,
      }))
    }
    case 'Application channel': {
      const label = (copy ? copy.channel : row.channel)?.trim() || 'Unrecorded'
      return [{ key: norm(label), label }]
    }
    case 'Cover letter': {
      const label = !copy
        ? 'No submission copy'
        : copy.letter
          ? 'Letter attached'
          : 'No letter recorded'
      return [{ key: label, label }]
    }
  }
}

type Entry = {
  id: string
  title: string
  day: string
  interview: boolean
  offer: boolean
  rejected: boolean
}
type Group = {
  key: string
  label: string
  entries: Entry[]
  interviews: number
  offers: number
  rejected: number
}

export function interviewReport(
  items: ApplicationRow[],
  by: Dimension,
  labels: Record<string, string>,
  from: string,
  to: string,
  today: string,
) {
  const buckets = new Map<string, Group>()
  let total = 0,
    interviews = 0
  for (const row of items) {
    const { day, later } = submission(row)
    if (!day || day > today || day < from || (to && day > to)) continue
    const stages = new Set(
      later.filter((h) => h.at && h.at.slice(0, 10) <= today).map((h) => kindOf(h.stage)),
    )
    const interview =
      stages.has('Interview') || row.rounds.some((r) => r.date >= day && attended(r, today))
    const offer = stages.has('Offer'),
      rejected = stages.has('Rejected')
    const entry = {
      id: row.id,
      title: row.job.company + ' · ' + row.job.role,
      day,
      interview,
      offer,
      rejected,
    }
    total++
    if (interview) interviews++
    for (const { key, label } of categories(row, by, labels)) {
      const group = buckets.get(key) ?? {
        key,
        label,
        entries: [] as Entry[],
        interviews: 0,
        offers: 0,
        rejected: 0,
      }
      group.entries.push(entry)
      if (interview) group.interviews++
      if (offer) group.offers++
      if (rejected) group.rejected++
      buckets.set(key, group)
    }
  }
  const groups = [...buckets.values()]
    .map((g) => ({
      ...g,
      rate: g.interviews / g.entries.length,
      rest:
        total > g.entries.length ? (interviews - g.interviews) / (total - g.entries.length) : null,
    }))
    .sort(
      (a, b) =>
        b.entries.length - a.entries.length || b.rate - a.rate || a.label.localeCompare(b.label),
    )
  return { total, interviews, groups }
}
