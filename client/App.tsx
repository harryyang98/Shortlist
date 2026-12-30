import { changeEvent } from './actions.ts'
import { defaults, resetAISettings, savePreferences } from './aiPreferences.ts'
import type { EventItem } from './agenda.ts'
import { kindOf } from './stages.ts'
import { matchesAction, changeDue, actions } from './actions.ts'
import { Offers } from './Offers.tsx'
import { Companies } from './Companies.tsx'
import { Career } from './Career.tsx'
import { Documents } from './Documents.tsx'
import { QuickFind } from './QuickFind.tsx'
import { RotateCcw, ExternalLink } from 'lucide-react'
import { Brand, usePages } from './Pages.tsx'
import { SkillInsights } from './SkillInsights.tsx'
import { StageContext, StageChoices } from './StageOptions.tsx'
import { StageEditor } from './StageEditor.tsx'
import { standardStages, type Catalog } from './stages.ts'
import { Account } from './Account.tsx'
import {
  desktop,
  exchange,
  AccessRequired,
  privateAccount,
  sessionEnded,
  setAccessKey as setAccess,
} from './api.ts'
import { Discovery } from './Discovery.tsx'
import { Details } from './Details.tsx'
import { Insights } from './Insights.tsx'
import { exampleRow, reopening } from './tracking.ts'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  type ApplicationRow,
  type Job,
  checkSize,
  duplicate,
  validate,
  blank,
  norm,
  hits,
  limits,
  cooldowns,
} from './rules.ts'
import type { BoardRead } from './boardRead.ts'
import { ImportPreview } from './ImportPreview.tsx'
import { planImport, type ImportPlan } from './importPlan.ts'
import { downloadJson } from './download.ts'
import { BoardRecovery } from './Recovery.tsx'
import { sampleBoard } from './sample.ts'
import { useLocalDay } from './useLocalDay.ts'
import { Editor } from './Editor.tsx'
import { ApplicationList } from './ApplicationList.tsx'
import { Overview } from './Overview.tsx'
import {
  stageSettings,
  loadBoard,
  storeBoard,
  saveRows,
  prepareOpening,
  loadDetails,
  saveReadiness,
  saveTracking,
  reloadRows,
} from './api.ts'
declare const SHORTLIST_DEMO: boolean
const publicDemo = SHORTLIST_DEMO

