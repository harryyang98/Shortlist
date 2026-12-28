import test from 'node:test'
import assert from 'node:assert/strict'
import { planImport, skippedReport } from '../client/importPlan.ts'
import { job } from './cases.mjs'
import { limits } from '../client/rules.ts'

test('new, exact, ambiguous and invalid rows keep source positions and block partial saves', () => {
  const current = { ...job, notes: 'private board notes' }
  const input = [{ ...job, url: 'https://example.org/b' }, current, job, null]
  const plan = planImport([current], input)
  assert.deepEqual(plan.counts, { new: 1, repeat: 1, conflict: 1, invalid: 1 })
  assert.equal(plan.jobs, null)
  assert.equal(plan.rows[2].match.source, 'Board')
  assert.deepEqual(plan.rows[2].changes, ['notes'])
  assert.deepEqual(
    skippedReport(plan).map((r) => r.row),
    [2, 3, 4],
  )
  assert.equal(current.notes, 'private board notes')
})

test('different cycles without links keep the existing application and report only incoming data', () => {
  const old = { ...job, url: '', stage: 'Closed', notes: 'prior cycle' }
  const recent = { ...job, url: '', stage: 'Applied', notes: 'this cycle' }
  const fresh = { ...job, company: 'Next' }
  const plan = planImport([old], [recent, fresh])
  assert.deepEqual(plan.jobs, [old, fresh])
  assert.equal(plan.counts.conflict, 1)
  assert.equal(plan.rows[0].match.row, 1)
  const report = skippedReport(plan)
  assert.deepEqual(report[0].incoming, recent)
  assert.ok(!JSON.stringify(report).includes('prior cycle'))
})

test('fragment-only and tracking variants with different values require review', () => {
  const first = { ...job, url: 'https://example.org/#/jobs/1' }
  const second = { ...job, url: 'https://example.org/#/jobs/2' }
  const plan = planImport(
    [],
    [first, second, { ...first, url: 'https://example.org/?utm_source=mail' }],
  )
  assert.deepEqual(plan.jobs, [first])
  assert.equal(plan.counts.conflict, 2)
  assert.deepEqual(plan.rows[1].changes, ['url'])
  assert.equal(plan.rows[1].match.source, 'File')
  assert.equal(plan.rows[1].match.row, 1)
})

test('skipped candidates do not prevent a distinct opening from being added', () => {
  const prior = { ...job, url: '' }
  const skipped = { ...job, company: ' Test ' }
  const other = { ...job, company: 'Different' }
  const plan = planImport([prior], [skipped, other])
  assert.deepEqual(plan.jobs, [prior, other])
  assert.equal(plan.counts.conflict, 1)
})

test('missing links are ambiguous while distinct linked roles can coexist', () => {
  const b = { ...job, url: 'https://example.org/b' }
  const plan = planImport([], [job, b, { ...job, url: '' }])
  assert.deepEqual(plan.jobs, [job, b])
  assert.equal(plan.rows[2].match.row, 1)
  assert.equal(plan.counts.conflict, 1)
})

test('legacy mixed files retain invalid source rows and cannot be confirmed', () => {
  const legacy = {
    Company: job.company,
    Role: job.role,
    Stage: job.stage,
    Until: job.until,
    Url: job.url,
    Jd: job.jd,
    Notes: job.notes,
  }
  const plan = planImport([], { Jobs: [null, legacy] })
  assert.equal(plan.rows[0].kind, 'invalid')
  assert.equal(plan.rows[1].kind, 'new')
  assert.equal(plan.jobs, null)
  assert.equal(skippedReport(plan)[0].incoming, null)
})

test('rejects wrong envelopes, empty imports and over-limit merged requests', () => {
  assert.throws(() => planImport([], {}))
  assert.throws(() => planImport([], Array(limits.jobs + 1).fill(job)))
  assert.equal(planImport([], []).jobs, null)
  const data = Array.from({ length: 60 }, (_, i) => ({
    ...job,
    url: job.url + i,
    jd: '界'.repeat(limits.jd),
  }))
  const plan = planImport(data.slice(0, 30), data.slice(30))
  assert.equal(plan.jobs, null)
  assert.match(plan.blocked, /request size/)
})
