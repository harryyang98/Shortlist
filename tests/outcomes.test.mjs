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
