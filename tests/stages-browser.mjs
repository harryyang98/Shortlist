import assert from 'node:assert/strict'

export async function checkStages(page, demo) {
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  await click('Customize')
  const name = page.getByLabel('Stage name 1', { exact: true })
  await name.fill('applied')
  await click('Save stages')
  await page.getByText('Each stage needs a unique name.').waitFor()
  await name.fill('Wishlist')
  await click('+ Add stage')
  await page.getByLabel('Stage name 7').fill('Technical screen')
  await page.getByLabel('Stage type 7').selectOption('Interview')
  await page.getByLabel('Stage color 7').fill('#ab32cb')
  assert.ok(await page.locator('.stage-editor').evaluate((el) => el.scrollWidth <= el.clientWidth))
  await click('Save stages')
  const entry = page.locator('.legend button').filter({ hasText: 'Technical screen' })
  await entry.waitFor()
  assert.equal(
    await entry.locator('i').evaluate((i) => i.style.backgroundColor),
    'rgb(171, 50, 203)',
  )
  if (!demo) {
    await page.reload()
    await click('My board')
    await entry.waitFor()
    await page.locator('.legend').getByText('Wishlist').waitFor()
    return
  }
  const stage = page.getByLabel('Cedar Labs stage')
  await stage.selectOption({ label: 'Technical screen' })
  assert.equal(await entry.locator('strong').innerText(), '1')
  assert.equal(await stage.evaluate((el) => el.style.borderLeftColor), 'rgb(171, 50, 203)')
  await entry.click()
  assert.equal(await page.locator('.row').count(), 1)
  assert.equal(await page.getByLabel('Filter stage').inputValue(), await stage.inputValue())
  await click('Clear chart filters')
  await click('Edit Backend Engineer at Cedar Labs')
  assert.equal(await page.locator('#stage option:checked').innerText(), 'Technical screen')
  await click('Cancel')
  await click('Customize')
  assert.equal(
    await page.getByRole('button', { name: 'Remove stage Technical screen' }).isDisabled(),
    true,
  )
  await page.getByLabel('Stage name 7').fill('Onsite')
  await click('Save stages')
  await click('Details for Backend Engineer at Cedar Labs')
  await page.locator('.timeline').getByText('Onsite').waitFor()
  await click('Close')
  await click('Reset demo')
  assert.equal(await page.locator('.legend button').count(), 6)
}
