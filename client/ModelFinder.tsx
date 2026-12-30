import { useEffect, useRef, useState } from 'react'
import { FolderOpen, Search } from 'lucide-react'
import { desktop } from './api.ts'
import { findModels } from './localConnection.ts'

type Results = Awaited<ReturnType<typeof findModels>>
const names = { ollama: 'Ollama', llama: 'llama.cpp' }
const basename = (path: string) => path.split(/[\\/]/).at(-1) ?? path

async function pickDesktopFile() {
  // A user may leave the native dialog open longer than the normal API timeout.
  const response = await fetch('/api/v1/desktop/model/browse', {
    method: 'POST',
    mode: 'same-origin',
    redirect: 'error',
    cache: 'no-store',
  })
  if (response.status === 204) return ''
  if (!response.ok) throw Error()
  return (await response.json()).file as string
}

async function checkBrowserFile(file: File) {
  if (!/\.gguf$/i.test(file.name) || file.size < 24 || (await file.slice(0, 4).text()) !== 'GGUF')
    throw Error()
  return file.name
}

export function ModelFinder({
  port,
  disabled,
  choose,
}: {
  port: number
  disabled: boolean
  choose: (engine: string, model: string) => void
}) {
  const [results, show] = useState<Results>()
  const [busy, wait] = useState(false)
  const [error, warn] = useState('')
  const [file, select] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])

  async function discover(pick?: () => Promise<string>) {
    const controller = new AbortController()
    request.current = controller
    wait(true)
    warn('')
    try {
      if (pick) {
        const selected = await pick()
        if (!selected || controller.signal.aborted) return
        select(selected)
      }
      const list = await findModels(
        port,
        AbortSignal.any([controller.signal, AbortSignal.timeout(4500)]),
      )
      if (!controller.signal.aborted) show(list)
    } catch {
      select('')
      show(undefined)
      warn('Choose a readable .gguf model file with a GGUF header.')
    } finally {
      wait(false)
    }
  }
  const llama = results?.find((r) => r.engine === 'llama')
  const match =
    file &&
    desktop &&
    llama?.models.find((id) => id.replaceAll('/', '\\').toLowerCase() === file.toLowerCase())
  // Use a single-quoted literal in the PowerShell example, including for files with spaces.
  const path = file.replace(/['‘’‚‛]/g, '$&$&')
  return (
    <div className="model-finder">
      <div className="connection-actions">
        <button type="button" disabled={busy || disabled} onClick={() => discover()}>
          <Search size={16} /> Find models
        </button>
        <button
          type="button"
          disabled={busy || disabled}
          onClick={() => (desktop ? discover(pickDesktopFile) : input.current?.click())}
        >
          <FolderOpen size={16} /> Browse for GGUF
        </button>
        {!desktop && (
          <input
            type="file"
            hidden
            ref={input}
            accept=".gguf"
            aria-label="GGUF file"
            onChange={(e) => {
              const selected = e.target.files?.[0]
              e.target.value = ''
              if (selected) void discover(() => checkBrowserFile(selected))
            }}
          />
        )}
      </div>
      {busy && <p role="status">Checking local models…</p>}
      {error && <p role="alert">{error}</p>}
      {!busy && results && (
        <div className="model-results" aria-label="Local model results" role="region">
          {file && (
            <section>
              <b>{basename(file)}</b>
              {match ? (
                <p>Already served by llama.cpp. Select it below.</p>
              ) : (
                <>
                  {desktop ? (
                    <>
                      <p>
                        {llama?.state === 'offline'
                          ? 'Start llama.cpp to use this file.'
                          : 'No exact path match. Check for a server alias below or restart llama.cpp with this file.'}
                      </p>
                      <p>
                        Run this in PowerShell from the llama-server.exe folder, then choose Find
                        models.
                      </p>
                      <code>
                        .\llama-server.exe -m '{path}' --host 127.0.0.1 --port {port} -c 8192
                        --parallel 1
                      </code>
                    </>
                  ) : (
                    <p>
                      Browsers hide the full path. If this file is missing from the list, start
                      llama-server with it on port {port}, then choose Find models.
                    </p>
                  )}
                </>
              )}
            </section>
          )}
          {results.map(({ engine, models, state }) => (
            <section key={engine}>
              <b>{names[engine]}</b>{' '}
              <small>
                · {engine === 'ollama' ? 11434 : port}
                {models.length > 0 && state !== 'offline' && ' · ' + models.length + ' available'}
              </small>
              {state === 'offline' ? (
                <p>Unavailable. Start {names[engine]} and search again.</p>
              ) : !models.length ? (
                <p>No local chat models found.</p>
              ) : (
                models.map((model) => (
                  <button
                    type="button"
                    key={model}
                    disabled={disabled}
                    title={model}
                    onClick={() => {
                      choose(engine, model)
                      show(undefined)
                      select('')
                    }}
                  >
                    <span>{model}</span>
                    <strong>Use model</strong>
                  </button>
                ))
              )}
            </section>
          ))}
          <button
            type="button"
            onClick={() => {
              show(undefined)
              select('')
            }}
          >
            Close results
          </button>
        </div>
      )}
    </div>
  )
}
