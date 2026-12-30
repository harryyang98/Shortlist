import { navigate } from './navigate.mjs'
import { standardStages } from '../client/stages.ts'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const a = 'a'.repeat(64),
  b = 'b'.repeat(64)
const hash = (key) => createHash('sha256').update(key).digest('hex')
if (process.argv[2] === 'config') {
  console.log(JSON.stringify({ alpha: hash(a), beta: hash(b) }))
  process.exit(0)
}
const origin = process.env.TEST_ORIGIN
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/)
const call = (key, path, method = 'GET', body, headers = {}) =>
  fetch(origin + '/api/' + path, {
    method,
    redirect: 'error',
    headers: {
      ...(key ? { Authorization: 'Bearer ' + key } : {}),
      'Content-Type': 'application/json',
      ...headers,
    },
    body: JSON.stringify(body),
  })
const jobs = 'v1/applications',
  library = 'v1/resumes'
if (process.argv[2] === 'restored') {
  assert.equal((await call(a, 'board')).status, 401)
  const response = await call(b, 'board')
  assert.equal(response.headers.get('X-Shortlist-Disposable'), '1')
  assert.equal((await response.json()).jobs[0].company, 'Isolated')
  assert.equal(
    (await (await call(b, library)).json()).versions[0].body,
    'Only the synthetic account can read this',
  )
  const application = (await (await call(b, jobs)).json()).items[0]
  assert.equal(application.packets.length, 1)
  const packet = await (
    await call(b, jobs + '/' + application.id + '/packets/' + application.packets[0].version)
  ).json()
  assert.equal(packet.applicationId, application.id)
  assert.equal(packet.letterText, 'Recovery letter')
  assert.equal(packet.resumeText, 'Only the synthetic account can read this')
  const recovered = await (await call(b, 'v1/career')).json()
  assert.equal(recovered.profile.values.name, 'Recovery profile')
  assert.equal((await (await call(b, 'v1/letters')).json()).versions[0].body, 'Recovery letter')
  assert.equal((await call(a, 'v1/career')).status, 401)
  console.log('Restored member data, decryption and deletion marker passed.')
  process.exit(0)
}
const settings = 'v1/stages'
for (const path of [
  settings,
  'board',
  jobs,
  library,
  'v1/discovery',
  'v1/letters',
  'v1/career',
  'v1/resumes/labels',
]) {
  assert.equal((await call('', path)).status, 401)
  assert.equal((await call('z'.repeat(64), path)).status, 401)
}
for (const key of [a, b]) {
  const response = await call(key, 'board')
  assert.equal(response.headers.get('X-Shortlist-Disposable'), '1')
  assert.deepEqual((await response.json()).jobs, [])
}
const original = await (await call(a, settings)).json()
const changed = {
  ...original,
  stages: standardStages.map((s, i) => (i ? s : { ...s, name: 'Alpha list' })),
}
assert.equal(
  (await call(a, settings, 'PUT', { ...changed, stages: [...changed.stages, changed.stages[0]] }))
    .status,
  400,
)
assert.equal((await call(a, settings, 'PUT', changed)).status, 200)
assert.equal((await call(a, settings, 'PUT', changed)).status, 409)
assert.deepEqual((await (await call(b, settings)).json()).stages, [])
const feeds = 'v1/discovery'
const watched = await (
  await call(a, feeds + '/watches', 'POST', {
    company: 'Synthetic',
    provider: 'Lever EU',
    board: 'example',
    permitted: true,
  })
).json()
const imported = await (
  await call(a, feeds + '/leads', 'POST', {
    platform: 'LinkedIn',
    company: 'Synthetic',
    role: 'Developer',
    url: '',
    description: 'Private vacancy',
    location: 'Canada',
  })
).json()
assert.ok(watched.id && imported.id)
const ranking = {
  roles: 'Developer',
  skills: 'React',
  location: 'Canada',
  mode: 'Remote',
  cad: '',
  authorization: '',
  level: '',
  alerts: [],
  digest: 'Daily',
}
assert.equal((await call(a, feeds + '/ranking', 'PUT', { preferences: ranking })).status, 204)
assert.equal(
  (await call(b, feeds + '/ranking', 'PUT', { preferences: { ...ranking, digest: 'invalid' } }))
    .status,
  400,
)
const hidden = await (await call(b, feeds)).json()
assert.deepEqual(hidden.watches, [])
assert.deepEqual(
  hidden.jobs.filter((j) => j.manualId || j.source !== 'Jobicy'),
  [],
)
assert.equal(hidden.ranking, null)
assert.equal((await call(b, feeds + '/watches/' + watched.id, 'DELETE')).status, 404)
assert.equal((await call(b, feeds + '/leads/' + imported.id, 'DELETE')).status, 404)
const draft = {
  company: 'Isolated',
  role: 'Developer',
  stage: 'Saved',
  jd: '',
  notes: '',
  url: '',
  until: '',
}
const created = await call(a, jobs, 'POST', draft)
assert.equal(created.status, 201)
const { id } = await created.json()
const version = await (
  await call(a, library, 'POST', { name: 'First', body: 'Private example text' })
).json()
assert.ok(version.id)
const profile = { revision: '00000000-0000-0000-0000-000000000000', values: { name: 'Example' } }
assert.equal((await call(a, 'v1/career/profile', 'PUT', profile)).status, 200)
assert.equal((await call(a, 'v1/career/profile', 'PUT', profile)).status, 409)
const weeklyGoals = { revision: profile.revision, values: { applications: '5', messages: '2' } }
assert.equal(
  (
    await call(a, 'v1/career/goals', 'PUT', {
      ...weeklyGoals,
      values: { applications: '101', messages: '0' },
    })
  ).status,
  400,
)
assert.equal((await call(a, 'v1/career/goals', 'PUT', weeklyGoals)).status, 200)
assert.equal((await call(a, 'v1/career/goals', 'PUT', weeklyGoals)).status, 409)
assert.deepEqual((await (await call(a, 'v1/career')).json()).goals.values, weeklyGoals.values)
assert.deepEqual(await (await call(b, 'v1/career')).json(), {})
const story = {
  question: 'Tell me about a project',
  skill: 'React',
  situation: '',
  task: '',
  action: 'Built it',
  result: 'Faster',
}
const saveStory = (q) =>
  call(a, 'v1/career/stories', 'PUT', {
    revision: profile.revision,
    values: { [id]: JSON.stringify(q) },
  })
