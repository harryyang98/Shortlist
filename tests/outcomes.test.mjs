import { funnel, postingHost } from '../client/outcomes.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { breakdown } from '../client/outcomes.ts'
test('resume groups isolate unlinked and exclude undated submissions', () => {
  const rows = ['one', 'two', null, 'three'].map((resumeId, i) => ({
    resumeId,
    history: [],
    submitted: i === 3 ? null : '2026-01-02',
  }))
  assert.deepEqual(
    breakdown(rows, (r) => r.resumeId ?? 'none', '', '').map((g) => g.id),
    ['one', 'two', 'none'],
  )
  assert.equal(breakdown(rows, (r) => r.resumeId, '2026-01-03', '').length, 0)
})

test('offers must follow interviews and repeat rounds count once', () => {
  const row = {
    job: { stage: 'Offer', url: 'https://www.example.com/jobs?ref=x' },
    history: ['Applied', 'Offer', 'Interview', 'Interview'].map((stage) => ({
      stage,
      at: '2026-02-01T12:00:00Z',
    })),
  }
  assert.equal(postingHost(row), 'example.com')
  assert.equal(funnel([row], '', '').offers, 0)
  row.history.push(row.history[1])
  assert.deepEqual(funnel([row], '', ''), {
    interviewed: 1,
    offers: 1,
    waiting: 0,
    earlyRejections: 0,
  })
})
