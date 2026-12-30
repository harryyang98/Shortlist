import { useEffect, useState, useRef } from 'react'
import type { Finding } from './semanticReview.ts'
import { writeLetter, letterResult, type LetterContext } from './coverLetterAI.ts'
import { conflicts } from './drafting.ts'
import { LetterReferences } from './LetterReferences.tsx'
import { useConnection, Recovery, Indicator } from './Connection.tsx'
import { AISettings } from './AISettings.tsx'
import { preferences } from './aiPreferences.ts'
import { explain } from './jobTargets.ts'
import { useCareer } from './Career.tsx'
import { EvidenceQuestions, SupplyFact, SaveAnswer } from './EvidenceQuestions.tsx'
import { questions, ground, type Grounded, type Detail } from './grounding.ts'
import { FitChange } from './FitReview.tsx'
import { constrainedBullet, passages, reviewText, rewrite } from './resumeReview.ts'
import { DocumentSheet } from './PrintDocument.tsx'
import type { Job } from './rules.ts'

export function ResumeAI({
  body,
  letter,
  job,
  selected,
  focus,
  findings,
  apply,
  close,
  fallback,
}: {
  letter?: LetterContext
  body: string
  job: Job
  findings?: Finding[]
  focus: string[]
  selected: string[]
  apply: (text: string, quotes: string[]) => void
  fallback: (answers: string[]) => void
  close: () => void
}) {
  const { busy } = useCareer()
  const [settings, configure] = useState(preferences)
  useEffect(() => {
    const sync = () => {
      open(false)
      warn('')
      configure(preferences())
    }
    window.addEventListener('shortlist-ai-settings', sync)
    return () => window.removeEventListener('shortlist-ai-settings', sync)
  }, [])
  const status = useConnection(settings)
  const enabled = status.connection.state === 'ready'
  const [setup, open] = useState(false)
  const [checked, verify] = useState('')
  const [items, set] = useState<Grounded[]>([])
  const [details, setDetails] = useState<Detail[]>([])
  const source = letter ? letter.resume : body
  const inputs = [...selected, ...details.map((d) => d.answer)]
  const topics = questions(job.jd, source, selected, findings).sort(
    (a, b) => Number(focus.includes(b)) - Number(focus.includes(a)),
  )
  const [error, warn] = useState('')
  const [single, select] = useState('')
  const bullets = letter ? [] : passages(body, job.jd, focus, findings, true).slice(1)
  const [running, run] = useState(false)
  const [preview, show] = useState(false)
  const controller = useRef<AbortController | null>(null)
  useEffect(() => () => controller.current?.abort(), [])
  async function generate() {
    const request = new AbortController()
    controller.current = request
    run(true)
    warn('')
    try {
      const result = letter
        ? await writeLetter(body, job, letter, inputs, focus, findings, settings, request.signal)
        : await rewrite(
            body,
            job.role,
            job.jd,
            inputs,
            request.signal,
            settings,
            focus,
            findings,
            single ? Number(single) : undefined,
          )
      if (!request.signal.aborted) {
        const grounded = ground(
          result,
          job,
          source,
          selected,
          details,
          !!letter,
          !body.trim(),
          focus,
          findings,
        )
        if (single && result[0] && grounded[0] && constrainedBullet(result[0])) {
          const wording = result[0].text.replace(/^I ([a-z])/i, (_, letter: string) =>
            letter.toUpperCase(),
          )
          grounded[0].text = wording
          grounded[0].safe = wording
        }
        set(grounded)
        if (!result.length)
          warn(
            letter
              ? 'No changes returned. Try adjusting the letter or evidence.'
              : 'No new wording was returned. Check the Summary and Experience headings and try again.',
          )
      }
    } catch (e) {
      if (!request.signal.aborted) status.retry()
      if (!request.signal.aborted)
        warn(
          e instanceof TypeError
            ? 'Cannot reach the model. Check your AI settings and local server.'
            : String(e instanceof Error ? e.message : e),
        )
    } finally {
      if (!request.signal.aborted) run(false)
    }
  }
  const invalid = items.some(
    (p) => p.decision === 'accepted' && (!p.safe.trim() || p.safe.trim() !== p.text.trim()),
  )
  const count = items.filter((p) => p.decision === 'accepted').length
  const result = letter ? letterResult(body, items, letter.name) : reviewText(body, items)
  const warnings = letter && count ? conflicts(result, job, letter.jobs) : []
  const needInput = letter && !letter.resume.trim() && !inputs.length
  return (
    <article className="draft-assistant reviewing ai-review">
      <h3>
        {job.role} · {job.company}
      </h3>
      {!items.length ? (
        <>
          {!running &&
            (enabled ? (
              <>
                <Indicator connection={status.connection} />
                <details onToggle={(e) => open(e.currentTarget.open)} open={setup}>
                  <summary>AI settings</summary>
                  {setup && <AISettings />}
                </details>
              </>
            ) : status.connection.state === 'checking' ? (
              <Indicator connection={status.connection} />
            ) : status.connection.state === 'off' ? (
              <>
                <AISettings />
                <button onClick={() => fallback(details.map((d) => d.answer))}>
                  Use a template instead
                </button>
              </>
            ) : (
              <Recovery status={status} skip={() => fallback(details.map((d) => d.answer))}>
                <AISettings />
              </Recovery>
            ))}
          {letter && enabled && (
            <p>
              {settings.style} · The model receives the job, current letter, {selected.length}{' '}
              selected Profile entries{letter.resume ? ' and the supporting resume' : ''}. Review
              the wording and verify all claims.
            </p>
          )}
          {needInput && (
            <p>
              Add an answer below, or go back and select a saved resume or Profile example. A
              previous cover letter alone cannot establish your experience.
            </p>
          )}
          {enabled && !letter && bullets.length > 0 && (
            <label>
              Optimize one experience bullet
              <select value={single} disabled={running} onChange={(e) => select(e.target.value)}>
                <option value="">Use my usual rewrite settings</option>
                {bullets.map((b, i) => (
                  <option key={b.start} value={b.start}>
                    {i + 1}. {b.original.slice(0, 100)}
                  </option>
                ))}
              </select>
              {single && <span>{bullets.find((b) => b.start === Number(single))?.original}</span>}
            </label>
          )}
          {single && (
            <p>
              The model receives this bullet, relevant posting terms and writing instructions. Other
              passages stay unchanged.
            </p>
          )}
          {enabled && !letter && !single && (
            <p>
              {settings.scope} · {settings.style}. The local model receives relevant resume
              passages, filtered posting, instructions and {selected.length} selected Profile
              entries.
            </p>
          )}
          {(enabled ||
            !!details.length ||
            status.connection.state === 'offline' ||
            status.connection.state === 'missing') &&
            !running && (
              <EvidenceQuestions topics={topics} details={details} setDetails={setDetails} />
            )}
          {!!focus.length && <p>Priorities · {focus.join(' · ')}</p>}
          {!job.jd.trim() && <p>Add a job description to this application first.</p>}
          {error && <p role="alert">{error}</p>}
          {running ? (
            <p role="status">Selecting evidence on this computer… This may take a minute.</p>
          ) : (
            enabled && (
              <button
                className="primary"
                disabled={!enabled || !!needInput || !job.jd.trim()}
                onClick={generate}
              >
                {letter && !body.trim() ? 'Generate letter' : 'Generate suggestions'}
              </button>
            )
          )}
          <button
            onClick={() => {
              controller.current?.abort()
              close()
            }}
          >
            {running ? 'Cancel' : 'Back to selection'}
          </button>
        </>
      ) : (
        <>
          <p>
            Check every suggestion against the original. Review the source and add details if
            needed. Unchanged original passages aren’t verified.
          </p>
          {!letter && <FitChange posting={job.jd} body={body} edited={result} />}
          {letter && (
            <details className="letter-sources">
              <summary>Check the job and supporting evidence</summary>
              <p>
                Confirmed sources appear beside each suggestion. Possible matches share wording or
                skills. Check the quotes against each claim.
              </p>
              <b>{focus.length ? 'Prioritized requirements' : 'Job description'}</b>
              <p>{focus.length ? focus.join('\n') : job.jd}</p>
              {!!selected.length && (
                <>
                  <b>Selected Profile examples</b>
                  <p>{selected.join('\n')}</p>
                </>
              )}
              {letter.resume && (
                <>
                  <b>Supporting resume</b>
                  <p>{letter.resume}</p>
                </>
              )}
            </details>
          )}
          {letter && !body.trim() && !letter.name.trim() && (
            <p>Add your name below the sign-off in the editor before sending.</p>
          )}
          <div className="ai-actions">
            <strong>
              {count} of {items.length} accepted
            </strong>
            <button onClick={() => show(!preview)}>
              {preview ? 'Review changes' : 'Preview accepted'}
            </button>
            <button
              className="primary"
              disabled={
                busy ||
                invalid ||
                !count ||
                (warnings.length > 0 && checked !== result) ||
                result.length > 50000 ||
                result === body
              }
              onClick={() => {
                if (!invalid)
                  apply(
                    result,
                    items
                      .filter(
                        (i) =>
                          i.decision === 'accepted' &&
                          i.fact &&
                          i.fact.label !== 'Original experience' &&
                          i.fact.label !== 'Resume',
                      )
                      .map((i) => i.fact!.quote),
                  )
              }}
            >
              Apply accepted
            </button>
            <button
              onClick={() => {
                if (confirm('Discard these AI suggestions and decisions?')) close()
              }}
            >
              Discard
            </button>
          </div>
          {!!warnings.length && (
            <div role="alert">
              <p>
                Check references for {job.company} · {warnings.join(', ')}
              </p>
              <label>
                <input
                  type="checkbox"
                  checked={checked === result}
                  onChange={(e) => verify(e.target.checked ? result : '')}
                />{' '}
                I verified these references belong in this letter
              </label>
            </div>
          )}
          {result.length > 50000 && (
            <p role="alert">Shorten the draft to 50,000 characters before applying.</p>
          )}
          {preview ? (
            <div className="paper-preview">
              <DocumentSheet
                body={result || 'Accept a paragraph to preview your letter.'}
                letter={!!letter}
              />
            </div>
          ) : (
            items.map((p) => {
              const update = (patch: Partial<Grounded>) =>
                set((old) => old.map((i) => (i.key === p.key ? { ...i, ...patch } : i)))
              const why = explain(p.original, p.text, p.target)
              const unsupported = p.text.trim() !== p.safe.trim() || !p.safe.trim()
              return (
                <div key={p.key} className="ai-change" data-state={p.decision}>
                  <h3>
                    {letter
                      ? body.trim()
                        ? 'Paragraph ' + p.key.slice(9)
                        : ['Opening', 'Supporting evidence', 'Closing'][Number(p.key.slice(9)) - 1]
                      : p.key === 'summary'
                        ? 'Summary'
                        : single
                          ? 'Selected experience bullet'
                          : 'Experience · ' + p.key.slice(6)}{' '}
                    <small>{p.decision}</small>
                    {p.template && <small>Template</small>}
                  </h3>
                  {!letter && (
                    <div className="ai-why">
                      <strong>{why.title}</strong>
                      <p>{why.reason}</p>
                      {p.target && (
                        <blockquote>
                          <b>Job description · passage {p.target.index + 1}</b>
                          {p.target.quote}
                        </blockquote>
                      )}
                    </div>
                  )}
                  {!!p.original && (
                    <p>
                      <b>Original</b>
                      <br />
                      {p.original}
                    </p>
                  )}
                  {p.alternatives.some((a) => a.repeated && a.text === p.text) && (
                    <p>This summary repeats a resume passage. Check whether it adds value here.</p>
                  )}
                  {p.alternatives.length > 1 && (
                    <details className="evidence-options">
                      <summary>
                        Choose supporting evidence · {p.alternatives.length} options
                      </summary>
                      {p.alternatives.map(({ fact, text, repeated }) => {
                        const duplicate =
                          !!letter &&
                          items.some(
                            (other) =>
                              other !== p &&
                              other.decision !== 'rejected' &&
                              other.fact?.quote === fact.quote,
                          )
                        return (
                          <button
                            key={text}
                            type="button"
                            disabled={duplicate}
                            aria-pressed={p.text === text && p.fact === fact}
                            onClick={() => update({ fact, text, safe: text, decision: 'pending' })}
                          >
                            <strong>
                              {fact.label}
                              {repeated && ' · Already in resume'}
                              {duplicate ? ' · Used in another paragraph' : ''}
                            </strong>
                            {fact.quote}
                          </button>
                        )
                      })}
                    </details>
                  )}
                  <label>
                    Suggested wording
                    <textarea
                      value={p.text}
                      maxLength={1800}
                      onChange={(e) => update({ text: e.target.value, decision: 'pending' })}
                    />
                  </label>
                  {!unsupported && p.fact && (
                    <div className="ai-why">
                      <strong>{p.fact.label}</strong>
                      <blockquote>{p.fact.quote}</blockquote>
                      {p.fact.label.startsWith('Your answer') && (
                        <SaveAnswer
                          question={p.fact.question ?? p.question}
                          key={p.fact.quote}
                          answer={p.fact.quote}
                        />
                      )}
                    </div>
                  )}
                  {letter && !p.template && (
                    <LetterReferences
                      trace={p.trace}
                      text={p.text}
                      confirmed={!unsupported && !!p.fact}
                    />
                  )}
                  {unsupported && (
                    <div role="alert">
                      <p>This wording has no confirmed source. Add a factual answer or skip it.</p>
                      {p.safe && (
                        <button onClick={() => update({ text: p.safe, decision: 'pending' })}>
                          Restore supported wording
                        </button>
                      )}
                    </div>
                  )}
                  {
                    <details open={unsupported || p.text === p.original}>
                      <summary>Add missing details</summary>
                      <SupplyFact
                        question={p.question}
                        use={(answer) =>
                          update({
                            template: false,
                            text: answer,
                            safe: answer,
                            fact: { label: 'Your answer for this draft', quote: answer },
                            decision: 'pending',
                          })
                        }
                      />
                    </details>
                  }
                  <button
                    aria-pressed={p.decision === 'accepted'}
                    disabled={unsupported || p.text.trim() === p.original}
                    onClick={() =>
                      update({ decision: p.decision === 'accepted' ? 'pending' : 'accepted' })
                    }
                  >
                    Accept
                  </button>
                  <button
                    aria-pressed={p.decision === 'rejected'}
                    onClick={() =>
                      update({ decision: p.decision === 'rejected' ? 'pending' : 'rejected' })
                    }
                  >
                    Reject
                  </button>
                </div>
              )
            })
          )}
        </>
      )}
    </article>
  )
}
