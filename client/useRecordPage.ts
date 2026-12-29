import { useState } from 'react'
import { useRoute } from './Pages.tsx'
import { useDraftGuard } from './useDraftGuard.ts'
import { useRecords } from './useRecords.ts'

// Keep a separate in-memory draft per record so Back never discards edits.
export function useRecordPage<T extends object>(section: string, empty: T, base = section) {
  const records = useRecords<T>(section)
  const route = useRoute()
  const prefix = base + '/edit/'
  const editing = route.startsWith(prefix)
  const key = editing ? route.slice(prefix.length) : ''
  const id = key === 'new' ? '' : key
  const [drafts, set] = useState(new Map<string, T>())
  useDraftGuard(drafts.size > 0)
  const saved = records.rows.find((r) => r.id === id)?.value
  function drop(k: string) {
    set((prev) => {
      const next = new Map(prev)
      next.delete(k)
      return next
    })
  }
  function leave() {
    drop(key)
    if (location.hash === '#' + route) location.hash = base
  }
  return {
    ...records,
    id,
    editing,
    missing: !!id && !saved && !records.busy,
    dirty: drafts.has(key),
    draft: drafts.get(key) ?? saved ?? empty,
    edit: (value: T) => set((prev) => new Map(prev).set(key, value)),
    pending: (k: string) => drafts.has(k),
    visit: (k = 'new') => {
      location.hash = prefix + k
    },
    cancel: () => {
      if (!drafts.has(key) || confirm('Discard your changes?')) leave()
    },
    save: async (value: T) => {
      if (await records.update(id, value)) leave()
    },
    remove: async (k: string) => {
      if (await records.update(k, null)) drop(k)
    },
  }
}
