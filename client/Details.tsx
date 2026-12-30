import { Network } from './Network.tsx'
import { ResearchDesk } from './Research.tsx'
import { EmailReview } from './Intake.tsx'
import { ReadyToApply } from './ReadyToApply.tsx'
import { LinkedRecords } from './LinkedRecords.tsx'
import { FollowUpDraft } from './FollowUpDraft.tsx'
import { CommunicationLog } from './CommunicationLog.tsx'
import { planFor } from './actions.ts'
import { submission } from './tracking.ts'
import { Submission } from './Submission.tsx'
import { MeetingEditor } from './MeetingEditor.tsx'
import { instant } from './meeting.ts'
import { InterviewPrep } from './InterviewPrep.tsx'
import { Tasks, TaskActions } from './Tasks.tsx'
import { kindOf } from './stages.ts'
import { useStageName } from './StageOptions.tsx'
import { ResumePanel } from './ResumePanel.tsx'
import { useState, useLayoutEffect, useRef, useEffect } from 'react'
import type { ApplicationRow, Plan, Round } from './rules.ts'
import { useLocalDay } from './useLocalDay.ts'
import { afterMonths, plannedStage } from './tracking.ts'
import { EditorConfirmation } from './EditorConfirmation.tsx'

const kinds = [
  'Recruiter screen',
  'Online assessment',
  'Technical phone',
  'Coding',
  'System design',
  'Behavioral',
  'Hiring manager',
  'Final',
  'Other',
]
const empty: Round = {
  kind: kinds[0],
  date: '',
  status: 'Scheduled',
  notes: '',
  outcome: '',
  followUp: '',
  due: null,
}

