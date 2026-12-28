import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] })
try {
  const page = await browser.newPage({ viewport: { width: 375, height: 820 } })
  page.setDefaultTimeout(10000)
  const requests = []
  page.on('request', (r) => requests.push(new URL(r.url()).pathname))
  await page.route('https://demo.invalid/Shortlist/**', (route) => {
    const file = new URL(route.request().url()).pathname.split('/').pop() || 'index.html'
    if (!['index.html', 'dashboard.js', 'dashboard.css'].includes(file)) return route.abort()
    return route.fulfill({ path: 'dist/Shortlist/' + file })
  })
  await page.goto('https://demo.invalid/Shortlist/')
  const rows = page.locator('.row')
  await rows.first().waitFor()
  assert.equal(await rows.count(), 12)
  assert.equal(await page.getByText('My board', { exact: true }).count(), 0)
  assert.equal(await page.locator('input[type=file]').count(), 0)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 375)
  await page.locator('.legend button').nth(2).click()
  assert.equal(await rows.count(), 2)
  await page.locator('.bar').filter({ hasText: 'React' }).click()
  assert.equal(await rows.count(), 1)
  const reset = page.getByRole('button', { name: 'Reset demo' })
  await reset.click()
  await page.getByRole('button', { name: '+ Add job' }).click()
  await page.getByLabel('Company', { exact: true }).fill('Example')
  await page.getByLabel('Role', { exact: true }).fill('Engineer')
  await page.getByText('Save application', { exact: true }).click()
  assert.equal(await rows.count(), 13)
  await reset.click()
  assert.equal(await rows.count(), 12)
  assert.ok(requests.every((path) => path.startsWith('/Shortlist/') && !path.includes('/api/')))
} finally {
  await browser.close()
}
