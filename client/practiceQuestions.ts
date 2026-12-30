import { excerpts, ask } from './semanticReview.ts'
import { requirements } from './skillDemand.ts'
import type { Preferences } from './aiPreferences.ts'

export function practiceTopics(jd: string) {
  const required = [...requirements(jd).values()]
    .filter((r) => r.level === 'Required')
    .map((r) => r.excerpt)
  return [...new Set([...required, ...excerpts(jd)].map((s) => s.slice(0, 900)))].filter(
    (s) => s.trim() && !s.endsWith(':'),
  )
}

export async function practiceQuestions(
  kind: string,
  passage: string,
  settings: Preferences,
  signal: AbortSignal,
) {
  const result = await ask({ interview: kind, passage }, settings, signal)
  const field = (key: string) => {
    const text = result?.[key]
    if (typeof text !== 'string' || !text.trim() || text.length > 700)
      throw Error('Incomplete practice set. Retry or use the built-in prompts.')
    return text.trim()
  }
  const question = field('question'),
    followUp = field('followUp')
  if (question.toLowerCase() === followUp.toLowerCase())
    throw Error('Repeated question. Try a different excerpt.')
  return { question, followUp, guidance: field('guidance') }
}
