import { kindOf } from './stages.ts'
import { shiftDay } from './agenda.ts'
import { submission, attended } from './tracking.ts'
import { waitingSince } from './actions.ts'
import type { ApplicationRow } from './rules.ts'

export function followUp(row: ApplicationRow, today: string) {
  if (row.rejected || !['Applied', 'Interview'].includes(kindOf(row.job.stage))) return
  const { day } = submission(row)
  if (!day || day > today) return
  const rounds = row.rounds.filter((r) => r.date >= day && r.status !== 'Cancelled')
  const latest = rounds
    .filter((r) => attended(r, today))
    .sort((a, b) => b.date.localeCompare(a.date))[0]
  if (rounds.some((r) => r.status === 'Scheduled' && r.date >= today)) return
  const since = latest?.date ?? waitingSince(row)
  if (!since) return
  if (row.communications?.some((c) => c.day >= since && ['Call', 'Reply', 'Sent'].includes(c.kind)))
    return
  if (row.tasks?.some((t) => !t.done && /follow[ -]?up|thank[ -]?you/i.test(t.title))) return
  if (latest?.done || (latest?.due && latest.due > today)) return
  const thanks = !!latest && !latest.due && since >= shiftDay(today, -2)
  if (!thanks && !latest?.due && since > shiftDay(today, -7)) return
  const { role, company } = row.job
  const greeting =
    'Hello' +
    (latest?.meeting?.interviewer?.trim() ? ' ' + latest.meeting.interviewer.trim() : '') +
    ','
  const subject = thanks
    ? 'Thank you for the ' + role + ' interview'
    : 'Following up on ' + role + ' at ' + company
  const intro = thanks
    ? 'Thank you for taking the time to discuss the ' +
      role +
      ' position at ' +
      company +
      '. I appreciated learning about the team and would be glad to answer any further questions.'
    : latest
      ? 'Thank you for discussing the ' +
        role +
        ' position at ' +
        company +
        ' with me on ' +
        since +
        '. Could you share an update on the timeline for next steps?'
      : 'I applied for the ' +
        role +
        ' position at ' +
        company +
        ' on ' +
        since +
        '. Could you share an update on the hiring timeline? I would be glad to provide any additional information.'
  return {
    title: thanks
      ? 'Thank the interviewer'
      : latest
        ? 'Check in after the interview'
        : 'Follow up on the application',
    reason: latest?.due
      ? 'Follow-up due ' + latest.due
      : latest
        ? 'Interview completed ' + since
        : 'Applied ' + since + ' · No reply logged',
    due: latest?.due || (thanks ? since : shiftDay(since, 7)),
    subject,
    body: [greeting, intro, 'Best regards,\n[Your name]'].join('\n\n'),
  }
}
