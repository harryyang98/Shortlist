import test from 'node:test'
import assert from 'node:assert/strict'
import { BoardFieldError, loadBoard, storeBoard } from '../client/api.ts'
import { job } from './cases.mjs'

const revision = '819523b6-16af-4903-8f2c-3ec2c32cdfc3'
const board = { revision, jobs: [job] }

function respond(t, body, status = 200) {
  t.mock.method(globalThis, 'fetch', async () => new Response(body, { status }))
}

test('valid snapshots open the normal board', async (t) => {
  respond(t, JSON.stringify(board))
  assert.deepEqual(await loadBoard(), { kind: 'ready', board })
})

test('a legacy URL and invalid date retain the original snapshot and row positions', async (t) => {
  const jobs = [{ ...job, url: 'https://jobs.123/a', until: '2027-02-30' }, job]
  const raw = JSON.stringify({ revision, jobs }, null, 2)
  respond(t, raw)
  const result = await loadBoard()
  assert.equal(result.kind, 'repair')
  assert.deepEqual(result.board, { revision, jobs })
  assert.equal(await result.original.text(), raw)
  assert.deepEqual(Object.keys(result.issues[0]).sort(), ['until', 'url'])
  assert.deepEqual(result.issues[1], {})
})

test('unreadable or unfamiliar data can only be downloaded, never silently projected', async (t) => {
  const cases = {
    truncated: '{',
    null: 'null',
    empty: '{}',
    revision: '{"jobs":[],"revision":"bad"}',
    version: JSON.stringify({ ...board, version: 2 }),
    missingRow: JSON.stringify({ revision, jobs: [job, null] }),
    invalidType: JSON.stringify({ revision, jobs: [{ ...job, notes: 1 }] }),
    extraField: JSON.stringify({ revision, jobs: [{ ...job, extra: 'retain' }] }),
  }
  for (const [name, raw] of Object.entries(cases)) {
    await t.test(name, async (t) => {
      respond(t, raw)
      const result = await loadBoard()
      assert.equal(result.kind, 'readonly')
      assert.equal(await result.original.text(), raw)
    })
  }
})

test('an invalid success response cannot be treated as a confirmed save', async (t) => {
  respond(t, '{}')
  await assert.rejects(storeBoard(revision, [job]), /confirm|reload/i)
})

test('HTTP failures and connection failures stay distinct from recovery', async (t) => {
  respond(t, 'unavailable', 503)
  await assert.rejects(loadBoard(), /503/)
  t.mock.restoreAll()
  t.mock.method(globalThis, 'fetch', async () => {
    throw new TypeError('offline')
  })
  await assert.rejects(loadBoard(), /unreachable/i)
})

test('invalid UTF-8 is preserved byte for byte', async (t) => {
  const bytes = Buffer.from(JSON.stringify(board))
  bytes[bytes.indexOf('Test')] = 255
  respond(t, bytes)
  const result = await loadBoard()
  assert.equal(result.kind, 'readonly')
  assert.deepEqual(Buffer.from(await result.original.arrayBuffer()), bytes)
})

test('an unresolved repair cannot issue a replacement request', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    throw Error('unexpected request')
  })
  await assert.rejects(
    storeBoard(revision, [job, { ...job, url: 'javascript:void(0)' }]),
    /posting URL/,
  )
  assert.equal(fetch.mock.callCount(), 0)
})

test('a successful response missing a record cannot close recovery', async (t) => {
  respond(t, JSON.stringify({ revision: crypto.randomUUID(), jobs: [] }))
  await assert.rejects(storeBoard(revision, [job]), /reload/i)
})

test('new posting-key collisions retain both originals for explicit repair', async (t) => {
  const jobs = [
    { ...job, url: 'https://example.org/jobs/a%2fb', notes: 'First' },
    { ...job, url: 'https://example.org/jobs/a%2Fb', notes: 'Second' },
  ]
  respond(t, JSON.stringify({ revision, jobs }))
  const result = await loadBoard()
  assert.equal(result.kind, 'repair')
  assert.deepEqual(result.board.jobs, jobs)
  assert.match(result.issues[0].url, /application 2/)
  assert.match(result.issues[1].url, /application 1/)
})

test('preserve the row and field of an API validation error', async (t) => {
  respond(t, JSON.stringify({ errors: { 'jobs[1].role': ['Check title.'] } }), 400)
  await assert.rejects(
    storeBoard(revision, [job, { ...job, role: 'Developer' }]),
    (error) =>
      error instanceof BoardFieldError &&
      error.index === 1 &&
      error.field === 'role' &&
      error.detail === 'Check title.',
  )
})

test('unknown server paths stay general errors', async (t) => {
  respond(t, JSON.stringify({ errors: { 'jobs[0].constructor': ['Unknown field.'] } }), 400)
  await assert.rejects(
    storeBoard(revision, [job]),
    (error) => !(error instanceof BoardFieldError) && error.message.includes('Unknown field.'),
  )
})
