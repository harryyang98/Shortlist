import test from 'node:test'
import assert from 'node:assert/strict'
import { chatReply, chatInput, mockChat } from './chat-fixture.mjs'
import { analyze, verifyFinding } from '../client/semanticReview.ts'
import { defaults } from '../client/aiPreferences.ts'
import { rewrite } from '../client/resumeReview.ts'

test('analysis preserves posting excerpts, separates profile evidence and rejects unrelated candidates', async (t) => {
  const posting =
    'Responsibilities\nSettle account discrepancies.\nPreferred qualifications\nTranslate research into plain language.'
  const resume = 'Alex\nExperience\n• Reconciled payments.'
  const entries = ['Briefed the board without jargon.']
  const settings = { ...defaults, engine: 'llama', model: 'chat' }
  const signal = new AbortController().signal
  const calls = []
  mockChat(t, async (url, init) => {
    const body = chatInput(init)
    calls.push(body)
    if (body.posting && typeof body.posting === 'object')
      return chatReply({ J1: 'Skip', J2: 'Responsibility', J3: 'Skip', J4: 'Required' })
    if (body.requirement)
      return chatReply(
        body.requirement.startsWith('Settle')
          ? { resumeId: 'R3', profileId: 'none', rating: 'Supported', reason: 'Same duty' }
          : { resumeId: 'none', profileId: 'P1', rating: 'Partial', reason: 'Profile only' },
      )
    return chatReply({
      summary: 'Briefed board members on complex findings.',
      bullet1: 'Reconciled payments for clients.',
    })
  })
  const items = await analyze(posting, resume, entries, settings, signal, () => {})
  assert.equal(items[0].priority, 'Preferred')
  assert.equal(items[0].label, 'Missing')
  assert.equal(items[0].resume, '')
  assert.equal(items[0].profile, entries[0])
  assert.equal(items[1].resume, '• Reconciled payments.')
  const edits = await rewrite(
    resume,
    'Analyst',
    posting,
    entries,
    signal,
    settings,
    [items[0].quote],
    items,
  )
  assert.equal(edits[0].target.quote, items[0].quote)
  assert.equal(edits[1].target.quote, items[1].quote)
  assert.doesNotMatch(JSON.stringify(calls.at(-1)), /Briefed/)
})
test('a made-up quote reference is rejected', () => {
  assert.throws(
    () =>
      verifyFinding(
        { requirement: 'Present results', resume: { R1: 'Reports' }, profile: {} },
        { resumeId: 'R99', profileId: 'none', rating: 'Supported', reason: 'yes' },
        'Required',
        0,
      ),
    /invalid source/,
  )
})
