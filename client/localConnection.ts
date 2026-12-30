import { defaults, modelUrl, type Preferences } from './aiPreferences.ts'
const base = 'http://127.0.0.1:11434/api/'
const local = { credentials: 'omit', redirect: 'error', cache: 'no-store' } as const

export function objectSchema(properties: Record<string, unknown>) {
  return {
    type: 'object',
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
  }
}

export function responseFormat(settings: Preferences, properties: Record<string, unknown>) {
  return settings.engine === 'llama'
    ? {
        type: 'json_schema',
        json_schema: { name: 'answer', strict: true, schema: objectSchema(properties) },
      }
    : { type: 'json_object' }
}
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
  if (url !== modelUrl(settings) || !settings.model.trim())
    throw Error('Choose a local model in AI settings first.')
  const timeout = AbortSignal.timeout(8000)
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout
  if (settings.engine === 'ollama') await verifyModel(settings.model, signal)
  else {
    const connection = await checkLocal(settings, signal)
    if (connection.state !== 'ready') throw Error(connection.message)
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
      for (const model of data.models) {
        if (model && eligible(model) && !models.includes(model.name)) models.push(model.name)
      }
      if (!models.includes(s.model))
        return result(
          'missing',
          models.length
            ? 'Choose an installed model'
            : 'No local chat models found. Add one in Ollama and test again.',
        )
      try {
        await verifyModel(s.model, signal)
      } catch {
        return result(
          'missing',
          'Could not verify this local chat model. Try another model or update Ollama.',
        )
      }
    } else {
      const r = await fetch(modelUrl(s).replace('/chat/completions', '/models'), {
        ...local,
        signal,
      })
      if (!r.ok) throw Error()
      const list = await r.json()
      for (const entry of list.data) {
        const id = entry?.id
        if (typeof id === 'string' && id.trim() && !models.includes(id)) models.push(id)
      }
      if (!models.length) return result('missing', 'Load a model in llama.cpp and test again.')
      if (!models.includes(s.model)) return result('missing', 'Choose a model served by llama.cpp.')
    }
    return result('ready', 'Connected to ' + s.model)
  } catch {
    return result(
      'offline',
      s.engine === 'ollama' ? 'Ollama is unavailable' : 'Cannot reach llama.cpp',
    )
  }
}

// Discover only when requested. A stopped server must not hide the other one's models.
export async function findModels(port: number, signal: AbortSignal) {
  return Promise.all(
    (['ollama', 'llama'] as const).map(async (engine) => {
      const connection = await checkLocal({ ...defaults, engine, port }, signal)
      return { engine, ...connection }
    }),
  )
}
