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
