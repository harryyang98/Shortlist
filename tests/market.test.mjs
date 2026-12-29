import { market } from '../client/market.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
test('market splits adjacent windows, excludes future and undated imports and counts a group once', () => {
  const post = (day) => ({ opening: { published: day + 'T12:00:00Z', mode: 'Remote' } })
  const r = market(
    [
      { ...post('2026-01-08'), others: [post('2026-01-09')] },
      post('2026-01-07'),
      post('2026-01-15'),
      { ...post('2026-01-10'), manualId: '1' },
    ],
    '2026-01-14',
    7,
  )
  assert.deepEqual(
    r.buckets.map((b) => b.remote),
    [1, 1],
  )
  assert.equal(r.unknown, 1)
})
