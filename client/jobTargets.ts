import { actions } from './duties.ts'
import { hits } from './rules.ts'

export type Target = { analysis?: string; quote: string; terms: string[]; index: number }

const generic = new Set(
  'with from your that this will have years experience strong skills knowledge working ability including preferred required using team teams work looking join seeking excellent building build'.split(
    ' ',
  ),
)
function phrases(text: string) {
  const words = text.toLowerCase().match(/[a-z][a-z-]+/g) ?? []
  const pairs = new Set<string>()
  for (let i = 1; i < words.length; i++) {
    const a = words[i - 1],
      b = words[i]
    if (a.length >= 3 && b.length >= 3 && !generic.has(a) && !generic.has(b)) pairs.add(a + ' ' + b)
  }
  return pairs
}

// Quotes are slices of the actual posting. The model never supplies citation text.
export function jobTargets(posting: string) {
  return posting
    .split(/\r?\n|(?<=[.!?])\s+|[•▪]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((quote, index) => ({ quote, index, skills: hits(quote), pairs: phrases(quote) }))
}

export function bestTarget(
  lines: ReturnType<typeof jobTargets>,
  source: string,
): Target | undefined {
  const skills = hits(source),
    pairs = phrases(source)
  let best: Target | undefined,
    high = 0
  for (const line of lines) {
    const common = line.skills.filter((s) => skills.includes(s))
    const shared = [...line.pairs].filter((pair) => pairs.has(pair))
    const score = common.length * 2 + shared.length
    if (score > high) {
      best = { quote: line.quote, index: line.index, terms: [...common, ...shared].slice(0, 5) }
      high = score
    }
  }
  return best
}

export function explain(original: string, text: string, target?: Target) {
  if (target?.analysis)
    return {
      title: 'AI requirement match',
      reason: 'Original evidence assessment · ' + target.analysis,
    }
  const before = [...hits(original), ...actions(original)],
    after = [...hits(text), ...actions(text)]
  const oldPairs = phrases(original),
    newPairs = phrases(text)
  const terms = target?.terms ?? []
  const present = terms.filter((t) => after.includes(t) || newPairs.has(t))
  const added = present.filter((t) => !before.includes(t) && !oldPairs.has(t))
  const lost = terms.filter((t) => !present.includes(t) && (before.includes(t) || oldPairs.has(t)))
  const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length
  const saved = words(original) - words(text)
  const verb = text
    .trim()
    .match(
      /^(optimized|built|designed|automated|led|developed|reduced|managed|delivered|improved|implemented|created|migrated|increased|maintained|deployed|scaled|streamlined|launched|integrated|tested|supported|mentored)\b/i,
    )?.[0]
  const metric = original.match(/\b\d+(?:\.\d+)?(?:%|x\b)/i)?.[0]
  const edit =
    verb && !original.trim().toLowerCase().startsWith(verb.toLowerCase())
      ? 'Leads with “' +
        verb +
        '” to make your contribution easier to spot' +
        (metric && text.includes(metric) ? ' while keeping the ' + metric + ' result.' : '.')
      : saved > 0
        ? 'Shortens the passage by ' + saved + (saved === 1 ? ' word.' : ' words.')
        : 'Changes the phrasing without adding a verified job match.'
  if (!text.trim())
    return { title: 'Empty suggestion', reason: 'Enter a revision to compare it with the posting.' }
  if (lost.length)
    return {
      title: 'Check lost detail',
      reason:
        'The original mentioned ' +
        lost.join(', ') +
        '. The revision drops that link to the posting.',
    }
  if (added.length)
    return {
      title: 'Job-specific change',
      reason:
        'Brings ' +
        added.join(', ') +
        ' from your resume or selected Profile into this passage to address the posting below.',
    }
  if (present.length)
    return {
      title: 'Wording only',
      reason: 'The original already mentions ' + present.join(', ') + '. ' + edit,
    }
  return {
    title: 'Wording only',
    reason:
      (saved > 0 || verb ? edit + ' ' : '') +
      'No direct match was verified in the revised wording.',
  }
}
