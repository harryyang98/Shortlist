import { disposableOrigin } from './disposable.mjs'
import { globSync } from 'node:fs'
import { sep } from 'node:path'
import { run } from 'node:test'
import { spec } from 'node:test/reporters'

const suite = process.argv[2]
if (!['client', 'integration'].includes(suite)) throw Error('Choose client or integration.')
const integration = suite === 'integration'
if (integration && !process.env.TEST_ORIGIN?.trim())
  throw Error('Set TEST_ORIGIN to an empty disposable server before running integration tests.')

const files = globSync('tests/**/*.test.mjs')
  .filter((file) => (file.split(sep)[1] === 'integration') === integration)
  .sort()
if (!files.length) throw Error('No test files found for ' + suite)

// Check the entire suite before starting any file, including newly discovered tests.
if (integration) await disposableOrigin()

// Integration files share a disposable board. Keep file order stable and avoid concurrent writes.
const results = run({ files, concurrency: integration ? 1 : true })
results.on('test:fail', () => {
  process.exitCode = 1
})
results.on('test:summary', ({ counts }) => {
  if (!counts.tests || counts.skipped || counts.todo) {
    console.error('Expected a non-empty suite without skipped or pending tests.')
    process.exitCode = 1
  }
})
results.compose(spec).pipe(process.stdout)
