// Mistake prevention for destructive suites. Never infer consent from an empty board alone.
export async function disposableOrigin(origin = process.env.TEST_ORIGIN) {
  if (
    !/^http:\/\/(127\.0\.0\.1|localhost):[1-9]\d{0,4}$/.test(origin) ||
    new URL(origin).origin !== origin
  )
    throw Error('Set TEST_ORIGIN to the disposable loopback server, including its port.')

  const response = await fetch(origin + '/api/board', {
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(5000),
  })
  if (response.status !== 200 || response.headers.get('X-Shortlist-Disposable') !== '1')
    throw Error('Refusing to write. Start the disposable test stack using compose.test.yaml.')

  const board = await response.json()
  if (
    !Array.isArray(board?.jobs) ||
    board.jobs.length !== 0 ||
    typeof board.revision !== 'string' ||
    !board.revision
  )
    throw Error('Refusing to write. The disposable board must be valid and empty.')
  return origin
}
