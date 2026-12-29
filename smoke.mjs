import { disposableOrigin } from './tests/disposable.mjs'
import { checkCooldowns } from './tests/cooldown-browser.mjs'
import { checkEditor } from './tests/editor-browser.mjs'
import { checkImport } from './tests/import-browser.mjs'
import { checkRecovery } from './tests/recovery-browser.mjs'
import { checkFavicon } from './tests/favicon.mjs'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const origin = await disposableOrigin()
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] })
try {
  await checkCooldowns(browser, origin)
  await checkEditor(browser, origin)
  await checkRecovery(browser, origin)
  const page = await browser.newPage()
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto(origin + '/#applications')
  await checkFavicon(page)
  const rows = page.locator('.row')
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
  await rows.first().waitFor()
  assert.equal(await rows.count(), 12)
  await page.locator('.legend button').nth(2).click()
  assert.equal(await rows.count(), 2)
  await page.locator('.ring').click()
  await page.locator('.bar').first().click()
  assert.equal(await rows.count(), 6)
  await page.locator('.ring').click()
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 840 })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
  }
  await click('My board')
  await page.getByText(/Add your first job/).waitFor()
  await click('+ Add job')
  await page.getByLabel('Company', { exact: true }).fill('123')
  await page.getByLabel('Role', { exact: true }).fill('...')
  await click('Save application')
  await page.locator('#company-error').waitFor()
  await page.locator('#role-error').waitFor()
  assert.equal(await rows.count(), 0)
  await page.getByLabel('Company', { exact: true }).fill('Test')
  await page.getByLabel('Role', { exact: true }).fill('Test Engineer')
  await click('Save application')
  await rows.first().waitFor()
  const stage = page.getByLabel('Test stage', { exact: true })
  await stage.selectOption('Interview')
  await page.locator('main[aria-busy=false]').waitFor()
  await page.reload()
  await click('My board')
  await page.getByText('Test Engineer', { exact: true }).waitFor()
  assert.equal(await rows.count(), 1)
  await click('Edit Test Engineer at Test')
  assert.equal(await stage.inputValue(), 'Interview')
  const notes = page.getByLabel('Notes')
  await notes.fill('Draft in stale editor')
  const endpoint = origin + '/api/board'
  const board = await (await fetch(endpoint)).json()
  board.jobs[0].notes = 'Other tab'
  const other = await fetch(endpoint, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(board),
  })
  assert.equal(other.status, 200)
  await click('Save application')
  await page
    .locator('dialog')
    .getByText(/Another tab/)
    .waitFor()
  assert.equal(await notes.inputValue(), 'Draft in stale editor')
  await click('Cancel')
  await click('Discard changes')
  await click('My board')
  await page.locator('main[aria-busy=false]').waitFor()
  await click('Edit Test Engineer at Test')
  assert.equal(await notes.inputValue(), 'Other tab')
  await click('Delete')
  await click('Delete application')
  await page.getByText(/Add your first job/).waitFor()
  await checkImport(page, endpoint, board)
  await click('Edit Test Engineer at Test')
  await click('Delete')
  await click('Delete application')
  await page.getByText(/Add your first job/).waitFor()
  assert.deepEqual(errors, [])
  console.log('Desktop and mobile layout, filters, isolated boards and persistence passed.')
} finally {
  await browser.close()
}
