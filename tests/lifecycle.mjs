import assert from 'node:assert/strict'
import { job } from './cases.mjs'
import { disposableOrigin } from './disposable.mjs'

export async function checkLifecycle() {
  const path = (await disposableOrigin()) + '/api/v1/applications'
  const create = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...job, stage: 'Applied', until: '' }),
  })
  assert.equal(create.status, 201)
  let row = await create.json()
  const url = path + '/' + row.id
  const plan = { rejected: '2024-08-31', until: '2025-02-28', cooldownMonths: 6, rounds: [] }
  async function write(suffix, body, status, confirmed = false, version = row.version) {
    const result = await fetch(url + suffix, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Shortlist-View': 'dashboard',
        'If-Match': '"' + version + '"',
        ...(confirmed ? { 'X-Confirm-Reopen': 'yes' } : {}),
      },
      body: JSON.stringify(body),
    })
    assert.equal(result.status, status)
    if (status === 200) row = await result.json()
  }
  const stage = (stage, status = 200, confirm = false) =>
    write('', { ...row.job, stage }, status, confirm)
  await write(
    '/tracking',
    { ...plan, rejected: '2999-01-01', until: null, cooldownMonths: null },
    400,
  )
  await write('/tracking', { ...plan, until: '2025-03-01' }, 400)
  await write('/tracking', plan, 200)
  assert.equal(row.job.stage, 'Rejected')
  assert.equal(row.cooldownMonths, 6)
  assert.equal(row.version, 2)
  await write('/tracking', plan, 412, false, 1)
  await write('/tracking', { rounds: [] }, 400)
  await stage('Closed')
  assert.equal(row.rejected, plan.rejected)
  assert.equal(row.job.until, plan.until)
  await write('/tracking', { rounds: [] }, 400, true)
  await stage('Interview', 400)
  await stage('Interview', 200, true)
  assert.equal(row.rejected, null)
  assert.equal(row.job.until, '')
  assert.equal(row.cooldownMonths, null)
  const today = new Date().toISOString().slice(0, 10)
  await stage('Rejected')
  assert.ok([today, new Date().toISOString().slice(0, 10)].includes(row.rejected))
  await write('/tracking', { rejected: '2024-08-30', until: '2035-03-01', rounds: [] }, 200)
  await stage('Applied', 200, true)
  assert.equal(row.job.until, '2035-03-01')
  assert.equal(row.rejected, null)
  const full = await (await fetch(url)).json()
  assert.deepEqual(
    full.history.map((h) => h.stage),
    ['Applied', 'Rejected', 'Closed', 'Interview', 'Rejected', 'Applied'],
  )
  assert.deepEqual(
    full.history.filter((h) => h.stage === 'Rejected').map((h) => h.rejectionDate),
    ['2024-08-31', '2024-08-30'],
  )
  assert.equal(
    (await fetch(url, { method: 'DELETE', headers: { 'If-Match': '"' + row.version + '"' } }))
      .status,
    204,
  )
  const revision = (await (await fetch(path)).json()).revision
  const imported = await fetch(path + '/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ revision, jobs: [{ ...job, stage: 'Rejected', until: '' }] }),
  })
  assert.equal(imported.status, 204)
  const prior = (await (await fetch(path)).json()).items[0]
  assert.equal(prior.rejected, null)
  assert.equal(prior.history[0].at, null)
  assert.equal(
    (await fetch(path + '/' + prior.id, { method: 'DELETE', headers: { 'If-Match': '"1"' } }))
      .status,
    204,
  )
  await disposableOrigin()
}
