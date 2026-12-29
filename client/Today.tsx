import { agenda, upcoming, type Match, type EventItem } from './agenda.ts'
import { dailyMatches } from './discovery.ts'
import type { ApplicationRow, Job } from './rules.ts'
export type ScheduleProps = {
  items: ApplicationRow[]
  extra: EventItem[]
  ranked: Match[]
  today: string
  busy: boolean
  quick: (event: EventItem, postpone: boolean) => void
  details: (i: number, event?: EventItem) => void
  review: (j: Job, expires?: string) => void
}
export function EventList({
  events,
  quick,
  items,
  review,
  details,
  busy,
  today,
}: ScheduleProps & { events: EventItem[] }) {
  return (
    <>
      {events.map((e, i) => {
        if (e.route)
          return (
            <div key={i} className="agenda-line">
              <div>
                <small className={e.day < today ? 'alert' : ''}>
                  {e.day} · {e.kind}
                </small>
                <strong>{e.title}</strong>
              </div>
              <a href={'#' + e.route + '/' + e.recordId}>Open {e.route}</a>
            </div>
          )
        const meeting =
          e.kind === 'Interview' && e.round !== undefined
            ? items[e.index].rounds[e.round].meeting
            : null
        const job = e.match?.job ?? items[e.index].job
        return (
          <div className="agenda-line" key={i}>
            <div>
              <small className={e.day < today && e.kind === 'Follow-up' ? 'alert' : ''}>
                {e.day < today && e.kind !== 'Reapply' ? 'Overdue · ' : ''}
                {e.day === today ? 'Today' : e.day} · {e.kind}
              </small>
              <strong>{e.title}</strong>
              <p>
                {job.company} · {job.role}
              </p>
              {e.conflict && <strong className="alert">Overlaps another interview</strong>}
              {meeting?.link && /^https:\/\//i.test(meeting.link) && (
                <a href={meeting.link} target="_blank" rel="noopener noreferrer">
                  Join meeting ↗
                </a>
              )}
              {['Task', 'Follow-up'].includes(e.kind) && (
                <div className="task-actions">
                  <button disabled={busy} onClick={() => quick(e, false)}>
                    Complete
                  </button>
                  <button disabled={busy || e.day === '9999-12-31'} onClick={() => quick(e, true)}>
                    Postpone
                  </button>
                </div>
              )}
              {e.kind === 'Deadline' && !e.match && e.day < today && (
                <button disabled={busy} onClick={() => quick(e, false)}>
                  Clear expired date
                </button>
              )}
            </div>
            <button
              aria-label={
                (e.match ? 'Review' : 'Details') +
                ' for ' +
                job.role +
                ' at ' +
                job.company +
                ' · ' +
                e.title
              }
              disabled={busy}
              onClick={() =>
                e.match
                  ? review(e.match.job, e.match.listing.opening.expires?.slice(0, 10))
                  : details(e.index, e)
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
  const events = upcoming(agenda(items, ranked, props.extra), today)
  const picks = dailyMatches(ranked, today).slice(0, 3)
  return (
    <>
      <article className="start">
        <details open={!items.length}>
          <summary>Getting started · Track your first application</summary>
          <ol>
            <li>
              <a href="#profile">Choose a target role</a> and add skills. Copy them into Discover
              under ranking preferences.
            </li>
            <li>
              <a href="#discover">Review openings</a> or use Add job. Save the posting and deadline.
            </li>
            <li>
              Open a role in <a href="#applications">Applications</a>. Select materials and enter
              the actual submission date when you apply.
            </li>
            <li>Add a task with a due date in Details. Return here to see your next seven days.</li>
          </ol>
        </details>
      </article>
      <section className="today">
        <article>
          <h2>
            Next seven days <small>{events.length}</small>
          </h2>
          <p>
            Starting {today} · Includes expired saved postings, overdue tasks and follow-ups and
            recent reapply dates.
          </p>
          {!events.length && (
            <p>No scheduled actions. Add a task, interview or follow-up in application details.</p>
          )}
          <EventList {...props} events={events} />
        </article>
        <article>
          <h2>
            Top matches <small>{picks.length}</small>
          </h2>
          <p>{feed || 'New in the last seven days · Up to three picks'}</p>
          {!feed && !picks.length && <p>No new matches. Check your preferences in Discover.</p>}
          {picks.map(({ job, listing, warnings }, i) => (
            <div key={i} className="agenda-line">
              <div>
                <strong>{job.role}</strong>
                <p>{job.company}</p>
                <small>{warnings.join(' · ')}</small>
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
    </>
  )
}
