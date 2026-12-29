import { hits } from './rules.ts'

export type Finding = { category: string; requirement: string; quote: string | null }
export function localMatch(posting: string, resume: string): Finding[] {
  const evidence = resume.split(/\r?\n/).filter((s) => s.trim())
  const bySkill = new Map<string, string>()
  for (const line of evidence)
    for (const skill of hits(line)) if (!bySkill.has(skill)) bySkill.set(skill, line)
  const result: Finding[] = []
  const seen = new Set<string>()
  let group = 'Mentioned'
  for (const line of posting.split(/\r?\n/).filter((s) => s.trim())) {
    const heading = /preferred|nice to have|bonus/i.test(line)
      ? 'Preferred'
      : /required|must have|requirements|minimum/i.test(line)
        ? 'Required'
        : ''
    if (heading && line.trim().endsWith(':')) group = heading
    for (const skill of hits(line)) {
      if (seen.has(skill)) continue
      seen.add(skill)
      result.push({
        category: (heading || group) + ' · ' + skill,
        requirement: line,
        quote: bySkill.get(skill) ?? null,
      })
    }
  }
  return result
}

export function requiredGaps(findings: Finding[]): string[] {
  const gaps = findings.filter(
    (f) => !f.quote && (f.category === 'required' || f.category.startsWith('Required · ')),
  )
  return Array.from(
    new Set(
      gaps.map((f) =>
        f.category === 'required' ? f.requirement : f.category.slice('Required · '.length),
      ),
    ),
  )
}
