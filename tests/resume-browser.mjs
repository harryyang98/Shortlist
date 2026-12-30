import { navigate } from './navigate.mjs'
import assert from 'node:assert/strict'

// Minimal OOXML document with one synthetic paragraph.
const docx = Buffer.from(
  'UEsDBBQAAAAIAD2TnF39jGRGhwAAAKYAAAARAAAAd29yZC9kb2N1bWVudC54bWxEzjEOwjAMBdCrVD1AXTEwRKUnYAB6gpCEtFIcR7ZRyu1RysDy/vD1pT9V48m9MWTtdkxZTL30q2oxAOLWgFYGKiHvmF7EaFUG4giV2BcmF0S2HDHBaRzPgHbL/TxV8yT/aVka3ND5EazTzmbf3Ug0clju1wla0+TDcvhbw//Z/AUAAP//AwBQSwECFAAUAAAACAA9k5xd/YxkRocAAACmAAAAEQAAAAAAAAAAAAAAAAAAAAAAd29yZC9kb2N1bWVudC54bWxQSwUGAAAAAAEAAQA/AAAAtgAAAAAA',
  'base64',
)
export async function checkResumes(page, origin) {
  const base = origin + '/api/v1/resumes'
  const send = (suffix, body, contentType = 'application/octet-stream') =>
    fetch(base + suffix, { method: 'POST', headers: { 'Content-Type': contentType }, body })
  assert.equal(
    (
      await send(
        '/match',
        JSON.stringify({ posting: 'Example', resume: 'Example', provider: 'mock', consent: false }),
        'application/json',
      )
    ).status,
    400,
  )
  assert.equal((await send('/extract/docx', Buffer.from('broken'))).status, 422)
  const paper = await page.context().browser().newPage()
  await paper.setContent('<p>React Developer</p>')
  const pdf = await paper.pdf()
  await paper.close()
  assert.match((await (await send('/extract/pdf', pdf)).json()).text, /React Developer/)
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  await page.locator('.resume > summary').click()
  await page.getByRole('button', { name: 'Run mock analysis' }).waitFor()
  await page
    .locator('.resume input[type=file]')
    .setInputFiles({ name: 'synthetic.docx', mimeType: 'application/octet-stream', buffer: docx })
  const text = page.getByLabel('Resume text')
  await page.waitForFunction(
    () => document.querySelector('.resume > fieldset textarea').value === 'React and PostgreSQL',
  )
  await page.getByLabel('Version name').fill('Backend')
  await click('Save new version')
  await page.getByText(/Resume & job match · Backend v1/).waitFor()
  await text.fill('Built React dashboards with PostgreSQL')
  await click('Save new version')
  await page.getByText(/Resume & job match · Backend v2/).waitFor()
  await page.getByLabel('Posting text for analysis').fill('Required: React and SQL\nPreferred: AWS')
  await click('Compare locally')
  await page.getByText('Required · React').waitFor()
  await click('Run mock analysis')
  await page.getByText('Mock evidence review').waitFor()
  await click('Run mock analysis')
  await page.getByText('Mock evidence review · Cached').waitFor()
  assert.equal((await (await fetch(base)).json()).budget.usedMicros, 3000)
  await click('Save details')
  await page.locator('dialog.detail').waitFor({ state: 'detached' })
  const { versions, provider } = await (await fetch(base)).json()
  assert.equal(provider, 'mock')
  assert.equal(versions.length, 2)
  const { items } = await (await fetch(origin + '/api/v1/applications')).json()
  assert.equal(items[0].resumeId, versions[0].id)
  assert.equal((await fetch(base + '/' + versions[0].id, { method: 'DELETE' })).status, 409)

  await navigate(page, 'Documents')
  await page.locator('.doc-row[href$="' + versions[1].id + '"]').click()
  await page.locator('.documents').getByText('Edit', { exact: true }).click()
  assert.equal(await page.getByLabel('Document text').inputValue(), versions[1].body)
  await navigate(page, 'Discover')
  await page.getByText('Ranking preferences & reminders', { exact: true }).click()
  const ranking = page.getByLabel('Rank using saved skills')
  await ranking.selectOption(versions[1].id)
  const insights = page.locator('.skill-insights')
  await navigate(page, 'Skills')
  await insights.getByLabel('Job sample').selectOption('seen')
  const comparison = insights.getByLabel('Compare with resume')
  await comparison.selectOption(versions[1].id)
  await insights
    .getByText(/On resume/)
    .first()
    .waitFor()
  await navigate(page, 'Applications')
  await click('Details for Engineer at Example Labs')
  await page.locator('.resume > summary').click()
  await page.getByLabel('Resume version').selectOption(versions[1].id)
  await click('Delete unused version')
  await click('Confirm delete')
  await ranking.locator('option[value="' + versions[1].id + '"]').waitFor({ state: 'detached' })
  assert.equal(await ranking.inputValue(), '')
  assert.equal(await ranking.locator('option').count(), 2)
  await page.locator('dialog.detail').getByRole('button', { name: 'Close', exact: true }).click()
  await page.getByRole('button', { name: /Discard/ }).click()
  await navigate(page, 'Skills')
  assert.equal(await comparison.inputValue(), '')
  assert.equal(await insights.getByText(/On resume/).count(), 0)
  await navigate(page, 'Documents')
  await page.locator('.doc-row').first().waitFor()
  assert.equal(await page.locator('.doc-row[href$="' + versions[1].id + '"]').count(), 0)
  assert.equal(await page.locator('.documents textarea').count(), 0)
  await navigate(page, 'Applications')
}
