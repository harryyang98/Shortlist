import { hits, type Job } from './rules.ts'
export function compose(
  profile: Record<string, string>,
  job: Job,
  letter: boolean,
  existing: string,
) {
  const desired = hits(job.jd)
  const evidence = [profile.experience, profile.skills]
    .filter(Boolean)
    .join('\n')
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)
  const ranked = evidence
    .map((line) => ({ line, score: hits(line).filter((skill) => desired.includes(skill)).length }))
    .sort((a, b) => b.score - a.score)
  const lines = ranked
    .filter((r) => !existing.includes(r.line))
    .slice(0, 4)
    .map((r) => '• ' + r.line)
    .join('\n')
  const target = job.role + ' at ' + job.company
  const name = profile.name?.trim()
  const focus = lines ? 'Relevant background for ' + target + '\n' + lines : ''
  if (existing.trim()) {
    const intro = letter
      ? 'I am applying for the ' + job.role + ' position at ' + job.company + '.'
      : 'Target role · ' + target
    const greeting = letter ? existing.match(/^(?:Dear |Hello |Hi )[^\n]*\n/i)?.[0] : ''
    return [greeting?.trimEnd(), intro, focus, existing.slice(greeting?.length ?? 0)]
      .filter(Boolean)
      .join('\n\n')
  }
  if (!focus) return ''
  return (
    letter
      ? [
          'Dear hiring team,',
          'I am applying for the ' + job.role + ' position at ' + job.company + '.',
          focus,
          'Thank you for considering my application. I would welcome the opportunity to discuss my experience.',
          'Sincerely,\n' + (name || ''),
        ]
      : [name, profile.location, 'Target role · ' + target, focus]
  )
    .filter(Boolean)
    .join('\n\n')
}
