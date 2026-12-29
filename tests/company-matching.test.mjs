import test from 'node:test'
import assert from 'node:assert/strict'
import { groupOpenings, postingKey, dayOf } from '../client/openingGroups.ts'
import { defaults, historyIndex, recommend, dailyMatches } from '../client/discovery.ts'

const today = '2026-11-14'
const listing = (source, id, options = {}) => ({
  source,
  first: today,
  seen: today,
  opening: {
    id,
    role: 'Backend Engineer',
    company: 'Sample',
    location: 'Canada',
    description:
      'Build reliable PostgreSQL and React services for private and public organizations across Canada.',
    url: 'https://example.org/' + id,
    ...options,
  },
})
test('canonical keys ignore tracking and keep unrelated hosts distinct', () => {
  assert.equal(
    postingKey('https://ca.linkedin.com/jobs/view/title-123/?trk=x'),
    postingKey('https://www.linkedin.com/jobs/view/123'),
  )
  assert.equal(
    postingKey('https://ca.indeed.com/viewjob?jk=ABC'),
    postingKey('https://indeed.com/viewjob?from=app&jk=ABC'),
  )
  assert.notEqual(
    postingKey('https://indeed.com.example.org/viewjob?jk=ABC'),
    postingKey('https://indeed.com/viewjob?jk=ABC'),
  )
  assert.equal(
    postingKey('https://jobs.lever.co/company/a/apply?tracking=1'),
    postingKey('https://jobs.lever.co/company/a'),
  )
  assert.equal(
    postingKey('https://boards.greenhouse.io/co/jobs/43?gh_src=1'),
    postingKey('https://job-boards.greenhouse.io/co/jobs/43'),
  )
})
test('exact cross-platform matches keep the employer link, aliases and oldest discovery date', () => {
  const manual = { ...listing('Indeed', 'a'), manualId: 'a', first: '2026-11-10' }
  const original = listing('Greenhouse:sample', 'b')
  const rows = groupOpenings([manual, original])
  assert.equal(rows.length, 1)
  assert.equal(rows[0].opening.url, original.opening.url)
  assert.equal(rows[0].first, manual.first)
  assert.equal(rows[0].others[0].manualId, 'a')
  const history = historyIndex([{ ...manual.opening }], '')
  assert.equal(recommend(rows[0], defaults, history, new Map()).tracked, true)
})
test('different requisitions, cities and short same-title postings stay separate', () => {
  assert.equal(
    groupOpenings([listing('Lever:x', '1'), listing('Lever:x', '2'), listing('Indeed', '3')])
      .length,
    3,
  )
  assert.equal(
    groupOpenings([listing('Lever:x', '1'), listing('Indeed', '2', { location: 'Montreal' })])
      .length,
    2,
  )
  assert.equal(
    groupOpenings([
      listing('Indeed', '1', { description: 'React' }),
      listing('Lever:x', '2', { description: 'React' }),
    ]).length,
    2,
  )
})
test('daily picks use calendar dates, omit held and stale jobs and cap the list', () => {
  const rows = Array.from({ length: 14 }, (_, i) =>
    recommend(listing('Lever:x', String(i)), defaults, historyIndex([], ''), new Map()),
  )
  const picks = dailyMatches(
    [
      { ...rows[0], tracked: true },
      { ...rows[1], until: '2026-11-21' },
      { ...rows[2], listing: { ...rows[2].listing, first: '2026-11-07' } },
      ...rows.slice(3),
    ],
    today,
  )
  assert.equal(picks.length, 10)
  assert.ok(picks.every((p) => Number(p.listing.opening.id) >= 3))
  assert.equal(dayOf(new Date(2026, 10, 14, 23, 59).toISOString()), today)
})
test('text-only leads respect the same company and title as a saved application', () => {
  const lead = listing('LinkedIn', 'a', { url: '' })
  assert.equal(
    recommend(lead, defaults, historyIndex([listing('Employer', 'b').opening], ''), new Map())
      .tracked,
    true,
  )
})

test('ambiguous cross-feed descriptions remain distinct in all permutations', () => {
  const a = listing('Greenhouse:x', '1'),
    b = listing('Lever:x', '2'),
    c = listing('Lever:x', '3')
  const expected = groupOpenings([a, b, c])
  assert.equal(expected.length, 3)
  for (const order of [
    [a, c, b],
    [b, a, c],
    [b, c, a],
    [c, a, b],
    [c, b, a],
  ])
    assert.deepEqual(groupOpenings(order), expected)
  assert.deepEqual(groupOpenings([a, b]), groupOpenings([b, a]))
})
