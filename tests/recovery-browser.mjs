import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { job } from './cases.mjs'

// Serve a historical snapshot without requiring the current API to accept invalid data.
export async function checkRecovery(browser, origin) {
  const page = await browser.newPage({ viewport: { width: 980, height: 840 } })
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const revision = 'cf382982-b15d-4b47-bbbf-760a32068754'
  const jobs = [
    { ...job, company: 'Cedar Labs', role: 'Backend Engineer', url: 'https://jobs.123/a' },
    { ...job, company: 'Elm Studio', role: 'Full Stack Developer', notes: 'Keep this note 原文' },
    {
      ...job,
      company: 'Pacific Works',
      role: 'Platform Engineer',
      url: 'javascript:void(0)',
      stage: 'Archived',
    },
  ]
  const original = JSON.stringify({ revision, jobs }, null, 2)
  let body = original
  const writes = []
  await page.route('**/api/board', (route) => {
    const request = route.request()
    if (request.method() === 'PUT') {
      const update = request.postDataJSON()
      writes.push(update)
      if (writes.length === 1) return route.fulfill({ status: 409 })
      body = JSON.stringify({ ...update, revision: '3d5c418b-1a14-4817-b7bc-538307c43fb8' })
    }
    return route.fulfill({ body, contentType: 'application/json' })
  })
  const button = (name) => page.getByRole('button', { name, exact: true })
  async function download() {
    const pending = page.waitForEvent('download')
    await button('Download original JSON').click()
    const file = await pending
    return readFile(await file.path(), 'utf8')
  }
  try {
    await page.goto(origin + '/#applications')
    await button('My board').click()
    await page.getByRole('heading', { name: 'Board recovery' }).waitFor()
    assert.equal(await page.locator('a').count(), 0)
    assert.equal(await page.getByLabel('Posting URL').count(), 2)
    const submit = button('Save repairs')
    assert.ok(await submit.isDisabled())
    await page.setViewportSize({ width: 375, height: 840 })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 375)
    await page.getByText(/Review all 3/).click()
    await page.locator('summary').filter({ hasText: 'Elm Studio' }).click()
    await page.getByText('Keep this note 原文').waitFor()
    const fields = page.getByLabel('Posting URL')
    await fields.first().fill('https://example.org/jobs/42')
    await fields.last().fill('')
    assert.ok(await submit.isDisabled())
    await page.getByLabel('Stage', { exact: true }).selectOption('Closed')
    assert.deepEqual(writes, [])
    await submit.click()
    await page.getByText(/Another tab/).waitFor()
    assert.equal(await fields.first().inputValue(), 'https://example.org/jobs/42')
    assert.equal(await download(), original)
    assert.deepEqual(writes, [
      {
        revision,
        jobs: [
          { ...jobs[0], url: 'https://example.org/jobs/42' },
          jobs[1],
          { ...jobs[2], url: '', stage: 'Closed' },
        ],
      },
    ])
    page.once('dialog', (d) => d.accept())
    body = JSON.stringify({ revision: '40cdbed4-ffc1-4299-9f27-bdfb47c46f3b', jobs })
    await button('Reload My board').click()
    await page.locator('main[aria-busy=false]').waitFor()
    assert.equal(await fields.first().inputValue(), jobs[0].url)
    await fields.first().fill('https://example.org/jobs/42')
    await fields.last().fill('')
    await page.getByLabel('Stage', { exact: true }).selectOption('Closed')
    await submit.click()
    await page.getByText('Repairs saved').waitFor()
    assert.equal(writes.length, 2)
    assert.equal(writes[1].revision, '40cdbed4-ffc1-4299-9f27-bdfb47c46f3b')
    assert.deepEqual(writes[1].jobs, writes[0].jobs)
    await page.reload()
    await button('My board').click()
    await page.locator('button[aria-pressed=true]').filter({ hasText: 'My board' }).waitFor()
    assert.equal(await page.locator('.row').count(), 3)
    assert.equal(
      await page.locator('.row a').first().getAttribute('href'),
      'https://example.org/jobs/42',
    )
    const collision = JSON.stringify({
      revision,
      jobs: [
        { ...job, url: 'https://example.org/jobs/%41' },
        { ...job, url: 'https://example.org/jobs/A' },
      ],
    })
    body = collision
    await button('My board').click()
    await page.getByText(/Same posting as application 1/).waitFor()
    assert.ok(await submit.isDisabled())
    await fields.first().fill('https://example.org/jobs/B')
    assert.ok(await submit.isEnabled())
    assert.equal(await download(), collision)
    page.once('dialog', (d) => d.accept())
    body = '{"revision":"truncated"'
    await button('Reload My board').click()
    await page.getByText('Unrecognized board data').waitFor()
    assert.equal(await download(), body)
    assert.equal(await submit.count(), 0)
    assert.equal(await button('+ Add job').count(), 0)
    assert.equal(writes.length, 2)
    assert.deepEqual(errors, [])
  } finally {
    await page.close()
  }
}
