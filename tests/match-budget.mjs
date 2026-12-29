import assert from 'node:assert/strict'
const url = process.env.TEST_ORIGIN + '/api/v1/resumes'
const read = async () => (await (await fetch(url)).json()).budget
const analyze = (options = {}) =>
  fetch(url + '/match', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      provider: 'mock',
      consent: true,
      posting: 'Cloud',
      resume: 'Cloud',
      ...options,
    }),
  })

if (process.argv[2] === 'disabled') {
  const library = await (await fetch(url)).json()
  assert.equal(library.provider, 'local')
  assert.equal(library.budget, null)
  assert.equal((await analyze({ provider: 'openai' })).status, 404)
  console.log('Disabled provider rejects direct requests.')
  process.exit(0)
}
if (process.argv[2] === 'restart') {
  assert.equal((await read()).usedMicros, 4689500)
  assert.equal((await analyze()).status, 402)
  console.log('Budget survived process restart.')
  process.exit(0)
}

// The disposable database has room for exactly one full reservation.
const before = await read()
assert.equal(before.limitMicros, 5_000_000)
assert.equal(before.usedMicros + before.reserveMicros, before.limitMicros)
assert.equal((await analyze({ provider: 'openai' })).status, 400)
assert.equal((await analyze({ consent: false })).status, 400)
const responses = await Promise.all([analyze(), analyze({ posting: 'Java' })])
const winner = responses.findIndex((r) => r.ok)
assert.notEqual(winner, -1)
assert.ok([402, 429].includes(responses[1 - winner].status))
const result = await responses[winner].json()
assert.equal(result.cached, false)
assert.equal(result.budget.usedMicros, before.usedMicros + 3000)
const posting = winner === 0 ? 'Cloud' : 'Java'
assert.equal((await analyze({ posting, consent: false })).status, 400)
const repeat = await (await analyze({ posting })).json()
assert.equal(repeat.cached, true)
assert.deepEqual(repeat.findings, result.findings)
assert.equal((await analyze({ posting, resume: 'Changed' })).status, 402)
assert.equal((await analyze({ posting: 'Changed' })).status, 402)
assert.deepEqual(await read(), result.budget)
console.log('Reservation boundary, concurrency, consent, cache and budget checks passed.')
