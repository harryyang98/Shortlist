import { kindOf } from './stages.ts'
import type { ApplicationRow, Job, Plan } from './rules.ts'

export function reopening(row: ApplicationRow, stage: string) {
  return (
    row.job.stage !== stage &&
    kindOf(stage) !== 'Rejected' &&
    kindOf(stage) !== 'Closed' &&
    (kindOf(row.job.stage) === 'Rejected' || !!row.rejected)
  )
}
export function plannedStage(row: ApplicationRow, plan: Plan) {
  if (
    !plan.rejected &&
    plan.setSubmitted !== false &&
    plan.submitted &&
    plan.submitted !== row.submitted &&
    kindOf(row.job.stage) === 'Saved'
  )
    return 'Applied'
  if (
    !plan.rejected ||
    kindOf(row.job.stage) === 'Rejected' ||
    (kindOf(row.job.stage) === 'Closed' && row.rejected)
  )
    return row.job.stage
  return 'Rejected'
}
export function exampleRow(
  job: Job,
  previous?: ApplicationRow,
  seed = false,
  today = '',
  plan?: Plan,
): ApplicationRow {
  const now = new Date().toISOString()
  const reopen = previous && reopening(previous, job.stage)
  let months = previous?.job.until === job.until ? (previous.cooldownMonths ?? null) : null
  if (reopen && months) {
    job = { ...job, until: '' }
    months = null
  }
  let rejected = reopen ? null : (previous?.rejected ?? null)
  if (!seed && kindOf(job.stage) === 'Rejected' && previous?.job.stage !== job.stage)
    rejected ??= today
  if (plan) {
    job = { ...job, stage: plannedStage(previous!, plan), until: plan.until ?? '' }
    rejected = plan.rejected
    months = plan.cooldownMonths
  }
  if (rejected && job.until && job.until < rejected)
    throw Error('Eligibility cannot precede rejection. Edit the reapply date first.')
  const reset = previous && kindOf(previous.job.stage) !== 'Saved' && kindOf(job.stage) === 'Saved'
  const history = [...(previous?.history ?? [])]
  if (plan?.rejected && previous?.job.stage === job.stage) {
    const index = history.findLastIndex((h) => kindOf(h.stage) === 'Rejected')
    if (index >= 0) history[index] = { ...history[index], rejectionDate: rejected }
  }
  return {
    job,
    demoGaps: reset || previous?.job.jd !== job.jd ? null : previous?.demoGaps,
    readiness:
      reset ||
      previous?.job.jd !== job.jd ||
      (plan && plan.resumeId !== (previous?.resumeId ?? null))
        ? null
        : previous?.readiness,
    priorApplication: previous?.priorApplication,
    id: previous?.id ?? crypto.randomUUID(),
    version: (previous?.version ?? 0) + 1,
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
    rejected,
    cooldownMonths: months,
    roleOnly: plan?.roleOnly ?? previous?.roleOnly ?? false,
    communications: plan?.communications ?? previous?.communications,
    channel: plan?.channel ?? previous?.channel,
    referral: plan?.referral ?? previous?.referral,
    referenceCode: plan?.referenceCode ?? previous?.referenceCode,
    packets:
      plan?.capture ||
      (!seed &&
        !previous?.packets?.some((p) => !p.voided) &&
        ((kindOf(job.stage) === 'Applied' && previous?.job.stage !== job.stage) ||
          (plan?.submitted && plan.submitted !== previous?.submitted)))
        ? [
            ...(previous?.packets ?? []),
            {
              version: (previous?.version ?? 0) + 1,
              recorded: now,
              company: job.company,
              role: job.role,
              posting: job.jd,
              channel: plan?.channel ?? previous?.channel ?? '',
              resumeId: plan ? plan.resumeId : previous?.resumeId,
            },
          ]
        : reset
          ? previous?.packets?.map((p) => ({ ...p, voided: true }))
          : previous?.packets,
    deadline: plan?.setDeadline ? plan.deadline : previous?.deadline,
    submitted: reset ? null : plan?.setSubmitted ? plan.submitted : previous?.submitted,
    resumeId: plan ? plan.resumeId : previous?.resumeId,
    tasks: plan?.tasks ?? previous?.tasks ?? [],
    rounds: plan?.rounds ?? previous?.rounds ?? [],
    history:
      previous?.job.stage === job.stage
        ? history
        : [...history, { stage: job.stage, at: seed ? null : now, rejectionDate: rejected }],
  }
}

export function submission({
  history,
  submitted: actual,
}: Pick<ApplicationRow, 'history' | 'submitted'>) {
  history = history.slice(history.findLastIndex((h) => kindOf(h.stage) === 'Saved') + 1)
  const index = history.findIndex((e) => kindOf(e.stage) === 'Applied' && e.at)
  const at = history[index]?.at
  const day = actual ?? (at ? new Date(at).toISOString().slice(0, 10) : '')
  const later = history.filter(
    (e, k) =>
      day &&
      e.at &&
      (actual ? e.at.slice(0, 10) > day || (e.at.slice(0, 10) === day && k > index) : k > index),
  )
  return { day, later }
}
export function attended(
  r: ApplicationRow['rounds'][number],
  today = new Date().toLocaleDateString('sv-SE'),
) {
  return r.status === 'Completed' && r.date <= today
}
export function cohort(
  rows: (Pick<ApplicationRow, 'history' | 'submitted'> & Partial<Pick<ApplicationRow, 'rounds'>>)[],
  from: string,
  to: string,
) {
  const metrics = { Interview: 0, Offer: 0, Rejected: 0 }
  let submitted = 0,
    unknown = 0
  for (const row of rows) {
    const { day, later: events } = submission(row)
    if (!day) {
      unknown++
      continue
    }
    if ((from && day < from) || (to && day > to)) continue
    submitted++
    const later = new Set(events.map((e) => kindOf(e.stage)))
    if (row.rounds?.some((r) => attended(r) && r.date >= day)) later.add('Interview')
    for (const stage of Object.keys(metrics) as (keyof typeof metrics)[])
      if (later.has(stage)) metrics[stage]++
  }
  return { submitted, unknown, metrics }
}

export function afterMonths(date: string, months: number) {
  const d = new Date(date + 'T00:00:00Z')
  const day = d.getUTCDate()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() + months)
  const end = new Date(d)
  end.setUTCMonth(d.getUTCMonth() + 1, 0)
  d.setUTCDate(Math.min(day, end.getUTCDate()))
  return d.toISOString().slice(0, 10)
}
