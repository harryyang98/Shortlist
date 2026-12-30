import assert from 'node:assert/strict'
import { navigate } from './navigate.mjs'
export async function mockCoach(page) {
  const requests = []
  await page.route('http://127.0.0.1:8080/v1/chat/completions', (route) => {
    const payload = route.request().postDataJSON()
    assert.equal(payload.model, 'large')
    const data = JSON.parse(payload.messages[1].content)
    requests.push(data)
    const json = data.interview
      ? {
          question: 'How did you deploy your service?',
          followUp: 'What changed?',
          guidance: 'Give a specific example.',
        }
      : data.screening
        ? { first: 'E1' }
        : { feedback: 'Describe the release.', star: 'Result', next: 'What did you measure?' }
    return route.fulfill({
      json: { choices: [{ message: { content: JSON.stringify(json) } }] },
      headers: { 'Access-Control-Allow-Origin': '*' },
    })
  })
  const calls = []
  for (const [endpoint, json] of [
    ['8080/v1/models', { data: [{ id: 'small' }, { id: 'large' }] }],
    ['11434/api/tags', { models: [] }],
  ]) {
    await page.route('http://127.0.0.1:' + endpoint, (route) => {
      calls.push(endpoint)
      return route.fulfill({ json, headers: { 'Access-Control-Allow-Origin': '*' } })
    })
  }
  await navigate(page, 'Profile')
  await page.getByText('AI settings', { exact: true }).first().click()
  const engine = page.getByLabel('Local AI engine')
  const save = page.getByRole('button', { name: 'Save AI settings' })
  assert.equal(await engine.inputValue(), 'off')
  assert.doesNotMatch(await page.locator('.ai-settings').innerText(), /Qwen|Download/)
  assert.deepEqual(calls, [])
  await engine.selectOption('ollama')
  await page.getByText(/No local chat models found/).waitFor()
  assert.ok(await save.isDisabled())
  assert.deepEqual(calls, ['11434/api/tags'])
  const check = page.getByRole('button', { name: 'Test connection', exact: true })
  await check.click()
  await page.getByText(/Server reached.*Ollama.*11434/).waitFor({ timeout: 3000 })
  assert.ok(await save.isDisabled())
  await engine.selectOption('off')
  assert.equal(await page.getByText(/Server reached/).count(), 0)
  await page.getByRole('button', { name: 'Find models' }).click()
  const results = page.getByRole('region', { name: 'Local model results' })
  await results.getByText('small', { exact: true }).waitFor()
  assert.equal(await engine.inputValue(), 'off')
  const file = page.getByLabel('GGUF file')
  await file.setInputFiles({
    name: 'bad.gguf',
    mimeType: 'application/octet-stream',
    buffer: Buffer.alloc(32),
  })
  await page.getByText(/readable .gguf model file/).waitFor()
  await file.setInputFiles({
    name: 'my chat.gguf',
    mimeType: 'application/octet-stream',
    buffer: Buffer.from('GGUF' + '0'.repeat(32)),
  })
  await results.getByText('my chat.gguf', { exact: true }).waitFor()
  assert.equal(await engine.inputValue(), 'off')
  await results.getByRole('button', { name: /large.*Use model/ }).click()
  const model = page.getByLabel('Installed model')
  assert.equal(await engine.inputValue(), 'llama')
  await page.getByText('Connected to large').waitFor()
  await check.click()
  await page.getByText(/Connection test passed.*llama\.cpp.*8080/).waitFor({ timeout: 3000 })
  assert.equal(requests.length, 0)
  await page.route('http://127.0.0.1:8080/v1/models', (route) => route.abort(), { times: 1 })
  await check.click()
  await page.getByText(/Connection test failed.*llama\.cpp.*8080/).waitFor({ timeout: 3000 })
  assert.ok(await save.isDisabled())
  await check.click()
  await page.getByText(/Connection test passed.*llama\.cpp.*8080/).waitFor({ timeout: 3000 })
  await save.click()
  await page.getByText('AI settings saved.').waitFor()
  await page.reload()
  assert.equal(await engine.inputValue(), 'llama')
  await page.getByText('Connected to large').waitFor()
  assert.equal(await model.inputValue(), 'large')
  await navigate(page, 'Today')
  await page
    .locator('.weekly-plan')
    .getByText(/Practice for coding · Cedar Labs/)
    .click()
  const modal = page.locator('.detail')
  await modal.getByText('Practice with local AI', { exact: true }).click()
  await modal.getByText('Generate practice questions', { exact: true }).click()
  await modal.locator('.mock summary').click()
  for (let i = 0; i < 3; i++) {
    await modal.getByLabel('Your practice answer').fill('My synthetic answer ' + i)
    await modal.getByText('Get feedback', { exact: true }).click()
    await modal
      .locator('.mock summary')
      .filter({ hasText: i + 1 + '/3' })
      .waitFor()
  }
  await modal.getByText('Add practice summary to notes').click()
  assert.match(await modal.getByLabel('Interview notes').inputValue(), /3\/3 completed/)
  assert.equal(requests.length, 4)
  assert.deepEqual(Object.keys(requests[1]).sort(), ['answer', 'mock', 'question'])
  assert.notEqual(requests[2].question, requests[3].question)
  assert.ok(await modal.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  await modal.locator('.resume > summary').click()
  await modal.getByLabel('Resume text').fill('I managed cloud deployments.')
  await modal.getByText('Answer a screening question').click()
  await modal.getByLabel('Screening question', { exact: true }).fill('What did you manage?')
  await modal.getByText('Draft with local AI', { exact: true }).click()
  await modal.getByText(/Draft assembled from/).waitFor()
  assert.equal(
    await modal.getByLabel('Screening answer').inputValue(),
    'I managed cloud deployments.',
  )
  assert.deepEqual(requests.at(-1), {
    screening: 'What did you manage?',
    sources: { E1: 'I managed cloud deployments.' },
  })
}
