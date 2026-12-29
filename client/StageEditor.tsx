import { useContext, useLayoutEffect, useRef, useState } from 'react'
import { StageContext } from './StageOptions.tsx'
import { stageError, kindOf, kinds, standardStages, type StageOption } from './stages.ts'

export function StageEditor({
  used,
  save,
  close,
}: {
  used: Set<string>
  save: (options: StageOption[]) => Promise<void>
  close: () => void
}) {
  const original = useContext(StageContext)
  const [draft, set] = useState(original)
  const dialog = useRef<HTMLDialogElement>(null)
  const [busy, lock] = useState(false)
  const [error, warn] = useState('')
  useLayoutEffect(() => {
    const d = dialog.current!
    d.showModal()
    return () => d.close()
  }, [])
  function update(next: StageOption[]) {
    warn('')
    set(next)
  }
  function patch(index: number, change: Partial<StageOption>) {
    update(draft.map((item, i) => (i === index ? { ...item, ...change } : item)))
  }
  return (
    <dialog
      className="stage-editor"
      ref={dialog}
      aria-labelledby="stage-heading"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (busy) return
          const options = draft.map((o) => ({ ...o, name: o.name.trim() }))
          const invalid = stageError(options)
          if (invalid) return warn(invalid)
          lock(true)
          try {
            await save(options)
            close()
          } catch (e) {
            warn((e as Error).message)
            lock(false)
          }
        }}
      >
        <header>
          <h2 id="stage-heading">Customize stages</h2>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              update([...standardStages, ...draft.filter((o) => !kinds.includes(o.id))])
            }
          >
            Reset defaults
          </button>
        </header>
        <p>
          Each stage has its own chart segment. Its type controls reporting and reapplication rules.
          Choose a type when adding a stage.
        </p>
        <fieldset disabled={busy}>
          <div className="stage-fields" aria-hidden="true">
            <span>Color</span>
            <span>Stage name</span>
            <span>Type</span>
          </div>
          {draft.map(({ id, name, color }, i) => {
            const kind = kindOf(id),
              standard = kinds.includes(id),
              fresh = !original.some((o) => o.id === id)
            return (
              <div className="stage-fields" key={id.split(':')[1] ?? id}>
                <input
                  aria-label={'Stage color ' + (i + 1)}
                  type="color"
                  value={color}
                  onChange={(e) => patch(i, { color: e.target.value })}
                />
                <input
                  aria-label={'Stage name ' + (i + 1)}
                  value={name}
                  maxLength={32}
                  placeholder="Stage name"
                  onChange={(e) => patch(i, { name: e.target.value })}
                />
                {fresh ? (
                  <select
                    aria-label={'Stage type ' + (i + 1)}
                    value={kind}
                    onChange={(e) => patch(i, { id: e.target.value + ':' + id.split(':')[1] })}
                  >
                    {kinds.map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                ) : (
                  <span className="stage-kind">{kind}</span>
                )}
                {!standard && (
                  <button
                    type="button"
                    aria-label={'Remove stage ' + (name || i + 1)}
                    disabled={used.has(id)}
                    title={used.has(id) ? 'Used in applications or history' : 'Remove stage'}
                    onClick={() => update(draft.filter((o) => o.id !== id))}
                  >
                    ×
                  </button>
                )}
              </div>
            )
          })}
          <button
            type="button"
            disabled={draft.length >= 24}
            onClick={() => {
              update([
                ...draft,
                {
                  id: 'Saved:' + crypto.randomUUID().replaceAll('-', ''),
                  name: '',
                  color: '#8058bd',
                },
              ])
              requestAnimationFrame(() =>
                dialog.current
                  ?.querySelector<HTMLInputElement>(
                    '[aria-label="Stage name ' + (draft.length + 1) + '"]',
                  )
                  ?.focus(),
              )
            }}
          >
            + Add stage
          </button>
        </fieldset>
        {error && (
          <p className="alert" role="alert">
            {error}
          </p>
        )}
        <footer>
          <button type="button" disabled={busy} onClick={close}>
            Cancel
          </button>
          <button className="primary" disabled={busy}>
            Save stages
          </button>
        </footer>
      </form>
    </dialog>
  )
}
