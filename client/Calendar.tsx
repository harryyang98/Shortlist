import { useState } from 'react'
import { agenda, monthDays } from './agenda.ts'
import { EventList, type ScheduleProps } from './Today.tsx'

export function Calendar(props: ScheduleProps & { active: boolean }) {
  const [selection, choose] = useState('')
  const [filter, setFilter] = useState('')
  if (!props.active) return null
  const selected = selection || props.today
  const { days, leading } = monthDays(selected)
  const events = agenda(props.items, props.ranked, props.extra).filter(
    (e) => !filter || filter === e.kind,
  )
  const counts = new Map<string, number>()
  for (const e of events) counts.set(e.day, (counts.get(e.day) ?? 0) + 1)
  function move(n: number) {
    const next = monthDays(selected, n).days
    choose(next.find((day) => counts.has(day)) ?? next[0])
  }
  const visible = events.filter((e) => e.day === selected)
  const month = new Date(selected).toLocaleDateString('en', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
  return (
    <section className="today calendar">
      <article>
        <header>
          <h2 aria-live="polite">{month}</h2>
          <div className="month-controls">
            <button
              disabled={selected.startsWith('0001-01')}
              aria-label="Previous month"
              onClick={() => move(-1)}
            >
              ‹
            </button>
            <button onClick={() => choose('')}>Today</button>
            <button
              disabled={selected.startsWith('9999-12')}
              aria-label="Next month"
              onClick={() => move(1)}
            >
              ›
            </button>
          </div>
        </header>
        <label>
          Show events
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">All events</option>
            {['Interview', 'Task', 'Follow-up', 'Reapply', 'Deadline', 'Contact', 'Offer'].map(
              (kind) => (
                <option key={kind}>{kind}</option>
              ),
            )}
          </select>
        </label>
        {filter && <button onClick={() => setFilter('')}>Reset filters</button>}
        <div className="month-grid">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((x) => (
            <span key={x}>{x}</span>
          ))}
          {days.map((day, i) => (
            <button
              key={day}
              style={i === 0 ? { gridColumnStart: leading + 1 } : undefined}
              aria-label={day + ' · ' + (counts.get(day) ?? 0) + ' events'}
              aria-pressed={day === selected}
              aria-current={day === props.today ? 'date' : undefined}
              onClick={() => choose(day)}
            >
              {i + 1}
              <b>{counts.get(day) ?? ''}</b>
            </button>
          ))}
        </div>
        <p>Numbers below each date count events. Listing deadlines use the source date.</p>
      </article>
      <article>
        <h2>
          {selected} <small>{visible.length}</small>
        </h2>
        {!visible.length && <p>No matching events on this day.</p>}
        <EventList {...props} events={visible} />
      </article>
    </section>
  )
}
