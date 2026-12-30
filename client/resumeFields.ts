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
    // "Languages: C#, Python" inside Technical Skills is a category, not a new section.
    const category =
      /skills|competencies/i.test(section) &&
      rest.length &&
      label.trim().toLowerCase() === 'languages'
    const heading = category ? undefined : sectionTitle(label)
    if (heading) section = heading
    const value = heading ? rest.join(':').trim() : line
    if (!value) continue
    if (/skills|competencies/i.test(section)) {
      const items = value
        .replace(/^[•●▪*-]\s*/, '')
        .replace(/^[\p{L} &/.-]{1,45}:\s*(?=.*[,;|])/u, '')
        .replace(/\s+\(([^()]*,[^()]*)\)/g, ', $1')
      skills.push(items)
    } else if (/experience|employment|work history|achievements/i.test(section)) {
      experience.push(value)
    } else if (/summary|profile/i.test(section)) {
      const role = value.match(
        /^((?:[\p{L}+#.-]+\s+){1,5}(?:engineer|developer|analyst|designer|manager|specialist|architect|scientist|consultant))\s+with\b/iu,
      )
      if (role) found.target ??= role[1]
    } else if (!section) {
      const match = line.match(
        /^(?:display |full )?(name|target role|desired role|preferred location|location)\s*[:·]\s*(.+)$/i,
      )
      if (match) {
        const key = /name/i.test(match[1]) ? 'name' : /role/i.test(match[1]) ? 'target' : 'location'
        found[key] = match[2]
      } else if (
        line === lines[0] &&
        /^[\p{L}\p{M}.'’-]+(?:\s+(?:\([\p{L}\p{M}.'’-]+\)|[\p{L}\p{M}.'’-]+)){1,4}$/u.test(line) &&
        !/\b(resume|résumé|curriculum vitae|engineer|developer|manager|designer|analyst)\b/i.test(
          line,
        )
      ) {
        found.name = line
      } else if (/^[•●▪*-]\s+/.test(line)) experience.push(line)
      else {
        const city = line
          .split(/[|•·]/)
          .map((part) => part.trim())
          .find((part) => /^[\p{L} .’'-]+,\s*[A-Z]{2}$/u.test(part))
        if (city) found.location ??= city
      }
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
