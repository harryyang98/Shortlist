import { archiveBoard, digest, verifyArchive } from './archive.ts'
import { useState } from 'react'
import { desktop, exchange, reloadRows, stageSettings } from './api.ts'
import { downloadJson } from './download.ts'

export function Account({ busy }: { busy: boolean }) {
  const [confirm, set] = useState('')
  const [status, say] = useState('')
  const [running, lock] = useState(false)
  async function act(remove: boolean) {
    if (running || busy) return
    lock(true)
    say('')
    try {
      if (remove) {
        if (confirm !== 'DELETE') return
        await exchange('/api/account', {
          method: 'DELETE',
          headers: { 'X-Confirm-Delete': 'DELETE' },
        })
        location.reload()
      } else {
        const board = await reloadRows()
        const { stages } = await stageSettings()
        const { bytes } = await exchange('/api/v1/resumes')
        const { versions } = JSON.parse(new TextDecoder().decode(bytes))
        const { versions: letters } = JSON.parse(
          new TextDecoder().decode((await exchange('/api/v1/letters')).bytes),
        )
        const career = JSON.parse(
          new TextDecoder().decode((await exchange('/api/v1/career')).bytes),
        )
        const discovery = await exchange('/api/v1/discovery')
        const { watches, jobs, ranking } = JSON.parse(new TextDecoder().decode(discovery.bytes))
        const imports = jobs.filter((item: { manualId?: string }) => item.manualId)
        const saved = {
          ...(await archiveBoard(board, async (path) =>
            JSON.parse(new TextDecoder().decode((await exchange(path)).bytes)),
          )),
          stages,
          versions,
          letters,
          career,
          watches,
          imports,
          ranking,
        }
        if ((await reloadRows()).revision !== board.revision)
          throw Error('Board changed. Retry the export.')
        const checksum = await digest(saved)
        downloadJson(
          new Blob([JSON.stringify({ ...saved, checksum })], {
            type: 'application/json',
          }),
          'shortlist-private.json',
        )
        say('Export contains personal data in plain text. Store it securely.')
      }
    } catch (e) {
      say((e as Error).message)
    } finally {
      lock(false)
    }
  }
  return (
    <details className="insights">
      <summary>Private account</summary>
      <p>
        Plain text archive includes historical submission copies. Store securely. Keep a separate
        database backup.
      </p>
      <label>
        Verify archive locally
        <input
          type="file"
          accept=".json"
          onChange={async (e) => {
            const f = e.target.files?.[0]
            if (!f) return
            try {
              const archive = await verifyArchive(await f.text())
              say(
                'Verified ' +
                  archive.board.items.length +
                  ' applications and ' +
                  archive.copies.length +
                  ' copies. No data changed.',
              )
            } catch {
              say('Invalid or incomplete archive.')
            }
          }}
        />
      </label>
      {desktop ? (
        <p>
          Only your Windows account can open this board. Use Shortlist → Back up and exit to make a
          local recovery copy.
        </p>
      ) : (
        <p>Access lasts until you refresh or sign out. Use your private key to return.</p>
      )}
      <button disabled={busy || running} onClick={() => act(false)}>
        Export account data
      </button>{' '}
      {!desktop && (
        <>
          <button disabled={busy || running} onClick={() => location.reload()}>
            Sign out
          </button>
          <details>
            <summary>Delete account</summary>
            <p>
              This permanently removes all applications, interviews resumes, watchlists and imports
              from the live database. Your key will stop working.
            </p>
            <label>
              Type DELETE to confirm{' '}
              <input autoComplete="off" value={confirm} onChange={(e) => set(e.target.value)} />
            </label>
            <button disabled={busy || running || confirm !== 'DELETE'} onClick={() => act(true)}>
              Permanently delete account
            </button>
          </details>
        </>
      )}
      <p role="status">{status}</p>
    </details>
  )
}
