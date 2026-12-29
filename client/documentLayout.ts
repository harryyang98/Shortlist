import { diffArrays } from 'diff'

const headings = [
  'Summary',
  'Professional summary',
  'Profile',
  'Education',
  'Technical skills',
  'Skills',
  'Experience',
  'Employment',
  'Employment history',
  'Work history',
  'Work experience',
  'Professional experience',
  'Projects',
  'Selected projects',
  'Certifications',
  'Languages',
  'Awards',
  'Interests',
  'Objective',
  'References',
  'Qualifications',
  'Core competencies',
  'Achievements',
  'Selected achievements',
  'Additional skills',
  'Volunteering',
]
const key = (s: string) => s.replace(/[\s:]/g, '').toLowerCase()
const titles = new Map(headings.map((h) => [key(h), h]))
export const sectionTitle = (s: string) => titles.get(key(s))
const dates =
  /\b(?:19|20)\d\d\s*[-–—]\s*(?:present|current|now|(?:[a-z]{3,9}\.?\s+)?(?:19|20)\d\d)$/i
type Block = {
  kind: 'title' | 'contact' | 'heading' | 'skill' | 'role' | 'bullet' | 'text' | 'target' | 'gap'
  text: string
}

// Only reflow the displayed copy. A saved version always keeps the source text.
export function layout(body: string, letter: boolean) {
  const blocks: Block[] = []
  let section = '',
    gap = false,
    job = false
  for (const raw of body.split(/\r?\n/)) {
    const text = raw.trim().replace(/\s+/g, ' ')
    const prev = blocks.at(-1)
    if (letter) {
      blocks.push({ kind: 'text', text: raw })
      continue
    }
    if (!text) {
      gap = true
      continue
    }
    const heading = sectionTitle(text)
    const experience = /experience|employment|work history/i.test(section)
    const skills = /skills|competencies/i.test(section)
    let kind: Block['kind'] = 'text'
    if (heading) {
      section = heading
      job = false
      blocks.push({ kind: 'heading', text: heading })
      gap = false
      continue
    }
    if (/^Target role · |^Relevant background for /.test(text)) kind = 'target'
    else if (/^[•●▪*-]\s+/.test(text)) kind = 'bullet'
    else if (!prev && text.length < 65 && !text.includes('@')) kind = 'title'
    else if (!section && /@|https?:|linkedin\.|github\.|\d{3}[- )]+\d{3}/i.test(text))
      kind = 'contact'
    else if (skills && /^[^:]{1,38}:\s*\S/.test(text)) kind = 'skill'
    else if (experience && dates.test(text)) {
      kind = 'role'
      job = true
      if (
        !gap &&
        prev &&
        /^(text|bullet)$/.test(prev.kind) &&
        !/[.!?]$/.test(prev.text) &&
        !/[•●▪]/.test(prev.text) &&
        /^(?:[a-z]{3,9}\.?\s+)?\d{4}\s*[-–—]/i.test(text)
      ) {
        prev.kind = 'role'
        prev.text += ' ' + text
        gap = false
        continue
      }
    } else if (
      !gap &&
      prev &&
      ((prev.kind === 'skill' && /[,;\/-]$/.test(prev.text)) ||
        (prev.kind === 'text' && /summary|profile|objective/i.test(section)) ||
        ((prev.kind === 'bullet' || (experience && prev.kind === 'text')) &&
          !/[.!?]$/.test(prev.text) &&
          !text.includes('|') &&
          !text.endsWith('—') &&
          (/^[a-z]/.test(text) || /[-,;:]$/.test(prev.text) || prev.text.length > 45)))
    ) {
      prev.text += (prev.text.endsWith('-') ? '' : ' ') + text
      continue
    } else if (experience && job && !text.includes('|') && !text.endsWith('—')) kind = 'bullet'
    if (gap && prev && kind === 'text') blocks.push({ kind: 'gap', text: '' })
    blocks.push({ kind, text })
    gap = false
  }
  return blocks
}

function tokens(body: string, letter: boolean) {
  return (
    layout(body, letter)
      .map((b) => b.text)
      .join(' ')
      .replace(/(\p{L})-\s+(?=\p{Ll})/gu, '$1-')
      .match(/\.?[\p{L}\p{N}_]+(?:[.#@’-][\p{L}\p{N}_]+)*[+#]*|[^\s]/gu) ?? []
  )
}
export function compareText(before: string, after: string, letter: boolean) {
  const changes = diffArrays(tokens(before, letter), tokens(after, letter), {
    maxEditLength: 1800,
    timeout: 180,
  })
  if (!changes) return null
  type Span = { kind: 'removed' | 'added' | 'same'; text: string }
  const groups: Span[][] = []
  let group: Span[] = []
  const push = (kind: Span['kind'], words: string[]) => {
    if (words.length)
      group.push({
        kind,
        text: words
          .join(' ')
          .replace(/\s+([.,;:!?%)])/g, '$1')
          .replace(/\(\s+/g, '('),
      })
  }
  for (const [i, c] of changes.entries()) {
    const words = c.value
    if (c.added || c.removed) push(c.added ? 'added' : 'removed', words)
    else if (i > 0 && i < changes.length - 1 && words.length <= 14) push('same', words)
    else {
      if (i > 0) {
        push('same', words.slice(0, 7))
        groups.push(group)
        group = []
      }
      if (i < changes.length - 1) push('same', words.slice(-7))
    }
  }
  if (group.length) groups.push(group)
  return groups
}
