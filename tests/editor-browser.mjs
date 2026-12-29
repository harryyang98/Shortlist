import assert from 'node:assert/strict'
import { job } from './cases.mjs'

async function focused(locator) {
  await locator.waitFor()
  assert.ok(
    await locator.evaluate((el) => document.activeElement === el),
    'Expected focus on ' + locator,
  )
}

export async function checkEditor(browser, origin) {
  const page = await browser.newPage({ viewport: { width: 375, height: 810 } })
  page.setDefaultTimeout(4500)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const button = (name) => page.getByRole('button', { name, exact: true })
  const press = (key) => page.keyboard.press(key)
  const editor = page.getByRole('dialog', { name: 'Application editor' })
  const guarded = () =>
    page.evaluate(() => !window.dispatchEvent(new Event('beforeunload', { cancelable: true })))
  const company = editor.getByLabel('Company', { exact: true })
  const notes = editor.getByLabel('Notes')
  const add = button('+ Add job')
  const keep = button('Keep editing')
  const save = button('Save application')
  try {
    await page.goto(origin + '/#applications')
    await add.press('Enter')
    await focused(company)
    await press('Escape')
    await editor.waitFor({ state: 'detached' })
    await focused(add)

    await press('Enter')
    const options = page.getByRole('listbox')
    await company.fill('ced')
    await options.waitFor()
    await press('Escape')
    await options.waitFor({ state: 'detached' })
    await focused(company)
    assert.equal(await company.inputValue(), 'ced')
    await press('ArrowDown')
    assert.equal(
      await company.getAttribute('aria-activedescendant'),
      await page.getByRole('option', { selected: true, name: 'Cedar Labs' }).getAttribute('id'),
    )
    await press('Enter')
    assert.equal(await company.inputValue(), 'Cedar Labs')
    await press('Tab')
    const role = editor.getByLabel('Role', { exact: true })
    await focused(role)
    await role.fill('backend')
    await page.getByRole('option', { name: 'Backend Engineer' }).click()
    assert.equal(await role.inputValue(), 'Backend Engineer')
    await role.fill('eng')
    await options.waitFor()
    await press('Tab')
    assert.equal(await role.inputValue(), 'eng')
    await role.fill('')
    await company.fill('Draft')
    assert.equal(await guarded(), true)
    await press('Escape')
    await focused(keep)
    await press('Tab')
    await focused(button('Discard changes'))
    await press('Shift+Tab')
    await focused(keep)
    await press('Escape')
    await focused(company)
    assert.equal(await company.inputValue(), 'Draft')
    await button('Cancel').click()
    await focused(keep)
    await press('Enter')
    await focused(button('Cancel'))
    await company.fill('')
    assert.equal(await guarded(), false)
    await press('Escape')
    await editor.waitFor({ state: 'detached' })
    await focused(add)

    const edit = button('Edit Backend Engineer at Cedar Labs')
    await edit.press('Enter')
    await notes.fill('Do not lose this draft')
    await press('Escape')
    await focused(keep)
    await press('Enter')
    await focused(notes)
    assert.equal(await notes.inputValue(), 'Do not lose this draft')
    await button('Cancel').click()
    await button('Discard changes').click()
    await focused(edit)
    await edit.click()
    assert.equal(await notes.inputValue(), '')
    await button('Delete').click()
    await focused(keep)
    await press('Escape')
    await focused(button('Delete'))
    assert.equal(await page.locator('.row').count(), 12)
    await button('Delete').click()
    await press('Tab')
    await focused(button('Delete application'))
    await press('Enter')
    await editor.waitFor({ state: 'detached' })
    await focused(add)
    assert.equal(await page.locator('.row').count(), 11)

    let writes = 0
    let release
    const delayed = new Promise((resolve) => {
      release = resolve
    })
    let board = { revision: '819523b6-16af-4903-8f2c-3ec2c32cdfc3', jobs: [job] }
    await page.route('**/api/board', async (route) => {
      if (route.request().method() === 'PUT') {
        writes++
        if (writes === 1)
          return route.fulfill({
            status: 400,
            json: { errors: { 'jobs[0].notes': ['Review these notes.'] } },
          })
        if (writes === 2) return route.fulfill({ status: 503 })
        if (writes === 4) return route.fulfill({ status: 503 })
        await delayed
        board = {
          ...route.request().postDataJSON(),
          revision: '5e42575d-8d11-4cd2-906b-9da4ad26ca91',
        }
      }
      await route.fulfill({ json: board })
    })
    await button('My board').click()
    await add.click()
    await company.fill('ced')
    assert.equal(await company.getAttribute('aria-expanded'), 'false')
    await company.fill('tes')
    await page.getByRole('option', { name: 'Test', exact: true }).waitFor()
    await press('Escape')
    await press('Escape')
    await button('Discard changes').click()
    assert.equal(writes, 0)
    const editTest = button('Edit Testing at Test')
    await editTest.click()
    await notes.fill('First attempt')
    await save.click()
    await editor.getByText('Review these notes.').waitFor()
    await focused(notes)
    assert.equal(await notes.getAttribute('aria-invalid'), 'true')
    assert.equal(await notes.inputValue(), 'First attempt')
    await notes.fill('Corrected text')
    await save.click()
    const failure = editor.getByText(/503/)
    await focused(failure)
    assert.equal(await notes.inputValue(), 'Corrected text')
    await save.click()
    await editor.getByText('Saving…').waitFor()
    await press('Escape')
    assert.ok(await editor.isVisible())
    assert.ok(await save.isDisabled())
    release()
    await editor.waitFor({ state: 'detached' })
    await focused(editTest)
    assert.equal(board.jobs[0].notes, 'Corrected text')
    assert.equal(writes, 3)
    await editTest.press('Enter')
    await notes.fill('Still editing')
    await button('Delete').press('Enter')
    await button('Delete application').press('Enter')
    await focused(failure)
    assert.equal(await notes.inputValue(), 'Still editing')
    assert.equal(writes, 4)
    await press('Escape')
    await button('Discard changes').press('Enter')
    await focused(editTest)
    assert.deepEqual(errors, [])
  } finally {
    await page.close()
  }
}