assert.equal((await saveStory({ ...story, question: '' })).status, 400)
assert.equal((await saveStory(story)).status, 200)
const org = {
  companyName: 'Sample',
  notes: 'Demo',
  contacts: [{ name: 'Person', channel: 'email', referral: 'Requested' }],
}
const invalidContact = {
  ...org,
  contacts: [{ ...org.contacts[0], last: '2026-04-10', next: '2026-04-09' }],
}
assert.equal(
  (
    await call(a, 'v1/career/companies', 'PUT', {
      revision: profile.revision,
      values: { [id]: JSON.stringify(invalidContact) },
    })
  ).status,
  400,
)
const companies = { revision: profile.revision, values: { [id]: JSON.stringify(org) } }
assert.equal((await call(a, 'v1/career/companies', 'PUT', profile)).status, 400)
assert.equal((await call(a, 'v1/career/companies', 'PUT', companies)).status, 200)
assert.deepEqual(await (await call(b, 'v1/career')).json(), {})
const offer = { employer: 'Example', role: 'Tester', base: 100, currency: 'CAD', notes: '' }
const saveOffer = (base, extra = {}) =>
  call(a, 'v1/career/offers', 'PUT', {
    revision: profile.revision,
    values: { [id]: JSON.stringify({ ...offer, base, ...extra }) },
  })
