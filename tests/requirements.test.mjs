import { mockChat } from './chat-fixture.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { gapReview } from '../client/requirements.ts'
import { modelUrl, defaults } from '../client/aiPreferences.ts'
import { rewrite, issues } from '../client/resumeReview.ts'

test('a mention is not a performance achievement, and related profile evidence is offered', () => {
  const review = gapReview(
    'Requirements\nOptimize PostgreSQL query performance.\nMentor junior engineers.\nPreferred qualifications\nKafka experience.\nBenefits\nPaid time off',
    'Alex\nSkills\nPostgreSQL',
    ['Coached new developers.', 'Reduced PostgreSQL latency by 30%.'],
  )
  assert.equal(review.length, 3)
  assert.equal(review[0].label, 'Check evidence')
  assert.match(review[0].suggestions[0].line, /latency/)
  assert.equal(review[1].label, 'Missing')
  assert.match(review[1].suggestions[0].line, /Coached/)
  assert.equal(review[2].priority, 'Preferred')
  assert.equal(review[2].suggestions.length, 0)
})
test('duration must be supported and related duties can use different language', () => {
  const review = gapReview(
    '5+ years with AWS.\nAutomate deployments on AWS.',
    'Alex\nExperience\n• 2 years with AWS.\n• Automating AWS deployments.',
    [],
  )
  assert.equal(review[0].label, 'Check evidence')
  assert.equal(review[1].label, 'Evidence found')
})
test('a local model must be chosen and only loopback ports are allowed', () => {
  assert.throws(() => modelUrl(defaults))
  assert.throws(() => modelUrl({ ...defaults, engine: 'llama', port: '8080@example.org' }))
  assert.equal(
    modelUrl({ ...defaults, engine: 'llama' }),
    'http://127.0.0.1:8080/v1/chat/completions',
  )
})
test('custom chat provider respects scope, priority and isolates experience', async (t) => {
  const requests = []
  mockChat(t, async (url, opts) => {
    const payload = JSON.parse(opts.body)
    requests.push(payload)
    const input = JSON.parse(payload.messages[1].content)
    const name = Object.keys(input.passages)[0]
    return Response.json({
      choices: [{ message: { content: JSON.stringify({ [name]: 'Automated AWS deployments.' }) } }],
    })
  })
  const result = await rewrite(
    'Alex\nExperience\n• Built Python tools.\n• I automated AWS deployments.',
    'Engineer',
    'Build Python tools.\nAutomate deployments on AWS.',
    ['Coached developers.'],
    new AbortController().signal,
    { ...defaults, engine: 'llama', model: 'test', scope: 'Experience only', limit: 1 },
    ['Automate deployments on AWS.'],
  )
  assert.equal(requests.length, 1)
  assert.equal(requests[0].model, 'test')
  assert.doesNotMatch(JSON.stringify(requests), /Coached|Python/)
  assert.equal(result[0].original, 'I automated AWS deployments.')
  assert.deepEqual(issues({ ...result[0], text: 'Mentored developers.' }, ''), ['Mentoring'])
})
