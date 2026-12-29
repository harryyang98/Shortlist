import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze, verifyFinding } from '../client/semanticReview.ts'
import { defaults } from '../client/aiPreferences.ts'
import { rewrite } from '../client/resumeReview.ts'

test('analysis preserves posting excerpts, separates profile evidence and rejects unrelated candidates', async (t) => {
  const posting =
    'Responsibilities\nSettle account discrepancies.\nPreferred qualifications\nTranslate research into plain language.'
  const resume = 'Alex\nExperience\n• Reconciled payments.'
  const entries = ['Briefed the board without jargon.']
  const settings = { ...defaults, engine: 'qwen' }
  const signal = new AbortController().signal
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const body = JSON.parse(init.body)
    calls.push(body)
    if (body.posting && typeof body.posting === 'object')
      return Response.json({ J1: 'Skip', J2: 'Responsibility', J3: 'Skip', J4: 'Required' })
    if (url.endsWith('/rank'))
      return Response.json([
        { resume: 2, profile: -1 },
        { resume: 2, profile: 0 },
      ])
    if (body.check)
      return Response.json({
        answer: body.evidence === entries[0] || body.check.startsWith('Settle') ? 'Yes' : 'No',
      })
    return Response.json({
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
