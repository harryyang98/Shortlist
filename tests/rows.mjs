import assert from 'node:assert/strict'
import { disposableOrigin } from './disposable.mjs'
import { valid, job } from './cases.mjs'

const origin = process.env.TEST_ORIGIN
const seed = valid.map((j, i) => ({ ...j, notes: 'Synthetic migration fixture ' + i + ' 🧪' }))
// Valid in the browser, over 16 MiB if every Chinese character is escaped.
for (let i = 0; i < 30; i++)
  seed.push({ ...job, company: 'Unicode ' + i, url: '', jd: '中'.repeat(99990) + '🧪<>&\n' })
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
  assert.equal((await send(url, 'PUT', { revision, jobs: seed })).status, 200)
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
  const [a, b] = items
  const put = (item, change, tag) =>
    send(path + '/' + item.id, 'PUT', { ...item.job, ...change }, tag)
  assert.equal((await put(a, {})).status, 428)
  const tag = '"1"'
  const race = await Promise.all([
    put(a, { stage: 'Interview' }, tag),
    put(b, { notes: 'Changed' }, tag),
  ])
  assert.deepEqual(
    race.map((r) => r.status),
    [200, 200],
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
  const unicode = latest.items.at(-1)
  const updated = await put(unicode, { notes: 'Edited 🧪' }, '"1"')
  assert.equal(updated.status, 200)
  unicode.version = (await updated.json()).version
  for (const x of latest.items)
    assert.equal(
      (await send(path + '/' + x.id, 'DELETE', undefined, '"' + x.version + '"')).status,
      204,
    )
  await disposableOrigin()
  const create = await send(path, 'POST', job)
  assert.equal(create.status, 201)
  assert.equal(create.headers.get('etag'), tag)
  const location = create.headers.get('location')
  assert.equal((await fetch(origin + location)).status, 200)
  assert.equal((await send(origin + location, 'DELETE', undefined, tag)).status, 204)
  assert.equal((await fetch(origin + location)).status, 404)
  await disposableOrigin()
  console.log('Migration, atomic imports, independent edits, conflicts, history and CRUD passed.')
}
