import { FitReview } from './FitReview.tsx'
import { Screening } from './Assistant.tsx'
import { useEffect, useState } from 'react'
import { exchange } from './api.ts'
import { localMatch, requiredGaps, type Finding } from './match.ts'

type Version = { id: string; name: string; body: string; version: number }
type Budget = { month: string; usedMicros: number; limitMicros: number; reserveMicros: number }
type Library = {
  budget?: Budget | null
  versions: Version[]
  provider: 'local' | 'mock' | 'openai'
}
const path = '/api/v1/resumes'
async function request<T>(suffix = '', options?: RequestInit): Promise<T> {
  const { bytes } = await exchange(path + suffix, options)
  return JSON.parse(new TextDecoder().decode(bytes))
}
function post(data: unknown) {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  }
}

export function ResumePanel({
  report,
  preload,
  checking,
  libraryChanged,
  personal,
  posting,
  id,
  select,
  draft,
  working,
}: {
  report: (gaps: number | null) => void
  preload: boolean
  checking: boolean
  libraryChanged: () => void
  personal: boolean
  posting: string
  id: string | null
  select: (id: string | null) => void
  draft: (dirty: boolean) => void
  working: (busy: boolean) => void
}) {
  const [library, load] = useState<Library>({ versions: [], provider: 'local' })
  const [name, label] = useState('')
  const [text, change] = useState('')
  const [findings, show] = useState<Finding[] | null>(null)
  const [source, setSource] = useState('')
  const [busy, lock] = useState(false)
  const [error, warn] = useState('')
  const [consent, allow] = useState(false)
  const [removing, remove] = useState(false)
  const [loaded, ready] = useState(false)
  const [review, setReview] = useState(posting)
  function edit(body: string, dirty = true) {
    if (!personal) report(null)
    change(body)
    draft(dirty && (body !== (version?.body ?? '') || name !== (version?.name ?? '')))
    allow(false)
    show(null)
    remove(false)
    warn('')
  }
  async function run(fn: () => Promise<void>) {
    if (busy) return
    lock(true)
    working(true)
    warn('')
    try {
      await fn()
    } catch (e) {
      warn((e as Error).message)
    } finally {
      lock(false)
      working(false)
    }
  }
  function choose(data: Library, key: string | null) {
    const v = data.versions.find((v) => v.id === key)
    select(key)
    label(v?.name ?? '')
    edit(v?.body ?? '', false)
  }
  const version = library.versions.find((v) => v.id === id)
  const modified = text !== (version?.body ?? '') || name !== (version?.name ?? '')
  const external = personal && library.provider === 'openai'
  const budget = library.budget
  const canAnalyze = !!text.trim() && !!review.trim()
  const gaps = requiredGaps(findings ?? [])
  const savedTexts = review === posting && text === version?.body
  // Compare the saved texts locally. Do not send either to a model on open.
  useEffect(() => {
    if (!personal) return
    const matches = version && posting.trim() ? localMatch(posting, version.body) : null
    report(matches ? requiredGaps(matches).length : null)
    if (matches && savedTexts) {
      show(matches)
      setSource('Local skill comparison')
    }
  }, [version, posting, personal, report, savedTexts])
  const [opened, open] = useState(false)
  useEffect(() => {
    if (!personal || loaded || (!opened && !preload)) return
    let active = true
    request<Library>()
      .then((data) => {
        if (!active) return
        load(data)
        const current = data.versions.find((v) => v.id === id)
        label(current?.name ?? '')
        change(current?.body ?? '')
        ready(true)
        warn('')
      })
      .catch((e) => {
        if (active) warn(e.message)
      })
    return () => {
      active = false
    }
  }, [personal, loaded, opened, preload, id])
  const found = findings?.filter((f) => f.quote).length
  return (
    <details className="resume" onToggle={(e) => open(e.currentTarget.open)}>
      <summary>
        Resume &amp; job match{version ? ' · ' + version.name + ' v' + version.version : ''}
      </summary>
      <fieldset disabled={busy || checking || (personal && !loaded)}>
        {personal ? (
          <>
            <p>
              Only reviewed text is saved. Versions are shared across your personal board. Save
              details to link your selection.
            </p>
            <label>
              Resume version
              <select
                disabled={modified}
                value={id ?? ''}
                onChange={(e) => choose(library, e.target.value || null)}
              >
                <option value="">No linked version</option>
                {library.versions.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} · v{v.version}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Version name
              <input
                maxLength={80}
                value={name}
                onChange={(e) => {
                  label(e.target.value)
                  draft(e.target.value !== (version?.name ?? '') || text !== (version?.body ?? ''))
                }}
              />
            </label>
            <label>
              Extract PDF or DOCX · up to 3 MiB
              <input
                type="file"
                accept=".pdf,.docx"
                disabled={!!text}
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (!file) return
                  run(async () => {
                    const kind = file.name.split('.').pop()?.toLowerCase()
                    if (!kind || !['pdf', 'docx'].includes(kind) || file.size > 3145728)
                      throw Error('Choose a PDF or DOCX up to 3 MiB.')
                    const data = await request<{ text: string }>('/extract/' + kind, {
                      method: 'POST',
                      body: file,
                      headers: { 'Content-Type': 'application/octet-stream' },
                    })
                    edit(data.text)
                  })
                }}
              />
            </label>
          </>
        ) : (
          <p>
            Use fictional text only. Local matching runs in this tab. The sample never stores
            resumes.
          </p>
        )}
        <label>
          Resume text
          <textarea
            rows={5}
            value={text}
            maxLength={50000}
            placeholder="Paste experience and skills to review"
            onChange={(e) => edit(e.target.value, personal)}
          />
        </label>
        {personal && (
          <div className="actions">
            <button
              type="button"
              disabled={!name.trim() || !text.trim() || !modified}
              onClick={() =>
                run(async () => {
                  const result = await request<{ id: string }>('', post({ name, body: text }))
                  libraryChanged()
                  const data = await request<Library>()
                  load(data)
                  choose(data, result.id)
                })
              }
            >
              Save new version
            </button>
            {modified && (
              <button type="button" onClick={() => choose(library, id)}>
                Reset draft
              </button>
            )}
            {version && !modified && (
              <button
                type="button"
                className="alert"
                onClick={() => {
                  if (!removing) {
                    remove(true)
                    return
                  }
                  run(async () => {
                    await exchange(path + '/' + id, { method: 'DELETE' })
                    libraryChanged()
                    const data = await request<Library>()
                    load(data)
                    choose(data, null)
                  })
                }}
              >
                {removing ? 'Confirm delete' : 'Delete unused version'}
              </button>
            )}
          </div>
        )}
        <label>
          Posting text for analysis
          <textarea
            rows={3}
            value={review}
            onChange={(e) => {
              setReview(e.target.value)
              allow(false)
              show(null)
            }}
          />
        </label>
        <p>Changes here do not edit the saved job. Local matching checks named skills only.</p>
        <button
          type="button"
          disabled={!canAnalyze}
          onClick={() => {
            const result = localMatch(review, text)
            show(result)
            if (!personal) report(review === posting ? requiredGaps(result).length : null)
            setSource('Local skill comparison')
          }}
        >
          Compare locally
        </button>
        {personal && library.provider !== 'local' && (
          <div className="remote">
            {budget && (
              <p role="status">
                {external ? 'OpenAI' : 'Simulated'} budget · {budget.month.slice(0, 7)} UTC · $
                {(budget.usedMicros / 1e6).toFixed(4)} of ${(budget.limitMicros / 1e6).toFixed(2)}{' '}
                USD including pending holds. Cached results are free for up to one hour.
                {budget.usedMicros + budget.reserveMicros > budget.limitMicros &&
                  ' Insufficient reserve for new analyses. Use a cached result or compare locally.'}
              </p>
            )}
            {external && (
              <label>
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => allow(e.target.checked)}
                />{' '}
                Send both text fields above to OpenAI for this analysis. Remove contact details
                first. Usage may incur costs.
              </label>
            )}
            <button
              type="button"
              disabled={!canAnalyze || (external && !consent)}
              onClick={() =>
                run(async () => {
                  if (external && !consent) return
                  allow(false)
                  show(null)
                  if (review.length > 20000 || text.length > 20000)
                    throw Error('Reduce each field to 20,000 characters for this analysis.')
                  const result = await request<{
                    findings: Finding[]
                    budget: Budget
                    cached: boolean
                  }>(
                    '/match',
                    post({
                      provider: library.provider,
                      resume: text,
                      posting: review,
                      consent: !external || consent,
                    }),
                  )
                  load({ ...library, budget: result.budget })
                  show(result.findings)
                  setSource(
                    (external ? 'OpenAI evidence review' : 'Mock evidence review') +
                      (result.cached ? ' · Cached' : ''),
                  )
                })
              }
            >
              {external ? 'Analyze with OpenAI' : 'Run mock analysis'}
            </button>
          </div>
        )}
      </fieldset>
      {busy && <p role="status">Working…</p>}
      {error && (
        <p role="alert" className="alert">
          {error}
        </p>
      )}
      {findings && (
        <section className="results">
          <h3 tabIndex={-1}>{source}</h3>
          {findings.length ? (
            <>
              <p>
                {found} of {findings.length} items have possible evidence. Check the quotes for
                context. This is not a hiring prediction.
              </p>
              {gaps.length > 0 && (
                <p>
                  <strong>Review required gaps first</strong> · {gaps.join(' · ')}
                </p>
              )}
              {findings.map((f, i) => (
                <div key={i}>
                  <b>{f.category}</b>
                  <p>Posting · {f.requirement}</p>
                  <p>{f.quote ? 'Resume · ' + f.quote : 'No matching evidence identified.'}</p>
                  <p>
                    {f.quote
                      ? 'Prepare a concrete example and explain your contribution.'
                      : 'If applicable, add a truthful example or clarify this requirement with the interviewer.'}
                  </p>
                </div>
              ))}
            </>
          ) : (
            <p>No comparable criteria identified. Review the original wording.</p>
          )}
        </section>
      )}
      <FitReview posting={review} resume={text} />
      <Screening resume={text} />
    </details>
  )
}
