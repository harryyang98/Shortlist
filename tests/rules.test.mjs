import { suggestions } from '../client/suggestions.ts'
import { invalidUrls, samePosting, distinctPostings } from './posting-urls.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { hits, duplicate, link, nameError, validate } from '../client/rules.ts'
import { valid, invalid, duplicates, job } from './cases.mjs'
import { planImport } from '../client/importPlan.ts'

test('preserves language boundaries and punctuation', () => {
  assert.deepEqual(hits('JavaScript, C#, ASP.NET'), ['C#', '.NET', 'JavaScript'])
})
test('ignores campaign tags and fragments', () => {
  assert.equal(link('https://example.org/123/?utm_source=x#top'), 'https://example.org/123')
  assert.throws(() => link('javascript:void(0)'))
})
test('falls back to normalized titles only when a URL is missing', () => {
  const a = { company: ' Cedar ', role: 'Engineer', url: 'https://example.org/1' }
  assert.ok(duplicate(a, { ...a, company: 'cedar', url: '' }))
  assert.ok(!duplicate(a, { ...a, url: 'https://example.org/2' }))
})

test('accepts short names, multilingual titles and real testing roles', () => {
  for (const company of ['3M', 'X', 'H&M', '腾讯', 'Test Labs'])
    assert.equal(nameError(company, 'company'), '')
  for (const role of ['QA', 'SDE II', 'Test Engineer', 'C++ Developer', '软件工程师'])
    assert.equal(nameError(role, 'role'), '')
})
test('validates posting domains and normalizes query key order', () => {
  for (const url of [
    'https://test',
    'https://test..com',
    'https://x:y@example.org',
    'http:example.org',
  ])
    assert.throws(() => link(url))
  assert.equal(link('https://example.org/jobs/?z=1&a=3'), link('https://example.org/jobs?a=3&z=1'))
})

test('validates the same fixtures as the API', () => {
  for (const j of valid) validate(j)
  for (const j of invalid) assert.throws(() => validate(j))
})
test('merges without mutating the original board or copying unknown fields', () => {
  for (const [a, b] of duplicates) assert.equal(planImport([a], [b]).counts.new, 0)
  const existing = [job]
  assert.equal(planImport(existing, [valid[1], null]).jobs, null)
  assert.deepEqual(existing, [job])
  assert.deepEqual(planImport([], [{ ...job, extra: 1 }]).jobs, [job])
  assert.deepEqual(planImport([], valid).jobs, valid)
})
test('migrates original FileStore records and keeps personal data on import', () => {
  const file = {
    Revision: 'old',
    Jobs: [
      {
        Company: 'Test',
        Role: 'Testing',
        Url: job.url,
        Stage: 'Saved',
        Until: job.until,
        Jd: 'SQL',
        Notes: '',
      },
    ],
  }
  assert.deepEqual(planImport([], file).jobs, [job])
  const edited = { ...job, notes: 'keep me' }
  assert.deepEqual(planImport([edited], file).rows[0].match.job, edited)
})

test('posting URL validation rejects malformed authorities', () => {
  for (const url of invalidUrls) assert.throws(() => validate({ ...job, url }), url)
})

test('posting keys and backup imports agree on URL identity', () => {
  for (const [same, pairs] of [
    [true, samePosting],
    [false, distinctPostings],
  ])
    for (const [left, right] of pairs) {
      const a = { ...job, url: left }
      const b = { ...job, url: right }
      assert.equal(duplicate(a, b), same, left + ' vs ' + right)
      assert.deepEqual(planImport([a], [b]).jobs, same ? null : [a, b])
    }
})

test('board suggestions prefer prefixes, deduplicate normalized labels and preserve spelling', () => {
  const jobs = ['New Cedar', 'Cedar Labs', ' CEDAR   LABS ', 'Cedar', '腾讯', '3M'].map(
    (company) => ({ ...job, company, role: 'C++ Developer' }),
  )
  assert.deepEqual(suggestions(jobs, 'company', ' CEDAR '), ['Cedar Labs', 'New Cedar'])
  assert.deepEqual(suggestions(jobs, 'company', '腾'), ['腾讯'])
  assert.deepEqual(suggestions(jobs, 'role', '++'), ['C++ Developer'])
  assert.deepEqual(suggestions(jobs, 'company', '  '), [])
  assert.deepEqual(suggestions([], 'company', 'ced'), [])
  assert.equal(
    suggestions(
      Array.from({ length: 10 }, (_, i) => ({ ...job, company: 'Lab ' + i })),
      'company',
      'lab',
    ).length,
    5,
  )
})
