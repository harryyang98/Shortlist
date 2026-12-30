import test from 'node:test'
import assert from 'node:assert/strict'
import { chatReply, chatInput, mockChat } from './chat-fixture.mjs'
import { followUp } from '../client/followUp.ts'
import { searchPlan } from '../client/searchPlan.ts'
import { practiceTopics, practiceQuestions } from '../client/practiceQuestions.ts'
import { defaults } from '../client/aiPreferences.ts'
import { analysisTask } from '../local-ai/analysis.ts'

const today = '2026-12-29'
const row = {
  id: 'test',
  job: { stage: 'Applied', role: 'Data Engineer', company: 'Northwind' },
  submitted: '2026-12-22',
  rounds: [],
  history: [],
}
test('initial check-in waits a week, respects contacts and avoids duplicate reminders', () => {
  assert.equal(followUp(row, '2026-12-28'), undefined)
  assert.match(followUp(row, today).body, /Data Engineer.*Northwind.*2026-12-22/)
  for (const kind of ['Sent', 'Call', 'Reply', 'Receipt']) {
    const draft = followUp({ ...row, communications: [{ kind, day: '2026-12-23' }] }, today)
    assert.equal(!!draft, kind === 'Receipt')
  }
  assert.equal(
    followUp({ ...row, tasks: [{ done: false, title: 'Follow up with Northwind' }] }, today),
    undefined,
  )
  for (const stage of ['Rejected', 'Closed', 'Saved', 'Offer'])
    assert.equal(followUp({ ...row, job: { ...row.job, stage } }, today), undefined)
})
test('interviews change timing and override application check-ins', () => {
  const round = { date: '2026-12-28', status: 'Completed', meeting: { interviewer: 'Alex' } }
  const app = { ...row, rounds: [round] }
  assert.match(followUp(app, today).body, /Hello Alex,\n\nThank you/)
  assert.equal(followUp(app, '2027-01-01'), undefined)
  assert.match(followUp(app, '2027-01-04').title, /Check in/)
  for (const extra of [{ done: true }, { due: '2027-01-02' }])
    assert.equal(followUp({ ...app, rounds: [{ ...round, ...extra }] }, today), undefined)
  assert.equal(
    followUp({ ...app, rounds: [round, { status: 'Scheduled', date: '2027-01-03' }] }, today),
    undefined,
  )
})
test('weekly comparison is disjoint, shows current deadlines and respects small samples', () => {
  const a = { ...row, submitted: '2026-12-23' }
  const saved = {
    ...row,
    submitted: null,
    job: { ...row.job, stage: 'Saved' },
    deadline: '2027-01-04',
  }
  const plan = searchPlan([row, a, saved, { ...saved, deadline: '2027-01-05' }], today)
  assert.equal(plan.current.recent, 1)
  assert.equal(plan.previous.recent, 1)
  assert.deepEqual(
    plan.actions.map((a) => a.event.index),
    [2],
  )
  const mature = Array.from({ length: 10 }, (_, i) => ({
    ...row,
    id: String(i),
    submitted: '2026-11-30',
    channel: i < 5 ? 'Direct' : 'Referral',
    history: i < 5 ? [] : [{ stage: 'Interview', at: '2026-12-05' }],
  }))
  assert.match(searchPlan(mature, today).insight, /Referral.*5 of 5.*0 of 5.*Direct/)
  assert.doesNotMatch(searchPlan(mature.slice(1), today).insight, /5 of 5/)
})
test('interview practice prioritizes required excerpts and sends only the selected text and round', async (t) => {
  const passage = 'Required: Build Python pipelines.'
  assert.equal(practiceTopics('Other benefits.\n' + passage)[0], passage)
  assert.throws(() => analysisTask({ interview: 'Coding', passage: 'x'.repeat(901) }))
  const settings = {
    ...defaults,
    engine: 'llama',
    model: 'chat',
    instructions: 'Private information',
  }
  let response = {
    question: 'Which inputs can fail?',
    followUp: 'How would you test this?',
    guidance: 'Give an example.',
  }
  mockChat(t, async (url, options) => {
    assert.equal(url, 'http://127.0.0.1:8080/v1/chat/completions')
    assert.deepEqual(chatInput(options), { interview: 'Coding', passage })
    return chatReply(response)
  })
  const get = () => practiceQuestions('Coding', passage, settings, new AbortController().signal)
  assert.deepEqual(await get(), response)
  response = { ...response, question: response.followUp }
  await assert.rejects(get, /Repeated/)
  response = {}
  await assert.rejects(get, /Incomplete/)
  await assert.rejects(
    practiceQuestions('Coding', passage, defaults, new AbortController().signal),
    /local model/,
  )
})
