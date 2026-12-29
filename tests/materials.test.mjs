import test from 'node:test'
import assert from 'node:assert/strict'
import { postingDraft, sourceNotes, changeLines } from '../client/posting.ts'
import { blank } from '../client/rules.ts'
test('prefill keeps user edits, original posting and stable context', () => {
  const jd =
    'Company: Example\nTitle: Test role\nhttps://example.org/jobs/1\nLocation: Remote\nSalary: CAD 100000'
  const job = postingDraft({ ...blank, jd, role: 'My role' })
  assert.equal(job.company, 'Example')
  assert.equal(job.role, 'My role')
  assert.equal(job.jd, jd)
  assert.equal(job.url, 'https://example.org/jobs/1')
  assert.deepEqual(postingDraft(job), job)
  assert.match(job.notes, /Salary: CAD/)
})
test('posting source and compensation survive listing removal', () => {
  const notes = sourceNotes({
    source: 'Example',
    seen: '2026-04-01',
    opening: {
      published: '2026-03-31',
      id: '123',
      mode: 'Hybrid',
      location: 'Toronto',
      currency: 'CAD',
      min: 100000,
      max: 130000,
      period: 'yearly',
    },
  })
  assert.match(notes, /123.*Toronto.*Hybrid.*CAD.*130000.*2026-04-01/)
})
test('line comparison preserves duplicates and multilingual text', () => {
  assert.deepEqual(changeLines('经历\nReact\nReact', '经历\nReact\nSQL'), {
    removed: ['React'],
    added: ['SQL'],
  })
})
