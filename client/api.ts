import { resetAISettings } from './aiPreferences.ts'
import { validStage, standardStages, stageError, type Catalog } from './stages.ts'
import { readSnapshot, type BoardRead } from './boardRead.ts'
import {
  type Plan,
  type Job,
  type Board,
  type ApplicationRow,
  blank,
  checkSize,
  validate,
} from './rules.ts'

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

export class AccessRequired extends Error {}
let session = new AbortController()
declare const SHORTLIST_DEMO: boolean
export const desktop =
  (typeof SHORTLIST_DEMO === 'undefined' || !SHORTLIST_DEMO) &&
  typeof window !== 'undefined' &&
  (window as Window & { shortlistDesktop?: boolean }).shortlistDesktop === true
let access = ''
export const sessionEnded = 'shortlist:session-ended'
export function setAccessKey(value: string) {
  session.abort()
  session = new AbortController()
  access = value
  resetAISettings(Boolean(value))
}
export function privateAccount() {
  return desktop || Boolean(access)
}

export async function exchange(path: string, options: RequestInit = {}) {
  const current = session
  let response: Response
  let bytes: ArrayBuffer
  try {
    const headers = new Headers(options.headers)
    if (access) {
      if (!path.startsWith('/api/')) throw Error('Unexpected endpoint')
      headers.set('Authorization', 'Bearer ' + access)
    }
    response = await fetch(path, {
      ...options,
      ...(access ? { headers, redirect: 'error' as const, mode: 'same-origin' as const } : {}),
      cache: 'no-store',
      signal: AbortSignal.any([current.signal, AbortSignal.timeout(20000)]),
    })
    bytes = await response.arrayBuffer()
    current.signal.throwIfAborted()
  } catch {
    throw Error('Server unreachable. Reload My board to check the latest version before retrying.')
  }
  if (response.status === 401 && desktop)
    throw Error('Could not open your local board. Close and reopen Shortlist.')
  if (response.status === 401 && access) {
    setAccessKey('')
    window.dispatchEvent(new Event(sessionEnded))
  }
  if (response.status === 401)
    throw new AccessRequired('Enter your private access key to open this board.')
  if (path.startsWith('/api/v1/letters') && !response.ok)
    throw Error(
      response.status === 409
        ? 'Check the selected application and the 50 letter limit.'
        : 'Cover letter request failed. Check your input and retry.',
    )
  if (path.startsWith('/api/v1/resumes') && !response.ok) {
    if (response.status === 402)
      throw Error(
        'Monthly budget cannot cover a new analysis. Use a cached result, compare locally, or wait for the next UTC month.',
      )
    if (response.status === 409)
      throw Error(
        'Cannot change the library. Unlink a referenced version first or remove an unused version if you reached 50.',
      )
    if (response.status === 422)
      throw Error('Text extraction failed. Try an unencrypted text document or paste the text.')
    if (response.status === 429) throw Error('Another analysis is running. Try again shortly.')
    throw Error(
      'Resume request failed (' + response.status + '). Check the input or compare locally.',
    )
  }
  if (path.startsWith('/api/v1/discovery/') && !response.ok) {
    if (response.status === 409)
      throw Error('Already added or at capacity. Limits are 30 companies and 100 imports.')
    if (response.status === 400)
      throw Error('Check the company, title, platform and link format or selected preferences.')
    throw Error('Discovery update failed. Refresh results and try again.')
  }
  if (response.status === 412)
    throw Error('This application changed. Copy your edits and reload My board.')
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
  return { response, bytes }
}

async function request(options: RequestInit): Promise<BoardRead> {
  const { response, bytes } = await exchange('/api/board', options)
  if (response.headers.get('X-Shortlist-Storage') === 'dashboard')
    return { kind: 'ready', board: parseRows(bytes) }
  if (response.headers.get('X-Shortlist-Storage') === 'relational')
    return { kind: 'ready', board: await reloadRows() }
  return readSnapshot(bytes)
}

const collection = '/api/v1/applications'
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i
export async function reloadRows(): Promise<Board> {
  const { bytes } = await exchange(collection)
  return parseRows(bytes)
}
function parseRows(bytes: ArrayBuffer): Board {
  const data = JSON.parse(new TextDecoder('utf8', { fatal: true }).decode(bytes))
  const items: ApplicationRow[] = data?.items
  if (
    !uuid.test(data?.revision) ||
    !Array.isArray(items) ||
    items.length > 2000 ||
    new Set(items.map((x) => x?.id)).size !== items.length
  )
    throw Error('Unexpected application list.')
  for (const item of items) {
    if (
      !uuid.test(item?.id) ||
      !Number.isSafeInteger(item.version) ||
      item.version < 1 ||
      !Array.isArray(item.history) ||
      !item.history.length ||
      item.history.some(
        (h) => !validStage(h.stage) || (h.at !== null && !Number.isFinite(Date.parse(h.at))),
      )
    )
      throw Error('Unexpected application metadata.')
    validate(item.job)
  }
  return { revision: data.revision, items, jobs: items.map((x) => x.job) }
}

export async function loadDetails(row: ApplicationRow) {
  const { bytes } = await exchange(collection + '/' + row.id)
  const full: ApplicationRow = JSON.parse(new TextDecoder().decode(bytes))
  if (full.id !== row.id || full.version !== row.version)
    throw Error('This application changed. Reload My board.')
  return full
}

