import test from 'node:test'
import assert from 'node:assert/strict'
import { exampleRow, submission, cohort } from '../client/tracking.ts'
import { planFor } from '../client/actions.ts'
import { agenda } from '../client/agenda.ts'
import { blank } from '../client/rules.ts'
test('correction clears active submission and keeps historical copies without resubmitting on task change', () => {
  const saved = exampleRow(blank)
  const applied = exampleRow(blank, saved, false, '', {
    ...planFor(saved),
    submitted: '2025-01-01',
  })
  assert.equal(applied.job.stage, 'Applied')
  const corrected = exampleRow(blank, applied)
  assert.equal(submission(corrected).day, '')
  assert.equal(corrected.packets[0].voided, true)
  assert.equal(exampleRow(blank, corrected, false, '', planFor(corrected)).job.stage, 'Saved')
  const closed = exampleRow({ ...blank, stage: 'Closed' }, applied)
  assert.equal(submission(closed).day, '2025-01-01')
})
test('meetings sort by instant and future completion does not count', () => {
  const row = {
    job: blank,
    history: [],
    submitted: '2024-01-01',
    rounds: ['18:00', '08:00'].map((time) => ({
      status: 'Scheduled',
      meeting: { time, zone: 'UTC' },
      date: '2026-03-03',
    })),
  }
  assert.equal(agenda([row], [])[0].round, 1)
  assert.equal(
    cohort([{ ...row, rounds: [{ date: '2099-01-01', status: 'Completed' }] }], '', '').metrics
      .Interview,
    0,
  )
})
