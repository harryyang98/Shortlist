import { boardFromUrl } from './network.ts'
import { useState, type FormEvent } from 'react'
import { desktop, exchange } from './api.ts'
import type { Feed } from './discovery.ts'

export async function changeDiscovery(path: string, method: string, body?: unknown) {
  await exchange('/api/v1/discovery/' + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export function Watchlist({ data, refresh }: { data: Feed; refresh: () => void }) {
  const [busy, lock] = useState(false)
  const [notice, say] = useState('')
  const [error, warn] = useState('')
  async function act(path: string, body?: unknown, form?: HTMLFormElement) {
    if (busy) return
    lock(true)
    warn('')
    say('')
    try {
      await changeDiscovery(path, body ? 'POST' : 'DELETE', body)
      form?.reset()
      say(
        !body
          ? 'Removed from discovery. Saved applications are unchanged.'
          : path === 'watches'
            ? 'Following board. First sync is queued.'
            : 'Added to discovery. Review before saving.',
      )
      refresh()
    } catch (e) {
      warn((e as Error).message)
    } finally {
      lock(false)
    }
  }
  function submit(event: FormEvent<HTMLFormElement>, path: string) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = Object.fromEntries(new FormData(form))
    if (path === 'leads' && !String(fields.url).trim() && !String(fields.description).trim()) {
      warn('Paste a posting link or description.')
      return
    }
    void act(
      path,
      path === 'watches' ? { ...fields, permitted: fields.permitted === 'on' } : fields,
      form,
    )
  }
  return (
    <div className="watchlist">
      <details>
        <summary>Company watchlist · {data.watches?.length ?? 0}</summary>
        <p>
          Follow up to 30 permitted public boards. Enter the board identifier from the employer’s
          careers link. Sync runs every six hours.
        </p>
        {data.watches?.map((w) => (
          <div className="watch" key={w.id}>
            <span>
              {w.company} · {w.source}
            </span>
            <button disabled={busy} onClick={() => act('watches/' + w.id)}>
              Unfollow {w.company}
            </button>
          </div>
        ))}
        <form onSubmit={(e) => submit(e, 'watches')}>
          <fieldset disabled={busy}>
            <label>
              Autofill from a public board URL (optional)
              <input
                type="url"
                placeholder="https://jobs.lever.co/example"
                onChange={(e) => {
                  const input = e.currentTarget
                  const board = boardFromUrl(input.value.trim())
                  input.setCustomValidity(
                    input.value && !board
                      ? 'Use a supported HTTPS board URL or clear this field and enter the identifier below.'
                      : '',
                  )
                  if (board && input.form) {
                    const form = input.form
                    ;(form.elements.namedItem('provider') as HTMLSelectElement).value =
                      board.provider
                    ;(form.elements.namedItem('board') as HTMLInputElement).value = board.board
                  }
                }}
              />
            </label>
            <div className="options">
              <label>
                Employer name
                <input name="company" maxLength={120} required />
              </label>
              <label>
                Board platform
                <select name="provider">
                  <option>Greenhouse</option>
                  <option>Lever</option>
                  <option>Lever EU</option>
                  <option>Ashby</option>
                </select>
              </label>
              <label>
                Board identifier
                <input
                  name="board"
                  placeholder="example from jobs.lever.co/example"
                  required
                  pattern="[A-Za-z0-9][A-Za-z0-9_\-]{0,79}"
                  maxLength={80}
                />
              </label>
            </div>
            <label>
              <input name="permitted" type="checkbox" required /> I have permission to sync this
              public board.
            </label>
            <button type="submit">Follow company</button>
          </fieldset>
        </form>
      </details>
      <details>
        <summary>Import from LinkedIn or Indeed</summary>
        <p>
          Paste the job link or text you can share. Shortlist never opens the link or submits an
          application. Use a LinkedIn /jobs/view/ link or an Indeed URL with a jk parameter.
        </p>
        <form onSubmit={(e) => submit(e, 'leads')}>
          <fieldset disabled={busy}>
            <div className="options">
              <label>
                Source platform
                <select name="platform">
                  <option>LinkedIn</option>
                  <option>Indeed</option>
                </select>
              </label>
              <label>
                Hiring company
                <input name="company" required maxLength={120} />
              </label>
              <label>
                Position title
                <input name="role" required maxLength={160} />
              </label>
              <label>
                Job location
                <input name="location" maxLength={240} />
              </label>
            </div>
            <label>
              Job link
              <input type="url" name="url" maxLength={4096} />
            </label>
            <label>
              Posting description
              <textarea name="description" rows={4} maxLength={20000} />
            </label>
            <button type="submit">Import to discovery</button>
          </fieldset>
        </form>
        {data.jobs
          .filter((j) => j.manualId)
          .map((j) => (
            <div key={j.manualId} className="watch">
              <span>
                {j.source} · {j.opening.company} · {j.opening.role}
              </span>
              <button disabled={busy} onClick={() => act('leads/' + j.manualId)}>
                Remove import
              </button>
            </div>
          ))}
      </details>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {!desktop && (
        <button disabled={busy} onClick={refresh}>
          Refresh results
        </button>
      )}
    </div>
  )
}
