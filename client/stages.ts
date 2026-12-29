import limits from '../contract.json' with { type: 'json' }
export const kinds = limits.stages
export type StageOption = { id: string; name: string; color: string }
export type Catalog = { revision: string; stages: StageOption[] }
export const colors = ['#6774ce', '#238676', '#e49c43', '#95ba53', '#cb6870', '#98a3ad']
export const standardStages = kinds.map((name, i) => ({ id: name, name, color: colors[i] }))
export const kindOf = (id: string) => id.split(':', 1)[0]
export function validStage(id: string) {
  if (typeof id !== 'string') return false
  const kind = kindOf(id)
  return kinds.includes(kind) && (id === kind || /^:[0-9a-f]{32}$/.test(id.slice(kind.length)))
}
export function stageError(options: StageOption[]) {
  if (options.length > 24 || !kinds.every((k) => options.some((o) => o.id === k)))
    return 'Keep all six standard types and up to 18 additional stages.'
  const names = new Set<string>(),
    ids = new Set<string>()
  for (const { id, name, color } of options) {
    if (!validStage(id) || ids.has(id)) return 'Invalid stage identifier.'
    if (!name.trim() || name.length > 32 || /[\p{Cc}\p{Cf}]/u.test(name))
      return 'Enter a name of 1–32 characters for each stage.'
    const key = name.trim().toLowerCase()
    if (names.has(key)) return 'Each stage needs a unique name.'
    if (!/^#[0-9a-f]{6}$/i.test(color)) return 'Choose a valid color.'
    ids.add(id)
    names.add(key)
  }
  return ''
}
