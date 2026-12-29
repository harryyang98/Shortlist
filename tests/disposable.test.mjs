import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createServer } from 'node:http'
import { once } from 'node:events'
import test from 'node:test'
import { promisify } from 'node:util'
import { disposableOrigin } from './disposable.mjs'

test('invalid targets are refused without network access', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => {
    throw Error('unexpected request')
  })
  for (const target of [
    '',
    'https://example.org:5188',
    'http://127.0.0.1:5188/private',
    'http://localhost:5188@remote.example:80',
    'http://localhost:5188?query',
    'http://127.0.0.1:5188#fragment',
  ])
    await assert.rejects(disposableOrigin(target), /TEST_ORIGIN/)
  assert.equal(fetch.mock.callCount(), 0)
})

test('both destructive entry points refuse unmarked and occupied boards before any write', async (t) => {
  const requests = []
  let marked = false
  let jobs = []
  let redirect = false
  const server = createServer((req, res) => {
    requests.push(req.method + ' ' + req.url)
    if (redirect) {
      res.writeHead(302, { Location: '/other' })
      res.end()
      return
    }
    if (marked) res.setHeader('X-Shortlist-Disposable', '1')
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ revision: 'fixture', jobs }))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const origin = 'http://127.0.0.1:' + server.address().port
  const env = { ...process.env, TEST_ORIGIN: origin }
  delete env.NODE_TEST_CONTEXT
  async function refused(pattern) {
    for (const args of [['tests/run.mjs', 'integration'], ['smoke.mjs']]) {
      requests.length = 0
      await assert.rejects(
        promisify(execFile)(process.execPath, args, { env, timeout: 12000 }),
        pattern,
      )
      assert.deepEqual(requests, ['GET /api/board'])
    }
  }
  await refused(/Refusing to write.*compose.test.yaml/)
  marked = true
  jobs = [{ company: 'Example' }]
  await refused(/must be valid and empty/)
  jobs = null
  await assert.rejects(disposableOrigin(origin), /valid and empty/)
  jobs = []
  assert.equal(await disposableOrigin(origin), origin)
  requests.length = 0
  redirect = true
  await assert.rejects(disposableOrigin(origin))
  assert.deepEqual(requests, ['GET /api/board'])
})