assert.equal((await saveOffer(100, { quotes: [{ base: -1 }] })).status, 400)
assert.equal((await saveOffer(-1)).status, 400)
assert.equal((await saveOffer(100, { decision: 'unknown' })).status, 400)
assert.equal((await saveOffer(100, { replyBy: '2026-02-30' })).status, 400)
assert.equal(
  (await saveOffer(100, { replyBy: '2026-02-28', decision: 'Negotiating', applicationId: id }))
    .status,
  200,
)
const savedOffer = JSON.parse((await (await call(a, 'v1/career')).json()).offers.values[id])
assert.equal(savedOffer.replyBy, '2026-02-28')
assert.equal(savedOffer.applicationId, id)
const letters = 'v1/letters'
const letter = { name: 'Screening', body: 'Personal cover letter', applicationId: id }
assert.equal((await call(a, letters, 'POST', { ...letter, body: ' ' })).status, 400)
assert.equal((await call(a, letters, 'POST', letter)).status, 200)
const copy = await (await call(a, letters, 'POST', letter)).json()
assert.equal((await (await call(a, letters)).json()).versions[0].version, 2)
assert.deepEqual((await (await call(b, letters)).json()).versions, [])
assert.equal((await call(b, letters + '/' + copy.id, 'DELETE')).status, 404)
const tracking = (patch) =>
  call(
    a,
    jobs + '/' + id + '/tracking',
    'PUT',
    { rounds: [], resumeId: version.id, roleOnly: false, capture: true, ...patch },
    { 'If-Match': '"1"' },
  )
