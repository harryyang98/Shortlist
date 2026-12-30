import { PeopleSearch } from './PeopleSearch.tsx'
import { useState } from 'react'
import { useLocalDay } from './useLocalDay.ts'
import { useRecords } from './useRecords.ts'
import { norm, type ApplicationRow } from './rules.ts'
import {
  categories,
  peopleIn,
  directEvidence,
  researchQueries,
  sourceUrl,
  type Research,
  type Category,
} from './research.ts'

export function ResearchDesk({ row, company }: { row?: ApplicationRow; company?: string }) {
  const [open, toggle] = useState(false)
  const managers = useRecords<Research>('research').rows.filter(
    (r) =>
      row &&
      r.value.applicationId === row.id &&
      r.value.confirmed &&
      r.value.company === row.job.company &&
      r.value.role === row.job.role,
  )
  return (
    <details
      className="workbench research"
      onToggle={(e) => {
        if (e.currentTarget.open) toggle(true)
      }}
    >
      <summary>
        Find the hiring manager &amp; research company
        {managers.length > 0 && ' · ' + managers.map((r) => r.value.name).join(', ')}
      </summary>
      {open && <ResearchForm row={row} company={company} />}
    </details>
  )
}
function ResearchForm({ row, company }: { row?: ApplicationRow; company?: string }) {
  const today = useLocalDay()
  const { update, rows, busy, message } = useRecords<Research>('research')
  const employer = row?.job.company ?? company ?? ''
  const role = row?.job.role ?? ''
  const [team, focus] = useState('')
  const [search, allow] = useState(false)
  const [source, paste] = useState('')
  const [category, kind] = useState<Category>('Company overview')
  const [name, person] = useState('')
  const [quote, cite] = useState('')
  const [url, reference] = useState('')
  const [note, write] = useState('')
  const [published, date] = useState('')
  const [confirmed, confirm] = useState(false)
  const [editing, select] = useState('')
  const posting = peopleIn(row?.job.jd ?? '')
  const names = peopleIn(source)
  const contact = categories.slice(0, 3).some((v) => v === category)
  const manager = category === 'Hiring manager'
  const proof = directEvidence(quote, name)
  const valid =
    sourceUrl(url.trim()) &&
    quote.trim() &&
    (!contact || (name.trim() && quote.toLowerCase().includes(name.trim().toLowerCase()))) &&
    (!manager || (confirmed && proof && row)) &&
    (!published || published <= today)
  const saved = rows
    .filter((r) => norm(r.value.company) === norm(employer))
    .sort((a, b) => b.value.checked.localeCompare(a.value.checked))
  function fill(r?: Research, id = '') {
    select(id)
    kind(r?.category ?? 'Company overview')
    person(r?.name ?? '')
    cite(r?.quote ?? '')
    reference(r?.url ?? '')
    write(r?.note ?? '')
    date(r?.published ?? '')
    confirm(false)
  }
  function candidates(leads: ReturnType<typeof peopleIn>, fromPosting: boolean) {
    return leads.map((lead) => (
      <div key={lead.name} className="research-lead">
        <b>{lead.name}</b> ·{' '}
        {lead.category === 'Hiring manager' ? 'Named hiring manager · verify' : lead.category}
        <blockquote>{lead.quote}</blockquote>
        <button
          type="button"
          onClick={() => {
            kind(lead.category === 'Hiring manager' && !row ? 'Possible team lead' : lead.category)
            person(lead.name)
            cite(lead.quote)
            confirm(false)
            reference(fromPosting ? sourceUrl(row?.job.url ?? '') : '')
          }}
        >
          Use this lead
        </button>
      </div>
    ))
  }
  return (
    <>
      <h4>
        {employer}
        {role && ' · ' + role}
      </h4>
      {row &&
        (posting.length ? (
          candidates(posting, true)
        ) : (
          <p>
            No named hiring contact found in the posting. A reporting title alone cannot identify
            the hiring manager.
          </p>
        ))}
      <p>
        Check the current job, team and location. A recruiter, a manager at the company or someone
        sharing a vacancy may have a different role.
      </p>
      <label>
        Team or location for search
        <input
          maxLength={120}
          value={team}
          onChange={(e) => {
            focus(e.target.value)
            allow(false)
          }}
        />
      </label>
      <PeopleSearch
        key={team}
        row={row}
        role={role}
        company={employer}
        team={team}
        saved={saved.map((r) => r.value)}
        select={(c, n, u, q) => {
          fill()
          kind(c === 'Hiring manager' && !row ? 'Possible team lead' : c)
          person(n)
          reference(u)
          cite(q)
        }}
      />
      <label className="source-choice">
        <input type="checkbox" checked={search} onChange={(e) => allow(e.target.checked)} />
        <span>Show Google search links. Opening one shares the displayed query with Google.</span>
      </label>
      {search &&
        researchQueries(employer, role, team).map(([label, q]) => (
          <p key={label}>
            <a
              target="_blank"
              rel="noopener noreferrer"
              href={'https://www.google.com/search?q=' + encodeURIComponent(q)}
            >
              {label} ↗
            </a>
            <br />
            {q}
          </p>
        ))}
      <label>
        Public page or announcement text
        <textarea
          rows={3}
          maxLength={40000}
          value={source}
          onChange={(e) => paste(e.target.value)}
        />
      </label>
      {source.trim() &&
        (names.length ? (
          candidates(names, false)
        ) : (
          <p>No clear name found. Copy a relevant quote below or leave the person unknown.</p>
        ))}
      <h4>{editing ? 'Review saved source' : 'Record a source'}</h4>
      <label>
        Research topic
        <select
          value={category}
          onChange={(e) => {
            kind(e.target.value as Category)
            confirm(false)
          }}
        >
          {categories
            .filter((c) => row || c !== 'Hiring manager')
            .map((c) => (
              <option key={c}>{c}</option>
            ))}
        </select>
      </label>
      {contact && (
        <label>
          Professional name
          <input
            maxLength={100}
            value={name}
            onChange={(e) => {
              person(e.target.value)
              confirm(false)
            }}
          />
        </label>
      )}
      <label>
        Public source URL
        <input
          type="url"
          maxLength={1200}
          placeholder="https://"
          value={url}
          onChange={(e) => {
            reference(e.target.value)
            confirm(false)
          }}
        />
      </label>
      {url && !sourceUrl(url.trim()) && <p>Use a full HTTPS link without credentials.</p>}
      <label>
        Exact source excerpt
        <textarea
          rows={3}
          maxLength={600}
          value={quote}
          onChange={(e) => {
            cite(e.target.value)
            confirm(false)
          }}
        />
      </label>
      {contact && (
        <p>
          Include the person’s name in the quote. Keep private contact details out of research
          notes.
        </p>
      )}
      {manager && (
        <label className="source-choice">
          <input
            type="checkbox"
            disabled={!proof}
            checked={confirmed}
            onChange={(e) => confirm(e.target.checked)}
          />
          <span>
            I verified that this source explicitly names this person as the hiring manager for this
            opening. The quote must include “hiring manager”.
          </span>
        </label>
      )}
      <label>
        Publication date if known
        <input type="date" max={today} value={published} onChange={(e) => date(e.target.value)} />
      </label>
      <label>
        Questions to ask the team
        <textarea maxLength={700} value={note} onChange={(e) => write(e.target.value)} />
      </label>
      <p>
        Save each source separately. The pasted page stays in this tab. Saving research updates
        Companies immediately.
      </p>
      <button
        type="button"
        className="primary"
        disabled={busy || !valid}
        onClick={async () => {
          if (
            await update(editing, {
              company: employer,
              role,
              applicationId: row?.id ?? null,
              category,
              name: contact ? name.trim() : '',
              quote: quote.trim(),
              url: url.trim(),
              checked: today,
              published: published || null,
              note,
              confirmed: manager && confirmed,
            })
          ) {
            fill()
            paste('')
          }
        }}
      >
        {editing ? 'Update research' : 'Save research'}
      </button>
      {editing && (
        <button type="button" onClick={() => fill()}>
          Cancel changes
        </button>
      )}
      <p role="status">{message}</p>
      <h4>
        Company brief · {saved.length} {saved.length === 1 ? 'source' : 'sources'}
      </h4>
      {saved.map(({ id, value: r }) => (
        <div className="research-lead" key={id}>
          <b>
            {r.name && r.name + ' · '}
            {r.category}
          </b>
          {r.role && (
            <p>
              {r.role}
              {r.applicationId !== row?.id && ' · Separate application'}
            </p>
          )}
          {r.confirmed && <p>Verified by you for the linked opening on {r.checked}</p>}
          <blockquote>{r.quote}</blockquote>
          {sourceUrl(r.url) && (
            <a href={r.url} rel="noopener noreferrer" target="_blank">
              {new URL(r.url).hostname} ↗
            </a>
          )}{' '}
          · {r.published ? 'Published ' + r.published + ' · ' : ''}Checked {r.checked}
          {r.note && <p>{r.note}</p>}
          {(r.applicationId ?? undefined) === row?.id && (
            <button type="button" disabled={busy} onClick={() => fill(r, id)}>
              Edit source
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              if ((await update(id, null)) && id === editing) fill()
            }}
          >
            Delete source
          </button>
        </div>
      ))}
    </>
  )
}
