import assert from 'node:assert/strict'
import { navigate } from './navigate.mjs'
export async function prioritiesAudit(page) {
  const modal = page.locator('.detail')
  const button = (name, root = page) => root.getByRole('button', { name, exact: true })
  const research = modal.locator('.research')
  await navigate(page, 'Today')
  await button('Prepare for interview', page.locator('.first-action')).click()
  await modal.locator('.prep[open]').waitFor()
  await research.locator('summary').click()
  assert.equal(await research.locator('a').count(), 0)
  await research.getByLabel(/Show Google search links/).check()
  const href = await research.getByText(/Hiring announcement/).getAttribute('href')
  assert.match(new URL(href).searchParams.get('q'), /Cedar Labs.*Backend Engineer/)
  await research
    .getByLabel('Public page or announcement text')
    .fill('Hiring manager: Jordan Example.\nRecruiter: Lee Fiction.')
  await button('Use this lead', research).first().click()
  assert.equal(await research.getByLabel('Professional name').inputValue(), 'Jordan Example')
  assert.equal(await research.getByLabel('Research topic').inputValue(), 'Hiring manager')
  await research.getByLabel('Public source URL').fill('https://example.org/team')
  assert.ok(await button('Save research').isDisabled())
  await research.getByLabel(/I verified that this source/).check()
  await button('Save research').click()
  await research.getByText(/Verified by you/).waitFor()
  assert.ok(await modal.evaluate((d) => d.scrollWidth <= d.clientWidth + 1))
  await modal.locator('.network summary').click()
  await button('Jordan Example', modal).click()
  await button('Draft outreach', modal).click()
  assert.match(
    await modal.getByLabel('Outreach draft').inputValue(),
    /Jordan.*Backend Engineer.*Cedar Labs/,
  )
  await modal.getByLabel('Conversation summary').fill('Discussed platform team')
  await button('Save interaction', modal).click()
  await modal
    .locator('.network')
    .getByText(/Discussed platform team/)
    .waitFor()
  await button('Close', modal).click()
  await navigate(page, 'Companies')
  await page
    .locator('.conversations')
    .getByText(/Jordan Example/)
    .waitFor()
  await page.locator('.research summary').click()
  await page.getByText('Jordan Example · Hiring manager').waitFor()
  await navigate(page, 'Discover')
  await page.getByText('Ranking preferences & reminders', { exact: true }).click()
  await page.getByLabel('Learn from my activity').selectOption('Standard')
  await page.locator('.opening .pattern summary').first().click()
  await page
    .getByText(/Base score/)
    .first()
    .waitFor()
  await page.locator('.opening .fit-review summary').first().click()
  await page
    .locator('.fit-review[open]')
    .getByText(/Required skills/)
    .waitFor()
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.getByLabel('Learn from my activity').selectOption('Off')
  assert.equal(await page.locator('.opening .pattern').count(), 0)
}
