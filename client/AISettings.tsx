import { desktop, privateAccount } from './api.ts'
import { Indicator, useConnection } from './Connection.tsx'
import { useState } from 'react'
import { preferences, savePreferences, defaults, type Preferences } from './aiPreferences.ts'
export function AISettings() {
  const [value, set] = useState(() => {
    const saved = preferences()
    return saved.engine ? saved : { ...saved, engine: 'off' }
  })
  const choosing = value.engine === 'custom'
  const custom = choosing || value.engine === 'llama' || value.engine === 'qwen'
  const status = useConnection(choosing ? { ...value, engine: 'off' } : value)
  const { connection: c } = status
  const active = value.engine !== 'off'
  const [message, say] = useState('')
  function update(next: Partial<Preferences>) {
    set((prev) => ({ ...prev, ...next }))
    say('')
  }
  return (
    <article className="ai-settings">
      <h3>Local AI for your documents</h3>
      <p>
        AI is optional. Install and run a model on this computer, then choose how to connect.
        Connection checks never send your documents.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (active && (status.pending || c.state !== 'ready')) return
          try {
            savePreferences(value)
            window.dispatchEvent(new Event('shortlist-ai-settings'))
            say('AI settings saved.')
          } catch {
            say('Browser storage is unavailable.')
          }
        }}
      >
        <label>
          Local AI engine
          <select
            required
            value={custom ? 'custom' : value.engine}
            onChange={(e) => update({ engine: e.target.value, model: '' })}
          >
            <option value="off">Off · rules only</option>
            <option value="ollama">Ollama</option>
            <option value="custom">Custom local server</option>
          </select>
        </label>
        {custom && (
          <label>
            Server type
            <select
              required
              value={choosing ? '' : value.engine}
              onChange={(e) => update({ engine: e.target.value, model: '' })}
            >
              <option disabled value="">
                Choose a server
              </option>
              <option value="llama">llama.cpp · Chat Completions</option>
              <option value="qwen">Shortlist helper · port 5190</option>
            </select>
          </label>
        )}
        {value.engine === 'off' && (
          <p>Use skill matching, saved answers and document templates. No model is contacted.</p>
        )}
        {value.engine === 'ollama' && (
          <p>Start Ollama with a local chat model on port 11434. Add or remove models in Ollama.</p>
        )}
        {value.engine === 'qwen' && (
          <p>
            Use your separately installed Shortlist helper on 127.0.0.1:5190. It supplies its own
            model.
          </p>
        )}
        {value.engine === 'llama' && (
          <>
            <p>
              Use a trusted server on 127.0.0.1 that allows this app to list models and request JSON
              chat completions. Avoid cloud proxies.
            </p>
            {desktop ? (
              <p>Start llama.cpp on port 8080.</p>
            ) : (
              <label>
                Local port
                <input
                  required
                  type="number"
                  min="1024"
                  max="65535"
                  value={value.port || ''}
                  onChange={(e) => update({ port: Number(e.target.value), model: '' })}
                />
              </label>
            )}
          </>
        )}
        {active && !choosing && !!c.models.length && (
          <label>
            Installed model
            <select
              required
              value={c.models.includes(value.model) ? value.model : ''}
              onChange={(e) => update({ model: e.target.value })}
            >
              <option disabled value="">
                Choose a model
              </option>
              {c.models.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
        )}
        {active && !choosing && <Indicator connection={c} />}
        {active && !choosing && (
          <div className="connection-actions">
            <button
              type="button"
              disabled={status.pending}
              onClick={() => {
                say('')
                status.retry()
              }}
            >
              {status.pending ? 'Checking…' : 'Test connection'}
            </button>
            {c.state !== 'ready' && (
              <button type="button" onClick={() => update({ engine: 'off' })}>
                Continue without AI
              </button>
            )}
          </div>
        )}
        {active && (
          <>
            <details>
              <summary>Writing preferences</summary>
              <label>
                Resume sections to rewrite
                <select value={value.scope} onChange={(e) => update({ scope: e.target.value })}>
                  {['Summary and experience', 'Summary only', 'Experience only'].map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              {value.scope !== 'Summary only' && (
                <label>
                  Maximum resume experience passages
                  <select
                    value={value.limit}
                    onChange={(e) => update({ limit: Number(e.target.value) })}
                  >
                    {[1, 2, 3, 4, 5, 6].map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                Writing style
                <select value={value.style} onChange={(e) => update({ style: e.target.value })}>
                  {['Concise', 'Technical', 'Results focused', 'Plain language'].map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label>
                Additional instructions (optional)
                <textarea
                  rows={3}
                  maxLength={500}
                  placeholder="Emphasize production reliability and keep each bullet under 30 words."
                  value={value.instructions}
                  onChange={(e) => update({ instructions: e.target.value })}
                />
              </label>
            </details>
          </>
        )}
        <p>
          {desktop
            ? 'These settings last for this window.'
            : privateAccount()
              ? 'Settings expire on sign-out or reload.'
              : 'Settings stay in this browser.'}{' '}
          Shortlist never switches to a cloud service.
        </p>
        <div className="connection-actions">
          <button disabled={active && (status.pending || c.state !== 'ready')} className="primary">
            Save AI settings
          </button>{' '}
          <button type="button" onClick={() => update({ ...defaults, engine: 'off' })}>
            Reset form
          </button>
        </div>
        <p role="status">{message}</p>
      </form>
    </article>
  )
}
