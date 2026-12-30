import { useState } from 'react'
import type { ApplicationRow, Plan } from './rules.ts'
import { followUp } from './followUp.ts'
import { kindOf } from './stages.ts'

export function FollowUpDraft({
  row,
  plan,
  today,
  set,
  open,
}: {
  row: ApplicationRow
  plan: Plan
  today: string
  set: (p: Plan) => void
  open: boolean
}) {
  const suggestion = followUp(row, today)
  const [subject, title] = useState(suggestion?.subject ?? 'Following up on ' + row.job.role)
  const [body, edit] = useState(
    suggestion?.body ??
      'Hello,\n\nI’m following up on the ' +
        row.job.role +
        ' position at ' +
        row.job.company +
        '. Could you share an update on next steps?\n\nBest regards,\n[Your name]',
  )
  const [message, say] = useState('')
  if (!['Applied', 'Interview'].includes(kindOf(row.job.stage)) || row.rejected) return null
  async function copy() {
    try {
      await navigator.clipboard.writeText('Subject: ' + subject + '\n\n' + body)
      say('Copied. Review the recipient and signature in your email app.')
    } catch {
      say('Clipboard unavailable. Select and copy the text manually.')
    }
  }
  const logged = plan.communications?.some(
    (c) => c.day === today && c.kind === 'Sent' && c.note === subject,
  )
  return (
    <details className="follow-draft" open={open}>
      <summary>{suggestion?.title ?? 'Write a follow-up'} · Email draft</summary>
      {suggestion && <p>{suggestion.reason}. Check any instructions from the employer first.</p>}
      <label>
        Email subject
        <input
          value={subject}
          maxLength={500}
          onChange={(e) => {
            title(e.target.value)
            say('')
          }}
        />
      </label>
      <label>
        Follow-up draft
        <textarea
          aria-label="Follow-up draft"
          rows={7}
          value={body}
          onChange={(e) => {
            edit(e.target.value)
            say('')
          }}
        />
      </label>
      <p>
        Draft edits last until you close Details. Copying sends nothing. Log the message only after
        sending it yourself.
      </p>
      <button type="button" disabled={!subject.trim() || !body.trim()} onClick={copy}>
        Copy email
      </button>
      <button
        type="button"
        disabled={!subject.trim() || logged || (plan.communications?.length ?? 0) >= 100}
        onClick={() => {
          set({
            ...plan,
            communications: [
              ...(plan.communications ?? []),
              { day: today, kind: 'Sent', person: '', note: subject },
            ],
          })
          say('Added the subject to communication history. Save details to keep it.')
        }}
      >
        {logged ? 'Added to history' : 'I sent this · Log today'}
      </button>
      <p aria-live="polite">{message}</p>
    </details>
  )
}
