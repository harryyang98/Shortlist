import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { lstat, readFile, readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export async function verifyBackup(directory, names) {
  if (
    !directory ||
    names.length < 2 ||
    new Set(names).size !== names.length ||
    !names.every((n) => /^[a-z0-9_]{1,63}$/.test(n))
  )
    throw Error('Specify the hub and all member database names.')
  const expected = new Set(names.map((n) => n + '.dump'))
  const files = await readdir(directory)
  if (files.some((f) => !expected.has(f) && f !== 'SHA256SUMS'))
    throw Error('Unexpected backup file')
  const manifest = join(directory, 'SHA256SUMS')
  const meta = await lstat(manifest)
  if (!meta.isFile() || meta.size > 1048576) throw Error('Invalid manifest')
  for (const line of (await readFile(manifest, 'utf8')).trimEnd().split(/\r?\n/)) {
    const match = /^([a-f0-9]{64})  ([a-z0-9_]+[.]dump)$/.exec(line)
    if (!match || !expected.delete(match[2])) throw Error('Unexpected or duplicate manifest entry')
    const file = join(directory, match[2])
    const stat = await lstat(file)
    if (!stat.isFile() || !stat.size) throw Error('Expected nonempty archive')
    const hash = createHash('sha256')
    for await (const chunk of createReadStream(file)) hash.update(chunk)
    if (hash.digest('hex') !== match[1]) throw Error('Archive checksum mismatch')
  }
  if (expected.size) throw Error('Missing required archive')
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await verifyBackup(process.argv[2], process.argv.slice(3))
  console.log('Expected backup set and checksums verified.')
}
