import type { Board } from './rules.ts'
export async function digest(value: unknown) {
  const hash = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(JSON.stringify(value)),
  )
  return Array.from(new Uint8Array(hash), (x) => x.toString(16).padStart(2, '0')).join('')
}
export async function archiveBoard(board: Board, load: (path: string) => Promise<unknown>) {
  const copies = []
  for (const row of board.items ?? [])
    for (const p of row.packets ?? []) {
      const body = await load('/api/v1/applications/' + row.id + '/packets/' + p.version)
      copies.push({ applicationId: row.id, version: p.version, body })
    }
  return { format: 'shortlist/1', board, copies }
}
export async function verifyArchive(text: string) {
  const { checksum, ...data } = JSON.parse(text)
  if (data.format !== 'shortlist/1' || checksum !== (await digest(data)))
    throw Error('Invalid or incomplete archive.')
  const expected = new Set(
    data.board.items.flatMap((r: { id: string; packets: { version: number }[] }) =>
      r.packets.map((p) => r.id + '/' + p.version),
    ),
  )
  for (const c of data.copies)
    if (!c.body || !expected.delete(c.applicationId + '/' + c.version))
      throw Error('Unexpected copy.')
  if (expected.size) throw Error('Missing submission copies.')
  return data
}
