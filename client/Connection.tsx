import { useEffect, useRef, useState } from 'react'
import { checkLocal, pullModel, recommendedModel, type Connection } from './localConnection.ts'
import type { Preferences } from './aiPreferences.ts'
const checking: Connection = { state: 'checking', message: 'Checking this computer…', models: [] }
export function useConnection(settings: Preferences) {
  const { engine, port, model } = settings
  const [nonce, refresh] = useState(0)
  const key = JSON.stringify([engine, port, model])
  const [last, set] = useState({ key: '', connection: checking, nonce: -1 })
  function retry() {
    refresh((n) => n + 1)
  }
  useEffect(() => {
    const controller = new AbortController()
    checkLocal(settings, AbortSignal.any([controller.signal, AbortSignal.timeout(4500)])).then(
      (connection) => {
        if (!controller.signal.aborted) set({ key, connection, nonce })
      },
    )
    window.addEventListener('focus', retry)
    return () => {
      controller.abort()
      window.removeEventListener('focus', retry)
    }
  }, [key, nonce])
  return {
    pending: nonce !== last.nonce || key !== last.key,
    connection: key === last.key ? last.connection : checking,
    retry,
  }
}
export function Indicator({ connection: c }: { connection: Connection }) {
  return (
    <div role="status" className={'ai-state ' + c.state}>
      {c.message}
    </div>
  )
}
export function Recovery({
  status,
  children,
  skip,
}: {
  status: ReturnType<typeof useConnection>
  children: React.ReactNode
  skip: () => void
}) {
  const [open, show] = useState(false)
  const { connection: c, retry } = status
  return (
    <div className="ai-recovery">
      <Indicator connection={c} />
      <p>
        Your work is still here. You can use saved answers, compare skills and create a preview
        without AI.
      </p>
      <div className="connection-actions">
        <button type="button" className="primary" onClick={() => show(!open)} aria-expanded={open}>
          {open ? 'Hide setup' : 'Set up local AI'}
        </button>
        <button type="button" onClick={retry}>
          {status.pending ? 'Checking…' : 'Retry connection'}
        </button>
        <button type="button" onClick={skip}>
          Continue without AI
        </button>
      </div>
      {open && children}
    </div>
  )
}
export function OllamaSetup({
  status,
  model,
  choose,
}: {
  status: ReturnType<typeof useConnection>
  model: string
  choose: (m: string) => void
}) {
  const { connection: c, retry } = status
  const [progress, say] = useState('')
  const [error, warn] = useState('')
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  const offline = c.state === 'offline'
  async function download() {
    const controller = new AbortController()
    request.current = controller
    warn('')
    say('Starting download…')
    try {
      await pullModel(controller.signal, say)
      choose(recommendedModel)
      retry()
    } catch {
      if (!controller.signal.aborted)
        warn('Download failed. Check your internet connection and available space, then try again.')
    } finally {
      say('')
      request.current = null
    }
  }
  return (
    <>
      {offline && (
        <ol className="setup-steps">
          <li>
            <a href="https://ollama.com/download" target="_blank" rel="noreferrer">
              Download Ollama
            </a>{' '}
            and open the installer. Follow the prompts for your computer.
          </li>
          <li>
            Open Ollama and leave it running. Return here and allow local network access if your
            browser asks.
          </li>
          <li>
            Choose <b>Test connection</b>. Pick a local model or download the suggested one, then
            save. No account or API key is needed.
          </li>
        </ol>
      )}
      {offline && (
        <details>
          <summary>Ollama is open but still unavailable?</summary>
          <p>
            Open Shortlist on the same computer as Ollama. Check that the browser allows local
            network access for this site. If you’re using the hosted demo, try the local app
            instead. Reopen Ollama and test again.
          </p>
        </details>
      )}
      {!!c.models.length && (
        <label>
          Installed model
          <select value={model} onChange={(e) => choose(e.target.value)}>
            {!c.models.includes(model) && <option value="">Choose a model</option>}
            {c.models.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
      )}
      {!offline && c.state !== 'checking' && !c.models.includes(recommendedModel) && (
        <details open={!c.models.length}>
          <summary>Get the recommended model</summary>
          <p>
            Qwen 2.5 3B runs on your computer. The one-time download uses about 1.9 GB of data.
            Leave this page open until it finishes.
          </p>
          {!progress && (
            <button type="button" onClick={download}>
              Download Qwen 2.5 3B
            </button>
          )}
        </details>
      )}
      {progress && (
        <div role="status">
          {progress}{' '}
          <button type="button" onClick={() => request.current?.abort()}>
            Cancel download
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  )
}
