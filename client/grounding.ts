import { actions } from './duties.ts'
import { hits, type Job } from './rules.ts'
import { layout } from './documentLayout.ts'
import type { Suggestion } from './resumeReview.ts'
import type { Finding } from './semanticReview.ts'
import { gapReview } from './requirements.ts'

import { originalQuestion } from './answers.ts'
export type Fact = { label: string; quote: string; question?: string; topic?: string }
export type Grounded = Suggestion & {
  fact?: Fact
  alternatives: { fact: Fact; text: string; repeated: boolean }[]
  safe: string
  question: string
}
// Reuse the same evidence that suppresses follow-up questions, including duties
// with no recognized technology keyword. Users can still deselect any match.
export function suggestedExperience(
  posting: string,
  resume: string,
  experience: string[],
  findings?: Finding[],
) {
  const matches = findings
    ? findings.filter((f) => f.label !== 'Evidence found').map((f) => f.profile)
    : gapReview(posting, resume, experience).flatMap((r) =>
        r.suggestions.filter((m) => !m.missing.length).map((m) => m.line),
      )
  return [...new Set(matches.filter((line) => experience.includes(line)))]
}
export type Detail = { topic: string; answer: string }
const clean = (s: string) =>
  s
    .trim()
    .replace(/^[•●▪*-]\s+/, '')
    .replace(/\s+/g, ' ')
const finish = (s: string) => (/[.!?]$/.test(s) ? s : s + '.')
const verbs =
  /^(built|created|increased|decreased|worked|maintained|managed|supported|wrote|led|developed|designed|migrated|optimized|coached|trained|mentored|improved|implemented|reduced|delivered|automated|tested|deployed|collaborated|used|tuned|resolved|partnered|analyzed|reviewed|helped|coordinated|owned|cut|presented|launched|saved|integrated|scaled|achieved|contributed|introduced|shipped|reconciled)\b/i
export function questions(
  posting: string,
  resume: string,
  profile: string[],
  findings?: Finding[],
) {
  const rows =
    findings ??
    gapReview(posting, resume, profile).map((r) => ({
      quote: r.priority === 'Posting skill' ? r.goal.text : r.quote,
      label: r.label,
      profile: r.suggestions[0]?.line ?? '',
    }))
  return [
    ...new Set(
      rows
        .filter((r) => r.label !== 'Evidence found' && !(r.profile && profile.includes(r.profile)))
        .map((r) => r.quote),
    ),
  ]
}
function signals(s: string) {
  return new Set([
    ...hits(s),
    ...actions(s),
    ...(s.toLowerCase().match(/[\p{L}]{5,}|\d+(?:\.\d+)?%?/gu) ?? []),
  ])
}
function score(s: string, quote: string) {
  const words = signals(s)
  return [...signals(quote)].filter((x) => words.has(x)).length
}
function renderFact(fact: Fact, letter: boolean) {
  const text = clean(fact.quote)
  if (letter && verbs.test(text)) return finish('I ' + text[0].toLowerCase() + text.slice(1))
  if (!letter && /^I /i.test(text) && verbs.test(text.slice(2)))
    return finish(text[2].toUpperCase() + text.slice(3))
  return finish(text)
}
export function sources(resume: string, profile: string[], details: Detail[]) {
  const rows: Fact[] = details.map((d) => ({
    label: 'Your answer · ' + d.topic,
    quote: d.answer,
    question: originalQuestion(d.topic),
    topic: d.topic,
  }))
  profile.forEach((quote, i) => rows.push({ label: 'Profile · selected entry ' + (i + 1), quote }))
  for (const b of layout(resume, false)) {
    if (['text', 'bullet'].includes(b.kind)) rows.push({ label: 'Resume', quote: b.text })
  }
  if (resume.trim() && !resume.includes('\n')) rows.push({ label: 'Resume', quote: resume })
  return rows.filter((f) => clean(f.quote).split(' ').length >= 3 && !f.quote.includes('@'))
}

