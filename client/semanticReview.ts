import { analysisTask, type AnalysisInput } from '../local-ai/analysis.ts'
import { localRequest, responseFormat } from './localConnection.ts'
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
  const task = analysisTask(input)
  const request = {
    model: settings.model,
    temperature: 0,
    response_format: responseFormat(settings, task.schema.properties),
    messages: [
      {
        role: 'system',
        content:
          task.instruction +
          (settings.engine === 'ollama' ? ' Output schema: ' + JSON.stringify(task.schema) : ''),
      },
      { role: 'user', content: JSON.stringify(input) },
    ],
  }
  const response = await localRequest(settings, modelUrl(settings), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'omit',
    redirect: 'error',
    signal,
    body: JSON.stringify(request),
  })
  if (response.status === 413)
    throw Error(
      'The model cannot fit this input. Shorten the documents or use a local model with more context.',
    )
  if (response.status === 409) throw Error('Local model busy. Please retry in a moment.')
  if (!response.ok) throw Error('Analysis unavailable. Check your local model server.')
  const output = await response.json()
  return JSON.parse(output.choices[0].message.content)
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
  const findings: Finding[] = []
  for (const { quote, priority, index } of goals) {
    progress('Comparing requirement ' + (findings.length + 1) + ' of ' + goals.length + '…')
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
