import { shiftDay } from './agenda.ts'
import { dayOf } from './openingGroups.ts'
import type { Listing } from './discovery.ts'
export function market(groups: Listing[], today: string, days: number) {
  const current = shiftDay(today, 1 - days),
    previous = shiftDay(current, -days)
  const buckets = [
    { total: 0, remote: 0, hybrid: 0 },
    { total: 0, remote: 0, hybrid: 0 },
  ]
  let unknown = 0
  for (const group of groups) {
    const day = [group, ...(group.others ?? [])]
      .filter(
        (x) =>
          !x.manualId && !x.opening.dateUnknown && Number.isFinite(Date.parse(x.opening.published)),
      )
      .map((x) => dayOf(x.opening.published))
      .sort()[0]
    if (!day) {
      unknown++
      continue
    }
    if (day > today || day < previous) continue
    const row = buckets[day >= current ? 1 : 0]
    row.total++
    if (group.opening.mode === 'Remote') row.remote++
    if (group.opening.mode === 'Hybrid') row.hybrid++
  }
  return { buckets, unknown }
}
