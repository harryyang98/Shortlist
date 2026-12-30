import { standardStages } from '../client/stages.ts'
import { checkLifecycle } from './lifecycle.mjs'
import assert from 'node:assert/strict'
import { disposableOrigin } from './disposable.mjs'
import { valid, job } from './cases.mjs'

const origin = process.env.TEST_ORIGIN
const seed = valid.map((j, i) => ({ ...j, notes: 'Synthetic migration fixture ' + i + ' 🧪' }))
// Valid in the browser, over 16 MiB if every Chinese character is escaped.
for (let i = 0; i < 30; i++)
  seed.push({ ...job, company: 'Unicode ' + i, url: '', jd: '中'.repeat(99990) + '🧪<>&\n' })
const legacyStage = { id: 'Saved:' + 'b'.repeat(32), name: 'Research', color: '#127958' }
seed.at(-1).stage = legacyStage.id
// Exercise the exact quota using six-byte JSON control escapes.
const quota = 16777216
const wire = () => Buffer.byteLength(JSON.stringify({ revision: '0'.repeat(36), jobs: seed }))
for (let i = 0; i < 13; i++)
  seed.push({ ...job, company: 'Boundary ' + i, url: '', until: '', jd: '' })
let remaining = quota - wire()
for (const item of seed.slice(-13)) {
  const count = Math.min(99990, Math.floor(remaining / 6))
  item.jd = '\u0001'.repeat(count)
  remaining -= 6 * count
}
seed.at(-1).jd += 'x'.repeat(remaining)
assert.equal(wire(), quota)
const url = origin + '/api/board'
async function send(url, method, body, tag) {
  return fetch(url, {
    method,
    redirect: 'error',
    headers: { 'Content-Type': 'application/json', ...(tag ? { 'If-Match': tag } : {}) },
    body: JSON.stringify(body),
  })
}
if (process.argv[2] === 'projected') {
  const result = await fetch(url)
  assert.equal(result.headers.get('X-Shortlist-Storage'), null)
  const { jobs } = await result.json()
  assert.equal(jobs.length, 1)
  assert.equal(jobs[0].role, 'Updated engineer')
  assert.equal(jobs[0].stage, 'Interview')
  assert.equal(jobs[0].notes, 'Migration test 🧪')
} else if (process.argv[2] === 'seed') {
  await disposableOrigin()
  const { revision } = await (await fetch(url)).json()
  const settings = origin + '/api/v1/stages'
  const config = await (await fetch(settings)).json()
  const initial = await send(settings, 'PUT', {
    revision: config.revision,
    stages: [...standardStages, legacyStage],
  })
  assert.equal(initial.status, 200)
  assert.equal((await send(url, 'PUT', { revision, jobs: seed })).status, 200)
  assert.equal(
    (
      await send(settings, 'PUT', {
        revision: (await initial.json()).revision,
        stages: standardStages,
      })
    ).status,
    400,
  )
} else {
  assert.match(origin, /^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/)
  const check = await fetch(url, { redirect: 'error' })
  assert.equal(check.headers.get('X-Shortlist-Disposable'), '1')
  assert.equal(check.headers.get('X-Shortlist-Storage'), 'relational')
  const board = await check.json()
  assert.deepEqual(board.jobs, seed)
  assert.equal((await send(url, 'PUT', board)).status, 409)
  const path = origin + '/api/v1/applications'
  const list = async (query = '') => (await fetch(path + query)).json()
  const { items } = await list()
  assert.deepEqual(
    items.map((x) => x.job),
    seed,
  )
  assert.ok(items.every((x) => x.history.length === 1 && x.history[0].at === null))
  const edge = items.at(-1)
  assert.equal(
    (await send(path + '/' + edge.id, 'PUT', { ...edge.job, notes: 'x' }, '"1"')).status,
    413,
  )
  assert.equal(
    (
      await send(
        path + '/' + edge.id + '/tracking',
        'PUT',
        { until: '2028-02-29', rounds: [], roleOnly: false },
        '"1"',
      )
    ).status,
    413,
  )
  assert.equal((await list('?search=UNICODE&offset=1&limit=1')).items[0].job.company, 'Unicode 1')
  assert.equal((await list('?search=%25_')).items.length, 0)
  const [a, b] = items
  const put = (item, change, tag) =>
    send(path + '/' + item.id, 'PUT', { ...item.job, ...change }, tag)
  assert.equal((await put(a, {})).status, 428)
  const tag = '"1"'
  const race = await Promise.all([
    put(a, { stage: 'Interview', notes: 'a' }, tag),
    put(b, { notes: 'Changed' }, tag),
  ])
  assert.deepEqual(
    race.map((r) => r.status),
    [200, 200],
  )
  const first = race.find((r) => r.headers.get('X-Shortlist-Previous') === board.revision)
  assert.ok(first)
  assert.ok(
    race.some(
      (r) => r.headers.get('X-Shortlist-Previous') === first.headers.get('X-Shortlist-Revision'),
    ),
  )
  assert.equal((await race[0].json()).history.length, 2)
  assert.equal((await race[1].json()).history.length, 1)
  const conflict = await Promise.all([
    put(a, { notes: 'a', stage: 'Interview' }, '"2"'),
    put(a, { notes: 'b', stage: 'Interview' }, '"2"'),
  ])
  assert.deepEqual(conflict.map((r) => r.status).sort(), [200, 412])
  assert.equal((await list('?stage=Interview&limit=1')).items[0].id, a.id)
  const latest = await list()
  const batch = { revision: latest.revision, jobs: [{ ...job, url: '', company: 'New' }, job] }
  assert.equal((await send(path + '/import', 'POST', batch)).status, 400)
  assert.deepEqual(await list(), latest)
  const unicode = latest.items.find((x) => x.job.company === 'Unicode 29')
  const updated = await put(unicode, { notes: 'Edited 🧪' }, '"1"')
  assert.equal(updated.status, 200)
  unicode.version = (await updated.json()).version
  for (const x of latest.items)
    assert.equal(
      (await send(path + '/' + x.id, 'DELETE', undefined, '"' + x.version + '"')).status,
      204,
    )
  await disposableOrigin()
  const resumes = origin + '/api/v1/resumes'
  const goals = origin + '/api/v1/career/goals'
  const targets = {
    revision: '00000000-0000-0000-0000-000000000000',
    values: { applications: '5', messages: '2' },
  }
  for (const values of [
    { applications: '101', messages: '2' },
    { applications: '5', messages: '0' },
  ]) {
    assert.equal((await send(goals, 'PUT', { ...targets, values })).status, 400)
  }
  assert.equal((await send(goals, 'PUT', targets)).status, 200)
  assert.equal((await send(goals, 'PUT', targets)).status, 409)
  const researchPath = origin + '/api/v1/career/research'
  const recordId = 'e641dc11-f0d0-4172-92eb-fbd341040401'
  const source = {
    company: 'Example Labs',
    role: 'Engineer',
    applicationId: recordId,
    category: 'Hiring manager',
    name: 'Taylor Example',
    url: 'https://example.org/jobs/1',
    quote: 'Hiring manager: Taylor Example',
    note: 'Discuss team priorities.',
    checked: '2026-12-29',
    published: null,
    confirmed: true,
  }
  const postResearch = (patch) =>
    send(researchPath, 'PUT', {
      revision: targets.revision,
      values: { [recordId]: JSON.stringify({ ...source, ...patch }) },
    })
  for (const patch of [
    { confirmed: false },
    { url: 'javascript:bad' },
    { quote: 'Team lead Taylor Example' },
    { applicationId: null },
  ]) {
    assert.equal((await postResearch(patch)).status, 400)
  }
  assert.equal((await postResearch({})).status, 200)
  assert.equal((await postResearch({})).status, 409)
  const personal = origin + '/api/v1/career/personalization'
  assert.equal(
    (await send(personal, 'PUT', { revision: targets.revision, values: { mode: 'unknown' } }))
      .status,
    400,
  )
  assert.equal(
    (await send(personal, 'PUT', { revision: targets.revision, values: { mode: 'Off' } })).status,
    200,
  )
  const career = await (await fetch(origin + '/api/v1/career')).json()
  assert.deepEqual(JSON.parse(career.research.values[recordId]), source)
  assert.equal(
    (await send(researchPath, 'PUT', { revision: career.research.revision, values: {} })).status,
    200,
  )
  const query = { company: 'Example', role: 'Engineer', team: '', topic: 'people', consent: false }
  const endpoint = origin + '/api/v1/public-search'
  assert.equal((await send(endpoint, 'POST', query)).status, 400)
  assert.equal(
    (await (await send(endpoint, 'POST', { ...query, consent: true })).json()).state,
    'disabled',
  )
  const network = origin + '/api/v1/career/network'
  const interaction = { stage: 'Connected', day: '2026-12-20', note: 'Met the team' }
  const thread = {
    company: 'Example',
    role: 'Engineer',
    name: 'Taylor Example',
    applicationId: recordId,
    next: '2026-12-25',
    history: [interaction],
  }
  const logInteraction = (patch) =>
    send(network, 'PUT', {
      revision: targets.revision,
      values: { [recordId]: JSON.stringify({ ...thread, ...patch }) },
    })
  for (const patch of [
    { next: '2026-12-10' },
    { history: [] },
    { history: [{ ...interaction, stage: 'Do not contact' }] },
  ])
    assert.equal((await logInteraction(patch)).status, 400)
  assert.equal((await logInteraction({})).status, 200)
  const savedNetwork = (await (await fetch(origin + '/api/v1/career')).json()).network
  assert.deepEqual(JSON.parse(savedNetwork.values[recordId]), thread)
  assert.equal(
    (await send(network, 'PUT', { revision: savedNetwork.revision, values: {} })).status,
    200,
  )
  const versionResponse = await send(resumes, 'POST', {
    name: 'Preparation test',
    body: 'Built Python pipelines.',
  })
  assert.equal(versionResponse.status, 200)
  const resumeId = (await versionResponse.json()).id
  const prepared = await send(path + '?deadline=2027-12-01&resume=' + resumeId, 'POST', job)
  assert.equal(prepared.status, 201)
  const application = await prepared.json()
  assert.equal(application.resumeId, resumeId)
  assert.equal(application.deadline, '2027-12-01')
  assert.equal(application.submitted, null)
  assert.equal(application.packets.length, 0)
  assert.equal((await send(path + '/' + application.id, 'DELETE', undefined, tag)).status, 204)
  assert.equal((await send(resumes + '/' + resumeId, 'DELETE')).status, 204)
  assert.equal((await send(path + '?resume=' + resumeId, 'POST', job)).status, 409)
  await disposableOrigin()
  const create = await send(path, 'POST', job)
  assert.equal(create.status, 201)
  assert.equal(create.headers.get('etag'), tag)
  const location = create.headers.get('location')
  assert.equal((await fetch(origin + location)).status, 200)
  const ready = origin + location + '/readiness'
  const checks = { evidence: true, resume: false, letter: 'skipped', export: 'pending' }
  assert.equal((await send(ready, 'PUT', checks)).status, 428)
  assert.equal((await send(ready, 'PUT', { ...checks, letter: 'invalid' }, tag)).status, 400)
  const checked = await send(ready, 'PUT', checks, tag)
  assert.equal(checked.status, 200)
  assert.deepEqual((await checked.json()).readiness, checks)
  assert.equal((await send(ready, 'PUT', checks, tag)).status, 412)
  const persisted = await (await fetch(origin + location)).json()
  assert.deepEqual(persisted.readiness, checks)
  assert.equal(persisted.job.stage, 'Saved')
  assert.equal(persisted.packets.length, 0)
  assert.equal((await send(origin + location, 'PUT', { ...job, jd: 'Python' }, '"2"')).status, 200)
  assert.equal((await (await fetch(origin + location)).json()).readiness, null)
  assert.equal((await send(origin + location, 'DELETE', undefined, '"3"')).status, 204)
  assert.equal((await fetch(origin + location)).status, 404)
  await disposableOrigin()
  await checkLifecycle()
  const settings = origin + '/api/v1/stages'
  const config = await (await fetch(settings)).json()
  const rejected = 'Rejected:' + 'a'.repeat(32)
  const draft = { ...job, stage: rejected, until: '' }
  assert.equal((await send(path, 'POST', draft)).status, 400)
  const writeSettings = async (revision, stages) => send(settings, 'PUT', { revision, stages })
  const custom = { id: rejected, name: 'Declined', color: '#cb6870' }
  assert.equal(
    (await writeSettings(config.revision, [...standardStages, { ...custom, color: 'url(x)' }]))
      .status,
    400,
  )
  const saved = await writeSettings(config.revision, [...standardStages, custom])
  assert.equal(saved.status, 200)
  const version = (await saved.json()).revision
  const attempt = await (await send(path, 'POST', draft)).json()
  assert.ok(attempt.rejected)
  const details = path + '/' + attempt.id
  assert.equal(
    (await send(details + '/tracking', 'PUT', { rounds: [], rejected: attempt.rejected }, '"1"'))
      .status,
    204,
  )
  assert.equal((await (await fetch(details)).json()).job.stage, rejected)
  assert.equal((await send(details, 'PUT', { ...draft, stage: 'Closed' }, '"2"')).status, 200)
  assert.equal((await writeSettings(version, standardStages)).status, 400)
  assert.equal((await send(details, 'DELETE', undefined, '"3"')).status, 204)
  assert.equal((await writeSettings(version, standardStages)).status, 200)
  await disposableOrigin()
  console.log('Migration, atomic imports, independent edits, conflicts, history and CRUD passed.')
}
