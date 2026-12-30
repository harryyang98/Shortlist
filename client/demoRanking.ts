import { readFit } from './jobFit.ts'
import type { Match } from './agenda.ts'

// Fixed examples for the fictional candidate. No visitor data goes into scores.
const examples = [
  readFit({
    experience: 9,
    skills: 10,
    seniority: 9,
    direction: 10,
    industry: 7,
    reason: 'Alex built .NET APIs backed by PostgreSQL, covering all three required skills.',
    gap: 'Azure is preferred. Alex has used Docker but has no listed Azure experience.',
  }),
  readFit({
    experience: 4,
    skills: 4,
    seniority: 6,
    direction: 3,
    industry: 5,
    reason: 'SQL experience transfers, but this role centers on data pipelines.',
    gap: 'Alex has no listed experience building Python or Spark pipelines.',
  }),
  readFit({
    experience: 8,
    skills: 9,
    seniority: 8,
    direction: 8,
    industry: 6,
    reason: 'Alex has shipped React and TypeScript features that use .NET APIs.',
    gap: 'Check how much of the role involves frontend work. Alex prefers backend development.',
  }),
  readFit({
    experience: 8,
    skills: 8,
    seniority: 8,
    direction: 9,
    industry: 6,
    reason: 'Building integrations draws on Alex’s REST API and PostgreSQL experience.',
    gap: 'Check whether the team expects prior experience with message queues.',
  }),
]

export function demoFit(m: Match) {
  if (m.listing.source === 'Example') return examples[Number(m.listing.opening.id)]
}
