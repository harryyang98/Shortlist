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
// Private sessions never read browser-wide preferences, including legacy v1 data.
const settingsKey = 'shortlist.localAI.v2'
let session: Preferences | undefined
export function resetAISettings(authenticated: boolean) {
  session = authenticated ? { ...defaults } : undefined
}
export function savePreferences(value: Preferences) {
  if (session) session = { ...value }
  else localStorage.setItem(settingsKey, JSON.stringify(value))
}
export function preferences(): Preferences {
  if (session) return { ...session }
  try {
    const data = JSON.parse(localStorage.getItem(settingsKey) ?? '{}')
    if (!['off', 'ollama', 'llama'].includes(data.engine)) return defaults
    return { ...defaults, ...data }
  } catch {
    return defaults
  }
}
export function modelUrl(settings: Preferences) {
  if (settings.engine === 'ollama') return 'http://127.0.0.1:11434/v1/chat/completions'
  if (
    settings.engine === 'llama' &&
    Number.isInteger(settings.port) &&
    settings.port >= 1024 &&
    settings.port <= 65535
  )
    return 'http://127.0.0.1:' + settings.port + '/v1/chat/completions'
  throw Error('Choose a local model in AI settings first.')
}
