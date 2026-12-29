import { hits, type Job } from './rules.ts'
import { tailorResume } from './tailorResume.ts'
export function compose(
  profile: Record<string, string>,
  job: Job,
  letter: boolean,
  existing: string,
  selection?: string[],
) {
  if (!letter) return tailorResume(profile, job, existing, selection)
  const desired = hits(job.jd)
  const evidence =
    selection ??
    [profile.experience, profile.skills]
      .filter(Boolean)
      .join('\n')
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
  const ranked = evidence
    .map((line) => ({ line, score: hits(line).filter((skill) => desired.includes(skill)).length }))
    .sort((a, b) => b.score - a.score)
  const lines = ranked
    .filter(
      (r) => !existing.includes(r.line) && (!existing.trim() || !desired.length || r.score > 0),
    )
    .slice(0, 4)
    .map((r) => '• ' + r.line)
    .join('\n')
  const target = job.role + ' at ' + job.company
  const name = profile.name?.trim()
  const focus = lines ? 'Relevant background for ' + target + '\n' + lines : ''
  if (existing.trim()) {
    const intro = 'I am applying for the ' + job.role + ' position at ' + job.company + '.'
    const greeting = existing.match(/^(?:Dear |Hello |Hi )[^\n]*\n/i)?.[0]
    return [greeting?.trimEnd(), intro, focus, existing.slice(greeting?.length ?? 0)]
      .filter(Boolean)
      .join('\n\n')
  }
  if (!focus) return ''
  return [
    'Dear hiring team,',
    'I am applying for the ' + job.role + ' position at ' + job.company + '.',
    focus,
    'Thank you for considering my application. I would welcome the opportunity to discuss my experience.',
    'Sincerely,\n' + (name || ''),
  ]
    .filter(Boolean)
    .join('\n\n')
}

export function conflicts(text: string, target: Job, jobs: Job[]) {
  const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim()
  const body = norm(text)
  const flags = new Set<string>()
  for (const job of jobs)
    for (const k of ['company', 'role'] as const) {
      const term = norm(job[k])
      if (
        term &&
        term !== norm(target[k]) &&
        !norm(target[k]).includes(term) &&
        body.includes(term)
      )
        flags.add(job[k])
    }
  for (const line of text.split('\n'))
    if (
      /^(dear|hello|hi)\s/i.test(line) &&
      !norm(line).includes(norm(target.company)) &&
      !/^dear hiring team[,!]?$/i.test(line.trim())
    )
      flags.add(line)
  if ((text.match(/I am applying for/gi) ?? []).length > 1) flags.add('Repeated introduction')
  return [...flags]
}
