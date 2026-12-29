import { useEffect, useState } from 'react'
import { useCareer } from './Career.tsx'
import { compose, conflicts } from './drafting.ts'
import type { ApplicationRow } from './rules.ts'
export function DraftAssistant({
  items,
  letter,
  body,
  apply,
}: {
  items: ApplicationRow[]
  letter: boolean
  body: string
  apply: (text: string, row: ApplicationRow) => void
}) {
  const { data, busy } = useCareer()
  const [id, choose] = useState('')
  const [consent, allow] = useState(false)
  const [preview, set] = useState<string | null>(null)
  const [approved, approve] = useState(false)
  const row = items.find((r) => r.id === id)
  const warnings =
    letter && preview && row
      ? conflicts(
          preview,
          row.job,
          items.map((x) => x.job),
        )
      : []
  useEffect(() => approve(false), [preview, id])
  useEffect(() => {
    allow(false)
    set(null)
  }, [body, row?.version, data.profile?.revision])
  return (
    <details className="draft-assistant">
      <summary>{body.trim() ? 'Tailor current document' : 'Generate a draft'}</summary>
      <p>
        Local templates only. Review every claim and remove duplicate introductions or outdated
        details. No text is sent to an AI provider.
      </p>
      <label>
        Target application
        <select
          value={id}
          onChange={(e) => {
            choose(e.target.value)
            allow(false)
            set(null)
          }}
        >
          <option value="">Choose a role</option>
          {items.map((r) => (
            <option key={r.id} value={r.id}>
              {r.job.role} · {r.job.company}
            </option>
          ))}
        </select>
      </label>
      <label>
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => {
            allow(e.target.checked)
            set(null)
          }}
        />{' '}
        Use my profile, this posting and the current document for this preview
      </label>
      <button
        disabled={busy || !row || !consent || preview !== null}
        onClick={() => {
          if (row && consent) set(compose(data.profile?.values ?? {}, row.job, letter, body))
        }}
      >
        Create preview
      </button>
      {preview === '' && (
        <p>Add skills or experience in Profile, or enter existing document text first.</p>
      )}
      {preview !== null && (
        <>
          <label>
            Editable preview
            <textarea value={preview} onChange={(e) => set(e.target.value)} />
          </label>
          {body && (
            <details>
              <summary>Compare original</summary>
              <p className="copy">{body}</p>
            </details>
          )}
          {warnings.length > 0 && (
            <div role="alert">
              <p>
                Review possible conflicts for {row?.job.company} · {row?.job.role}
              </p>
              <ul>
                {warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
              <label>
                <input
                  type="checkbox"
                  checked={approved}
                  onChange={(e) => approve(e.target.checked)}
                />{' '}
                I verified these references belong in this letter
              </label>
            </div>
          )}
          {preview.length > 50000 && <p>Shorten to 50,000 characters before applying.</p>}
          <button
            disabled={
              (!approved && warnings.length > 0) ||
              !row ||
              !preview.trim() ||
              preview.length > 50000
            }
            onClick={() => {
              if (row && consent) {
                apply(preview, row)
                set(null)
                allow(false)
              }
            }}
          >
            Use preview in editor
          </button>
          <button
            onClick={() => {
              set(null)
              allow(false)
            }}
          >
            Discard preview
          </button>
          <p>
            Applying replaces the unsaved editor text. Saved versions remain unchanged until you
            explicitly save a new version.
          </p>
        </>
      )}
    </details>
  )
}
