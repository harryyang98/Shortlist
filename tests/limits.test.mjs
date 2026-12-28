import test from 'node:test'
import assert from 'node:assert/strict'
import { planImport } from '../client/importPlan.ts'
import { checkSize, cooldowns, limits, validate } from '../client/rules.ts'
import { job } from './cases.mjs'

test('accepts exact field limits and rejects one extra character', () => {
  for (const key of ['company', 'role', 'jd', 'notes', 'url']) {
    const value = (key === 'url' ? job.url : '').padEnd(limits[key], 'a')
    validate({ ...job, [key]: value })
    assert.throws(() => validate({ ...job, [key]: value + 'a' }), key)
  }
})

test('counts UTF-8 bytes including the revision envelope', () => {
  const jobs = Array.from({ length: 60 }, (_, i) => ({
    ...job,
    url: job.url + i,
    jd: '界'.repeat(limits.jd),
  }))
  assert.ok(JSON.stringify(jobs).length < limits.bytes)
  assert.throws(() => checkSize(jobs), /request size/)
  checkSize(jobs.slice(0, 50))
})

test('merging into a full board skips duplicates and rejects overflow atomically', () => {
  const jobs = Array.from({ length: limits.jobs }, (_, i) => ({ ...job, url: job.url + i }))
  assert.equal(planImport(jobs, [jobs[0]]).counts.repeat, 1)
  assert.match(planImport(jobs, [job]).blocked, /at most 2000/)
  assert.equal(jobs.length, limits.jobs)
})

test('cooldowns use the latest future date for each normalized company', () => {
  const dates = cooldowns(
    [
      { ...job, company: ' Cedar  Labs ', until: '2099-02-01' },
      { ...job, company: 'CEDAR LABS', until: '2099-01-01' },
      { ...job, company: 'Orbit', until: '2000-01-01' },
      { ...job, company: 'Pine', until: '' },
    ],
    '2024-02-28',
  )
  assert.deepEqual([...dates], [['cedar labs', '2099-02-01']])
})

test('a company is eligible on its latest saved date, including leap day', () => {
  const jobs = [
    { ...job, company: 'Acme', until: '2024-02-28' },
    { ...job, company: ' ACME ', until: '2024-02-29' },
  ]
  assert.equal(cooldowns(jobs, '2024-02-28').get('acme'), '2024-02-29')
  assert.equal(cooldowns(jobs, '2024-02-29').size, 0)
  assert.equal(cooldowns(jobs, '2024-03-01').size, 0)
})
