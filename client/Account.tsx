import { archiveBoard, digest, verifyArchive } from './archive.ts'
import { useLayoutEffect, useRef, useState } from 'react'
import { desktop, exchange, reloadRows, stageSettings } from './api.ts'
import { downloadJson } from './download.ts'

export function Account({ busy }: { busy: boolean }) {
  const [confirm, set] = useState('')
  const [status, say] = useState('')
  const [running, lock] = useState(false)
  const [tool, choose] = useState<'export' | 'verify'>()
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    if (!desktop) return
    function open(event: Event) {
      const command = (event as CustomEvent).detail
      if (command !== 'export' && command !== 'verify') return
      if (running || busy || document.querySelector('dialog[open]')) return
      event.preventDefault()
      say('')
      choose(command)
    }
    window.addEventListener('shortlist:archive', open)
    return () => window.removeEventListener('shortlist:archive', open)
  }, [running, busy])
  useLayoutEffect(() => {
    if (tool) dialog.current?.showModal()
  }, [tool])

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
  if (desktop && !tool) return null
  const verify = (
    <label>
      Verify archive locally
      <input
        type="file"
        accept=".json"
        disabled={running}
        onChange={async (e) => {
          const f = e.target.files?.[0]
          if (!f) return
          e.target.value = ''
          lock(true)
          say('Checking archive…')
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
          } finally {
            lock(false)
          }
        }}
      />
    </label>
  )
  if (desktop)
    return (
      <dialog
        ref={dialog}
        aria-labelledby="archive-heading"
        onClose={() => choose(undefined)}
        onCancel={(e) => {
          if (running) e.preventDefault()
        }}
      >
        <h2 id="archive-heading">{tool === 'export' ? 'Export data' : 'Verify archive'}</h2>
        {tool === 'export' ? (
          <>
            <p>
              This JSON file contains personal data in plain text, including résumés and past
              submissions. Store it securely.
            </p>
            <p>For a restorable snapshot, use Shortlist → Back up and exit.</p>
            <button className="primary" disabled={busy || running} onClick={() => act(false)}>
              {running ? 'Preparing…' : 'Export JSON'}
            </button>
          </>
        ) : (
          <>
            <p>
              Choose a Shortlist JSON export to check its checksum and submission copies. Your board
              stays unchanged.
            </p>
            {verify}
          </>
        )}
        <p role="status">{status}</p>
        <button disabled={running} onClick={() => dialog.current?.close()}>
          Close
        </button>
      </dialog>
    )
  return (
    <details className="insights">
      <summary>Private account</summary>
      <p>
        Plain text archive includes historical submission copies. Store securely. Keep a separate
        database backup.
      </p>
      {verify}
      <p>Access lasts until you refresh or sign out. Use your private key to return.</p>
      <button disabled={busy || running} onClick={() => act(false)}>
        Export account data
      </button>{' '}
      <button disabled={busy || running} onClick={() => location.reload()}>
        Sign out
      </button>
      <details>
        <summary>Delete account</summary>
        <p>
          This permanently removes all applications, interviews resumes, watchlists and imports from
          the live database. Your key will stop working.
        </p>
        <label>
          Type DELETE to confirm{' '}
          <input autoComplete="off" value={confirm} onChange={(e) => set(e.target.value)} />
        </label>
        <button disabled={busy || running || confirm !== 'DELETE'} onClick={() => act(true)}>
          Permanently delete account
        </button>
      </details>
      <p role="status">{status}</p>
    </details>
  )
}
