import { sectionTitle } from './documentLayout.ts'
import { hits, supportedPosting } from './rules.ts'
import { excerpts } from './semanticReview.ts'
import { actions } from './duties.ts'

type Source = { id: string; label: string; quote: string; signals: Set<string>; input: string }
export type LetterTrace = { generated: string; sources: Source[]; cited: string[] }

export function letterSources(
  posting: string,
  resume: string,
  profile: string[],
  originals: string[],
  version: string,
) {
  const evidence = [resume, ...profile, ...originals].join('\n')
  const sources: Source[] = []
  function add(prefix: string, label: string, lines: string[]) {
    lines.forEach((quote, i) => {
      if (
        prefix === 'R' &&
        (sectionTitle(quote) ||
          quote.includes('@') ||
          /\d{3}[- )]+\d{3}[- ]\d{4}/.test(quote) ||
          (i === 0 && lines.length > 1 && quote.length < 65 && !/[.!?]$/.test(quote)))
      )
        return
      const input = prefix === 'J' ? supportedPosting(quote, evidence) : quote
      if (input.trim())
        sources.push({
          id: prefix + (i + 1),
          label: label + ' ' + (i + 1),
          quote,
          input,
          signals: signals(input),
        })
    })
  }
  add('J', 'Job requirement', excerpts(posting))
  add(
    'R',
    version ? 'Resume · ' + version + ' · line' : 'Resume · line',
    resume.split(/\r?\n/).map((line) => line.trim()),
  )
  add('P', 'Profile · selected entry', profile)
  add('L', 'Original letter · paragraph', originals)
  return sources
}
export function sourceGroup(sources: Source[], prefix: string) {
  return Object.fromEntries(
    sources.filter((s) => s.id.startsWith(prefix)).map((s) => [s.id, s.input]),
  )
}
export function traceLetter(sources: Source[], generated: string, value: unknown): LetterTrace {
  const refs = value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
  const ids: Record<string, unknown> = {
    J: refs.jobId,
    R: refs.resumeId,
    P: refs.profileId,
    L: refs.letterId,
  }
  const cited = sources.filter((s) => ids[s.id[0]] === s.id).map((s) => s.id)
  return { generated, sources, cited }
}

function signals(text: string) {
  const words = text.toLowerCase().match(/[\p{L}\d]+%?/gu) ?? []
  const phrases = words.slice(2).map((word, i) => [words[i], words[i + 1], word].join(' '))
  return new Set([
    ...hits(text),
    ...actions(text),
    ...phrases,
    ...words.filter((w) => /^\d+%$/.test(w)),
  ])
}
export function paragraphLinks(trace: LetterTrace, text: string) {
  const original = text === trace.generated
  const terms = signals(text)
  return trace.sources
    .map((source) => {
      const matches = [...source.signals].filter((t) => terms.has(t))
      return {
        ...source,
        cited: original && trace.cited.includes(source.id),
        matches,
        score: matches.length,
      }
    })
    .filter((s) => s.cited || s.score)
    .sort((a, b) => Number(b.cited) - Number(a.cited) || b.score - a.score)
}

export function unsupportedSentences(trace: LetterTrace, text: string) {
  return excerpts(text).filter((sentence) => {
    const statement =
      /\b(built|created|increased|decreased|boosted|improved|delivered|cut|saved|reduced|achieved|resulted|managed|led|optimized|deployed|implemented|developed|automated|mentored|coached|designed|launched)\b/i.test(
        sentence,
      ) || /\d+%/.test(sentence)
    if (!statement) return false
    return !paragraphLinks(trace, sentence).some((l) => !l.id.startsWith('J') && l.score)
  })
}
