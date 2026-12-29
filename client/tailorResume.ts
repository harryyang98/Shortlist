import { hits, type Job } from './rules.ts'
import { sectionTitle } from './documentLayout.ts'

const normalize = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()

// Keep grouped skills such as AWS (S3, Athena) intact.
function splitSkills(line: string) {
  const parts: string[] = []
  let depth = 0,
    start = 0
  for (let i = 0; i < line.length; i++) {
    if (line[i] === '(') depth++
    if (line[i] === ')') depth = Math.max(0, depth - 1)
    if (!depth && /[,;，；•|\n]/.test(line[i])) {
      parts.push(line.slice(start, i).trim())
      start = i + 1
    }
  }
  parts.push(line.slice(start).trim())
  return parts.filter(Boolean)
}

export function resumePlan(profile: Record<string, string>, job: Job, body: string) {
  const desired = hits(job.jd)
  const score = (text: string) => hits(text).filter((s) => desired.includes(s)).length
  const existing = normalize(body)
  const known = hits(body)
  const seen = new Set<string>()
  const candidates = [
    ...(profile.experience || '')
      .split(/\r?\n/)
      .map((line) => ({ skill: false, text: line.replace(/^\s*[•*-]\s+/, '').trim() })),
    ...splitSkills(profile.skills || '').map((text) => ({ skill: true, text })),
  ]
    .filter(({ text }) => {
      const key = normalize(text)
      if (!key || seen.has(key)) return false
      seen.add(key)
      return true
    })
    .map(({ text, skill }) => {
      const matches = hits(text)
      const duplicate =
        skill && matches.length
          ? matches.every((s) => known.includes(s))
          : existing.includes(normalize(text))
      return { text, skill, duplicate, score: score(text) }
    })
    .sort((a, b) => b.score - a.score)
  const selected = candidates
    .filter((c) => !c.duplicate && (!existing || c.score > 0))
    .map((c) => c.text)
  return { candidates, selected, desired }
}

export function tailorResume(
  profile: Record<string, string>,
  job: Job,
  body: string,
  selection?: string[],
) {
  const { candidates, selected, desired } = resumePlan(profile, job, body)
  const chosen = candidates.filter((c) => !c.duplicate && (selection ?? selected).includes(c.text))
  const achievements = chosen.filter((c) => !c.skill).map((c) => '• ' + c.text)
  const skills = chosen.filter((c) => c.skill).map((c) => c.text)
  const additions = [
    ...(achievements.length ? ['Selected achievements', ...achievements] : []),
    ...(skills.length ? [body.trim() ? 'Additional skills' : 'Skills', skills.join(', ')] : []),
  ].join('\n')
  if (!body.trim())
    return additions ? [profile.name?.trim(), additions].filter(Boolean).join('\n\n') : ''
  let inSkills = false
  const rank = (text: string) => (hits(text).some((s) => desired.includes(s)) ? 0 : 1)
  const lines = body
    .split(/\r?\n/)
    .filter((line) => !line.startsWith('Target role · '))
    .map((line) => {
      if (line.startsWith('Relevant background for ')) return 'Selected achievements'
      const heading = sectionTitle(line)
      if (heading) inSkills = /skills|competencies/i.test(heading)
      if (
        !inSkills ||
        heading ||
        /[.!?]$/.test(line.trim()) ||
        !line.includes(',') ||
        /[,;]\s*$/.test(line)
      )
        return line
      const label = line.match(/^[^:]{1,38}:\s*/)?.[0] ?? ''
      const list = splitSkills(line.slice(label.length))
      const ordered = [...list].sort((a, b) => rank(a) - rank(b))
      return list.some((s, i) => s !== ordered[i]) ? label + ordered.join(', ') : line
    })
  // Move only complete, consecutive bullets within a single experience entry.
  let experience = false
  for (let i = 0; i < lines.length; i++) {
    const heading = sectionTitle(lines[i])
    if (heading) experience = /experience|employment|work history|achievements/i.test(heading)
    if (!experience || !/^\s*[•*-]\s+/.test(lines[i])) continue
    let end = i + 1
    while (end < lines.length && /^\s*[•*-]\s+/.test(lines[end])) end++
    const group = lines.slice(i, end)
    if (
      group.length > 1 &&
      group.every((line) => /[.!?]$/.test(line.trim())) &&
      (!lines[end]?.trim() || sectionTitle(lines[end]) || /\d{4}/.test(lines[end]))
    ) {
      lines.splice(i, group.length, ...group.sort((a, b) => rank(a) - rank(b)))
    }
    i = end - 1
  }
  const join = body.includes('\r\n') ? '\r\n' : '\n'
  if (profile.name?.trim() && sectionTitle(lines[0] ?? '')) lines.unshift(profile.name.trim(), '')
  if (additions) {
    const at = lines.findIndex((line) =>
      /experience|employment|work history|education|projects/i.test(sectionTitle(line) ?? ''),
    )
    const index = at < 0 ? lines.length : at
    lines.splice(
      index,
      0,
      ...(lines[index - 1]?.trim() ? [''] : []),
      ...additions.split('\n'),
      ...(at < 0 ? [] : ['']),
    )
  }
  return lines.join(join)
}
