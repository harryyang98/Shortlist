import { Wallet, CalendarDays, BriefcaseBusiness } from 'lucide-react'
import { useLocalDay } from './useLocalDay.ts'
import { closingSteps, revise } from './offer.ts'
import { useRecordPage } from './useRecordPage.ts'
import { amounts, compensation, emptyOffer, type Offer } from './offer.ts'
import type { ApplicationRow } from './rules.ts'
import { kindOf } from './stages.ts'
export function Offers({ active, items }: { active: boolean; items: ApplicationRow[] }) {
  const today = useLocalDay()
  const {
    rows,
    busy,
    message,
    editing,
    id,
    draft,
    edit,
    save,
    visit,
    cancel,
    remove,
    pending,
    missing,
  } = useRecordPage<Offer>('offers', emptyOffer)
  if (!active) return null
  if (missing) return <a href="#offers">Offer unavailable · Back to offers</a>
  return (
    <>
      {!editing ? (
        <article className="offer-tools">
          {' '}
          <header>
            <h2>
              Saved offers <small>{rows.length}</small>
            </h2>
            <button className="primary" onClick={() => visit()}>
              {pending('new') ? 'Resume offer draft' : '+ Add offer'}
            </button>
          </header>
          {!rows.length && <p>Save an offer to compare first-year and recurring compensation.</p>}
        </article>
      ) : (
        <>
          <a className="back-link" href="#offers">
            ← All offers
          </a>
          <div className="offer-layout">
            <article>
              <h2>
                <BriefcaseBusiness />
                {id ? 'Edit offer' : 'Add an offer'}
              </h2>
              <p>Choose an application or enter the company and role below.</p>
              <form
                onSubmit={async (e) => {
                  e.preventDefault()
                  const saved = revise(rows.find((r) => r.id === id)?.value, draft, today)
                  if ((saved.quotes?.length ?? 0) > 20) {
                    window.alert(
                      'This offer has 20 prior quotes. Save a separate offer to retain all terms.',
                    )
                    return
                  }
                  await save(saved)
                }}
              >
                <fieldset disabled={busy}>
                  <label>
                    Copy employer and role
                    <select
                      value=""
                      onChange={(e) => {
                        const job = items.find((r) => r.id === e.target.value)?.job
                        if (job)
                          edit({
                            ...draft,
                            applicationId: e.target.value,
                            employer: job.company.slice(0, 120),
                            role: job.role.slice(0, 150),
                          })
                      }}
                    >
                      <option value="">Choose an offer-stage application</option>
                      {items
                        .filter((r) => kindOf(r.job.stage) === 'Offer')
                        .map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.job.company} · {r.job.role}
                          </option>
                        ))}
                    </select>
                  </label>
                  <div className="breakdown">
                    <label>
                      Offer company
                      <input
                        maxLength={120}
                        required
                        pattern=".*\S.*"
                        value={draft.employer}
                        onChange={(e) => edit({ ...draft, employer: e.target.value })}
                      />
                    </label>
                    <label>
                      Offer role
                      <input
                        maxLength={150}
                        required
                        pattern=".*\S.*"
                        value={draft.role}
                        onChange={(e) => edit({ ...draft, role: e.target.value })}
                      />
                    </label>
                    <label>
                      Currency
                      <select
                        value={draft.currency}
                        onChange={(e) => {
                          if (
                            compensation(draft).first === 0 ||
                            confirm('Change the currency label without converting the amounts?')
                          )
                            edit({ ...draft, currency: e.target.value })
                        }}
                      >
                        {['CAD', 'USD', 'EUR', 'GBP'].map((c) => (
                          <option key={c}>{c}</option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <h3>
                    <Wallet />
                    Compensation
                  </h3>
                  <p>Use whole amounts before taxes, in one currency.</p>
                  <div className="breakdown">
                    {(Object.keys(amounts) as Array<keyof typeof amounts>).map((k) => (
                      <label key={k}>
                        {amounts[k]}
                        <input
                          type="number"
                          min={k === 'base' ? 1 : 0}
                          max={k === 'vacation' ? 365 : 100000000}
                          required={k === 'base'}
                          step={1}
                          value={draft[k] || ''}
                          placeholder="0"
                          onChange={(e) => edit({ ...draft, [k]: Number(e.target.value) })}
                        />
                      </label>
                    ))}
                  </div>
                  <h3>
                    <CalendarDays />
                    Decision & dates
                  </h3>
                  <div className="decision">
                    <label>
                      Decision
                      <select
                        value={draft.decision ?? 'Pending'}
                        onChange={(e) => edit({ ...draft, decision: e.target.value })}
                      >
                        {['Pending', 'Negotiating', 'Accepted', 'Declined'].map((d) => (
                          <option key={d}>{d}</option>
                        ))}
                      </select>
                    </label>
                    <div className="pair">
                      {(['replyBy', 'start'] as const).map((k) => (
                        <label key={k}>
                          {k === 'start' ? 'Start date' : 'Reply by'}
                          <input
                            type="date"
                            value={draft[k] ?? ''}
                            onChange={(e) => edit({ ...draft, [k]: e.target.value || null })}
                          />
                        </label>
                      ))}
                    </div>
                  </div>
                  <details className="optional">
                    <summary>Working conditions & negotiation notes</summary>
                    <div className="breakdown">
                      {(['location', 'vesting', 'negotiation'] as const).map((k, i) => (
                        <label key={k}>
                          {['Work location', 'Vesting schedule', 'Negotiation history'][i]}
                          <input
                            maxLength={[150, 300, 1000][i]}
                            value={draft[k] ?? ''}
                            onChange={(e) => edit({ ...draft, [k]: e.target.value })}
                          />
                        </label>
                      ))}
                      {(['commute', 'visa', 'probation'] as const).map((k, i) => (
                        <label key={k}>
                          {['Commute and travel', 'Work permit conditions', 'Probation terms'][i]}
                          <input
                            maxLength={200}
                            value={draft[k] ?? ''}
                            onChange={(e) => edit({ ...draft, [k]: e.target.value })}
                          />
                        </label>
                      ))}
                    </div>
                    <label>
                      Benefits and working conditions
                      <textarea
                        maxLength={1000}
                        value={draft.notes}
                        onChange={(e) => edit({ ...draft, notes: e.target.value })}
                      />
                    </label>
                  </details>
                  {draft.decision === 'Accepted' && (
                    <fieldset>
                      <legend>Closing checklist</legend>
                      <p>
                        Check steps after completing them. No messages are sent and other
                        applications stay open.
                      </p>
                      {closingSteps.map((k) => (
                        <label key={k}>
                          <input
                            type="checkbox"
                            checked={draft.checklist?.includes(k) ?? false}
                            onChange={(e) =>
                              edit({
                                ...draft,
                                checklist: e.target.checked
                                  ? [...(draft.checklist ?? []), k]
                                  : draft.checklist?.filter((s) => s !== k),
                              })
                            }
                          />
                          {k}
                        </label>
                      ))}
                    </fieldset>
                  )}
                  <button className="primary">Save offer</button>
                  <button type="button" onClick={cancel}>
                    Cancel
                  </button>
                </fieldset>
              </form>
            </article>
            <aside className="offer-totals">
              <h2>Compensation estimate</h2>
              <p>{draft.currency} · Before taxes</p>
              <span>First year</span>
              <b>{compensation(draft).first.toLocaleString()}</b>
              <span>Recurring annual value</span>
              <b>{compensation(draft).recurring.toLocaleString()}</b>
              <hr />
              <p>
                Includes salary, target bonus, equity and benefits. Signing bonus counts only in
                year one.
              </p>
              {draft.replyBy && <p>Reply by {draft.replyBy}</p>}
            </aside>
          </div>
        </>
      )}
      <p role="status">{message}</p>
      {!editing &&
        [...new Set(rows.map((r) => r.value.currency))].map((c) => (
          <section key={c}>
            <h2>Compare · {c}</h2>
            <div className="breakdown records">
              {rows
                .filter((r) => r.value.currency === c)
                .sort((a, b) => compensation(b.value).recurring - compensation(a.value).recurring)
                .map(({ id: key, value: o }) => {
                  const { first, recurring } = compensation(o)
                  return (
                    <article key={key} id={'record-' + key}>
                      <h3>
                        <a href={'#offers/edit/' + key}>
                          {o.employer} · {o.role}
                        </a>
                        {pending(key) && ' · Unsaved draft'}
                      </h3>
                      <strong>
                        First year · {first.toLocaleString('en-US')} {c}
                      </strong>
                      <p>
                        Recurring estimate · {recurring.toLocaleString('en-US')} {c}
                      </p>
                      {Object.entries(amounts).map(([k, label]) => (
                        <p key={k}>
                          {label} · {o[k as keyof typeof amounts].toLocaleString('en-US')}
                        </p>
                      ))}
                      <p>
                        {o.decision ?? 'Pending'} {o.replyBy && ' · Reply by ' + o.replyBy}{' '}
                        {o.start && ' · Starts ' + o.start}
                      </p>
                      {o.decision === 'Accepted' && (
                        <a href="#applications">Review remaining applications</a>
                      )}
                      <p>
                        Fixed annual cash · {o.base.toLocaleString('en-US')} {c} · Target bonus{' '}
                        {o.bonus.toLocaleString('en-US')} · Equity estimate{' '}
                        {o.equity.toLocaleString('en-US')}
                      </p>
                      <p>{[o.commute, o.visa, o.probation].filter(Boolean).join(' · ')}</p>
                      {!!o.quotes?.length && (
                        <details>
                          <summary>Previous quotes · {o.quotes.length}</summary>
                          {o.quotes.map((q, i) => (
                            <p key={i}>
                              Revised {q.day} · {q.currency} · Base {q.base} · Bonus {q.bonus} ·
                              Equity {q.equity} · Signing {q.signing} · Benefits {q.benefits} ·
                              Vacation {q.vacation} · {q.vesting}
                            </p>
                          ))}
                        </details>
                      )}
                      {o.decision === 'Accepted' && (
                        <details>
                          <summary>
                            Closing steps · {o.checklist?.length ?? 0} / {closingSteps.length}
                          </summary>
                          {closingSteps
                            .filter((s) => !o.checklist?.includes(s))
                            .map((s) => (
                              <p key={s}>{s}</p>
                            ))}
                          <h4>Other applications to review</h4>
                          {items
                            .filter(
                              (a) =>
                                a.id !== o.applicationId &&
                                !['Closed', 'Rejected'].includes(kindOf(a.job.stage)),
                            )
                            .map((a) => (
                              <p key={a.id}>
                                {a.job.company} · {a.job.role}
                              </p>
                            ))}
                        </details>
                      )}
                      <p>{o.location}</p>
                      <p>{o.vesting}</p>
                      <p>{o.negotiation}</p>
                      {o.applicationId && (
                        <p>
                          Linked role ·{' '}
                          {items.find((a) => a.id === o.applicationId)?.job.role ??
                            'Application unavailable'}
                        </p>
                      )}
                      <p>{o.notes}</p>
                      <button disabled={busy} onClick={() => visit(key)}>
                        Edit offer
                      </button>
                      <button disabled={busy} onClick={() => remove(key)}>
                        Delete offer
                      </button>
                    </article>
                  )
                })}
            </div>
          </section>
        ))}
    </>
  )
}
