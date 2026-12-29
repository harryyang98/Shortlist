import { createHash, randomBytes } from 'node:crypto'
import { readFileSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const token = () => randomBytes(32).toString('hex')
function validate(names) {
  if (
    !names.length ||
    names.length > 20 ||
    new Set(names).size !== names.length ||
    names.some((n) => typeof n !== 'string' || !/^[a-z0-9_]{1,20}$/.test(n))
  )
    throw Error('Use 1–20 unique permanent IDs.')
}
export function memberSet(names) {
  validate(names)
  return Object.fromEntries(names.map((n) => [n, token()]))
}

export function digests(keys) {
  return Object.fromEntries(
    Object.entries(keys).map(([id, k]) => [id, createHash('sha256').update(k).digest('hex')]),
  )
}

function run([action, path, ...ids]) {
  const write = (file, text) =>
    writeFileSync(join(path, file), text + '\n', { flag: 'wx', mode: 0o600 })
  if (action === 'init') {
    const keys = memberSet(ids)
    write('admin', token())
    write('database', token())
    write('members.json', JSON.stringify(digests(keys)))
    for (const [id, key] of Object.entries(keys)) write('invite-' + id, key)
    write('project', 'shortlist-' + randomBytes(8).toString('hex'))
    return
  }
  const members = JSON.parse(readFileSync(join(path, 'members.json'), 'utf8'))
  const names = Object.keys(members)
  validate(names)
  if (
    Object.values(members).some((v) => typeof v !== 'string' || !/^[a-f0-9]{64}$/.test(v)) ||
    new Set(Object.values(members)).size !== names.length
  )
    throw Error('Invalid server digests')
  if (action === 'list') console.log(names.sort().join('\n'))
  else if (action === 'rotate' && ids.length === 1 && names.includes(ids[0])) {
    const key = token()
    write('invite-' + ids[0], key)
    Object.assign(members, digests({ [ids[0]]: key }))
    write('members.next', JSON.stringify(members))
    renameSync(join(path, 'members.next'), join(path, 'members.json'))
  } else throw Error('Unknown action or member')
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  run(process.argv.slice(2))
