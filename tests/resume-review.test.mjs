import test from 'node:test'
import assert from 'node:assert/strict'
import { usableRewrite, passages, reviewText, issues } from '../client/resumeReview.ts'
import { supportedPosting } from '../client/rules.ts'
test('only accepted rewrites affect the exact selected occurrence', () => {
  const original =
    'Alex\r\nS U M M A R Y\r\nBuilt tools.\r\nExperience\r\nStudio | 2020 – Present\r\n• Built tools.\r\n• Improved SQL\r\nperformance.\r\nEducation\r\n• Degree'
  const parts = passages(original, 'SQL')
  assert.deepEqual(
    parts.map((p) => p.original),
    ['Built tools.', 'Improved SQL\r\nperformance.', 'Built tools.'],
  )
  const items = parts.map((p, i) => ({
    ...p,
    text: 'Updated.',
    decision: ['pending', 'rejected', 'accepted'][i],
  }))
  assert.equal(reviewText(original, items), original.replace('• Built tools.', '• Updated.'))
})
test('missing summary insertion keeps header and bullet markers', () => {
  const body = 'Alex\nExperience\n- Maintained reports.'
  const items = passages(body, '').map((p) => ({ ...p, text: 'New.', decision: 'accepted' }))
  assert.equal(reviewText(body, items), 'Alex\nSummary\nNew.\n\nExperience\n- New.')
})
test('unsupported technologies and changed metrics are flagged', () => {
  assert.deepEqual(issues({ key: 'bullet1', original: 'SQL 30%', text: 'AWS 40%' }, 'AWS'), [
    'AWS',
    '40%',
    '30%',
  ])
  assert.equal(supportedPosting('C# .NET PostgreSQL AWS', 'Postgres AWS'), 'PostgreSQL AWS')
})

test('rejects a bare title or a profile line substituted for another bullet', () => {
  const [summary, bullet] = passages('Summary\nDeveloper\nExperience\n• Built tools.', 'AWS')
  assert.equal(usableRewrite(summary, 'Backend Engineer', 'Backend Engineer', []), false)
  assert.equal(
    usableRewrite(bullet, 'Designed reporting tools.', 'Developer', ['Designed reporting tools']),
    false,
  )
})
