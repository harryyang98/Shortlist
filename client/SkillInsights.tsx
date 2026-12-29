import type { Story } from './Stories.tsx'
import { useRoute } from './Pages.tsx'
import { Learning } from './Learning.tsx'
import { shiftDay } from './agenda.ts'
import { trends } from './skillDemand.ts'
import { useCareer } from './Career.tsx'
import { useState, useMemo } from 'react'
import { compareSkills, demand, practice, type Source } from './skillDemand.ts'
import { hits, type Job } from './rules.ts'
import type { Listing } from './discovery.ts'

type Props = {
  open: boolean
  today: string
  jobs: Job[]
  openings?: Listing[]
  demo?: boolean
  versions?: { id: string; name: string; version: number; body: string }[]
  libraryMessage?: string
  loadVersions?: () => void
}
export function SkillInsights({
  open,
  today,
  jobs,
  openings,
  demo,
  versions,
  loadVersions,
  libraryMessage,
}: Props) {
  const showPlan = useRoute() === 'skills/plan'
  const [source, setSource] = useState<Source>(openings ? 'published' : 'board')
  const [days, range] = useState(30)
  const [title, role] = useState('')
  const [region, location] = useState('')
  const { data, save, busy } = useCareer()
  const plan = data.learning?.values ?? {}
  const stories = Object.values(data.stories?.values ?? {}).map((v) => JSON.parse(v) as Story)
  const [manual, declareSkills] = useState('')
  const [selected, select] = useState('')
  const [all, expand] = useState(false)
  const resume = versions?.find((v) => v.id === selected)
  const result = useMemo(
    () => (open ? demand(openings ?? [], jobs, today, source, days, title, region) : null),
    [open, openings, jobs, today, source, days, title, region],
  )
  const { rows, total, from, missingDate, missingText } = result ?? {
    rows: [],
    total: 0,
    from: '',
    missingDate: 0,
    missingText: 0,
  }
  const { evidence, declared, covered, priorities, hasProfile } = compareSkills(
    rows,
    resume?.body ?? '',
    [
      manual,
      data.profile?.values.skills,
      ...stories.filter((s) => s.action.trim() && s.result.trim()).map((s) => s.skill),
    ]
      .filter(Boolean)
      .join(', '),
  )
  const previous = useMemo(
    () =>
      open && source !== 'board'
        ? demand(openings ?? [], jobs, shiftDay(today, -days), source, days, title, region)
        : null,
    [open, source, openings, jobs, today, days, title, region],
  )
  const suggestions = priorities.filter((r) => !plan[r.skill] && (r.required > 0 || r.count > 1))
  const label =
    source === 'seen' ? 'Shortlist first found these jobs' : 'Employers published these jobs'
  if (open && openings && showPlan)
    return (
      <article className="insights skill-insights">
        <a href="#skills" className="back-link">
          ← Back to skill insights
        </a>
        <Learning skills={rows.map((r) => r.skill)} />
      </article>
    )
  return (
    <article hidden={!open} className="insights skill-insights">
      <header className="skill-heading">
        <h2>What to learn next</h2>
        <button
          type="button"
          onClick={() => {
            setSource(openings ? 'published' : 'board')
            range(30)
            role('')
            location('')
            expand(false)
          }}
        >
          Reset filters
        </button>
      </header>
      {open && (
        <>
          <p>{demo ? 'Fictional demo data. ' : ''}Each job counts once per skill.</p>
          <div className="skill-controls">
            {openings && (
              <label>
                Job sample
                <select value={source} onChange={(e) => setSource(e.target.value as Source)}>
                  <option value="published">Recently published</option>
                  <option value="seen">Recently first seen</option>
                  <option value="board">Board · all dates</option>
                </select>
              </label>
            )}
            {source !== 'board' && (
              <label>
                Time window
                <select value={days} onChange={(e) => range(Number(e.target.value))}>
                  {[7, 14, 30].map((n) => (
                    <option value={n} key={n}>
                      Last {n} days
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Job titles
              <input
                value={title}
                maxLength={160}
                onChange={(e) => role(e.target.value)}
                placeholder="Backend, full stack"
              />
            </label>
            {source !== 'board' && (
              <label>
                Location contains
                <input
                  maxLength={120}
                  value={region}
                  onChange={(e) => location(e.target.value)}
                  placeholder="Canada"
                />
              </label>
            )}
          </div>
          <p className="sample-size">
            <b>
              {total} {total === 1 ? 'description' : 'descriptions'}
            </b>{' '}
            matched ·{' '}
            {source === 'board'
              ? 'Saved applications, all dates'
              : label + ' between ' + from + ' and ' + today + ' (inclusive).'}
          </p>
          <div className="skill-tools">
            {openings && (
              <a className="plan-link" href="#skills/plan">
                Learning plan · {Object.keys(plan).length} skills →
              </a>
            )}
            {previous && (
              <details>
                <summary>Demand trends · previous {days} days</summary>
                <p>
                  Share of available descriptions mentioning each skill. Previous sample{' '}
                  {previous.total}, current sample {total}. Small samples can fluctuate.
                </p>
                {!previous.total || !total ? (
                  <p>Both periods need dated descriptions.</p>
                ) : (
                  trends({ rows, total }, previous).map((t) => (
                    <p key={t.skill}>
                      {t.skill} · {t.before}/{previous.total} → {t.now}/{total} ·{' '}
                      {t.points > 0 ? '+' : ''}
                      {t.points} percentage points
                    </p>
                  ))
                )}
              </details>
            )}
          </div>
          {!!missingDate && (
            <p>
              {missingDate} without a known publication date. Choose “Recently first seen” to
              include recent imports.
            </p>
          )}
          {!!missingText && <p>{missingText} without a description excluded.</p>}
          {total < 5 && total > 0 && (
            <p>Small sample. Check the postings before choosing a learning goal.</p>
          )}
          {!total ? (
            <p>
              No matching descriptions. Broaden the filters
              {openings
                ? ', change the job sample or add postings in Discover jobs.'
                : ' or add job descriptions to the board.'}
            </p>
          ) : !rows.length ? (
            <p>No recognized skill keywords in these descriptions.</p>
          ) : (
            <>
              <div className="skill-controls">
                <label>
                  Skills I have
                  <input
                    value={manual}
                    onChange={(e) => declareSkills(e.target.value)}
                    maxLength={2000}
                    placeholder="React, SQL, C#"
                  />
                </label>
                {loadVersions &&
                  (versions?.length ? (
                    <label>
                      Compare with resume
                      <select value={resume?.id ?? ''} onChange={(e) => select(e.target.value)}>
                        <option value="">No resume</option>
                        {versions.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.name} v{v.version}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : (
                    <button type="button" onClick={loadVersions}>
                      Load saved resumes
                    </button>
                  ))}
              </div>
              {libraryMessage && <p role="status">{libraryMessage}</p>}
              <p>
                We also check your profile and completed interview examples. Extra skills here are
                temporary.
              </p>
              {(manual.trim() || resume) && !hasProfile && (
                <p role="alert">
                  No recognized skills in your input. Check the names in the list below.
                </p>
              )}
              <div className="skill-grid">
                <div>
                  <h3>Skills in demand</h3>
                  <p>Open a skill to see up to three examples.</p>
                  {(all ? rows : rows.slice(0, 8)).map((r) => (
                    <details className="skill-line" key={r.skill}>
                      <summary>
                        {r.skill}{' '}
                        <span>
                          {r.count}/{total} · {Math.round((r.count / total) * 100)}%
                        </span>
                        <progress value={r.count} max={total} aria-label={r.skill + ' demand'} />
                        <em>
                          {r.required} required · {r.preferred} preferred ·{' '}
                          {r.count - r.required - r.preferred} mentioned
                          {evidence.has(r.skill)
                            ? ' · On resume'
                            : declared.has(r.skill)
                              ? ' · Self-reported'
                              : hasProfile
                                ? ' · No keyword match'
                                : ''}
                        </em>
                      </summary>
                      {r.examples.map((x, i) => (
                        <p key={i}>
                          <b>
                            {x.company} · {x.role}
                          </b>
                          {x.date && ' · ' + x.date}
                          <br />
                          {x.excerpt.trim()}
                        </p>
                      ))}
                    </details>
                  ))}
                  {rows.length > 8 && (
                    <button type="button" onClick={() => expand(!all)}>
                      {all ? 'Show fewer skills' : 'Show all ' + rows.length + ' skills'}
                    </button>
                  )}
                </div>
                <div className="learning">
                  <h3>{hasProfile ? 'Suggested practice' : 'Common requirements'}</h3>
                  <p>
                    {hasProfile
                      ? covered.length +
                        ' of ' +
                        rows.length +
                        ' skills mentioned in your input. ' +
                        priorities.length +
                        ' to review.'
                      : 'Enter skills or select a resume for a personal comparison.'}
                  </p>
                  {hasProfile && covered.length > 0 && (
                    <p>
                      <b>Already mentioned</b> · {covered.map((r) => r.skill).join(', ')}
                    </p>
                  )}
                  {hasProfile && resume && covered.some((r) => !evidence.has(r.skill)) && (
                    <p>
                      <b>Show on your resume</b> ·{' '}
                      {covered
                        .filter((r) => !evidence.has(r.skill))
                        .map((r) => r.skill)
                        .join(', ')}
                      . Add an example from real work.
                    </p>
                  )}
                  <details className="explain">
                    <summary>How we choose exercises</summary>
                    <p>
                      These are built-in exercises. We show skills required at least once or
                      mentioned in multiple jobs, sorted by required count, then frequency. Skills
                      already in your plan are skipped.
                    </p>
                  </details>
                  {priorities.length === 0 && (
                    <p>
                      All detected skills appear in your input. Review the examples for depth and
                      experience requirements.
                    </p>
                  )}
                  {!!priorities.length && !suggestions.length && (
                    <p>No additional priorities. Review single mentions in Skills in demand.</p>
                  )}
                  {suggestions.slice(0, 3).map((r, i) => (
                    <div className="practice" key={r.skill}>
                      <b>
                        {i + 1}. {r.skill}
                      </b>
                      <p>
                        {r.count} of {total} postings mention this skill. {r.required} explicitly
                        require it.
                      </p>
                      <p>{practice(r.skill)}</p>
                      <p>
                        Example · {r.examples[0].company} · {r.examples[0].role}
                        <br />
                        {r.examples[0].excerpt}
                      </p>
                      {openings && (
                        <button
                          disabled={busy}
                          onClick={() => void save('learning', { ...plan, [r.skill]: 'Planned' })}
                        >
                          Add {r.skill} to plan
                        </button>
                      )}
                    </div>
                  ))}
                  <details className="evidence">
                    <summary>Evidence and interview practice</summary>
                    <p>
                      Mentions alone do not establish proficiency. Match skills to a project example
                      with an action and outcome in Profile.
                    </p>
                    {rows.slice(0, 12).map((r) => {
                      const examples = stories.filter(
                        (q) =>
                          hits(q.skill).includes(r.skill) ||
                          q.skill.trim().toLowerCase() === r.skill.toLowerCase(),
                      )
                      const prove = examples.some((q) => q.action.trim() && q.result.trim())
                      const practice = examples.some((q) => !q.result.trim())
                      return (
                        <p key={r.skill}>
                          <b>{r.skill}</b> · {r.required} required / {total} postings ·{' '}
                          {practice
                            ? 'Practice an unanswered question'
                            : prove
                              ? 'Project example recorded'
                              : evidence.has(r.skill)
                                ? 'Resume mention · prepare an example'
                                : declared.has(r.skill)
                                  ? 'Declared · add evidence'
                                  : 'No example recorded'}
                        </p>
                      )
                    })}
                    <a href="#profile/questions">Review interview examples</a>
                  </details>
                </div>
              </div>
              <p>
                Keyword estimates from available descriptions only. Required and preferred labels
                use wording in the posting. Unlabeled mentions do not imply a requirement.
              </p>
            </>
          )}
        </>
      )}
    </article>
  )
}
