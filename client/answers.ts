export type Answer = {
  question: string
  answer: string
  uses: Record<string, 'resume' | 'letter' | 'both'>
}
export const prompt =
  'What did you personally do? Include a result or number only if you can verify it.'
export function originalQuestion(topic: string) {
  return topic === 'Another relevant example' ? prompt : topic + '\n' + prompt
}
export const oneLine = (s: string) =>
  s
    .trim()
    .replace(/^[•●▪*-]\s+/, '')
    .replace(/\s+/g, ' ')
export const answerKey = (s: string) =>
  oneLine(s)
    .toLowerCase()
    .replace(/[.!]+$/, '')
export function trackAnswers(
  values: Record<string, string>,
  application: string,
  letter: boolean,
  quotes: string[],
) {
  const keys = new Set(quotes.map(answerKey))
  const kind = letter ? 'letter' : 'resume'
  let next: Record<string, string> | undefined
  for (const [id, raw] of Object.entries(values)) {
    const entry: Answer = JSON.parse(raw)
    if (!keys.has(answerKey(entry.answer))) continue
    const previous = entry.uses[application]
    if (previous === 'both' || previous === kind) continue
    entry.uses[application] = previous ? 'both' : kind
    next ??= { ...values }
    next[id] = JSON.stringify(entry)
  }
  return next
}
