import { readSnapshot, type BoardRead } from './boardRead.ts'
import { type Job, checkSize, validate } from './rules.ts'

async function request(options: RequestInit): Promise<BoardRead> {
  let response: Response
  let bytes: ArrayBuffer
  try {
    response = await fetch('/api/board', {
      ...options,
      cache: 'no-store',
      signal: AbortSignal.timeout(20000),
    })
    bytes = await response.arrayBuffer()
  } catch {
    throw Error('Server unreachable. Reload My board to check the latest version before retrying.')
  }
  if (response.status === 409)
    throw Error('Another tab saved first. Copy your edits, then reload My board.')
  if (response.status === 413) throw Error('Board too large. Shorten descriptions or notes.')
  if (!response.ok) {
    const problem = await new Response(bytes).json().catch(() => null)
    const first = Object.entries<string[]>(problem?.errors ?? {})[0]
    throw Error(
      first
        ? first[0] + ': ' + first[1][0]
        : 'Board request failed (' + response.status + '). Try again.',
    )
  }
  return readSnapshot(bytes)
}
export const loadBoard = () => request({})
export async function storeBoard(revision: string, jobs: Job[]) {
  checkSize(jobs)
  jobs.forEach(validate)
  const result = await request({
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ revision, jobs }),
  })
  if (
    result.kind !== 'ready' ||
    result.board.revision === revision ||
    result.board.jobs.length !== jobs.length
  )
    throw Error('Unexpected save response. Reload My board before retrying.')
  return result.board
}
