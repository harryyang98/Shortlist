import test from 'node:test'
import assert from 'node:assert/strict'
import { interviewReport } from '../client/interviewReport.ts'

const today = '2026-12-29'
const row = {
  id: 'a',
  submitted: '2026-12-01',
  job: { role: 'QA', company: 'Global', jd: 'React React SQL' },
  history: [],
  rounds: [],
  channel: 'Referral',
  resumeId: 'new',
}
const reached = {
  ...row,
  history: [
    { stage: 'Interview', at: '2026-12-03' },
    { stage: 'Interview', at: '2026-12-04' },
  ],
  rounds: [{ date: '2026-12-02', status: 'Completed' }],
}
const report = (items, by = 'Posting skill', from = '', to = '') =>
  interviewReport(items, by, { new: 'New v2' }, from, to, today)
test('interviews count once across stages and rounds, overlapping skill groups and dates', () => {
  const r = report([
    reached,
    { ...row, id: 'b', job: { ...row.job, jd: 'React' } },
    { ...row, submitted: null },
    { ...row, submitted: '2027-01-01' },
  ])
  assert.equal(r.total, 2)
  assert.equal(r.interviews, 1)
  assert.deepEqual(
    r.groups.map((g) => [g.label, g.rate, g.rest]),
    [
      ['React', 0.5, null],
      ['SQL', 1, 0],
    ],
  )
  assert.equal(report([reached], 'Resume version', '2026-12-02').total, 0)
  assert.equal(report([reached], 'Resume version', '', '2026-12-01').total, 1)
})
test('latest active copy wins over board changes and voided corrections', () => {
  const old = {
    ...row,
    packets: [
      { resume: 'First' },
      { resumeId: 'one', resume: 'Sent v1', channel: 'Direct', letter: 'Letter v2' },
      { voided: true, resume: 'New v2' },
    ],
  }
  assert.equal(report([old], 'Resume version').groups[0].label, 'Sent v1')
  assert.equal(report([old], 'Application channel').groups[0].label, 'Direct')
  assert.equal(report([old], 'Cover letter').groups[0].label, 'Letter attached')
  assert.equal(report([row], 'Cover letter').groups[0].label, 'No submission copy')
  assert.equal(report([row], 'Resume version').groups[0].label, 'New v2')
})
test('only dated interview evidence after submission and through today counts', () => {
  const r = report([
    {
      ...row,
      history: [{ stage: 'Interview', at: '2027-01-01' }],
      rounds: [
        { date: '2026-11-05', status: 'Completed' },
        { date: today, status: 'Scheduled' },
      ],
    },
  ])
  assert.equal(r.interviews, 0)
  assert.equal(report([{ ...row, rounds: [{ date: today, status: 'Completed' }] }]).interviews, 1)
})
