import { norm, type Job } from './rules.ts'

export function suggestions(jobs: readonly Job[], field: 'company' | 'role', value: string) {
  const query = norm(value)
  if (!query) return []
  const matches = new Map<string, string>()
  for (const job of jobs) {
    const key = norm(job[field])
    if (key !== query && key.includes(query) && !matches.has(key))
      matches.set(key, job[field].trim())
  }
  const entries = [...matches]
  return [
    ...entries.filter(([key]) => key.startsWith(query)),
    ...entries.filter(([key]) => !key.startsWith(query)),
  ]
    .slice(0, 5)
    .map(([, text]) => text)
}