const dashboard = { 'X-Shortlist-View': 'dashboard' }
async function reconcile(
  board: Board,
  id: string | undefined,
  { response, bytes }: Awaited<ReturnType<typeof exchange>>,
) {
  const revision = response.headers.get('X-Shortlist-Revision')
  // A different previous revision means another tab edited a different row.
  if (
    !revision ||
    !uuid.test(revision) ||
    response.headers.get('X-Shortlist-Previous') !== board.revision
  ) {
    const snapshot = await loadBoard()
    if (snapshot.kind !== 'ready' || !snapshot.board.items) throw Error('Reload My board.')
    return snapshot.board
  }
  const items = board.items!.slice()
  const i = id ? items.findIndex((x) => x.id === id) : -1
  if (id && i < 0) throw Error('Unknown application.')
  if (response.status === 204) {
    if (i < 0) throw Error('Unexpected save response.')
    items.splice(i, 1)
  } else {
    const row: ApplicationRow = JSON.parse(new TextDecoder().decode(bytes))
    if ((id && row.id !== id) || !uuid.test(row.id) || !Number.isSafeInteger(row.version))
      throw Error('Unexpected save response.')
    validate(row.job)
    if (id) items[i] = row
    else items.unshift(row)
  }
  return { revision, items, jobs: items.map((x) => x.job) }
}

function lifecycleHeaders(confirmed: boolean): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Local-Offset': String(-new Date().getTimezoneOffset()),
  }
  if (confirmed) headers['X-Confirm-Reopen'] = 'yes'
  return headers
}
export async function saveReadiness(
  board: Board,
  row: ApplicationRow,
  checks: import('./rules.ts').Readiness,
) {
  const result = await exchange(collection + '/' + row.id + '/readiness', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', 'If-Match': '"' + row.version + '"' },
    body: JSON.stringify(checks),
  })
  const saved: ApplicationRow = JSON.parse(new TextDecoder().decode(result.bytes))
  const next = await reconcile(board, row.id, result)
  if (next.items?.find((r) => r.id === row.id)?.version !== saved.version)
    throw Error('Application changed. Reload My board.')
  return { next, saved }
}

export async function saveTracking(
  board: Board,
  row: ApplicationRow,
  plan: Plan,
  confirmed: boolean,
) {
  const result = await exchange(collection + '/' + row.id + '/tracking', {
    method: 'PUT',
    headers: {
      ...dashboard,
      ...lifecycleHeaders(confirmed),
      'Content-Type': 'application/json',
      'If-Match': '"' + row.version + '"',
    },
    body: JSON.stringify(plan),
  })
  return reconcile(board, row.id, result)
}

export async function prepareOpening(board: Board, job: Job, expires: string, resume: string) {
  const params = new URLSearchParams()
  if (expires) params.set('deadline', expires)
  if (resume) params.set('resume', resume)
  const result = await exchange(collection + (params.size ? '?' + params : ''), {
    method: 'POST',
    headers: { ...dashboard, ...lifecycleHeaders(false), 'Content-Type': 'application/json' },
    body: JSON.stringify(job),
  })
  const created: ApplicationRow = JSON.parse(new TextDecoder().decode(result.bytes))
  const next = await reconcile(board, undefined, result)
  // A refresh can place another tab's new row ahead of the one we created.
  const row = next.items?.find((item) => item.id === created.id && item.version === created.version)
  return { next, row }
}

export async function saveRows(
  board: Board,
  next: Job[],
  index: number | null,
  confirmed = false,
  deadline = '',
  prior?: string,
) {
  const items = board.items!
  const importing = index === null && next.length > items.length
  const adding = index === -1
  const deleting = next.length < items.length
  const i = index ?? next.findIndex((j, i) => j !== board.jobs[i])
  const row = items[i]
  const headers: Record<string, string> = {
    ...dashboard,
    ...lifecycleHeaders(confirmed),
    'Content-Type': 'application/json',
  }
  if (!importing && !adding) {
    if (!row) throw Error('Missing application version.')
    headers['If-Match'] = '"' + row.version + '"'
  }
  const path =
    collection +
    (importing
      ? '/import'
      : adding
        ? prior
          ? '?prior=' + encodeURIComponent(prior)
          : deadline
            ? '?deadline=' + encodeURIComponent(deadline)
            : ''
        : '/' + row.id)
  const body = importing
    ? { revision: board.revision, jobs: next.slice(items.length) }
    : adding
      ? next[0]
      : next[i]
  let result
  try {
    result = await exchange(path, {
      method: importing || adding ? 'POST' : deleting ? 'DELETE' : 'PUT',
      headers,
      body: deleting ? undefined : JSON.stringify(body),
    })
  } catch (error) {
    if (error instanceof BoardFieldError && error.index === 0 && !importing && !deleting)
      throw new BoardFieldError(Math.max(i, 0), error.field, error.detail)
    if (error instanceof BoardFieldError) throw Error(error.message)
    throw error
  }
  try {
    if (!importing) return await reconcile(board, adding ? undefined : row.id, result)
    const snapshot = await loadBoard()
    if (snapshot.kind !== 'ready') throw Error()
    return snapshot.board
  } catch {
    throw Error('Saved, but refresh failed. Reload My board before making more changes.')
  }
}
export async function stageSettings(input?: Catalog): Promise<Catalog> {
  const { bytes } = await exchange(
    '/api/v1/stages',
    input
      ? {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(input),
        }
      : {},
  )
  const data: Catalog = JSON.parse(new TextDecoder().decode(bytes))
  if (!uuid.test(data.revision) || !Array.isArray(data.stages))
    throw Error('Invalid stage settings.')
  if (!data.stages.length) data.stages = standardStages
  if (stageError(data.stages)) throw Error('Invalid stage settings.')
  return data
}
export const loadBoard = () => request({ headers: dashboard })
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
