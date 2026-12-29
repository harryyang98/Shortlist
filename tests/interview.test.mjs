import test from 'node:test'
import assert from 'node:assert/strict'
import { prompts, appendNote, debrief } from '../client/interview.ts'
test('interview bank reflects round and role and never truncates notes', () => {
  assert.notDeepEqual(prompts('Coding', ''), prompts('Behavioral', ''))
  assert.equal(prompts('Coding', 'React React').filter((q) => q.includes('React')).length, 1)
  assert.ok(appendNote('Original', debrief).startsWith('Original'))
  assert.equal(appendNote('x'.repeat(3999), debrief), null)
})
