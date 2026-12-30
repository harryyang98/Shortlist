import { test } from 'node:test'
import assert from 'node:assert/strict'
import { explicitDates, extractPosting, postingJob, readMail, mailPlan } from '../client/intake.ts'
import { evidenceFor, composeAnswer, reviewTurn, progressFor } from '../client/coaching.ts'
import { planFor } from '../client/actions.ts'
import { analysisTask } from '../local-ai/analysis.ts'
const today = '2027-03-14'
const job = { company: 'Red Maple', role: 'Data Engineer', stage: 'Applied', until: '' }
const row = { job, submitted: '2027-02-15', rounds: [], history: [] }
test('posting extraction keeps the original and separates metadata from the review deadline', () => {
  const jd =
    'Red Maple is hiring a Data Engineer.\nLocation: Remote, Canada\nSalary: $80,000 - $102,000\nQualifications:\n- SQL\n- Python\nBenefits:\nDental\nApply by 5 April 2027\nhttps://example.org/jobs/123'
  const fields = extractPosting(jd)
  assert.deepEqual(fields, {
    role: job.role,
    company: job.company,
    location: 'Remote, Canada',
    salary: '$80,000 - $102,000',
    requirements: '- SQL\n- Python',
    deadline: '2027-04-05',
    url: 'https://example.org/jobs/123',
  })
  const candidate = postingJob(fields, jd)
  assert.equal(candidate.jd, jd)
  assert.equal(candidate.stage, 'Saved')
  assert.equal(candidate.until, '')
  assert.match(candidate.notes, /SQL/)
  assert.equal(extractPosting('Job title: Analyst at Red Maple').company, 'Red Maple')
  assert.deepEqual(explicitDates('marketing 12, 2027'), [])
  assert.equal(extractPosting('Title: Analyst\nCompany: ABC\nDeadline: 2027-02-29').deadline, '')
  assert.equal(extractPosting('Closing date: 2027-06-05 or 2027-06-12').deadline, '')
  assert.deepEqual(explicitDates('March 10, 2027, 2027-03-10, Feb 29 2028 and 03/04/27'), [
    '2027-03-10',
    '2028-02-29',
  ])
})
test('email matching requires a unique employer or employer and role and ignores quoted replies', () => {
  const items = [row, { ...row, job: { ...job, role: 'Designer' } }]
  assert.equal(readMail('Red Maple received your application', items).index, -1)
  assert.equal(readMail('Data Engineer', items).index, -1)
  const result = readMail(
    'Red Maple - Data Engineer interview on March 19, 2027\n> We regret to inform you',
    items,
  )
  assert.equal(result.index, 0)
  assert.equal(result.type, 'Interview')
  assert.deepEqual(result.dates, ['2027-03-19'])
  assert.equal(
    readMail('We will not be moving forward with your interview.', items).type,
    'Rejection',
  )
  assert.equal(
    readMail('Thank you for applying. We may contact you for an interview.', items).type,
    'Receipt',
  )
  assert.equal(readMail('Your application has been received.', items).type, 'Receipt')
})
test('email proposals preserve the source, reject duplicates and never alter closed stages', () => {
  const plan = planFor(row)
  const message = { type: 'Interview', day: today, interview: '2027-03-19', note: 'Hiring call' }
  const updated = mailPlan(row, plan, message)
  assert.equal(plan.rounds.length, 0)
  assert.equal(updated.rounds[0].date, message.interview)
  assert.equal(updated.communications[0].kind, 'Reply')
  assert.throws(() => mailPlan(row, updated, message))
  assert.throws(() => mailPlan(row, updated, { ...message, note: 'Different' }))
  assert.throws(() => mailPlan({ ...row, job: { ...job, stage: 'Closed' } }, plan, message))
  assert.equal(mailPlan(row, plan, { ...message, type: 'Rejection' }).rejected, today)
})
test('screening answers use known evidence only and never truncate a claim', () => {
  const sources = evidenceFor(
    'How have you used SQL?',
    'test@example.org\n• Built SQL pipelines.\nManaged reports.',
    { experience: 'Trained staff.' },
    [{ answer: 'I wrote SQL.' }],
  )
  assert.equal(sources.length, 4)
  assert.equal(sources[0].source, 'Saved answer')
  assert.equal(composeAnswer(sources, ['E2', 'E2'], 20), 'Built SQL pipelines.')
  assert.throws(() => composeAnswer(sources, ['E2'], 5))
  assert.throws(() => composeAnswer(sources, ['E8'], 500))
  assert.throws(() => composeAnswer(sources, ['none'], 500))
  assert.throws(() => analysisTask({ screening: 'Question', sources: { E9: 'not valid' } }))
})
test('mock turns use specific feedback and substitute distinct STAR prompts for repeated questions', () => {
  const response = {
    feedback: 'Explain the trade-off.',
    star: 'Action',
    next: 'What did you change?',
  }
  const questions = [response.next]
  for (let i = 0; i < 3; i++) {
    const turn = reviewTurn(response, questions)
    assert.equal(turn.generated, false)
    assert.ok(!questions.includes(turn.next))
    questions.push(turn.next)
  }
  assert.equal(reviewTurn(response, []).generated, true)
  assert.throws(() => reviewTurn({ ...response, star: 'foo' }, []))
  assert.throws(() => analysisTask({ mock: 'Posting', question: 'Q', answer: ' '.repeat(20) }))
})
test('weekly coaching excludes old messages and offers actionable advice at the sample threshold', () => {
  const recent = {
    ...row,
    submitted: '2027-03-08',
    communications: [
      { kind: 'Sent', day: '2027-03-07' },
      { kind: 'Sent', day: today },
      { kind: 'Receipt', day: today },
    ],
  }
  const goals = { applications: '1', messages: '1' }
  const report = progressFor([recent, ...Array(5).fill(row)], today, goals)
  assert.equal(report.sent, 1)
  assert.equal(report.recent, 1)
  assert.match(report.steps.join(' '), /No human replies.*targets reached/)
  assert.doesNotMatch(
    progressFor([recent, ...Array(4).fill(row)], today, goals).steps.join(' '),
    /No human replies/,
  )
})
