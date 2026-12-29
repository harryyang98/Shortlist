import { limits, type Job } from './rules.ts'
import type { Listing } from './discovery.ts'
export function sourceNotes(l: Listing) {
  const o = l.opening
  return [
    'Discovered via ' + l.source + ' · ' + o.id,
    o.location,
    o.mode,
    [o.currency, [o.min, o.max].map((v) => v ?? '?').join(' – '), o.period]
      .filter(Boolean)
      .join(' '),
    l.seen ? 'Seen ' + l.seen.slice(0, 10) : '',
    o.dateUnknown || !o.published ? '' : 'Posted ' + o.published.slice(0, 10),
    o.expires ? 'Deadline ' + o.expires.slice(0, 10) : '',
  ]
    .filter(Boolean)
    .join(' | ')
}
// Only extract explicitly labelled fields. Keep the original text for human review.
export function postingDraft(job: Job) {
  const lines = job.jd.split(/\r?\n/).map((s) => s.trim())
  const value = (pattern: RegExp) =>
    lines
      .find((l) => pattern.test(l))
      ?.replace(pattern, '')
      .trim() ?? ''
  const company = value(/^(company|employer)\s*:\s*/i)
  const role = value(/^(role|job title|title|position)\s*:\s*/i)
  const url =
    value(/^(url|posting url|link)\s*:\s*/i) || lines.find((l) => /^https?:\/\/\S+$/i.test(l)) || ''
  const context = lines.filter(
    (l) =>
      /^(salary|location|work mode|source|job id|requisition|deadline)\s*:/i.test(l) &&
      !job.notes.split('\n').includes(l),
  )
  const notes = [job.notes, ...context].filter(Boolean).join('\n')
  return {
    ...job,
    company: job.company || company,
    role: job.role || role,
    url: job.url || url,
    notes: notes.length <= limits.notes ? notes : job.notes,
  }
}
export function changeLines(before: string, after: string) {
  const a = before.split('\n'),
    b = after.split('\n')
  const difference = (lines: string[], other: string[]) => {
    const rest = new Map<string, number>()
    for (const l of other) rest.set(l, (rest.get(l) ?? 0) + 1)
    return lines.filter((l) => {
      const n = rest.get(l) ?? 0
      if (n) rest.set(l, n - 1)
      return !n && l.trim()
    })
  }
  return { removed: difference(a, b), added: difference(b, a) }
}
