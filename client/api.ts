import { readSnapshot, type BoardRead } from './boardRead.ts'
import { type Job, blank, checkSize, validate } from './rules.ts'

export class BoardFieldError extends Error {
  readonly index: number
  readonly field: keyof Job
  readonly detail: string
  constructor(index: number, field: keyof Job, detail: string) {
    super('jobs[' + index + '].' + field + ': ' + detail)
    this.index = index
    this.field = field
    this.detail = detail
  }
}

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
    const [path, messages] = Object.entries(problem?.errors ?? {})[0] ?? []
    if (Array.isArray(messages) && typeof messages[0] === 'string' && messages[0]) {
      const match = /^jobs\[(\d+)\]\.([a-z]+)$/.exec(path)
      if (match && Object.hasOwn(blank, match[2]))
        throw new BoardFieldError(Number(match[1]), match[2] as keyof Job, messages[0])
      throw Error(path + ': ' + messages[0])
    }
    throw Error('Board request failed (' + response.status + '). Try again.')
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
