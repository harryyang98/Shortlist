import { sectionTitle } from './documentLayout.ts'

type Fields = Record<string, string>

export function resumeFields(text: string, current: Fields) {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
  const found: Fields = {}
  const experience: string[] = []
  const skills: string[] = []
  let section = ''
  for (const line of lines) {
    const [label, ...rest] = line.split(':')
    const heading = sectionTitle(label)
    if (heading) section = heading
    const value = heading ? rest.join(':').trim() : line
    if (!value) continue
    if (/skills|competencies/i.test(section)) {
      skills.push(value.replace(/^[•●▪*-]\s*/, ''))
    } else if (/experience|employment|work history|achievements/i.test(section)) {
      experience.push(value)
    } else if (!section) {
      const match = line.match(
        /^(?:display |full )?(name|target role|desired role|preferred location|location)\s*[:·]\s*(.+)$/i,
      )
      if (match) {
        const key = /name/i.test(match[1]) ? 'name' : /role/i.test(match[1]) ? 'target' : 'location'
        found[key] = match[2]
      } else if (
        line === lines[0] &&
        /^[\p{L}\p{M}.'’-]+(?:\s+[\p{L}\p{M}.'’-]+){1,4}$/u.test(line) &&
        !/\b(resume|résumé|curriculum vitae|engineer|developer|manager|designer|analyst)\b/i.test(
          line,
        )
      ) {
        found.name = line
      } else if (/^[•●▪*-]\s+/.test(line)) experience.push(line)
    }
  }
  found.experience = experience.join('\n')
  found.skills = skills.join('\n')
  const additions: Fields = {}
  const skipped: string[] = []
  for (const [key, value] of Object.entries(found)) {
    if (!value || current[key]?.trim()) continue
    const limit = key === 'skills' ? 1500 : key === 'experience' ? 5000 : 120
    if (value.length > limit) skipped.push(key)
    else additions[key] = value
  }
  return { additions, skipped }
}
