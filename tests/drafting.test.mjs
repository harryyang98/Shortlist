import test from 'node:test'
import assert from 'node:assert/strict'
import { compose } from '../client/drafting.ts'
const job = { role: 'Developer', company: 'Example', jd: 'React, Docker and Java' }
test('local drafts prioritize supplied evidence and never copy missing job skills', () => {
  const result = compose({ experience: 'Built reports\nUsed React' }, job, false, '')
  assert.ok(result.indexOf('Used React') < result.indexOf('Built reports'))
  assert.doesNotMatch(result, /Docker|Java/)
  assert.equal(compose({}, job, true, ''), '')
})
test('tailoring preserves original text and addresses the selected employer', () => {
  const result = compose({}, job, true, 'Existing letter')
  assert.ok(result.endsWith('Existing letter'))
  assert.match(result, /Developer position at Example/)
})

test('tailoring keeps the resume heading and adds only relevant profile evidence', () => {
  const original = 'Taylor Reed\ntaylor@example.org\nS U M M A R Y\nBuilt reporting tools.'
  const draft = compose({ experience: 'Used React\nUnrelated experience' }, job, false, original)
  assert.ok(draft.startsWith('Taylor Reed\ntaylor@example.org\nS U M M A R Y'))
  assert.match(draft, /Used React/)
  assert.doesNotMatch(draft, /Unrelated experience/)
  assert.doesNotMatch(draft, /Target role|Example/)
  assert.match(draft, /Selected achievements/)
})

test('resume tailoring prioritizes supplied skills and bullets without leaking the employer', () => {
  const body =
    'Alex Demo\nSkills\nTools: AWS (S3, Athena), Java, React\nExperience\nStudio 2020 – Present\n• Led research.\n• Built React tools.\n\nEducation\nDegree'
  const profile = {
    name: 'Different name',
    location: 'Boston',
    skills: 'React, Docker, SQL',
    experience: 'Built React tools.\nLed design.',
  }
  const result = compose(profile, job, false, body)
  assert.match(result, /Tools: Java, React, AWS \(S3, Athena\)/)
  assert.match(result, /Additional skills\nDocker\n/)
  assert.match(result, /• Built React tools\.\n• Led research\./)
  assert.doesNotMatch(result, /Example|Boston|Different name|SQL|Led design/)
  assert.equal(compose(profile, job, false, result), result)
})
test('manual profile selection includes an achievement without a keyword match', () => {
  const profile = { name: 'Alex', experience: 'Reduced latency by 20%.\nBuilt React apps.' }
  const result = compose(profile, job, false, 'Summary\nDeveloper', ['Reduced latency by 20%.'])
  assert.match(result, /^Alex\n/)
  assert.match(result, /Reduced latency by 20%/)
  assert.doesNotMatch(result, /React/)
  assert.equal(compose({}, job, false, 'Original'), 'Original')
})
