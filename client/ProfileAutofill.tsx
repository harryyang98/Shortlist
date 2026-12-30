import { useEffect, useState } from 'react'
import { exchange } from './api.ts'
import { useCareer, type Fields } from './Career.tsx'
import { readDocument } from './readDocument.ts'
import { resumeFields } from './resumeFields.ts'

type Props = { values: Fields; apply: (next: Fields) => void }

export function ProfileAutofill(props: Props) {
  const [open, setOpen] = useState(false)
  return (
    <details onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Autofill from resume</summary>
      {open && <ResumeSource {...props} />}
    </details>
  )
}

function ResumeSource({ values, apply }: Props) {
  const {
    demo,
    busy,
    resumes: [saved],
  } = useCareer()
  const [versions, list] = useState(demo ? saved : [])
  const [libraryStatus, status] = useState(demo ? '' : 'Loading saved resumes…')
  const [id, select] = useState('')
  const [text, change] = useState('')
  const [reading, read] = useState(false)
  const [error, warn] = useState('')
  const [feedback, setFeedback] = useState<{ profile: Fields; message: string }>()
  useEffect(() => {
    if (demo) return
    let active = true
    exchange('/api/v1/resumes')
      .then(({ bytes }) => {
        if (!active) return
        list(JSON.parse(new TextDecoder().decode(bytes)).versions)
        status('')
      })
      .catch(() => {
        if (active) status('Saved resumes unavailable. Choose a file or paste text instead.')
      })
    return () => {
      active = false
    }
  }, [demo])
  const body = versions.find((v) => v.id === id)?.body ?? text

  return (
    <form onSubmit={(e) => e.preventDefault()}>
      <p>
        Only blank fields will change. Check that the role and location from your resume match your
        preferences before saving. Shortlist reads your resume in this browser.
      </p>
      {libraryStatus && <p role="status">{libraryStatus}</p>}
      <fieldset disabled={busy || reading}>
        {!!versions.length && (
          <label>
            Resume source
            <select
              value={id}
              onChange={(e) => {
                select(e.target.value)
                setFeedback(undefined)
                warn('')
              }}
            >
              <option value="">File or pasted text</option>
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} · v{v.version}
                </option>
              ))}
            </select>
          </label>
        )}
        {!id && (
          <>
            <label>
              Resume file (PDF, DOCX or TXT up to 3 MiB)
              <input
                type="file"
                accept=".pdf,.docx,.txt"
                onChange={async (e) => {
                  const file = e.target.files?.[0]
                  if (!file) return
                  e.target.value = ''
                  read(true)
                  setFeedback(undefined)
                  warn('')
                  try {
                    change(await readDocument(file))
                  } catch (err) {
                    warn((err as Error).message)
                  } finally {
                    read(false)
                  }
                }}
              />
            </label>
            <label>
              Paste or edit resume text
              <textarea
                rows={5}
                maxLength={50000}
                value={text}
                onChange={(e) => {
                  change(e.target.value)
                  setFeedback(undefined)
                  warn('')
                }}
              />
            </label>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <button
          type="button"
          disabled={!body.trim() || !!error}
          onClick={() => {
            const { additions, skipped } = resumeFields(body, values)
            const count = Object.keys(additions).length
            const profile = count ? { ...values, ...additions } : values
            if (count) apply(profile)
            setFeedback({
              profile,
              message:
                (count
                  ? `Filled ${count} ${count === 1 ? 'field' : 'fields'}. Review before saving.`
                  : 'No matches for blank fields. Check for headings like Experience and Skills.') +
                (skipped.length ? ' Too long to fill in full: ' + skipped.join(', ') + '.' : ''),
            })
          }}
        >
          {reading ? 'Reading file…' : 'Fill blank fields'}
        </button>
        <div role="status">{feedback?.profile === values && !busy && feedback.message}</div>
      </fieldset>
    </form>
  )
}
