import test from 'node:test'
import assert from 'node:assert/strict'
import { localMatch } from '../client/match.ts'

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
