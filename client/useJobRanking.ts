import { useEffect, useMemo, useRef, useState } from 'react'
import { preferences } from './aiPreferences.ts'
import { desktop, exchange } from './api.ts'
import type { Match } from './agenda.ts'
import type { Preferences } from './discovery.ts'
import { identity } from './feedback.ts'
import { demoFit } from './demoRanking.ts'
import { evaluateJob, fitKey, readFit, type Fit } from './jobFit.ts'

const path = '/api/v1/desktop/job-cache'
type Cache = Record<string, string>
async function loadCache(): Promise<Cache> {
  const response = await exchange(path)
  return JSON.parse(new TextDecoder().decode(response.bytes))
}
const eligible = (m: Match) =>
  !m.tracked && !m.until && !m.excluded && !m.expired && !m.reviewRequired
function excerpt(text: string, limit: number) {
  return text.length <= limit
    ? text
    : text.slice(0, limit * 0.75) + ' … ' + text.slice(-limit * 0.25)
}
type Fields = Record<string, string>
export function useJobRanking(
  ranked: Match[],
  hidden: Match[],
  flags: Fields | undefined,
  p: Preferences,
  profile: Fields | undefined,
  resume: string,
  enabled: boolean,
  loading: boolean,
  simulated: boolean,
) {
  const [model, select] = useState(preferences)
  const [attempt, retry] = useState(0)
  const [failure, fail] = useState('')
  const [cacheError, warn] = useState(false)
  const cache = useRef<Promise<Cache> | null>(null)
  const writes = useRef(Promise.resolve())
  useEffect(() => {
    const sync = () => select(preferences())
    window.addEventListener('shortlist-ai-settings', sync)
    return () => window.removeEventListener('shortlist-ai-settings', sync)
  }, [])
  const configured = !!model.model && ['ollama', 'llama'].includes(model.engine)
  const background = [profile?.skills, profile?.experience, resume].some((s) => s?.trim())
  const active = simulated || (enabled && configured)
  const plan = useMemo(() => {
    if (simulated || !active || loading || !background) return null
    const dismissed = hidden
      .filter((m) => flags?.[identity(m)] !== 'hidden')
      .slice(0, 8)
      .map((m) => ({ title: m.job.role, reason: flags?.[identity(m)] }))
    const context = {
      target: profile?.target,
      experience: excerpt(profile?.experience ?? '', 2200),
      skills: profile?.skills,
      resume: excerpt(resume, 3600),
      searchTerms: p.roles,
      level: p.level,
      desiredSkills: p.skills,
      dismissed,
    }
    const jobs = ranked.filter(eligible)
    return { jobs, context }
  }, [
    simulated,
    active,
    loading,
    background,
    profile,
    resume,
    p,
    hidden,
    flags,
    ranked,
    model,
    attempt,
  ])
  const [results, setResults] = useState<{ plan: typeof plan; scores: Map<Match, Fit> }>()
  useEffect(() => {
    fail('')
    if (!plan || !plan.jobs.length) return
    const controller = new AbortController()
    const { signal } = controller
    async function run(queue: NonNullable<typeof plan>) {
      const scores = new Map<Match, Fit>()
      const publish = () => setResults({ plan: queue, scores: new Map(scores) })
      cache.current ??= loadCache().catch(() => {
        warn(true)
        return {}
      })
      const saved = await cache.current
      const scope = await fitKey(
        JSON.stringify([
          'job-fit-v2',
          model.engine,
          model.port,
          model.model,
          queue.context,
          profile,
          resume,
        ]),
      )
      const pending: { match: Match; key: string }[] = []
      for (const match of queue.jobs) {
        signal.throwIfAborted()
        const key = await fitKey(scope + JSON.stringify(match.listing.opening))
        if (saved[key]) {
          try {
            scores.set(match, readFit(JSON.parse(saved[key])))
            continue
          } catch {
            delete saved[key]
          }
        }
        pending.push({ match, key })
      }
      signal.throwIfAborted()
      publish()
      let failures = 0
      let lastError = ''
      for (const { match, key } of pending) {
        signal.throwIfAborted()
        const { role, company, jd } = match.job
        const input = JSON.stringify({
          candidate: queue.context,
          posting: { role, company, description: excerpt(jd, 4500) },
        })
        let fit: Fit
        try {
          fit = await evaluateJob(
            input,
            model,
            AbortSignal.any([signal, AbortSignal.timeout(90000)]),
          )
        } catch (error) {
          signal.throwIfAborted()
          lastError =
            error instanceof DOMException && error.name === 'TimeoutError'
              ? 'The model took over 90 seconds to respond.'
              : error instanceof Error && error.message.startsWith('Model ')
                ? error.message
                : 'Check the selected model and local server in AI settings.'
          if (++failures >= 3) break
          continue
        }
        signal.throwIfAborted()
        failures = 0
        scores.set(match, fit)
        publish()
        saved[key] = JSON.stringify(fit)
        const keys = Object.keys(saved)
        if (keys.length > 600) delete saved[keys[0]]
        writes.current = writes.current
          .then(async () => {
            await exchange(path, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(saved),
            })
            warn(false)
          })
          .catch(() => warn(true))
      }
      if (scores.size < queue.jobs.length) fail(lastError)
    }
    const timer = setTimeout(
      () =>
        void run(plan).catch(() => {
          if (!signal.aborted) fail('Could not prepare the job data.')
        }),
      650,
    )
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [plan, model, profile, resume])
  const scores = results?.plan === plan ? results?.scores : undefined
  const sorted = useMemo(
    () =>
      active
        ? ranked
            .map((m) => ({
              ...m,
              fit: (simulated && eligible(m) ? demoFit(m) : scores?.get(m)) ?? null,
            }))
            .sort(
              (a, b) =>
                Number(eligible(b)) - Number(eligible(a)) ||
                Number(!!b.fit?.strong) - Number(!!a.fit?.strong) ||
                (b.fit?.score ?? -1) - (a.fit?.score ?? -1),
            )
        : ranked,
    [simulated, active, ranked, scores],
  )
  const count = scores?.size ?? 0
  const total = plan?.jobs.length ?? 0
  const status = simulated
    ? 'Simulated AI ranking for Alex, a fictional backend developer.'
    : !desktop || !enabled
      ? ''
      : !configured
        ? 'Choose a local model in AI settings to rank jobs.'
        : loading
          ? 'Loading ranking details…'
          : !background
            ? 'Add experience or skills to your profile, or select a résumé for AI matching.'
            : failure
              ? `Reviewed ${count} of ${total}. ${failure} Unreviewed jobs stay in All openings.`
              : count < total
                ? `${model.model} · Reviewing jobs · ${count} of ${total}`
                : `${model.model} · ${count} reviewed · ${sorted.filter((m) => m.fit?.strong).length} strong matches`
  return { ranked: sorted, active, status, cacheError, failure, retry: () => retry((n) => n + 1) }
}
