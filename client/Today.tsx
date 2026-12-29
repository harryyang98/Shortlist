import { agenda, upcoming, type Match, type EventItem } from './agenda.ts'
import { dailyMatches } from './discovery.ts'
import type { ApplicationRow, Job } from './rules.ts'
export type ScheduleProps = {
  items: ApplicationRow[]
  ranked: Match[]
  today: string
  busy: boolean
  details: (i: number) => void
  review: (j: Job, expires?: string) => void
}
export function EventList({
  events,
  items,
  review,
  details,
  busy,
  today,
}: ScheduleProps & { events: EventItem[] }) {
  return (
    <>
      {events.map((e, i) => {
        const job = e.match?.job ?? items[e.index].job
        return (
          <div className="agenda-line" key={i}>
            <div>
              <small className={e.day < today && e.kind === 'Follow-up' ? 'alert' : ''}>
                {e.day === today ? 'Today' : e.day} · {e.kind}
              </small>
              <strong>{e.title}</strong>
              <p>
                {job.company} · {job.role}
              </p>
            </div>
            <button
              disabled={busy}
              onClick={() =>
                e.match
                  ? review(e.match.job, e.match.listing.opening.expires?.slice(0, 10))
                  : details(e.index)
              }
            >
              {e.match ? 'Review' : 'Details'}
            </button>
          </div>
        )
      })}
    </>
  )
}
export function Today(props: ScheduleProps & { feed: string }) {
  const { items, ranked, today, review, busy, feed } = props
  const events = upcoming(agenda(items, ranked), today)
  const picks = dailyMatches(ranked, today)
  return (
    <section className="today">
      <article>
        <h2>
          Next seven days <small>{events.length}</small>
        </h2>
        <p>Starting {today} · Includes overdue tasks and follow-ups and recent reapply dates.</p>
        {!events.length && (
          <p>No scheduled actions. Add a task, interview or follow-up in application details.</p>
        )}
        <EventList {...props} events={events} />
      </article>
      <article>
        <h2>
          Top matches <small>{picks.length}</small>
        </h2>
        <p>{feed || 'New in the last seven days · Up to ten picks'}</p>
        {!feed && !picks.length && <p>No new matches. Check your preferences in Discover.</p>}
        {picks.map(({ job, listing }, i) => (
          <div key={i} className="agenda-line">
            <div>
              <strong>{job.role}</strong>
              <p>{job.company}</p>
            </div>
            <button
              disabled={busy}
              onClick={() => review(job, listing.opening.expires?.slice(0, 10))}
            >
              Review
            </button>
          </div>
        ))}
        <a href="#discover">Browse openings →</a>
      </article>
    </section>
  )
}
