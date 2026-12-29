import { useCareer } from './Career.tsx'
import { useState } from 'react'
export function useRecords<T>(section: string) {
  const { data, busy, save } = useCareer()
  const values = data[section]?.values ?? {}
  const rows = Object.entries(values).map(([id, raw]) => ({ id, value: JSON.parse(raw) as T }))
  const [message, say] = useState('')
  async function update(id: string, value: T | null) {
    const next = { ...values }
    if (value === null) {
      if (!confirm('Delete this record?')) return false
      delete next[id]
    } else next[id || crypto.randomUUID()] = JSON.stringify(value)
    if (Object.keys(next).length > 50) {
      say('Limit reached. Remove an unused record first.')
      return false
    }
    say('')
    const ok = await save(section, next)
    if (ok) say(value === null ? 'Record deleted.' : 'Record saved.')
    return ok
  }
  return { rows, busy, update, message }
}
