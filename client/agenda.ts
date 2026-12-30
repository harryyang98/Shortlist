import type { Offer } from './offer.ts'
import type { Company } from './Companies.tsx'
import { instant } from './meeting.ts'
import { cooldowns, eligible, type ApplicationRow } from './rules.ts'
import { kindOf } from './stages.ts'
import type { recommend } from './discovery.ts'
export type Match = ReturnType<typeof recommend>
export const shiftDay = (day: string, n: number) =>
  new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10)
export type EventItem = {
  day: string
  title: string
  kind: 'Task' | 'Interview' | 'Follow-up' | 'Reapply' | 'Deadline' | 'Contact' | 'Offer'
  recordId?: string
  route?: 'companies' | 'offers'
  index: number
  time?: number
  ends?: number
  conflict?: boolean
  task?: number
  mail?: import('./intake.ts').MailUpdate
  practice?: boolean
  round?: number
  match?: Match
}
export function agenda(items: ApplicationRow[], ranked: Match[], extra: EventItem[] = []) {
  const events = [...extra]
  const holds = cooldowns(
    items.map((x) => x.job),
    '',
    items,
  )
  items.forEach(({ job, rounds, tasks }, index) => {
    for (const [taskIndex, task] of (tasks ?? []).entries())
      if (!task.done)
        events.push({ day: task.due, title: task.title, kind: 'Task', task: taskIndex, index })
    if (items[index].deadline && kindOf(job.stage) === 'Saved' && !items[index].submitted)
      events.push({ day: items[index].deadline!, title: 'Apply by', kind: 'Deadline', index })
    const closed = ['Closed', 'Rejected'].includes(kindOf(job.stage))
    if (closed && job.until && eligible(holds, job) === job.until)
      events.push({ day: job.until, title: 'Eligible to reapply', kind: 'Reapply', index })
    if (closed) return
    rounds.forEach((r, round) => {
      if (r.status === 'Cancelled') return
      if (r.status === 'Scheduled') {
        const t = r.meeting ? instant(r.date, r.meeting) : null
        events.push({
          time: t?.getTime(),
          ends: t && r.meeting ? t.getTime() + r.meeting.minutes * 60000 : undefined,
          day: t ? t.toLocaleDateString('sv-SE') : r.date,
          title:
            (t ? t.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' · ' : '') +
            r.kind,
          kind: 'Interview',
          index,
          round,
        })
      }
      if (r.due && !r.done)
        events.push({
          day: r.due,
          title: r.followUp || 'Follow up',
          kind: 'Follow-up',
          index,
          round,
        })
    })
  })
  for (const match of ranked) {
    const day = match.listing.opening.expires?.slice(0, 10)
    if (day && !match.tracked && !match.until)
      events.push({ day, title: 'Listing expires', kind: 'Deadline', match, index: -1 })
  }
  let latest: EventItem | undefined
  for (const e of events
    .filter((e) => e.time !== undefined && e.ends !== undefined)
    .sort((a, b) => a.time! - b.time!)) {
    if (latest && latest.ends! > e.time!) {
      latest.conflict = true
      e.conflict = true
    }
    if (!latest || e.ends! > latest.ends!) latest = e
  }
  return events.sort(
    (a, b) => a.day.localeCompare(b.day) || (a.time ?? Infinity) - (b.time ?? Infinity),
  )
}
export function upcoming(events: EventItem[], today: string) {
  const end = shiftDay(today, 6)
  return events.filter(
    (e) =>
      e.day <= end &&
      (e.day >= today ||
        e.kind === 'Follow-up' ||
        e.kind === 'Task' ||
        (e.kind === 'Deadline' && !e.match) ||
        !!e.route ||
        (e.kind === 'Reapply' && e.day >= shiftDay(today, -6))),
  )
}

export function monthDays(day: string, offset = 0) {
  const first = new Date(day.slice(0, 7) + '-01T00:00:00Z')
  first.setUTCMonth(first.getUTCMonth() + offset)
  const start = first.toISOString().slice(0, 10)
  const leading = (first.getUTCDay() + 6) % 7
  first.setUTCMonth(first.getUTCMonth() + 1, 0)
  return { leading, days: Array.from({ length: first.getUTCDate() }, (_, i) => shiftDay(start, i)) }
}

export function careerEvents(data: Record<string, { values: Record<string, string> }>) {
  const result: EventItem[] = []
  for (const [recordId, raw] of Object.entries(data.offers?.values ?? {})) {
    const o: Offer = JSON.parse(raw)
    if (o.replyBy && !['Accepted', 'Declined'].includes(o.decision ?? ''))
      result.push({
        day: o.replyBy,
        kind: 'Offer',
        title: 'Reply to ' + o.employer + ' · ' + o.role,
        route: 'offers',
        recordId,
        index: -1,
      })
  }
  const threads = Object.entries(data.network?.values ?? {}).map(([id, raw]) => ({
    id,
    thread: JSON.parse(raw) as import('./network.ts').Relationship,
  }))
  for (const { id, thread } of threads) {
    if (
      thread.next &&
      !threads.some(
        ({ thread: t }) =>
          t.company.trim().toLowerCase() === thread.company.trim().toLowerCase() &&
          t.name.trim().toLowerCase() === thread.name.trim().toLowerCase() &&
          t.history.at(-1)?.stage === 'Do not contact',
      )
    )
      result.push({
        day: thread.next,
        kind: 'Contact',
        title: 'Reconnect with ' + thread.name + ' · ' + thread.company,
        route: 'companies',
        recordId: 'network-' + id,
        index: -1,
      })
  }
  for (const [recordId, raw] of Object.entries(data.companies?.values ?? {})) {
    const c: Company = JSON.parse(raw)
    for (const person of c.contacts)
      if (person.next)
        result.push({
          day: person.next,
          kind: 'Contact',
          title: 'Contact ' + person.name + ' · ' + c.companyName,
          route: 'companies',
          recordId,
          index: -1,
        })
  }
  return result
}
