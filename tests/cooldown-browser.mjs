import assert from 'node:assert/strict'

export async function checkCooldowns(browser, origin) {
  // Use historical transitions so changes in future time-zone policy cannot change these cases.
  for (const [start, eligible, hours] of [
    ['2024-02-28T00:00:00-08:00', '2024-02-29', 24],
    ['2024-03-10T00:00:00-08:00', '2024-03-11', 23],
    ['2024-11-03T00:00:00-07:00', '2024-11-04', 25],
  ]) {
    const page = await browser.newPage({ timezoneId: 'America/Vancouver' })
    page.setDefaultTimeout(3500)
    try {
      const time = Date.parse(start)
      await page.clock.install({ time: time - 60000 })
      await page.clock.pauseAt(time)
      await page.goto(origin + '/#applications')
      const button = (name) => page.getByRole('button', { name, exact: true })
      await button('Edit Backend Engineer at Cedar Labs').click()
      await page.locator('#stage').selectOption('Rejected')
      await page.getByLabel('Reapply from').fill(eligible)
      await button('Save application').click()
      const list = page.locator('.row .alert', { hasText: 'Reapply from ' + eligible })
      const editor = page.locator('.editor .alert', {
        hasText: 'Company cooldown until ' + eligible,
      })
      await list.waitFor()
      await button('+ Add job').click()
      await page.getByLabel('Company', { exact: true }).fill(' CEDAR   labs ')
      const notes = page.getByLabel('Notes')
      await notes.fill('Keep my draft')
      await editor.waitFor()
      await page.clock.fastForward(hours * 3600000 - 1000)
      assert.equal(await list.count(), 1)
      assert.equal(await editor.count(), 1)
      await page.clock.runFor(1000)
      await list.waitFor({ state: 'detached' })
      await editor.waitFor({ state: 'detached' })
      assert.equal(await notes.inputValue(), 'Keep my draft')

      if (hours === 24) {
        // A suspended tab can miss its timeout. Jump the clock without running timers.
        await page.clock.setSystemTime(time)
        await page.evaluate(() => window.dispatchEvent(new Event('pageshow')))
        await list.waitFor()
        await editor.waitFor()
        await page.clock.setSystemTime(time + 48 * 3600000)
        await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
        await list.waitFor({ state: 'detached' })
        await editor.waitFor({ state: 'detached' })
        assert.equal(await notes.inputValue(), 'Keep my draft')
      }
    } finally {
      await page.close()
    }
  }
}
