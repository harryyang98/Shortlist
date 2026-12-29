import { checkResumes } from './resume-browser.mjs'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { disposableOrigin } from './disposable.mjs'

const origin = await disposableOrigin()
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] })
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(7000)
  await page.goto(origin)
  const button = (name) => page.getByRole('button', { name, exact: true }).first()
  await button('My board').click()
  await button('Export with history').waitFor()
  await button('+ Add job').click()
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
  assert.equal(row.version, 2)
  assert.deepEqual(
    row.history.map((h) => h.stage),
    ['Saved', 'Interview'],
  )
  await button('Details for Engineer at Example Labs').click()
  await button('+ Add round').click()
  await page.getByLabel('Interview date').fill('2024-02-29')
  await page.getByLabel('Interview notes').fill('Prepare a portfolio walkthrough')
  await page.getByLabel('Follow-up action').fill('Send thanks')
  await page.getByLabel('Follow-up date').fill('2024-03-01')
  await page.getByLabel('Rejection date').fill('2024-08-31')
  await page.getByLabel('Months after rejection').fill('6')
  await page.getByLabel('Scope').selectOption('role')
  await button('Save details').click()
  await page.getByText(/Follow up ·/).waitFor()
  await page.reload()
  await button('My board').click()
  await button('Details for Engineer at Example Labs').click()
  assert.equal(await page.getByLabel('Eligible from').inputValue(), '2025-02-28')
  assert.equal(
    await page.getByLabel('Interview notes').inputValue(),
    'Prepare a portfolio walkthrough',
  )
  await checkResumes(page, origin)
  const downloaded = page.waitForEvent('download')
  await button('Export with history').click()
  const data = JSON.parse(
    await (await import('node:fs/promises')).readFile(await (await downloaded).path(), 'utf8'),
  )
  assert.equal(data.items[0].id, row.id)
  await button('Edit Engineer at Example Labs').click()
  await page.locator('#notes').fill('Unsubmitted draft')
  const result = await fetch(path + '/' + row.id, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'If-Match': '"4"' },
    body: JSON.stringify({ ...row.job, role: 'Updated engineer' }),
  })
  assert.equal(result.status, 200)
  await button('Save application').click()
  await page.getByText(/This application changed/).waitFor()
  assert.equal(await page.locator('#notes').inputValue(), 'Unsubmitted draft')
} finally {
  await browser.close()
}
