import { Stories } from './Stories.tsx'
import { useDraftGuard } from './useDraftGuard.ts'
import { createContext, useContext, useState, useEffect, type ReactNode } from 'react'
import { exchange } from './api.ts'
export type Fields = Record<string, string>
type Data = Record<string, { revision: string; values: Fields }>
const path = '/api/v1/career'
const Context = createContext<{
  data: Data
  busy: boolean
  save: (key: string, values: Fields) => Promise<boolean>
}>({ data: {}, busy: true, save: async () => false })
export const useCareer = () => useContext(Context)
export function Career({
  demo,
  profile,
  children,
}: {
  demo: boolean
  profile: boolean
  children: ReactNode
}) {
  const [data, set] = useState<Data>({})
  const [busy, lock] = useState(!demo)
  const [error, warn] = useState('')
  useEffect(() => {
    if (demo) return
    let active = true
    exchange(path)
      .then(({ bytes }) => {
        if (active) {
          set(JSON.parse(new TextDecoder().decode(bytes)))
          lock(false)
        }
      })
      .catch(() => {
        if (active) warn('Career data unavailable. Reopen the board to retry.')
      })
    return () => {
      active = false
    }
  }, [demo])
  async function save(key: string, values: Fields) {
    if (busy) return false
    lock(true)
    warn('')
    try {
      const revision = data[key]?.revision ?? '00000000-0000-0000-0000-000000000000'
      const next = demo
        ? crypto.randomUUID()
        : JSON.parse(
            new TextDecoder().decode(
              (
                await exchange(path + '/' + key, {
                  method: 'PUT',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ revision, values }),
                })
              ).bytes,
            ),
          ).revision
      set((prev) => ({ ...prev, [key]: { revision: next, values } }))
      return true
    } catch (e) {
      warn((e as Error).message)
      return false
    } finally {
      lock(false)
    }
  }
  return (
    <Context.Provider value={{ data, busy, save }}>
      {error && <p role="alert">{error}</p>}
      <Profile active={profile} />
      <Stories active={profile} />
      {children}
    </Context.Provider>
  )
}
function Profile({ active }: { active: boolean }) {
  const { data, busy, save } = useCareer()
  const [draft, edit] = useState<Fields | null>(null)
  const [message, say] = useState('')
  useDraftGuard(!!draft)
  if (!active) return null
  const values = draft ?? data.profile?.values ?? {}
  return (
    <article>
      <h2>Career profile</h2>
      <p>
        Skills uses your saved proficiency list. <a href="#discover">Open Discover</a> to copy these
        targets under Ranking preferences & reminders. You can adjust them before saving.
      </p>
      <p>
        Only include experience you can verify. Enter one skill per line with your level, for
        example React · Advanced.
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (await save('profile', values)) {
            edit(null)
            say('Profile saved.')
          }
        }}
      >
        <fieldset disabled={busy}>
          {Object.entries({
            name: 'Display name',
            target: 'Target role',
            location: 'Preferred location',
            experience: 'Work experience and achievements',
            skills: 'Skills and proficiency',
          }).map(([key, label]) => {
            const props = {
              value: values[key] ?? '',
              onChange: (e: { target: { value: string } }) => {
                say('')
                edit({ ...values, [key]: e.target.value })
              },
            }
            return (
              <label key={key}>
                {label}
                {key === 'experience' || key === 'skills' ? (
                  <textarea rows={5} maxLength={key === 'skills' ? 1500 : 5000} {...props} />
                ) : (
                  <input maxLength={120} {...props} />
                )}
              </label>
            )
          })}
          <button className="primary" disabled={!draft}>
            Save profile
          </button>
          <button type="button" onClick={() => edit(null)}>
            Discard edits
          </button>
          <p role="status">{draft ? 'Unsaved changes' : message}</p>
        </fieldset>
      </form>
    </article>
  )
}
