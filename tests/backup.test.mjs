import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { verifyBackup } from '../ops/verify-backup.mjs'
test('backup verification requires the exact inventory, safe names and intact bytes', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'shortlist-check-'))
  t.after(() => rm(dir, { recursive: true, force: true }))
  const names = ['hub', 'member']
  const hash = createHash('sha256').update('test').digest('hex')
  const manifest = names.map((n) => hash + '  ' + n + '.dump').join('\n')
  const put = (file, data) => writeFile(join(dir, file), data)
  for (const name of names) await put(name + '.dump', 'test')
  await put('SHA256SUMS', manifest)
  await verifyBackup(dir, names)
  await assert.rejects(verifyBackup(dir, [...names, 'missing']), /Missing/)
  await put('SHA256SUMS', manifest.replace('hub.dump', '../hub.dump'))
  await assert.rejects(verifyBackup(dir, names), /Unexpected/)
  await put('SHA256SUMS', manifest)
  await put('member.dump', 'bad')
  await assert.rejects(verifyBackup(dir, names), /checksum/)
})
