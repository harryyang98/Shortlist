import { useState, useEffect, useRef, type ComponentProps } from 'react'
import { useConnection, Recovery, Indicator } from './Connection.tsx'
import { AISettings } from './AISettings.tsx'
import { preferences } from './aiPreferences.ts'
import { analyze, type Finding } from './semanticReview.ts'
import { suggestedExperience } from './grounding.ts'
import { GapReview } from './GapReview.tsx'

export function RequirementAnalysis({
  entries,
  onResult,
  ...props
}: ComponentProps<typeof GapReview> & {
  entries: string[]
  onResult: (results: Finding[] | undefined) => void
}) {
  const [settings, configure] = useState(preferences)
  const health = useConnection(settings)
  const [rules, skip] = useState(false)
  const [setup, open] = useState(false)
  const [busy, status] = useState('')
  const [error, warn] = useState('')
  const ref = useRef<AbortController | null>(null)
  useEffect(() => {
    const sync = () => {
      ref.current?.abort()
      status('')
      skip(false)
      open(false)
      warn('')
      configure(preferences())
      onResult(undefined)
    }
    window.addEventListener('shortlist-ai-settings', sync)
    return () => {
      ref.current?.abort()
      window.removeEventListener('shortlist-ai-settings', sync)
    }
  }, [onResult])
  async function start() {
    const request = new AbortController()
    ref.current = request
    warn('')
    try {
      const results = await analyze(
        props.posting,
        props.body,
        entries,
        settings,
        request.signal,
        status,
      )
      if (!request.signal.aborted) {
        props.prioritize([])
        props.select(suggestedExperience(props.posting, props.body, props.experience, results))
        onResult(results)
      }
    } catch (e) {
      if (!request.signal.aborted) health.retry()
      if (!request.signal.aborted)
        warn(
          e instanceof TypeError
            ? 'Cannot reach the local model. Check AI settings and the local helper.'
            : e instanceof Error
              ? e.message
              : 'Analysis failed.',
        )
    } finally {
      if (!request.signal.aborted) status('')
    }
  }
  if (!busy && !rules && ['missing', 'offline'].includes(health.connection.state))
    return (
      <>
        <Recovery
          status={health}
          skip={() => {
            skip(true)
            onResult(undefined)
          }}
        >
          <AISettings />
        </Recovery>
        <GapReview {...props} />
      </>
    )
  if (
    !busy &&
    !rules &&
    settings.engine &&
    settings.engine !== 'off' &&
    health.connection.state === 'checking'
  )
    return <Indicator connection={health.connection} />
  if (rules || !['qwen', 'llama', 'ollama'].includes(settings.engine))
    return (
      <>
        <button type="button" onClick={() => open(!setup)} aria-expanded={setup}>
          {setup ? 'Hide setup' : 'Set up local AI'}
        </button>
        {setup && <AISettings />}
        <p>Showing the rule-based review until you enable a local model.</p>
        <GapReview {...props} />
      </>
    )
  return (
    <>
      <div className="tailor-check">
        <Indicator connection={health.connection} />
        <b>Compare requirements with local AI</b>
        <p>
          {settings.engine === 'qwen' ? 'Your local helper' : settings.model} will read the posting,
          resume and all saved Profile skills and achievements on this computer. Review each match
          before using it.
        </p>
        {busy ? (
          <>
            <p role="status">{busy}</p>
            <button
              onClick={() => {
                ref.current?.abort()
                status('')
              }}
            >
              Cancel analysis
            </button>
          </>
        ) : (
          <button className="primary" disabled={!props.posting.trim()} onClick={start}>
            {props.findings ? 'Analyze again' : 'Analyze requirements'}
          </button>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
      {props.findings ? (
        <GapReview {...props} />
      ) : (
        <p>
          Analyze first to guide the rewrite with verified source passages. You can also skip ahead
          for a rule-based selection.
        </p>
      )}
    </>
  )
}
