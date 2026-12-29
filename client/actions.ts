import type { ApplicationRow, Plan } from './rules.ts'
import { kindOf } from './stages.ts'
import { shiftDay } from './agenda.ts'
import { submission } from './tracking.ts'
export function planFor(row: ApplicationRow): Plan {
  const { job } = row
  return {
    cooldownMonths: row.cooldownMonths ?? null,
    resumeId: row.resumeId ?? null,
    rejected: row.rejected,
    roleOnly: row.roleOnly,
    until: job.until || null,
    communications: row.communications ?? [],
    channel: row.channel ?? '',
    referral: row.referral ?? '',
    referenceCode: row.referenceCode ?? '',
    capture: false,
    deadline: row.deadline ?? null,
    setDeadline: true,
    submitted: row.submitted ?? null,
    setSubmitted: true,
    tasks: row.tasks ?? [],
    rounds: row.rounds,
  }
}
export function waitingSince(row: ApplicationRow) {
  if (kindOf(row.job.stage) !== 'Applied' || row.rejected) return ''
  const { day, later } = submission(row)
  if (
    !day ||
    row.communications?.some((c) => c.day >= day && ['Reply', 'Call'].includes(c.kind)) ||
    later.some((h) => ['Interview', 'Offer', 'Rejected', 'Closed'].includes(kindOf(h.stage))) ||
    row.rounds?.some((r) => r.status !== 'Cancelled' && r.date >= day)
  )
    return ''
  return day
}
function open(row: ApplicationRow) {
  return !['Closed', 'Rejected'].includes(kindOf(row.job.stage)) && !row.rejected
}
export function actions(row: ApplicationRow) {
  return [
    ...(row.tasks ?? []).filter((t) => !t.done).map((t) => ({ due: t.due, title: t.title })),
    ...row.rounds.flatMap((r) =>
      open(row) && r.due && !r.done && r.status !== 'Cancelled'
        ? [{ due: r.due, title: r.followUp || 'Follow up' }]
        : [],
    ),
  ].sort((a, b) => a.due.localeCompare(b.due))
}
export function matchesAction(row: ApplicationRow, filter: string, today: string) {
  if (!filter) return true
  if (filter === 'expired')
    return (
      !!row.deadline && row.deadline < today && kindOf(row.job.stage) === 'Saved' && !row.submitted
    )
  if (filter === 'due' || filter === 'late') {
    const next = actions(row)[0]
    return !!next && (filter === 'late' ? next.due < today : next.due <= today)
  }
  const since = waitingSince(row)
  return !!since && since <= shiftDay(today, -Number(filter))
}
export function changeDue(row: ApplicationRow, today: string, postpone: boolean, overdue: boolean) {
  const p = planFor(row)
  const patch = postpone ? { due: shiftDay(today, 1) } : { done: true }
  const due = (d?: string | null) => d && (overdue ? d < today : d <= today)
  return {
    ...p,
    submitted: null,
    setSubmitted: false,
    tasks: p.tasks.map((t) => (!t.done && due(t.due) ? { ...t, ...patch } : t)),
    rounds: p.rounds.map((r) =>
      open(row) && !r.done && r.status !== 'Cancelled' && due(r.due) ? { ...r, ...patch } : r,
    ),
  }
}

export function changeEvent(
  row: ApplicationRow,
  event: import('./agenda.ts').EventItem,
  today: string,
  postpone: boolean,
) {
  const plan = planFor(row)
  plan.submitted = null
  plan.setSubmitted = false
  const patch = postpone
    ? { due: shiftDay(event.day > today ? event.day : today, 1) }
    : { done: true }
  if (event.task !== undefined)
    plan.tasks = plan.tasks.map((t, i) => (i === event.task ? { ...t, ...patch } : t))
  else if (event.kind === 'Follow-up')
    plan.rounds = plan.rounds.map((r, i) => (i === event.round ? { ...r, ...patch } : r))
  else if (event.kind === 'Deadline') plan.deadline = null
  return plan
}
