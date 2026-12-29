import test from 'node:test'
import assert from 'node:assert/strict'
import { afterMonths, cohort } from '../client/tracking.ts'
import { eligible, cooldowns } from '../client/rules.ts'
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
