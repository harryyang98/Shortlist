import type { ApplicationRow } from './rules.ts'
import { kindOf } from './stages.ts'
import { shiftDay, type EventItem, type Match } from './agenda.ts'
import { submission } from './tracking.ts'
import { followUp } from './followUp.ts'
export type Priority = {
  prepared?: boolean
  rank: number
  day: string
  title: string
  reason: string
  action: string
  index: number
  event?: EventItem
  match?: Match
}
export function priorityPlan(
  items: ApplicationRow[],
  events: EventItem[],
  picks: Match[],
  today: string,
) {
  const plan: Priority[] = []
  const tomorrow = shiftDay(today, 1)
  const dateLabel = (day: string) =>
    day === today ? 'Today' : day === tomorrow ? 'Tomorrow' : day < today ? 'Overdue · ' + day : day
  const deadlines = new Map<number, Priority>()
  const due = new Set(
    events.filter((e) => e.kind === 'Follow-up' && e.day <= today).map((e) => e.index),
  )
  const key = (i: number) => items[i].job.role + ' at ' + items[i].job.company
  for (const e of events) {
    if (e.match || e.kind === 'Reapply' || (e.kind === 'Deadline' && e.day < today)) continue
    if (
      e.index >= 0 &&
      (items[e.index].rejected || ['Closed', 'Rejected'].includes(kindOf(items[e.index].job.stage)))
    )
      continue
    const date = dateLabel(e.day)
    const urgent = e.day <= today
    const soon = e.day <= tomorrow
    const base = { day: e.day, index: e.index, event: e }
    if (e.route)
      plan.push({
        ...base,
        rank: urgent ? (e.kind === 'Offer' ? 0 : 4) : soon ? 6 : 14,
        title: e.title,
        reason: date + ' · ' + (e.kind === 'Offer' ? 'Decision due' : 'Contact reminder'),
        action: e.kind === 'Offer' ? 'Review offer' : 'View contact',
      })
    else if (e.kind === 'Interview')
      plan.push({
        ...base,
        event: { ...e, practice: true },
        rank: urgent ? 1 : soon ? 5 : 13,
        title: key(e.index),
        reason: date + ' · ' + e.title + (e.conflict ? ' · Time conflict' : ''),
        action: 'Prepare for interview',
      })
    else if (e.kind === 'Deadline') {
      const p = {
        ...base,
        rank: urgent ? 2 : soon ? 5 : 10,
        title: key(e.index),
        reason: date + ' · Application deadline',
        action: 'Review checklist',
      }
      deadlines.set(e.index, p)
      plan.push(p)
    } else
      plan.push({
        ...base,
        rank: urgent ? 3 : soon ? 7 : 15,
        title: e.title + ' · ' + items[e.index].job.company,
        reason: date + ' · ' + items[e.index].job.role,
        action: e.kind === 'Task' ? 'Review task' : 'Review follow-up',
      })
  }
  let ready = 0,
    followUps = 0
  items.forEach((row, index) => {
    const draft = followUp(row, today)
    if (draft) {
      followUps++
      if (!due.has(index))
        plan.push({
          rank: 8,
          index,
          day: draft.due,
          title: key(index),
          action: 'Review email draft',
          reason: draft.reason,
          event: { index, day: draft.due, kind: 'Follow-up', title: draft.title },
        })
    }
    if (
      kindOf(row.job.stage) !== 'Saved' ||
      row.rejected ||
      submission(row).day ||
      (row.deadline && row.deadline < today)
    )
      return
    const check = row.readiness
    const done = !!(
      row.job.jd.trim() &&
      (row.resumeId || row.demoGaps != null) &&
      check?.evidence &&
      check.resume &&
      check.letter !== 'pending' &&
      check.export !== 'pending'
    )
    if (done) {
      ready++
      const entry = deadlines.get(index)
      if (entry) entry.prepared = true
    }
    if (!deadlines.has(index))
      plan.push({
        index,
        prepared: done,
        rank: done ? 9 : 16,
        day: row.deadline || '9999',
        title: key(index),
        reason: done
          ? 'Preparation complete · Confirm the opening is live'
          : 'Saved · Continue your application',
        action: 'Review checklist',
      })
  })
  for (const match of picks)
    plan.push({
      rank: 12,
      index: -1,
      day: match.listing.opening.expires?.slice(0, 10) || '9999',
      match,
      title: match.job.role + ' at ' + match.job.company,
      reason: match.reasons.slice(0, 2).join(' · ') || 'New match',
      action: 'Review opening',
    })
  plan.sort((a, b) => a.rank - b.rank || a.day.localeCompare(b.day))
  return { plan, ready, followUps }
}
