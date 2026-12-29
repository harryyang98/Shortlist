import test from 'node:test'
import assert from 'node:assert/strict'
import { matchesAction, changeDue } from '../client/actions.ts'
import { milestones } from '../client/outcomes.ts'
import { agenda, careerEvents, upcoming } from '../client/agenda.ts'
import { dailyMatches } from '../client/discovery.ts'
import { identity, personalize } from '../client/feedback.ts'
const today = '2026-03-05'
const row = {
  job: { stage: 'Applied' },
  submitted: '2026-02-26',
  history: [],
  rounds: [],
  tasks: [],
}
test('waiting filters and outcome drilldowns agree across a month boundary', () => {
  const interview = { ...row, rounds: [{ date: today, status: 'Scheduled' }] }
  const closed = { ...row, job: { stage: 'Closed' } }
  const unknown = { ...row, submitted: null }
  assert.equal(matchesAction(row, '7', today), true)
  assert.equal(matchesAction(row, '14', today), false)
  for (const x of [interview, closed, unknown]) assert.equal(matchesAction(x, '7', today), false)
  const { counts, total } = milestones([row, interview, closed, unknown], '', '', today)
  assert.equal(total, 3)
  assert.deepEqual(counts.get('Waiting 7+ days'), [row])
  assert.deepEqual(counts.get('Upcoming interview'), [interview])
})
test('completed rounds count once per application and exclude pre-submission activity', () => {
  const m = { kind: 'Final', date: today, status: 'Completed' }
  const a = { ...row, rounds: [m, m, { ...m, date: '2026-01-01', kind: 'Recruiter screen' }] }
  const { counts } = milestones([a, row], '2026-02-26', '2026-02-26', today)
  assert.deepEqual(counts.get('Multiple rounds completed'), [a])
  assert.deepEqual(counts.get('Final completed'), [a])
  assert.deepEqual(counts.get('Screen completed'), [])
})
test('overdue batches preserve notes, completed tasks, future and cancelled rounds', () => {
  const task = { due: '2026-03-04', done: false }
  const round = { ...task, notes: 'private', status: 'Completed' }
  const a = {
    ...row,
    tasks: [task, { ...task, due: today }, { ...task, done: true }],
    rounds: [round, { ...round, status: 'Cancelled' }, { ...round, due: '2026-04-01' }],
  }
  const p = changeDue(a, today, true, true)
  assert.deepEqual(
    p.tasks.map((t) => t.due),
    ['2026-03-06', today, task.due],
  )
  assert.equal(p.rounds[0].notes, 'private')
  assert.equal(p.rounds[0].due, '2026-03-06')
  assert.deepEqual(p.rounds.slice(1), a.rounds.slice(1))
  assert.equal(
    changeDue({ ...a, job: { stage: 'Rejected' } }, today, false, false).rounds[0].done,
    false,
  )
  assert.equal(changeDue(a, today, false, false).tasks[1].done, true)
  assert.equal(a.tasks[1].done, false)
})
test('pending offers and contacts remain visible past due with no application', () => {
  const offer = (decision) => JSON.stringify({ decision, replyBy: '2026-03-03' })
  const events = careerEvents({
    offers: { values: { a: offer('Accepted'), b: offer('Declined'), c: offer('Negotiating') } },
    companies: { values: { a: JSON.stringify({ contacts: [{ next: today }, {}] }) } },
  })
  assert.deepEqual(
    upcoming(agenda([], [], events), today).map((e) => e.route),
    ['offers', 'companies'],
  )
})
test('favorites cannot cross the daily match threshold', () => {
  const m = {
    listing: { opening: { url: 'https://example.org/job' }, first: today },
    score: 1,
    reasons: [],
    tracked: false,
  }
  const { ranked } = personalize([m], { [identity(m)]: 'favorite' })
  assert.equal(ranked[0].score, 1)
  assert.deepEqual(dailyMatches(ranked, today), [])
})