export function Details({
  demoMatch,
  documents,
  check,
  attempts,
  visit,
  focusEvent,
  editJob,
  reapply,
  libraryChanged,
  personal,
  row,
  close,
  save,
}: {
  focusEvent?: import('./agenda.ts').EventItem
  demoMatch?: (count: number | null) => void
  documents: (hash: string) => void
  check: (next: import('./rules.ts').Readiness) => Promise<void>
  attempts: ApplicationRow[]
  visit: (id: string) => void
  editJob: () => void
  reapply: () => void
  libraryChanged: () => void
  personal: boolean
  row: ApplicationRow
  close: () => void
  save: (plan: Plan, confirmed: boolean) => Promise<void>
}) {
  const { job } = row
  const name = useStageName()
  const kind = kindOf(job.stage)
  const ref = useRef<HTMLDialogElement>(null)
  const focusDraft = focusEvent?.kind === 'Follow-up' && focusEvent.round === undefined
  useEffect(() => {
    if (!focusEvent) return
    const selector = focusEvent.mail
      ? '[data-mail]'
      : focusDraft
        ? '.follow-draft summary'
        : focusEvent.practice
          ? '.round .prep > summary'
          : focusEvent.round !== undefined
            ? '[data-interview]'
            : focusEvent.task !== undefined
              ? '[data-task]'
              : focusEvent.kind === 'Deadline'
                ? 'input[name=submitted]'
                : '#reapply-heading'
    const el =
      ref.current?.querySelectorAll<HTMLElement>(selector)[focusEvent.round ?? focusEvent.task ?? 0]
    if (el && (focusEvent.practice || focusDraft)) {
      const panel = el.closest('details')
      if (panel) panel.open = true
      el.focus({ preventScroll: true })
    }
    el?.scrollIntoView({ block: 'center' })
  }, [focusEvent, focusDraft])
  const initial = planFor(row)
  const [plan, set] = useState<Plan>(initial)
  const today = useLocalDay()
  const nextStage = plannedStage(row, plan)
  const canReapply = ['Rejected', 'Closed'].includes(kindOf(nextStage))
  const conflict = !!row.rejected && kind !== 'Rejected' && kind !== 'Closed'
  const [resolution, resolve] = useState<'reject' | 'clear' | null>(null)
  const resolved = resolution !== null
  const [confirm, ask] = useState(false)
  const [error, warn] = useState('')
  const [busy, lock] = useState(false)
  const [expanded, expand] = useState(kind === 'Saved' && !focusEvent)
  const [gaps, report] = useState<number | null>(null)
  const [checking, saving] = useState(false)
  const [resumeDirty, draft] = useState(false)
  const changed = (conflict && resolved) || JSON.stringify(plan) !== JSON.stringify(initial)
  const dirty = changed || resumeDirty
  const blocked = busy || checking
  function jump(selector: string) {
    const el =
      ref.current?.querySelector<HTMLElement>(selector) ??
      ref.current?.querySelector<HTMLElement>('.resume summary')
    const panel = el?.closest('details')
    if (panel) panel.open = true
    el?.scrollIntoView({ block: 'center' })
    el?.focus({ preventScroll: true })
  }
  function cancel() {
    if (!blocked) {
      if (dirty) ask(true)
      else close()
    }
  }
  function update(i: number, patch: Partial<Round>) {
    set({ ...plan, rounds: plan.rounds.map((r, j) => (i === j ? { ...r, ...patch } : r)) })
  }
  useLayoutEffect(() => {
    const d = ref.current!
    d.showModal()
    return () => d.close()
  }, [])
  useEffect(() => {
    if (!dirty) return
    const guard = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [dirty])
  return (
    <>
      <dialog
        className="detail"
        ref={ref}
        aria-label="Application details"
        onCancel={(e) => {
          e.preventDefault()
          cancel()
        }}
      >
        <header>
          <div>
            <small>{name(job.stage)}</small>
            <h2>{job.role}</h2>
            <p>{job.company}</p>
          </div>
          {(kind === 'Rejected' || kind === 'Closed') && (
            <button type="button" disabled={blocked || dirty} onClick={reapply}>
              New application here
            </button>
          )}
          <button disabled={blocked || dirty} onClick={editJob}>
            Edit job
          </button>
          <button disabled={blocked} onClick={cancel}>
            Close
          </button>
        </header>
        <div className="jump">
          {['Materials', 'Submission', 'Tasks', 'Interviews', 'Reapplication'].map((label, i) => (
            <button
              key={label}
              type="button"
              onClick={() =>
                jump(
                  [
                    '.resume summary',
                    'input[name=submitted]',
                    '#tasks-heading',
                    '#rounds-heading',
                    '#reapply-heading',
                  ][i],
                )
              }
            >
              {label}
            </button>
          ))}
        </div>
        {focusEvent?.mail && <EmailReview mail={focusEvent.mail} row={row} plan={plan} set={set} />}
        <ReadyToApply
          row={row}
          gaps={personal ? gaps : (row.demoGaps ?? null)}
          saving={checking}
          busy={blocked}
          dirty={dirty}
          editJob={editJob}
          expanded={expanded}
          toggle={() => expand(!expanded)}
          changedResume={plan.resumeId !== initial.resumeId || resumeDirty}
          check={async (next) => {
            saving(true)
            try {
              await check(next)
            } finally {
              saving(false)
            }
          }}
          jump={jump}
          documents={documents}
        />
        <section className="timeline">
          {row.history.map((h, i) => (
            <div key={i}>
              <b>{name(h.stage)}</b>
              <p>
                {kindOf(h.stage) === 'Rejected' && h.rejectionDate
                  ? h.rejectionDate
                  : h.at
                    ? new Date(h.at).toLocaleDateString()
                    : 'Date unknown'}
              </p>
            </div>
          ))}
        </section>
        {attempts.map((a) => (
          <button type="button" key={a.id} disabled={dirty || blocked} onClick={() => visit(a.id)}>
            {a.id === row.priorApplication ? 'Previous application' : 'Later application'} ·{' '}
            {a.job.role} · {name(a.job.stage)}
          </button>
        ))}
        <Network
          row={row}
          gaps={personal ? gaps : (row.demoGaps ?? null)}
          jump={(selector) => {
            if (selector === '.ready-heading') expand(true)
            jump(selector)
          }}
        />
        <ResearchDesk row={row} />
        <LinkedRecords row={row} close={close} dirty={dirty || blocked} />
        {job.notes && <p className="copy">{job.notes}</p>}
        {job.jd && (
          <details className="posting-text">
            <summary>Job description</summary>
            <p className="copy">{job.jd}</p>
          </details>
        )}
        <ResumePanel
          report={demoMatch ?? report}
          preload={expanded && !!initial.resumeId}
          checking={checking}
          libraryChanged={libraryChanged}
          personal={personal}
          posting={job.jd}
          id={plan.resumeId}
          select={(id) => set((p) => ({ ...p, resumeId: id }))}
          draft={draft}
          working={lock}
        />
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            if (blocked || resumeDirty || (conflict && !resolved)) return
            if (plan.rounds.some((r) => r.status === 'Completed' && r.date > today)) {
              warn('Future interviews cannot be completed. Check the date or select Scheduled.')
              return
            }
            if (plan.capture && !plan.submitted && !submission({ ...row, submitted: null }).day) {
              warn('Record a submission before adding a copy.')
              return
            }
            if (plan.rounds.some((r) => r.meeting?.time && !instant(r.date, r.meeting))) {
              warn('Check interview time and time zone.')
              return
            }
            const clearing = !!row.rejected && !plan.rejected
            if (
              clearing &&
              !window.confirm(
                'Clear this rejection date and keep the current stage? Manual eligibility dates will be kept.',
              )
            )
              return
            lock(true)
            warn('')
            try {
              await save(plan, clearing)
              close()
            } catch (err) {
              warn((err as Error).message)
              lock(false)
            }
          }}
        >
          <fieldset disabled={blocked}>
            <h3>Submission</h3>
            <div className="pair submission-dates">
              <label>
                Actual submission date
                <input
                  type="date"
                  min="0001-01-02"
                  name="submitted"
                  max={plan.rejected && plan.rejected < today ? plan.rejected : today}
                  value={plan.submitted ?? ''}
                  onChange={(e) => set({ ...plan, submitted: e.target.value || null })}
                />
              </label>

              <label>
                Application deadline
                <input
                  type="date"
                  max="9999-12-31"
                  value={plan.deadline ?? ''}
                  onChange={(e) => set({ ...plan, deadline: e.target.value || null })}
                />
              </label>
            </div>
            <p>
              {submission(row).day && 'Effective date · ' + submission(row).day + '. '}Entering a
              submission date moves a saved role to Applied. Deadline reminders stop after
              submission.
            </p>
            <details className="date-help">
              <summary>Correct a submission or record a withdrawal</summary>
              <p>
                Leave the date blank to use your first Applied date. Return the stage to Saved to
                undo a submission, or choose Closed to record a withdrawal.
              </p>
            </details>
            <Submission row={row} plan={plan} set={set} personal={personal} />
            <FollowUpDraft row={row} plan={plan} set={set} today={today} open={focusDraft} />
            <CommunicationLog job={job} plan={plan} set={set} today={today} />
            <Tasks tasks={plan.tasks} today={today} change={(tasks) => set({ ...plan, tasks })} />
            <header>
              <h3 id="rounds-heading" tabIndex={-1}>
                Interviews
              </h3>
              <button
                type="button"
                disabled={plan.rounds.length >= 30}
                onClick={() => set({ ...plan, rounds: [...plan.rounds, empty] })}
              >
                + Add round
              </button>
            </header>
            {!plan.rounds.length && <p>Record an interview and its next action.</p>}
            {plan.rounds.map((r, i) => (
              <fieldset data-interview="" className="round" key={i}>
                <legend>Round {i + 1}</legend>
                <div className="pair">
                  <label>
                    Interview type
                    <select value={r.kind} onChange={(e) => update(i, { kind: e.target.value })}>
                      {kinds.map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Interview date
                    <input
                      type="date"
                      required
                      value={r.date}
                      onChange={(e) => update(i, { date: e.target.value })}
                    />
                  </label>
                </div>
                <div className="pair">
                  <label>
                    Status
                    <select
                      value={r.status}
                      onChange={(e) => update(i, { status: e.target.value })}
                    >
                      {['Scheduled', 'Completed', 'Cancelled'].map((k) => (
                        <option key={k}>{k}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Outcome
                    <input
                      maxLength={500}
                      value={r.outcome}
                      onChange={(e) => update(i, { outcome: e.target.value })}
                    />
                  </label>
                </div>
                <MeetingEditor
                  round={r}
                  title={job.company + ' · ' + job.role + ' · ' + r.kind}
                  version={row.version + (changed ? 1 : 0)}
                  update={(meeting) => update(i, { meeting })}
                />
                <InterviewPrep
                  practice={(text) => {
                    if (plan.tasks.length >= 30) {
                      warn('Task limit reached.')
                      return
                    }
                    set({
                      ...plan,
                      tasks: [
                        ...plan.tasks,
                        { title: ('Practice · ' + text).slice(0, 200), done: false, due: today },
                      ],
                    })
                    ref.current?.querySelector('#tasks-heading')?.scrollIntoView()
                  }}
                  round={r}
                  jd={job.jd}
                  edit={(notes) => update(i, { notes })}
                />
                <label>
                  Interview notes
                  <textarea
                    maxLength={4000}
                    value={r.notes}
                    onChange={(e) => update(i, { notes: e.target.value })}
                  />
                </label>
                <div className="pair">
                  <label>
                    Follow-up action
                    <input
                      maxLength={500}
                      value={r.followUp}
                      onChange={(e) => update(i, { followUp: e.target.value })}
                    />
                  </label>
                  <label>
                    Follow-up date
                    <input
                      type="date"
                      value={r.due ?? ''}
                      onChange={(e) => update(i, { done: false, due: e.target.value || null })}
                    />
                  </label>
                </div>
                {r.due && (
                  <TaskActions
                    today={today}
                    due={r.due}
                    done={!!r.done}
                    change={(patch) => update(i, patch)}
                  />
                )}
                <button
                  className="alert"
                  type="button"
                  onClick={() => set({ ...plan, rounds: plan.rounds.filter((_, j) => i !== j) })}
                >
                  Remove round
                </button>
              </fieldset>
            ))}
            <h3 id="reapply-heading" tabIndex={-1}>
              Reapplication
            </h3>
            {conflict && !resolved && (
              <div role="alert">
                <p>
                  This older record has a rejection date but is still {name(job.stage)}. Choose how
                  to resolve it before saving.
                </p>
                <button type="button" onClick={() => resolve('reject')}>
                  Use {name('Rejected')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resolve('clear')
                    set({
                      ...plan,
                      rejected: null,
                      until: plan.cooldownMonths ? null : plan.until,
                      cooldownMonths: null,
                    })
                  }}
                >
                  Keep {name(job.stage)} and clear date
                </button>
              </div>
            )}
            {nextStage !== job.stage && (!conflict || resolved) && (
              <p role="status" className="alert">
                Saving will change the stage from {name(job.stage)} to {name(nextStage)}.
              </p>
            )}
            {kind === 'Rejected' && !row.rejected && (
              <p>Original rejection date unknown. Enter it if available.</p>
            )}
            {kind === 'Rejected' && (
              <p>To reopen this application, change its stage on the board.</p>
            )}
            <p>
              {plan.cooldownMonths
                ? 'Calculated from rejection. Reopening clears this cooldown.'
                : canReapply
                  ? 'Manual eligibility dates survive reopening.'
                  : 'Record a rejection here or close the job on the board to set a reapplication date.'}
            </p>
            <div className="pair">
              <label>
                Rejection date
                <input
                  type="date"
                  max={today}
                  required={!!row.rejected && resolution !== 'clear'}
                  value={plan.rejected ?? ''}
                  onChange={(e) => {
                    const rejected = e.target.value || null
                    set({
                      ...plan,
                      rejected,
                      until: plan.cooldownMonths
                        ? rejected
                          ? afterMonths(rejected, plan.cooldownMonths)
                          : null
                        : plan.until,
                      cooldownMonths: rejected ? plan.cooldownMonths : null,
                    })
                  }}
                />
              </label>
              {canReapply && (
                <label>
                  Eligible from
                  <input
                    type="date"
                    min={plan.rejected ?? undefined}
                    value={plan.until ?? ''}
                    onChange={(e) =>
                      set({ ...plan, until: e.target.value || null, cooldownMonths: null })
                    }
                  />
                </label>
              )}
            </div>
            {canReapply && (
              <>
                {plan.until && (
                  <button
                    type="button"
                    onClick={() => set({ ...plan, until: null, cooldownMonths: null })}
                  >
                    Clear reapply date
                  </button>
                )}
                <div className="pair">
                  <label>
                    Scope
                    <select
                      value={plan.roleOnly ? 'role' : 'company'}
                      onChange={(e) => set({ ...plan, roleOnly: e.target.value === 'role' })}
                    >
                      <option value="company">Company</option>
                      <option value="role">Same role here</option>
                    </select>
                  </label>
                  {plan.rejected && (
                    <label>
                      Months after rejection
                      <input
                        type="number"
                        min={1}
                        max={120}
                        placeholder="Optional"
                        value={plan.cooldownMonths ?? ''}
                        onChange={(e) => {
                          const n = e.target.valueAsNumber
                          if (!e.target.value) set({ ...plan, cooldownMonths: null, until: null })
                          else if (plan.rejected && Number.isInteger(n) && n > 0 && n <= 120)
                            set({
                              ...plan,
                              cooldownMonths: n,
                              until: afterMonths(plan.rejected, n),
                            })
                        }}
                      />
                    </label>
                  )}
                </div>
              </>
            )}
          </fieldset>
          {error && (
            <p role="alert" className="alert">
              {error}
            </p>
          )}
          {resumeDirty && (
            <p>Save a new resume version or reset the draft before saving details.</p>
          )}
          <footer>
            <button type="button" disabled={blocked} onClick={cancel}>
              Cancel
            </button>
            <button
              className="primary"
              disabled={blocked || !changed || resumeDirty || (conflict && !resolved)}
            >
              Save details
            </button>
          </footer>
        </form>
      </dialog>
      {confirm && (
        <EditorConfirmation
          action="discard"
          initial={job}
          keep={() => ask(false)}
          confirm={close}
        />
      )}
    </>
  )
}
