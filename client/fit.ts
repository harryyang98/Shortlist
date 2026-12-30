import { requirements } from './skillDemand.ts'
import { gapReview } from './requirements.ts'
import { hits } from './rules.ts'

export function fit(posting: string, body: string) {
  const lines = body
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(
      (line) =>
        line && !/\b(?:no experience|never used|unfamiliar with|not proficient)\b/i.test(line),
    )
  const evidence = new Map<string, string>()
  for (const line of lines)
    for (const skill of hits(line)) if (!evidence.has(skill)) evidence.set(skill, line)
  const skills = [...requirements(posting)].map(([skill, r]) => ({
    ...r,
    skill,
    line: evidence.get(skill),
  }))
  const required = skills.filter((s) => s.level === 'Required')
  const missing = required.filter((s) => !s.line)
  const other = skills.filter((s) => s.level !== 'Required')
  const duties = gapReview(posting, lines.join('\n'), []).filter(
    (r) =>
      r.priority !== 'Posting skill' &&
      (r.goal.actions.length || r.goal.years || !r.goal.skills.length) &&
      !/not required|not necessary/i.test(r.quote),
  )
  const gaps = duties.filter((d) => d.priority === 'Required' && d.label !== 'Evidence found')
  const supported = duties.filter((d) => d.label === 'Evidence found')
  const advice = !body.trim()
    ? 'Add experience to assess this opening'
    : !skills.length && !duties.length
      ? 'Read the full posting before deciding'
      : missing.length || gaps.length
        ? 'Check required qualifications before applying'
        : !required.length && !duties.some((d) => d.priority === 'Required')
          ? 'Verify the minimum requirements'
          : !supported.length && duties.some((d) => d.priority === 'Responsibility')
            ? 'Add an example of the work before applying'
            : 'Consider applying after verifying eligibility'
  return { required, missing, other, duties, supported, advice }
}
export function compareFit(posting: string, body: string, edited: string) {
  const before = fit(posting, body),
    after = fit(posting, edited)
  const key = (d: (typeof before.duties)[number]) => d.index + ' ' + d.quote
  const changed = (a: typeof before, b: typeof before) => [
    ...a.required
      .filter((r) => r.line && !b.required.some((s) => s.skill === r.skill && s.line))
      .map((r) => r.skill),
    ...a.supported.filter((d) => !b.supported.some((r) => key(r) === key(d))).map((d) => d.quote),
  ]
  return { before, after, gained: changed(after, before), lost: changed(before, after) }
}
