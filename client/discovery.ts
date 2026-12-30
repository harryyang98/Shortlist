import { localMatch, requiredGaps } from './match.ts'
import type { Fit } from './jobFit.ts'
import { sourceNotes } from './posting.ts'
import { agenda, upcoming } from './agenda.ts'
import { dayOf, postingKey } from './openingGroups.ts'
import {
  skillNames,
  blank,
  recentEligibility,
  cooldowns,
  eligible,
  hits,
  norm,
  type Job,
  type ApplicationRow,
} from './rules.ts'
export type Listing = {
  manualId?: string
  others?: Listing[]
  source: string
  first: string
  seen: string
  opening: {
    id: string
    company: string
    role: string
    url: string
    location: string
    mode: string
    description: string
    dateUnknown?: boolean
    published: string
    expires: string | null
    min: number | null
    max: number | null
    currency: string | null
    period: string | null
  }
}
export type Feed = {
  watches?: { id: string; company: string; source: string }[]
  ranking?: { preferences: Preferences; resumeId: string | null } | null
  sources: string[]
  feeds: { source: string; state: string; last: string | null; next: string }[]
  jobs: Listing[]
}
export function refreshReport(previous: Feed, current: Feed, waiting: boolean) {
  if (!current.sources.length) return 'No job sources configured. Follow an employer below.'
  if (waiting) return 'Still waiting for job sources. Check the source status below.'
  const id = (j: Feed['jobs'][number]) => JSON.stringify([j.source, j.opening.id])
  const known = new Set(previous.jobs.map(id))
  const added = current.jobs.filter((j) => !j.manualId && !known.has(id(j))).length
  const count = added ? `${added} new listing${added === 1 ? '' : 's'}.` : 'No new listings.'
  const next = new Date(Math.min(...current.feeds.map((f) => Date.parse(f.next))))
  const failed = current.feeds.some((f) => f.state === 'Retry scheduled')
  const changed = current.feeds.some(
    (f) => f.last && !previous.feeds.some((old) => old.source === f.source && old.last === f.last),
  )
  const status = failed
    ? 'Some sources failed. Showing available listings.'
    : changed
      ? 'Sources updated.'
      : 'Showing cached jobs.'
  return `${status} ${count} Next check ${next.toLocaleString()}.`
}

export const defaults = {
  roles:
    'Software Engineer II, Software Developer II, Intermediate Software Engineer, Senior Software Engineer, Backend, Full Stack, Data Platform, SaaS',
  location: 'Canada',
  mode: '',
  skills: '',
  cad: '',
  authorization: '',
  level: '',
  required: [] as string[],
  alerts: [] as string[],
  digest: '',
}
export type Preferences = typeof defaults
const clean = (s: string) => norm(s.replace(/-/g, ' '))
function phrase(text: string, value: string) {
  const term = clean(value)
  if (!term) return false
  for (let i = text.indexOf(term); i >= 0; i = text.indexOf(term, i + 1)) {
    if (
      !/[\p{L}\p{N}]/u.test(text.charAt(i - 1)) &&
      !/[\p{L}\p{N}]/u.test(text.charAt(i + term.length))
    )
      return true
  }
  return false
}

// A close content match is a review prompt, never a unique posting identifier.
function descriptionKey(company: string, role: string, description: string) {
  const body = clean(description.replace(/[•▪●]/g, ' '))
  return body.length < 120 ? '' : JSON.stringify([norm(company), clean(role), body])
}

