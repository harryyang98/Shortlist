export async function navigate(page, name) {
  const link = page.getByRole('link', { name, exact: true })
  if (!(await link.isVisible())) await page.locator('.pages .more').click()
  await link.click()
  await page
    .locator('.pages [aria-current="page"]')
    .filter({ hasText: name })
    .waitFor({ state: 'attached' })
}
