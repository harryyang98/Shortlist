import { kindOf } from './stages.ts'
import { useState } from 'react'
import { ArrowRight, CalendarDays, ChevronRight } from 'lucide-react'
import { useCareer } from './Career.tsx'
import { priorityPlan, type Priority } from './priorities.ts'
import { progressFor, type Goals } from './coaching.ts'
import type { ScheduleProps } from './Today.tsx'
import type { EventItem, Match } from './agenda.ts'

export function DailyPlan({
  items,
  today,
  details,
  review,
  busy,
  events,
  picks,
}: Pick<ScheduleProps, 'items' | 'today' | 'details' | 'review' | 'busy'> & {
  events: EventItem[]
  picks: Match[]
}) {
  const { data } = useCareer()
  const { plan, ready, followUps } = priorityPlan(items, events, picks, today)
  const [limit, show] = useState(3)
  const first = plan[0]
  const name = data.profile?.values.name?.trim().split(/\s+/)[0]
  const goals = data.goals?.values as Goals | undefined
  const progress = goals && progressFor(items, today, goals)
  function run(p: Priority) {
    const e = p.event
    if (e?.route) location.hash = e.route + '/' + e.recordId
    else if (p.match) review(p.match.job, p.match.listing.opening.expires?.slice(0, 10))
    else details(p.index, e?.kind === 'Deadline' ? undefined : e)
  }
  const active = items.filter((r) =>
    ['Applied', 'Interview', 'Offer'].includes(kindOf(r.job.stage)),
  ).length
  const interviews = events.filter((e) => e.kind === 'Interview').length
  return (
    <section className="daily-plan" aria-label="Daily action plan">
      <div className="first-action">
        <div>
          <CalendarDays size={18} /> {name ? name + '’s priorities' : 'Your priorities'} ·{' '}
          {plan.length} {plan.length === 1 ? 'action' : 'actions'}
        </div>
        <h2>{first?.title ?? 'Find your next opening'}</h2>
        <p>{first?.reason ?? 'Set your preferences and save a role to start preparing.'}</p>
        {first ? (
          <button type="button" disabled={busy} onClick={() => run(first)}>
            {first.action} <ArrowRight size={16} />
          </button>
        ) : (
          <a href="#discover">
            Find jobs <ArrowRight size={16} />
          </a>
        )}
      </div>
      <div className="next-actions">
        <h3>Up next</h3>
        {plan.slice(1, limit).map((p, i) => (
          <button type="button" key={i} disabled={busy} onClick={() => run(p)}>
            <span>
              <strong>{p.title}</strong>
              <span>
                {p.reason} · {p.action}
              </span>
            </span>
            <ChevronRight size={18} />
          </button>
        ))}
        {plan.length <= 1 && (
          <p>
            No other priorities. <a href="#calendar">Check your calendar</a>
          </p>
        )}
        {plan.length > limit && (
          <button type="button" className="plan-more" onClick={() => show(limit + 5)}>
            Show more priorities
          </button>
        )}
        {limit > 3 && (
          <button type="button" className="plan-more" onClick={() => show(3)}>
            Show fewer
          </button>
        )}
      </div>
      <div className="plan-totals">
        <a href="#applications">
          <b>{active}</b> Active
        </a>
        <a href="#discover">
          <b>{picks.length}</b> Daily picks
        </a>
        <button
          type="button"
          disabled={!ready || busy}
          onClick={() => {
            const p = plan.find((p) => p.prepared)
            if (p) run(p)
          }}
        >
          <b>{ready}</b> Prepared
        </button>
        <a href="#calendar">
          <b>{interviews}</b> Interviews in 7 days
        </a>
        <button
          type="button"
          onClick={() => document.querySelector('.weekly-plan')?.scrollIntoView({ block: 'start' })}
        >
          <b>{followUps}</b> Suggested emails
        </button>
        <button
          type="button"
          onClick={() => document.querySelector('.goal-plan')?.scrollIntoView({ block: 'center' })}
        >
          {goals && progress ? (
            <>
              <b>
                {progress.recent}/{goals.applications}
              </b>{' '}
              Weekly applications
            </>
          ) : (
            'Plan weekly goals'
          )}
        </button>
      </div>
    </section>
  )
}
