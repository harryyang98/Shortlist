import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
const { SHORTLIST_PORT, SHORTLIST_HOME, RUNNER_ENVIRONMENT } = process.env
assert.equal(RUNNER_ENVIRONMENT, 'github-hosted')
assert.ok(['15281', '15282'].includes(SHORTLIST_PORT))
const key = (path) => readFileSync(path, 'utf8').trim()
const alpha = key(join(SHORTLIST_HOME, 'invite-alpha'))
const beta = key(join(SHORTLIST_HOME, 'invite-beta'))
async function call(token, path, body, status = 200) {
  const response = await fetch('http://127.0.0.1:' + SHORTLIST_PORT + '/api/v1/' + path, {
    method: body ? 'POST' : 'GET',
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  assert.equal(response.status, status, path)
  if (!body && status === 200) return response.json()
  await response.body?.cancel()
}
if (process.argv[2] === 'seed') {
  await call(
    alpha,
    'applications',
    {
      company: 'Synthetic',
      role: 'Engineer',
      stage: 'Saved',
      url: '',
      jd: '',
      notes: '',
      until: '',
    },
    201,
  )
  await call(alpha, 'resumes', { name: 'Private draft', body: 'Synthetic recovery text' })
} else await call(key(process.argv[3]), 'applications', undefined, 401)
assert.deepEqual(
  (await call(alpha, 'applications')).items.map((x) => x.job.company),
  ['Synthetic'],
)
assert.deepEqual(
  (await call(alpha, 'resumes')).versions.map((x) => x.body),
  ['Synthetic recovery text'],
)
assert.deepEqual((await call(beta, 'applications')).items, [])
assert.deepEqual((await call(beta, 'resumes')).versions, [])
