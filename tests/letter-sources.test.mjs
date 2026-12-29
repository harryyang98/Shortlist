import test from 'node:test'
import assert from 'node:assert/strict'
import {
  unsupportedSentences,
  letterSources,
  sourceGroup,
  traceLetter,
  paragraphLinks,
} from '../client/letterSources.ts'
import { letterResult } from '../client/coverLetterAI.ts'

const sources = letterSources(
  'Improve PostgreSQL performance. Mentor junior engineers.',
  'Taylor\nperson@example.org\nTuned PostgreSQL queries.',
  ['Coached new developers.'],
  ['I enjoy solving problems.'],
  'Backend v2',
)
test('citations resolve only to supplied passages of the correct kind', () => {
  const trace = traceLetter(sources, 'I coached developers.', {
    jobId: 'J2',
    resumeId: 'R99',
    profileId: 'P1',
    letterId: 'R3',
  })
  assert.deepEqual(trace.cited, ['J2', 'P1'])
  assert.deepEqual(sourceGroup(sources, 'R'), { R3: 'Tuned PostgreSQL queries.' })
  const links = paragraphLinks(trace, trace.generated)
  assert.deepEqual(
    links.map((l) => l.quote),
    ['Mentor junior engineers.', 'Coached new developers.'],
  )
  assert.ok(links.every((l) => l.cited))
})
test('edits replace model attribution with related passages and leave the export clean', () => {
  const trace = traceLetter(sources, 'I mentored junior engineers.', {
    jobId: 'J2',
    profileId: 'P1',
  })
  const text = 'I optimized PostgreSQL.'
  const links = paragraphLinks(trace, text)
  assert.ok(links.every((l) => !l.cited))
  assert.deepEqual(links.map((l) => l.id).sort(), ['J1', 'R3'])
  assert.match(links.find((l) => l.id === 'R3').label, /Backend v2.*3/)
  assert.equal(
    letterResult('', [{ trace, text, decision: 'accepted' }], 'Alex'),
    'Dear hiring team,\n\nI optimized PostgreSQL.\n\nSincerely,\nAlex',
  )
  assert.deepEqual(paragraphLinks(trace, 'Thank you.'), [])
})

test('unrelated citations are separated and job wording alone never proves a claim', () => {
  const trace = traceLetter(sources, 'I managed budgets.', { profileId: 'P1' })
  assert.equal(paragraphLinks(trace, trace.generated)[0].score, 0)
  assert.deepEqual(unsupportedSentences(trace, trace.generated), [trace.generated])
  assert.deepEqual(unsupportedSentences(trace, 'I mentored developers.'), [])
})
