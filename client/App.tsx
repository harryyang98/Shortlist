import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { type Job, checkSize, blank, stages, norm, hits, limits, cooldowns } from './rules.ts'
import type { BoardRead } from './boardRead.ts'
import { ImportPreview } from './ImportPreview.tsx'
import { planImport, type ImportPlan } from './importPlan.ts'
import { downloadJson } from './download.ts'
import { BoardRecovery } from './Recovery.tsx'
import { sample } from './sample.ts'
import { useLocalDay } from './useLocalDay.ts'
import { Editor } from './Editor.tsx'
import { Overview, colors } from './Overview.tsx'
import { loadBoard, storeBoard, saveRows } from './api.ts'
declare const SHORTLIST_DEMO: boolean
const publicDemo = SHORTLIST_DEMO

function App() {
  const [demo, mode] = useState(true)
  const [examples, update] = useState(sample)
  const [snapshot, setSnapshot] = useState<BoardRead | null>(null)
  const board = snapshot && snapshot.kind !== 'readonly' ? snapshot.board : null
  const [busy, lock] = useState(false)
  const [notice, say] = useState('')
  const [stage, byStage] = useState('')
  const [skill, bySkill] = useState('')
  const [query, search] = useState('')
  const [editing, edit] = useState<number | null>(null)
  const [preview, setPreview] = useState<{ filename: string; plan: ImportPlan } | null>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    if (editing !== null || !trigger.current) return
    const button = trigger.current
    trigger.current = null
    ;(button.isConnected ? button : addButton.current)?.focus()
  }, [editing])
  const importButton = useRef<HTMLButtonElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const jobs = demo ? examples : snapshot?.kind === 'ready' ? snapshot.board.jobs : []
  const filter = (s = '', k = '') => {
    byStage(s)
    bySkill(k)
  }
  function reset() {
    filter()
    search('')
  }

  async function open(isDemo: boolean) {
    if (publicDemo || busy) return false
    reset()
    say('')
    if (!isDemo) {
      lock(true)
      try {
        setSnapshot(await loadBoard())
      } catch (error) {
        say((error as Error).message)
        return false
      } finally {
        lock(false)
      }
    }
    mode(isDemo)
    return true
  }

  async function save(next: Job[], message = '') {
    if (busy) return
    say('')
    lock(true)
    try {
      if (publicDemo || demo) {
        checkSize(next)
        update(next)
      } else {
        if (!board) throw Error('Reload the board.')
        setSnapshot({
          kind: 'ready',
          board: board.items
            ? await saveRows(board, next, editing)
            : await storeBoard(board.revision, next),
        })
      }
      if (editing !== null) {
        if (next.length < jobs.length) trigger.current = addButton.current
        else reset()
        edit(null)
      }
      setPreview(null)
      say(message || (demo ? '' : 'Saved'))
    } catch (e) {
      const error = e instanceof Error ? e : Error('Unexpected save failure.')
      if (editing !== null) return error
      say('Could not confirm save. ' + error.message)
    } finally {
      lock(false)
    }
  }

  function backup() {
    downloadJson(new Blob([JSON.stringify(jobs)], { type: 'application/json' }), 'shortlist.json')
  }

  async function restore(input: HTMLInputElement) {
    const item = input.files?.[0]
    input.value = ''
    if (!item || busy || publicDemo) return
    lock(true)
    say('')
    try {
      if (item.size > limits.bytes)
        throw Error('File exceeds the ' + limits.bytes / 1048576 + ' MiB backup limit.')
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await item.arrayBuffer())
      setPreview({ filename: item.name, plan: planImport(jobs, JSON.parse(text)) })
    } catch (error) {
      say(
        error instanceof SyntaxError || error instanceof TypeError
          ? 'Invalid backup. Choose a UTF-8 JSON file.'
          : (error as Error).message,
      )
    } finally {
      lock(false)
    }
  }

  const today = useLocalDay()
  const dates = useMemo(() => cooldowns(jobs, today), [jobs, today])
  const skills = useMemo(() => jobs.map((j) => hits(j.jd)), [jobs])
  const visible = jobs
    .map((j, i) => ({ j, i }))
    .filter(
      ({ j, i }) =>
        (!stage || stage === j.stage) &&
        (!skill || skills[i].includes(skill)) &&
        norm([j.company, j.role, j.notes].join(' ')).includes(norm(query)),
    )
  if (!publicDemo && !demo && snapshot && snapshot.kind !== 'ready') {
    return (
      <BoardRecovery
        snapshot={snapshot}
        busy={busy}
        notice={notice}
        reload={() => open(false)}
        save={(jobs) => save(jobs, 'Repairs saved')}
      />
    )
  }
  return (
    <>
      <nav>
        <div>
          <strong>
            <span>✓</span> Shortlist
          </strong>
          {publicDemo ? (
            <div className="controls">
              <button
                onClick={() => {
                  update(sample)
                  reset()
                  say('Sample data restored.')
                }}
              >
                Reset demo
              </button>
              <a
                href="https://github.com/harryyang98/Shortlist"
                target="_blank"
                rel="noopener noreferrer"
              >
                GitHub ↗
              </a>
            </div>
          ) : (
            <div className="switch">
              {['Sample board', 'My board'].map((s, i) => (
                <button
                  key={s}
                  disabled={busy}
                  aria-pressed={demo === (i === 0)}
                  onClick={() => open(i === 0)}
                >
                  {s}
                </button>
              ))}
            </div>
          )}
        </div>
      </nav>
      <main aria-busy={busy}>
        <header>
          <div>
            <h1>Application dashboard</h1>
            <p>
              {publicDemo
                ? 'Interactive demo · Use fictional data only. Changes disappear on refresh.'
                : demo
                  ? 'Fictional sample data · Resets on refresh'
                  : 'Personal data · Saved on your local server'}
            </p>
          </div>
          <button
            ref={addButton}
            className="primary"
            disabled={busy}
            onClick={(event) => {
              trigger.current = event.currentTarget
              say('')
              edit(-1)
            }}
          >
            + Add job
          </button>
        </header>
        <div role="status">{busy ? 'Working…' : notice}</div>
        <Overview skills={skills} jobs={jobs} stage={stage} skill={skill} filter={filter} />
        <article className="list">
          <header>
            <h2>
              Applications <small>{visible.length}</small>
            </h2>
            <div className="controls">
              <input
                type="search"
                placeholder="Search company, role or notes"
                aria-label="Search"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
              <select
                value={stage}
                aria-label="Filter stage"
                onChange={(e) => byStage(e.target.value)}
              >
                <option value="">All stages</option>
                {stages.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </div>
          </header>
          {(skill || stage || query) && (
            <button className="clear" onClick={reset}>
              Clear filters {skill} ×
            </button>
          )}
          {!visible.length && (
            <p>
              {jobs.length
                ? 'No results for these filters.'
                : publicDemo
                  ? 'Add a job or reset the demo.'
                  : 'Add your first job or import a Shortlist JSON backup.'}
            </p>
          )}
          {visible.map(({ j, i }) => {
            const until = dates.get(norm(j.company))
            return (
              <div className="row" key={i}>
                <div className="company">
                  <b style={{ color: colors[i % 4] }}>{j.company.slice(0, 2).toUpperCase()}</b>
                  <div>
                    <strong>{j.role}</strong>
                    <br />
                    {j.url ? (
                      <a href={j.url} target="_blank" rel="noopener noreferrer">
                        {j.company} ↗
                      </a>
                    ) : (
                      j.company
                    )}
                    {until && <div className="alert">Reapply from {until}</div>}
                  </div>
                </div>
                <div className="tags">
                  {skills[i].slice(0, 3).map((s) => (
                    <span key={s}>{s}</span>
                  ))}
                </div>
                <select
                  disabled={busy}
                  aria-label={j.company + ' stage'}
                  value={j.stage}
                  style={{ borderLeft: '4px solid ' + colors[stages.indexOf(j.stage)] }}
                  onChange={(e) =>
                    save(jobs.map((x) => (x === j ? { ...j, stage: e.target.value } : x)))
                  }
                >
                  {stages.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
                <button
                  aria-label={'Edit ' + j.role + ' at ' + j.company}
                  disabled={busy}
                  onClick={(event) => {
                    trigger.current = event.currentTarget
                    say('')
                    edit(i)
                  }}
                >
                  Edit
                </button>
              </div>
            )
          })}
          {!publicDemo && (
            <footer>
              {!demo && board?.items && (
                <button
                  onClick={() =>
                    downloadJson(
                      new Blob(
                        [
                          JSON.stringify({
                            format: 'shortlist-archive-v1',
                            revision: board.revision,
                            items: board.items,
                          }),
                        ],
                        { type: 'application/json' },
                      ),
                      'shortlist-history.json',
                    )
                  }
                >
                  Export with history
                </button>
              )}
              <button onClick={backup}>Export JSON</button>
              <button ref={importButton} disabled={busy} onClick={() => file.current?.click()}>
                Import JSON
              </button>
              <input
                hidden
                ref={file}
                type="file"
                accept=".json"
                onChange={(e) => restore(e.target)}
              />
            </footer>
          )}
        </article>
      </main>
      {!publicDemo && preview && (
        <ImportPreview
          {...preview}
          busy={busy}
          failure={notice}
          close={() => {
            setPreview(null)
            say('')
            requestAnimationFrame(() => importButton.current?.focus())
          }}
          confirm={(next) => {
            const added = preview.plan.counts.new
            save(
              next,
              'Imported ' +
                added +
                (added === 1 ? ' application.' : ' applications.') +
                ' Skipped ' +
                (preview.plan.rows.length - added) +
                '.',
            )
          }}
        />
      )}
      {editing !== null && (
        <Editor
          dates={dates}
          busy={busy}
          index={editing}
          initial={jobs[editing] ?? blank}
          jobs={jobs}
          close={() => edit(null)}
          submit={(j) =>
            save(editing < 0 ? [j, ...jobs] : jobs.map((x, i) => (i === editing ? j : x)))
          }
          remove={
            editing < 0
              ? undefined
              : () =>
                  save(
                    jobs.filter((_, i) => i !== editing),
                    'Application deleted',
                  )
          }
        />
      )}
    </>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
