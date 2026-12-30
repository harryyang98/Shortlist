import { FitReview } from './FitReview.tsx'
import { Bookmark, EyeOff, ArrowUpRight } from 'lucide-react'
import { useCareer } from './Career.tsx'
import { identity } from './feedback.ts'
import { useStageName } from './StageOptions.tsx'
import { useState } from 'react'
import { dailyMatches, type recommend } from './discovery.ts'
import { dayOf } from './openingGroups.ts'
import type { Job } from './rules.ts'
export function DiscoveryResults({
  ai,
  prepare,
  version,
  details,
  hidden,
  ranked,
  today,
  demo,
  review,
  busy,
}: {
  ai: boolean
  prepare: (job: Job, expires: string) => void
  version?: { name: string; version: number; body: string }
  details: (i: number) => void
  hidden: ReturnType<typeof recommend>[]
  ranked: ReturnType<typeof recommend>[]
  today: string
  demo: boolean
  review: (job: Job, expires?: string) => void
  busy: boolean
}) {
  const career = useCareer()
  const flags = career.data.feedback?.values ?? {}
  function flag(key: string, value: string) {
    const next = { ...flags }
    if (value) next[key] = value
    else delete next[key]
    void career.save('feedback', next)
  }
  const [order, sort] = useState('Recommended')
  const [favorites, only] = useState(false)
  const [strong, filterStrong] = useState(false)
  const [dismiss, setDismiss] = useState('')
  const stageName = useStageName()
  const [daily, toggle] = useState(false)
  const [limit, more] = useState(10)
  const picks = dailyMatches(ranked, today)
  const [query, search] = useState('')
  const [arrangement, chooseMode] = useState('')
  const group = favorites
    ? ranked.filter((m) => flags[identity(m)] === 'favorite')
    : daily
      ? picks
      : ranked
  const visible = group.filter(
    ({ listing: { opening: o }, fit }) =>
      (!ai || !strong || !!fit?.strong) &&
      (!arrangement || arrangement === o.mode) &&
      [o.company, o.role, o.location, o.description]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  )
  if (!daily && order === 'Newest')
    visible.sort((a, b) => b.listing.first.localeCompare(a.listing.first))
  if (!daily && order === 'Closing soon')
    visible.sort((a, b) => {
      const end = (m: typeof a) => (m.expired ? 'Z' : m.listing.opening.expires || 'Y')
      return end(a).localeCompare(end(b))
    })
  return (
    <>
      {' '}
      <div className="daily" id="opening-results" tabIndex={-1}>
        <button
          aria-pressed={!daily && !favorites && !(ai && strong)}
          onClick={() => {
            filterStrong(false)
            only(false)
            toggle(false)
          }}
        >
          All openings
        </button>
        {ai && (
          <button
            aria-pressed={strong}
            onClick={() => {
              only(false)
              toggle(false)
              filterStrong(true)
              more(10)
            }}
          >
            Strong matches · {ranked.filter((m) => m.fit?.strong).length}
          </button>
        )}
        <button
          aria-pressed={daily}
          onClick={() => {
            filterStrong(false)
            only(false)
            toggle(true)
          }}
        >
          Today's picks · {picks.length}
        </button>
        <button
          aria-pressed={favorites}
          onClick={() => {
            filterStrong(false)
            only(true)
            toggle(false)
          }}
        >
          Favorites
        </button>
      </div>
      <div className="opening-filters">
        <input
          type="search"
          aria-label="Find openings"
          placeholder="Filter by role, company, skill or location"
          value={query}
          onChange={(e) => {
            search(e.target.value)
            more(10)
          }}
        />
        <select
          aria-label="Filter openings by work arrangement"
          value={arrangement}
          onChange={(e) => {
            chooseMode(e.target.value)
            more(10)
          }}
        >
          <option value="">All work arrangements</option>
          {['Remote', 'Hybrid', 'On-site'].map((mode) => (
            <option key={mode}>{mode}</option>
          ))}
        </select>
        <button
          disabled={!arrangement && !query}
          onClick={() => {
            search('')
            chooseMode('')
            more(10)
          }}
        >
          Reset filters
        </button>
      </div>
      {!daily && (
        <label className="opening-order">
          Sort openings
          <select
            value={order}
            onChange={(e) => {
              sort(e.target.value)
              more(10)
            }}
          >
            <option>Recommended</option>
            <option>Newest</option>
            <option>Closing soon</option>
          </select>
        </label>
      )}
      {(arrangement || query) && (
        <p role="status">
          {visible.length} of {group.length} openings match your filters
        </p>
      )}
      {Object.keys(flags).length > 0 && (
        <details>
          <summary>Hidden openings · {hidden.length}</summary>
          {hidden.map((m) => (
            <p key={identity(m)}>
              {m.job.company} · {m.job.role}{' '}
              {flags[identity(m)] !== 'hidden' && <span>{flags[identity(m)]} </span>}
              <button disabled={career.busy} onClick={() => flag(identity(m), '')}>
                Restore opening
              </button>
            </p>
          ))}
          <button
            disabled={career.busy}
            onClick={() => {
              if (confirm('Clear all hidden and favorite choices?'))
                void career.save('feedback', {})
            }}
          >
            Clear feedback
          </button>
        </details>
      )}
      {favorites && !group.length && <p>No favorites available.</p>}
      {daily && (
        <p>
          {today} · Up to ten matches first seen in seven days,{' '}
          {ai ? 'strongest AI scores first' : 'with today’s openings first'}. Already tracked roles
          and active cooldowns are excluded.{' '}
          {!picks.length && 'Adjust preferences or check back for new roles.'}
        </p>
      )}
      {visible.slice(0, limit).map((m) => {
        const { listing, job, tracked, reasons } = m
        const key = identity(m)
        const favorite = flags[key] === 'favorite'
        const j = listing.opening
        return (
          <section className="opening" key={listing.source + ':' + j.id}>
            <header>
              <span className="monogram">{j.company.slice(0, 2).toUpperCase()}</span>
              <div>
                <b>{j.role}</b>
                <p>
                  {j.company} · {j.location} · {j.mode}
                </p>
              </div>
              <button
                disabled={tracked || busy}
                onClick={() => review(job, listing.opening.expires?.slice(0, 10))}
              >
                <ArrowUpRight />
                {tracked ? 'On board' : 'Review for ' + stageName('Saved')}
              </button>
            </header>
            {m.fit && (
              <div className="job-fit">
                <b>
                  {demo ? 'Simulated AI fit' : 'AI fit'} · {m.fit.score}/100 ·{' '}
                  {m.fit.strong ? 'Strong match' : m.fit.score >= 50 ? 'Review fit' : 'Weak match'}
                </b>
                <p>{m.fit.reason}</p>
                <p>Check · {m.fit.gap}</p>
                <details>
                  <summary>Score breakdown</summary>
                  <p>
                    Experience {m.fit.experience}/10 · Skills {m.fit.skills}/10 · Seniority{' '}
                    {m.fit.seniority}/10 · Direction {m.fit.direction}/10 · Industry{' '}
                    {m.fit.industry}/10
                  </p>
                </details>
              </div>
            )}
            <div className="daily">
              {!tracked && !m.expired && !m.until && !m.reviewRequired && !m.excluded && (
                <button
                  type="button"
                  disabled={busy}
                  className="prepare-opening"
                  onClick={() => prepare(job, j.expires?.slice(0, 10) ?? '')}
                >
                  Save &amp; prepare
                  {version ? ' with ' + version.name + ' v' + version.version : ''}
                </button>
              )}
              <button
                disabled={career.busy}
                aria-pressed={favorite}
                onClick={() => flag(key, favorite ? '' : 'favorite')}
              >
                <Bookmark />
                {favorite ? 'Remove favorite' : 'Favorite'}
              </button>
              <button
                disabled={career.busy}
                onClick={() => (ai ? setDismiss(dismiss === key ? '' : key) : flag(key, 'hidden'))}
              >
                <EyeOff />
                Not interested
              </button>
              {ai && dismiss === key && (
                <>
                  {['Wrong seniority', 'Wrong role', 'Wrong skills', 'Hide without reason'].map(
                    (reason) => (
                      <button
                        key={reason}
                        disabled={career.busy}
                        onClick={() => {
                          setDismiss('')
                          flag(key, reason === 'Hide without reason' ? 'hidden' : reason)
                        }}
                      >
                        {reason}
                      </button>
                    ),
                  )}
                </>
              )}
            </div>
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
            {m.possibleCopy !== undefined && (
              <p className="possible-copy">
                Possible repost · The company, title and description match a saved posting. Check
                the location and requisition.
                <button type="button" disabled={busy} onClick={() => details(m.possibleCopy!)}>
                  Compare with board
                </button>
              </p>
            )}
            <div className="tags">
              {(m.excluded || m.reviewRequired) && (
                <strong>{m.excluded ? 'Outside requirements' : 'Review required'}</strong>
              )}
              {m.warnings.map((w) => (
                <span key={w}>{w}</span>
              ))}
              {reasons
                .filter((r) => !m.factors.some((f) => f.reason === r))
                .map((r) => (
                  <span key={r}>{r}</span>
                ))}
            </div>
            <FitReview
              discovery
              posting={job.jd}
              resume={version?.body ?? ''}
              hold={
                tracked
                  ? 'Already on your board'
                  : m.expired
                    ? 'Posting expired'
                    : m.until
                      ? 'Wait until ' + m.until
                      : m.excluded
                        ? 'Outside your required preferences'
                        : m.reviewRequired
                          ? 'Resolve the posting checks first'
                          : undefined
              }
            />
            {m.patterns.length > 0 && (
              <details className="pattern">
                <summary>
                  Activity adjustment · {m.adjustment > 0 ? '+' : ''}
                  {m.adjustment}
                </summary>
                <p>
                  Base score {m.score} · Ordering score {m.score + m.adjustment}
                </p>
                {m.patterns.map((p) => (
                  <p key={p}>{p}</p>
                ))}
                <p>Based on up to three shared signals. Change this under Ranking preferences.</p>
              </details>
            )}
            <details className="match-score">
              <summary>
                {ai && 'Keyword score · '}
                {m.score} points ·{' '}
                {m.factors
                  .slice(0, 2)
                  .map((f) => f.reason)
                  .join(' · ') || 'How this ranks'}
              </summary>
              {m.factors.map((f) => (
                <p key={f.reason}>
                  <strong>
                    {f.points > 0 ? '+' : ''}
                    {f.points}
                  </strong>{' '}
                  {f.reason}
                </p>
              ))}
              <p>
                Daily picks need {ai ? 'a strong AI match' : 'at least 5 points'}, a first sighting
                in the last seven days and no holds, expiry or required checks.
              </p>
            </details>
            <details>
              <summary>Posting excerpt</summary>
              <p>{j.description}</p>
            </details>
          </section>
        )
      })}
      {limit < visible.length && <button onClick={() => more(limit + 10)}>Show more jobs</button>}
    </>
  )
}
