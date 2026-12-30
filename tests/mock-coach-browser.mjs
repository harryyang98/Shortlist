import assert from 'node:assert/strict'
import { navigate } from './navigate.mjs'
export async function mockCoach(page) {
  const requests = []
  await page.route('http://127.0.0.1:5190/analyze', (route) => {
    const data = route.request().postDataJSON()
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
    return route.fulfill({ json, headers: { 'Access-Control-Allow-Origin': '*' } })
  })
  await page.evaluate(() =>
    localStorage.setItem('shortlist.localAI.v2', JSON.stringify({ engine: 'qwen' })),
  )
  await page.reload()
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
