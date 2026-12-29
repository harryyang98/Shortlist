import test from 'node:test'
import assert from 'node:assert/strict'
import { agenda, upcoming } from '../client/agenda.ts'
import { blank } from '../client/rules.ts'
test('Today keeps overdue follow-ups, skips cancelled and closed rounds and ends at day six', () => {
  const r = { status: 'Scheduled', date: '2026-04-07', due: '2026-03-01' }
  const items = [
    {
      job: blank,
      rounds: [r, { ...r, status: 'Cancelled' }, { ...r, date: '2026-04-08', due: null }],
    },
    { job: { ...blank, stage: 'Closed' }, rounds: [r] },
  ]
  assert.deepEqual(
    upcoming(agenda(items, []), '2026-04-01').map((e) => e.kind),
    ['Follow-up', 'Interview'],
  )
})

test('open tasks persist past due while completed tasks and follow-ups leave the agenda', () => {
  const row = {
    job: blank,
    tasks: [
      { title: 'Call', due: '2026-01-01', done: false },
      { title: 'Email', due: '2026-01-01', done: true },
    ],
    rounds: [{ status: 'Completed', due: '2026-02-01', done: true }],
  }
  assert.deepEqual(
    upcoming(agenda([row], []), '2026-04-01').map((e) => e.title),
    ['Call'],
  )
})
