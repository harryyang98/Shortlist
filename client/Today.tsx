import {
  CalendarDays,
  CalendarCheck2,
  ListChecks,
  BriefcaseBusiness,
  Handshake,
  Sparkles,
  ArrowRight,
  Clock3,
  Mail,
  Video,
  Check,
  BookOpen,
  ChevronRight,
} from 'lucide-react'
import { EmailImport } from './Intake.tsx'
import { WeeklyPlan } from './WeeklyPlan.tsx'
import { kindOf } from './stages.ts'
import { shiftDay, agenda, upcoming, type Match, type EventItem } from './agenda.ts'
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
          <div className="agenda-line" data-kind={e.kind} key={i}>
            <span className="event-glyph">
              {e.kind === 'Interview' ? (
                <Video />
              ) : e.kind === 'Follow-up' ? (
                <Mail />
              ) : e.kind === 'Task' ? (
                <ListChecks />
              ) : (
                <Clock3 />
              )}
            </span>
            <div className="event-content">
              <small
                data-kind={e.kind}
                className={e.day < today && e.kind === 'Follow-up' ? 'alert' : ''}
              >
                {e.day < today && e.kind !== 'Reapply' ? 'Overdue · ' : ''}
                {e.day === today
                  ? 'Today'
                  : e.day === shiftDay(today, 1)
                    ? 'Tomorrow · ' + e.day
                    : e.day}{' '}
                · {e.kind}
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
                    <Check />
                    Complete
                  </button>
                  <button disabled={busy || e.day === '9999-12-31'} onClick={() => quick(e, true)}>
                    <Clock3 />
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
              <ChevronRight />
            </button>
          </div>
        )
      })}
    </>
  )
}
export function Today(props: ScheduleProps & { feed: string }) {
  const { items, ranked, today, review, busy, feed, details } = props
  const events = upcoming(agenda(items, ranked, props.extra), today)
  const active = items.filter((r) =>
    ['Applied', 'Interview', 'Offer'].includes(kindOf(r.job.stage)),
  ).length
  const stats = [
    {
      label: 'Active applications',
      value: active,
      icon: BriefcaseBusiness,
      href: '#applications',
      hint: 'Applied through offer',
    },
    {
      label: 'Interviews',
      value: events.filter((e) => e.kind === 'Interview').length,
      icon: CalendarCheck2,
      href: '#calendar',
      hint: 'Next seven days',
    },
    {
      label: 'Open tasks',
      value: events.filter((e) => ['Task', 'Follow-up'].includes(e.kind)).length,
      icon: ListChecks,
      href: '#calendar',
      hint: '7 days, including overdue',
    },
    {
      label: 'Offer stage',
      value: items.filter((r) => kindOf(r.job.stage) === 'Offer').length,
      icon: Handshake,
      href: '#offers',
      hint: 'On your board',
    },
  ]
  const picks = dailyMatches(ranked, today).slice(0, 3)
  return (
    <>
      <div className="stats">
        {stats.map(({ label, icon: Icon, value, href, hint }) => (
          <a key={label} href={href}>
            <span className="tile">
              <Icon />
            </span>
            <span>{label}</span>
            <b>{value}</b>
            <small>{hint}</small>
          </a>
        ))}
      </div>
      {items.length > 0 && <EmailImport {...{ items, today, details, busy }} />}
      <section className="today day-view">
        <article className="agenda">
          <header>
            <h2>
              <CalendarDays />
              Next seven days <small>{events.length}</small>
            </h2>
            <a href="#calendar">
              View calendar <ArrowRight />
            </a>
          </header>
          {!events.length && (
            <p>No scheduled actions. Add a task, interview or follow-up in application details.</p>
          )}
          <div aria-live="polite">
            {Array.from(new Set(events.map((e) => (e.day < today ? 'overdue' : e.day)))).map(
              (day) => {
                const group = events.filter((e) =>
                  day === 'overdue' ? e.day < today : e.day === day,
                )
                return (
                  <section key={day} className="agenda-day">
                    <h3>
                      {day === 'overdue'
                        ? 'Earlier'
                        : day === today
                          ? 'Today'
                          : day === shiftDay(today, 1)
                            ? 'Tomorrow'
                            : day}{' '}
                      <small>{group.length}</small>
                    </h3>
                    <EventList {...props} events={group} />
                  </section>
                )
              },
            )}
          </div>
        </article>
        <article className="matches">
          <h2>
            <Sparkles />
            Top matches <small>{picks.length}</small>
          </h2>
          <p>{feed || 'Recent openings based on your preferences'}</p>
          {!feed && !picks.length && <p>No new matches. Check your preferences in Discover.</p>}
          {picks.map(({ job, listing, warnings }, i) => (
            <div key={i} className="match-entry">
              <span className="monogram">{job.company.slice(0, 2).toUpperCase()}</span>
              <div>
                <strong>{job.role}</strong>
                <p>{job.company}</p>
                <small>
                  {[listing.opening.mode, listing.opening.location].filter(Boolean).join(' · ')}
                </small>
                {!!warnings.length && <p className="alert">{warnings.join(' · ')}</p>}
              </div>
              <button
                disabled={busy}
                onClick={() => review(job, listing.opening.expires?.slice(0, 10))}
              >
                Review
              </button>
            </div>
          ))}
          <a href="#discover">
            Browse openings <ArrowRight />
          </a>
        </article>
      </section>
      <WeeklyPlan {...{ items, today, busy, details, events }} />
      <article className={items.length ? 'start' : 'start first-job'}>
        <details open={!items.length}>
          <summary>
            <BookOpen />
            Getting started · Track your first application
          </summary>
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
    </>
  )
}
