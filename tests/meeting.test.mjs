import test from 'node:test'
import assert from 'node:assert/strict'
import { instant, calendarFile } from '../client/meeting.ts'
const m = {
  id: 'abc',
  time: '09:30',
  zone: 'America/Toronto',
  minutes: 45,
  link: 'https://example.org',
  place: 'Room, 1',
  interviewer: 'Demo',
}
test('convert timed interviews to UTC and reject DST gaps or overlaps', () => {
  assert.equal(instant('2026-07-01', m).toISOString(), '2026-07-01T13:30:00.000Z')
  assert.equal(instant('2026-03-08', { ...m, time: '02:30' }), null)
  assert.equal(instant('2026-11-01', { ...m, time: '01:30' }), null)
})
test('calendar export retains identity and escapes text', () => {
  const file = calendarFile(
    { date: '2026-07-01', meeting: m, status: 'Cancelled' },
    'Role\nATTENDEE:bad',
    4,
  )
  assert.match(file, /STATUS:CANCELLED/)
  assert.match(file, /DTEND:20260701T141500Z/)
  assert.match(file, /UID:abc@shortlist/)
  assert.ok(!file.includes('\nATTENDEE:'))
})
