import type { Listing } from './discovery.ts'
import { dayOf } from './openingGroups.ts'
import { hits, norm, type Job } from './rules.ts'

export type Source = 'published' | 'seen' | 'board'
type Posting = {
  company: string
  role: string
  description: string
  date: string
  location: string
}
type Level = 'Required' | 'Preferred' | 'Mentioned'
type Example = { company: string; role: string; date: string; level: Level; excerpt: string }
type Demand = {
  skill: string
  count: number
  required: number
  preferred: number
  examples: Example[]
}
const priority = { Required: 3, Preferred: 2, Mentioned: 1 }

// Short excerpts often flatten section headings. Treat unlabeled mentions conservatively.
export function requirements(text: string) {
  const found = new Map<string, { level: Level; excerpt: string }>()
  let heading: Level = 'Mentioned'
  const sections = text.split(
    /\r?\n|[;•]|(?<=[.!?])\s+|\s+(?=(?:preferred|requirements?|minimum qualifications|nice[- ]to[- ]have|bonus|required)\s*:)/i,
  )
  for (const part of sections) {
    const line = part.trim()
    if (!line) continue
    const label = /\b(?:preferred|nice[- ]to[- ]have|bonus|a plus|desirable)\b/i.test(line)
      ? 'Preferred'
      : /\b(?:required|must[- ]have|requirements?|minimum qualifications|mandatory|essential)\b/i.test(
            line,
          )
        ? 'Required'
        : null
    if (/^(?:responsibilities|benefits|about us|what we offer|the role)\b/i.test(line))
      heading = 'Mentioned'
    if (
      label &&
      /^(?:required|must[- ]have|requirements?|minimum qualifications|mandatory|essential|preferred|nice[- ]to[- ]have|bonus|desirable)\b[^:]{0,25}:$/i.test(
        line,
      )
    )
      heading = label
    if (/\b(?:not required|no experience (?:with|in).+required|not necessary)\b/i.test(line))
      continue
    const level = label ?? heading
    for (const skill of hits(line)) {
      const previous = found.get(skill)
      if (previous && priority[previous.level] >= priority[level]) continue
      const index = line.toLowerCase().indexOf(skill.toLowerCase())
      const start = Math.max(0, index - 70)
      found.set(skill, {
        level,
        excerpt:
          (start ? '…' : '') +
          line.slice(start, start + 200) +
          (line.length > start + 200 ? '…' : ''),
      })
    }
  }
  return found
}

export function demand(
  openings: Listing[],
  jobs: Job[],
  today: string,
  source: Source,
  days: number,
  title: string,
  region: string,
) {
  const postings: Posting[] = []
  let missingDate = 0,
    missingText = 0
  const from = new Date(Date.parse(today) - (days - 1) * 86400000).toISOString().slice(0, 10)
  const roles = title.split(',').map(norm).filter(Boolean)
  function accepts(role: string, location: string) {
    return (
      (!roles.length || roles.some((r) => norm(role).includes(r))) &&
      (source === 'board' || norm(location).includes(norm(region)))
    )
  }
  if (source === 'board') {
    for (const job of jobs)
      if (accepts(job.role, ''))
        postings.push({ ...job, description: job.jd, date: '', location: '' })
  } else
    for (const group of openings) {
      const { opening } = group
      if (!accepts(opening.role, opening.location)) continue
      if (opening.expires && dayOf(opening.expires) < today) continue
      const copies = [group, ...(group.others ?? [])]
      const known = copies.filter(
        (x) =>
          !x.manualId && !x.opening.dateUnknown && Number.isFinite(Date.parse(x.opening.published)),
      )
      const date =
        source === 'seen'
          ? dayOf(group.first)
          : known.map((x) => dayOf(x.opening.published)).sort()[0]
      if (!date || !Number.isFinite(Date.parse(date))) {
        missingDate++
        continue
      }
      if (date < from || date > today) continue
      const description =
        copies.find((x) => x.opening.description.trim())?.opening.description ?? ''
      postings.push({ ...opening, date, description })
    }
  const grouped = new Map<string, Demand>()
  let total = 0
  for (const { description, company, role, date } of postings.sort((a, b) =>
    b.date.localeCompare(a.date),
  )) {
    if (!description.trim()) {
      missingText++
      continue
    }
    total++
    for (const [skill, { level, excerpt }] of requirements(description)) {
      const row: Demand = grouped.get(skill) ?? {
        skill,
        count: 0,
        required: 0,
        preferred: 0,
        examples: [],
      }
      row.count++
      if (level === 'Required') row.required++
      if (level === 'Preferred') row.preferred++
      if (
        row.examples.length < 3 ||
        row.examples.some((x) => priority[x.level] < priority[level])
      ) {
        row.examples.push({ company, role, date, level, excerpt })
        row.examples.sort((a, b) => priority[b.level] - priority[a.level])
        row.examples.length = Math.min(3, row.examples.length)
      }
      grouped.set(skill, row)
    }
  }
  const rows = [...grouped.values()].sort(
    (a, b) => b.count - a.count || b.required - a.required || a.skill.localeCompare(b.skill),
  )
  return { rows, total, missingDate, missingText, from }
}

