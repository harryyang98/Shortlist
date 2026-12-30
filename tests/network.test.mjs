import test from 'node:test'
import assert from 'node:assert/strict'
import { candidates, marketSignals, strategy, boardFromUrl, outreach } from '../client/network.ts'
import { careerEvents } from '../client/agenda.ts'
const today = '2026-12-20'
const job = { company: 'Cedar', role: 'Engineer', stage: 'Saved', jd: 'Write code' }
const row = { id: '1', job }
test('rank role evidence, deduplicate citations and reject unrelated sources', () => {
  const hit = {
    title: 'Cedar Engineer',
    text: 'Hiring manager: Jordan Example.',
    url: 'https://example.org/job',
  }
  const leads = candidates(
    [
      hit,
      hit,
      { ...hit, title: 'Cedar', text: 'Recruiter: Lee Fiction.' },
      { ...hit, title: 'Other', text: 'Recruiter: Jane Doe.' },
      { ...hit, url: 'javascript:bad' },
    ],
    'Cedar',
    'Engineer',
  )
  assert.deepEqual(
    leads.map((l) => l.name),
    ['Jordan Example', 'Lee Fiction'],
  )
  assert.equal(leads[0].sources.length, 1)
})
test('use only selected evidence in outreach and omit unsafe URLs', () => {
  const draft = outreach(
    'Referral request',
    'Sam Example',
    'Cedar',
    'Engineer',
    'Kim',
    'Built a tool',
    'javascript:bad',
  )
  assert.match(draft, /Hi Sam,[\s\S]*referring[\s\S]*Built a tool[\s\S]*Kim/)
  assert.ok(!draft.includes('javascript'))
})
test('strategy accounts for gaps, timing, contact restrictions and prior referrals', () => {
  const advice = (patch = {}, gaps = 0, threads = []) =>
    strategy({ ...row, ...patch }, today, gaps, ['Lee'], [], threads).title
  assert.match(advice(), /referral from Lee/)
  assert.match(advice({}, 1), /resume/)
  assert.match(advice({ deadline: today }), /today/)
  assert.match(advice({ job: { ...job, stage: 'Interview' } }), /round/)
  const thread = {
    applicationId: '2',
    name: 'Lee',
    company: 'Cedar',
    next: null,
    history: [{ stage: 'Do not contact' }],
  }
  assert.doesNotMatch(advice({}, 0, [thread]), /Lee/)
  const pending = {
    ...thread,
    applicationId: '1',
    next: today,
    history: [{ stage: 'Referral requested' }],
  }
  assert.match(advice({}, 0, [pending]), /pending/)
  assert.equal(
    careerEvents({ network: { values: { abc: JSON.stringify(pending) } } })[0].recordId,
    'network-abc',
  )
})
test('board recognition uses exact hosts and excludes manual and expired postings from hiring signals', () => {
  assert.deepEqual(boardFromUrl('https://jobs.eu.lever.co/cedar/123'), {
    provider: 'Lever EU',
    board: 'cedar',
  })
  assert.equal(boardFromUrl('https://jobs.lever.co.example.org/cedar'), undefined)
  const opening = { company: 'Cedar', published: today }
  const signals = marketSignals(
    [
      { opening },
      { opening, manualId: 'x' },
      { opening: { ...opening, expires: '2026-12-19' } },
      { opening: { ...opening, published: '2026-12-13' } },
    ],
    today,
    [{ category: 'Recent news', company: 'Cedar', checked: today, quote: 'New office' }],
  )
  assert.deepEqual(
    signals.map((c) => [c.recent, c.previous, c.stories.length]),
    [[1, 1, 1]],
  )
})
