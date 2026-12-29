import { useState } from 'react'
import type { Meeting, Round } from './rules.ts'
import { instant, calendarFile } from './meeting.ts'
import { downloadJson } from './download.ts'
export function MeetingEditor({
  round,
  title,
  version,
  update,
}: {
  round: Round
  title: string
  version: number
  update: (m: Meeting) => void
}) {
  const [id] = useState(() => crypto.randomUUID())
  const m = round.meeting ?? {
    id,
    time: '',
    zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    minutes: 60,
    link: '',
    place: '',
    interviewer: '',
  }
  const time = instant(round.date, m)
  const valid =
    m.minutes > 0 &&
    m.minutes <= 1440 &&
    Number.isInteger(m.minutes) &&
    (!m.link || /^https:\/\//i.test(m.link))
  return (
    <details>
      <summary>Time, meeting and calendar export</summary>
      <div className="pair">
        <label>
          Start time
          <input
            type="time"
            value={m.time}
            onChange={(e) => update({ ...m, time: e.target.value })}
          />
        </label>
        <label>
          Minutes
          <input
            type="number"
            min={1}
            max={1440}
            required
            value={m.minutes || ''}
            onChange={(e) => update({ ...m, minutes: Number(e.target.value) })}
          />
        </label>
      </div>
      <label>
        Time zone
        <select value={m.zone} onChange={(e) => update({ ...m, zone: e.target.value })}>
          {[...new Set(['UTC', m.zone, ...Intl.supportedValuesOf('timeZone')])].map((z) => (
            <option key={z}>{z}</option>
          ))}
        </select>
      </label>
      {time ? (
        <p>Your local time · {time.toLocaleString()}</p>
      ) : (
        m.time && <p role="alert">Choose a unique time outside a daylight-saving transition.</p>
      )}
      <label>
        Meeting link
        <input
          type="url"
          pattern="https://.*"
          maxLength={1500}
          value={m.link}
          onChange={(e) => update({ ...m, link: e.target.value })}
        />
      </label>
      <label>
        Location or room
        <input
          maxLength={250}
          value={m.place}
          onChange={(e) => update({ ...m, place: e.target.value })}
        />
      </label>
      <label>
        Interviewer
        <input
          maxLength={120}
          value={m.interviewer}
          onChange={(e) => update({ ...m, interviewer: e.target.value })}
        />
      </label>
      <button
        type="button"
        disabled={!time || !valid}
        onClick={() =>
          downloadJson(
            new Blob([calendarFile(round, title, version)], { type: 'text/calendar' }),
            'interview.ics',
          )
        }
      >
        Download calendar event (.ics)
      </button>
      <p>
        Enter the date, start time and time zone. Open the downloaded file in Apple Calendar or
        Outlook, or import it in Google Calendar. Save details here too. This is a one-time copy.
        Changes won’t sync.
      </p>
    </details>
  )
}
