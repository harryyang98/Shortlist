import { followUp } from './followUp.ts'
import { weekly } from './weekly.ts'
import { interviewReport } from './interviewReport.ts'
import { agenda, upcoming, shiftDay, type EventItem } from './agenda.ts'
import type { ApplicationRow } from './rules.ts'
import { kindOf } from './stages.ts'

export function searchPlan(
  items: ApplicationRow[],
  today: string,
  events = upcoming(agenda(items, []), today),
) {
  const current = weekly(items, today)
  const previous = weekly(items, shiftDay(today, -7))
  const drafts = items
    .flatMap((row, index) => {
      const draft = followUp(row, today)
      return draft ? [{ index, draft, row }] : []
    })
    .sort((a, b) => a.draft.due.localeCompare(b.draft.due))
  const actions: { title: string; reason: string; event: EventItem }[] = []
  for (const event of events) {
    if (
      event.index < 0 ||
      event.day < today ||
      (event.kind !== 'Deadline' && event.kind !== 'Interview')
    )
      continue
    const row = items[event.index]
    if (row.rejected || kindOf(row.job.stage) === 'Offer') continue
    const practice = event.kind === 'Interview'
    actions.push({
      title: practice
        ? 'Practice for ' + row.rounds[event.round!].kind.toLowerCase()
        : 'Prepare application',
      reason: event.kind + ' · ' + event.day,
      event: { ...event, practice },
    })
  }
  const mature = interviewReport(
    items,
    'Application channel',
    {},
    shiftDay(today, -90),
    shiftDay(today, -14),
    today,
  )
  const channels = mature.groups
    .filter((g) => g.entries.length >= 5 && g.label !== 'Unrecorded')
    .sort((a, b) => b.rate - a.rate)
  const best = channels[0],
    other = channels[1]
  let insight: string
  if (best && other && best.rate > other.rate) {
    insight =
      best.label +
      ' reached interviews for ' +
      best.interviews +
      ' of ' +
      best.entries.length +
      ' submissions, compared with ' +
      other.interviews +
      ' of ' +
      other.entries.length +
      ' for ' +
      other.label +
      '. Compare similar roles before prioritizing a channel.'
  } else if (mature.total >= 5 && !mature.interviews) {
    insight =
      'None of your ' +
      mature.total +
      ' older submissions reached an interview. Compare the required skills with the evidence in your next resume.'
  } else if (mature.total >= 5 && !best) {
    insight =
      'Record the application channel when submitting. Five submissions per channel will give you a starting point for comparisons.'
  } else if (drafts.length) {
    insight =
      'Review the suggested messages and check whether an employer has already responded before following up.'
  } else if (
    items.some((r) => kindOf(r.job.stage) === 'Saved' && (!r.deadline || r.deadline >= today))
  ) {
    insight =
      'Choose a saved role and check your resume against its required skills before applying.'
  } else {
    insight = 'Review new openings and save a role that fits your target skills and location.'
  }
  return { current, previous, actions, drafts, insight }
}
