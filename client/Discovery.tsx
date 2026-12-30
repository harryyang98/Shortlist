import { EmployerSignals } from './EmployerSignals.tsx'
import { skillNames } from './rules.ts'
import { careerEvents } from './agenda.ts'
import { Market } from './Market.tsx'
import { useCareer } from './Career.tsx'
import { adapt } from './signals.ts'
import { personalize } from './feedback.ts'
import { useJobRanking } from './useJobRanking.ts'
import { Calendar } from './Calendar.tsx'
import { PostingImport } from './Intake.tsx'
import { Today } from './Today.tsx'
import type { Page } from './Pages.tsx'
import { SkillInsights } from './SkillInsights.tsx'
import { useStageName } from './StageOptions.tsx'
import { Watchlist, changeDiscovery } from './Watchlist.tsx'
import { groupOpenings } from './openingGroups.ts'
import { DiscoveryResults } from './DiscoveryResults.tsx'
import { useEffect, useState, useMemo, useRef } from 'react'
import { desktop, exchange, privateAccount } from './api.ts'
import {
  defaults,
  historyIndex,
  recommend,
  reminders,
  alertTypes,
  type Preferences,
  refreshReport,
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
        'Required: .NET, PostgreSQL and REST APIs. Preferred: Docker and Azure.',
        'Required: Python, SQL and Spark. Preferred: AWS and Docker.',
        'Required: React, TypeScript, .NET and REST APIs. Preferred: PostgreSQL and CI/CD.',
      ][i],
    },
  })),
}
async function get<T>(url: string): Promise<T> {
  const { bytes } = await exchange('/api/v1/' + url)
  return JSON.parse(new TextDecoder().decode(bytes))
}
export function Discovery({
  publicDemo,
  startPreparation,
  quick,
  page,
  details,
  libraryRevision,
  demo,
  items,
  today,
  dates,
  review,
  busy,
}: {
  publicDemo: boolean
  startPreparation: (job: Job, expires: string, resume: string) => void
  quick: import('./Today.tsx').ScheduleProps['quick']
  details: import('./Today.tsx').ScheduleProps['details']
  page: Page
  libraryRevision: number
  demo: boolean
  items: ApplicationRow[]
  today: string
  dates: ReadonlyMap<string, string>
  review: (job: Job, expires?: string) => void
  busy: boolean
}) {
  const stageName = useStageName()
  const [data, show] = useState<Feed | null>(demo ? examples : null)
  const [simulate, setSimulate] = useState(publicDemo)
  function refreshExamples() {
    if (data !== examples) {
      setReport('No more sample jobs. Reset the demo to start over.')
      return
    }
    const first = new Date().toISOString()
    show({
      ...examples,
      jobs: [
        ...examples.jobs,
        {
          source: 'Example',
          first,
          seen: first,
          opening: {
            ...examples.jobs[0].opening,
            id: '3',
            company: 'Willow Works',
            role: 'API Integration Engineer',
            url: 'https://example.org/jobs/3',
            published: first,
            description:
              'Required: REST APIs, .NET and PostgreSQL. Preferred: experience with message queues.',
          },
        },
      ],
    })
    setReport('Added one fictional job at Willow Works.')
  }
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
  const [refreshing, setRefreshing] = useState(false)
  const [report, setReport] = useState('')
  const beforeRefresh = useRef<Feed | null>(null)
  async function refreshJobs() {
    if (refreshing) return
    setRefreshing(true)
    setReport('')
    try {
      await changeDiscovery('refresh', 'POST')
      beforeRefresh.current = data ?? { feeds: [], jobs: [], sources: [] }
      reload((n) => n + 1)
    } catch {
      setReport('Could not refresh jobs. Your saved jobs are unchanged. Try again.')
      setRefreshing(false)
    }
  }

  const [libraryMessage, setLibraryMessage] = useState('')
  const [requested, requestLibrary] = useState(false)
  const [loadedAt, markLoaded] = useState('')
  const stamp = libraryRevision + ':' + revision
  const resume = loadedAt === stamp && versions.some((v) => v.id === selected) ? selected : ''
  useEffect(() => {
    if (demo || (!requested && !libraryRevision)) return
    let active = true
    setLibraryMessage('Loading saved resumes…')
    get<{ versions: typeof versions }>('resumes')
      .then(({ versions: list }) => {
        if (!active) return
        load(list)
        markLoaded(stamp)
        choose((old) => (list.some((v) => v.id === old) ? old : ''))
        setLibraryMessage(list.length ? '' : 'Save a resume in application details first.')
      })
      .catch(() => {
        if (active) {
          load([])
          choose('')
          setLibraryMessage('Could not load resumes. Try again.')
        }
      })
    return () => {
      active = false
    }
  }, [demo, requested, libraryRevision, stamp])
  const [saveMessage, notify] = useState('')
  const restored = useRef(false)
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
            const previous = beforeRefresh.current
            const waiting = previous
              ? value.sources.some(
                  (source) =>
                    !value.feeds.some(
                      (f) =>
                        f.source === source &&
                        f.state !== 'Refreshing' &&
                        Date.parse(f.next) > Date.now(),
                    ),
                )
              : (value.watches?.some(
                  (w) =>
                    !value.feeds.some((f) => f.source === w.source && f.state !== 'Refreshing'),
                ) ?? false)
            if (!previous) setReport('')
            if (waiting && quickChecks++ < 24) {
              clearTimeout(pending)
              pending = setTimeout(refresh, 5000)
            } else if (previous) {
              setReport(refreshReport(previous, value, waiting))
              beforeRefresh.current = null
              setRefreshing(false)
            }
            show(value)
            warn('')
          }
        })
        .catch(() => {
          if (active && current === request) {
            beforeRefresh.current = null
            setRefreshing(false)
            warn('Discovery unavailable. Reopen My board to retry.')
          }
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
  const jobs = useMemo(() => items.map((i) => i.job), [items])
  const openings = useMemo(() => groupOpenings(data?.jobs ?? []), [data])
  function loadResumes() {
    if (requested) reload((n) => n + 1)
    requestLibrary(true)
  }
  const career = useCareer()
  const profile = career.data.profile?.values
  function useProfileValues() {
    if (!profile) return
    change({
      roles: profile.target?.trim() || p.roles,
      location: profile.location?.trim() || p.location,
      skills: skillNames(profile.skills ?? '').join(', ') || p.skills,
    })
  }
  const results = useMemo(() => {
    const body = versions.find((v) => v.id === resume)?.body ?? ''
    const history = historyIndex(jobs, body)
    return openings.map((row) => recommend(row, p, history, dates, today))
  }, [openings, jobs, p, dates, resume, versions, today])
  const mode = career.data.personalization?.values.mode ?? 'Off'
  const feedback = career.data.feedback?.values
  const { hidden, ranked: baseline } = useMemo(
    () => personalize(adapt(results, items, feedback ?? {}, mode), feedback ?? {}),
    [results, items, feedback, mode],
  )
  const enabled = desktop && !demo && career.data.jobRanking?.values.enabled !== 'no'
  const ai = useJobRanking(
    baseline,
    hidden,
    feedback,
    p,
    profile,
    versions.find((v) => v.id === resume)?.body ?? '',
    enabled,
    !!(selected && loadedAt !== stamp) || (!profile && career.busy) || !data,
    publicDemo && demo && simulate,
  )
  const ranked = ai.ranked
  const extra = careerEvents(career.data)
  const notices = reminders(items, ranked, p, today)
  return (
    <>
      {page === 'today' && (
        <Today
          {...{ items, ranked, today, busy, details, review, extra, quick }}
          feed={error || (!data ? 'Checking sources…' : '')}
          ranking={ai.active ? ai.status : ''}
          simulated={publicDemo && simulate}
        />
      )}
      <Calendar
        active={page === 'calendar'}
        {...{ items, ranked, today, busy, details, review, extra, quick }}
      />
      <SkillInsights
        open={page === 'skills'}
        today={today}
        jobs={jobs}
        openings={openings}
        demo={demo}
        versions={loadedAt === stamp ? versions : []}
        loadVersions={demo ? undefined : loadResumes}
        libraryMessage={libraryMessage}
      />
      <article hidden={page !== 'discover'} className="insights discovery">
        <h2>
          Discover jobs · {ranked.length}
          {notices.length > 0 && ' · ' + notices.length + ' reminders'}
        </h2>
        {publicDemo && demo && (
          <div className="demo-ranking">
            <div className="daily">
              <button aria-pressed={simulate} onClick={() => setSimulate(true)}>
                Simulated AI ranking
              </button>
              <button aria-pressed={!simulate} onClick={() => setSimulate(false)}>
                Keyword ranking
              </button>
              <button onClick={refreshExamples}>Refresh jobs</button>
              <button
                aria-controls="opening-results"
                onClick={() => {
                  const results = document.getElementById('opening-results')
                  results?.focus({ preventScroll: true })
                  results?.scrollIntoView({ block: 'start' })
                }}
              >
                View matches ↓
              </button>
            </div>
            <p>
              {simulate
                ? 'Alex is a fictional backend developer with .NET, PostgreSQL, Docker and React experience. Scores use fixed examples. No résumé or AI connection is needed.'
                : 'Keyword ranking uses the titles, skills and other preferences you choose below.'}
            </p>
            {simulate && (
              <details>
                <summary>How the scores work</summary>
                <p>
                  Experience counts for 30%, skills 25%, seniority 25%, career direction 15% and
                  industry 5%. Strong matches need 75/100 and at least 6/10 for both seniority and
                  direction. Required filters still apply.
                </p>
              </details>
            )}
            <p role="status">{report}</p>
          </div>
        )}
        {desktop && !demo && (
          <div>
            <button
              id="refresh-jobs"
              disabled={(!data && !error) || refreshing}
              onClick={refreshJobs}
            >
              {refreshing ? 'Refreshing jobs…' : 'Refresh jobs'}
            </button>
            <p role="status">{refreshing ? 'Checking job sources…' : report}</p>
            <label>
              <input
                type="checkbox"
                checked={enabled}
                disabled={career.busy}
                onChange={(e) =>
                  void career.save('jobRanking', { enabled: e.target.checked ? 'yes' : 'no' })
                }
              />
              Rank jobs with local AI
            </label>
            <p>
              {enabled ? ai.status : 'Using keyword ranking.'} <a href="#profile/ai">AI settings</a>
            </p>
            {enabled && ai.failure && <button onClick={ai.retry}>Retry AI ranking</button>}
            {enabled && ai.cacheError && (
              <p>Could not save AI results. They may need to be recalculated.</p>
            )}
            {enabled && (
              <details>
                <summary>How AI ranks jobs</summary>
                <p>
                  Your selected model compares job postings with excerpts from your profile and
                  selected résumé, ranking preferences and dismissal reasons. Windows protects
                  cached results for your account.
                </p>
                <p>
                  Experience counts for 30%, skills 25%, seniority 25%, career direction 15% and
                  industry 5%. Strong matches need 75/100 and at least 6/10 for both seniority and
                  direction. Check the original posting before applying.
                </p>
              </details>
            )}
          </div>
        )}
        {!publicDemo && (
          <p>
            Review a posting before adding it to {stageName('Saved')}. You apply on the employer’s
            site.
          </p>
        )}
        <PostingImport busy={busy} review={review} />
        <Market groups={openings} today={today} />
        <EmployerSignals jobs={openings} today={today} />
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
          <label>
            Learn from my activity
            <select
              value={mode}
              disabled={career.busy}
              onChange={(e) => void career.save('personalization', { mode: e.target.value })}
            >
              <option>Off</option>
              <option>Light</option>
              <option>Standard</option>
            </select>
          </label>
          <p>
            Saved immediately. Shared title words and skills from saved jobs, applications,
            interviews and favorites move similar openings up. Dismissals move them down. Light
            adjusts order by up to one point, Standard by up to three. Only current listings
            contribute favorite and dismissal signals. These adjustments affect keyword order and
            break AI score ties. Required checks always apply.
          </p>
          <p>
            {publicDemo
              ? 'Required filters apply in both modes. Simulated scores stay fixed when you edit your profile.'
              : 'Ranking uses the fields below and your selected resume. AI also uses your career profile.'}
          </p>
          {profile ? (
            <>
              <p>
                Profile · {profile.target} · {profile.location}
              </p>
              <button disabled={career.busy} onClick={useProfileValues}>
                Copy profile targets and skills
              </button>
            </>
          ) : (
            <a href="#profile">Set up a profile</a>
          )}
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
            {p.skills && (
              <p className="skill-readout">
                Ranking skills · {skillNames(p.skills).join(' · ') || 'Enter a skill name'}
                {p.skills.length > 500 && ' · Shorten the list to 500 characters to save.'}
              </p>
            )}
            <label>
              Work arrangement
              <select value={p.mode} onChange={(e) => change({ mode: e.target.value })}>
                <option value="">Any</option>
                {['Remote', 'Hybrid', 'On-site'].map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </select>
            </label>
            <fieldset>
              <legend>Required for daily picks</legend>
              <p>
                Unchecked fields are preferences. Unknown required conditions stay in All openings
                for review. Work eligibility always requires manual review.
              </p>
              {(['cad', 'location', 'mode', 'authorization'] as const).map((key, i) => (
                <label key={key}>
                  <input
                    type="checkbox"
                    checked={(p.required ?? []).includes(key)}
                    onChange={(e) =>
                      change({
                        required: e.target.checked
                          ? [...(p.required ?? []), key]
                          : (p.required ?? []).filter((k) => k !== key),
                      })
                    }
                  />
                  {['Salary', 'Region', 'Arrangement', 'Eligibility'][i]} required
                </label>
              ))}
            </fieldset>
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
                <button onClick={loadResumes}>Load resumes for local ranking</button>
              ))}
          </div>
          {libraryMessage && <p role="status">{libraryMessage}</p>}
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
              disabled={
                p.skills.length > 500 || !data || busy || (!!selected && loadedAt !== stamp)
              }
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
        <DiscoveryResults
          ai={ai.active}
          prepare={(job, expires) => startPreparation(job, expires, resume)}
          version={versions.find((v) => v.id === resume)}
          details={details}
          hidden={hidden}
          ranked={ranked}
          today={today}
          demo={demo}
          review={review}
          busy={busy}
        />
      </article>
    </>
  )
}
