import assert from 'node:assert/strict'
import { navigate } from './navigate.mjs'

const postings = [
  ['Boreal Freight', 'Data Engineer', 'Build Python and SQL pipelines to track shipment delays.'],
  ['Lantern North', 'Platform Engineer', 'Improve AWS reliability and deploy Kubernetes services.'],
  ['Fir Accounting', 'Web Developer', 'Build accessible React dashboards with TypeScript.'],
  ['Cloudberry Health', 'Backend Engineer', 'Maintain C# APIs and tune PostgreSQL queries.'],
  ['Silverline Grid', 'DevOps Engineer', 'Automate infrastructure with Terraform and AWS.'],
  ['Spruce Systems', 'QA Analyst', 'Test REST APIs and automate release checks using Python.'],
  ['Ridge Analytics', 'BI Developer', 'Create reporting views using SQL and Power BI.'],
]

export async function audit(page) {
  const button = (name, root = page) => root.getByRole('button', { name, exact: true })
  const dialog = page.locator('.detail')
  await navigate(page, 'Today')
  await page
    .locator('.weekly-plan')
    .getByText(/Practice for coding · Cedar Labs/)
    .click()
  await dialog.getByText('Practice with local AI', { exact: true }).click()
  await dialog.getByText(/Enable a local model/).waitFor()
  await button('Close', dialog).click()
  await navigate(page, 'Discover')
  await button('Save & prepare').first().click()
  await dialog.getByText('Ready to apply', { exact: true }).waitFor()
  const prepared = await dialog.locator('h2').innerText()
  await button('Edit job', dialog).click()
  await page.locator('#notes').fill('Review before applying')
  await button('Save application').click()
  assert.equal(await dialog.locator('h2').innerText(), prepared)
  await button('Close', dialog).click()
  for (let i = 0; i < 2; i++) {
    await button('Review for Saved').first().click()
    await button('Save application').click()
    await page.locator('.editor').waitFor({ state: 'hidden' })
  }
  await navigate(page, 'Applications')
  for (const [company, role, jd] of postings) {
    await button('+ Add job').click()
    await page.locator('#company').fill(company)
    await page.locator('#role').fill(role)
    await page.locator('#jd').fill(jd)
    await button('Save application').click()
  }
  assert.equal(await page.locator('.row').count(), 22)
  const open = async (i) => {
    const [company, role] = postings[i]
    await button('Details for ' + role + ' at ' + company).click()
  }
  for (let i = 0; i < 4; i++) {
    await open(i)
    const date = dialog.locator('input[name=submitted]')
    const today = await date.getAttribute('max')
    await date.fill(new Date(Date.parse(today) - 14 * 86400000).toISOString().slice(0, 10))
    await button('Save details', dialog).click()
    assert.equal(await page.getByLabel(postings[i][0] + ' stage').inputValue(), 'Applied')
  }
  await page.getByLabel('Lantern North stage').selectOption('Interview')
  await open(1)
  await button('+ Add round', dialog).click()
  const today = await dialog.locator('input[name=submitted]').getAttribute('max')
  await dialog.getByLabel('Interview date', { exact: true }).fill(today)
  await dialog.getByRole('combobox', { name: 'Status', exact: true }).selectOption('Completed')
  await button('Save details', dialog).click()
  await page.getByLabel('Fir Accounting stage').selectOption('Rejected')
  await page.getByLabel('Cloudberry Health stage').selectOption('Offer')
  await navigate(page, 'Today')
  const week = page.locator('.weekly-plan')
  await week.getByText(/Follow up on the application · Boreal Freight/).click()
  const draft = dialog.getByRole('textbox', { name: 'Follow-up draft', exact: true })
  assert.match(await draft.inputValue(), /Data Engineer/)
  await button('I sent this · Log today', dialog).click()
  await button('Save details', dialog).click()
  assert.equal(await week.getByText(/Follow up on the application · Boreal Freight/).count(), 0)
  if (await button('More follow-ups', week).isVisible())
    await button('More follow-ups', week).click()
  await week.getByText(/Thank the interviewer · Lantern North/).click()
  assert.match(await draft.inputValue(), /Thank you/)
  await button('Close', dialog).click()
  await navigate(page, 'Outcomes')
  await page.getByText(/13 submissions in range/).waitFor()
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth),
    page.viewportSize().width,
  )
}
