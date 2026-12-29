import assert from 'node:assert/strict'

export async function checkWatchlist(page, origin) {
  const endpoint = origin + '/api/v1/discovery'
  const post = (path, body) =>
    fetch(endpoint + '/' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  const get = async () => (await fetch(endpoint)).json()
  const watch = {
    company: 'Example Labs',
    provider: 'Greenhouse',
    board: 'synthetic',
    permitted: true,
  }
  for (const invalid of [
    { provider: 'Unknown' },
    { board: '../unsafe' },
    { board: 'evil.com' },
    { permitted: false },
  ]) {
    assert.equal((await post('watches', { ...watch, ...invalid })).status, 400)
  }
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
  await page.getByText('Company watchlist · 0').click()
  await page.getByLabel('Employer name').fill(watch.company)
  await page.getByLabel('Board identifier').fill(watch.board)
  await page.getByLabel(/I have permission/).check()
  await click('Follow company')
  await page.getByRole('button', { name: 'Unfollow Example Labs' }).waitFor()
  assert.equal((await post('watches', watch)).status, 409)
  assert.equal(
    (await post('watches', { ...watch, provider: 'Lever', company: 'West Coast' })).status,
    200,
  )
  let data = await get()
  for (let attempt = 0; data.jobs.length !== 3 && attempt < 40; attempt++) {
    await new Promise((r) => setTimeout(r, 300))
    data = await get()
  }
  assert.equal(data.jobs.length, 3, JSON.stringify(data.feeds))
  const gh = data.jobs.find((x) => x.source === 'Greenhouse:synthetic')
  const lever = data.jobs.find((x) => x.source === 'Lever:synthetic')
  assert.equal(gh.opening.company, 'Example Labs')
  assert.equal(gh.opening.description, 'Build React & SQL dashboards')
  assert.equal(gh.opening.mode, 'Remote')
  assert.equal(lever.opening.max, 142000)
  assert.equal(lever.opening.period, 'yearly')
  assert.match(lever.opening.description, /Python and Spark/)
  const lead = {
    company: 'Demo Labs',
    role: 'Senior Software Engineer',
    platform: 'Indeed',
    url: 'https://ca.indeed.com/viewjob?jk=abc123&from=share',
    location: 'Canada',
    description: '',
  }
  assert.equal(
    (await post('leads', { ...lead, url: 'https://indeed.com.evil.example/viewjob?jk=abc123' }))
      .status,
    400,
  )
  assert.equal((await post('leads', { ...lead, url: 'https://indeed.com/viewjob' })).status, 400)
  assert.equal((await post('leads', lead)).status, 200)
  assert.equal(
    (await post('leads', { ...lead, url: 'https://www.indeed.com/viewjob?jk=abc123' })).status,
    409,
  )
  assert.equal(
    (await post('leads', { ...lead, url: '', description: 'Text only vacancy' })).status,
    200,
  )
  await page.getByText('Import from LinkedIn or Indeed', { exact: true }).click()
  await page.getByLabel('Hiring company').fill('North Shore')
  await page.getByLabel('Position title').fill('Backend Engineer')
  await page
    .getByLabel('Job link')
    .fill('https://www.linkedin.com/jobs/view/backend-98765/?trk=mail')
  await click('Import to discovery')
  await page.getByText(/Added to discovery/).waitFor()
  await page.getByText('Discover jobs · 6', { exact: true }).waitFor()
  const state = await get()
  assert.equal(
    state.jobs.find((j) => j.source === 'LinkedIn').opening.url,
    'https://www.linkedin.com/jobs/view/98765',
  )
  await page.getByText('Ranking preferences & reminders', { exact: true }).click()
  await page.getByLabel('Titles, comma separated').fill('Backend')
  await click('Save ranking')
  await page.getByText('Ranking saved.').waitFor()
  assert.equal((await get()).ranking.preferences.roles, 'Backend')
  await page.getByRole('button', { name: /Today's picks/ }).click()
  await page.locator('.discovery section').filter({ hasText: 'North Shore' }).waitFor()
  assert.equal((await (await fetch(origin + '/api/v1/applications')).json()).items.length, 0)
  await click('All openings')
  await click('Unfollow West Coast')
  await page.getByRole('button', { name: 'Unfollow West Coast' }).waitFor({ state: 'detached' })
  await click('Unfollow Example Labs')
  await page.getByRole('button', { name: 'Unfollow Example Labs' }).waitFor({ state: 'detached' })
  assert.ok(!(await get()).jobs.some((j) => j.source.startsWith('Greenhouse')))
  assert.equal(
    (await post('watches', { ...watch, company: 'Cloud Test', provider: 'Ashby' })).status,
    200,
  )
  let cloud = []
  for (let attempt = 0; attempt < 50; attempt++) {
    const snapshot = await get()
    cloud = snapshot.jobs.filter((j) => j.source === 'Ashby:synthetic')
    if (cloud.length) {
      const added = snapshot.watches.find((w) => w.source === 'Ashby:synthetic')
      assert.equal(
        (await fetch(endpoint + '/watches/' + added.id, { method: 'DELETE' })).status,
        204,
      )
      break
    }
    await new Promise((r) => setTimeout(r, 300))
  }
  assert.equal(cloud.length, 1)
  assert.equal(cloud[0].opening.mode, 'On-site')
  assert.equal(cloud[0].opening.role, 'Cloud Developer')
  for (const j of state.jobs.filter((j) => j.manualId))
    assert.equal((await fetch(endpoint + '/leads/' + j.manualId, { method: 'DELETE' })).status, 204)
}
