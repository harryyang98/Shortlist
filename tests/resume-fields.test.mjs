import assert from 'node:assert/strict'
import test from 'node:test'
import { resumeFields } from '../client/resumeFields.ts'

test('resume autofill uses labeled preferences and keeps experience separate from education', () => {
  const resume =
    'Zoë O’Neil\r\nzoe@example.org\nTarget role · Developer\nPreferred location: Perth\nProfessional Experience:\nBuilt tools\nEducation\nCollege\nTechnical skills: JS, SQL\n• Python\nAwards\nScholarship'
  assert.deepEqual(resumeFields(resume, {}).additions, {
    name: 'Zoë O’Neil',
    target: 'Developer',
    location: 'Perth',
    experience: 'Built tools',
    skills: 'JS, SQL\nPython',
  })
})

test('autofill protects edits and skips oversized fields without truncation', () => {
  assert.deepEqual(
    resumeFields('Alex Lee\nSkills: Rust\nExperience\n' + 'x'.repeat(5001), {
      name: 'Al',
      skills: '  ',
    }),
    { additions: { skills: 'Rust' }, skipped: ['experience'] },
  )
})

test('contact lines and job history do not establish preferences', () => {
  assert.deepEqual(
    resumeFields('me@example.com\nWork history\nDeveloper in Sydney', {}).additions,
    { experience: 'Developer in Sydney' },
  )
})
