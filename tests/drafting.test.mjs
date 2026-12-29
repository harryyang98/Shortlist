import test from 'node:test'
import assert from 'node:assert/strict'
import { compose } from '../client/drafting.ts'
const job = { role: 'Developer', company: 'Example', jd: 'React, Docker and Java' }
test('local drafts prioritize supplied evidence and never copy missing job skills', () => {
  const result = compose({ experience: 'Built reports\nUsed React' }, job, false, '')
  assert.ok(result.indexOf('Used React') < result.indexOf('Built reports'))
  assert.doesNotMatch(result, /Docker|Java/)
  assert.equal(compose({}, job, true, ''), '')
})
test('tailoring preserves original text and addresses the selected employer', () => {
  const result = compose({}, job, true, 'Existing letter')
  assert.ok(result.endsWith('Existing letter'))
  assert.match(result, /Developer position at Example/)
})
