import { blank, norm, type ApplicationRow, type Plan } from './rules.ts'
import { kindOf } from './stages.ts'
const months =
  'january february march april may june july august september october november december'.split(' ')
export function explicitDates(text: string) {
  const dates = new Set<string>()
  for (const [raw] of text.matchAll(
    /\b(?:\d{4}-\d\d-\d\d|(?:[a-z]{3,9}\.? \d{1,2}|\d{1,2} [a-z]{3,9}\.?),? \d{4})\b/gi,
  )) {
    let day = raw
    if (!day.includes('-')) {
      const [a, b, y] = raw.replace(/[.,]/g, '').split(' ')
      const month = (Number(a) ? b : a).toLowerCase()
      const m =
        months.findIndex(
          (name) =>
            name === month ||
            name.slice(0, 3) === month ||
            (name === 'september' && month === 'sept'),
        ) + 1
      if (!m) continue
      day = [y, String(m).padStart(2, '0'), (Number(a) ? a : b).padStart(2, '0')].join('-')
    }
    const stamp = Date.parse(day)
    if (
      !day.startsWith('0000') &&
      Number.isFinite(stamp) &&
      new Date(stamp).toISOString().slice(0, 10) === day
    )
      dates.add(day)
  }
  return [...dates]
}
export function extractPosting(text: string) {
  const lines = text
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
  const field = (pattern: string) =>
    lines
      .map((l) => l.match(new RegExp('^(?:' + pattern + ')\\s*[:|–-]\\s*(.+)$', 'i'))?.[1])
      .find(Boolean) ?? ''
  const header = field('job title|title|position|role|job') || lines[0] || ''
  const [title, employer, place] = header.split(/\s+(?:at|@|[|–—-])\s+/i)
  const hiring = text.match(
    /^(.{2,90}?) (?:is hiring|is seeking|is looking for) (?:an? )?([^.,!\n]{2,90})/im,
  )
  const first = (title ?? '').replace(/^(?:job title|role|position|title):\s*/i, '')
  const role = field('job title|title|position|role|job')
    ? first
    : hiring?.[2] ||
      (first.length <= 100 &&
      !first.includes(':') &&
      (employer ||
        /\b(engineer|developer|manager|analyst|designer|scientist|consultant|coordinator|specialist|intern|associate|director|lead|technician|administrator|architect)\b/i.test(
          first,
        ))
        ? first
        : '')
  const company =
    field('company|employer|organization') ||
    hiring?.[1] ||
    (employer && !/^(remote|hybrid|on.site)\b/i.test(employer) ? employer : '') ||
    (role === first &&
    lines[1] &&
    !/[:.$]|remote|hybrid|^http/i.test(lines[1]) &&
    lines[1].length <= 80
      ? lines[1]
      : '')
  const location =
    field('location|based in|work location|job location') ||
    place ||
    (/^(remote|hybrid|on.site)\b/i.test(employer) ? employer : '') ||
    lines.find((l) => /^(remote|hybrid|on.site)\b/i.test(l)) ||
    ''
  const salary =
    field('salary|base salary|pay|compensation|salary range|pay range') ||
    lines.find((l) => /(?:\$|€|£|CAD |USD )\d[\d,.]*\s*(?:k\b|per |\/|[-–]|to )/i.test(l)) ||
    ''
  const deadline = explicitDates(
    lines
      .filter((l) => /deadline|apply by|closing date|applications? close|apply before/i.test(l))
      .join('\n'),
  )
  const requirements: string[] = []
  let section = false
  for (const line of lines) {
    const match = line.match(
      /^(?:minimum |key |required )?(?:requirements|qualifications|skills|what you bring|what you.ll need|must.haves)\s*:?\s*(.*)$/i,
    )
    if (match) {
      section = true
      if (match[1]) requirements.push(match[1])
      continue
    }
    if (
      /^(?:benefits|responsibilities|about |salary|location|pay|compensation|how to apply|apply by|deadline|closing date|preferred|https?:)|:$|^[\w ]{1,30}:/i.test(
        line,
      )
    )
      section = false
    if (section || /\b(?:must have|required|years of experience)\b/i.test(line))
      requirements.push(line)
  }
  return {
    company,
    role,
    location,
    salary,
    requirements: requirements.slice(0, 12).join('\n').slice(0, 4000),
    deadline: deadline.length === 1 ? deadline[0] : '',
    url: text.match(/https?:\/\/[^\s<>"]+/i)?.[0].replace(/[.,;]+$/, '') ?? '',
  }
}
export function postingJob(fields: ReturnType<typeof extractPosting>, jd: string) {
  const { company, role, location, salary, requirements, url } = fields
  return {
    ...blank,
    company: company.trim(),
    role: role.trim(),
    url: url.trim(),
    jd,
    notes: [
      location && 'Location: ' + location,
      salary && 'Salary: ' + salary,
      requirements && 'Requirements:\n' + requirements,
    ]
      .filter(Boolean)
      .join('\n'),
  }
}
export type MailUpdate = {
  type: 'Interview' | 'Rejection' | 'Reply' | 'Receipt'
  day: string
  interview: string
  note: string
}
export function readMail(text: string, items: ApplicationRow[]) {
  const current = text.split(/(?:^|\n)(?:>+|On .+ wrote:|-+Original Message-+)/i)[0]
  const type: MailUpdate['type'] =
    /not (?:be )?(?:moving|proceeding|going) (?:forward|ahead)|not (?:been )?selected|(?:proceed|move forward|moving forward) with (?:other|another) candidate|regret to inform|decided (?:not to (?:proceed|move forward)|to pass)|unsuccessful/i.test(
      current,
    )
      ? 'Rejection'
      : /\b(?:interview|phone screen|recruiter screen|technical screen)\b/i.test(current) &&
          /invite|invitation|schedule|interview (?:you|on|for)|availability|available|meet with|confirmed|interview[: ]+\d/i.test(
            current,
          ) &&
          !/cancel(?:led|ed)|reschedul/i.test(current)
        ? 'Interview'
        : /received your application|application (?:has been )?received|thank you for applying/i.test(
              current,
            )
          ? 'Receipt'
          : 'Reply'
  const words = (s: string) =>
    ' ' +
    norm(s)
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim() +
    ' '
  const body = words(current)
  const matches = items
    .map((r, index) => ({
      index,
      score:
        (body.includes(words(r.job.company)) ? 2 : 0) + (body.includes(words(r.job.role)) ? 1 : 0),
    }))
    .filter((x) => x.score)
    .sort((a, b) => b.score - a.score)
  const best = matches[0]
  const index = best && best.score >= 2 && best.score !== matches[1]?.score ? best.index : -1
  return { type, index, dates: explicitDates(current) }
}
export function mailPlan(row: ApplicationRow, plan: Plan, mail: MailUpdate) {
  const communications = plan.communications ?? []
  const note = mail.note.trim() || mail.type
  const kind = mail.type === 'Receipt' ? 'Receipt' : 'Reply'
  if (
    communications.length >= 100 ||
    communications.some((c) => c.day === mail.day && c.kind === kind && c.note === note)
  )
    throw Error('Check communication history for a duplicate or a full log.')
  const next = {
    ...plan,
    communications: [...communications, { day: mail.day, kind, person: '', note }],
  }
  if (mail.type === 'Interview' || mail.type === 'Rejection') {
    if (row.rejected || !['Interview', 'Applied'].includes(kindOf(row.job.stage)))
      throw Error('Choose an active submitted application or log a reply only.')
    if (mail.type === 'Interview') {
      if (
        !mail.interview ||
        plan.rounds.length >= 30 ||
        plan.rounds.some((r) => r.date === mail.interview && r.status !== 'Cancelled')
      )
        throw Error('Check the date and existing rounds. You can log a reply only.')
      next.rounds = [
        ...plan.rounds,
        {
          kind: 'Other',
          date: mail.interview,
          status: 'Scheduled',
          notes: '',
          outcome: '',
          followUp: '',
          due: null,
        },
      ]
    } else next.rejected = mail.day
  }
  return next
}
