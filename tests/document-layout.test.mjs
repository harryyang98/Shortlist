import test from 'node:test'
import assert from 'node:assert/strict'
import { layout, compareText } from '../client/documentLayout.ts'

test('imported resume reflows sections, wrapped roles and achievements', () => {
  const blocks = layout(
    'Alex Demo\nS U M M A R Y\nBuild front-\nend tools.\nT E C H N I C A L S K I L L S\nCloud: AWS,\nAzure\nProfessional Experience\nStudio | Developer —\nOct 2021 – Present\nBuilt and maintained\ntools for testing.\nLed a team.',
    false,
  )
  assert.deepEqual(
    blocks.map((b) => b.kind),
    ['title', 'heading', 'text', 'heading', 'skill', 'heading', 'role', 'bullet', 'bullet'],
  )
  assert.equal(blocks[2].text, 'Build front-end tools.')
  assert.equal(blocks[4].text, 'Cloud: AWS, Azure')
  assert.equal(blocks[7].text, 'Built and maintained tools for testing.')
})

test('compare ignores reflow, keeps repeats and highlights only edited words', () => {
  const a = 'Alex Demo\nS U M M A R Y\nBuild front-\nend tools. Ship tools.'
  const b = 'Alex Demo\nSummary\nBuild   front-end tools.\nShip tools.'
  assert.deepEqual(compareText(a, b, false), [])
  const edits = compareText(a, b.replace('Ship tools', 'Ship products'), false)
    .flat()
    .filter((c) => c.kind !== 'same')
  assert.deepEqual(edits, [
    { kind: 'removed', text: 'tools' },
    { kind: 'added', text: 'products' },
  ])
  assert.equal(
    compareText('Ship tools. Ship tools.', 'Ship tools.', true)[0].at(-1).kind,
    'removed',
  )
})

test('cover letters retain their own line spacing and labels', () => {
  const letter = 'SUMMARY\n\n  Cloud: test'
  assert.equal(
    layout(letter, true)
      .map((b) => b.text)
      .join('\n'),
    letter,
  )
})
