import { PrintDocument } from './PrintDocument.tsx'
import { DraftAssistant } from './DraftAssistant.tsx'
import { useEffect, useState } from 'react'
import { exchange } from './api.ts'
import { downloadJson } from './download.ts'
import type { ApplicationRow } from './rules.ts'

type Props = {
  active: boolean
  demo: boolean
  items: ApplicationRow[]
  revision: number
  changed: () => void
}
type Version = {
  id: string
  name: string
  body: string
  version: number
  applicationId?: string | null
}
const empty: Version = { id: '', name: '', body: '', version: 0, applicationId: null }
export function Documents(props: Props) {
  const [letter, choose] = useState(false)
  return (
    <article className="documents" hidden={!props.active}>
      <h2>Document library</h2>
      <p>
        {props.demo ? 'Temporary examples only. ' : ''}Save reviewed text as a new version. Use the
        same name to group revisions.
      </p>
      <div className="controls">
        {['Resumes', 'Cover letters'].map((name, i) => (
          <button key={name} aria-pressed={letter === !!i} onClick={() => choose(!!i)}>
            {name}
          </button>
        ))}
      </div>
      <Library {...props} active={props.active && !letter} letter={false} />
      <Library {...props} active={props.active && letter} letter />
    </article>
  )
}
function Library({ active, demo, items, revision, changed, letter }: Props & { letter: boolean }) {
  const path = letter ? '/api/v1/letters' : '/api/v1/resumes'
  const [versions, list] = useState<Version[]>([])
  const [draft, edit] = useState(empty)
  const [busy, lock] = useState(false)
  const [status, say] = useState('')
  const [error, warn] = useState('')
  const [retry, refresh] = useState(0)
  const [ready, loaded] = useState(demo)
  const [base, remember] = useState(empty)
  const original = versions.find((v) => v.id === draft.id) ?? empty
  const dirty =
    draft.name !== base.name ||
    draft.body !== base.body ||
    draft.applicationId !== (base.applicationId ?? null)
  useEffect(() => {
    if (!active || demo) return
    let current = true
    loaded(false)
    warn('')
    exchange(path)
      .then(({ bytes }) => {
        if (current) {
          list(JSON.parse(new TextDecoder().decode(bytes)).versions)
          loaded(true)
        }
      })
      .catch((e) => {
        if (current) warn(e.message)
      })
    return () => {
      current = false
    }
  }, [active, demo, path, revision, retry])
  useEffect(() => {
    if (!ready || !active) return
    if (draft.id && original === empty) {
      remember(empty)
      if (dirty) {
        edit({ ...draft, id: '', version: 0 })
        warn('Source deleted. Unsaved edits kept as a new draft.')
        return
      }
      edit(empty)
      say('This version is no longer available.')
    } else if (draft.applicationId && !items.some((row) => row.id === draft.applicationId)) {
      edit({ ...draft, applicationId: null })
    }
  }, [ready, active, draft, original, items])
  useEffect(() => {
    if (!dirty) return
    function guard(e: BeforeUnloadEvent) {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [dirty])
  if (!active) return null
  function select(v: Version) {
    if (dirty && !window.confirm('Discard unsaved document changes?')) return
    remember(v)
    edit({ ...v, applicationId: v.applicationId ?? null })
    say('')
    warn('')
  }
  async function save(remove: boolean) {
    if (busy || !ready) return
    if (remove && !window.confirm('Delete this saved version permanently?')) return
    lock(true)
    say('')
    warn('')
    try {
      if (remove) {
        if (!demo) await exchange(path + '/' + draft.id, { method: 'DELETE' })
        list(versions.filter((v) => v.id !== draft.id))
        remember(empty)
        edit(empty)
        say('Version deleted.')
      } else {
        const name = draft.name.trim()
        if (!name || !draft.body.trim()) throw Error('Enter a name and document text.')
        if (versions.length >= 50) throw Error('Remove an unused version before adding another.')
        const payload = {
          name,
          body: draft.body,
          ...(letter ? { applicationId: draft.applicationId } : {}),
        }
        const id = demo
          ? crypto.randomUUID()
          : JSON.parse(
              new TextDecoder().decode(
                (
                  await exchange(path, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload),
                  })
                ).bytes,
              ),
            ).id
        const next = {
          ...draft,
          id,
          name,
          version:
            1 + Math.max(0, ...versions.filter((v) => v.name === name).map((v) => v.version)),
        }
        list([next, ...versions])
        remember(next)
        edit(next)
        say('Version saved.')
      }
      if (!demo) {
        if (letter) refresh((n) => n + 1)
        else changed()
      }
    } catch (e) {
      warn((e as Error).message)
    } finally {
      lock(false)
    }
  }
  return (
    <>
      {error && (
        <p role="alert">
          {error} <button onClick={() => refresh((n) => n + 1)}>Reload library</button>
        </p>
      )}
      {!ready && !error && <p>Loading library…</p>}
      <fieldset disabled={busy || !ready}>
        <label>
          Saved versions
          <select
            value={draft.id}
            onChange={(e) => select(versions.find((v) => v.id === e.target.value) ?? empty)}
          >
            <option value="">New document</option>
            {versions.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name} · v{v.version}
              </option>
            ))}
          </select>
        </label>
        <label>
          Document name
          <input
            maxLength={80}
            value={draft.name}
            onChange={(e) => edit({ ...draft, name: e.target.value })}
          />
        </label>
        {letter ? (
          <label>
            Related application
            <select
              value={draft.applicationId ?? ''}
              onChange={(e) => edit({ ...draft, applicationId: e.target.value || null })}
            >
              <option value="">Unlinked</option>
              {items.map((r) => (
                <option value={r.id} key={r.id}>
                  {r.job.company} · {r.job.role}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p>
            Link a saved resume or import a PDF or DOCX from application details on your personal
            board.
          </p>
        )}
        <DraftAssistant
          key={JSON.stringify([draft.id, draft.applicationId, revision])}
          items={items}
          letter={letter}
          body={draft.body}
          apply={(body, row) =>
            edit({
              ...draft,
              body,
              name: draft.name || row.job.role.slice(0, 80),
              applicationId: letter ? row.id : null,
            })
          }
        />
        <label>
          Document text
          <textarea
            maxLength={50000}
            value={draft.body}
            onChange={(e) => edit({ ...draft, body: e.target.value })}
          />
        </label>
        <PrintDocument versions={versions} draft={draft} letter={letter} />
        <div className="controls">
          <button className="primary" disabled={!dirty} onClick={() => save(false)}>
            Save new version
          </button>
          <button onClick={() => select(empty)}>New document</button>
          <button
            disabled={!draft.body}
            onClick={() =>
              downloadJson(
                new Blob([draft.body], { type: 'text/plain' }),
                letter ? 'cover-letter.txt' : 'resume.txt',
              )
            }
          >
            Download text
          </button>
          {original.id && !dirty && (
            <button className="alert" onClick={() => save(true)}>
              Delete version
            </button>
          )}
        </div>
      </fieldset>
      <p role="status">{dirty ? 'Unsaved changes' : status}</p>
    </>
  )
}
