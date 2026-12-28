import test from 'node:test'
import assert from 'node:assert/strict'

const base = process.env.TEST_ORIGIN
const job = {company:'Example',role:'Engineer',url:'https://example.org/a',
  stage:'Saved',until:'',jd:'SQL',notes:''}

test('board contract on a disposable server', { skip: !base }, async () => {
  const endpoint = base + '/api/board'
  const read = async () => (await fetch(endpoint)).json()
  const write = (revision, jobs) => fetch(endpoint, {
    method:'PUT', headers:{'Content-Type':'application/json'},
    body:JSON.stringify({revision,jobs})
  })
  const initial = await read()
  assert.deepEqual(initial.jobs, [], 'Use an empty test database')
  const {revision} = initial
  for (const invalid of [{stage:'Other'}, {until:'2026-02-31'}, {url:'javascript:void(0)'}, {role:' '},
    {company:'test'}, {role:'tetst'}, {company:'333'}, {role:'...'}, {url:'https://test..com'}]) {
    assert.equal((await write(revision,[{...job,...invalid}])).status,400)
  }
  const tracking = {...job,url:job.url+'?utm_source=news'}
  assert.equal((await write(revision,[job,tracking])).status,400)
  const race = await Promise.all([write(revision,[job]),write(revision,[job])])
  assert.deepEqual(race.map(r=>r.status).sort(),[200,409])
  const current = await read()
  assert.deepEqual(current.jobs,[job])
  assert.equal((await write(current.revision,[])).status,200)
  assert.deepEqual((await read()).jobs,[])
})