export function historyIndex(jobs: Job[], resume: string) {
  const descriptions = new Map<string, number>()
  const companies = new Set<string>(),
    urls = new Set<string>(),
    allTitles = new Set<string>(),
    titles = new Set<string>()
  for (const [i, j] of jobs.entries()) {
    const key = descriptionKey(j.company, j.role, j.jd ?? '')
    if (key) descriptions.set(key, i)
    companies.add(norm(j.company))
    allTitles.add(norm(j.company) + '\n' + norm(j.role))
    if (j.url) urls.add(postingKey(j.url))
    else titles.add(norm(j.company) + '\n' + norm(j.role))
  }
  return {
    descriptions,
    companies,
    urls,
    titles,
    allTitles,
    hasResume: !!resume.trim(),
    skills: new Set(hits(resume)),
  }
}
export function recommend(
  listing: Listing,
  p: Preferences,
  history: ReturnType<typeof historyIndex>,
  dates: ReadonlyMap<string, string>,
  today?: string,
) {
  const j = listing.opening
  const job = {
    ...blank,
    role: j.role,
    company: j.company,
    jd: j.description,
    url: j.url,
    notes: sourceNotes(listing),
  }
  const tracked =
    (job.url
      ? [listing, ...(listing.others ?? [])].some(
          (x) => x.opening.url && history.urls.has(postingKey(x.opening.url)),
        )
      : history.allTitles.has(norm(j.company) + '\n' + norm(j.role))) ||
    history.titles.has(norm(j.company) + '\n' + norm(j.role))
  const possibleCopy = tracked
    ? undefined
    : history.descriptions.get(descriptionKey(job.company, job.role, job.jd))
  const expired = !!(today && j.expires && j.expires.slice(0, 10) < today)
  const until = eligible(dates, job)
  const factors: { points: number; reason: string }[] = []
  const reasons: string[] = []
  let score = 0
  const add = (points: number, reason: string) => {
    factors.push({ points, reason })
    score += points
    reasons.push(reason)
  }
  const role = clean(j.role),
    text = clean(j.role + ' ' + j.description)
  const targets = p.roles.split(',').map(clean).filter(Boolean)
  if (targets.includes(role)) add(7, 'Exact target role')
  else if (targets.some((s) => phrase(role, s))) add(5, 'Target role')
  if (p.level && phrase(role, p.level)) add(2, 'Level')
  if (
    p.location.trim() &&
    (clean(j.location).includes(clean(p.location)) || clean(j.location) === 'anywhere')
  )
    add(2, 'Location')
  if (p.mode && p.mode === j.mode) add(2, p.mode)
  const required = p.required ?? []
  const requiredSkills = history.hasResume ? requiredGaps(localMatch(j.description, '')) : []
  const covered = requiredSkills.filter((s) => history.skills.has(s))
  const missing = requiredSkills.filter((s) => !history.skills.has(s))
  if (covered.length)
    add(Math.min(6, 2 * covered.length), 'Required skills on resume · ' + covered.join(', '))
  const shared = hits(text).filter((s) => history.skills.has(s) && !covered.includes(s))
  if (shared.length) add(Math.min(5, shared.length), 'Resume · ' + shared.join(', '))
  const found = new Set(hits(text))
  const matched = skillNames(p.skills)
    .map(norm)
    .filter((s) => {
      const [canonical] = hits(s)
      return canonical && norm(canonical) === s ? found.has(canonical) : phrase(text, s)
    })
  if (matched.length) add(2, 'Skills · ' + matched.join(', '))
  if (p.cad && j.currency === 'CAD' && j.period === 'yearly' && j.max !== null)
    j.max >= Number(p.cad) ? add(2, 'Range reaches target') : add(-3, 'Below salary target')
  if (p.authorization.trim())
    text.includes(clean(p.authorization))
      ? add(1, 'Authorization phrase found · verify')
      : reasons.push('Check work eligibility')
  if (history.companies.has(norm(j.company))) add(-1, 'Company on board')
  if (until) add(-12, 'Cooldown until ' + until)
  const warnings: string[] = []
  if (expired) warnings.push('Expired')
  if (missing.length) warnings.push('Check resume evidence · ' + missing.join(', '))
  const blocked: string[] = []
  const unknown: string[] = []
  function check(key: string, ok: boolean | null, label: string) {
    if (ok === true) return
    const msg = label + (ok === null ? ' · verify' : ' · mismatch')
    warnings.push(msg)
    if (required.includes(key)) (ok === null ? unknown : blocked).push(msg)
  }
  if (p.cad)
    check(
      'cad',
      j.currency === 'CAD' && j.period === 'yearly' && j.max != null
        ? j.max >= Number(p.cad)
        : null,
      'Salary',
    )
  if (p.mode)
    check(
      'mode',
      ['Remote', 'Hybrid', 'On-site'].includes(j.mode) ? p.mode === j.mode : null,
      'Work arrangement',
    )
  if (p.location.trim())
    check(
      'location',
      !j.location.trim() || /^(unknown|unspecified)$/i.test(j.location)
        ? null
        : clean(j.location).includes(clean(p.location)) || clean(j.location) === 'anywhere',
      'Region',
    )
  // A keyword cannot establish work authorization, even when present.
  if (p.authorization.trim()) check('authorization', null, 'Work eligibility')
  return {
    listing,
    adjustment: 0,
    fit: undefined as Fit | null | undefined,
    patterns: [] as string[],
    job,
    tracked,
    until,
    score,
    factors,
    possibleCopy,
    expired,
    reasons,
    warnings,
    excluded: blocked.length > 0,
    reviewRequired: unknown.length > 0 || possibleCopy !== undefined,
  }
}
function eligibleMatch(r: ReturnType<typeof recommend>, today: string) {
  const end = r.listing.opening.expires?.slice(0, 10)
  return (
    !r.tracked &&
    !r.until &&
    !r.excluded &&
    !r.reviewRequired &&
    (!end || end >= today) &&
    (r.fit === undefined ? r.score >= 5 : r.fit?.strong === true)
  )
}
export const alertTypes = ['New matches', 'Interviews', 'Follow-ups', 'Cooldowns', 'Deadlines']
export function reminders(
  items: ApplicationRow[],
  ranked: ReturnType<typeof recommend>[],
  p: Preferences,
  today: string,
) {
  const notes: string[] = []
  const date = (n: number) => new Date(Date.parse(today) + n * 86400000).toISOString().slice(0, 10)
  const add = (kind: string, line: string) => {
    if (p.alerts.includes(kind)) notes.push(kind + ' · ' + line)
  }
  const dates = cooldowns(
    items.map((item) => item.job),
    '',
    items,
  )
  const announced = new Set<string>()
  const exceptions = new Set(
    [...dates]
      .filter(([key, until]) => key.includes('\n') && until > today)
      .map(([key]) => key.split('\n')[0]),
  )
  for (const { job, roleOnly } of items) {
    const company = norm(job.company)
    const key = roleOnly ? company + '\n' + norm(job.role) : company
    const until = roleOnly ? eligible(dates, job) : dates.get(company)
    if (
      until &&
      job.until === until &&
      recentEligibility(job, today) &&
      !announced.has(key) &&
      (!roleOnly || until > (dates.get(company) ?? ''))
    ) {
      announced.add(key)
      const scope = roleOnly
        ? ' · ' + job.role
        : exceptions.has(company)
          ? ' · company hold ended, role restrictions remain'
          : ''
      add(
        'Cooldowns',
        job.company +
          scope +
          (exceptions.has(company) && !roleOnly ? ' · ' : ' · eligible since ') +
          until,
      )
    }
  }
  for (const e of upcoming(agenda(items, ranked), today)) {
    if (e.kind === 'Reapply') continue
    const j = e.match?.job ?? items[e.index].job
    add(
      e.kind === 'Interview' ? 'Interviews' : e.kind === 'Deadline' ? 'Deadlines' : 'Follow-ups',
      j.company + ' · ' + e.title + ' · ' + e.day,
    )
  }
  const matches = ranked.filter((r) => eligibleMatch(r, today) && dayOf(r.listing.first) <= today)
  for (const { listing, job } of matches)
    if (dayOf(listing.first) === today) add('New matches', job.role + ' · ' + job.company)
  if (p.digest)
    notes.unshift(
      p.digest +
        ' summary · ' +
        matches.filter((r) => dayOf(r.listing.first) >= date(p.digest === 'Daily' ? 0 : -6))
          .length +
        ' new matches',
    )
  return notes
}

export function orderScore(m: ReturnType<typeof recommend>) {
  return m.score + (m.adjustment ?? 0)
}
export function dailyMatches(ranked: ReturnType<typeof recommend>[], today: string) {
  const week = new Date(Date.parse(today) - 6 * 86400000).toISOString().slice(0, 10)
  return ranked
    .filter(
      (r) =>
        eligibleMatch(r, today) &&
        dayOf(r.listing.first) >= week &&
        dayOf(r.listing.first) <= today,
    )
    .sort(
      (a, b) =>
        (b.fit?.score ?? 0) - (a.fit?.score ?? 0) ||
        Number(dayOf(b.listing.first) === today) - Number(dayOf(a.listing.first) === today) ||
        orderScore(b) - orderScore(a) ||
        b.listing.first.localeCompare(a.listing.first) ||
        a.job.url.localeCompare(b.job.url),
    )
    .slice(0, 10)
}
