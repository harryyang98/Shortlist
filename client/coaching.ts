import { oneLine, answerKey, type Answer } from './answers.ts'
import { shiftDay } from './agenda.ts'
import { kindOf } from './stages.ts'
import type { ApplicationRow } from './rules.ts'
import { weekly } from './weekly.ts'
import { followUp } from './followUp.ts'
export type Evidence = { text: string; source: string }
export function evidenceFor(
  question: string,
  resume: string,
  profile: Record<string, string>,
  answers: Answer[],
) {
  const tokens = (s: string) =>
    new Set(
      (s.toLowerCase().match(/[\p{L}\d][\p{L}\d+#.]*/gu) ?? [])
        .map((x) => x.replace(/\.+$/, ''))
        .filter(
          (w) =>
            w.length >= 2 &&
            !/^(the|for|and|what|how|your|you|to|with|have|in|an|are|do|of|on|my|is|experience|describe|tell|me|about|that|when|using)$/.test(
              w,
            ),
        ),
    )
  const terms = tokens(question)
  const candidates: { text: string; source: string; score: number }[] = []
  const seen = new Set<string>()
  function add(text: string, source: string) {
    for (const line of text.split(/\r?\n/)) {
      const clean = oneLine(line)
      const key = answerKey(clean)
      if (!key || seen.has(key) || clean.length > 1200 || /@|https?:\/\//i.test(clean)) continue
      seen.add(key)
      const score = [...tokens(clean)].filter((t) => terms.has(t)).length
      candidates.push({ text: clean, source, score })
    }
  }
  answers.forEach((a) => add(a.answer, 'Saved answer'))
  add(profile.experience ?? '', 'Profile')
  add(resume, 'Resume')
  if (profile.skills) add('Skills: ' + oneLine(profile.skills), 'Profile')
  return candidates.sort((a, b) => b.score - a.score).slice(0, 8)
}
export function composeAnswer(sources: Evidence[], ids: string[], limit: number) {
  const selected: Evidence[] = []
  for (const id of new Set(ids)) {
    if (id === 'none') continue
    if (typeof id !== 'string' || !/^E[1-8]$/.test(id) || !sources[Number(id.slice(1)) - 1])
      throw Error('Unknown source. Choose your evidence manually.')
    const source = sources[Number(id.slice(1)) - 1]
    if ([...selected, source].map((x) => x.text).join('\n').length > limit)
      throw Error(
        'The selected evidence exceeds the limit. Choose fewer passages or edit the answer manually.',
      )
    selected.push(source)
  }
  if (!selected.length)
    throw Error('No matching evidence fits. Increase the limit or write a verified example.')
  return selected.map((x) => x.text).join('\n')
}
export function reviewTurn(data: Record<string, unknown>, questions: string[]) {
  const field = (k: string) => {
    const value = data?.[k]
    if (typeof value !== 'string' || !value.trim() || value.length > 900)
      throw Error('Incomplete feedback. Try again.')
    return value.trim()
  }
  const prompts = {
    Situation: 'What was happening at the time, and who was affected?',
    Task: 'What were you personally responsible for delivering?',
    Action: 'What steps did you take, and why did you choose them over other options?',
    Result: 'What changed as a result, and how did you verify it?',
  }
  const focus = field('star')
  if (!Object.hasOwn(prompts, focus)) throw Error('Missing STAR assessment. Try again.')
  const used = (q: string) => questions.some((previous) => answerKey(previous) === answerKey(q))
  const prompt = prompts[focus as keyof typeof prompts]
  const candidate = field('next')
  const generated = candidate.endsWith('?') && candidate.length > 12 && !used(candidate)
  const next = generated ? candidate : [prompt, ...Object.values(prompts)].find((q) => !used(q))!
  return { feedback: field('feedback'), star: focus + ' · ' + prompt, next, generated }
}
export type Goals = { applications: string; messages: string }
export function progressFor(items: ApplicationRow[], today: string, goals: Goals) {
  const week = weekly(items, today)
  const sent = items.reduce(
    (n, r) =>
      n +
      (r.communications ?? []).filter(
        (c) => c.kind === 'Sent' && c.day >= week.first && c.day <= today,
      ).length,
    0,
  )
  const remaining = Math.max(0, Number(goals.applications) - week.recent)
  const outreach = Math.max(0, Number(goals.messages) - sent)
  const available = items
    .filter(
      (r) =>
        kindOf(r.job.stage) === 'Saved' &&
        !r.submitted &&
        !r.rejected &&
        (!r.deadline || r.deadline >= today),
    )
    .sort((a, b) => (a.deadline || '9999').localeCompare(b.deadline || '9999'))
  const pending = items.filter((r) => followUp(r, today))
  const mature = weekly(items, today, shiftDay(today, -90), shiftDay(today, -14))
  const steps: string[] = []
  if (mature.submissions >= 5 && mature.replies.length === 0 && mature.interviews.length === 0)
    steps.push(
      'No human replies logged for ' +
        mature.submissions +
        ' applications from 14 to 90 days ago. Check your log and review the evidence in your resume before sending more.',
    )
  else if (mature.replies.length >= 5 && !mature.interviews.length)
    steps.push(
      'Replies have not led to a recorded interview yet. Review response times and practice a recruiter screen.',
    )
  else if (mature.interviews.length >= 3 && !mature.offers.length)
    steps.push(
      'You reached interviews for ' +
        mature.interviews.length +
        ' applications with no offers recorded. Revisit your debriefs and rehearse one answer.',
    )
  if (remaining)
    steps.push(
      available.length
        ? 'Prepare ' +
            available[0].job.role +
            ' at ' +
            available[0].job.company +
            ' first. You need ' +
            remaining +
            ' more submissions to meet your goal.'
        : 'Save a suitable opening in Discover. You need ' +
            remaining +
            ' more submissions to meet your goal.',
    )
  if (outreach)
    steps.push(
      pending.length
        ? 'Review the suggested follow-ups in Your week and log any messages you send.'
        : 'Check your company contacts for a useful introduction. Wait for a suitable reason to reach out.',
    )
  if (!remaining && !outreach)
    steps.push(
      'Weekly targets reached. Review upcoming interviews and deadlines before adding new work.',
    )
  return { sent, recent: week.recent, steps }
}