export function compareSkills(rows: Demand[], resume: string, manual: string) {
  const evidence = new Set(hits(resume))
  const exact = new Set(manual.split(/[,;，\n]/).map(norm))
  const declared = new Set(hits(manual))
  for (const { skill } of rows) if (exact.has(norm(skill))) declared.add(skill)
  const covered = rows.filter((row) => evidence.has(row.skill) || declared.has(row.skill))
  const priorities = rows
    .filter((row) => !covered.includes(row))
    .sort(
      (a, b) =>
        b.required - a.required ||
        b.count - a.count ||
        b.preferred - a.preferred ||
        a.skill.localeCompare(b.skill),
    )
  return { evidence, declared, covered, priorities, hasProfile: !!(evidence.size || declared.size) }
}

const exercises: Record<string, string> = {
  JavaScript: 'Build a search box that cancels stale requests. Test results arriving out of order.',
  'Node.js': 'Write a streaming CSV importer with validation and bounded memory.',
  Java: 'Build a Spring Boot endpoint and test transaction rollback on an invalid batch.',
  Cypress: 'Test a multi-step form, including validation errors and a failed save.',
  MongoDB: 'Model a job collection and compare query plans with and without an index.',
  Redux: 'Use Redux Toolkit to manage optimistic edits and roll them back after a failed save.',
  'GitHub Actions': 'Run unit and browser tests on a pull request and upload failure traces.',
  'SQL Server': 'Inspect an actual execution plan and reduce logical reads for a paged query.',
  'Entity Framework': 'Log generated SQL and replace an N+1 query with a projection.',
  Angular: 'Build a reactive form with asynchronous validation and a component test.',
  Vue: 'Create a reusable filter component with computed totals and test updates.',
  Redis: 'Cache a search result with a TTL. Verify invalidation after edits.',
  Kafka: 'Produce job events and handle duplicate delivery in a local consumer.',
  Terraform: 'Write a local module, inspect the plan and confirm a second plan has no changes.',
  'Google Cloud': 'Run a local Pub/Sub emulator and test redelivery when a worker fails.',
  'Power BI': 'Build a funnel dashboard and check the measures against a small fixture.',
  'Machine learning':
    'Train a baseline classifier on public sample data and evaluate precision and recall on held-out examples.',
  GraphQL: 'Implement cursor pagination and test that consecutive pages never overlap.',
  Go: 'Build a bounded worker pool with context cancellation and run the race detector.',
  'C++': 'Write a small RAII wrapper and test cleanup when an exception is thrown.',
  Rust: 'Parse job records into typed structs and report invalid rows with Result.',
  Linux: 'Run a local service, inspect its logs and diagnose a failed startup.',
  PostgreSQL: 'Index a filtered query and compare EXPLAIN ANALYZE before and after.',
  SQL: 'Build a conversion report with joins and window functions. Check the totals by hand.',
  React: 'Build a filterable list with loading, empty and error states. Test keyboard navigation.',
  TypeScript: 'Model API responses with discriminated unions and test invalid payloads.',
  'C#': 'Build an async service with cancellation and test its failure paths.',
  '.NET': 'Build an ASP.NET Core endpoint with validation and an integration test.',
  'REST APIs': 'Design a paginated endpoint and test filtering, validation and conflicts.',
  Azure: 'Run a local Azure Functions trigger with Azurite and test retries.',
  AWS: 'Build a local Lambda handler and test duplicate events with sample payloads.',
  Docker: 'Containerize an API and database with Compose. Verify persistence after restart.',
  Kubernetes: 'Deploy a container to a local cluster and test a rolling update and rollback.',
  'CI/CD': 'Create a pipeline that blocks delivery on a failed test. Rehearse rollback.',
  'Automated testing':
    'Reproduce one production bug with a failing test, then fix it and run the suite.',
  Python: 'Parse a job feed, deduplicate records and test malformed input.',
  Spark: 'Aggregate a small dataset locally with PySpark and inspect its execution plan.',
  'System design':
    'Diagram the read and write paths for a job feed. Estimate traffic and identify failure modes.',
  Microservices: 'Split one background task into a worker and test retry and duplicate handling.',
}
export const practice = (skill: string) =>
  exercises[skill] ??
  'Build one small feature using ' +
    skill +
    ' from the posting below. Add a test and document the result.'

export function trends(
  current: Pick<ReturnType<typeof demand>, 'rows' | 'total'>,
  previous: Pick<ReturnType<typeof demand>, 'rows' | 'total'>,
) {
  if (!current.total || !previous.total) return []
  const names = new Set([...current.rows, ...previous.rows].map((r) => r.skill))
  return [...names]
    .map((skill) => {
      const before = previous.rows.find((r) => r.skill === skill)?.count ?? 0
      const now = current.rows.find((r) => r.skill === skill)?.count ?? 0
      return {
        skill,
        before,
        now,
        points: Math.round(100 * (now / current.total - before / previous.total)),
      }
    })
    .sort((a, b) => Math.abs(b.points) - Math.abs(a.points))
}
