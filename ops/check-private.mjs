import assert from 'node:assert/strict'
const origin = process.argv[2] || 'http://127.0.0.1:5187'
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/)
async function check(path, status) {
  const response = await fetch(origin + path, {
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
  })
  await response.body?.cancel()
  assert.equal(response.status, status, path)
  if (path.startsWith('/api/')) assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer')
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
  assert.match(response.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/)
}
for (const path of ['/health', '/', '/dashboard.js', '/favicon.svg']) await check(path, 200)
for (const path of [
  '/api/board',
  '/api/v1/applications',
  '/api/v1/resumes',
  '/api/v1/discovery',
  '/api/v1/career',
  '/api/v1/letters',
  '/api/v1/resumes/labels',
  '/api/v1/stages',
])
  await check(path, 401)
console.log('Loopback readiness, static assets, headers and anonymous rejection passed.')
