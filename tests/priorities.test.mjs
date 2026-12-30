import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chatReply, chatInput, mockChat } from './chat-fixture.mjs'
import { fit, compareFit } from '../client/fit.ts'
import { researchQueries, peopleIn, directEvidence, sourceUrl } from '../client/research.ts'
import { dailyMatches, defaults, recommend, historyIndex } from '../client/discovery.ts'
import { adapt } from '../client/signals.ts'
import { identity, personalize } from '../client/feedback.ts'
import { priorityPlan } from '../client/priorities.ts'
import { passages, rewrite, reviewText, constrainedBullet } from '../client/resumeReview.ts'
import { defaults as settings } from '../client/aiPreferences.ts'
const today = '2027-03-03'
const posting = 'Required: Python and SQL.\nPreferred: Docker.\nBuild Python pipelines.'
const body = 'Alex\nExperience\n- Built Python pipelines.\n- Developed SQL reports.'
const job = {
  company: 'West Branch',
  role: 'Backend Engineer',
  stage: 'Saved',
  jd: posting,
  url: '',
  until: '',
  notes: '',
}
const row = { job, id: '1', rounds: [], history: [], submitted: null, rejected: null }
test('a clipped feed ending and pay disclaimer are not missing responsibilities', () => {
  const ending = 'Build data pipelines. The pay range includes bonuses. You’ll hav'
  const excerpt = ending.padStart(6000, ' ')
  const report = fit(excerpt, body)
  assert.deepEqual(
    report.duties.map((d) => d.quote),
    ['Build data pipelines.'],
  )
  assert.equal(report.incomplete, true)
  assert.equal(fit('You’ll manage production incidents', body).duties.length, 1)
})
test('evidence assessment separates optional skills, missing terms and actual duties', () => {
  const view = fit(posting, body)
  assert.deepEqual(view.required.map((s) => s.skill).sort(), ['Python', 'SQL'])
  assert.equal(view.other[0].level, 'Preferred')
  assert.equal(view.missing.length, 0)
  assert.match(fit(posting, 'No experience with Python').advice, /Check required/)
  assert.match(fit('', body).advice, /Read the full/)
  const delta = compareFit(posting, body, body.replace('SQL', 'Excel'))
  assert.ok(delta.lost.includes('SQL'))
  assert.ok(compareFit(posting, body.replace('SQL', 'Excel'), body).gained.includes('SQL'))
})
test('single-bullet rewrite isolates one passage even outside the top six', async (t) => {
  const full =
    body + Array.from({ length: 8 }, (_, i) => '\n- Maintained service ' + i + '.').join('')
  const target = passages(full, posting, [], undefined, true).at(-1)
  let calls = 0
  mockChat(t, async (url, init) => {
    calls++
    const data = chatInput(init)
    assert.deepEqual(data.passages, { bullet1: target.original })
    assert.ok(
      !init.body.includes('private example') && !init.body.includes('Developed SQL reports'),
    )
    return chatReply({ bullet1: 'Maintained the service 7.' })
  })
  const [p] = await rewrite(
    full,
    job.role,
    posting,
    ['private example'],
    new AbortController().signal,
    { ...settings, engine: 'llama', model: 'chat' },
    [],
    undefined,
    target.start,
  )
  assert.equal(calls, 1)
  assert.equal(constrainedBullet(p), true)
  assert.equal(constrainedBullet({ ...p, text: 'Maintained the service 70.' }), false)
  assert.equal(
    reviewText(full, [{ ...p, decision: 'accepted' }]),
    full.replace(target.original, p.text),
  )
})
test('manager evidence distinguishes recruiters, reporting lines and explicit identification', () => {
  const leads = peopleIn(
    'Recruiter: Taylor Example.\nReports to Morgan Sample.\nHiring manager: Casey Fiction.',
  )
  assert.deepEqual(
    leads.map((l) => l.name),
    ['Taylor Example', 'Morgan Sample', 'Casey Fiction'],
  )
  assert.equal(leads[0].category, 'Recruiter')
  assert.equal(directEvidence(leads[1].quote, leads[1].name), false)
  assert.equal(directEvidence(leads[2].quote, leads[2].name), true)
  assert.equal(
    directEvidence('Recruiter Alex North works with hiring manager Casey Fiction', 'Alex North'),
    false,
  )
  assert.equal(peopleIn('Casey Fiction is the hiring manager')[0].name, 'Casey Fiction')
  assert.equal(
    directEvidence('Casey Fiction is the hiring manager for this role', 'Casey Fiction'),
    true,
  )
  assert.equal(directEvidence('Former hiring manager Casey Fiction', 'Casey Fiction'), false)
  assert.equal(peopleIn('Reports to Director of Engineering').length, 0)
  assert.equal(sourceUrl('javascript:alert(1)'), '')
  assert.equal(sourceUrl('https://person:secret@example.org'), '')
  assert.equal(sourceUrl('https://example.org/team'), 'https://example.org/team')
  assert.ok(researchQueries(job.company, job.role, 'Payment tools')[0][1].includes('Payment tools'))
})
const make = (id, description) =>
  recommend(
    {
      source: 'demo',
      first: today,
      seen: today,
      opening: {
        id,
        company: id,
        role: job.role,
        description,
        url: '',
        mode: '',
        location: '',
        expires: null,
      },
    },
    defaults,
    historyIndex([], ''),
    new Map(),
    today,
  )
test('activity reorders without overriding base eligibility or counting the candidate itself', () => {
  const a = make('A', 'Java'),
    b = make('B', 'Python and SQL')
  const one = [{ ...row, job: { ...job, role: 'Data Scientist', stage: 'Interview' } }]
  const ranked = personalize(adapt([a, b], one, {}, 'Standard'), {}).ranked
  assert.equal(ranked[0].job.company, 'B')
  assert.equal(ranked[0].adjustment, 3)
  assert.equal(adapt([a, b], one, {}, 'Light')[1].adjustment, 1)
  assert.equal(adapt([b], one, {}, 'Off')[0].adjustment, 0)
  assert.equal(adapt([b], [], { [identity(b)]: 'favorite' }, 'Standard')[0].adjustment, 0)
  assert.ok(adapt([a, b], [], { [identity(b)]: 'hidden' }, 'Standard')[0].adjustment < 0)
  assert.deepEqual(dailyMatches(adapt([{ ...b, score: 4 }], one, {}, 'Standard'), today), [])
  assert.equal(adapt([{ ...b, excluded: true }], one, {}, 'Standard')[0].adjustment, 0)
})
test('daily priorities keep ready jobs unique and preserve interview and offer links', () => {
  const prepared = {
    ...row,
    resumeId: 'r',
    readiness: { evidence: true, resume: true, letter: 'skipped', export: 'done' },
    deadline: today,
  }
  const events = [
    { index: 0, kind: 'Deadline', day: today },
    { index: 1, kind: 'Interview', round: 0, day: today, title: 'Coding' },
    { index: -1, kind: 'Offer', route: 'offers', recordId: 'o', day: today, title: 'Decide' },
  ]
  const result = priorityPlan(
    [prepared, { ...row, job: { ...job, stage: 'Interview' } }],
    events,
    [],
    today,
  )
  assert.equal(result.ready, 1)
  assert.equal(result.plan[0].event.recordId, 'o')
  assert.equal(result.plan[1].event.practice, true)
  assert.equal(result.plan.filter((p) => p.prepared).length, 1)
  assert.equal(priorityPlan([{ ...prepared, deadline: '2027-03-02' }], [], [], today).ready, 0)
})
