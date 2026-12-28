import { type Board, type Job, limits, validate } from './rules.ts'

export function checkSize(jobs: Job[]) {
  if (jobs.length > limits.jobs)
    throw Error('A board holds at most ' + limits.jobs + ' applications.')
  const body = JSON.stringify({ revision: '0'.repeat(36), jobs })
  if (new Blob([body]).size > limits.bytes)
    throw Error('Board exceeds the request size limit. Shorten descriptions or notes.')
}

async function request(options: RequestInit): Promise<Board> {
  let response: Response
  try {
    response = await fetch('/api/board', {
      ...options,
      cache: 'no-store',
      signal: AbortSignal.timeout(20000),
    })
  } catch {
    throw Error('Server unreachable. Reload My board to check the latest version before retrying.')
  }
  if (response.status === 409)
    throw Error('Another tab saved first. Copy your edits, then reload My board.')
  if (response.status === 413) throw Error('Board too large. Shorten descriptions or notes.')
  if (!response.ok) {
    const problem = await response.json().catch(() => null)
    const first = Object.entries<string[]>(problem?.errors ?? {})[0]
    throw Error(
      first
        ? first[0] + ': ' + first[1][0]
        : 'Board request failed (' + response.status + '). Try again.',
    )
  }
  const data = await response.json()
  if (typeof data?.revision !== 'string' || !Array.isArray(data.jobs))
    throw Error('Invalid board response.')
  for (const job of data.jobs) validate(job)
  return data
}
export const loadBoard = () => request({})
export const storeBoard = (revision: string, jobs: Job[]) =>
  request({
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ revision, jobs }),
  })
