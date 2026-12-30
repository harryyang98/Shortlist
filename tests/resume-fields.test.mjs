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

test('PDF headers, summary roles and nested skill categories fill all five fields', () => {
  const text = `Jordan (Jo) Lee
Calgary, AB | jo@example.com | (555) 555-5555
SUMMARY
Software development engineer with 5+ years in infrastructure.
TECHNICAL SKILLS
Languages:   C/C++, C#, Python
Cloud & tools:   AWS (EC2, S3), Git
PROFESSIONAL EXPERIENCE
Delivered new features
EDUCATION
Example University`
  assert.deepEqual(resumeFields(text, {}).additions, {
    name: 'Jordan (Jo) Lee',
    location: 'Calgary, AB',
    target: 'Software development engineer',
    skills: 'C/C++, C#, Python\nAWS, EC2, S3, Git',
    experience: 'Delivered new features',
  })
  assert.deepEqual(Object.keys(resumeFields(text, { experience: 'Edited' }).additions).sort(), [
    'location',
    'name',
    'skills',
    'target',
  ])
})

test('explicit preferences override contact and summary suggestions', () => {
  const text =
    'Jo Lee\nCalgary, AB | jo@example.com\nPreferred location: Remote\nTarget role: Designer\nSummary\nSoftware engineer with experience\nSkills\nReact: advanced\nLanguages\nEnglish'
  assert.deepEqual(resumeFields(text, {}).additions, {
    name: 'Jo Lee',
    location: 'Remote',
    target: 'Designer',
    skills: 'React: advanced',
  })
})
