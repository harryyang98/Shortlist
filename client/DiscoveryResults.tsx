import { useStageName } from './StageOptions.tsx'
import { useState } from 'react'
import { dailyMatches, type recommend } from './discovery.ts'
import { dayOf } from './openingGroups.ts'
import type { Job } from './rules.ts'
export function DiscoveryResults({
  ranked,
  today,
  demo,
  review,
  busy,
}: {
  ranked: ReturnType<typeof recommend>[]
  today: string
  demo: boolean
  review: (job: Job) => void
  busy: boolean
}) {
  const stageName = useStageName()
  const [daily, toggle] = useState(false)
  const [limit, more] = useState(10)
  const picks = dailyMatches(ranked, today)
  const visible = daily ? picks : ranked
  return (
    <>
      {' '}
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
                {tracked ? 'On board' : 'Review for ' + stageName('Saved')}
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
    </>
  )
}
