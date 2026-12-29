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
