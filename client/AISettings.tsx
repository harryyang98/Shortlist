import { desktop, privateAccount } from './api.ts'
import { Indicator, OllamaSetup, useConnection } from './Connection.tsx'
import { recommendedModel } from './localConnection.ts'
import { useState, useEffect } from 'react'
import { preferences, savePreferences, defaults, type Preferences } from './aiPreferences.ts'
export function AISettings() {
  const [value, set] = useState(() => {
    const saved = preferences()
    return saved.engine ? saved : { ...saved, engine: 'ollama', model: '' }
  })
  const status = useConnection(value)
  const { connection: c } = status
  const active = value.engine !== 'off'
  const helper = useConnection({
    ...value,
    engine: value.engine === 'ollama' && c.state === 'offline' ? 'qwen' : 'off',
    model: '',
  })
  useEffect(() => {
    if (value.engine === 'llama' && c.models.length && !value.model) update({ model: c.models[0] })
    if (value.engine === 'ollama' && c.models.length && !value.model)
      update({ model: c.models.includes(recommendedModel) ? recommendedModel : c.models[0] })
  }, [c])
  const [message, say] = useState('')
  function update(next: Partial<Preferences>) {
    set({ ...value, ...next })
    say('')
  }
  return (
    <article className="ai-settings">
      <h3>Local AI for your documents</h3>
      <p>
        Choose how to compare job requirements and tailor documents. Connection checks never send
        your documents.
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
            value={value.engine}
            onChange={(e) => update({ engine: e.target.value, model: '' })}
          >
            <option value="ollama">Ollama · recommended for new users</option>
            <option value="off">Off · rules only</option>
            <option value="qwen">Shortlist · Qwen 2.5 1.5B</option>
            <option value="llama">My own llama.cpp server</option>
          </select>
        </label>
        <Indicator connection={c} />
        {value.engine === 'ollama' && helper.connection.state === 'ready' && (
          <div className="detected-helper">
            <b>Shortlist Qwen is already running.</b>
            <p>You can start with this local model without installing anything else.</p>
            <button type="button" onClick={() => update({ engine: 'qwen', model: '' })}>
              Use Shortlist Qwen
            </button>
          </div>
        )}
        {value.engine === 'ollama' && (
          <OllamaSetup status={status} model={value.model} choose={(model) => update({ model })} />
        )}
        {value.engine === 'off' && (
          <p>Use skill matching, saved answers and document templates. No model is contacted.</p>
        )}
        {value.engine === 'qwen' && c.state === 'offline' && (
          <p>
            Open a terminal in the Shortlist folder. Start the installed helper with{' '}
            <code>node local-ai/server.mjs</code> on port 5190.
          </p>
        )}
        {value.engine === 'llama' && (
          <>
            <p>
              On a private installation the port must match SHORTLIST_LLAMA_PORT (default 8080). Use
              a trusted local server running your own model on 127.0.0.1. It must allow this browser
              origin and support JSON chat completions. Avoid cloud proxies.
            </p>
            <label>
              Local port
              <input
                required
                type="number"
                min="1024"
                max="65535"
                value={value.port || ''}
                onChange={(e) => update({ port: Number(e.target.value) })}
              />
            </label>
            <label>
              Model name
              <input
                required
                maxLength={120}
                value={value.model}
                onChange={(e) => update({ model: e.target.value })}
              />
            </label>
          </>
        )}
        {active && (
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
          <button type="button" onClick={() => update({ ...defaults, engine: 'ollama' })}>
            Reset form
          </button>
        </div>
        <p role="status">{message}</p>
      </form>
    </article>
  )
}
