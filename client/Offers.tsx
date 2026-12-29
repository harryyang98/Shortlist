import { useDraftGuard } from './useDraftGuard.ts'
import { useState } from 'react'
import { useRecords } from './useRecords.ts'
import { amounts, compensation, emptyOffer, type Offer } from './offer.ts'
import type { ApplicationRow } from './rules.ts'
import { kindOf } from './stages.ts'
export function Offers({ active, items }: { active: boolean; items: ApplicationRow[] }) {
  const { rows, busy, update, message } = useRecords<Offer>('offers')
  const [id, select] = useState('')
  const [draft, edit] = useState<Offer>(emptyOffer)
  useDraftGuard(draft !== emptyOffer)
  if (!active) return null
  function reset() {
    edit(emptyOffer)
    select('')
  }
  return (
    <>
      <article>
        <h2>{id ? 'Edit offer' : 'Add an offer'}</h2>
        <p>
          Enter whole amounts in one currency before taxes. Bonus, equity and benefits are
          estimates. Signing is counted only in year one. Vacation is shown separately.
        </p>
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            if (await update(id, draft)) reset()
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
            <label>
              Benefits and working conditions
              <textarea
                maxLength={1000}
                value={draft.notes}
                onChange={(e) => edit({ ...draft, notes: e.target.value })}
              />
            </label>
            <button className="primary">Save offer</button>
            <button type="button" onClick={reset}>
              Cancel
            </button>
          </fieldset>
        </form>
        <p role="status">{message}</p>
      </article>
      {[...new Set(rows.map((r) => r.value.currency))].map((c) => (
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
                      {o.employer} · {o.role}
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
                    <button
                      disabled={busy}
                      onClick={() => {
                        if (draft !== emptyOffer && !confirm('Discard offer edits?')) return
                        select(key)
                        edit(o)
                        window.scrollTo(0, 0)
                      }}
                    >
                      Edit offer
                    </button>
                    <button
                      disabled={busy}
                      onClick={async () => {
                        if ((await update(key, null)) && key === id) reset()
                      }}
                    >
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
