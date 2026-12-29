import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

// No archive paths or arbitrary hosts. All binary data stays in the test process.
const project = process.env.COMPOSE_PROJECT_NAME
if (!/^shortlist-tests(?:-\d+-\d+)?$/.test(project))
  throw Error('Set COMPOSE_PROJECT_NAME to the isolated shortlist-tests project.')

function compose(args, input) {
  const result = spawnSync(
    'docker',
    ['compose', '-f', 'compose.test.yaml', '-p', project, '--profile', 'rehearsal', ...args],
    {
      input,
      timeout: 120000,
      maxBuffer: 8 * 1024 * 1024,
    },
  )
  if (result.error) throw result.error
  if (result.status !== 0)
    throw Error('Compose ' + args[0] + ' failed. ' + result.stderr.toString())
  return result.stdout
}

const database = ['-U', 'shortlist', '-d', 'shortlist_test']
function query(service, sql) {
  return compose(
    ['exec', '-T', service, 'psql', '-XqAt', '-v', 'ON_ERROR_STOP=1', ...database],
    sql,
  )
    .toString()
    .trim()
}

const target = 'restore-db'
const manifest = readFileSync(new URL('./manifest.sql', import.meta.url), 'utf8')
const before = query('db', manifest)
const source = JSON.parse(before)
if (
  !source.snapshots?.length ||
  !source.applications?.length ||
  !source.migrations?.length ||
  source.events?.length !== source.applications.length ||
  !source.constraints?.length
)
  throw Error('Run the seed and verify rehearsal before taking a backup.')

const archive = compose([
  'exec',
  '-T',
  'db',
  'pg_dump',
  ...database,
  '--format=custom',
  '--schema=rehearsal',
])
compose(['up', '-d', '--wait', '--no-deps', target])
const cluster = 'SELECT system_identifier FROM pg_control_system();'
const sourceId = query('db', cluster)
const targetId = query(target, cluster)
if (!sourceId || !targetId || sourceId === targetId)
  throw Error('Expected two independent PostgreSQL clusters.')
function checkEmpty() {
  if (query(target, "SELECT to_regnamespace('rehearsal') IS NULL;") !== 't')
    throw Error('Restore requires an empty destination. Recreate the disposable stack.')
}
function restore(bytes) {
  compose(
    ['exec', '-T', target, 'pg_restore', ...database, '--single-transaction', '--exit-on-error'],
    bytes,
  )
}
checkEmpty()
let rejected = false
try {
  restore(archive.subarray(0, Math.floor(archive.length * 0.9)))
} catch (error) {
  if (!error.message.includes('pg_restore: error:')) throw error
  rejected = true
}
if (!rejected) throw Error('A truncated archive was accepted.')
checkEmpty()
console.log('Rejected truncated backup without leaving partial schema.')

restore(archive)
function compare(service) {
  if (query(service, manifest) !== before) throw Error('Backup mismatch on ' + service)
}
compare(target)
// A count-only comparison would miss a changed event. Roll back this probe before replay.
const changed = query(
  target,
  `BEGIN;
  UPDATE rehearsal.stage_events SET recorded_at = recorded_at + interval '1 second';
  ${manifest}
  ROLLBACK;`,
)
if (changed === before) throw Error('The manifest missed an event timestamp change.')
compare(target)
compose(['run', '--rm', '--no-deps', '-T', 'migration', 'dotnet', 'Rehearsal.dll', 'replay'])
compare(target)
compare('db')
console.log(
  'Isolated restore and replay preserved the ledger, snapshots, applications, events and constraints.',
)
