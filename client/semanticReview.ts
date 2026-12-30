import { analysisTask, type AnalysisInput } from '../local-ai/analysis.ts'
import { localRequest } from './localConnection.ts'
import { modelUrl, type Preferences } from './aiPreferences.ts'

export type Finding = {
  quote: string
  index: number
  priority: string
  label: string
  reason: string
  resume: string
  profile: string
}
export function excerpts(text: string) {
  return text
    .split(/\r?\n|(?<=[.!?;])\s+|[•▪]/)
    .map((s) => s.trim())
    .filter(Boolean)
}
const numbered = (lines: string[], prefix: string, start = 0): Record<string, string> =>
  Object.fromEntries(lines.map((s, i) => [prefix + (i + start + 1), s]))
export async function ask(input: AnalysisInput, settings: Preferences, signal: AbortSignal) {
  const custom = settings.engine === 'llama' || settings.engine === 'ollama'
  const task = analysisTask(input)
  const request = custom
    ? {
        model: settings.model,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content: task.instruction + ' Output schema: ' + JSON.stringify(task.schema),
          },
          { role: 'user', content: JSON.stringify(input) },
        ],
      }
    : input
  const response = await localRequest(
    settings,
    modelUrl(settings).replace(/\/rewrite$/, '/analyze'),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'omit',
      redirect: 'error',
      signal,
      body: JSON.stringify(request),
    },
  )
  if (response.status === 413)
    throw Error(
      'The model cannot fit this input. Shorten the documents or use a local model with more context.',
    )
  if (response.status === 409) throw Error('Local model busy. Please retry in a moment.')
  if (!response.ok)
    throw Error('Analysis unavailable. Check your local model and restart the updated helper.')
  const output = await response.json()
  return custom ? JSON.parse(output.choices[0].message.content) : output
}

export function verifyFinding(
  input: Extract<AnalysisInput, { requirement: string }>,
  data: Record<string, string>,
  priority: string,
  index: number,
): Finding {
  const lookup = (id: string, lines: Record<string, string>) => {
    if (id === 'none') return ''
    if (!Object.hasOwn(lines, id))
      throw Error('The model returned an invalid source reference. Retry analysis.')
    return lines[id]
  }
  const resume = lookup(data.resumeId, input.resume),
    profile = lookup(data.profileId, input.profile)
  if (!['Supported', 'Partial', 'Missing'].includes(data.rating) || typeof data.reason !== 'string')
    throw Error('Invalid model response. Retry analysis.')
  return {
    quote: input.requirement,
    index,
    priority,
    resume,
    profile,
    reason: data.reason,
    label: !resume ? 'Missing' : data.rating === 'Supported' ? 'Evidence found' : 'Check evidence',
  }
}

export async function analyze(
  posting: string,
  body: string,
  entries: string[],
  settings: Preferences,
  signal: AbortSignal,
  progress: (s: string) => void,
) {
  const lines = excerpts(posting)
  const resume = numbered(
    body
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean),
    'R',
  )
  const profile = numbered(entries, 'P')
  const goals = []
  let section = ''
  for (let offset = 0; offset < lines.length; offset += 12) {
    progress('Reading job description…')
    const posting = numbered(lines.slice(offset, offset + 12), 'J', offset)
    const data = await ask({ posting }, settings, signal)
    for (const [id, quote] of Object.entries(posting)) {
      const title = quote.replace(/:$/, '').toLowerCase()
      if (
        [
          'responsibilities',
          'qualifications',
          'requirements',
          'required qualifications',
          'minimum qualifications',
          'preferred qualifications',
          'nice to have',
          'benefits',
          'job description',
        ].includes(title)
      ) {
        section = title
        continue
      }
      const priority = data[id]
      if (!['Skip', 'Required', 'Preferred', 'Responsibility'].includes(priority))
        throw Error('The model could not classify this posting. Retry analysis.')
      goals.push({
        quote,
        priority:
          section === 'preferred qualifications' || section === 'nice to have'
            ? 'Preferred'
            : priority === 'Skip'
              ? section === 'responsibilities'
                ? 'Responsibility'
                : section === 'requirements' || section === 'required qualifications'
                  ? 'Required'
                  : 'Unclassified'
              : priority,
        index: Number(id.slice(1)) - 1,
      })
    }
  }
  if (!goals.length)
    throw Error('The model found no requirements. Check that the full posting is included.')
  let ranked: { resume: number; profile: number }[] | undefined
  if (settings.engine === 'qwen') {
    progress('Matching resume and Profile passages by meaning…')
    const response = await fetch(modelUrl(settings).replace('/rewrite', '/rank'), {
      method: 'POST',
      signal,
      credentials: 'omit',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        goals: goals.map((g) => g.quote),
        resume: Object.values(resume),
        profile: entries,
      }),
    })
    if (!response.ok)
      throw Error('Local comparison failed. Check the BGE model file and restart the helper.')
    ranked = await response.json()
    if (!Array.isArray(ranked) || ranked.length !== goals.length)
      throw Error('Unexpected ranking response.')
  }
  const findings: Finding[] = []
  for (const { quote, priority, index } of goals) {
    progress('Comparing requirement ' + (findings.length + 1) + ' of ' + goals.length + '…')
    const pair = ranked?.[findings.length]
    if (pair) {
      const r = Object.values(resume)[pair.resume] ?? ''
      const candidate = entries[pair.profile] ?? ''
      const check = async (evidence: string) => {
        if (!evidence) return 'No'
        const { answer } = await ask({ check: quote, evidence }, settings, signal)
        if (!['Yes', 'No', 'Partial'].includes(answer)) throw Error('Unexpected model assessment.')
        return answer
      }
      const rating = await check(r),
        profileRating = await check(candidate)
      const example = profileRating === 'No' ? '' : candidate
      findings.push({
        quote,
        index,
        priority,
        resume: rating === 'No' ? '' : r,
        profile: example,
        label:
          rating === 'No' ? 'Missing' : rating === 'Partial' ? 'Check evidence' : 'Evidence found',
        reason:
          (rating === 'No'
            ? 'No supporting resume example was confirmed.'
            : rating === 'Partial'
              ? 'The closest resume passage supports only part of this requirement.'
              : 'The model found supporting resume evidence.') +
          (example
            ? profileRating === 'Partial'
              ? ' A Profile example may address part of it.'
              : ' A saved Profile example also matches.'
            : ''),
      })
      continue
    }
    const input = { requirement: quote, resume, profile }
    findings.push(verifyFinding(input, await ask(input, settings, signal), priority, index))
  }
  const relevant = findings.filter((f) => f.priority !== 'Unclassified' || f.resume || f.profile)
  if (!relevant.length)
    throw Error(
      'No requirements confirmed. Try including the duties and qualifications from the posting.',
    )
  return relevant.sort(
    (a, b) => Number(a.label === 'Evidence found') - Number(b.label === 'Evidence found'),
  )
}
