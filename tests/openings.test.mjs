import test from 'node:test'
import assert from 'node:assert/strict'
import { evaluateJob, readFit } from '../client/jobFit.ts'
import { chatReply, mockChat } from './chat-fixture.mjs'
test('ranking bounds both explanations and checks experience claims against candidate evidence', async (t) => {
  mockChat(t, (_, init) => {
    const fields = JSON.parse(init.body).response_format.json_schema.schema.properties
    assert.equal(fields.reason.maxLength, 180)
    assert.equal(fields.gap.maxLength, 140)
    return chatReply({
      experience: 10,
      skills: 10,
      seniority: 10,
      direction: 10,
      industry: 10,
      reason: 'The candidate has 8 years of experience.',
      gap: 'Check scope.',
    })
  })
  const result = await evaluateJob(
    JSON.stringify({
      candidate: { experience: '3 years building APIs' },
      posting: { description: '8 years required' },
    }),
    { engine: 'llama', port: 8080, model: 'test' },
    new AbortController().signal,
  )
  assert.equal(result.strong, false)
  assert.doesNotMatch(result.reason, /8 years/)
})
import {
  dailyMatches,
  defaults,
  alertTypes,
  historyIndex,
  recommend,
  refreshReport,
  reminders,
} from '../client/discovery.ts'
const today = '2026-12-29'
const listing = {
  source: 'Employer',
  first: today,
  opening: {
    company: 'Example',
    role: 'Backend Engineer',
    location: 'Canada',
    mode: 'Hybrid',
    description: 'PostgreSQL and React',
    url: 'https://example.com/job',
    max: 112000,
    period: 'yearly',
    currency: 'CAD',
    expires: '2027-01-02',
  },
}
test('job refresh distinguishes cached, new and failed sources and excludes manual imports', () => {
  const feed = { source: 'Employer', state: 'Ready', last: today, next: '2026-12-30' }
  const before = { sources: ['Employer'], feeds: [feed], jobs: [listing] }
  assert.match(refreshReport(before, before, false), /cached jobs.*No new listings.*Next check/)
  const after = {
    ...before,
    feeds: [{ ...feed, last: '2026-12-29T12:00:00Z' }],
    jobs: [listing, { ...listing, opening: { id: '2' } }, { manualId: '3', opening: { id: '3' } }],
  }
  assert.match(refreshReport(before, after, false), /Sources updated.*1 new listing\./)
  after.feeds[0].state = 'Retry scheduled'
  assert.match(refreshReport(before, after, false), /sources failed/)
  assert.match(refreshReport(before, after, true), /Still waiting/)
})
const rank = (p = defaults, jobs = [], dates = new Map()) =>
  recommend(listing, p, historyIndex(jobs, 'React'), dates)
