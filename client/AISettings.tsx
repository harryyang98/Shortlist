import { desktop, exchange, privateAccount } from './api.ts'
import { Indicator, useConnection } from './Connection.tsx'
import { useEffect, useRef, useState } from 'react'
import { ask } from './semanticReview.ts'
import { ModelFinder } from './ModelFinder.tsx'
import { useCareer } from './Career.tsx'
import { preferences, savePreferences, defaults, type Preferences } from './aiPreferences.ts'
export function AISettings() {
  const { demo } = useCareer()
  const [value, set] = useState(() => {
    const saved = preferences()
    return saved.engine ? saved : { ...saved, engine: 'off' }
  })
  const [saving, setSaving] = useState(false)
  const [testing, setTesting] = useState(false)
  const probe = useRef<AbortController | null>(null)
  useEffect(() => () => probe.current?.abort(), [])
  const status = useConnection(value)
  const { connection: c } = status
  const active = value.engine !== 'off'
  const [message, say] = useState<string | { connection: typeof c; text: string }>('')
  const [checking, setChecking] = useState(false)
  useEffect(() => {
    if (!checking || status.pending) return
    const server =
      value.engine === 'ollama' ? 'Ollama on port 11434' : 'llama.cpp on port ' + value.port
    const time = new Date().toLocaleTimeString()
    const stamp = `${server} · ${time}`
    let text = `Connection test failed · ${stamp}. Check that the server is running and try again.`
    if (c.state === 'ready') text = `Connection test passed · ${stamp}`
    if (c.state === 'missing') text = `Server reached · ${stamp}. No model verified.`
    say({ connection: c, text })
    setChecking(false)
  }, [checking, status.pending, c, value.engine, value.port])
  function update(next: Partial<Preferences>) {
    setChecking(false)
    probe.current?.abort()
    set((prev) => ({ ...prev, ...next }))
    say('')
  }
  async function testModel() {
    const controller = new AbortController()
    probe.current = controller
    setTesting(true)
    say('')
    try {
      const result = await ask(
        { screening: 'What did you build?', sources: { E1: 'Built an internal reporting tool.' } },
        value,
        AbortSignal.any([controller.signal, AbortSignal.timeout(60000)]),
      )
      if (!controller.signal.aborted)
        say(
          result.first === 'E1'
            ? 'Model test passed.'
            : 'The model missed the sample answer. Try another chat model.',
        )
    } catch {
      if (!controller.signal.aborted)
        say(
          'Model test failed. Check that the server supports structured JSON chat completions and try again.',
        )
    } finally {
      setTesting(false)
    }
  }
  return (
    <article className="ai-settings">
      <h3>Local AI for your documents{desktop && ' and job matches'}</h3>
      {demo && (
        <p>
          Local AI is optional. The simulated job rankings in the public demo work without a model
          and always use fictional examples.
        </p>
      )}
      {desktop && (
        <p>
          When AI ranking is enabled in Discover, your saved model automatically compares postings
          with your career profile and selected résumé.
        </p>
      )}
      <p>
        Find models from Ollama and llama.cpp or choose a GGUF file on this computer. Discovery
        checks local servers without sending your documents.
      </p>
      <ModelFinder
        key={value.port}
        port={value.port}
        disabled={saving || testing}
        choose={(engine, model) => {
          update({ engine, model })
          status.retry()
        }}
      />
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (saving || testing || (active && (status.pending || c.state !== 'ready'))) return
          try {
            setSaving(true)
            if (desktop)
              await exchange('/api/v1/desktop/model', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ engine: value.engine, model: active ? value.model : '' }),
              })
            savePreferences(value)
            window.dispatchEvent(new Event('shortlist-ai-settings'))
            say('AI settings saved.')
          } catch {
            say('Could not save AI settings. Try again.')
          } finally {
            setSaving(false)
          }
        }}
      >
        <label>
          Local AI engine
          <select
            id="ai-engine"
            required
            value={value.engine}
            onChange={(e) => update({ engine: e.target.value, model: '' })}
          >
            <option value="off">Off · rules only</option>
            <option value="ollama">Ollama</option>
            <option value="llama">llama.cpp</option>
          </select>
        </label>
        {value.engine === 'off' && (
          <p>AI is off. Skill matching, saved answers and templates still work.</p>
        )}
        {value.engine === 'ollama' && (
          <p>Start Ollama with a local chat model on port 11434. Add or remove models in Ollama.</p>
        )}
        {value.engine === 'llama' && (
          <>
            <p>
              Run llama-server on this computer with your GGUF chat model. Use a server you trust
              that supports structured JSON chat completions.
            </p>
            {desktop ? (
              <details>
                <summary>How to start llama.cpp on port 8080</summary>
                <p>
                  In the folder containing llama-server.exe, run this command in PowerShell with the
                  path to your model. Leave the server open, then test the connection.
                </p>
                <code>
                  .\llama-server.exe -m "C:\Models\your-model.gguf" --host 127.0.0.1 --port 8080 -c
                  8192 --parallel 1
                </code>
              </details>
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
        {active && !!c.models.length && (
          <label>
            Installed model
            <select
              id="ai-model"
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
        {active && <Indicator connection={c} />}
        {active && (
          <div className="connection-actions">
            <button
              type="button"
              disabled={testing || status.pending}
              onClick={() => {
                say('')
                setChecking(true)
                status.retry()
              }}
            >
              {status.pending ? 'Checking…' : 'Test connection'}
            </button>
            {c.state === 'ready' && (
              <button type="button" disabled={testing || status.pending} onClick={testModel}>
                {testing ? 'Testing model…' : 'Test model'}
              </button>
            )}
            {c.state !== 'ready' && (
              <button type="button" onClick={() => update({ engine: 'off', model: '' })}>
                Continue without AI
              </button>
            )}
          </div>
        )}
        <p role="status">
          {typeof message === 'string' ? message : message.connection === c && message.text}
        </p>
        {active && c.state === 'ready' && (
          <p>Test model sends a fictional question and answer to the selected model.</p>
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
            ? 'Your model choice stays on this PC. Writing preferences last for this window.'
            : privateAccount()
              ? 'Settings expire on sign-out or reload.'
              : 'Settings stay in this browser.'}{' '}
          Shortlist never switches to a cloud service.
        </p>
        <div className="connection-actions">
          <button
            disabled={saving || testing || (active && (status.pending || c.state !== 'ready'))}
            className="primary"
          >
            Save AI settings
          </button>{' '}
          <button type="button" onClick={() => update({ ...defaults, engine: 'off' })}>
            Reset form
          </button>
        </div>
      </form>
    </article>
  )
}
