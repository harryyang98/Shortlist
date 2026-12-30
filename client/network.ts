import { norm, type ApplicationRow } from './rules.ts'
import { kindOf } from './stages.ts'
import { shiftDay } from './agenda.ts'
import { peopleIn, sourceUrl, type Research } from './research.ts'
import type { Listing } from './discovery.ts'
export const stages = [
  'Connection requested',
  'Connected',
  'Message sent',
  'Referral requested',
  'Referred',
  'Reply received',
  'Conversation',
  'Follow-up sent',
  'Do not contact',
] as const
export type Activity = { day: string; stage: (typeof stages)[number]; note: string }
export type Relationship = {
  company: string
  name: string
  role: string
  applicationId: string
  next: string | null
  history: Activity[]
}
export type Hit = { url: string; title: string; text: string }
export function candidates(sources: Hit[], company: string, role: string) {
  const results = new Map<
    string,
    { name: string; category: Research['category']; sources: Hit[]; score: number; why: string }
  >()
  for (const hit of sources) {
    if (!sourceUrl(hit.url)) continue
    const body = norm(hit.title + ' ' + hit.text)
    if (!body.includes(norm(company))) continue
    const relevant = !!role && body.includes(norm(role))
    const leads = peopleIn(hit.text + '\n' + hit.title)
    const match = hit.title.match(
      /^([\p{Lu}][\p{L}’'-]+(?: [\p{Lu}][\p{L}’'-]+){1,3})\s*[-–—|,]\s*(.{1,130})/u,
    )
    if (
      match &&
      /recruiter|talent acquisition|team lead|engineering manager|director of/i.test(match[2]) &&
      norm(match[1]) !== norm(company) &&
      !leads.some((l) => l.name === match[1])
    )
      leads.push({
        name: match[1],
        quote: hit.title,
        category: /recruiter|talent/i.test(match[2]) ? 'Recruiter' : 'Possible team lead',
      })
    for (const lead of leads) {
      const key = norm(lead.name)
      const score =
        (lead.category === 'Hiring manager' ? 4 : lead.category === 'Recruiter' ? 2 : 1) +
        (relevant ? 2 : 0)
      const why =
        (relevant ? 'Employer and role match' : 'Employer mention only') +
        ' · ' +
        (lead.category === 'Hiring manager'
          ? 'explicit manager wording'
          : lead.category === 'Recruiter'
            ? 'recruiting role'
            : 'possible reporting line')
      const existing = results.get(key)
      const sources = existing?.sources ?? []
      if (!sources.some((s) => s.url === hit.url)) sources.push({ ...hit, text: lead.quote })
      if (!existing || score > existing.score) {
        sources.sort((a, b) => Number(b.url === hit.url) - Number(a.url === hit.url))
        results.set(key, { name: lead.name, category: lead.category, score, why, sources })
      }
    }
  }
  return [...results.values()].sort(
    (a, b) => b.score - a.score || b.sources.length - a.sources.length,
  )
}
export const formats = [
  'Connection request',
  'Recruiter email',
  'Referral request',
  'Follow-up',
] as const
export function outreach(
  type: (typeof formats)[number],
  name: string,
  company: string,
  role: string,
  signature: string,
  evidence: string,
  link: string,
) {
  const greeting = 'Hi ' + (name.trim().split(/\s+/)[0] || 'there') + ','
  const job = role + ' role at ' + company
  if (type === 'Connection request')
    return (
      greeting +
      ' I’m interested in the ' +
      job +
      ' and would appreciate connecting to learn more about the team.'
    )
  const line =
    type === 'Referral request'
      ? 'I’m interested in the ' +
        job +
        '. If you know my work well enough, would you feel comfortable referring me? No pressure if not.'
      : type === 'Follow-up'
        ? 'I wanted to follow up on the ' +
          job +
          '. Is there an update on next steps or anything else I can share?'
        : 'I’m interested in the ' +
          job +
          '. Are you the right person to ask about the team’s priorities for this role?'
  return [
    greeting,
    line,
    evidence.trim(),
    sourceUrl(link),
    'Thank you,\n' + (signature.trim() || '[Your name]'),
  ]
    .filter(Boolean)
    .join('\n\n')
}
export function strategy(
  row: ApplicationRow,
  today: string,
  gaps: number | null,
  contacts: string[],
  research: Research[],
  threads: Relationship[],
) {
  const state = kindOf(row.job.stage)
  const relevant = threads.filter((t) => t.applicationId === row.id)
  const allowed = (name: string) =>
    !threads.some(
      (t) =>
        norm(t.name) === norm(name) &&
        norm(t.company) === norm(row.job.company) &&
        t.history.at(-1)?.stage === 'Do not contact',
    )
  const manager = research.find(
    (r) =>
      r.applicationId === row.id &&
      r.role === row.job.role &&
      r.company === row.job.company &&
      r.confirmed &&
      r.category === 'Hiring manager' &&
      allowed(r.name),
  )
  const referral = contacts.find(allowed)
  const status = relevant
    .filter((t) => allowed(t.name))
    .map(
      (t) =>
        t.history
          .filter((h) =>
            ['Referred', 'Referral requested', 'Reply received', 'Conversation'].includes(h.stage),
          )
          .at(-1)?.stage,
    )
  const done = row.readiness?.resume && row.readiness.evidence && gaps === 0
  const tip = (title: string, reason: string, target: string) => ({ title, reason, target })
  if (row.rejected || state === 'Closed' || state === 'Rejected')
    return tip(
      'Review your previous attempt',
      'Check eligibility before applying again.',
      '#reapply-heading',
    )
  if (state === 'Offer')
    return tip('Review the offer', 'Check your response deadline and terms in Offers.', '')
  if (state === 'Interview')
    return tip(
      'Prepare for the next round',
      'Use your interview notes and practice prompts.',
      '#rounds-heading',
    )
  if (state !== 'Saved' || row.submitted)
    return tip(
      'Track the response',
      'Check your communication history before sending another message.',
      '.log summary',
    )
  if (row.deadline && row.deadline < today)
    return tip(
      'Check whether the role is still open',
      'The recorded deadline has passed. Verify the listing before proceeding.',
      '.posting-text summary',
    )
  const urgent = row.deadline && row.deadline <= shiftDay(today, 2)
  if (urgent)
    return tip(
      done ? 'Apply promptly' : 'Finish your checklist today',
      'Deadline ' + row.deadline + '. Verify the required evidence and avoid waiting for a reply.',
      '.ready-heading',
    )
  if (gaps || !row.job.jd.trim() || gaps === null)
    return tip(
      'Check your resume first',
      gaps
        ? gaps +
            (gaps === 1 ? ' required skill has' : ' required skills have') +
            ' no matching evidence. Review the posting before applying.'
        : 'Compare your resume with the full posting to check the requirements.',
      '.resume > summary',
    )
  if (status.includes('Referred'))
    return tip(
      'Use your referral',
      'Check the referral instructions before applying.',
      '.ready-heading',
    )
  if (status.includes('Referral requested'))
    return tip(
      'Check the pending referral',
      'Review the conversation and keep preparing. Avoid duplicate requests.',
      '.network summary',
    )
  if (referral && !relevant.length)
    return tip(
      'Consider a referral from ' + referral,
      'You have a company contact. Ask only if they know your work.',
      '.network summary',
    )
  if (manager && !relevant.length)
    return tip(
      'Consider contacting ' + manager.name,
      'You verified this manager for this opening. Ask one focused question.',
      '.network summary',
    )
  return tip(
    done ? 'Apply after a final review' : 'Finish preparing your application',
    done
      ? 'Your evidence and resume have been reviewed. Check the employer’s instructions.'
      : 'Review the required materials before submitting.',
    '.ready-heading',
  )
}
export function boardFromUrl(raw: string) {
  try {
    const u = new URL(raw)
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return
    const provider = Object.entries({
      'jobs.lever.co': 'Lever',
      'jobs.eu.lever.co': 'Lever EU',
      'jobs.ashbyhq.com': 'Ashby',
      'boards.greenhouse.io': 'Greenhouse',
      'job-boards.greenhouse.io': 'Greenhouse',
    }).find(([host]) => u.hostname === host)?.[1]
    const board = u.pathname.split('/')[1]
    if (provider && /^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/.test(board) && board !== 'embed')
      return { provider, board }
  } catch {
    return
  }
}
export function marketSignals(listings: Listing[], today: string, research: Research[]) {
  const companies = new Map<
    string,
    { company: string; recent: number; previous: number; stories: Research[] }
  >()
  function entry(company: string) {
    const key = norm(company)
    if (!companies.has(key)) companies.set(key, { company, recent: 0, previous: 0, stories: [] })
    return companies.get(key)!
  }
  for (const { opening, first, manualId } of listings) {
    if (manualId) continue
    const date = (opening.dateUnknown ? first : opening.published).slice(0, 10)
    if (
      date > today ||
      date < shiftDay(today, -13) ||
      (opening.expires && opening.expires.slice(0, 10) < today)
    )
      continue
    entry(opening.company)[date >= shiftDay(today, -6) ? 'recent' : 'previous']++
  }
  for (const r of research)
    if (
      r.category === 'Recent news' &&
      (r.published ?? r.checked) >= shiftDay(today, -90) &&
      /hir(?:e|ing)|expan|growth|funding|raise[ds]|new office|opening/i.test(r.quote)
    )
      entry(r.company).stories.push(r)
  return [...companies.values()]
    .filter((c) => c.recent || c.stories.length)
    .sort(
      (a, b) =>
        b.stories.length - a.stories.length ||
        b.recent - a.recent ||
        a.company.localeCompare(b.company),
    )
}