// Model output ranks existing passages. No free-form model claim reaches the editor.
export function ground(
  items: Suggestion[],
  job: Job,
  resume: string,
  profile: string[],
  details: Detail[],
  letter: boolean,
  newLetter: boolean,
  focus: string[],
  findings?: Finding[],
): Grounded[] {
  const facts = sources(resume, profile, details)
  const used = new Set<string>()
  const resumeLines = new Set(
    facts.filter((f) => f.label === 'Resume').map((f) => renderFact(f, false).toLowerCase()),
  )
  return items.map((p, index) => {
    const summary = p.key === 'summary'
    const target = p.target?.quote || focus[0] || job.jd
    const intro = 'I am applying for the ' + job.role + ' position at ' + job.company + '.'
    const close =
      'Thank you for considering my application. I would welcome the opportunity to discuss the role.'
    const opening =
      letter &&
      (newLetter
        ? p.key === 'paragraph1'
        : index === 0 && /^I (?:am writing|am applying|would like to apply)/i.test(p.original))
    const closing =
      letter &&
      (newLetter ? p.key === 'paragraph3' : /^(thank you|i look forward)/i.test(p.original))
    const candidates =
      letter || summary ? facts : [{ quote: p.original, label: 'Original experience' }]
    const relevant = new Set(
      suggestedExperience(
        target,
        '',
        profile,
        findings?.filter((r) => !focus.length || focus.includes(r.quote)),
      ),
    )
    const targetSignals = signals(target)
    const rank = (f: Fact) => {
      if (!summary && !letter) return 1
      const overlap = [...signals(f.quote)].filter(
        (s) =>
          targetSignals.has(s) &&
          !/^(?:\d|experience$|skills$|years$|working$|including$|strong$|ability$|required$|using$|teams?$)/i.test(
            s,
          ),
      )

      const matched = findings?.some(
        (r) =>
          (r.quote === target || target === job.jd) &&
          r.label === 'Evidence found' &&
          (r.resume === f.quote || r.profile === f.quote),
      )
      const answer = !!f.question
      const addressed =
        f.topic && f.topic !== 'Another relevant example' && clean(target).includes(clean(f.topic))
      if (!overlap.length && !matched && !addressed) return 0
      // Model wording breaks ties only after relevance to the posting.
      return (
        (matched ? 80 : 0) +
        (answer ? 35 : 0) +
        (relevant.has(f.quote) ? 15 : 0) +
        Math.min(overlap.length, 10) * 10 +
        Math.min(9, score(p.text, f.quote) + score(p.original, f.quote))
      )
    }
    const choices =
      opening || closing
        ? []
        : candidates
            .filter(
              (f) =>
                !used.has(clean(f.quote).toLowerCase()) &&
                (!summary || !clean(p.original).includes(clean(f.quote))) &&
                (!letter ||
                  verbs.test(clean(f.quote)) ||
                  /^(I |My )/.test(clean(f.quote)) ||
                  f.label.startsWith('Your answer')),
            )
            .map((f) => ({
              f,
              score: rank(f),
              repeated: summary && resumeLines.has(renderFact(f, false).toLowerCase()),
            }))
            .filter((r) => r.score > 0)
            .sort((a, b) => Number(a.repeated) - Number(b.repeated) || b.score - a.score)
    const alternatives: Grounded['alternatives'] = []
    const seen = new Set<string>()
    for (const { f, repeated } of choices) {
      const wording = renderFact(f, letter)
      const text =
        summary && p.original.trim() ? finish(clean(p.original)) + ' ' + wording : wording
      if (!text.trim() || text.length > 1800 || seen.has(text.toLowerCase())) continue
      seen.add(text.toLowerCase())
      alternatives.push({ fact: f, text, repeated })
      if (alternatives.length === 4) break
    }
    const fact = alternatives[0]?.fact
    if (fact && letter) used.add(clean(fact.quote).toLowerCase())
    const text = opening ? intro : closing ? close : (alternatives[0]?.text ?? '')
    const trace = p.trace && {
      ...p.trace,
      generated: text,
      cited: p.trace.sources
        .filter(
          (s) =>
            p.trace?.cited.includes(s.id) &&
            (s.id.startsWith('J')
              ? score(s.quote, text) > 0
              : fact && clean(s.quote) === clean(fact.quote)),
        )
        .map((s) => s.id),
      sources: p.trace.sources.filter(
        (s) => !s.id.startsWith('L') && (!s.id.startsWith('P') || profile.includes(s.quote)),
      ),
    }
    const topic = p.target?.quote || focus[0] || job.role
    const question =
      'What did you personally do for “' +
      topic.slice(0, 200) +
      '”? Include the result only if you can confirm it.'
    return {
      ...p,
      trace,
      text,
      alternatives,
      safe: text,
      template: opening || closing,
      fact,
      question,
      decision: 'pending' as const,
    }
  })
}
