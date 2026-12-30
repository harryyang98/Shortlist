import { letterSources, sourceGroup, traceLetter } from './letterSources.ts'
import { letterPrompt } from '../local-ai/letter.ts'
import { localRequest, objectSchema, responseFormat } from './localConnection.ts'
import { modelUrl, type Preferences } from './aiPreferences.ts'
import { reviewText, type Passage, type Suggestion } from './resumeReview.ts'
import type { Finding } from './semanticReview.ts'
import { hits, supportedPosting, type Job } from './rules.ts'

export type LetterContext = { resume: string; version?: string; name: string; jobs: Job[] }

// Catch a number moved to another technology even if both occur in the resume.
export function metricWarnings(text: string, sources: string[]) {
  const sentences = (s: string) => s.split(/(?<=[.!?])\s+|\r?\n/)
  const evidence = sources.flatMap(sentences)
  const warnings = new Set<string>()
  for (const line of sentences(text)) {
    const skills = hits(line)
    for (const metric of line.match(/\b\d+(?:\.\d+)?(?:%|x\b)/gi) ?? []) {
      const matches = evidence.filter((s) => s.includes(metric))
      if (
        skills.length &&
        matches.length &&
        matches.every((s) => hits(s).length && !hits(s).some((skill) => skills.includes(skill)))
      )
        warnings.add(metric + ' linked to different work')
    }
  }
  return [...warnings]
}

export function letterParts(body: string): Passage[] {
  if (!body.trim())
    return [1, 2, 3].map((i) => ({ key: 'paragraph' + i, start: 0, end: 0, original: '' }))
  // Edit only the body between a standalone salutation and sign-off.
  const greeting = /^[ \t]*(?:dear|hello|hi)\b[^\r\n]{0,100}[,:!]?[ \t]*\r?$/im.exec(body)
  const start = greeting ? greeting.index + greeting[0].length : 0
  const end = body
    .slice(start)
    .search(
      /^[ \t]*(?:sincerely|best(?: regards| wishes)?|kind regards|regards|respectfully|yours (?:sincerely|faithfully)|warm regards|thank you|thanks)[,.!]?[ \t]*\r?$/im,
    )
  const content = body.slice(start, end < 0 ? undefined : start + end)
  const parts: Passage[] = []
  for (const match of content.matchAll(/\S[\s\S]*?(?=\r?\n[ \t]*\r?\n|$)/g)) {
    const original = match[0].trimEnd()
    parts.push({
      key: 'paragraph' + (parts.length + 1),
      original,
      start: start + match.index,
      end: start + match.index + original.length,
    })
  }
  return parts
}

export function letterResult(body: string, items: Suggestion[], name: string) {
  if (body.trim()) return reviewText(body, items)
  const accepted = items.filter((p) => p.decision === 'accepted').map((p) => p.text.trim())
  if (!accepted.length) return body
  return [
    'Dear hiring team,',
    ...accepted,
    'Sincerely,' + (name.trim() ? '\n' + name.trim() : ''),
  ].join('\n\n')
}

export async function writeLetter(
  body: string,
  job: Job,
  context: LetterContext,
  selected: string[],
  focus: string[],
  findings: Finding[] | undefined,
  settings: Preferences,
  signal: AbortSignal,
) {
  const parts = letterParts(body)
  if (!parts.length || parts.length > 9)
    throw Error('Use one to nine body paragraphs, or clear the letter to draft a new one.')
  const priorities = focus.length
    ? focus
    : (findings?.filter((f) => f.resume || selected.includes(f.profile)).map((f) => f.quote) ?? [])
  const evidence = [context.resume, ...selected].join('\n')
  const sources = letterSources(
    job.jd,
    context.resume,
    selected,
    parts.map((p) => p.original),
    context.version ?? '',
  )
  const input = {
    citations: true,
    company: job.company,
    position: job.role,
    posting: sourceGroup(sources, 'J'),
    priorities: priorities.map((q) => supportedPosting(q, evidence)).filter(Boolean),
    applicantEvidence: {
      resume: sourceGroup(sources, 'R'),
      profile: sourceGroup(sources, 'P'),
      currentLetter: {},
    },
    style: settings.style,
    preferences: settings.instructions,
    instruction: body.trim()
      ? 'Use the existing letter only for structure. Select a complete relevant sentence from resume or profile for each factual paragraph. Never use a job requirement or old letter as proof.'
      : 'Write paragraph1 starting with I am applying for the position and employer. Write paragraph2 with one specific achievement and its impact. Write paragraph3 as a short invitation to discuss. No salutation or signature.',
    passages: Object.fromEntries(
      parts.map((p, i) => [
        p.key,
        p.original ||
          [
            'I am applying for the ' + job.role + ' position at ' + job.company + '.',
            'Quote one complete relevant achievement from applicantEvidence verbatim. Do not add any outcome.',
            'Thank you for considering my application.',
          ][i],
      ]),
    ),
  }
  const reference = (group: Record<string, string>) => ({ enum: ['none', ...Object.keys(group)] })
  const paragraph = objectSchema({
    text: { type: 'string' },
    jobId: reference(input.posting),
    resumeId: reference(input.applicantEvidence.resume),
    profileId: reference(input.applicantEvidence.profile),
    letterId: reference(input.applicantEvidence.currentLetter),
  })
  const request = {
    model: settings.model,
    temperature: 0.15,
    response_format: responseFormat(
      settings,
      Object.fromEntries(parts.map((p) => [p.key, paragraph])),
    ),
    messages: [
      { role: 'system', content: letterPrompt },
      { role: 'user', content: JSON.stringify(input) },
    ],
  }
  const response = await localRequest(settings, modelUrl(settings), {
    method: 'POST',
    signal,
    credentials: 'omit',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  })
  if (response.status === 413)
    throw Error('Shorten the posting or selected evidence to fit the local model.')
  if (response.status === 409) throw Error('The local model is busy. Retry shortly.')
  if (!response.ok) throw Error('Letter generation failed. Check your local model server.')
  const output = await response.json()
  const data = JSON.parse(output.choices[0].message.content)
  const results: Suggestion[] = []
  for (const part of parts) {
    const entry = data?.[part.key]
    const value = typeof entry === 'string' ? entry : entry?.text
    let text = (typeof value === 'string' ? value : '')
      .trim()
      .replace(/^Dear [^,\n]{1,90}(?:,|:|$)\s*/i, '')
      .replace(/(?:^|\n)(?:sincerely|best regards|kind regards|yours faithfully),?[\s\S]*$/i, '')
      .replace(/\s+/g, ' ')
      .trim()
    const template = !body.trim() && !text
    if (template) {
      if (part.key === 'paragraph2')
        throw Error('No supporting example returned. Select an achievement and try again.')
      text =
        part.key === 'paragraph1'
          ? 'I am applying for the ' + job.role + ' position at ' + job.company + '.'
          : 'Thank you for considering my application. I would welcome the chance to discuss the role.'
    }
    if (text && text.length <= 1800 && text !== part.original.replace(/\s+/g, ' '))
      results.push({
        ...part,
        template,
        text,
        trace: template ? undefined : traceLetter(sources, text, entry),
        decision: 'pending',
      })
  }
  return results
}
