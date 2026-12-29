import { useState } from 'react'
import { exchange, reloadRows, stageSettings } from './api.ts'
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
        downloadJson(
          new Blob(
            [
              JSON.stringify({
                board,
                stages,
                versions,
                letters,
                career,
                watches,
                imports,
                ranking,
              }),
            ],
            {
              type: 'application/json',
            },
          ),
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
