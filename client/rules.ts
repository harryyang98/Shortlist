import punycode from 'punycode/punycode.js'
import limits from '../contract.json' with { type: 'json' }
export { limits }
export const stages = limits.stages
export const blank = {
  company: '',
  role: '',
  stage: 'Saved',
  url: '',
  until: '',
  jd: '',
  notes: '',
}
export type Job = typeof blank
export type Board = { revision: string; jobs: Job[] }

const skills: Record<string, string> = {
  'C#': 'c#|c sharp',
  '.NET': '(?:asp)?[.]net',
  React: 'react(?:js)?',
  TypeScript: 'typescript',
  JavaScript: 'javascript',
  'Node.js': 'node[.]?js',
  PostgreSQL: 'postgres(?:ql)?',
  SQL: 'sql',
  AWS: 'aws|amazon web services',
  Spark: 'spark',
  Java: 'java',
  Python: 'python',
  Cypress: 'cypress',
  MongoDB: 'mongodb',
  Redux: 'redux',
}

const patterns = Object.entries(skills).map(([name, pattern]) => ({
  name,
  re: new RegExp('(?:^|[^a-z0-9])(?:' + pattern + ')(?=$|[^a-z])', 'i'),
}))
function hits(s: string) {
  return patterns.filter((p) => p.re.test(s)).map((p) => p.name)
}
const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')

function nameError(value: string, field: 'company' | 'role') {
  const company = field === 'company'
  const label = company ? 'company name' : 'job title'
  if (!value.trim()) return 'Enter a ' + label + '.'
  if (value.length > limits[field]) return 'Shorten the ' + label + '.'
  if (/[\p{Cc}<>]|(?:https?:\/\/|www\.)/iu.test(value))
    return 'Use a ' + label + ' without links, markup or line breaks.'
  if (!/\p{L}/u.test(value)) return 'Include a letter in the ' + label + '.'
  return ''
}

function link(s: string) {
  if (!s) return ''
  if (
    !/^https?:\/\/[^/\s]/i.test(s) ||
    /[\s\\]/.test(s) ||
    /[\p{Cc}]/u.test(s) ||
    /^https?:\/\/[^/?#]*[@%]/i.test(s) ||
    s.length > limits.url
  )
    throw Error('Enter a full posting URL starting with https:// or http://.')
  const u = new URL(s)
  // ASCII-only URL parsing can skip validation of an already encoded IDN.
  if (u.hostname.includes('xn--')) {
    const unicode = punycode.toUnicode(u.hostname)
    if (new URL('https://' + unicode).hostname !== u.hostname)
      throw Error('Invalid internationalized domain.')
  }
  const labels = u.hostname.split('.')
  if (
    u.username ||
    u.password ||
    labels.length < 2 ||
    u.hostname.length > 253 ||
    labels.some((x) => !/^(?!-)[a-z0-9-]{1,63}(?<!-)$/i.test(x))
  )
    throw Error('Enter a valid posting domain without credentials.')
  u.hash = ''
  for (const key of [...u.searchParams.keys()]) if (/^utm_/i.test(key)) u.searchParams.delete(key)
  u.searchParams.sort()
  // Decode unreserved ASCII once. Keep encoded path separators distinct from literal slashes.
  const path = u.pathname.replace(/%[0-9a-f]{2}/gi, (escape) => {
    const char = String.fromCharCode(parseInt(escape.slice(1), 16))
    return /[a-zA-Z0-9._~-]/.test(char) ? char : escape.toUpperCase()
  })
  return u.origin + path.replace(/\/+$/, '') + u.search
}

function duplicate(a: Job, b: Job) {
  if (a.url && b.url) {
    // Legacy boards may contain obsolete links. Allow correcting them one by one.
    try {
      return link(a.url) === link(b.url)
    } catch {
      return a.url === b.url
    }
  }
  return norm(a.company) === norm(b.company) && norm(a.role) === norm(b.role)
}
export { hits, norm, link, duplicate, nameError }

export function cooldown(jobs: Job[], company: string) {
  return cooldowns(jobs).get(norm(company))
}

export type Field = 'company' | 'role' | 'url'
export function fieldError(job: Job, field: Field) {
  if (field !== 'url') return nameError(job[field], field)
  try {
    link(job.url.trim())
    return ''
  } catch {
    return 'Use a complete posting URL, e.g. https://example.org/jobs/123.'
  }
}

export type JobIssues = Partial<Record<keyof Job, string>>

export function jobIssues(job: Job): JobIssues {
  const errors: JobIssues = {}
  for (const field of ['company', 'role'] as const) {
    const message = nameError(job[field], field)
    if (message) errors[field] = message
  }
  if (!stages.includes(job.stage)) errors.stage = 'Choose an application stage.'
  if (job.jd.length > limits.jd)
    errors.jd = 'Shorten the job description to ' + limits.jd + ' characters.'
  if (job.notes.length > limits.notes)
    errors.notes = 'Shorten the notes to ' + limits.notes + ' characters.'
  if (job.until) {
    const date = new Date(job.until + 'T00:00:00Z')
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(job.until) ||
      job.until.startsWith('0000') ||
      !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== job.until
    )
      errors.until = 'Use a valid date (YYYY-MM-DD) or leave it blank.'
  }
  try {
    link(job.url)
  } catch {
    errors.url =
      'Enter a complete HTTP or HTTPS posting URL without credentials, or leave it blank.'
  }
  return errors
}

