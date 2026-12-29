import { useCareer } from './Career.tsx'
import { identity } from './feedback.ts'
import { useStageName } from './StageOptions.tsx'
import { useState } from 'react'
import { dailyMatches, type recommend } from './discovery.ts'
import { dayOf } from './openingGroups.ts'
import type { Job } from './rules.ts'
export function DiscoveryResults({
  hidden,
  ranked,
  today,
  demo,
  review,
  busy,
}: {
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
  const [favorites, only] = useState(false)
  const stageName = useStageName()
  const [daily, toggle] = useState(false)
  const [limit, more] = useState(10)
  const picks = dailyMatches(ranked, today)
  const visible = favorites
    ? ranked.filter((m) => flags[identity(m)] === 'favorite')
    : daily
      ? picks
      : ranked
  return (
    <>
      {' '}
      <div className="daily">
        <button
          aria-pressed={!daily && !favorites}
          onClick={() => {
            only(false)
            toggle(false)
          }}
        >
          All openings
        </button>
        <button
          aria-pressed={daily}
          onClick={() => {
            only(false)
            toggle(true)
          }}
        >
          Today's picks · {picks.length}
        </button>
        <button
          aria-pressed={favorites}
          onClick={() => {
            only(true)
            toggle(false)
          }}
        >
          Favorites
        </button>
      </div>
      {Object.keys(flags).length > 0 && (
        <details>
          <summary>Hidden openings · {hidden.length}</summary>
          {hidden.map((m) => (
            <p key={identity(m)}>
              {m.job.company} · {m.job.role}{' '}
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
      {favorites && !visible.length && <p>No favorites available.</p>}
      {daily && (
        <p>
          {today} · Up to ten matches first seen in seven days, with today’s openings first. Already
          tracked roles and active cooldowns are excluded.{' '}
          {!picks.length && 'Adjust preferences or check back for new roles.'}
        </p>
      )}
      {visible.slice(0, limit).map((m) => {
        const { listing, job, tracked, reasons } = m
        const key = identity(m)
        const favorite = flags[key] === 'favorite'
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
              <button
                disabled={tracked || busy}
                onClick={() => review(job, listing.opening.expires?.slice(0, 10))}
              >
                {tracked ? 'On board' : 'Review for ' + stageName('Saved')}
              </button>
            </header>
            <div className="daily">
              <button
                disabled={career.busy}
                aria-pressed={favorite}
                onClick={() => flag(key, favorite ? '' : 'favorite')}
              >
                {favorite ? 'Remove favorite' : 'Favorite'}
              </button>
              <button disabled={career.busy} onClick={() => flag(key, 'hidden')}>
                Not interested
              </button>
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
            <div className="tags">
              {(m.excluded || m.reviewRequired) && (
                <strong>{m.excluded ? 'Outside requirements' : 'Review required'}</strong>
              )}
              {m.warnings.map((w) => (
                <span key={w}>{w}</span>
              ))}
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
    </>
  )
}
