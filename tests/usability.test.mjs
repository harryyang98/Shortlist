import test from 'node:test'
import assert from 'node:assert/strict'
import { blank, skillNames, hits } from '../client/rules.ts'
import { postingDraft } from '../client/posting.ts'
import { compareSkills, requirements } from '../client/skillDemand.ts'
test('profile copying keeps custom skills and normalizes common proficiency formats', () => {
  assert.deepEqual(
    skillNames(
      'JS (Advanced), React · Intermediate; C# - Beginner\n* SQL: Expert\nJavaScript, Figma',
    ),
    ['JavaScript', 'React', 'C#', 'SQL', 'Figma'],
  )
  assert.deepEqual(hits('Node.js React.js Vue.js'), ['React', 'Node.js', 'Vue'])
  assert.deepEqual(hits('JS, TS'), ['TypeScript', 'JavaScript'])
  assert.equal(requirements('Required: JS').get('JavaScript').level, 'Required')
  assert.equal(compareSkills([{ skill: 'JavaScript' }], '', 'js').priorities.length, 0)
})
test('pasted job headers work in either order and respect explicit fields', () => {
  for (const header of [
    'Example Labs\nJS Developer',
    'JS Developer at Example Labs',
    '**Company:** Example Labs\nJob Title – JS Developer',
    'Employer\nExample Labs\nPosition\nJS Developer',
  ]) {
    const job = postingDraft({ ...blank, jd: header + '\nApply at https://example.org/job/1.' })
    assert.equal(job.company, 'Example Labs')
    assert.equal(job.role, 'JS Developer')
    assert.equal(job.url, 'https://example.org/job/1')
    assert.deepEqual(postingDraft(job), job)
  }
})
