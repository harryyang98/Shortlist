import { Conversations } from './Network.tsx'
import { useRecords } from './useRecords.ts'
import type { Research } from './research.ts'
import { ResearchDesk } from './Research.tsx'
import { useRecordPage } from './useRecordPage.ts'
import { norm, type ApplicationRow } from './rules.ts'
export type Contact = {
  last?: string | null
  next?: string | null
  applicationId?: string | null
  name: string
  channel: string
  referral: string
}
export type Company = { aliases?: string; companyName: string; notes: string; contacts: Contact[] }
const blank: Company = { companyName: '', notes: '', contacts: [] }
export function Companies({
  active,
  items,
  details,
}: {
  active: boolean
  items: ApplicationRow[]
  details: (index: number) => void
}) {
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
  } = useRecordPage('companies', blank)
  const research = useRecords<Research>('research')
  if (!active) return null
  const otherCompanies = [
    ...new Map(research.rows.map((r) => [norm(r.value.company), r.value.company])).values(),
  ].filter((company) => !rows.some((r) => norm(r.value.companyName) === norm(company)))
  if (missing) return <a href="#companies">Company unavailable · Back to directory</a>
  const duplicate = rows.some(
    (r) => r.id !== id && norm(r.value.companyName) === norm(draft.companyName),
  )
  function change(i: number, patch: Partial<Contact>) {
    edit({ ...draft, contacts: draft.contacts.map((c, j) => (i === j ? { ...c, ...patch } : c)) })
  }
  return (
    <section className="company-pages">
      {editing ? (
        <>
          <a className="back-link" href="#companies">
            ← Company directory
          </a>
          <article>
            <h2>{id ? 'Edit company' : 'New company'}</h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault()
                if (!duplicate) await save(draft)
              }}
            >
              <fieldset disabled={busy}>
                <label>
                  Company name
                  <input
                    required
                    pattern=".*\S.*"
                    list="employers"
                    maxLength={120}
                    value={draft.companyName}
                    onChange={(e) => edit({ ...draft, companyName: e.target.value })}
                  />
                </label>
                <datalist id="employers">
                  {[...new Set(items.map((r) => r.job.company))].map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </datalist>
                {duplicate && <p role="alert">Edit the existing company to add a contact.</p>}
                <label>
                  Other names, one per line
                  <textarea
                    maxLength={500}
                    value={draft.aliases ?? ''}
                    onChange={(e) => edit({ ...draft, aliases: e.target.value })}
                  />
                </label>
                <label>
                  Company notes
                  <textarea
                    maxLength={1000}
                    rows={4}
                    value={draft.notes}
                    onChange={(e) => edit({ ...draft, notes: e.target.value })}
                  />
                </label>
                {draft.contacts.map((c, i) => (
                  <fieldset key={i}>
                    <legend>Contact {i + 1}</legend>
                    <label>
                      Contact name
                      <input
                        required
                        pattern=".*\S.*"
                        maxLength={100}
                        value={c.name}
                        onChange={(e) => change(i, { name: e.target.value })}
                      />
                    </label>
                    <label>
                      Contact method
                      <input
                        maxLength={200}
                        value={c.channel}
                        onChange={(e) => change(i, { channel: e.target.value })}
                      />
                    </label>
                    <label>
                      Referral status
                      <select
                        value={c.referral}
                        onChange={(e) => change(i, { referral: e.target.value })}
                      >
                        {['None', 'Requested', 'Referred', 'Declined'].map((x) => (
                          <option key={x}>{x}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Related role
                      <select
                        value={c.applicationId ?? ''}
                        onChange={(e) => change(i, { applicationId: e.target.value || null })}
                      >
                        <option value="">No specific role</option>
                        {items.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.job.company} · {a.job.role}
                          </option>
                        ))}
                      </select>
                    </label>
                    {(['last', 'next'] as const).map((k) => (
                      <label key={k}>
                        {k === 'last' ? 'Last contact' : 'Next contact'}
                        <input
                          type="date"
                          min={k === 'next' ? (c.last ?? undefined) : undefined}
                          value={c[k] ?? ''}
                          onChange={(e) => change(i, { [k]: e.target.value || null })}
                        />
                      </label>
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        edit({ ...draft, contacts: draft.contacts.filter((_, j) => i !== j) })
                      }
                    >
                      Remove contact
                    </button>
                  </fieldset>
                ))}
                <button
                  type="button"
                  disabled={draft.contacts.length >= 10}
                  onClick={() =>
                    edit({
                      ...draft,
                      contacts: [...draft.contacts, { name: '', channel: '', referral: 'None' }],
                    })
                  }
                >
                  Add contact
                </button>
                <button className="primary" disabled={duplicate}>
                  Save company
                </button>
                <button type="button" onClick={cancel}>
                  Cancel
                </button>
              </fieldset>
            </form>
            <p role="status">{message}</p>
          </article>
        </>
      ) : (
        <article className="records">
          <header>
            <h2>
              Company directory <small>{rows.length}</small>
            </h2>
            <button className="primary" onClick={() => visit()}>
              {pending('new') ? 'Resume company draft' : '+ Add company'}
            </button>
          </header>
          <p role="status">{message}</p>
          <Conversations items={items} details={details} />
          {!rows.length && (
            <p>Save a company to see its contacts and matching applications here.</p>
          )}
          {otherCompanies.map((company) => (
            <div key={company}>
              <h3>{company} · Research</h3>
              <ResearchDesk company={company} />
            </div>
          ))}
          {rows.map((r) => (
            <section key={r.id} id={'record-' + r.id}>
              <h3>
                <a href={'#companies/edit/' + r.id}>{r.value.companyName}</a>
                {pending(r.id) && ' · Unsaved draft'}
              </h3>
              <p>{r.value.notes}</p>
              <ResearchDesk company={r.value.companyName} />
              {r.value.contacts.map((c, i) => (
                <p key={i}>
                  {c.name} · {c.channel} · Referral: {c.referral} {c.last && ' · Last ' + c.last}{' '}
                  {c.next && ' · Next ' + c.next}
                  {c.applicationId && (
                    <span>
                      {' '}
                      ·{' '}
                      {items.find((a) => a.id === c.applicationId)?.job.role ?? 'Role unavailable'}
                    </span>
                  )}
                </p>
              ))}
              {items.map(
                (a, i) =>
                  (r.value.contacts.some((c) => c.applicationId === a.id) ||
                    [r.value.companyName, ...(r.value.aliases ?? '').split('\n')].some(
                      (n) => norm(n) === norm(a.job.company),
                    )) && (
                    <button key={a.id} onClick={() => details(i)}>
                      {a.job.role}
                    </button>
                  ),
              )}
              <div>
                <button disabled={busy} onClick={() => visit(r.id)}>
                  Edit company
                </button>
                <button disabled={busy} onClick={() => remove(r.id)}>
                  Delete company
                </button>
              </div>
            </section>
          ))}
        </article>
      )}
    </section>
  )
}
