import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const origin = process.env.TEST_ORIGIN
assert.equal(origin, 'http://127.0.0.1:5190')
assert.equal(process.env.RUNNER_ENVIRONMENT, 'github-hosted')
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] })
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(15000)
  const response = await page.goto(origin + '/#profile/ai')
  const policy = response.headers()['content-security-policy']
  assert.equal(
    policy
      .split(';')
      .map((s) => s.trim())
      .find((s) => s.startsWith('connect-src')),
    "connect-src 'self' http://127.0.0.1:11434 http://127.0.0.1:8080",
  )
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
  async function login(key) {
    await page.getByLabel('Private access key').fill(key)
    await click('Unlock board')
    await page.getByText('Private account', { exact: true }).waitFor()
    const engine = page.getByLabel('Local AI engine')
    assert.equal(await engine.inputValue(), 'off')
    await click('Find models')
    await page.locator('.model-results button').filter({ hasText: 'smollm2:135m' }).click()
    assert.equal(await engine.inputValue(), 'ollama')
    await page.getByText('Connected to smollm2:135m', { exact: true }).first().waitFor()
    await page.getByText('Writing preferences', { exact: true }).click()
  }
  await click('My board')
  await login('a'.repeat(64))
  const instructions = page.getByLabel('Additional instructions (optional)')
  await instructions.fill('Account A only')
  await click('Save AI settings')
  await page.getByText('AI settings saved.').waitFor()
  assert.equal(
    await page.evaluate(() => JSON.stringify(localStorage).includes('Account A only')),
    false,
  )
  // Exercise the actual OpenAI-compatible endpoint under the app's CSP and browser CORS.
  const model = await page.getByLabel('Installed model').inputValue()
  const result = await page.evaluate(async (model) => {
    const response = await fetch('http://127.0.0.1:11434/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      redirect: 'error',
      credentials: 'omit',
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: 'Say hello.' }],
        max_tokens: 12,
        temperature: 0,
      }),
      signal: AbortSignal.timeout(90000),
    })
    if (!response.ok) throw Error('Local inference returned ' + response.status)
    return (await response.json()).choices[0].message.content
  }, model)
  assert.ok(result.trim())
  await page.route('**/api/board', (route) => route.fulfill({ status: 401 }), { times: 1 })
  await click('My board')
  await login('b'.repeat(64))
  assert.equal(await instructions.inputValue(), '')
  console.log('Chrome verified local Ollama discovery, inference and session isolation.')
} finally {
  await browser.close()
}
