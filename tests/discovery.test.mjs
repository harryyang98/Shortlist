import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'

function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'shortlist-discovery-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  for (const path of ['client/nested', 'integration/nested'])
    mkdirSync(join(cwd, 'tests', path), { recursive: true })
  writeFileSync(
    join(cwd, 'fixture.mjs'),
    `globalThis.fetch=async()=>Response.json({revision:"fixture",jobs:[]},{headers:{"X-Shortlist-Disposable":"1"}})`,
  )
  return {
    add(path, body) {
      writeFileSync(join(cwd, 'tests', path), "import test from 'node:test'\n" + body)
    },
    run(suite, origin = 'http://127.0.0.1:1') {
      const env = { ...process.env, TEST_ORIGIN: origin }
      delete env.NODE_TEST_CONTEXT
      const result = spawnSync(
        process.execPath,
        ['--import', './fixture.mjs', fileURLToPath(new URL('./run.mjs', import.meta.url)), suite],
        { cwd, env, encoding: 'utf8', timeout: 15000 },
      )
      if (result.error) throw result.error
      return { status: result.status, output: result.stdout + result.stderr }
    },
  }
}

test('new nested test files run only in their intended suite', (t) => {
  const { add, run } = fixture(t)
  add('client/nested/new.test.mjs', "test('client example',()=>{})")
  add('integration/nested/new.test.mjs', "test('server example',()=>{})")
  add('helper.mjs', "throw Error('not a test')")
  for (const [suite, expected, excluded] of [
    ['client', /client example/, /server example/],
    ['integration', /server example/, /client example/],
  ]) {
    const { status, output } = run(suite)
    assert.equal(status, 0, output)
    assert.match(output, expected)
    assert.doesNotMatch(output, excluded)
  }
})

test('missing targets, empty suites, skipped, pending and failed tests cannot pass', (t) => {
  const { add, run } = fixture(t)
  const missing = run('integration', '')
  assert.equal(missing.status, 1)
  assert.match(missing.output, /TEST_ORIGIN/)
  const empty = run('integration')
  assert.equal(empty.status, 1)
  assert.match(empty.output, /No test files/)
  add('integration/existing.test.mjs', "test('passing',()=>{})")
  for (const body of [
    "test.skip('skipped',()=>{})",
    "test.todo('pending')",
    "test('failed',()=>{throw Error('failure')})",
  ]) {
    add('integration/new.test.mjs', body)
    const { status, output } = run('integration')
    assert.equal(status, 1, output)
  }
})
