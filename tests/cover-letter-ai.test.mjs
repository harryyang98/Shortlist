import test from 'node:test'
import assert from 'node:assert/strict'
import { chatReply, chatInput, mockChat } from './chat-fixture.mjs'
import { metricWarnings, letterParts, letterResult, writeLetter } from '../client/coverLetterAI.ts'
import { defaults } from '../client/aiPreferences.ts'
test('letter edits preserve header, greeting, wrapped lines, rejected paragraphs and signature', () => {
  const body =
    'Alex Reed\r\n\r\nDear hiring team,\r\nFirst paragraph.\r\n\r\nSecond\r\nparagraph.\r\n\r\nSincerely,\r\nAlex Reed'
  const parts = letterParts(body)
  assert.deepEqual(
    parts.map((p) => p.original),
    ['First paragraph.', 'Second\r\nparagraph.'],
  )
  const edits = parts.map((p, i) => ({
    ...p,
    decision: i ? 'rejected' : 'accepted',
    text: 'Revised.',
  }))
  assert.equal(letterResult(body, edits, 'Taylor'), body.replace('First paragraph.', 'Revised.'))
})
test('a new letter contains only the accepted paragraphs, in order', () => {
  const edits = letterParts('').map((p, i) => ({
    ...p,
    text: 'Line ' + i,
    decision: i === 1 ? 'pending' : 'accepted',
  }))
  assert.equal(
    letterResult('', edits, 'Alex'),
    'Dear hiring team,\n\nLine 0\n\nLine 2\n\nSincerely,\nAlex',
  )
})
test('custom local model receives the chosen evidence and produces pending paragraph edits', async (t) => {
  mockChat(t, async (url, options) => {
    assert.equal(url, 'http://127.0.0.1:8080/v1/chat/completions')
    const input = JSON.parse(JSON.parse(options.body).messages[1].content)
    assert.equal(input.applicantEvidence.resume.R1, 'Example resume')
    assert.deepEqual(input.priorities, ['Design APIs'])
    return Response.json({
      choices: [{ message: { content: JSON.stringify({ paragraph1: 'Updated.' }) } }],
    })
  })
  const edits = await writeLetter(
    'Original.',
    { company: 'Example', role: 'Developer', jd: 'Design APIs' },
    { resume: 'Example resume' },
    [],
    ['Design APIs'],
    undefined,
    { ...defaults, engine: 'llama', model: 'demo' },
    new AbortController().signal,
  )
  assert.equal(edits[0].decision, 'pending')
  assert.equal(edits[0].text, 'Updated.')
})

test('new letters keep the greeting separate and identify missing model paragraphs', async (t) => {
  mockChat(t, async (url, options) => {
    assert.equal(url, 'http://127.0.0.1:8080/v1/chat/completions')
    assert.doesNotMatch(JSON.stringify(chatInput(options).posting), /Kafka/)
    return chatReply({
      paragraph1: 'Dear hiring team,',
      paragraph2: 'I optimized queries.',
      paragraph3: 'Sincerely,',
    })
  })
  const edits = await writeLetter(
    '',
    { company: 'Studio', role: 'Developer', jd: 'Kafka and SQL' },
    { resume: 'Optimized SQL queries.' },
    [],
    [],
    undefined,
    { ...defaults, engine: 'llama', model: 'chat' },
    new AbortController().signal,
  )
  assert.deepEqual(
    edits.map((p) => p.template),
    [true, false, true],
  )
  assert.match(edits[0].text, /Developer position at Studio/)
})

test('flags metrics moved to a different achievement', () => {
  const evidence = ['Tuned PostgreSQL and reduced latency by 30%. Automated AWS deployments.']
  assert.equal(metricWarnings('AWS deployments reduced latency by 30%.', evidence).length, 1)
  assert.deepEqual(metricWarnings('Optimized PostgreSQL and cut latency by 30%.', evidence), [])
})
