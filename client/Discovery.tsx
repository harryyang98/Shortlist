import { useEffect, useState, useMemo } from 'react'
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
  demo,
  items,
  today,
  dates,
  review,
  busy,
}: {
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
  const [resume, choose] = useState('')
  const [versions, load] = useState<{ id: string; name: string; version: number; body: string }[]>(
    [],
  )
  const [limit, more] = useState(10)
  useEffect(() => {
    if (demo) return
    let active = true
    function refresh() {
      get<Feed>('discovery')
        .then((value) => {
          if (active) {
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
    }
  }, [demo])
  function change(part: Partial<Preferences>) {
    const next = { ...p, ...part }
    set(next)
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
    return (data?.jobs ?? [])
      .map((row) => recommend(row, p, history, dates))
      .sort((a, b) => Number(a.tracked) - Number(b.tracked) || b.score - a.score)
  }, [data, items, p, dates, resume, versions])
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
        <p>Feeds off. Enable JOBICY_ENABLED on your private server to sync Canadian remote jobs.</p>
      )}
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
          {demo || privateAccount()
            ? 'Temporary preferences.'
            : 'Saved in this browser. Resume selection lasts for this session.'}{' '}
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
                <select value={resume} onChange={(e) => choose(e.target.value)}>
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
                onClick={async () => {
                  try {
                    const r = await get<{ versions: typeof versions }>('resumes')
                    load(r.versions)
                    if (!r.versions.length) warn('Save a resume in application details first.')
                  } catch {
                    warn('Could not load resumes.')
                  }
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
        <button onClick={() => change(defaults)}>Reset preferences</button>
      </details>
      {notices.length > 0 && (
        <details>
          <summary>Reminders · {notices.length}</summary>
          {notices.map((n, i) => (
            <p key={i}>{n}</p>
          ))}
        </details>
      )}
      {ranked.slice(0, limit).map(({ listing, job, tracked, reasons }) => {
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
              ) : (
                <a href={j.url} target="_blank" rel="noopener noreferrer">
                  {listing.source} ↗
                </a>
              )}{' '}
              · Posted {j.published.slice(0, 10)} · Last seen {listing.seen.slice(0, 10)}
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
      {limit < ranked.length && <button onClick={() => more(limit + 10)}>Show more jobs</button>}
    </details>
  )
}
