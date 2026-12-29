import { type Job, blank, checkSize, limits, link, norm, validate } from './rules.ts'

type Candidate = { source: 'Board' | 'File'; row: number; job: Job }
type Row = { row: number; incoming: unknown } & (
  | { kind: 'invalid'; reason: string }
  | { kind: 'new'; job: Job }
  | {
      kind: 'repeat' | 'conflict'
      job: Job
      match: Candidate
      reason: string
      changes: (keyof Job)[]
    }
)
export type ImportPlan = {
  rows: Row[]
  counts: Record<Row['kind'], number>
  jobs: Job[] | null
  blocked: string
}

function legacyJob(value: unknown): unknown {
  if (!value || typeof value !== 'object') return value
  const row = value as Record<string, unknown>
  return {
    company: row.Company,
    role: row.Role,
    stage: row.Stage,
    url: row.Url,
    until: row.Until,
    jd: row.Jd,
    notes: row.Notes,
  }
}

function title(job: Job) {
  return norm(job.company) + '\n' + norm(job.role)
}

export function planImport(existing: Job[], data: unknown, knownStages?: string[]): ImportPlan {
  const legacy = !!data && typeof data === 'object' && 'Jobs' in data
  const incoming = legacy ? data.Jobs : data
  if (!Array.isArray(incoming)) throw Error('Choose a Shortlist JSON export or legacy board file.')
  if (incoming.length > limits.jobs)
    throw Error('The file contains more than ' + limits.jobs + ' applications.')

  const jobs = [...existing]
  const urls = new Map<string, Candidate>()
  const titles = new Map<string, Candidate>()
  const counts = { new: 0, repeat: 0, conflict: 0, invalid: 0 }
  function index(candidate: Candidate) {
    const { job } = candidate
    if (job.url) urls.set(link(job.url), candidate)
    const key = title(job)
    if (!titles.has(key) || !job.url) titles.set(key, candidate)
  }
  existing.forEach((job, i) => index({ source: 'Board', row: i + 1, job }))

  // Only records that will actually be retained can block a later row.
  const rows = incoming.map((raw: unknown, i: number): Row => {
    const base = { row: i + 1, incoming: raw }
    const value = legacy ? legacyJob(raw) : raw
    try {
      validate(value)
      if (knownStages && !knownStages.includes(value.stage))
        throw Error(
          'This custom stage belongs to another board. Choose a stage on this board before importing.',
        )
    } catch (error) {
      counts.invalid++
      return { ...base, kind: 'invalid', reason: (error as Error).message }
    }
    const { company, role, stage, url, until, jd, notes } = value
    const job = { company, role, stage, url, until, jd, notes }
    const posting = url ? urls.get(link(url)) : undefined
    const byTitle = titles.get(title(job))
    const match = posting ?? (url && byTitle?.job.url ? undefined : byTitle)
    if (match) {
      const changes = (Object.keys(blank) as (keyof Job)[]).filter(
        (key) => job[key] !== match.job[key],
      )
      const kind = changes.length ? 'conflict' : 'repeat'
      counts[kind]++
      return {
        ...base,
        job,
        kind,
        match,
        changes,
        reason: posting ? 'Same posting URL' : 'Same company and role with a missing URL',
      }
    }
    counts.new++
    jobs.push(job)
    index({ source: 'File', row: base.row, job })
    return { ...base, kind: 'new', job }
  })

  let blocked = ''
  if (counts.invalid)
    blocked =
      'Invalid backup. Fix the flagged rows and select the file again. Nothing has been imported.'
  else if (!counts.new) blocked = 'No new applications to import.'
  else {
    try {
      checkSize(jobs)
    } catch (error) {
      blocked = (error as Error).message
    }
  }
  return { rows, counts, blocked, jobs: blocked ? null : jobs }
}

export function skippedReport(plan: ImportPlan) {
  return plan.rows.flatMap((row) => {
    if (row.kind === 'new') return []
    const { kind, row: number, reason, incoming } = row
    const match =
      kind === 'invalid'
        ? {}
        : { matchedSource: row.match.source, matchedRow: row.match.row, changedFields: row.changes }
    return [{ row: number, kind, reason, incoming, ...match }]
  })
}
