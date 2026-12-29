import assert from 'node:assert/strict'
import { disposableOrigin } from './disposable.mjs'
const origin = process.env.TEST_ORIGIN
if (process.argv.includes('--guard')) {
  await disposableOrigin()
  process.exit(0)
}
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/)
const path = '/api/v1/applications'
let bytes = 0
async function request(url, options = {}) {
  const r = await fetch(origin + url, { ...options, redirect: 'error' })
  assert.equal(r.status, 200)
  const body = await r.arrayBuffer()
  bytes += body.byteLength
  return { data: JSON.parse(new TextDecoder().decode(body)), headers: r.headers }
}
const probe = await request('/api/board')
assert.equal(probe.headers.get('X-Shortlist-Disposable'), '1')
assert.equal(probe.data.jobs.length, 2000)
assert.ok(probe.data.jobs.every((j) => /^Synthetic \d+$/.test(j.company)))
let row = (await request(path + '?limit=1')).data.items[0]
async function measure(label, fn) {
  const times = []
  for (let i = 0; i < 12; i++) {
    bytes = 0
    const start = performance.now()
    await fn()
    if (i >= 2) times.push(performance.now() - start)
  }
  times.sort((a, b) => a - b)
  console.log(label, {
    medianMs: Math.round(((times[4] + times[5]) / 2) * 10) / 10,
    maxMs: Math.round(times[9]),
    bytes,
  })
}
await measure('page', async () =>
  assert.equal(
    (await request(path + '?limit=20&stage=Interview&search=engineer')).data.items.length,
    20,
  ),
)
await measure('open', async () => {
  const r = await request('/api/board', { headers: { 'X-Shortlist-View': 'dashboard' } })
  const board = r.data.items ? r.data : (await request(path)).data
  assert.equal(board.items.length, 2000)
})
await measure('save', async () => {
  const r = await request(path + '/' + row.id, {
    method: 'PUT',
    headers: {
      'X-Shortlist-View': 'dashboard',
      'Content-Type': 'application/json',
      'If-Match': '"' + row.version + '"',
    },
    body: JSON.stringify(row.job),
  })
  row = r.data
  if (!r.headers.has('X-Shortlist-Revision')) await request(path)
})
