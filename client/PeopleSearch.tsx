import { useState } from 'react'
import { exchange } from './api.ts'
import { useCareer } from './Career.tsx'
import { candidates, type Hit } from './network.ts'
import { sourceUrl, type Research, type Category } from './research.ts'
import type { Feed } from './discovery.ts'
import type { ApplicationRow } from './rules.ts'
export function PeopleSearch({
  company,
  role,
  team,
  row,
  saved,
  select,
}: {
  company: string
  role: string
  team: string
  row?: ApplicationRow
  saved: Research[]
  select: (category: Category, name: string, url: string, excerpt: string) => void
}) {
  const { demo } = useCareer()
  const [hits, set] = useState<Hit[]>([])
  const [topic, choose] = useState('people')
  const [busy, lock] = useState(false)
  const [message, say] = useState('')
  const [consent, allow] = useState(false)
  const sources: Hit[] = saved.map((s) => ({
    url: s.url,
    title: s.company + ' ' + s.role,
    text: s.quote,
  }))
  if (row?.job.url)
    sources.push({ url: row.job.url, title: company + ' ' + role, text: row.job.jd })
  const leads = candidates([...sources, ...hits], company, role)
  async function search(web: boolean) {
    lock(true)
    say('')
    set([])
    try {
      if (web) {
        if (!consent || demo) return
        allow(false)
        const result = await exchange('/api/v1/public-search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ company, role, team, topic, consent }),
        })
        const data = JSON.parse(new TextDecoder().decode(result.bytes))
        if (data.state === 'disabled') {
          say(
            'Brave Search is not configured. Search cached boards or use the manual search links below.',
          )
          return
        }
        const found = (data.results as Hit[]).filter((h) => sourceUrl(h.url))
        set(found)
        say(found.length + ' public results. Check the original pages before saving a finding.')
      } else {
        const result = await exchange('/api/v1/discovery')
        const data: Feed = JSON.parse(new TextDecoder().decode(result.bytes))
        const found = data.jobs
          .filter(
            (j) =>
              !j.manualId &&
              j.opening.company.toLowerCase() === company.toLowerCase() &&
              sourceUrl(j.opening.url),
          )
          .map(({ opening: o }) => ({
            url: o.url,
            title: o.company + ' ' + o.role,
            text: o.description,
          }))
        set(found)
        say('Checked ' + found.length + ' cached openings for this employer.')
      }
    } catch {
      say('Search unavailable. Check your connection or use manual research.')
    } finally {
      lock(false)
    }
  }
  return (
    <div className="lead-search">
      <h4>Find public sources</h4>
      {!demo ? (
        <>
          <button type="button" disabled={busy} onClick={() => search(false)}>
            Scan cached employer postings
          </button>
          <label>
            Public search topic
            <select
              value={topic}
              disabled={busy}
              onChange={(e) => {
                choose(e.target.value)
                set([])
                allow(false)
                say('')
              }}
            >
              <option value="people">Hiring team</option>
              <option value="growth">Recent hiring and expansion</option>
            </select>
          </label>
          <label className="source-choice">
            <input
              type="checkbox"
              checked={consent}
              disabled={busy}
              onChange={(e) => allow(e.target.checked)}
            />
            <span>
              Allow one Brave Search request for {company} {role} {team} and this topic. Requires a
              server key and may use paid quota.
            </span>
          </label>
          <button type="button" disabled={busy || !consent} onClick={() => search(true)}>
            Search public sources
          </button>
        </>
      ) : (
        <p>Demo uses supplied excerpts. Live searches are available on My board.</p>
      )}
      <p role="status">{busy ? 'Checking sources…' : message}</p>
      {leads.length > 0 && (
        <>
          <h4>Potential contacts by evidence</h4>
          <p>Review these clues before confirming a role. Names can refer to different people.</p>
        </>
      )}
      {leads.map((l) => (
        <div key={l.name} className="research-lead">
          <b>
            {l.name} · {l.category === 'Hiring manager' ? 'Manager mention' : l.category}
          </b>
          <p>{l.why}</p>
          {l.sources.map((s) => (
            <div key={s.url}>
              <a href={s.url} target="_blank" rel="noreferrer">
                {new URL(s.url).hostname} ↗
              </a>
              <blockquote>{s.text}</blockquote>
              <button type="button" onClick={() => select(l.category, l.name, s.url, s.text)}>
                Review lead
              </button>
            </div>
          ))}
        </div>
      ))}
      {!!hits.length && !leads.length && topic === 'people' && (
        <p>No employer-linked names detected. Check the source pages for team information.</p>
      )}
      {!!hits.length && (
        <details>
          <summary>Review source pages · {hits.length}</summary>
          {hits.map((h, i) => (
            <div key={i}>
              <a href={h.url} target="_blank" rel="noreferrer">
                {h.title} ↗
              </a>
              <p>{h.text.slice(0, 450)}</p>
              <button
                type="button"
                onClick={() =>
                  select(
                    topic === 'growth' ? 'Recent news' : 'Company overview',
                    '',
                    h.url,
                    h.text.slice(0, 600),
                  )
                }
              >
                Review excerpt
              </button>
            </div>
          ))}
        </details>
      )}
    </div>
  )
}
