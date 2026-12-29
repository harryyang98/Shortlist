import { Pencil } from 'lucide-react'
import { actions, waitingSince } from './actions.ts'
import { kindOf } from './stages.ts'
import { eligible, recentEligibility, type ApplicationRow, type Job } from './rules.ts'

import { useContext } from 'react'
import { StageContext, StageChoices } from './StageOptions.tsx'
export function ApplicationList({
  visible,
  jobs,
  items,
  skills,
  dates,
  today,
  busy,
  save,
  edit,
  openDetails,
}: {
  visible: { j: Job; i: number }[]
  jobs: Job[]
  items?: ApplicationRow[]
  skills: string[][]
  dates: ReadonlyMap<string, string>
  today: string
  busy: boolean
  save: (jobs: Job[]) => void
  edit: (index: number, button: HTMLButtonElement) => void
  openDetails: (index: number) => void
}) {
  const stages = useContext(StageContext)
  return (
    <>
      {' '}
      {visible.map(({ j, i }) => {
        const until = ['Closed', 'Rejected'].includes(kindOf(j.stage)) && eligible(dates, j)
        const row = items?.[i]
        const last = row?.communications?.slice().sort((a, b) => b.day.localeCompare(a.day))[0]
        const next = row && actions(row).find((a) => a.due > today)
        const due = ['Closed', 'Rejected'].includes(kindOf(j.stage))
          ? []
          : (row?.rounds?.filter(
              (r) => !r.done && r.due && r.due <= today && r.status !== 'Cancelled',
            ) ?? [])
        return (
          <div className="row" key={row?.id ?? i}>
            <div className="company">
              <b className="monogram">{j.company.slice(0, 2).toUpperCase()}</b>
              <div>
                {row ? (
                  <button
                    className="job-title"
                    onClick={() => openDetails(i)}
                    disabled={busy}
                    aria-label={'Details for ' + j.role + ' at ' + j.company}
                  >
                    {j.role}
                  </button>
                ) : (
                  <strong>{j.role}</strong>
                )}
                <br />
                {j.url ? (
                  <a href={j.url} target="_blank" rel="noopener noreferrer">
                    {j.company} ↗
                  </a>
                ) : (
                  j.company
                )}
                {last && (
                  <p>
                    Last contact · {last.day} · {last.kind}
                  </p>
                )}
                {row && waitingSince(row) && <p>Waiting since {waitingSince(row)}</p>}
                {next && (
                  <p>
                    Next · {next.due} · {next.title}
                  </p>
                )}
                {row?.deadline && kindOf(j.stage) === 'Saved' && !row.submitted && (
                  <p>Apply by {row.deadline}</p>
                )}
                {until && <div className="alert">Reapply from {until}</div>}
                {!until && recentEligibility(j, today) && (
                  <div className="due">
                    <span>Eligible to reapply</span>{' '}
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={'Clear reapply date for ' + j.role + ' at ' + j.company}
                      onClick={() => {
                        if (
                          window.confirm(
                            'Clear the reapply date (' +
                              j.until +
                              ') for ' +
                              j.role +
                              ' at ' +
                              j.company +
                              '? The rejection date and stage history will be kept.',
                          )
                        )
                          save(jobs.map((x) => (x === j ? { ...j, until: '' } : x)))
                      }}
                    >
                      Clear date
                    </button>
                  </div>
                )}
                {row?.tasks
                  ?.filter((t) => !t.done && t.due <= today)
                  .map((t, i) => (
                    <p key={i} className="alert">
                      {t.due} · {t.title}
                    </p>
                  ))}
                {due.map((r, k) => (
                  <div className="alert" key={k}>
                    Follow up · {r.due} {r.followUp}
                  </div>
                ))}
              </div>
            </div>
            <div className="tags">
              {skills[i].slice(0, 3).map((s) => (
                <span key={s}>{s}</span>
              ))}
            </div>
            <select
              disabled={busy}
              aria-label={j.company + ' stage'}
              value={j.stage}
              style={{ borderLeft: '4px solid ' + stages.find((s) => s.id === j.stage)?.color }}
              onChange={(e) =>
                save(jobs.map((x) => (x === j ? { ...j, stage: e.target.value } : x)))
              }
            >
              <StageChoices />
            </select>
            <button
              aria-label={'Edit ' + j.role + ' at ' + j.company}
              disabled={busy}
              onClick={(event) => {
                edit(i, event.currentTarget)
              }}
            >
              <Pencil /> Edit
            </button>
          </div>
        )
      })}
    </>
  )
}