export function validate(job: unknown): asserts job is Job {
  if (!isJob(job)) throw Error('Missing application fields.')
  const [issue] = Object.values(jobIssues(job))
  if (issue) throw Error(issue)
}

export function isJob(value: unknown): value is Job {
  return (
    !!value &&
    typeof value === 'object' &&
    Object.keys(blank).every((k) => {
      const v = (value as Record<string, unknown>)[k]
      return typeof v === 'string' && !v.includes('\0') && v.isWellFormed()
    })
  )
}
export function cooldowns(jobs: Job[]) {
  const now = new Date()
  now.setHours(0, 0, 0, 0)
  const dates = new Map<string, string>()
  for (const job of jobs) {
    const key = norm(job.company)
    if (job.until > (dates.get(key) ?? '') && new Date(job.until + 'T00:00:00') > now)
      dates.set(key, job.until)
  }
  return dates
}

// FileStore serialized .NET property names, while browser exports are plain arrays.
export function backupJobs(data: unknown): unknown {
  if (!data || typeof data !== 'object' || !('Jobs' in data) || !Array.isArray(data.Jobs))
    return data
  if (data.Jobs.length > limits.jobs) throw Error('Backup too large.')
  return data.Jobs.map(({ Company, Role, Stage, Url, Until, Jd, Notes }) => ({
    company: Company,
    role: Role,
    stage: Stage,
    url: Url,
    until: Until,
    jd: Jd,
    notes: Notes,
  }))
}

export function mergeBackup(existing: Job[], incoming: unknown): Job[] {
  if (!Array.isArray(incoming) || incoming.length > limits.jobs) throw Error('Invalid backup.')
  const merged = [...existing]
  const urls = new Set<string>()
  const titles = new Map<string, boolean>()
  for (const [index, value] of [...existing, ...incoming].entries()) {
    validate(value)
    const title = norm(value.company) + '\n' + norm(value.role)
    const url = link(value.url)
    const importing = index >= existing.length
    if (importing && (url ? urls.has(url) || titles.get(title) : titles.has(title))) continue
    titles.set(title, !url || !!titles.get(title))
    if (url) urls.add(url)
    if (!importing) continue
    const { company, role, stage, until, jd, notes } = value
    merged.push({ company, role, stage, until, jd, notes, url: value.url })
    if (merged.length > limits.jobs) throw Error('Too many applications.')
  }
  return merged
}