function App({ expired = false }: { expired?: boolean }) {
  const [login, promptLogin] = useState(expired)
  const [demo, mode] = useState(true)
  const [examples, update] = useState(() => sampleBoard())
  const [libraryRevision, invalidateLibrary] = useState(0)
  const [preparing, prepare] = useState('')
  const [detail, showDetail] = useState<ApplicationRow | null>(null)
  const [company, byCompany] = useState('')
  const [snapshot, setSnapshot] = useState<BoardRead | null>(null)
  const board = snapshot && snapshot.kind !== 'readonly' ? snapshot.board : null
  const [busy, lock] = useState(false)
  const [notice, say] = useState('')
  const [demoRevision, resetInsights] = useState(0)
  const [sampleStages, setSampleStages] = useState(standardStages)
  const [catalog, setCatalog] = useState<Catalog>({ revision: '', stages: standardStages })
  const [customizing, customize] = useState(false)
  const options = demo ? sampleStages : catalog.stages
  const [stage, byStage] = useState('')
  const [skill, bySkill] = useState('')
  const [chosen, selectRows] = useState<string[]>([])
  const [focusEvent, focusOn] = useState<EventItem>()
  const [action, byAction] = useState('')
  const [undo, setUndo] = useState<ApplicationRow[]>([])
  const [query, search] = useState('')
  const prior = useRef<ApplicationRow | null>(null)
  const returnTo = useRef<string | null>(null)
  const deadline = useRef('')
  const [candidate, suggest] = useState<Job>(blank)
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
  const items = demo ? examples : board?.items
  const preparationIndex = items?.findIndex((r) => r.id === preparing) ?? -1
  const { page, title, subtitle, navigation } = usePages(!!items)
  useLayoutEffect(() => {
    if (page !== 'documents') prepare('')
  }, [page])
  useLayoutEffect(() => say(''), [page])
  const sampleJobs = useMemo(() => examples.map((x) => x.job), [examples])
  const jobs = demo ? sampleJobs : snapshot?.kind === 'ready' ? snapshot.board.jobs : []
  const filter = (s = '', k = '') => {
    selectRows([])
    byAction('')
    byStage(s)
    bySkill(k)
  }
  function reset() {
    filter()
    search('')
    byCompany('')
  }

  useLayoutEffect(() => {
    if (!desktop) return
    resetAISettings(true)
    exchange('/api/v1/desktop/model')
      .then(({ bytes }) => {
        const { engine, model } = JSON.parse(new TextDecoder().decode(bytes))
        savePreferences({ ...defaults, engine, model })
      })
      .catch(() => {
        /* Model settings must never block access to the board. */
      })
      .finally(() => void open(false))
  }, [])
  async function open(isDemo: boolean) {
    if (publicDemo || busy) return false
    reset()
    setUndo([])
    say('')
    if (!isDemo) {
      lock(true)
      try {
        const snapshot = await loadBoard()
        const settings = await stageSettings()
        setCatalog(settings)
        setSnapshot(snapshot)
        promptLogin(false)
      } catch (error) {
        if (!desktop && demo && (error instanceof AccessRequired || privateAccount())) {
          setAccess('')
          promptLogin(true)
        }
        say((error as Error).message)
        return false
      } finally {
        lock(false)
      }
    }
    if (isDemo && privateAccount()) {
      location.reload()
      return false
    }
    prepare('')
    mode(isDemo)
    return true
  }

  async function save(next: Job[], message = '') {
    if (busy) return
    let confirmed = false
    if (items && next.length === jobs.length) {
      const i = next.findIndex((j, i) => j !== jobs[i])
      const row = items[i]
      if (
        row &&
        kindOf(next[i].stage) === 'Saved' &&
        kindOf(row.job.stage) !== 'Saved' &&
        (row.submitted || row.history.some((h) => kindOf(h.stage) === 'Applied'))
      ) {
        confirmed = window.confirm(
          'Correct an accidental submission? Saved clears the submission date and excludes this cycle from reports. History and copies remain. For a real withdrawal use Closed.',
        )
        if (!confirmed) return Error('Correction cancelled.')
      }
      if (row && reopening(row, next[i].stage)) {
        const clear = row.cooldownMonths && next[i].until === row.job.until
        confirmed = window.confirm(
          'Reopen this application? The current rejection date will be cleared. ' +
            (clear
              ? 'The calculated cooldown will also be cleared. '
              : 'Manual eligibility dates are kept. ') +
            'Stage history will be preserved.',
        )
        if (!confirmed) return Error('Reopening cancelled.')
      }
    }
    say('')
    lock(true)
    try {
      const parent =
        editing === -1 && prior.current && norm(prior.current.job.company) === norm(next[0].company)
          ? prior.current.id
          : undefined
      if (publicDemo || demo) {
        checkSize(next)
        update(
          next.map((j, i) => {
            const same = examples.find((x) => x.job === j)
            if (same) return same
            const saved = exampleRow(
              j,
              next.length === examples.length ? examples[i] : undefined,
              preview !== null,
              today,
            )
            if (editing === -1) saved.priorApplication = parent
            if (editing === -1) saved.deadline = deadline.current || null
            return saved
          }),
        )
      } else {
        if (!board) throw Error('Reload the board.')
        setSnapshot({
          kind: 'ready',
          board: board.items
            ? await saveRows(board, next, editing, confirmed, deadline.current, parent)
            : await storeBoard(board.revision, next),
        })
      }
      if (editing !== null) {
        if (next.length < jobs.length) trigger.current = addButton.current
        else reset()
        edit(null)
      }
      setPreview(null)
      say(
        message ||
          (editing === -1 && page !== 'applications'
            ? 'Saved to Applications.'
            : demo
              ? ''
              : 'Saved'),
      )
    } catch (e) {
      const error = e instanceof Error ? e : Error('Unexpected save failure.')
      if (editing !== null) return error
      say('Could not confirm save. ' + error.message)
    } finally {
      lock(false)
    }
  }

  useLayoutEffect(() => {
    if (editing !== null || !returnTo.current) return
    const index = items?.findIndex((r) => r.id === returnTo.current) ?? -1
    returnTo.current = null
    if (index >= 0) void openDetails(index)
  }, [editing])

  async function startPreparation(source: Job, expires: string, resume: string) {
    if (busy || !items) return
    const job = {
      ...source,
      stage: 'Saved',
      company: source.company.trim(),
      role: source.role.trim(),
      url: source.url.trim(),
    }
    lock(true)
    say('')
    try {
      validate(job)
      if (jobs.some((other) => duplicate(other, job)))
        throw Error('Already tracked. Check Applications.')
      checkSize([job, ...jobs])
      focusOn(undefined)
      if (demo) {
        const row = exampleRow(job, undefined, false, today)
        row.deadline = expires || null
        update([row, ...examples])
        showDetail(row)
      } else {
        const { next, row } = await prepareOpening(board!, job, expires, resume)
        setSnapshot({ kind: 'ready', board: next })
        if (row) showDetail(row)
        else say('The saved application changed. Check Applications for the latest version.')
      }
    } catch (e) {
      say('Could not confirm preparation. ' + (e as Error).message)
    } finally {
      lock(false)
    }
  }

  async function openDetails(i: number, event?: EventItem) {
    focusOn(event)
    const row = items?.[i]
    if (!row || busy) return
    if (demo) return showDetail(row)
    lock(true)
    try {
      showDetail(await loadDetails(row))
    } catch (e) {
      say((e as Error).message)
    } finally {
      lock(false)
    }
  }
  async function exportHistory() {
    lock(true)
    try {
      const { revision, items } = await reloadRows()
      downloadJson(
        new Blob(
          [JSON.stringify({ format: 'shortlist-archive-v1', revision, items, stages: options })],
          {
            type: 'application/json',
          },
        ),
        'shortlist-history.json',
      )
    } catch (e) {
      say((e as Error).message)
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
      setPreview({
        filename: item.name,
        plan: planImport(
          jobs,
          JSON.parse(text),
          options.map((o) => o.id),
        ),
      })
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
  const dates = useMemo(() => cooldowns(jobs, today, items), [jobs, today, items])
  const companies = useMemo(() => {
    const groups = new Map<string, { name: string; count: number }>()
    for (const j of jobs) {
      const key = norm(j.company)
      const group = groups.get(key) ?? { name: j.company, count: 0 }
      group.count++
      groups.set(key, group)
    }
    return [...groups].sort(([a], [b]) => a.localeCompare(b))
  }, [jobs])
  const skills = useMemo(() => jobs.map((j) => hits(j.jd)), [jobs])

  async function quick(event: EventItem, postpone: boolean) {
    const row = items?.[event.index]
    if (
      !row ||
      busy ||
      !confirm(
        (event.kind === 'Deadline'
          ? 'Clear deadline'
          : postpone
            ? 'Postpone one day'
            : 'Complete') +
          ' · ' +
          event.title +
          ' · ' +
          row.job.company +
          '?',
      )
    )
      return
    lock(true)
    try {
      const full = demo ? row : await loadDetails(row)
      const plan = changeEvent(full, event, today, postpone)
      if (full.rejected && !['Rejected', 'Closed'].includes(kindOf(full.job.stage)))
        throw Error('Resolve the rejection in Details first.')
      if (demo)
        update(examples.map((r) => (r === row ? exampleRow(r.job, r, false, today, plan) : r)))
      else setSnapshot({ kind: 'ready', board: await saveTracking(board!, full, plan, false) })
      say(
        full.job.company +
          ' · ' +
          event.title +
          (postpone
            ? ' moved to ' +
              (event.task !== undefined
                ? plan.tasks[event.task].due
                : plan.rounds[event.round!].due)
            : event.kind === 'Deadline'
              ? ' cleared'
              : ' completed'),
      )
    } catch (e) {
      say((e as Error).message)
    } finally {
      lock(false)
    }
  }
  async function batch(mode: 'complete' | 'postpone' | 'undo') {
    if (busy || !items) return
    const restore = mode === 'undo'
    const targets = restore
      ? undo
      : visible.map((v) => items[v.i]).filter((r) => chosen.includes(r.id))
    if (
      !targets.length ||
      !confirm(
        mode +
          ' · ' +
          targets.length +
          ' applications. ' +
          (restore
            ? 'Restore previous tasks and follow-ups?'
            : 'Update all ' +
              (action === 'late' ? 'overdue' : 'due and overdue') +
              ' tasks and follow-ups?') +
          '\n' +
          targets
            .slice(0, 8)
            .map((x) => x.job.company + ' · ' + x.job.role)
            .join('\n') +
          (targets.length > 8 ? '\n…' : ''),
      )
    )
      return
    lock(true)
    let current = board,
      next = items,
      count = 0
    const previous: ApplicationRow[] = []
    try {
      for (const target of targets) {
        const base = next.find((x) => x.id === target.id)
        if (!base || base.version !== target.version)
          throw Error('Application changed. Review it before continuing.')
        const full = demo ? base : await loadDetails(base)
        const plan = changeDue(full, today, mode === 'postpone', action === 'late')
        if (restore) {
          plan.tasks = target.tasks ?? []
          plan.rounds = target.rounds
        }
        if (full.rejected && !['Rejected', 'Closed'].includes(kindOf(full.job.stage)))
          throw Error('Resolve the rejection date in Details first.')
        if (demo) {
          const saved = exampleRow(full.job, full, false, today, plan)
          next = next.map((x) => (x === base ? saved : x))
        } else {
          current = await saveTracking(current!, full, plan, false)
          next = current.items!
        }
        count++
        previous.push({ ...full, version: full.version + 1 })
      }
      say('Updated ' + count + ' applications.')
    } catch (e) {
      say('Stopped after ' + count + ' of ' + targets.length + '. ' + (e as Error).message)
    } finally {
      if (demo) update(next)
      else setSnapshot({ kind: 'ready', board: current! })
      setUndo(restore ? targets.slice(count) : previous)
      selectRows(restore ? [] : targets.slice(count).map((r) => r.id))
      lock(false)
    }
  }
  const visible = jobs
    .map((j, i) => ({ j, i }))
    .filter(
      ({ j, i }) =>
        (!items || matchesAction(items[i], action, today)) &&
        (!company || norm(j.company) === company) &&
        (!stage || stage === j.stage) &&
        (!skill || skills[i].includes(skill)) &&
        norm([j.company, j.role, j.notes].join(' ')).includes(norm(query)),
    )
  if (desktop && demo)
    return (
      <main aria-busy={busy}>
        <h1>Shortlist</h1>
        <p role="status">{notice || 'Opening your board…'}</p>
        {!busy && notice && <button onClick={() => open(false)}>Retry</button>}
      </main>
    )
  if (!publicDemo && !demo && snapshot && snapshot.kind !== 'ready') {
    return (
      <StageContext.Provider value={options}>
        <BoardRecovery
          snapshot={snapshot}
          busy={busy}
          notice={notice}
          reload={() => open(false)}
          save={(jobs) => save(jobs, 'Repairs saved')}
        />
      </StageContext.Provider>
    )
  }
  return (
    <StageContext.Provider value={options}>
      <nav className="topbar" aria-label="Board controls">
        <div>
          <Brand />
          <QuickFind jobs={jobs} items={items} busy={busy} open={openDetails} />
          {demo && (
            <span className="demo-flag">
              <b>{publicDemo ? 'Demo' : 'Sample'}</b>{' '}
              <span>Fictional data · Resets on refresh</span>
            </span>
          )}
          {desktop ? (
            <span className="desktop-status">My board · On this PC</span>
          ) : publicDemo ? (
            <div className="controls">
              <button
                onClick={() => {
                  resetInsights((n) => n + 1)
                  setSampleStages(standardStages)
                  setUndo([])
                  update(sampleBoard())
                  reset()
                  say('Sample data restored.')
                }}
              >
                <RotateCcw />
                Reset demo
              </button>
              <a
                href="https://github.com/harryyang98/Shortlist"
                target="_blank"
                rel="noopener noreferrer"
              >
                GitHub <ExternalLink />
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
      {navigation}
      <main aria-busy={busy} data-page={page}>
        {demo && (
          <div className="sample-note">Use fictional data only. Changes reset on refresh.</div>
        )}
        <header>
          <div>
            <h1 tabIndex={-1}>{title}</h1>
            <p>
              {page === 'today'
                ? new Date(today + 'T12:00:00').toLocaleDateString('en-US', {
                    weekday: 'long',
                    month: 'long',
                    day: 'numeric',
                    year: 'numeric',
                  })
                : subtitle}
            </p>
          </div>
          {(page === 'applications' || page === 'today') && (
            <button
              ref={addButton}
              className="primary"
              disabled={busy}
              onClick={(event) => {
                trigger.current = event.currentTarget
                say('')
                prior.current = null
                deadline.current = ''
                suggest(blank)
                edit(-1)
              }}
            >
              + Add job
            </button>
          )}
        </header>
        <div role="status">{busy ? 'Working…' : notice}</div>
        {!desktop && !publicDemo && demo && login && (
          <form
            className="insights"
            onSubmit={(e) => {
              e.preventDefault()
              const input = e.currentTarget.elements.namedItem('key') as HTMLInputElement
              setAccess(input.value.trim())
              input.value = ''
              void open(false)
            }}
          >
            <label>
              Private access key{' '}
              <input
                name="key"
                type="password"
                maxLength={64}
                minLength={64}
                required
                autoComplete="current-password"
              />
            </label>{' '}
            <button disabled={busy}>Unlock board</button>
          </form>
        )}
        {!publicDemo && !demo && privateAccount() && <Account busy={busy} />}
        {customizing && (
          <StageEditor
            used={
              new Set([
                ...jobs.map((j) => j.stage),
                ...(items ?? []).flatMap((row) => row.history.map((h) => h.stage)),
              ])
            }
            close={() => customize(false)}
            save={async (stages) => {
              if (demo) setSampleStages(stages)
              else setCatalog(await stageSettings({ revision: catalog.revision, stages }))
              if (!stages.some((s) => s.id === stage)) byStage('')
            }}
          />
        )}
        {page === 'applications' && (
          <Overview
            busy={busy}
            customize={() => customize(true)}
            skills={skills}
            jobs={jobs}
            stage={stage}
            skill={skill}
            filter={filter}
          />
        )}
        {!items && <SkillInsights open={page === 'skills'} today={today} jobs={jobs} />}
        {items && (
          <Career
            key={demo ? 'career' + demoRevision : 'private'}
            demo={demo}
            profile={page === 'profile'}
            items={items}
            details={openDetails}
          >
            <Offers active={page === 'offers'} items={items} />
            <Companies active={page === 'companies'} items={items} details={openDetails} />
            {page === 'documents' && preparationIndex >= 0 && (
              <button type="button" disabled={busy} onClick={() => openDetails(preparationIndex)}>
                Back to checklist · {items[preparationIndex].job.company}
              </button>
            )}
            <Documents
              preparing={preparing}
              key={demo ? 'docs' + demoRevision : 'docs-private'}
              active={page === 'documents'}
              items={items}
              demo={demo}
              revision={libraryRevision}
              changed={() => invalidateLibrary((n) => n + 1)}
            />
            <Discovery
              publicDemo={publicDemo}
              startPreparation={startPreparation}
              quick={quick}
              details={openDetails}
              page={page}
              libraryRevision={libraryRevision}
              key={demo ? demoRevision : 'personal'}
              demo={demo}
              busy={busy}
              items={items}
              today={today}
              dates={dates}
              review={(job, expires) => {
                prior.current = null
                deadline.current = expires ?? ''
                suggest(job)
                edit(-1)
              }}
            />
            <Insights
              demo={demo}
              key={demo ? 'outcomes-' + demoRevision : 'outcomes-personal'}
              active={page === 'outcomes'}
              items={items}
            />
            {detail !== null && (
              <Details
                key={detail.id}
                focusEvent={focusEvent}
                editJob={() => {
                  const index = items?.findIndex((r) => r.id === detail.id) ?? -1
                  if (index >= 0) {
                    returnTo.current = detail.id
                    showDetail(null)
                    edit(index)
                  }
                }}
                libraryChanged={() => invalidateLibrary((n) => n + 1)}
                personal={!publicDemo && !demo}
                row={detail}
                attempts={items.filter(
                  (r) => r.id === detail.priorApplication || r.priorApplication === detail.id,
                )}
                visit={(id) => {
                  const i = items.findIndex((r) => r.id === id)
                  if (i >= 0) {
                    showDetail(null)
                    void openDetails(i)
                  }
                }}
                reapply={() => {
                  showDetail(null)
                  deadline.current = ''
                  prior.current = detail
                  suggest({ ...blank, company: detail.job.company })
                  edit(-1)
                }}
                close={() => showDetail(null)}
                documents={(hash) => {
                  prepare(detail.id)
                  showDetail(null)
                  location.hash = hash
                }}
                demoMatch={
                  demo
                    ? (demoGaps) => {
                        if ((detail.demoGaps ?? null) === demoGaps) return
                        const saved = { ...detail, demoGaps }
                        update(examples.map((x) => (x === detail ? saved : x)))
                        showDetail(saved)
                      }
                    : undefined
                }
                check={async (readiness) => {
                  if (demo || publicDemo) {
                    const saved = { ...detail, readiness, version: detail.version + 1 }
                    update(examples.map((x) => (x === detail ? saved : x)))
                    showDetail(saved)
                  } else {
                    const { next, saved } = await saveReadiness(board!, detail, readiness)
                    setSnapshot({ kind: 'ready', board: next })
                    showDetail(saved)
                  }
                }}
                save={async (plan, confirmed) => {
                  const row = detail
                  if (publicDemo || demo) {
                    const saved = exampleRow(row.job, row, false, today, plan)
                    const next = examples.map((x) => (x === row ? saved : x))
                    checkSize(next.map((x) => x.job))
                    update(next)
                  } else {
                    setSnapshot({
                      kind: 'ready',
                      board: await saveTracking(board!, row, plan, confirmed),
                    })
                  }
                  say('Details saved')
                }}
              />
            )}
          </Career>
        )}
        {page === 'applications' && (
          <article className="list">
            <header>
              <h2>
                Applications <small>{visible.length}</small>
              </h2>
              <button
                type="button"
                className="reset-filters"
                disabled={!(action || company || skill || stage || query)}
                onClick={reset}
              >
                Reset filters
              </button>
              <details className="filter-panel" open>
                <summary>Filters</summary>
                <div className="controls filters">
                  <select
                    aria-label="Filter company"
                    value={company}
                    onChange={(e) => byCompany(e.target.value)}
                  >
                    <option value="">All companies</option>
                    {companies.map(([key, group]) => (
                      <option value={key} key={key}>
                        {group.name} ({group.count})
                      </option>
                    ))}
                  </select>
                  {items && (
                    <select
                      aria-label="Filter next action"
                      value={action}
                      onChange={(e) => {
                        selectRows([])
                        byAction(e.target.value)
                      }}
                    >
                      <option value="">All actions</option>
                      <option value="due">Due or overdue</option>
                      <option value="expired">Expired saved postings</option>
                      <option value="late">Overdue only</option>
                      {[7, 14, 30].map((n) => (
                        <option key={n} value={n}>
                          No response recorded · {n}+ days
                        </option>
                      ))}
                    </select>
                  )}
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
                    <StageChoices />
                  </select>
                </div>
              </details>
            </header>
            {items && action && (
              <p className="active-filter">
                Next action ·{' '}
                {Number(action)
                  ? 'No response recorded · ' + action + '+ days'
                  : action === 'due'
                    ? 'Due or overdue'
                    : action === 'late'
                      ? 'Overdue only'
                      : 'Expired saved postings'}
              </p>
            )}
            {items && ['due', 'late'].includes(action) && visible.length > 0 && (
              <div>
                <p>
                  {visible.reduce(
                    (sum, v) =>
                      sum +
                      actions(items[v.i]).filter((a) =>
                        action === 'late' ? a.due < today : a.due <= today,
                      ).length,
                    0,
                  )}{' '}
                  tasks and follow-ups across {visible.length} filtered applications
                </p>
                <label>
                  <input
                    type="checkbox"
                    checked={visible.every((v) => chosen.includes(items[v.i].id))}
                    onChange={(e) =>
                      selectRows(e.target.checked ? visible.map((v) => items[v.i].id) : [])
                    }
                  />
                  Select all filtered applications
                </label>
                {visible.map(({ i }) => {
                  const r = items[i]
                  return (
                    <label className="batch-choice" key={r.id}>
                      <input
                        type="checkbox"
                        checked={chosen.includes(r.id)}
                        onChange={(e) =>
                          selectRows(
                            e.target.checked
                              ? [...chosen, r.id]
                              : chosen.filter((id) => id !== r.id),
                          )
                        }
                      />
                      {r.job.company} · {r.job.role} —{' '}
                      {actions(r)
                        .filter((a) => (action === 'late' ? a.due < today : a.due <= today))
                        .map((a) => a.due + ' ' + a.title)
                        .join(', ')}
                    </label>
                  )
                })}
                <button
                  disabled={busy || !visible.some((v) => chosen.includes(items[v.i].id))}
                  onClick={() => batch('complete')}
                >
                  Complete selected actions
                </button>{' '}
                <button
                  disabled={busy || !visible.some((v) => chosen.includes(items[v.i].id))}
                  onClick={() => batch('postpone')}
                >
                  Postpone until tomorrow
                </button>
              </div>
            )}
            {items && Number(action) > 0 && (
              <p>
                Applied with a known submission date and no recorded interview or later outcome.
                Manually logged replies and calls end the wait. No inbox access.
              </p>
            )}
            {!!undo.length && (
              <button disabled={busy} onClick={() => batch('undo')}>
                Undo batch · {undo.length}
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
            <ApplicationList
              visible={visible}
              jobs={jobs}
              items={items}
              skills={skills}
              dates={dates}
              today={today}
              busy={busy}
              save={save}
              openDetails={openDetails}
              edit={(i, button) => {
                trigger.current = button
                say('')
                edit(i)
              }}
            />
            {!publicDemo && (
              <footer>
                {!demo && board?.items && (
                  <button disabled={busy} onClick={exportHistory}>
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
        )}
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
          row={items?.[editing]}
          dates={dates}
          busy={busy}
          index={editing}
          initial={jobs[editing] ?? candidate}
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
    </StageContext.Provider>
  )
}

const root = createRoot(document.getElementById('root')!)
let generation = 0
if (!publicDemo)
  window.addEventListener(sessionEnded, () => {
    root.render(<App key={++generation} expired />)
  })
root.render(<App key={generation} />)
