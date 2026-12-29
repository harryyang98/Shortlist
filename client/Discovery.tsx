import { Watchlist, changeDiscovery } from './Watchlist.tsx'
import { groupOpenings, dayOf } from './openingGroups.ts'
import { dailyMatches } from './discovery.ts'
import { useEffect, useState, useMemo, useRef } from 'react'
import { exchange, privateAccount } from './api.ts'
import {
  defaults,
  historyIndex,
  recommend,
  reminders,
  alertTypes,
  type Preferences,
  type Feed,
} from './discovery.ts'
import type { Job, ApplicationRow } from './rules.ts'

const examples: Feed = {
  sources: ['Example'],
  feeds: [],
  jobs: ['Backend Engineer', 'Data Platform Engineer', 'Full Stack Developer'].map((role, i) => ({
    first: new Date().toISOString(),
    seen: new Date().toISOString(),
    source: 'Example',
    opening: {
      role,
      id: String(i),
      company: ['Birch Studio', 'Parkland Data', 'Rainline'][i],
      mode: ['Remote', 'Hybrid', 'On-site'][i],
      location: ['Canada', 'Toronto, Canada', 'Vancouver, Canada'][i],
      published: new Date().toISOString(),
      expires: null,
      min: 100000,
      max: 132000,
      period: 'yearly',
      currency: 'CAD',
      url: 'https://example.org/jobs/' + i,
      description: [
        'React and PostgreSQL, building APIs for enterprise SaaS.',
        'AWS, Spark and Python.',
        'TypeScript and .NET.',
      ][i],
    },
  })),
}
async function get<T>(url: string): Promise<T> {
  const { bytes } = await exchange('/api/v1/' + url)
  return JSON.parse(new TextDecoder().decode(bytes))
}
export function Discovery({
  libraryRevision,
  demo,
  items,
  today,
  dates,
  review,
  busy,
}: {
  libraryRevision: number
  demo: boolean
  items: ApplicationRow[]
  today: string
  dates: ReadonlyMap<string, string>
  review: (job: Job) => void
  busy: boolean
}) {
  const [data, show] = useState<Feed | null>(demo ? examples : null)
  const [error, warn] = useState('')
  const [p, set] = useState<Preferences>(() => {
    try {
      return demo || privateAccount()
        ? defaults
        : { ...defaults, ...JSON.parse(localStorage.getItem('discovery.v1') || '{}') }
    } catch {
      return defaults
    }
  })
  const [selected, choose] = useState('')
  const [versions, load] = useState<{ id: string; name: string; version: number; body: string }[]>(
    [],
  )
  const [revision, reload] = useState(0)

  const [requested, requestLibrary] = useState(false)
  const [loadedAt, markLoaded] = useState('')
  const stamp = libraryRevision + ':' + revision
  const resume = loadedAt === stamp && versions.some((v) => v.id === selected) ? selected : ''
  useEffect(() => {
    if (demo || (!requested && !libraryRevision)) return
    let active = true
    get<{ versions: typeof versions }>('resumes')
      .then(({ versions: list }) => {
        if (!active) return
        load(list)
        markLoaded(stamp)
        choose((old) => (list.some((v) => v.id === old) ? old : ''))
        if (!list.length && requested) warn('Save a resume in application details first.')
      })
      .catch(() => {
        if (active) {
          load([])
          choose('')
          warn('Could not load resumes.')
        }
      })
    return () => {
      active = false
    }
  }, [demo, requested, libraryRevision, stamp])
  const [daily, toggle] = useState(false)
  const [saveMessage, notify] = useState('')
  const restored = useRef(false)
  const [limit, more] = useState(10)
  useEffect(() => {
    if (demo) return
    let active = true
    let quickChecks = 0
    let request = 0
    let pending: ReturnType<typeof setTimeout>
    function refresh() {
      const current = ++request
      get<Feed>('discovery')
        .then(async (value) => {
          if (active && current === request) {
            if (!restored.current) {
              restored.current = true
              if (value.ranking) {
                set(value.ranking.preferences)
                if (value.ranking.resumeId) {
                  requestLibrary(true)
                  choose(value.ranking.resumeId)
                }
              }
            }
            if (
              quickChecks++ < 24 &&
              value.watches?.some(
                (w) => !value.feeds.some((f) => f.source === w.source && f.state !== 'Refreshing'),
              )
            ) {
              clearTimeout(pending)
              pending = setTimeout(refresh, 5000)
            }
            show(value)
            warn('')
          }
        })
        .catch(() => {
          if (active) warn('Discovery unavailable. Reopen My board to retry.')
        })
    }
    refresh()
    const timer = setInterval(refresh, 15 * 60 * 1000)
    return () => {
      active = false
      clearInterval(timer)
      clearTimeout(pending)
    }
  }, [demo, revision])
  function change(part: Partial<Preferences>) {
    const next = { ...p, ...part }
    set(next)
    notify('')
    if (!demo && !privateAccount())
      try {
        localStorage.setItem('discovery.v1', JSON.stringify(next))
      } catch {
        warn('Preferences are temporary in this browser.')
      }
  }
  const ranked = useMemo(() => {
    const jobs = items.map((i) => i.job),
      body = versions.find((v) => v.id === resume)?.body ?? ''
    const history = historyIndex(jobs, body)
    return groupOpenings(data?.jobs ?? [])
      .map((row) => recommend(row, p, history, dates))
      .sort((a, b) => Number(a.tracked) - Number(b.tracked) || b.score - a.score)
  }, [data, items, p, dates, resume, versions])
  const picks = dailyMatches(ranked, today)
  const visible = daily ? picks : ranked
  const notices = reminders(items, ranked, p, today)
  return (
    <details className="insights discovery">
      <summary>
        Discover jobs · {ranked.length}
        {notices.length > 0 && ' · ' + notices.length + ' reminders'}
      </summary>
      <p>
        {demo ? 'Fictional examples. ' : ''}Review a role before adding it to Saved. No automatic
        applications.
      </p>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p>Checking sources…</p>}
      {data && !data.sources.length && (
        <p>
          Follow an employer or import a posting below. JOBICY_ENABLED adds Canadian remote
          listings.
        </p>
      )}
      {!demo && data && <Watchlist data={data} refresh={() => reload((n) => n + 1)} />}
      {data?.feeds.map((feed) => (
        <p key={feed.source}>
          {feed.source} · {feed.state} · Last success{' '}
          {feed.last ? new Date(feed.last).toLocaleString() : 'pending'} · Next attempt{' '}
          {new Date(feed.next).toLocaleString()}
        </p>
      ))}
      <details>
        <summary>Ranking preferences & reminders</summary>
        <p>
          {demo
            ? 'Temporary preferences.'
            : 'Save your preferences and optional resume selection to reuse them on this board.'}{' '}
          Preferences affect order. Missing information requires review.
        </p>
        <div className="options">
          {(
            [
              ['roles', 'Titles, comma separated'],
              ['skills', 'Skills, comma separated'],
              ['location', 'Preferred region'],
              ['level', 'Experience phrase'],
              ['cad', 'Annual minimum (CAD)'],
              ['authorization', 'Work eligibility phrase'],
            ] as const
          ).map(([key, name]) => (
            <label key={key}>
              {name}
              <input
                maxLength={500}
                type={key === 'cad' ? 'number' : 'text'}
                min={0}
                value={p[key]}
                onChange={(e) => change({ [key]: e.target.value })}
              />
            </label>
          ))}
          <label>
            Work arrangement
            <select value={p.mode} onChange={(e) => change({ mode: e.target.value })}>
              <option value="">Any</option>
              {['Remote', 'Hybrid', 'On-site'].map((m) => (
                <option key={m}>{m}</option>
              ))}
            </select>
          </label>
          {!demo &&
            (versions.length ? (
              <label>
                Rank using saved skills
                <select
                  value={resume}
                  onChange={(e) => {
                    choose(e.target.value)
                    notify('')
                  }}
                >
                  <option value="">No resume</option>
                  {versions.map((v) => (
                    <option value={v.id} key={v.id}>
                      {v.name} v{v.version}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <button
                onClick={() => {
                  if (requested) reload((n) => n + 1)
                  requestLibrary(true)
                }}
              >
                Load resumes for local ranking
              </button>
            ))}
        </div>
        <p>In-app reminders on this board · no email or push</p>
        <div className="options">
          {alertTypes.map((kind) => (
            <label key={kind}>
              <input
                type="checkbox"
                checked={p.alerts.includes(kind)}
                onChange={(e) =>
                  change({
                    alerts: e.target.checked
                      ? [...p.alerts, kind]
                      : p.alerts.filter((a) => a !== kind),
                  })
                }
              />{' '}
              {kind}
            </label>
          ))}
          <label>
            Match summary
            <select value={p.digest} onChange={(e) => change({ digest: e.target.value })}>
              <option value="">Off</option>
              <option>Daily</option>
              <option>Weekly</option>
            </select>
          </label>
        </div>
        <button
          onClick={() => {
            change(defaults)
            choose('')
          }}
        >
          Reset preferences
        </button>{' '}
        {!demo && (
          <button
            disabled={!data || busy || (!!selected && loadedAt !== stamp)}
            onClick={async () => {
              try {
                await changeDiscovery('ranking', 'PUT', {
                  preferences: p,
                  resumeId: resume || null,
                })
                notify('Ranking saved.')
              } catch (e) {
                notify((e as Error).message)
              }
            }}
          >
            Save ranking
          </button>
        )}
        {saveMessage && <p role="status">{saveMessage}</p>}
      </details>
      {notices.length > 0 && (
        <details>
          <summary>Reminders · {notices.length}</summary>
          {notices.map((n, i) => (
            <p key={i}>{n}</p>
          ))}
        </details>
      )}
      <div className="daily">
        <button aria-pressed={!daily} onClick={() => toggle(false)}>
          All openings
        </button>
        <button aria-pressed={daily} onClick={() => toggle(true)}>
          Today's picks · {picks.length}
        </button>
      </div>
      {daily && (
        <p>
          {today} · Up to ten matches first seen in seven days, with today’s openings first. Already
          tracked roles and active cooldowns are excluded.{' '}
          {!picks.length && 'Adjust preferences or check back for new roles.'}
        </p>
      )}
      {visible.slice(0, limit).map(({ listing, job, tracked, reasons }) => {
        const j = listing.opening
        return (
          <section key={listing.source + ':' + j.id}>
            <header>
              <div>
                <b>{j.role}</b>
                <p>
                  {j.company} · {j.location} · {j.mode}
                </p>
              </div>
              <button disabled={tracked || busy} onClick={() => review(job)}>
                {tracked ? 'On board' : 'Review for Saved'}
              </button>
            </header>
            {j.min !== null && (
              <p>
                {j.currency} {j.min.toLocaleString()} – {j.max?.toLocaleString()} · {j.period}
              </p>
            )}
            <p>
              {demo ? (
                'Example'
              ) : !j.url ? (
                listing.source
              ) : (
                <a href={j.url} target="_blank" rel="noopener noreferrer">
                  {listing.source} ↗
                </a>
              )}{' '}
              ·{' '}
              {j.dateUnknown
                ? 'First seen ' + dayOf(listing.first)
                : 'Posted ' + j.published.slice(0, 10)}{' '}
              · Last seen {dayOf(listing.seen)}
              {listing.others?.map((other) => (
                <span key={other.source + other.opening.id}>
                  {' '}
                  ·{' '}
                  {other.opening.url ? (
                    <a href={other.opening.url} target="_blank" rel="noopener noreferrer">
                      {other.source} ↗
                    </a>
                  ) : (
                    other.source
                  )}
                </span>
              ))}
              {j.expires && ' · Expires ' + j.expires.slice(0, 10)}
            </p>
            <div className="tags">
              {reasons.map((r) => (
                <span key={r}>{r}</span>
              ))}
            </div>
            <details>
              <summary>Posting excerpt</summary>
              <p>{j.description}</p>
            </details>
          </section>
        )
      })}
      {limit < visible.length && <button onClick={() => more(limit + 10)}>Show more jobs</button>}
    </details>
  )
}
