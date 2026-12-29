import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, unlinkSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { memberSet } from '../ops/private-config.mjs'

test('IDs must be distinct and safe PostgreSQL database suffixes', () => {
  for (const ids of [
    [],
    ['x', 'x'],
    ['a/b'],
    ['a b'],
    ['A'],
    ['x'.repeat(21)],
    Array.from({ length: 21 }, (_, i) => String(i)),
  ])
    assert.throws(() => memberSet(ids))
})
test('issue private credentials silently and rotate only the intended member', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'shortlist-config-'))
  t.after(() => rmSync(dir, { force: true, recursive: true }))
  const run = (action, ...ids) =>
    execFileSync(process.execPath, ['ops/private-config.mjs', action, dir, ...ids], {
      encoding: 'utf8',
      stdio: 'pipe',
    })
  const read = (name) => readFileSync(join(dir, name), 'utf8').trim()
  const digest = () => createHash('sha256').update(read('invite-alpha')).digest('hex')
  assert.equal(run('init', 'alpha', 'beta'), '')
  assert.equal(run('list'), 'alpha\nbeta\n')
  if (process.platform !== 'win32')
    assert.equal(statSync(join(dir, 'invite-alpha')).mode & 0o777, 0o600)
  const original = JSON.parse(read('members.json'))
  assert.ok(original.alpha === digest() && original.beta !== original.alpha)
  assert.throws(() => run('init', 'gamma'))
  assert.throws(() => run('rotate', 'alpha'))
  assert.throws(() => run('rotate', 'unknown'))
  unlinkSync(join(dir, 'invite-alpha'))
  assert.equal(run('rotate', 'alpha'), '')
  const current = JSON.parse(read('members.json'))
  assert.ok(
    current.alpha === digest() &&
      original.alpha !== current.alpha &&
      original.beta === current.beta,
  )
})
