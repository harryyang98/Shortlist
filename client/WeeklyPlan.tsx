import { WeeklyGoals } from './WeeklyGoals.tsx'
import type { EventItem } from './agenda.ts'
import { useState } from 'react'
import { searchPlan } from './searchPlan.ts'
import type { ScheduleProps } from './Today.tsx'

export function WeeklyPlan({
  items,
  today,
  details,
  busy,
  events,
}: Pick<ScheduleProps, 'items' | 'today' | 'details' | 'busy'> & { events: EventItem[] }) {
  const { current, previous, actions, drafts, insight } = searchPlan(items, today, events)
  const [limit, more] = useState(3)
  const [count, expand] = useState(3)
  return (
    <article className="weekly-plan">
      <header>
        <h2>Your week</h2>
        <a href="#outcomes">Explore outcomes</a>
      </header>
      <div className="week-columns">
        <div>
          <table>
            <caption>Last seven days ending {today}</caption>
            <thead>
              <tr>
                <th scope="col">Activity</th>
                <th scope="col">Previous</th>
                <th scope="col">Latest</th>
              </tr>
            </thead>
            <tbody>
              {(
                [
                  ['Applications', 'recent'],
                  ['Human replies', 'received'],
                  ['Interviews attended', 'rounds'],
                  ['First offers', 'offersThisWeek'],
                ] as const
              ).map(([label, key]) => (
                <tr key={key}>
                  <th scope="row">{label}</th>
                  <td>{previous[key]}</td>
                  <td>{current[key]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <WeeklyGoals items={items} today={today} />
          <p>{insight}</p>
          <small>
            Channel comparisons use submissions from 14 to 90 days ago and need five per group.
          </small>
        </div>
        <div>
          <h3>Next priorities</h3>
          {actions.slice(0, count).map(({ event, title, reason }) => (
            <button
              type="button"
              key={event.index + '-' + event.round}
              disabled={busy}
              onClick={() => details(event.index, event.kind === 'Interview' ? event : undefined)}
            >
              <span>
                {title} · {items[event.index].job.company}
              </span>
              <small>
                {reason} · {items[event.index].job.role}
              </small>
            </button>
          ))}
          {actions.length > count && (
            <button type="button" onClick={() => expand(count + 5)}>
              More priorities
            </button>
          )}
          {!actions.length && (
            <p>
              No interviews or saved application deadlines in the next seven days.{' '}
              <a href="#discover">Review openings</a>
            </p>
          )}
          <h3>Suggested follow-ups · {drafts.length}</h3>
          {drafts.slice(0, limit).map(({ row, index, draft }) => (
            <button
              type="button"
              disabled={busy}
              key={row.id}
              onClick={() =>
                details(index, { index, kind: 'Follow-up', title: draft.title, day: draft.due })
              }
            >
              <span>
                {draft.title} · {row.job.company}
              </span>
              <small>
                {row.job.role} · {draft.reason}
              </small>
            </button>
          ))}
          {drafts.length > limit && (
            <button type="button" onClick={() => more(limit + 5)}>
              More follow-ups
            </button>
          )}
          {!drafts.length && <p>No messages suggested today.</p>}
        </div>
      </div>
    </article>
  )
}
