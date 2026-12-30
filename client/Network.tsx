import { useState } from 'react'
import { useRecords } from './useRecords.ts'
import { useCareer } from './Career.tsx'
import type { Research } from './research.ts'
import type { Company } from './Companies.tsx'
import { norm, type ApplicationRow } from './rules.ts'
import { formats, outreach, stages, strategy, type Activity, type Relationship } from './network.ts'
import { useLocalDay } from './useLocalDay.ts'
import { oneLine } from './answers.ts'
export function Network({
  row,
  gaps,
  jump,
}: {
  row: ApplicationRow
  gaps: number | null
  jump: (selector: string) => void
}) {
  const { company, role } = row.job
  const today = useLocalDay()
  const { data } = useCareer()
  const companies = useRecords<Company>('companies').rows
  const people = companies
    .filter(({ value: v }) =>
      [v.companyName, ...(v.aliases ?? '').split('\n')].some((c) => norm(c) === norm(company)),
    )
    .flatMap((r) =>
      r.value.contacts
        .filter((c) => !c.applicationId || c.applicationId === row.id)
        .map((c) => c.name),
    )
  const research = useRecords<Research>('research')
    .rows.map((r) => r.value)
    .filter(
      (r) =>
        norm(r.company) === norm(company) &&
        r.name &&
        (!r.applicationId || r.applicationId === row.id),
    )
  const { rows, update, busy, message } = useRecords<Relationship>('network')
  const threads = rows.filter((t) => t.value.applicationId === row.id)
  const advice = strategy(
    row,
    today,
    gaps,
    people,
    research,
    rows.map((t) => t.value),
  )
  const names = [
    ...new Set([...people, ...research.map((r) => r.name), ...threads.map((t) => t.value.name)]),
  ]
  const [name, person] = useState('')
  const current = threads.find((t) => norm(t.value.name) === norm(name))
  const history = current?.value.history ?? []
  const [format, choose] = useState<(typeof formats)[number]>('Connection request')
  const [example, include] = useState('')
  const [body, edit] = useState('')
  const [notice, say] = useState('')
  const [day, date] = useState(today)
  const [stage, mark] = useState<Activity['stage']>('Connection requested')
  const [note, write] = useState('')
  const [next, schedule] = useState('')
  const [shown, toggle] = useState(false)
  const last = history.at(-1)
  const stop = rows.some(
    (t) =>
      norm(t.value.company) === norm(company) &&
      norm(t.value.name) === norm(name) &&
      t.value.history.at(-1)?.stage === 'Do not contact',
  )
  function change(value: string) {
    person(value)
    mark('Connection requested')
    edit('')
    say('')
    write('')
    date(today)
    schedule(threads.find((t) => norm(t.value.name) === norm(value))?.value.next ?? '')
  }
  const signature = data.profile?.values.name ?? ''
  const examples = (data.profile?.values.experience ?? '').split('\n').map(oneLine).filter(Boolean)
  const canCopy = body.trim() && !stop && (format !== 'Connection request' || body.length <= 200)
  return (
    <>
      <div className="strategy">
        <b>{advice.title}</b>
        <p>{advice.reason}</p>
        {advice.target && (
          <button type="button" onClick={() => jump(advice.target)}>
            Review next step
          </button>
        )}
      </div>
      <details className="workbench network" onToggle={(e) => toggle(e.currentTarget.open)}>
        <summary>Outreach and conversation history · {threads.length}</summary>
        {shown && (
          <>
            <p>
              Use a contact you know or a lead from research. Verify their role before reaching out.
            </p>
            {names.map((n) => (
              <button type="button" key={n} aria-pressed={name === n} onClick={() => change(n)}>
                {n}
              </button>
            ))}
            <label>
              Recipient name
              <input maxLength={100} value={name} onChange={(e) => change(e.target.value)} />
            </label>
            {name.trim() && (
              <>
                {history.map((h, i) => (
                  <p key={i}>
                    <strong>
                      {h.day} · {h.stage}
                    </strong>{' '}
                    {h.note}
                  </p>
                ))}
                {current?.value.next && <p>Reconnect on {current.value.next}</p>}
                {stop ? (
                  <p role="status">
                    Do not contact is recorded for this person at this employer. Drafts and new
                    interactions are disabled.
                  </p>
                ) : (
                  <>
                    <label>
                      Outreach format
                      <select
                        value={format}
                        onChange={(e) => {
                          choose(e.target.value as typeof format)
                          edit('')
                          say('')
                        }}
                      >
                        {formats.map((f) => (
                          <option key={f}>{f}</option>
                        ))}
                      </select>
                    </label>
                    {examples.length > 0 && format !== 'Connection request' && (
                      <label>
                        Include a Profile example
                        <select
                          value={example}
                          onChange={(e) => {
                            include(e.target.value)
                            edit('')
                          }}
                        >
                          <option value="">No example</option>
                          {examples.map((s, i) => (
                            <option key={i}>{s}</option>
                          ))}
                        </select>
                      </label>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        edit(outreach(format, name, company, role, signature, example, row.job.url))
                        mark(
                          format === 'Connection request'
                            ? 'Connection requested'
                            : format === 'Referral request'
                              ? 'Referral requested'
                              : format === 'Follow-up'
                                ? 'Follow-up sent'
                                : 'Message sent',
                        )
                        say('')
                      }}
                    >
                      {body ? 'Regenerate outreach' : 'Draft outreach'}
                    </button>
                    {body !== '' && (
                      <>
                        <label>
                          Outreach draft
                          <textarea
                            rows={7}
                            value={body}
                            onChange={(e) => {
                              edit(e.target.value)
                              say('')
                            }}
                          />
                        </label>
                        <p>
                          {body.length}
                          {format === 'Connection request' ? '/200' : ''} characters. Verify the
                          recipient, links and wording. Changing contacts clears this draft.
                        </p>
                        <button
                          type="button"
                          disabled={!canCopy}
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(body)
                              say('Copied. Send and log the message yourself.')
                            } catch {
                              say('Select the message and copy manually.')
                            }
                          }}
                        >
                          Copy outreach
                        </button>
                        <p role="status">{notice}</p>
                      </>
                    )}
                  </>
                )}
                <h4>Log an interaction</h4>
                <p>
                  Save after the interaction. Only the event, dates and note are recorded. A new
                  date replaces the prior reminder.
                </p>
                <label>
                  Interaction type
                  <select value={stage} onChange={(e) => mark(e.target.value as Activity['stage'])}>
                    {stages.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Interaction date
                  <input
                    type="date"
                    min={last?.day}
                    max={today}
                    value={day}
                    onChange={(e) => date(e.target.value)}
                  />
                </label>
                <label>
                  Conversation summary
                  <textarea maxLength={240} value={note} onChange={(e) => write(e.target.value)} />
                </label>
                {stage !== 'Do not contact' && (
                  <label>
                    Reconnect on
                    <input
                      type="date"
                      min={day}
                      value={next}
                      onChange={(e) => schedule(e.target.value)}
                    />
                  </label>
                )}
                <button
                  type="button"
                  className="primary"
                  disabled={
                    busy ||
                    !day ||
                    day > today ||
                    (!!last && day < last.day) ||
                    history.length >= 30 ||
                    (stage !== 'Do not contact' && !!next && next < day) ||
                    (last?.day === day && last.stage === stage && last.note === note) ||
                    stop
                  }
                  onClick={async () => {
                    const reminder = stage === 'Do not contact' ? null : next || null
                    if (
                      await update(current?.id ?? '', {
                        applicationId: row.id,
                        name: name.trim(),
                        company,
                        role,
                        next: reminder,
                        history: [...history, { day, stage, note }],
                      })
                    ) {
                      write('')
                      schedule(reminder ?? '')
                    }
                  }}
                >
                  Save interaction
                </button>
                {current && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      if (await update(current.id, null)) change('')
                    }}
                  >
                    Delete conversation
                  </button>
                )}
                <p role="status">{message}</p>
              </>
            )}
          </>
        )}
      </details>
    </>
  )
}
export function Conversations({
  items,
  details,
}: {
  items: ApplicationRow[]
  details: (index: number) => void
}) {
  const { rows, busy, update } = useRecords<Relationship>('network')
  const [filter, search] = useState('')
  if (!rows.length) return null
  return (
    <div className="workbench conversations">
      <h3>Networking · {rows.length}</h3>
      <label>
        Find a conversation
        <input value={filter} onChange={(e) => search(e.target.value)} />
      </label>
      {rows
        .sort((a, b) => (a.value.next || '9999').localeCompare(b.value.next || '9999'))
        .map(({ id, value: v }) => {
          const index = items.findIndex((r) => r.id === v.applicationId)
          if (
            !norm([v.name, v.company, v.role, v.history.at(-1)?.stage].join(' ')).includes(
              norm(filter),
            )
          )
            return null
          return (
            <div id={'record-network-' + id} key={id} className="research-lead">
              <b>
                {v.name} · {v.company}
              </b>
              <p>
                {v.role} · {v.history.at(-1)?.stage}
                {v.next && ' · Reconnect ' + v.next}
              </p>
              <details>
                <summary>History · {v.history.length}</summary>
                {v.history.map((h, i) => (
                  <p key={i}>
                    {h.day} · {h.stage} · {h.note}
                  </p>
                ))}
              </details>
              {index >= 0 ? (
                <button type="button" onClick={() => details(index)}>
                  Open application
                </button>
              ) : (
                <button disabled={busy} onClick={() => update(id, null)}>
                  Delete conversation
                </button>
              )}
            </div>
          )
        })}
    </div>
  )
}
