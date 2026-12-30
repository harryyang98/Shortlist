import { useEffect, useState } from 'react'
import { checkLocal, type Connection } from './localConnection.ts'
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
