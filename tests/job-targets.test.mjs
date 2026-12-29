import test from 'node:test'
import assert from 'node:assert/strict'
import { jobTargets, bestTarget, explain } from '../client/jobTargets.ts'

const posting =
  'Design user interfaces.\n• Optimize PostgreSQL queries and latency.\n• Work with AWS.'
test('uses the exact relevant quote and rechecks edits against the original target', () => {
  const link = bestTarget(jobTargets(posting), 'Improved Postgres latency by 30%.')
  assert.equal(link.quote, 'Optimize PostgreSQL queries and latency.')
  assert.equal(link.index, 1)
  const edit = explain(
    'I improved Postgres latency by 30%.',
    'Optimized PostgreSQL latency by 30%.',
    link,
  )
  assert.equal(edit.title, 'Wording only')
  assert.match(edit.reason, /30%/)
  assert.equal(explain('Used PostgreSQL', 'Updated queries', link).title, 'Check lost detail')
  assert.equal(
    explain('Developer', 'Developer using PostgreSQL', link).title,
    'Job-specific change',
  )
})
test('supports matching responsibility phrases and avoids false citations', () => {
  const lines = jobTargets('Mentor junior engineers. Manage vendor contracts.')
  assert.equal(bestTarget(lines, 'Reviewed vendor contracts').quote, 'Manage vendor contracts.')
  assert.equal(bestTarget(lines, 'Built reports'), undefined)
  assert.equal(explain('Built reports', 'Created reports').title, 'Wording only')
})
