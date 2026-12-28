import assert from 'node:assert/strict'

export async function checkFavicon(page) {
  const icon = page.locator('link[rel="icon"]')
  assert.equal(await icon.count(), 1)
  const url = await icon.evaluate((link) => link.href)
  assert.equal(url, new URL('./favicon.svg', page.url()).href)
  // Chromium can skip favicon requests in headless mode. Decode it explicitly.
  const result = await page.evaluate(async (src) => {
    const response = await fetch(src)
    const image = new Image()
    image.src = src
    await image.decode()
    return [
      response.status,
      response.headers.get('content-type')?.split(';')[0],
      image.naturalWidth,
      image.naturalHeight,
    ]
  }, url)
  assert.deepEqual(result, [200, 'image/svg+xml', 32, 32])
}