test('AI picks prioritize fit and reject level mismatches even with perfect keyword overlap', () => {
  const evidence = {
    experience: 10,
    skills: 10,
    direction: 10,
    industry: 10,
    seniority: 10,
    reason: 'Experience building APIs matches the role.',
    gap: 'Check leadership scope.',
  }
  const lead = {
    ...rank(),
    job: { ...rank().job, role: 'Data Platform Enablement Lead' },
    fit: readFit({ ...evidence, seniority: 4 }),
  }
  assert.equal(lead.fit.score, 85)
  const strong = {
    ...rank(),
    score: 0,
    listing: { ...listing, first: '2026-12-28' },
    fit: readFit(evidence),
  }
  const newer = { ...rank(), fit: readFit({ ...evidence, experience: 8 }) }
  assert.deepEqual(dailyMatches([lead, newer, strong, { ...rank(), fit: null }], today), [
    strong,
    newer,
  ])
  for (const flag of ['reviewRequired', 'excluded', 'tracked', 'until'])
    assert.deepEqual(dailyMatches([{ ...strong, [flag]: true }], today), [])
  assert.equal(readFit({ ...evidence, direction: 4 }).strong, false)
  assert.throws(() => readFit({ ...evidence, gap: '' }))
  assert.throws(() => readFit({ ...evidence, skills: 11 }))
})
test('ranking separates leads from tracked applications and checks distinct currencies', () => {
  const result = rank({ ...defaults, cad: '100000' })
  assert.equal(result.job.stage, 'Saved')
  assert.equal(result.tracked, false)
  assert.ok(result.reasons.includes('Resume · React'))
  assert.ok(result.reasons.includes('Range reaches target'))
  assert.equal(
    rank(defaults, [{ ...result.job, url: result.job.url + '?utm_source=test' }]).tracked,
    true,
  )
  assert.equal(rank(defaults, [{ ...result.job, url: '' }]).tracked, true)
  assert.equal(
    recommend(
      { ...listing, opening: { ...listing.opening, currency: 'USD' } },
      { ...defaults, cad: '100000' },
      historyIndex([], ''),
      new Map(),
    ).score,
    7,
  )
})
test('cooldowns, tracked roles and opt-out suppress match notifications', () => {
  const p = { ...defaults, alerts: ['New matches'] }
  assert.deepEqual(reminders([], [rank()], defaults, today), [])
  assert.equal(reminders([], [rank()], p, today).length, 1)
  assert.deepEqual(
    reminders(
      [],
      [rank(defaults, [], new Map([['example', '2027-01-01']])), rank(defaults, [rank().job])],
      p,
      today,
    ),
    [],
  )
})
test('in-app digest and deadlines span year boundaries and skip cancelled interviews', () => {
  const items = [
    {
      job: { company: 'Example', role: 'Engineer', stage: 'Rejected', until: today },
      rounds: [
        { date: '2027-01-01', status: 'Scheduled', due: today },
        { date: today, status: 'Cancelled', due: today },
      ],
    },
  ]
  const notes = reminders(
    items,
    [rank()],
    { ...defaults, alerts: alertTypes, digest: 'Weekly' },
    today,
  )
  assert.equal(notes.length, 4)
  assert.match(notes[0], /Weekly summary · 1/)
  for (const kind of alertTypes.filter((x) => !['Interviews', 'Follow-ups'].includes(x)))
    assert.ok(notes.some((n) => n.startsWith(kind)))
})

test('cooldown notifications use effective company and role dates once', () => {
  const row = (until, roleOnly = false, role = 'Developer') => ({
    job: { company: 'Example', stage: 'Closed', role, until },
    rounds: [],
    roleOnly,
  })
  const notes = (...rows) => reminders(rows, [], { ...defaults, alerts: ['Cooldowns'] }, today)
  const active = row(today)
  active.job.stage = 'Interview'
  assert.deepEqual(notes(active), [])
  assert.deepEqual(notes(row(today), row('2027-02-01'), row(today, true)), [])
  assert.deepEqual(notes(row(today, true), row(today, true)), [
    'Cooldowns · Example · Developer · eligible since ' + today,
  ])
  assert.deepEqual(notes(row(today), row(today), row('2026-12-27', true)), [
    'Cooldowns · Example · eligible since ' + today,
  ])
  assert.match(notes(row(today), row('2027-02-01', true))[0], /role restrictions remain/)
})

test('required skill evidence is weighted once, and scoring is auditable', () => {
  const row = {
    ...listing,
    opening: { ...listing.opening, description: 'Required: React and SQL.\nPreferred: AWS' },
  }
  const m = recommend(row, defaults, historyIndex([], 'React AWS'), new Map(), today)
  assert.equal(
    m.score,
    m.factors.reduce((n, f) => n + f.points, 0),
  )
  assert.ok(m.reasons.includes('Required skills on resume · React'))
  assert.ok(m.reasons.includes('Resume · AWS'))
  assert.ok(m.warnings.includes('Check resume evidence · SQL'))
  assert.equal(rank({ ...defaults, roles: 'End' }).reasons.includes('Target role'), false)
})
test('expired openings and possible reposts stay out of picks and alerts', () => {
  const prefs = { ...defaults, alerts: ['New matches'] }
  const description = 'Build and maintain PostgreSQL systems for our shipping team. '.repeat(3)
  const row = { ...listing, opening: { ...listing.opening, description } }
  const m = recommend(
    row,
    prefs,
    historyIndex([{ ...rank().job, url: 'https://example.com/old', jd: description }], ''),
    new Map(),
    today,
  )
  assert.equal(m.possibleCopy, 0)
  assert.equal(m.tracked, false)
  const expired = recommend(
    { ...listing, opening: { ...listing.opening, expires: '2026-12-28' } },
    prefs,
    historyIndex([], ''),
    new Map(),
    today,
  )
  assert.equal(expired.expired, true)
  assert.deepEqual(dailyMatches([m, expired], today), [])
  assert.deepEqual(reminders([], [m, expired], prefs, today), [])
  assert.equal(dailyMatches([rank()], today).length, 1)
})
