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
export function postingDraft(job: Job) {
  const lines = job.jd
    .split(/\r?\n/)
    .map((s) =>
      s
        .trim()
        .replace(/^[-*•#\s]+/, '')
        .replaceAll('**', ''),
    )
    .filter(Boolean)
  function value(label: string) {
    const key = new RegExp('^(?:' + label + ')(?:\\s*[:：–—=]\\s*|\\s+-\\s+|$)', 'i')
    const i = lines.findIndex((s) => key.test(s))
    return i < 0 ? '' : lines[i].replace(key, '').trim() || lines[i + 1] || ''
  }
  let company = value('company(?: name)?|employer|organization|hiring company')
  let role = value('role|job title|title|position|position title')
  const heading = lines[0]?.match(/^(.{2,120}?)\s+(?:at|@|\||–|—|-)\s+(.{2,120})$/i)
  const jobTitle =
    /\b(engineer|developer|analyst|manager|designer|specialist|intern|scientist|consultant|coordinator|architect|administrator|director|technician|associate|accountant|lead)\b/i
  const pair = heading ? heading.slice(1) : lines.slice(0, 2)
  if (
    pair.length === 2 &&
    pair.every((s) => s.length <= 120 && !/[:：!?]|[.]$/.test(s)) &&
    jobTitle.test(pair[0]) !== jobTitle.test(pair[1])
  ) {
    const i = jobTitle.test(pair[0]) ? 0 : 1
    role ||= pair[i]
    if (
      !/^(?:remote|hybrid|full.time|part.time|about|requirements|location|apply|job description)\b/i.test(
        pair[1 - i],
      )
    )
      company ||= pair[1 - i]
  }
  const url =
    (value('url|posting url|link|apply here|job link') || job.jd)
      .match(/https?:\/\/[^\s<>"']+/i)?.[0]
      .replace(/[.,;)\]]+$/, '') ?? ''
  const context = lines.filter(
    (l) =>
      /^(salary|location|work mode|source|job id|requisition|deadline)\s*:/i.test(l) &&
      !job.notes.split('\n').includes(l),
  )
  const notes = [job.notes, ...context].filter(Boolean).join('\n')
  return {
    ...job,
    company: job.company.trim() ? job.company : company,
    role: job.role.trim() ? job.role : role,
    url: job.url.trim() ? job.url : url,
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
