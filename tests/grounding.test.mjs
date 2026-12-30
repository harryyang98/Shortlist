import test from 'node:test'
import assert from 'node:assert/strict'
import { originalQuestion, oneLine, answerKey, trackAnswers } from '../client/answers.ts'
import { ground, questions, suggestedExperience } from '../client/grounding.ts'
import { letterResult } from '../client/coverLetterAI.ts'

const job = {
  company: 'Example',
  role: 'Engineer',
  jd: 'Optimize PostgreSQL queries. Manage Kafka clusters.',
}
const resume = 'Alex\nExperience\n• Optimized PostgreSQL queries and reduced latency by 30%.'
const raw = {
  key: 'paragraph2',
  text: 'I optimized PostgreSQL and increased customer revenue by 75%.',
  original: '',
  decision: 'pending',
}

test('fabricated outcomes and metrics never enter the proposed paragraph', () => {
  const items = ground([raw], job, resume, [], [], true, true, [])
  assert.equal(items[0].text, 'I optimized PostgreSQL queries and reduced latency by 30%.')
  assert.doesNotMatch(
    letterResult(
      '',
      items.map((i) => ({ ...i, decision: 'accepted' })),
      'Alex',
    ),
    /75|revenue/,
  )
})
test('posting and previous letter are not applicant evidence', () => {
  const [item] = ground(
    [{ ...raw, original: 'I managed Kafka clusters.' }],
    job,
    '',
    [],
    [],
    true,
    false,
    [],
  )
  assert.equal(item.text, '')
  assert.match(item.question, /personally/)
  assert.ok(questions(job.jd, resume, []).includes('Manage Kafka clusters.'))
})
test('an explicit answer can supply missing evidence for this draft', () => {
  const [item] = ground(
    [raw],
    job,
    resume,
    [],
    [{ topic: 'Kafka', answer: 'I monitored Kafka alerts.' }],
    true,
    true,
    [],
  )
  assert.equal(item.text, 'I monitored Kafka alerts.')
  assert.match(item.fact.label, /Your answer/)
})
test('a bullet cannot borrow facts from a different role, the posting or Profile', () => {
  const [item] = ground(
    [{ ...raw, key: 'bullet1', original: 'I supported the service.' }],
    job,
    resume,
    ['Managed Kafka clusters.'],
    [],
    false,
    false,
    [],
  )
  assert.equal(item.text, 'Supported the service.')
  assert.doesNotMatch(item.text, /Kafka|PostgreSQL|75%/)
})
test('preserve the original question and merge usage by application and document type', () => {
  const question = originalQuestion('Manage Kafka clusters.')
  const answer = oneLine(' I managed\nKafka clusters. ')
  const records = { a: JSON.stringify({ question, answer, uses: {} }) }
  assert.equal(answerKey(answer), answerKey('• i managed kafka clusters'))
  assert.equal(trackAnswers(records, 'job1', false, []), undefined)
  const first = trackAnswers(records, 'job1', false, [answer])
  assert.equal(trackAnswers(first, 'job1', false, [answer]), undefined)
  const second = trackAnswers(first, 'job1', true, [answer])
  const last = JSON.parse(trackAnswers(second, 'job2', true, [answer]).a)
  assert.deepEqual(last.uses, { job1: 'both', job2: 'letter' })
  assert.equal(last.question, question)
  assert.match(question, /Manage Kafka clusters/)
  assert.match(question, /personally/)
})
test('reuse matching experience on another application but ask again if excluded', () => {
  const entry = 'I managed Kafka clusters.'
  const selected = suggestedExperience(job.jd, resume, [entry])
  assert.deepEqual(selected, [entry])
  assert.ok(!questions(job.jd, resume, selected).includes('Manage Kafka clusters.'))
  assert.ok(questions(job.jd, resume, []).includes('Manage Kafka clusters.'))
  const findings = [{ quote: 'Run the streaming platform', profile: entry, label: 'Missing' }]
  assert.deepEqual(suggestedExperience('', resume, [entry], findings), [entry])
  assert.deepEqual(questions('', resume, [entry], findings), [])
})
test('a direct saved answer outranks unrelated wording from the model', () => {
  const answer = 'I managed Kafka clusters for the data team.'
  const [item] = ground(
    [raw],
    { ...job, jd: 'Manage Kafka clusters.' },
    resume,
    [answer],
    [],
    true,
    true,
    [],
  )
  assert.equal(item.fact.quote, answer)
})

test('model phrasing and unrelated answers cannot supply missing posting evidence', () => {
  const [p] = ground(
    [raw],
    { ...job, jd: 'Maintain Kafka clusters.' },
    resume,
    [],
    [{ topic: 'React', answer: 'I built React dashboards.' }],
    true,
    true,
    [],
  )
  assert.equal(p.text, '')
  assert.deepEqual(p.alternatives, [])
})
test('summary alternatives retain the original and use distinct relevant sources', () => {
  const original = 'Software developer.'
  const [p] = ground(
    [{ ...raw, key: 'summary', original }],
    job,
    resume,
    ['Managed Kafka clusters.', 'Managed Kafka clusters.', 'Trained retail staff.'],
    [],
    false,
    false,
    [],
  )
  assert.equal(p.alternatives.length, 2)
  assert.equal(p.fact.quote, 'Managed Kafka clusters.')
  assert.deepEqual(
    p.alternatives.map((a) => a.repeated),
    [false, true],
  )
  for (const { text, fact } of p.alternatives) {
    assert.equal(text, original + ' ' + fact.quote.replace(/^• /, ''))
    assert.doesNotMatch(text, /75%|retail/)
  }
})
