import test from 'node:test'
import assert from 'node:assert/strict'
import { defaults, preferences, savePreferences } from '../client/aiPreferences.ts'
import { setAccessKey } from '../client/api.ts'

test('private AI settings never touch shared storage and reset on session changes', (t) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const memory = new Map()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (key) => memory.get(key), setItem: (key, value) => memory.set(key, value) },
  })
  t.after(() => {
    setAccessKey('')
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else delete globalThis.localStorage
  })
  const sample = { ...defaults, engine: 'off', instructions: 'demo only' }
  savePreferences(sample)
  setAccessKey('a'.repeat(64))
  assert.deepEqual(preferences(), defaults)
  const privateValue = { ...defaults, engine: 'llama', model: 'chat', instructions: 'private' }
  savePreferences(privateValue)
  assert.deepEqual(preferences(), privateValue)
  assert.deepEqual([...memory.values()], [JSON.stringify(sample)])
  setAccessKey('b'.repeat(64))
  assert.deepEqual(preferences(), defaults)
  setAccessKey('')
  assert.deepEqual(preferences(), sample)
})
