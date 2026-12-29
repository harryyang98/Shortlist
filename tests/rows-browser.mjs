import { navigate } from './navigate.mjs'
import { checkStages } from './stages-browser.mjs'
import { checkWatchlist } from './watch-browser.mjs'
import { checkResumes } from './resume-browser.mjs'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { disposableOrigin } from './disposable.mjs'

const origin = await disposableOrigin()
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] })
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(7000)
  const reads = []
  page.on('request', (r) => {
    if (r.method() === 'GET' && /\/api\/(board|v1\/applications)$/.test(r.url()))
      reads.push(r.url())
  })
  await page.goto(origin + '/#applications')
  const button = (name) => page.getByRole('button', { name, exact: true }).first()
  await page.waitForFunction(
    async () => (await (await fetch('/api/v1/discovery')).json()).jobs.length > 0,
  )
  await button('My board').click()
  await button('Export with history').waitFor()
  await checkStages(page, false)
  assert.deepEqual(reads, [origin + '/api/board', origin + '/api/board'])
  reads.length = 0
  await navigate(page, 'Discover')
  await page.getByText('Discover jobs · 1', { exact: true }).waitFor()
  const discovery = await (await fetch(origin + '/api/v1/discovery')).json()
  assert.equal(discovery.jobs.length, 1)
  const { opening } = discovery.jobs[0]
  assert.equal(opening.description, 'Build React & SQL')
  assert.equal(opening.currency, 'CAD')
  assert.equal(opening.location, 'Canada')
  assert.equal(opening.id, '42')
  await button('Review for Wishlist').click()
  assert.equal(await page.locator('#company').inputValue(), 'Testing Labs')
  assert.equal(await page.locator('#role').inputValue(), 'Backend Engineer')
  assert.equal(await page.locator('dialog select').first().inputValue(), 'Saved')
  await button('Cancel').click()
  await checkWatchlist(page, origin)
  await navigate(page, 'Applications')
  await button('+ Add job').click()
  assert.equal(await page.locator('#company').inputValue(), '')
  await page.locator('#company').fill('Example Labs')
  await page.locator('#role').fill('Engineer')
  await page.locator('#notes').fill('Migration test 🧪')
  await button('Save application').click()
  const stage = page.getByLabel('Example Labs stage')
  await stage.selectOption('Interview')
  await page.locator('main[aria-busy=false]').waitFor()
  const path = origin + '/api/v1/applications'
  const {
    items: [row],
  } = await (await fetch(path)).json()
  assert.deepEqual(reads, [])
  assert.equal(row.version, 2)
  assert.deepEqual(
    row.history.map((h) => h.stage),
    ['Saved', 'Interview'],
  )
  await button('Details for Engineer at Example Labs').click()
  await page.getByLabel('Application deadline').fill('2024-02-01')
  await page.getByLabel('Actual submission date').fill('2024-01-01')
  await button('+ Add task').click()
  await page.getByLabel('Task title').fill('Prepare references')
  await button('Mark done').click()
  await button('+ Add round').click()
  await page.getByLabel('Interview date').fill('2024-02-29')
  await page.getByText('Time, meeting and calendar export').click()
  await page.getByLabel('Start time').fill('09:30')
  await page.getByLabel('Time zone').selectOption('UTC')
  await page.getByLabel('Meeting link').fill('https://example.org/room')
  await page.getByText('Submission materials · 0').click()
  await page.getByText(/Communication history/).click()
  await button('Log communication').click()
  await page.getByLabel('Conversation notes').fill('First contact')
  await page.getByLabel('Application channel').fill('Referral')
  await page.getByLabel('Interview notes').fill('Prepare a portfolio walkthrough')
  await page.getByLabel('Follow-up action').fill('Send thanks')
  await page.getByLabel('Follow-up date').fill('2024-03-01')
  await page.getByLabel('Rejection date').fill('2024-08-31')
  await page.getByText(/Saving will change the stage from Interview to Rejected/).waitFor()
  await page.getByLabel('Months after rejection').fill('6')
  await page.getByLabel('Scope').selectOption('role')
  await button('Save details').click()
  await page.locator('dialog.detail').waitFor({ state: 'detached' })
  assert.equal(await page.getByText(/Follow up ·/).count(), 0)
  const summary = await (
    await fetch(origin + '/api/board', { headers: { 'X-Shortlist-View': 'dashboard' } })
  ).json()
  assert.equal(await stage.inputValue(), 'Rejected')
  assert.equal(summary.items[0].communications[0].note, 'First contact')
  assert.equal(summary.items[0].rounds[0].meeting.time, '09:30')
  const packet = summary.items[0].packets[0]
  assert.equal(packet.channel, 'Referral')
  assert.equal(
    (await (await fetch(path + '/' + row.id + '/packets/' + packet.version)).json()).channel,
    'Referral',
  )
  const again = await fetch(path + '?prior=' + row.id, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...row.job, stage: 'Saved', url: '', role: 'Second role' }),
  })
  assert.equal(again.status, 201)
  const attempt = await again.json()
  assert.equal(attempt.priorApplication, row.id)
  assert.equal(attempt.submitted, null)
  assert.equal(
    (await fetch(path + '/' + attempt.id, { method: 'DELETE', headers: { 'If-Match': '"1"' } }))
      .status,
    204,
  )
  assert.equal(summary.items[0].deadline, '2024-02-01')
  assert.equal(summary.items[0].submitted, '2024-01-01')
  assert.equal(summary.items[0].tasks[0].done, true)
  assert.equal(summary.items[0].cooldownMonths, 6)
  assert.equal(summary.items[0].rounds[0].notes, undefined)
  assert.equal(summary.items[0].rounds[0].followUp, 'Send thanks')
  assert.equal(reads.length, 0)
  await page.reload()
  await button('My board').click()
  await button('Details for Engineer at Example Labs').click()
  assert.equal(await page.getByLabel('Eligible from').inputValue(), '2025-02-28')
  assert.equal(
    await page.getByLabel('Interview notes').inputValue(),
    'Prepare a portfolio walkthrough',
  )
  await button('Clear reapply date').click()
  assert.equal(await page.getByLabel('Months after rejection').inputValue(), '')
  assert.equal(await page.getByLabel('Rejection date').inputValue(), '2024-08-31')
  await button('Save details').click()
  await page.reload()
  await button('My board').click()
  await button('Details for Engineer at Example Labs').click()
  assert.equal(await page.getByLabel('Eligible from').inputValue(), '')
  assert.equal(await page.getByLabel('Rejection date').inputValue(), '2024-08-31')
  await checkResumes(page, origin)
  const downloaded = page.waitForEvent('download')
  await button('Export with history').click()
  const data = JSON.parse(
    await (await import('node:fs/promises')).readFile(await (await downloaded).path(), 'utf8'),
  )
  assert.equal(data.items[0].id, row.id)
  assert.equal(data.items[0].rounds[0].notes, 'Prepare a portfolio walkthrough')
  // A different tab adds another job while the current row remains writable.
  const other = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...row.job, company: 'Other tab', url: '' }),
  })
  assert.equal(other.status, 201)
  const before = reads.length
  page.once('dialog', (d) => d.dismiss())
  await stage.selectOption('Applied')
  assert.equal(await stage.inputValue(), 'Rejected')
  page.once('dialog', (d) => d.accept())
  await stage.selectOption('Applied')
  await button('Edit Engineer at Other tab').waitFor()
  assert.equal(reads.length, before + 1)
  assert.equal(
    (
      await fetch(origin + other.headers.get('location'), {
        method: 'DELETE',
        headers: { 'If-Match': '"1"' },
      })
    ).status,
    204,
  )
  // Simulate a pre-migration rejection date on an active record without changing the database.
  const current = await (await fetch(path + '/' + row.id)).json()
  assert.equal(current.rejected, null)
  assert.equal(current.job.until, '')
  await page.route(
    path + '/' + row.id,
    (route) => route.fulfill({ json: { ...current, rejected: '2024-06-15' } }),
    { times: 1 },
  )
  await button('Details for Engineer at Example Labs').click()
  await page.getByText(/This older record has a rejection date/).waitFor()
  assert.equal(await button('Save details').isDisabled(), true)
  await button('Use Rejected').click()
  assert.equal(await page.getByLabel('Rejection date').inputValue(), '2024-06-15')
  await button('Cancel').click()
  await button('Discard changes').click()
  await button('Edit Engineer at Example Labs').click()
  await page.locator('#notes').fill('Unsubmitted draft')
  const result = await fetch(path + '/' + row.id, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'If-Match': '"6"' },
    body: JSON.stringify({ ...row.job, role: 'Updated engineer' }),
  })
  assert.equal(result.status, 200)
  await button('Save application').click()
  await page.getByText(/This application changed/).waitFor()
  assert.equal(await page.locator('#notes').inputValue(), 'Unsubmitted draft')
} finally {
  await browser.close()
}
