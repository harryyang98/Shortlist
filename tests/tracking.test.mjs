import test from 'node:test'
import assert from 'node:assert/strict'
import { afterMonths, cohort, exampleRow, reopening, plannedStage } from '../client/tracking.ts'
import { eligible, cooldowns, recentEligibility } from '../client/rules.ts'
import { job } from './cases.mjs'

test('calendar months clamp to the final day and scope warnings by normalized role', () => {
  assert.equal(afterMonths('2023-08-31', 6), '2024-02-29')
  assert.equal(afterMonths('2024-08-31', 6), '2025-02-28')
  const dates = cooldowns([job], '2027-01-01', [{ roleOnly: true }])
  assert.equal(eligible(dates, { ...job, role: ' TESTING  ' }), job.until)
  assert.equal(eligible(dates, { ...job, role: 'Developer' }), '')
})

test('submission cohorts exclude unknown dates and count repeat interviews once', () => {
  const at = '2026-03-04T10:00:00Z'
  const history = ['Interview', 'Applied', 'Interview', 'Interview', 'Closed'].map((stage) => ({
    stage,
    at,
  }))
  const rows = [{ history }, { history: [{ stage: 'Applied', at: null }] }]
  assert.deepEqual(cohort(rows, '2026-03-04', '2026-03-04'), {
    submitted: 1,
    unknown: 1,
    metrics: { Interview: 1, Offer: 0, Rejected: 0 },
  })
  assert.equal(cohort(rows, '2026-03-05', '').submitted, 0)
})

test('rejection, closing and reopening preserve history and only remove calculated holds', () => {
  const today = '2026-05-01'
  const first = exampleRow({ ...job, stage: 'Applied', until: '' })
  const denied = exampleRow({ ...first.job, stage: 'Rejected' }, first, false, today)
  assert.equal(denied.rejected, today)
  const plan = { rejected: '2024-08-31', until: '2025-02-28', cooldownMonths: 6, rounds: [] }
  assert.equal(plannedStage(first, plan), 'Rejected')
  const dated = exampleRow(denied.job, denied, false, today, plan)
  const closed = exampleRow({ ...dated.job, stage: 'Closed' }, dated, false, today)
  assert.equal(plannedStage(closed, plan), 'Closed')
  assert.equal(closed.rejected, plan.rejected)
  assert.equal(closed.job.until, plan.until)
  assert.ok(reopening(closed, 'Interview'))
  const active = exampleRow({ ...closed.job, stage: 'Interview' }, closed, false, today)
  assert.equal(active.rejected, null)
  assert.equal(active.job.until, '')
  assert.equal(active.history[1].rejectionDate, plan.rejected)
  const manual = exampleRow(
    { ...closed.job, stage: 'Interview', until: '2027-02-01' },
    closed,
    false,
    today,
  )
  assert.equal(manual.job.until, '2027-02-01')
  assert.equal(manual.cooldownMonths, null)
  assert.equal(exampleRow(denied.job, undefined, true).rejected, null)
})

test('eligible reminders expire after seven calendar days and disappear on active stages', () => {
  const show = (stage, until) => recentEligibility({ ...job, stage, until }, '2024-03-06')
  assert.equal(show('Rejected', '2024-03-06'), true)
  assert.equal(show('Closed', '2024-02-29'), true)
  for (const date of ['', '2024-02-28', '2024-03-07']) assert.equal(show('Rejected', date), false)
  for (const stage of ['Saved', 'Applied', 'Interview', 'Offer'])
    assert.equal(show(stage, '2024-03-06'), false)
})

test('manual submission dates include backfilled outcomes but exclude earlier events', () => {
  const row = {
    submitted: '2026-02-02',
    history: [
      { stage: 'Interview', at: '2026-01-01T00:00:00Z' },
      { stage: 'Offer', at: '2026-02-03T00:00:00Z' },
    ],
  }
  assert.deepEqual(cohort([row], '2026-02-02', '2026-02-02'), {
    submitted: 1,
    unknown: 0,
    metrics: { Interview: 0, Offer: 1, Rejected: 0 },
  })
  assert.equal(cohort([{ ...row, submitted: null }], '', '').unknown, 1)
})
