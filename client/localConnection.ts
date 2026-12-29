import { modelUrl, type Preferences } from './aiPreferences.ts'
const base = 'http://127.0.0.1:11434/api/'
export const recommendedModel = 'qwen2.5:3b'
const local = { credentials: 'omit', redirect: 'error', cache: 'no-store' } as const
type Model = {
  name: string
  remote_host?: string
  remote_model?: string
  details?: { format?: string; family?: string }
  capabilities?: string[]
}
function eligible(m: Model) {
  return (
    typeof m.name === 'string' &&
    /^[\w./:-]+$/.test(m.name) &&
    !/cloud|embed/i.test(m.name) &&
    !m.remote_host &&
    !m.remote_model &&
    m.details?.format === 'gguf' &&
    !/bert/i.test(m.details.family ?? '')
  )
}
function json(body: unknown, signal?: AbortSignal | null) {
  return {
    ...local,
    signal,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }
}
async function verifyModel(model: string, signal: AbortSignal) {
  if (!model || /cloud/i.test(model)) throw Error('Select a downloaded local model.')
  const r = await fetch(base + 'show', json({ model }, signal))
  if (!r.ok) throw Error('Check that the selected model is still installed.')
  const info = await r.json()
  if (
    !eligible({ ...info, name: model }) ||
    !info.capabilities?.includes('completion') ||
    !info.model_info?.['general.architecture']
  )
    throw Error('Choose a local chat model. Cloud and embedding models cannot be used.')
}
// Validate on every request, even if the model was replaced after setup.
export async function localRequest(settings: Preferences, url: string, init: RequestInit) {
  if (settings.engine === 'ollama') {
    const signal = AbortSignal.timeout(8000)
    await verifyModel(settings.model, init.signal ? AbortSignal.any([init.signal, signal]) : signal)
    if (url !== modelUrl(settings)) throw Error('Invalid local endpoint.')
  }
  return fetch(url, { ...init, ...local })
}
export type Connection = {
  state: 'checking' | 'ready' | 'offline' | 'missing' | 'off'
  message: string
  models: string[]
}
export async function checkLocal(s: Preferences, signal: AbortSignal): Promise<Connection> {
  const models: string[] = []
  const result = (state: Connection['state'], message: string) => ({ state, message, models })
  if (!s.engine || s.engine === 'off') return result('off', 'Rules only')
  try {
    if (s.engine === 'ollama') {
      const r = await fetch(base + 'tags', { ...local, signal })
      if (!r.ok) throw Error()
      const data = await r.json()
      models.push(...data.models.filter(eligible).map((m: Model) => m.name))
      if (!models.includes(s.model))
        return result(
          'missing',
          models.length
            ? 'Choose an installed model'
            : 'Ollama is running. Download a chat model to continue.',
        )
      try {
        await verifyModel(s.model, signal)
      } catch {
        return result(
          'missing',
          'Could not verify this local chat model. Try another model or update Ollama.',
        )
      }
    } else if (s.engine === 'qwen') {
      const r = await fetch(modelUrl(s).replace('/rewrite', '/health'), { ...local, signal })
      if (!r.ok || (await r.json()).engine !== 'qwen') throw Error()
    } else {
      const r = await fetch(modelUrl(s).replace('/chat/completions', '/models'), {
        ...local,
        signal,
      })
      if (!r.ok) throw Error()
      const list = await r.json()
      models.push(...list.data.map((m: { id: string }) => m.id))
      if (!models.includes(s.model)) return result('missing', 'Choose a model served by llama.cpp.')
    }
    return result('ready', 'Connected to ' + (s.engine === 'qwen' ? 'Shortlist Qwen' : s.model))
  } catch {
    return result(
      'offline',
      s.engine === 'ollama'
        ? 'Ollama is unavailable'
        : s.engine === 'qwen'
          ? 'Shortlist helper is unavailable'
          : 'Cannot reach llama.cpp',
    )
  }
}
export async function pullModel(signal: AbortSignal, progress: (s: string) => void) {
  const r = await fetch(base + 'pull', json({ model: recommendedModel, stream: true }, signal))
  if (!r.ok || !r.body) throw Error()
  const reader = r.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  while (true) {
    const { done, value } = await reader.read()
    buffer += value ?? ''
    const lines = buffer.split('\n')
    buffer = done ? '' : lines.pop()!
    for (const line of lines) {
      if (!line.trim()) continue
      const msg = JSON.parse(line)
      if (msg.error) throw Error()
      if (msg.status === 'success') return
      progress(
        msg.total
          ? 'Downloading · ' + Math.floor((100 * (msg.completed ?? 0)) / msg.total) + '%'
          : 'Preparing model…',
      )
    }
    if (done) throw Error()
  }
}
