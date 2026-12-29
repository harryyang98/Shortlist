export const defaults = {
  engine: '',
  port: 8080,
  model: '',
  style: 'Concise',
  scope: 'Summary and experience',
  limit: 6,
  instructions: '',
}
export type Preferences = typeof defaults
export const settingsKey = 'shortlist.localAI.v1'
export function preferences(): Preferences {
  try {
    const data = JSON.parse(localStorage.getItem(settingsKey) ?? '{}')
    return { ...defaults, ...data }
  } catch {
    return defaults
  }
}
export function modelUrl(settings: Preferences) {
  if (settings.engine === 'ollama') return 'http://127.0.0.1:11434/v1/chat/completions'
  if (settings.engine === 'qwen') return 'http://127.0.0.1:5190/rewrite'
  if (
    settings.engine === 'llama' &&
    Number.isInteger(settings.port) &&
    settings.port >= 1024 &&
    settings.port <= 65535
  )
    return 'http://127.0.0.1:' + settings.port + '/v1/chat/completions'
  throw Error('Choose a local model in AI settings first.')
}
