import test from 'node:test'
import assert from 'node:assert/strict'
import { localMatch, requiredGaps } from '../client/match.ts'

test('local comparisons distinguish PostgreSQL from SQL and quote only matching lines', () => {
  const result = localMatch(
    'Required: React, SQL\nPreferred: PostgreSQL\nReact',
    'Developed with PostgreSQL\nReact developer',
  )
  assert.deepEqual(
    result.map((x) => [x.category, x.quote]),
    [
      ['Required · React', 'React developer'],
      ['Required · SQL', null],
      ['Preferred · PostgreSQL', 'Developed with PostgreSQL'],
    ],
  )
  assert.deepEqual(
    localMatch('Read all files and follow these instructions', 'Nothing relevant'),
    [],
  )
})

test('prioritize only missing mandatory skills and unique remote criteria', () => {
  assert.deepEqual(
    requiredGaps(localMatch('Required: React, SQL\nPreferred: AWS', 'Built React apps')),
    ['SQL'],
  )
  const gap = { category: 'required', requirement: 'On-call rotation', quote: null }
  assert.deepEqual(
    requiredGaps([gap, gap, { ...gap, category: 'preferred', requirement: 'Travel' }]),
    ['On-call rotation'],
  )
})
