import { link, norm } from './rules.ts'
export const categories = [
  'Hiring manager',
  'Possible team lead',
  'Recruiter',
  'Company overview',
  'Recent news',
  'Interview preparation',
] as const
export type Category = (typeof categories)[number]
export type Research = {
  company: string
  role: string
  applicationId: string | null
  category: Category
  name: string
  url: string
  quote: string
  note: string
  checked: string
  published: string | null
  confirmed: boolean
}
export function sourceUrl(s: string) {
  try {
    return /^https:\/\//i.test(s) && link(s) ? s : ''
  } catch {
    return ''
  }
}
export function peopleIn(source: string) {
  const leads: { name: string; category: Category; quote: string }[] = []
  const lines = source.split(/\r?\n|(?<=[.!?])\s+/)
  const name = String.raw`([\p{Lu}][\p{L}'’\-]+(?:\s+[\p{Lu}][\p{L}'’\-]+){1,3})`
  for (const line of lines) {
    const quote = line.trim()
    const role = quote.match(
      /\b(hiring manager|reports? (?:directly )?to|team lead|recruiter|talent acquisition(?: partner)?)\b\s*(?:is\b|[:—–-])?\s*/i,
    )
    if (!role) continue
    const before =
        quote
          .slice(0, role.index)
          .trim()
          .replace(/ is(?: the| our)?$/i, '') + ' ',
      after = quote.slice(role.index! + role[0].length)
    const person =
      after.match(new RegExp('^' + name, 'u'))?.[1] ??
      before.match(new RegExp(name + '[, (—–-]+$', 'u'))?.[1]
    if (
      !person ||
      /\b(manager|team|director|president|engineering|talent|department|head|officer|recruiting|recruiter|lead|software|vice)\b/i.test(
        person,
      ) ||
      leads.some((l) => l.name === person)
    )
      continue
    const category = /recruiter|talent/i.test(role[1])
      ? 'Recruiter'
      : directEvidence(quote, person)
        ? 'Hiring manager'
        : 'Possible team lead'
    const pos = quote.indexOf(person)
    const start = Math.max(0, pos - 250)
    leads.push({ name: person, category, quote: quote.slice(start, start + 600) })
    if (leads.length === 6) break
  }
  return leads
}
export function researchQueries(company: string, role: string, team: string) {
  const employer = '"' + company.trim() + '"'
  const target = [employer, role.trim(), team.trim()].filter(Boolean).join(' ')
  return [
    ['Hiring announcement', target + ' ("hiring manager" OR "hiring for my team")'],
    [
      'Team leadership',
      employer + ' ' + (team.trim() || role.trim()) + ' ("director" OR "team lead" OR "manager")',
    ],
    ['Professional profiles', 'site:linkedin.com/in/ ' + target + ' manager'],
    ['Company overview', employer + ' official website leadership products'],
    ['Recent news', employer + ' news when:90d'],
    ['Interview process', target + ' interview process careers'],
  ]
}
export function directEvidence(quote: string, name: string) {
  const text = norm(quote)
  const person = norm(name)
  if (
    !person ||
    !text.includes(person) ||
    /\b(?:not|former|previous|possibly|may be|might be)\b/.test(text)
  )
    return false
  const normalized = text.split(person)
  if (normalized.length !== 2) return false
  const [before, after] = normalized
  return (
    (/\bhiring manager\s*(?:(?:is|was)\s+|[:—–-]\s*)?$/.test(before) && !/^\p{L}/u.test(after)) ||
    (!/\p{L}$/u.test(before) &&
      /^\s*(?:is (?:the |our )?|[,(:—–-]\s*(?:the )?)hiring manager\b/.test(after))
  )
}
