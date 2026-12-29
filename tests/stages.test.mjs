import { planImport } from '../client/importPlan.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import { validStage, standardStages, stageError } from '../client/stages.ts'
import { cohort, exampleRow, reopening, plannedStage } from '../client/tracking.ts'
import { job } from './cases.mjs'
const custom = (kind) => kind + ':' + 'f'.repeat(32)
test('stage definitions reject duplicate labels, missing defaults, malformed keys and unsafe colors', () => {
  const extra = { id: custom('Interview'), name: '技术面试', color: '#8058bd' }
  assert.equal(stageError([...standardStages, extra]), '')
  for (const bad of [
    { color: 'red' },
    { name: ' applied ' },
    { name: ' ' },
    { id: 'Saved' },
    { id: 'Fake:' + 'f'.repeat(32) },
  ])
    assert.ok(stageError([...standardStages, { ...extra, ...bad }]))
  assert.ok(stageError(standardStages.slice(1)))
  assert.equal(validStage('Interview:abc'), false)
})
test('custom stages retain cohort, reminder and reopening semantics', () => {
  const history = ['Applied', 'Interview', 'Interview', 'Offer', 'Rejected'].map((stage) => ({
    stage: custom(stage),
    at: '2026-01-02T00:00:00Z',
  }))
  assert.deepEqual(cohort([{ history }], '', ''), {
    submitted: 1,
    unknown: 0,
    metrics: { Interview: 1, Offer: 1, Rejected: 1 },
  })
  const row = exampleRow({ ...job, stage: custom('Rejected') }, undefined, false, '2026-01-02')
  assert.equal(row.rejected, '2026-01-02')
  assert.equal(plannedStage(row, { rejected: row.rejected }), row.job.stage)
  assert.equal(reopening(row, custom('Interview')), true)
  assert.equal(reopening(row, custom('Closed')), false)
})

test('import preview accepts local custom keys and flags foreign keys', () => {
  const row = { ...job, stage: custom('Saved') }
  assert.equal(planImport([], [row], [row.stage]).counts.new, 1)
  assert.equal(planImport([], [row], ['Saved']).counts.invalid, 1)
})
