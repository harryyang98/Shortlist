import { useStageName } from './StageOptions.tsx'
import { useEffect, useRef, useState } from 'react'
import { type ImportPlan, skippedReport } from './importPlan.ts'
import { type Job } from './rules.ts'
import { downloadJson } from './download.ts'

const labels = { new: 'New', repeat: 'Exact repeat', conflict: 'Conflict', invalid: 'Invalid' }
const fields = {
  company: 'Company',
  role: 'Role',
  stage: 'Stage',
  url: 'Posting URL',
  until: 'Reapply from',
  jd: 'Job description',
  notes: 'Notes',
}

// Mount large notes and descriptions only for comparisons the user opens.
function Comparison({ row }: { row: Extract<ImportPlan['rows'][number], { match: unknown }> }) {
  const name = useStageName()
  const [open, toggle] = useState(false)
  return (
    <details onToggle={(event) => toggle(event.currentTarget.open)}>
      <summary>Compare {row.changes.map((k) => fields[k]).join(', ')}</summary>
      {open && (
        <table>
          <thead>
            <tr>
              <th>Field</th>
              <th>Keep</th>
              <th>Incoming</th>
            </tr>
          </thead>
          <tbody>
            {row.changes.map((k) => (
              <tr key={k}>
                <th scope="row">{fields[k]}</th>
                <td>{k === 'stage' ? name(row.match.job[k]) : row.match.job[k] || '—'}</td>
                <td>{k === 'stage' ? name(row.job[k]) : row.job[k] || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </details>
  )
}

export function ImportPreview({
  plan,
  filename,
  busy,
  failure,
  close,
  confirm,
}: {
  plan: ImportPlan
  filename: string
  busy: boolean
  failure: string
  close: () => void
  confirm: (jobs: Job[]) => void
}) {
  const name = useStageName()
  const ref = useRef<HTMLDialogElement>(null)
  const [accepted, accept] = useState(false)
  const { counts, rows, jobs, blocked } = plan
  const [filter, select] = useState<'all' | keyof typeof labels>('all')
  const visible = rows.filter((row) => filter === 'all' || filter === row.kind)
  const pending = counts.conflict > 0 && !accepted
  useEffect(() => {
    ref.current?.showModal()
  }, [])
  return (
    <dialog
      className="preview"
      ref={ref}
      aria-labelledby="preview-title"
      onCancel={(e) => (busy ? e.preventDefault() : close())}
    >
      <header>
        <div>
          <h2 id="preview-title">Import preview</h2>
          <p>
            {filename} · {rows.length} rows
          </p>
        </div>
        <button disabled={busy} onClick={close}>
          Cancel
        </button>
      </header>
      <p>
        Only new rows will be added. Matches keep the board record or the first accepted file row.
      </p>
      <div className="categories" role="group" aria-label="Filter preview">
        <button aria-pressed={filter === 'all'} onClick={() => select('all')}>
          All {rows.length}
        </button>
        {(Object.keys(labels) as (keyof typeof labels)[]).map((kind) => (
          <button
            key={kind}
            disabled={!counts[kind]}
            aria-pressed={filter === kind}
            onClick={() => select(kind)}
          >
            {labels[kind]} {counts[kind]}
          </button>
        ))}
      </div>
      <div className="review-list" tabIndex={0} aria-label="File rows" role="region" key={filter}>
        {visible.map((row) => (
          <div className="review-row" key={row.row}>
            <div className="review-meta">
              Row {row.row} <strong className={row.kind}>{labels[row.kind]}</strong>
            </div>
            <div>
              {row.kind !== 'invalid' && (
                <b>
                  {row.job.company} · {row.job.role}
                </b>
              )}
              {row.kind === 'new' && (
                <p>
                  {name(row.job.stage)} {row.job.url}
                </p>
              )}
              {row.kind === 'invalid' && <p className="alert">{row.reason}</p>}
              {(row.kind === 'conflict' || row.kind === 'repeat') && (
                <>
                  <p>
                    {row.reason} · {row.match.source} row {row.match.row}
                  </p>
                  {row.kind === 'conflict' && <Comparison row={row} />}
                </>
              )}
            </div>
          </div>
        ))}
      </div>
      {counts.conflict > 0 && jobs && (
        <label className="acknowledge">
          <input
            type="checkbox"
            checked={accepted}
            disabled={busy}
            onChange={(e) => accept(e.target.checked)}
          />
          Skip all conflicting rows and keep the original values.
        </label>
      )}
      <p role="status" className="alert">
        {busy
          ? 'Importing…'
          : failure
            ? failure + ' Cancel and reload My board before importing again.'
            : blocked}
      </p>
      <footer>
        {counts.new < rows.length && (
          <button
            onClick={() =>
              downloadJson(
                new Blob([JSON.stringify(skippedReport(plan), null, 2)], {
                  type: 'application/json',
                }),
                'shortlist-skipped.json',
              )
            }
          >
            Download skipped rows
          </button>
        )}
        <button
          className="primary"
          disabled={busy || !jobs || pending || !!failure}
          onClick={() => jobs && confirm(jobs)}
        >
          Import {counts.new} new
        </button>
      </footer>
    </dialog>
  )
}
