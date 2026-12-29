import { trends } from '../client/skillDemand.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import { compareSkills, demand, requirements, practice } from '../client/skillDemand.ts'
import { groupOpenings } from '../client/openingGroups.ts'
const today = '2026-03-05'
function listing(id, description, patch = {}) {
  return {
    source: 'Example',
    first: today,
    opening: {
      id,
      description,
      published: today,
      company: 'Example ' + id,
      role: 'Backend engineer',
      location: 'Canada',
      url: 'https://example.org/jobs/' + id,
      ...patch,
    },
  }
}
const report = (rows, source = 'published', title = '', location = '') =>
  demand(groupOpenings(rows), [], today, source, 7, title, location)
test('publication and first-seen windows are distinct, deduplicated and inclusive', () => {
  const original = listing('1', 'React React', { published: '2026-02-27' })
  const rows = [
    original,
    original,
    listing('2', 'AWS', { published: '2026-02-26' }),
    listing('3', 'Docker', { dateUnknown: true }),
    listing('4', 'Vue', { expires: '2026-03-04' }),
    listing('5', 'Linux', { published: '2026-03-06' }),
    listing('6', ' '),
    listing('7', 'A general description'),
  ]
  const published = report(rows)
  assert.equal(published.from, '2026-02-27')
  assert.equal(published.total, 2)
  assert.equal(published.missingDate, 1)
  assert.equal(published.missingText, 1)
  assert.deepEqual(
    published.rows.map((x) => [x.skill, x.count]),
    [['React', 1]],
  )
  assert.equal(report(rows, 'seen').total, 5)
  assert.equal(report(rows, 'published', 'Data, backend', 'canada').total, 2)
  assert.equal(report(rows, 'published', 'Frontend').total, 0)
  assert.equal(report(rows, 'published', '', 'US').total, 0)
})
test('copied positions fall back to a dated alias without inflating counts', () => {
  const row = listing('1', 'Required: PostgreSQL', { dateUnknown: true })
  const alias = { ...listing('1', 'SQL'), source: 'Other' }
  assert.equal(report([row, alias]).total, 1)
  assert.equal(report([row, alias]).rows[0].count, 1)
  assert.equal(report([{ ...alias, manualId: 'm' }]).total, 0)
})
test('classification keeps the strongest evidence per skill and distinguishes required and preferred', () => {
  const result = requirements(
    'Preferred: Docker. Required: Docker and K8s. Nice to have: AWS.\nRequirements:\nReact\nPreferred:\nAzure\nRust is not required.',
  )
  assert.equal(result.get('Docker').level, 'Required')
  assert.equal(result.get('Kubernetes').level, 'Required')
  assert.equal(result.get('AWS').level, 'Preferred')
  assert.equal(result.get('React').level, 'Required')
  assert.equal(result.get('Azure').level, 'Preferred')
  assert.equal(result.has('Rust'), false)
})
test('next steps favor explicit gaps and distinguish declared skills from resume evidence', () => {
  const { rows } = report([
    listing(1, 'Required: Docker and PostgreSQL. Preferred: React.'),
    listing(2, 'Preferred: React. Required: Python.'),
  ])
  assert.equal(rows[0].skill, 'React')
  const match = compareSkills(rows, 'Worked with PostgreSQL', 'Python')
  assert.deepEqual(
    match.priorities.map((r) => r.skill),
    ['Docker', 'React'],
  )
  assert.ok(match.declared.has('Python') && !match.evidence.has('Python'))
  assert.ok(match.evidence.has('PostgreSQL') && !match.evidence.has('SQL'))
  assert.match(practice(match.priorities[0].skill), /Compose/)
  assert.equal(compareSkills(rows, '', '').hasProfile, false)
  assert.equal(compareSkills(rows, 'Docker React PostgreSQL Python', '').priorities.length, 0)
})
test('saved descriptions have no fabricated posting date', () => {
  const jobs = [{ company: 'A', role: 'Developer', jd: 'Required: C# .NET' }]
  assert.equal(demand([], jobs, today, 'published', 30, '', '').total, 0)
  const board = demand([], jobs, today, 'board', 30, '', '')
  assert.equal(board.total, 1)
  assert.equal(board.rows[0].examples[0].date, '')
})

test('explicit skill names can match aliases without interpreting the verb go', () => {
  const { rows } = report([listing(1, 'Required: Golang and K8s.')])
  assert.equal(compareSkills(rows, '', 'Go，Kubernetes').priorities.length, 0)
  assert.equal(compareSkills(rows, 'Ready to go', '').covered.length, 0)
})

test('demand trends compare proportions and suppress missing samples', () => {
  const sample = { total: 4, rows: [{ skill: 'React', count: 2 }] }
  assert.deepEqual(trends(sample, { total: 0, rows: [] }), [])
  assert.equal(trends(sample, { ...sample, total: 8 })[0].points, 25)
})
