import { useEffect, useState } from 'react'
import { DocumentChanges, DocumentSheet } from './PrintDocument.tsx'
import { RequirementAnalysis } from './RequirementAnalysis.tsx'
import type { Finding } from './semanticReview.ts'
import { suggestedExperience } from './grounding.ts'
import { FitChange } from './FitReview.tsx'
import { ResumeAI } from './ResumeAI.tsx'
import { trackAnswers, oneLine, type Answer } from './answers.ts'
import { useCareer } from './Career.tsx'
import { resumePlan } from './tailorResume.ts'
import { compose, conflicts } from './drafting.ts'
import { hits, type ApplicationRow } from './rules.ts'
export function DraftAssistant({
  items,
  resumes,
  linked,
  letter,
  body,
  apply,
}: {
  resumes: { id: string; name: string; version: number; body: string }[]
  linked?: string | null
  items: ApplicationRow[]
  letter: boolean
  body: string
  apply: (text: string, row: ApplicationRow) => void
}) {
  const { data, busy, save } = useCareer()
  const records = data.answers?.values ?? {}
  const answers = Object.values(records).map((v) => (JSON.parse(v) as Answer).answer)
  function useDraft(text: string, application: ApplicationRow, quotes: string[]) {
    const next = trackAnswers(records, application.id, letter, quotes)
    apply(text, application)
    if (next) void save('answers', next)
  }
  const [id, choose] = useState(linked ?? '')
  const [resumeId, pick] = useState('')
  const version = resumes.find((v) => v.id === resumeId)
  const resume = version?.body ?? ''
  const [consent, allow] = useState(false)
  const [preview, set] = useState<string | null>(null)
  const [view, show] = useState('Tailored')
  const [ai, useAI] = useState(false)
  const [posting, editPosting] = useState<string | null>(null)
  const [findings, result] = useState<Finding[] | undefined>()
  const [focus, prioritize] = useState<string[]>([])
  const [approved, approve] = useState(false)
  const row = items.find((r) => r.id === id)
  const base = data.profile?.values ?? {}
  const profile: Record<string, string> = {
    ...base,
    experience: [...answers, base.experience].filter(Boolean).join('\n'),
  }
  const target = row ? { ...row.job, jd: posting ?? row.job.jd } : null
  const plan = target ? resumePlan(profile, target, body) : null
  const [selection, select] = useState<string[] | null>(null)
  const recommended =
    plan && target && body.trim() && !selection
      ? suggestedExperience(
          target.jd,
          letter ? resume : body,
          plan.candidates.filter((c) => !c.skill && !c.duplicate).map((c) => c.text),
        )
      : []
  const selected = selection ?? [...new Set([...(plan?.selected ?? []), ...recommended])]
  const warnings =
    letter && preview && row
      ? conflicts(
          preview,
          row.job,
          items.map((x) => x.job),
        )
      : []
  useEffect(() => approve(false), [preview, id])
  useEffect(() => {
    useAI(false)
    editPosting(null)
    result(undefined)
    prioritize([])
    select(null)
    allow(false)
    set(null)
  }, [body, row?.version])
  if (ai && row && consent)
    return (
      <ResumeAI
        key={row.id + row.version}
        body={body}
        job={target!}
        letter={
          letter
            ? {
                resume,
                version: version ? version.name + ' v' + version.version : undefined,
                name: profile.name ?? '',
                jobs: items.map((r) => r.job),
              }
            : undefined
        }
        findings={findings}
        focus={focus}
        selected={selected}
        fallback={(answers) => {
          const evidence = [...new Set([...selected, ...answers])]
          select(evidence)
          useAI(false)
          show('Tailored')
          const draft = compose(
            {
              ...profile,
              experience: [profile.experience, ...answers].filter(Boolean).join('\n'),
            },
            target!,
            letter,
            body,
            evidence,
          )
          set(
            draft ||
              (letter
                ? [
                    'Dear hiring team,',
                    'I am applying for the ' +
                      row.job.role +
                      ' position at ' +
                      row.job.company +
                      '.',
                    'Thank you for considering my application.',
                    'Sincerely,\n' + (profile.name ?? ''),
                  ].join('\n\n')
                : body),
          )
        }}
        close={() => {
          useAI(false)
          allow(false)
        }}
        apply={(text, quotes) => {
          useDraft(text, row, quotes)
          useAI(false)
          allow(false)
        }}
      />
    )
  const canRewrite = letter || !!body.trim()
  return (
    <article className={preview === null ? 'draft-assistant' : 'draft-assistant reviewing'}>
      <div hidden={preview !== null}>
        <h3>{body.trim() ? 'Tailor to a role' : 'Start from your profile'}</h3>
        <p>
          {letter
            ? 'Choose a job and supporting evidence. Review the AI draft one paragraph at a time, or preview a local template.'
            : canRewrite
              ? 'Use local AI to rewrite the summary and experience, or create a rule-based preview to reorder skills and add selected details.'
              : 'Select saved Profile details to build your resume.'}
        </p>
        <label>
          Target application
          <select
            value={id}
            onChange={(e) => {
              editPosting(null)
              result(undefined)
              prioritize([])
              select(null)
              choose(e.target.value)
              allow(false)
              set(null)
            }}
          >
            <option value="">Choose a role</option>
            {items.map((r) => (
              <option key={r.id} value={r.id}>
                {r.job.role} · {r.job.company}
              </option>
            ))}
          </select>
        </label>
        {letter && (
          <label>
            Supporting resume (optional)
            <select
              value={resumeId}
              onChange={(e) => {
                pick(e.target.value)
                select(null)
                result(undefined)
                prioritize([])
                allow(false)
              }}
            >
              <option value="">Use only the letter and selected Profile details</option>
              {resumes.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} · v{v.version}
                </option>
              ))}
            </select>
          </label>
        )}
        {canRewrite && target && (
          <details className="posting-copy">
            <summary>Review or paste full job description</summary>
            <label>
              Job description for this draft
              <textarea
                maxLength={30000}
                value={target.jd}
                onChange={(e) => {
                  editPosting(e.target.value)
                  result(undefined)
                  prioritize([])
                  select(null)
                  allow(false)
                }}
              />
            </label>
            <p>This only changes the tailoring input. Your application stays unchanged.</p>
          </details>
        )}
        {row &&
          (canRewrite && plan && (!letter || resume) ? (
            <RequirementAnalysis
              key={JSON.stringify([row.id, target!.jd, body, resumeId, data.profile?.revision])}
              entries={plan.candidates.map((c) => c.text)}
              findings={findings}
              onResult={result}
              posting={target!.jd}
              body={letter ? resume : body}
              experience={plan.candidates
                .filter((c) => (findings || !c.skill) && !c.duplicate)
                .map((c) => c.text)}
              selected={selected}
              select={select}
              focus={focus}
              prioritize={prioritize}
            />
          ) : (
            <SkillComparison posting={row.job.jd} body={body} />
          ))}
        {plan && (
          <div className="profile-picks">
            <h3>From your Profile</h3>
            {profile.name && !body.trim() && <p>Display name · {profile.name}</p>}
            {!plan.candidates.length ? (
              <p>
                No saved experience or skills. <a href="#profile">Complete your Profile</a> and save
                it first. Importing a resume leaves Profile unchanged.
              </p>
            ) : (
              <>
                <p>
                  {findings
                    ? 'Matching experience is preselected. Review what to include.'
                    : 'Job matches are preselected.'}{' '}
                  Items already in your resume are locked to avoid duplicates.
                </p>
                {plan.candidates.map((c) => (
                  <label key={c.text}>
                    <input
                      type="checkbox"
                      disabled={c.duplicate}
                      checked={c.duplicate || selected.includes(c.text)}
                      onChange={(e) =>
                        select(
                          e.target.checked
                            ? [...selected, c.text]
                            : selected.filter((t) => t !== c.text),
                        )
                      }
                    />
                    <span>{c.text}</span>
                    <small>
                      {c.duplicate
                        ? 'Already included'
                        : answers.includes(c.text)
                          ? 'Saved answer'
                          : !findings && c.score
                            ? 'Job match'
                            : c.skill
                              ? 'Skill'
                              : 'Experience'}
                    </small>
                  </label>
                ))}
              </>
            )}
          </div>
        )}
      </div>
      {preview !== null && (
        <h3>
          {row?.job.role} · {row?.job.company}
        </h3>
      )}
      <label hidden={!letter && preview !== null}>
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => {
            allow(e.target.checked)
            set(null)
          }}
        />{' '}
        Use my profile, this posting and the current document
        {letter && resume ? ' plus the selected resume' : ''} for this preview
      </label>
      {canRewrite && preview === null && (
        <button
          className="primary"
          disabled={busy || !row || !consent}
          onClick={() => {
            select(selected)
            useAI(true)
          }}
        >
          {letter && !body.trim() ? 'Draft with local AI' : 'Tailor with local AI'}
        </button>
      )}
      <button
        hidden={preview !== null}
        className={canRewrite ? '' : 'primary'}
        disabled={busy || !row || !consent || preview !== null}
        onClick={() => {
          show('Tailored')
          if (row && consent) set(compose(profile, target!, letter, body, selected))
        }}
      >
        Create preview
      </button>
      {preview === '' && (
        <p>Add skills or experience in Profile, or enter existing document text first.</p>
      )}
      {preview !== null && (
        <>
          {!letter && target && (
            <FitChange posting={target.jd} body={body} edited={preview} draft />
          )}
          {plan && (
            <div className="profile-review">
              {preview === body ? (
                <p>
                  No changes suggested. Check your Profile selections or edit the draft directly.
                </p>
              ) : null}
              {selected.length ? (
                <details>
                  <summary>Selected evidence · {selected.length}</summary>
                  <ul>
                    {selected.map((t) => (
                      <li key={t}>{t}</li>
                    ))}
                  </ul>
                </details>
              ) : (
                <p>No new Profile skills or achievements selected.</p>
              )}
              <button
                onClick={() => {
                  if (
                    preview === compose(profile, target!, letter, body, selected) ||
                    confirm('Discard draft edits and change the selection?')
                  ) {
                    set(null)
                    allow(false)
                  }
                }}
              >
                Change selection
              </button>
            </div>
          )}
          {warnings.length > 0 && (
            <div role="alert">
              <p>
                Review possible conflicts for {row?.job.company} · {row?.job.role}
              </p>
              <ul>
                {warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
              <label>
                <input
                  type="checkbox"
                  checked={approved}
                  onChange={(e) => approve(e.target.checked)}
                />{' '}
                I verified these references belong in this letter
              </label>
            </div>
          )}
          {preview.length > 50000 && <p>Shorten to 50,000 characters before applying.</p>}
          <button
            className="primary"
            disabled={
              busy ||
              (!approved && warnings.length > 0) ||
              !row ||
              preview === body ||
              !preview.trim() ||
              preview.length > 50000
            }
            onClick={() => {
              if (row && consent) {
                useDraft(
                  preview,
                  row,
                  selected.filter(
                    (s) => oneLine(preview).includes(s) && !oneLine(body).includes(s),
                  ),
                )
                set(null)
                allow(false)
              }
            }}
          >
            Use preview in editor
          </button>
          <button
            onClick={() => {
              set(null)
              allow(false)
            }}
          >
            Discard preview
          </button>
          <p>Apply to replace the editor text. Saved versions stay intact.</p>
          <div className="doc-toolbar">
            {['Tailored', ...(body ? ['Original', 'Changes'] : []), 'Edit draft'].map((name) => (
              <button key={name} aria-pressed={view === name} onClick={() => show(name)}>
                {name}
              </button>
            ))}
          </div>
          {view === 'Edit draft' ? (
            <div className="write-sheet">
              <label>
                Editable preview
                <textarea value={preview} onChange={(e) => set(e.target.value)} />
              </label>
            </div>
          ) : view === 'Changes' ? (
            <DocumentChanges before={body} after={preview} letter={letter} />
          ) : (
            <div className="paper-preview">
              <DocumentSheet body={view === 'Original' ? body : preview} letter={letter} />
            </div>
          )}
        </>
      )}
    </article>
  )
}
function SkillComparison({ posting, body }: { posting: string; body: string }) {
  const required = hits(posting),
    present = new Set(hits(body))
  const found = required.filter((s) => present.has(s))
  const missing = required.filter((s) => !present.has(s))
  return (
    <div className="tailor-check">
      <b>
        {found.length} of {required.length} posting keywords found
      </b>
      {!!found.length && <p>In your document · {found.join(', ')}</p>}
      {!!missing.length && (
        <p>Check for examples of {missing.join(', ')}. Include only experience you have.</p>
      )}
      {!required.length && <p>No recognized skills. Check the original posting.</p>}
    </div>
  )
}
