import test from 'node:test'
import assert from 'node:assert/strict'
import { checkSize } from '../client/api.ts'
import { cooldowns, limits, mergeBackup, validate } from '../client/rules.ts'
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
  assert.deepEqual(mergeBackup(jobs, [jobs[0]]), jobs)
  assert.throws(() => mergeBackup(jobs, [job]), /Too many/)
  assert.equal(jobs.length, limits.jobs)
})

test('cooldowns use the latest future date for each normalized company', () => {
  const dates = cooldowns([
    { ...job, company: ' Cedar  Labs ', until: '2099-02-01' },
    { ...job, company: 'CEDAR LABS', until: '2099-01-01' },
    { ...job, company: 'Orbit', until: '2000-01-01' },
    { ...job, company: 'Pine', until: '' },
  ])
  assert.deepEqual([...dates], [['cedar labs', '2099-02-01']])
})
