import {
  ArrowLeft,
  FileText,
  FilePlus2,
  Upload,
  Download,
  Trash2,
  ChevronRight,
  PencilLine,
  Eye,
  WandSparkles,
} from 'lucide-react'
import { useRoute } from './Pages.tsx'
import { useCareer } from './Career.tsx'
import { useDraftGuard } from './useDraftGuard.ts'
import { hits } from './rules.ts'
import { readDocument } from './readDocument.ts'
import { PrintDocument, defaultFormat } from './PrintDocument.tsx'
import { DraftAssistant } from './DraftAssistant.tsx'
import { useEffect, useState } from 'react'
import { exchange } from './api.ts'
import { downloadJson } from './download.ts'
import type { ApplicationRow } from './rules.ts'

type Props = {
  preparing: string
  active: boolean
  demo: boolean
  items: ApplicationRow[]
  revision: number
  changed: () => void
}
export type Version = {
  id: string
  name: string
  body: string
  version: number
  applicationId?: string | null
}
const empty: Version = { id: '', name: '', body: '', version: 0, applicationId: null }
export function Documents(props: Props) {
  const [, kind, id] = useRoute().split('/')
  const { resumes } = useCareer()
  const letter = kind === 'letters'
  return (
    <section className="documents" hidden={!props.active}>
      {!id && (
        <div className="controls">
          <button aria-pressed={!letter} onClick={() => (location.hash = 'documents')}>
            Resumes
          </button>
          <button aria-pressed={letter} onClick={() => (location.hash = 'documents/letters')}>
            Cover letters
          </button>
        </div>
      )}
      <Library
        {...props}
        resumes={resumes}
        letter={false}
        loadResumes={props.active}
        active={props.active && !letter}
        id={id}
      />
      <Library {...props} resumes={resumes} letter active={props.active && letter} id={id} />
    </section>
  )
}
function Library({
  preparing,
  active,
  resumes,
  loadResumes,
  demo,
  items,
  revision,
  changed,
  letter,
  id,
}: Props & {
  letter: boolean
  loadResumes?: boolean
  resumes: [Version[], (items: Version[]) => void]
  id?: string
}) {
  const root = letter ? '#documents/letters' : '#documents'
  const href = (key: string) => (letter ? root : root + '/resumes') + '/' + key
  const type = letter ? 'cover letter' : 'resume'
  const path = letter ? '/api/v1/letters' : '/api/v1/resumes'
  const letters = useState<Version[]>([])
  const [versions, list] = letter ? letters : resumes
  const [drafts, setDrafts] = useState<Record<string, Version>>({})
  const [settings, changeFormat] = useState(defaultFormat)
  const [mode, setMode] = useState<'read' | 'edit' | 'tailor'>('read')
  const [query, search] = useState('')

  const [busy, lock] = useState(false)
  const [status, say] = useState('')
  const [error, warn] = useState('')
  const [retry, refresh] = useState(0)
  const [ready, loaded] = useState(demo)
  const original = versions.find((v) => v.id === id) ?? empty
  const key = id ?? 'new'
  const draft = Object.hasOwn(drafts, key) ? drafts[key] : original
  const dirty = Object.hasOwn(drafts, key)
  useDraftGuard(Object.keys(drafts).length > 0)
  function edit(v: Version) {
    setDrafts((prev) => {
      const next = { ...prev }
      if (
        v.name === original.name &&
        v.body === original.body &&
        (v.applicationId ?? null) === (original.applicationId ?? null)
      )
        delete next[key]
      else next[key] = v
      return next
    })
  }
  useEffect(() => {
    setMode(id === 'new' && !drafts.new?.body ? 'edit' : 'read')
  }, [id, active])
  useEffect(() => {
    if ((!active && !loadResumes) || demo) return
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
  }, [active, loadResumes, demo, path, revision, retry])
  if (!active) return null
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
        edit(original)
        say('Version deleted.')
      } else {
        const name = draft.name.trim()
        if (!name || !draft.body.trim()) throw Error('Enter a name and document text.')
        if (versions.length >= 50) throw Error('Remove an unused version before adding another.')
        const payload = {
          name,
          body: draft.body,
          ...(letter
            ? {
                applicationId: items.some((r) => r.id === draft.applicationId)
                  ? draft.applicationId
                  : null,
              }
            : {}),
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
          ...payload,
          id,
          version:
            1 + Math.max(0, ...versions.filter((v) => v.name === name).map((v) => v.version)),
        }
        list([next, ...versions])
        edit(original)
        say('Version saved.')
      }
      search('')
      if (location.hash === href(key)) location.hash = root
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
  const filtered = versions.filter(
    (v) =>
      !Object.hasOwn(drafts, v.id) && v.name.toLowerCase().includes(query.toLowerCase().trim()),
  )
  const words = draft.body.trim().split(/\s+/).filter(Boolean).length
  const missing = id && id !== 'new' && !original.id && !dirty
  const tags = hits(draft.body)
  return (
    <>
      {id && (
        <a className="back-link" href={root}>
          <ArrowLeft />
          Back to {type}s
        </a>
      )}
      {status && <p role="status">{status}</p>}
      {error && (
        <p role="alert">
          {error} <button onClick={() => refresh((n) => n + 1)}>Reload library</button>
        </p>
      )}
      {!ready && !error && <p>Loading library…</p>}
      {ready && !id && (
        <article className="doc-library">
          <header>
            <h2>
              {letter ? 'Cover letters' : 'Resumes'} <small>{versions.length}</small>
            </h2>
            <div className="library-tools">
              <label className="upload-button">
                <Upload />
                Import {type}
                <input
                  type="file"
                  disabled={busy}
                  accept=".pdf,.docx,.txt"
                  onChange={async (e) => {
                    const file = e.target.files?.[0]
                    e.target.value = ''
                    if (!file || (drafts.new && !confirm('Replace the unsaved new document?')))
                      return
                    lock(true)
                    warn('')
                    say('Reading document…')
                    try {
                      const body = await readDocument(file)
                      edit({ ...empty, name: file.name.replace(/\.[^.]+$/, '').slice(0, 80), body })
                      say('Imported as editable text. Check the formatting before saving.')
                      if (
                        !location.hash.split('/')[2] &&
                        location.hash.startsWith(root) &&
                        letter === location.hash.startsWith('#documents/letters')
                      )
                        location.hash = href('new')
                    } catch (err) {
                      warn((err as Error).message)
                      say('')
                    } finally {
                      lock(false)
                    }
                  }}
                />
              </label>
              <button
                className="primary"
                disabled={busy}
                onClick={() => {
                  if (drafts.new && !confirm('Discard your new draft and start over?')) return
                  edit(empty)
                  say('')
                  location.hash = href('new')
                }}
              >
                <FilePlus2 />
                New {type}
              </button>
            </div>
          </header>
          <p>PDF, DOCX or TXT up to 3 MiB · Imports text only</p>
          {Object.entries(drafts).map(([key, d]) => (
            <a className="doc-row unsaved" key={key} href={href(key)}>
              <PencilLine />
              <span>
                <b>{d.name || 'Untitled ' + type}</b>
                <small>
                  {d.version ? 'Version ' + d.version + ' · ' : ''}Unsaved draft · Continue editing
                </small>
              </span>
              <ChevronRight />
            </a>
          ))}
          {!versions.length && !Object.keys(drafts).length && (
            <div className="empty-library">
              <FileText />
              <h3>No {type}s yet</h3>
              <p>Import a file or start a new {type}. Every save creates a separate version.</p>
            </div>
          )}
          {!!versions.length && (
            <>
              <input
                type="search"
                aria-label="Find document"
                placeholder="Filter by document name"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              {!filtered.length && query && <p>No matching documents.</p>}
              {filtered.map((v) => {
                const job = items.find((r) => r.id === v.applicationId)?.job
                return (
                  <a className="doc-row" key={v.id} href={href(v.id)} onClick={() => say('')}>
                    <FileText />
                    <span>
                      <b>{v.name}</b>
                      <small>
                        Version {v.version} · {v.body.trim().split(/\s+/).length} words{' '}
                        {job && ' · ' + job.company + ' · ' + job.role}
                      </small>
                    </span>
                    <ChevronRight />
                  </a>
                )
              })}
            </>
          )}
        </article>
      )}
      {ready && missing && <article>This version is no longer available.</article>}
      {ready && id && !missing && (
        <fieldset disabled={busy} className="doc-workspace">
          <header>
            <div>
              <h2>{draft.name || 'New ' + type}</h2>
              <p>
                {original.id ? 'Version ' + original.version : 'New document'} · {words} words
                {dirty ? ' · Unsaved changes' : ''}
              </p>
            </div>
            <button
              className="primary"
              hidden={mode === 'tailor'}
              disabled={!dirty || !draft.body.trim() || !draft.name.trim()}
              onClick={() => save(false)}
            >
              Save new version
            </button>
          </header>
          <div className="doc-toolbar">
            <button aria-pressed={mode === 'read'} onClick={() => setMode('read')}>
              <Eye />
              Preview
            </button>
            <button aria-pressed={mode === 'edit'} onClick={() => setMode('edit')}>
              <PencilLine />
              Edit
            </button>
            <button aria-pressed={mode === 'tailor'} onClick={() => setMode('tailor')}>
              <WandSparkles />
              {draft.body.trim() ? 'Tailor' : 'Generate a draft'}
            </button>
          </div>
          <div className={mode === 'tailor' ? 'doc-columns tailoring' : 'doc-columns'}>
            <div className="doc-surface" hidden={mode === 'tailor'}>
              <div hidden={mode !== 'edit'} className="write-sheet">
                <label>
                  Document name
                  <input
                    maxLength={80}
                    value={draft.name}
                    onChange={(e) => edit({ ...draft, name: e.target.value })}
                  />
                </label>
                {letter && (
                  <label>
                    Related application
                    <select
                      value={draft.applicationId ?? ''}
                      onChange={(e) => edit({ ...draft, applicationId: e.target.value || null })}
                    >
                      <option value="">Unlinked</option>
                      {items.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.job.company} · {r.job.role}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label>
                  Document text
                  <textarea
                    maxLength={50000}
                    value={draft.body}
                    placeholder="Write or paste your text here…"
                    onChange={(e) => edit({ ...draft, body: e.target.value })}
                  />
                </label>
              </div>
              <div className="sheet-area" hidden={mode !== 'read'}>
                {mode === 'read' && (
                  <PrintDocument
                    settings={settings}
                    change={changeFormat}
                    versions={versions}
                    draft={draft}
                    letter={letter}
                  />
                )}
              </div>
            </div>
            <aside>
              <div hidden={mode !== 'tailor'}>
                <DraftAssistant
                  key={key + ':' + preparing}
                  resumes={resumes[0]}
                  linked={draft.applicationId || preparing}
                  items={items}
                  letter={letter}
                  body={draft.body}
                  apply={(body, row) => {
                    edit({
                      ...draft,
                      body,
                      name: draft.name || row.job.role.slice(0, 80),
                      applicationId: letter ? row.id : null,
                    })
                    setMode('edit')
                    say('Preview applied. Review your changes before saving a new version.')
                  }}
                />
              </div>
              {mode !== 'tailor' && (
                <article>
                  <h3>Adapt to a job</h3>
                  <p>
                    Choose a posting to compare skills and review a tailored draft. Your saved
                    version stays intact.
                  </p>
                  <button onClick={() => setMode('tailor')}>Choose a role</button>
                  {!!tags.length && (
                    <>
                      <h3>Skills found</h3>
                      <div className="tags">
                        {tags.map((t) => (
                          <span key={t}>{t}</span>
                        ))}
                      </div>
                    </>
                  )}
                </article>
              )}
              <article hidden={mode === 'tailor'} className="doc-options">
                <button
                  disabled={!draft.body}
                  onClick={() =>
                    downloadJson(
                      new Blob([draft.body], { type: 'text/plain' }),
                      letter ? 'cover-letter.txt' : 'resume.txt',
                    )
                  }
                >
                  <Download />
                  Download text
                </button>
                {dirty && (
                  <button
                    onClick={() => {
                      if (confirm('Discard unsaved document changes?')) {
                        edit(original)
                        say('')
                        if (!original.id) location.hash = root
                      }
                    }}
                  >
                    Discard changes
                  </button>
                )}
                {original.id && !dirty && (
                  <button className="alert" onClick={() => save(true)}>
                    <Trash2 />
                    Delete version
                  </button>
                )}
              </article>
            </aside>
          </div>
        </fieldset>
      )}
    </>
  )
}
