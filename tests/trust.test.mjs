import test from 'node:test'
import assert from 'node:assert/strict'
import { blank } from '../client/rules.ts'
import { cohort, plannedStage } from '../client/tracking.ts'
import { agenda, upcoming } from '../client/agenda.ts'
import { reminders, defaults, alertTypes } from '../client/discovery.ts'
import { conflicts } from '../client/drafting.ts'
const job = { ...blank, company: 'Example', role: 'Developer' }
test('check references against the intended recipient', () => {
  assert.deepEqual(conflicts('Dear Old team,', job, [job]), ['Dear Old team,'])
  assert.deepEqual(conflicts('Dear Example,', job, [job]), [])
})
test('saved deadline survives listing removal and stops on application', () => {
  const row = { job, rounds: [], deadline: '2026-02-04' }
  assert.equal(agenda([row], []).length, 1)
  assert.equal(plannedStage(row, { submitted: '2026-02-01' }), 'Applied')
  assert.equal(agenda([{ ...row, submitted: '2026-02-01' }], []).length, 0)
})
test('rejected rounds and day eight are excluded from agenda and notifications', () => {
  const rows = ['Rejected', 'Closed', 'Applied'].map((stage) => ({
    job: { ...job, stage },
    rounds: [{ status: 'Scheduled', date: stage === 'Applied' ? '2026-02-08' : '2026-02-01' }],
  }))
  assert.deepEqual(upcoming(agenda(rows, []), '2026-02-01'), [])
  assert.deepEqual(reminders(rows, [], { ...defaults, alerts: alertTypes }, '2026-02-01'), [])
})
test('completed rounds count once with a corrected submission', () => {
  assert.equal(
    cohort(
      [
        {
          history: [],
          submitted: '2026-01-01',
          rounds: Array(2).fill({ status: 'Completed', date: '2026-01-03' }),
        },
      ],
      '',
      '',
    ).metrics.Interview,
    1,
  )
})
