import { hits } from './rules.ts'
import { jobTargets } from './jobTargets.ts'
import { layout } from './documentLayout.ts'

import { actions } from './duties.ts'
const years = (s: string) => Number(s.match(/\b(\d+)\+?\s*(?:years?|yrs?)\b/i)?.[1] ?? 0)
const words = (s: string) =>
  new Set(
    (s.toLowerCase().match(/[a-z]{4,}/g) ?? [])
      .filter(
        (w) =>
          ![
            'with',
            'experience',
            'strong',
            'have',
            'years',
            'working',
            'work',
            'required',
            'preferred',
            'will',
            'including',
            'skills',
            'knowledge',
            'team',
            'ability',
            'must',
            'your',
          ].includes(w),
      )
      .map((w) => w.replace(/(?:ing|ed|s)$/, '')),
  )
function signals(text: string) {
  return {
    text,
    skills: hits(text),
    actions: actions(text),
    words: words(text),
    years: years(text),
  }
}
type Evidence = ReturnType<typeof signals>
function compare(goal: Evidence, line: Evidence) {
  const skills = goal.skills.filter((s) => line.skills.includes(s))
  const tasks = goal.actions.filter((s) => line.actions.includes(s))
  const common = [...goal.words].filter((w) => line.words.has(w))
  const related = skills.length || tasks.length || common.length >= 2
  const amount = goal.years && line.years >= goal.years
  const missing = [
    ...goal.actions.filter((s) => !tasks.includes(s)),
    ...goal.skills.filter((s) => !skills.includes(s)),
    ...(goal.years && !amount ? [goal.years + '+ years'] : []),
  ]
  if (
    goal.words.size > 1 &&
    goal.skills.length &&
    line.words.size <= line.skills.length &&
    !line.years &&
    !tasks.length
  )
    missing.push('Example of work performed')
  const score = related
    ? (missing.length === 0 ? 5 : 0) +
      tasks.length * 6 +
      skills.length * 2 +
      Math.min(3, common.length) +
      (amount ? 2 : 0)
    : 0
  return { score, missing, line: line.text, tasks, skills }
}

export function requirements(posting: string) {
  let category = 'Responsibility'
  const list = []
  for (const { quote, index } of jobTargets(posting)) {
    const s = quote.replace(/^[-*•\s]+/, '')
    if (
      /^(?:about us|company overview|benefits|perks|what we offer|compensation|about the company)\s*:?$/i.test(
        s,
      )
    ) {
      category = 'skip'
      continue
    }
    if (
      /^(?:minimum |basic |required |preferred )?(?:requirements|qualifications|what you bring|what we.re looking for|must.haves?|nice.to.haves?|responsibilities|what you.ll do|duties|skills)\s*:?$/i.test(
        s,
      )
    ) {
      category = /preferred|nice/i.test(s)
        ? 'Preferred'
        : /responsibilities|duties|do$/i.test(s)
          ? 'Responsibility'
          : 'Required'
      continue
    }
    if (category === 'skip' && !/required|must\b/i.test(s)) continue
    const facts = signals(s)
    const priority = /prefer|nice.to.have|a plus|bonus/i.test(s)
      ? 'Preferred'
      : /\b(must|required|minimum|at least)\b/i.test(s) || facts.years
        ? 'Required'
        : category
    if (/equal opportunity|we offer|salary range|pay range|apply now|^about us/i.test(s)) continue
    if (/^you(?:['’]ll| will)\s+\S+$/i.test(s) && !facts.actions.length && !facts.skills.length)
      continue
    if (
      !facts.actions.length &&
      !facts.skills.length &&
      !facts.years &&
      priority === 'Responsibility' &&
      !/^(you|build|manage|own|deliver|create|develop|maintain|support|design|write|drive|implement|ensure|perform|provide|conduct|coordinate|plan|analy[sz]e)\b/i.test(
        s,
      )
    )
      continue
    if (
      !facts.actions.length &&
      !facts.years &&
      facts.skills.length > 1 &&
      s.split(/\s+/).length <= facts.skills.length + 1
    ) {
      for (const skill of facts.skills)
        list.push({ quote, index, priority: 'Posting skill', goal: signals(skill) })
    } else list.push({ quote, index, priority, goal: facts })
  }
  return list
}
export type Requirement = ReturnType<typeof requirements>[number]
export function gapReview(posting: string, body: string, experience: string[]) {
  const source = layout(body, false)
    .filter((b) => !['title', 'heading', 'contact', 'gap', 'role'].includes(b.kind))
    .map((b) => signals(b.text.trim()))
  const extra = experience.map(signals)
  return requirements(posting)
    .map((req) => {
      const rank = (set: Evidence[]) =>
        set
          .map((line) => compare(req.goal, line))
          .filter((m) => m.score > 0)
          .sort((a, b) => b.score - a.score)
      const best = rank(source)[0]
      const suggestions = rank(extra)
        .filter((m) => !best || best.missing.some((s) => !m.missing.includes(s)))
        .slice(0, 2)
      const label = !best
        ? 'Missing'
        : best.missing.length || (!req.goal.actions.length && !req.goal.skills.length)
          ? 'Check evidence'
          : 'Evidence found'
      return { ...req, label, best, suggestions }
    })
    .sort(
      (a, b) =>
        Number(a.label === 'Evidence found') - Number(b.label === 'Evidence found') ||
        Number(a.priority === 'Preferred') - Number(b.priority === 'Preferred'),
    )
}

export function matchDuty(goals: Requirement[], text: string) {
  const evidence = signals(text)
  return goals
    .map((req) => ({ req, match: compare(req.goal, evidence) }))
    .filter(({ match }) => match.score > 0)
    .sort((a, b) => b.match.score - a.match.score)[0]
}
