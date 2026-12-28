import {
  type Board,
  type Job,
  type JobIssues,
  blank,
  isJob,
  jobIssues,
  limits,
  link,
} from './rules.ts'

export type Recovery =
  | { kind: 'readonly'; original: Blob }
  | { kind: 'repair'; original: Blob; board: Board; issues: JobIssues[] }

export type BoardRead = { kind: 'ready'; board: Board } | Recovery

// A full replacement must never drop fields from a newer or unfamiliar schema.
function knownJob(value: unknown): value is Job {
  return isJob(value) && Object.keys(value).length === Object.keys(blank).length
}

function knownBoard(value: unknown): value is Board {
  return (
    !!value &&
    typeof value === 'object' &&
    Object.keys(value).length === 2 &&
    'revision' in value &&
    typeof value.revision === 'string' &&
    /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value.revision) &&
    'jobs' in value &&
    Array.isArray(value.jobs) &&
    value.jobs.length <= limits.jobs &&
    value.jobs.every(knownJob)
  )
}

export function readSnapshot(bytes: ArrayBuffer): BoardRead {
  const original = () => new Blob([bytes], { type: 'application/json' })
  let board: unknown
  try {
    board = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
  } catch {
    return { kind: 'readonly', original: original() }
  }
  if (!knownBoard(board)) return { kind: 'readonly', original: original() }
  const issues = boardIssues(board.jobs)
  return issues.some((issue) => Object.keys(issue).length)
    ? { kind: 'repair', board, issues, original: original() }
    : { kind: 'ready', board }
}

// Older snapshots can contain distinct spellings that now share a key.
// Surface both rows for manual repair, never deduplicate during a read.
export function boardIssues(jobs: Job[]) {
  const issues = jobs.map(jobIssues)
  const first = new Map<string, number>()
  jobs.forEach((job, i) => {
    if (!job.url || issues[i].url) return
    const key = link(job.url)
    const other = first.get(key)
    if (other === undefined) first.set(key, i)
    else {
      issues[i].url = 'Same posting as application ' + (other + 1) + '. Check the job identifier.'
      issues[other].url = 'Same posting as application ' + (i + 1) + '. Check the job identifier.'
    }
  })
  return issues
}
