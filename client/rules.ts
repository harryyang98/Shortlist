import { kindOf, validStage } from './stages.ts'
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
export type BoardTask = { title: string; due: string; done: boolean }
export type Meeting = {
  id: string
  time: string
  zone: string
  minutes: number
  link: string
  place: string
  interviewer: string
}
export type Round = {
  meeting?: Meeting | null
  done?: boolean
  kind: string
  date: string
  status: string
  notes: string
  outcome: string
  followUp: string
  due: string | null
}
export type Packet = {
  voided?: boolean
  version: number
  recorded: string
  company: string
  role: string
  channel: string
  resumeId?: string | null
  resume?: string
  letter?: string
  posting?: string
}
export type Communication = { day: string; kind: string; person: string; note: string }
export type Materials = {
  communications?: Communication[]
  channel?: string
  referenceCode?: string
  referral?: string
}
export type Plan = Materials & {
  capture?: boolean
  letterId?: string | null
  deadline?: string | null
  setDeadline?: boolean
  submitted: string | null
  setSubmitted: boolean
  tasks: BoardTask[]
  cooldownMonths: number | null
  resumeId: string | null
  rejected: string | null
  roleOnly: boolean
  rounds: Round[]
  until: string | null
}
export type Decision = 'pending' | 'done' | 'skipped'
export type Readiness = { evidence: boolean; resume: boolean; letter: Decision; export: Decision }
export type ApplicationRow = Materials & {
  readiness?: Readiness | null
  demoGaps?: number | null
  priorApplication?: string | null
  packets?: Packet[]
  deadline?: string | null
  submitted?: string | null
  tasks?: BoardTask[]
  cooldownMonths?: number | null
  resumeId?: string | null
  rejected: string | null
  roleOnly: boolean
  rounds: Round[]
  id: string
  version: number
  job: Job
  createdAt: string
  updatedAt: string
  history: Array<{ stage: string; at: string | null; rejectionDate?: string | null }>
}
export type Board = { revision: string; jobs: Job[]; items?: ApplicationRow[] }

const skills: Record<string, string> = {
  'C#': 'c#|c sharp',
  '.NET': '(?:asp)?[.]net',
  React: 'react(?:[. ]?js)?',
  TypeScript: 'typescript|(?<![.])ts',
  JavaScript: 'javascript|(?<![.]|node |react |vue |angular )js',
  'Node.js': 'node[. ]?js',
  PostgreSQL: 'postgres(?:ql)?',
  SQL: 'sql',
  AWS: 'aws|amazon web services',
  Spark: 'spark',
  Java: 'java',
  Python: 'python',
  Cypress: 'cypress',
  MongoDB: 'mongodb',
  Redux: 'redux',
  Azure: 'azure',
  Docker: 'docker',
  Kubernetes: 'kubernetes|k8s|aks',
  'CI/CD': 'ci[ /-]+cd|continuous integration|continuous delivery|continuous deployment',
  'REST APIs': 'restful(?: apis?)?|rest apis?',
  'GitHub Actions': 'github actions',
  'SQL Server': 'sql server|mssql',
  'Entity Framework': 'entity framework|ef core',
  Microservices: 'microservices?',
  'Automated testing':
    'automated tests?|automated testing|test automation|unit test(?:s|ing)?|integration test(?:s|ing)?',
  Angular: 'angular(?:js)?',
  Vue: 'vue(?:[.]js)?',
  Redis: 'redis',
  Kafka: 'kafka',
  Terraform: 'terraform',
  'Google Cloud': 'google cloud|gcp',
  'Power BI': 'power bi',
  'Machine learning': 'machine learning',
  GraphQL: 'graphql',
  Go: 'golang|go programming',
  'C++': 'c[+][+]',
  Rust: 'rust',
  Linux: 'linux',
  'System design': 'system design|distributed systems',
}

const patterns = Object.entries(skills).map(([name, pattern]) => ({
  name,
  re: new RegExp('(?:^|[^a-z0-9])(?:' + pattern + ')(?=$|[^a-z])', 'i'),
}))
export function supportedPosting(posting: string, evidence: string) {
  const known = hits(evidence)
  for (const { name, re } of patterns) {
    if (!known.includes(name)) posting = posting.replace(new RegExp(re.source, 'gi'), ' ')
  }
  return posting.trim()
}
function hits(s: string) {
  return patterns.filter((p) => p.re.test(s)).map((p) => p.name)
}
const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ')

// Keep unfamiliar skills usable when copying a free-form profile into ranking.
export function skillNames(raw: string) {
  const names = new Map<string, string>()
  for (const part of raw.split(/[\n,;，；•|]+/)) {
    const rawName = part.replace(/^\s*[-*]\s*/, '').trim()
    const name = /^visual basic$/i.test(rawName)
      ? rawName
      : rawName
          .replace(
            /\s*(?:[·:–—-]|\()?\s*\b(?:beginner|basic|novice|intermediate|advanced|expert|proficient|junior|senior|\d+\+?\s*(?:yrs?|years?)(?: of experience)?)\)?\s*$/i,
            '',
          )
          .trim()
    if (!name) continue
    const known = hits(name)
    const canonical = /^(js|javascript|ts|typescript|react[.]?js|nodejs|postgres|k8s|gcp)$/i.test(
      name,
    )
      ? (known[0] ?? name)
      : name
    if (!names.has(norm(canonical))) names.set(norm(canonical), canonical)
  }
  return [...names.values()]
}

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
  if (!validStage(job.stage)) errors.stage = 'Choose an application stage.'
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
export function cooldowns(jobs: Job[], today: string, items?: ApplicationRow[]) {
  const dates = new Map<string, string>()
  for (const [i, job] of jobs.entries()) {
    const key = norm(job.company) + (items?.[i]?.roleOnly ? '\n' + norm(job.role) : '')
    // Validated YYYY-MM-DD strings sort in calendar order.
    if (job.until > (dates.get(key) ?? today)) dates.set(key, job.until)
  }
  return dates
}

export function eligible(dates: ReadonlyMap<string, string>, job: Job) {
  const company = norm(job.company)
  return [dates.get(company) ?? '', dates.get(company + '\n' + norm(job.role)) ?? ''].sort()[1]
}

// Compare calendar dates independently of daylight-saving transitions.
export function recentEligibility(job: Job, today: string) {
  if (!job.until || (kindOf(job.stage) !== 'Rejected' && kindOf(job.stage) !== 'Closed'))
    return false
  const age = Date.parse(today) - Date.parse(job.until)
  return age >= 0 && age < 7 * 86400000
}

export function checkSize(jobs: Job[]) {
  if (jobs.length > limits.jobs)
    throw Error('A board holds at most ' + limits.jobs + ' applications.')
  const body = JSON.stringify({ revision: '0'.repeat(36), jobs })
  if (new Blob([body]).size > limits.bytes)
    throw Error('Board exceeds the request size limit. Shorten descriptions or notes.')
}
