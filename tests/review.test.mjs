import test from 'node:test'
import assert from 'node:assert/strict'
import { weekly, average } from '../client/weekly.ts'
import { revise, emptyOffer } from '../client/offer.ts'
test('weekly activity separates historical cohorts and unique responses', () => {
  const row = {
    submitted: '2026-04-01',
    history: [],
    rounds: [],
    communications: [
      { kind: 'Receipt', day: '2026-04-09' },
      { kind: 'Reply', day: '2026-04-10' },
      { kind: 'Call', day: '2026-04-11' },
    ],
  }
  const w = weekly(
    [row, { ...row, submitted: '2026-04-10', communications: [] }],
    '2026-04-12',
    '2026-04-01',
    '2026-04-07',
  )
  assert.equal(w.recent, 1)
  assert.equal(w.submissions, 1)
  assert.equal(w.recentReplies, 0)
  assert.equal(w.received, 2)
  assert.equal(w.receipts, 1)
  assert.equal(average(w.replies), '9.0 days')
  assert.equal(average([]), 'No dated events')
})
test('only changed terms create prior quotes and currencies stay separate', () => {
  const first = { ...emptyOffer, base: 110000, vesting: '4 years' }
  const next = revise(first, { ...first, base: 120000, currency: 'USD' }, '2026-04-10')
  assert.equal(next.quotes[0].currency, 'CAD')
  assert.equal(next.quotes[0].base, 110000)
  assert.equal(revise(next, { ...next, decision: 'Accepted' }, '2026-04-11').quotes.length, 1)
  assert.equal(first.quotes, undefined)
})

import { agenda } from '../client/agenda.ts'
import { progression } from '../client/weekly.ts'
import { blank } from '../client/rules.ts'
test('calendar conflicts include nested slots but not touching endpoints', () => {
  const row = {
    job: blank,
    rounds: ['09:00', '09:05', '09:30', '10:00'].map((time, i) => ({
      date: '2026-03-01',
      status: 'Scheduled',
      meeting: { time, zone: 'UTC', minutes: i ? 10 : 60 },
    })),
  }
  assert.deepEqual(
    agenda([row], []).map((e) => !!e.conflict),
    [true, true, true, false],
  )
})
test('round progression counts applications and excludes cancelled or future rounds', () => {
  const row = {
    submitted: '2026-03-01',
    history: [],
    rounds: ['Coding', 'Coding', 'Final'].map((kind) => ({
      kind,
      status: 'Completed',
      date: '2026-03-02',
    })),
  }
  const rates = progression(
    [
      row,
      {
        ...row,
        rounds: [
          row.rounds[0],
          { ...row.rounds[2], status: 'Cancelled' },
          { ...row.rounds[2], date: '2026-05-01' },
        ],
      },
    ],
    '2026-03-10',
    '',
    '',
  )
  assert.deepEqual(rates.get('Coding'), { completed: 2, progressed: 1 })
  assert.equal(rates.get('Final').completed, 1)
})
