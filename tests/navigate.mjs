export async function navigate(page, name) {
  const link = page.getByRole('link', { name, exact: true })
  await link.click()
  await page.locator('.pages [aria-current="page"]').filter({ hasText: name }).waitFor()
}
