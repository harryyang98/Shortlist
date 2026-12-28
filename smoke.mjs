import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'

const origin=process.env.TEST_ORIGIN
assert.ok(origin, 'Use a disposable test server')
const browser=await chromium.launch({channel:'chrome',args:['--no-sandbox']})
try {
  const page=await browser.newPage()
  page.setDefaultTimeout(8000)
  page.on('pageerror',error=>console.error(error))
  await page.goto(origin)
  const rows=page.locator('.row')
  const click=name=>page.getByRole('button',{name,exact:true}).first().click()
  await rows.first().waitFor()
  assert.equal(await rows.count(),12)
  await page.locator('.legend button').nth(2).click()
  assert.equal(await rows.count(),2)
  await page.locator('.ring').click()
  await page.locator('.bar').first().click()
  assert.equal(await rows.count(),6)
  await page.locator('.ring').click()
  for(const width of [1280,375]){
    await page.setViewportSize({width,height:840})
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width)
  }
  await click('My board')
  await page.getByText(/Add your first job/).waitFor()
  await click('+ Add job')
  await page.getByLabel('Company',{exact:true}).fill('UI Example')
  await page.getByLabel('Role',{exact:true}).fill('Test Engineer')
  await click('Save application')
  await rows.first().waitFor()
  await page.reload()
  await click('My board')
  await page.getByText('Test Engineer',{exact:true}).waitFor()
  assert.equal(await rows.count(),1)
  await click('Edit')
  page.once('dialog',dialog=>dialog.accept())
  await click('Delete')
  await page.getByText(/Add your first job/).waitFor()
  console.log('Desktop and mobile layout, filters, isolated boards and persistence passed.')
} finally {
  await browser.close()
}