assert.equal((await tracking({})).status, 400)
assert.equal(
  (
    await tracking({
      rounds: [
        {
          kind: 'Coding',
          date: '2099-01-01',
          status: 'Completed',
          notes: '',
          outcome: '',
          followUp: '',
        },
      ],
      capture: false,
    })
  ).status,
  400,
)
assert.equal(
  (await tracking({ setSubmitted: true, submitted: '2025-05-05', letterId: copy.id })).status,
  204,
)
assert.equal((await call(b, jobs + '/' + id + '/packets/2')).status, 404)
assert.equal((await call(a, letters + '/' + copy.id, 'DELETE')).status, 204)
assert.equal(
  (await call(b, feeds + '/ranking', 'PUT', { preferences: ranking, resumeId: version.id })).status,
  400,
)
assert.equal(
  (await call(a, feeds + '/ranking', 'PUT', { preferences: ranking, resumeId: version.id })).status,
  204,
)
assert.equal((await (await call(a, library)).json()).versions[0].body, 'Private example text')
assert.deepEqual((await (await call(b, library)).json()).versions, [])
assert.deepEqual((await (await call(b, jobs)).json()).items, [])
assert.deepEqual((await (await call(b, 'board')).json()).jobs, [])
for (const method of ['GET', 'PUT', 'DELETE']) {
  assert.equal(
    (
      await call(b, jobs + '/' + id, method, method === 'PUT' ? draft : undefined, {
        'If-Match': '"1"',
      })
    ).status,
    404,
  )
}
assert.equal((await call(b, library + '/' + version.id, 'DELETE')).status, 404)
assert.equal((await call(a, 'account', 'DELETE')).status, 400)
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox'] })
try {
  const page = await browser.newPage()
  page.setDefaultTimeout(7000)
  await page.goto(origin + '/#applications')
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
  await click('My board')
  await page.getByLabel('Private access key').fill(a)
  await click('Unlock board')
  await page.getByText('Private account', { exact: true }).click()
  const download = page.waitForEvent('download')
  await click('Export account data')
  const data = JSON.parse(
    await (await import('node:fs/promises')).readFile(await (await download).path(), 'utf8'),
  )
  const { verifyArchive } = await import('../client/archive.ts')
  const restored = await verifyArchive(JSON.stringify(data))
  assert.equal(restored.copies[0].body.letterText, letter.body)
  assert.equal(restored.copies[0].body.letterId, copy.id)
  assert.equal(restored.copies[0].body.resumeText, 'Private example text')
  assert.equal(restored.copies[0].applicationId, id)
  await assert.rejects(verifyArchive(JSON.stringify({ ...data, copies: [] })))
  assert.equal(data.ranking.resumeId, version.id)
  assert.equal(data.watches[0].id, watched.id)
  assert.equal(data.imports[0].manualId, imported.id)
  assert.equal(JSON.parse(data.career.stories.values[id]).result, 'Faster')
  assert.equal(data.career.profile.values.name, 'Example')
  assert.equal(data.letters[0].body, letter.body)
  assert.equal(data.letters[0].applicationId, id)
  assert.equal(data.versions[0].body, 'Private example text')
  assert.equal(data.board.items[0].id, id)
  await page.route('**/api/board', (route) => route.fulfill({ status: 503 }), { times: 1 })
  await click('My board')
  await page.getByText(/Board request failed .503/).waitFor()
  assert.equal(await page.getByLabel('Private access key').count(), 0)
  await page.getByRole('button', { name: 'Edit Developer at Isolated' }).waitFor()
  await click('My board')
  await navigate(page, 'Discover')
  await page.getByText('Company watchlist · 1').waitFor()
  await page.route('**/api/v1/discovery', (route) => route.fulfill({ status: 401 }), { times: 1 })
  await click('Refresh results')
  await page.getByLabel('Private access key').waitFor()
  assert.equal(await page.getByText('Isolated', { exact: true }).count(), 0)
  await page.getByLabel('Private access key').fill(b)
  await click('Unlock board')
  await page.getByText('Private account', { exact: true }).waitFor()
  await navigate(page, 'Discover')
  await page.getByText('Company watchlist · 0').waitFor()
  await page.getByText('Ranking preferences & reminders', { exact: true }).click()
  assert.notEqual(await page.getByLabel('Titles, comma separated').inputValue(), 'Developer')
  assert.equal(await page.locator('.row').count(), 0)
  assert.equal(await page.getByText(/Private vacancy/).count(), 0)
  await page.getByText('Private account', { exact: true }).click()
  await Promise.all([page.waitForEvent('load'), click('Sign out')])
  await click('My board')
  await page.getByLabel('Private access key').waitFor()
} finally {
  await browser.close()
}
assert.equal(
  (await call(a, 'account', 'DELETE', undefined, { 'X-Confirm-Delete': 'DELETE' })).status,
  204,
)
assert.equal((await call(a, 'board')).status, 401)
const baseline = await call(b, jobs, 'POST', draft)
assert.equal(baseline.status, 201)
const restoredId = (await baseline.json()).id
assert.equal(
  (
    await call(b, library, 'POST', {
      name: 'Test encryption',
      body: 'Only the synthetic account can read this',
    })
  ).status,
  200,
)
assert.equal(
  (
    await call(b, 'v1/career/profile', 'PUT', {
      revision: profile.revision,
      values: { name: 'Recovery profile' },
    })
  ).status,
  200,
)
assert.equal(
  (
    await call(b, 'v1/letters', 'POST', {
      name: 'Example',
      body: 'Recovery letter',
      applicationId: restoredId,
    })
  ).status,
  200,
)
const recoveredLetter = (await (await call(b, 'v1/letters')).json()).versions[0]
const recoveredResume = (await (await call(b, library)).json()).versions[0]
assert.equal(
  (
    await call(
      b,
      jobs + '/' + restoredId + '/tracking',
      'PUT',
      {
        setSubmitted: true,
        submitted: '2025-01-01',
        rounds: [],
        roleOnly: false,
        resumeId: recoveredResume.id,
        letterId: recoveredLetter.id,
      },
      { 'If-Match': '"1"' },
    )
  ).status,
  204,
)
console.log('Authenticated access, export, cross-account isolation and deletion passed.')
