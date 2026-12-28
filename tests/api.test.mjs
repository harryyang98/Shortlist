import { invalidUrls, samePosting, distinctPostings } from './posting-urls.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { invalid, valid, duplicates, job } from './cases.mjs'

const base = process.env.TEST_ORIGIN
test('board contract on a disposable server', { skip: !base }, async () => {
  const endpoint = base + '/api/board'
  const read = async () => {
    const response = await fetch(endpoint)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.match(response.headers.get('content-security-policy'), /frame-ancestors 'none'/)
    return response.json()
  }
  const put = (body, headers = {}) =>
    fetch(endpoint, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    })
  const initial = await read()
  assert.deepEqual(initial.jobs, [], 'Use an empty test database')
  const { revision } = initial
  assert.equal((await put({ jobs: [] })).status, 400)
  assert.equal((await put(initial, { Origin: 'https://example.org' })).status, 403)
  assert.equal((await put(initial, { 'Content-Type': 'text/plain' })).status, 415)
  for (const jobs of [...invalid.map((j) => [j]), ...duplicates, null, Array(2001).fill(job)]) {
    const res = await put({ revision, jobs })
    assert.equal(res.status, 400)
    assert.match(res.headers.get('content-type'), /application\/problem\+json/)
    assert.ok((await res.json()).errors)
  }
  assert.deepEqual(await read(), initial)
  const update = () => put({ revision, jobs: valid })
  const race = await Promise.all([update(), update()])
  assert.deepEqual(race.map((r) => r.status).sort(), [200, 409])
  const current = await read()
  assert.deepEqual(current.jobs, valid)
  assert.equal((await put({ ...current, jobs: [] })).status, 200)
  assert.deepEqual((await read()).jobs, [])
})

test('refuses cross-site reads without exposing the board', { skip: !base }, async () => {
  for (const headers of [{ Origin: 'https://example.org' }, { 'Sec-Fetch-Site': 'cross-site' }]) {
    const response = await fetch(base + '/api/board', { headers })
    assert.equal(response.status, 403)
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.equal(response.headers.get('access-control-allow-origin'), null)
    assert.doesNotMatch(await response.text(), /"jobs"|"revision"/)
  }
})

test('malformed JSON cannot replace a board', { skip: !base }, async () => {
  const url = base + '/api/board'
  const before = await (await fetch(url)).json()
  const response = await fetch(url, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: '{"jobs":[',
  })
  assert.equal(response.status, 400)
  assert.deepEqual(await (await fetch(url)).json(), before)
})

test(
  'posting URL contract preserves original spellings and refuses duplicate writes',
  { skip: !base },
  async () => {
    const url = base + '/api/board'
    const read = async () => (await fetch(url)).json()
    let current = await read()
    assert.deepEqual(current.jobs, [], 'Use an empty disposable database')
    const put = (jobs) =>
      fetch(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision: current.revision, jobs }),
      })
    for (const urls of [...invalidUrls.map((url) => [url]), ...samePosting]) {
      const response = await put(urls.map((url) => ({ ...job, url })))
      assert.equal(response.status, 400, urls.join(' vs '))
      const errors = (await response.json()).errors
      if (urls.length === 1) assert.ok(errors['jobs[0].url'])
      else assert.match(errors['jobs[1].url'][0], /duplicate/i, urls.join(' vs '))
    }
    assert.deepEqual(await read(), current)
    for (const urls of distinctPostings) {
      const jobs = urls.map((url) => ({ ...job, url }))
      const response = await put(jobs)
      assert.equal(response.status, 200, urls.join(' vs '))
      current = await response.json()
      assert.deepEqual(current.jobs, jobs)
      assert.deepEqual(await read(), current)
    }
    assert.equal((await put([])).status, 200)
  },
)
