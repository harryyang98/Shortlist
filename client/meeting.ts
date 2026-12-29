import type { Meeting, Round } from './rules.ts'
export function instant(day: string, m: Meeting) {
  if (!m.time || !day) return null
  try {
    const fmt = new Intl.DateTimeFormat('sv-SE', {
      timeZone: m.zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
    const wall = Date.parse(day + 'T' + m.time + ':00Z')
    const offsets = new Set(
      [-1, 0, 1].map((n) => {
        const t = wall + n * 86400000
        return Date.parse(fmt.format(t).replace(' ', 'T') + ':00Z') - t
      }),
    )
    const matches = [...offsets]
      .map((delta) => new Date(wall - delta))
      .filter((t) => fmt.format(t) === day + ' ' + m.time)
    return matches.length === 1 ? matches[0] : null
  } catch {
    return null
  }
}
function escape(s: string) {
  return s
    .replaceAll('\\', '\\\\')
    .replace(/\r\n?|\n/g, '\\n')
    .replace(/[,;]/g, (c) => '\\' + c)
}
function fold(s: string) {
  let line = '',
    result = ''
  for (const c of s) {
    if (new TextEncoder().encode(line + c).length > 75) {
      result += line + '\r\n '
      line = ''
    }
    line += c
  }
  return result + line
}
export function calendarFile(round: Round, title: string, version: number) {
  const m = round.meeting
  if (!m) return ''
  const start = instant(round.date, m)
  if (!start) return ''
  const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z'
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Shortlist//Interviews//EN',
    'BEGIN:VEVENT',
    'UID:' + m.id + '@shortlist',
    'SEQUENCE:' + version,
    'DTSTAMP:' + stamp(new Date()),
    'DTSTART:' + stamp(start),
    'DTEND:' + stamp(new Date(+start + m.minutes * 60000)),
    'SUMMARY:' + escape(title),
    'LOCATION:' + escape(m.place),
    'DESCRIPTION:' + escape(m.interviewer + ' ' + m.link),
    'STATUS:' + (round.status === 'Cancelled' ? 'CANCELLED' : 'CONFIRMED'),
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ]
    .map(fold)
    .join('\r\n')
}
