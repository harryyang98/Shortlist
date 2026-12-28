import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

export async function checkImport(page, endpoint, board) {
  const rows = page.locator('.row')
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const upload = (data) =>
    page.locator('input[type=file]').setInputFiles({
      name: 'backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(data)),
    })
  const readBoard = async () => (await fetch(endpoint)).json()
  const initial = await readBoard()
  assert.deepEqual(initial.jobs, [], 'Use an empty disposable board')
  const dialog = page.getByRole('dialog', { name: 'Import preview' })
  const confirmImport = dialog.getByRole('button', { name: 'Import 1 new' })
  let writes = 0
  page.on('request', (request) => {
    if (request.method() === 'PUT' && request.url() === endpoint) writes++
  })
  await upload([...board.jobs, null])
  await dialog.getByText(/Invalid backup/).waitFor()
  assert.ok(await confirmImport.isDisabled())
  assert.equal(await rows.count(), 0)
  assert.deepEqual(await readBoard(), initial)
  await click('Cancel')
  await page
    .locator('input[type=file]')
    .setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{') })
  await page.getByText(/Invalid backup/).waitFor()
  assert.equal(await dialog.count(), 0)
  const mixed = [
    board.jobs[0],
    board.jobs[0],
    { ...board.jobs[0], stage: 'Offer', notes: 'New notes' },
  ]
  await upload(mixed)
  await dialog.waitFor()
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 375)
  assert.ok(await confirmImport.isDisabled())
  await click('Conflict 1')
  await dialog.locator('summary').click()
  await dialog.getByText('New notes', { exact: true }).waitFor()
  const download = page.waitForEvent('download')
  await click('Download skipped rows')
  const report = JSON.parse(await readFile(await (await download).path(), 'utf8'))
  assert.deepEqual(
    report.map((row) => row.row),
    [2, 3],
  )
  assert.deepEqual(report[1].incoming, mixed[2])
  await page.keyboard.press('Escape')
  await dialog.waitFor({ state: 'detached' })
  assert.deepEqual(await readBoard(), initial)
  assert.equal(writes, 0)
  await upload(mixed)
  await dialog.getByRole('checkbox').check()
  const concurrent = await fetch(endpoint, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(initial),
  })
  assert.equal(concurrent.status, 200)
  const latest = await concurrent.json()
  await confirmImport.click()
  await dialog.getByText(/Another tab/).waitFor()
  assert.deepEqual(await readBoard(), latest)
  assert.ok(await confirmImport.isDisabled())
  assert.equal(writes, 1)
  await click('Cancel')
  await click('My board')
  await page.locator('main[aria-busy=false]').waitFor()
  await upload(mixed)
  await dialog.getByRole('checkbox').check()
  await confirmImport.click()
  await page.getByText(/Imported 1 application. Skipped 2/).waitFor()
  assert.equal(writes, 2)
  assert.equal(await rows.count(), 1)
  assert.deepEqual((await readBoard()).jobs, board.jobs)
  const exported = page.waitForEvent('download')
  await click('Export JSON')
  await page.locator('input[type=file]').setInputFiles(await (await exported).path())
  await dialog.getByText('No new applications to import.').waitFor()
  assert.ok(await dialog.getByRole('button', { name: 'Import 0 new' }).isDisabled())
  await click('Cancel')
  assert.equal(writes, 2)
}
