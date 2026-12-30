import { AISettings } from './AISettings.tsx'
import { ProfileAutofill } from './ProfileAutofill.tsx'
import type { Version } from './Documents.tsx'
import { SavedAnswers } from './SavedAnswers.tsx'
import { skillNames, type ApplicationRow } from './rules.ts'
import { useRoute } from './Pages.tsx'
import { Stories } from './Stories.tsx'
import { useDraftGuard } from './useDraftGuard.ts'
import { createContext, useContext, useState, useEffect, type ReactNode } from 'react'
import { exchange } from './api.ts'
export type Fields = Record<string, string>
type Data = Record<string, { revision: string; values: Fields }>
const path = '/api/v1/career'
const Context = createContext<{
  resumes: [Version[], (items: Version[]) => void]
  demo: boolean
  data: Data
  busy: boolean
  save: (key: string, values: Fields) => Promise<boolean>
}>({ resumes: [[], () => {}], demo: false, data: {}, busy: true, save: async () => false })
export const useCareer = () => useContext(Context)
export function Career({
  demo,
  profile,
  items,
  details,
  children,
}: {
  demo: boolean
  items: ApplicationRow[]
  details: (i: number) => void
  profile: boolean
  children: ReactNode
}) {
  const route = useRoute()
  const answers = route.startsWith('profile/answers')
  const ai = route === 'profile/ai'
  const questions = route.startsWith('profile/questions')
  const [data, set] = useState<Data>({})
  const resumes = useState<Version[]>([])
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
    <Context.Provider value={{ data, busy, save, demo, resumes }}>
      {error && <p role="alert">{error}</p>}
      <div className="profile-layout" hidden={!profile}>
        <div className="section-links">
          <a href="#profile" aria-current={!answers && !questions && !ai ? 'page' : undefined}>
            Career profile
          </a>
          <a href="#profile/answers" aria-current={answers ? 'page' : undefined}>
            Saved answers
          </a>
          <a href="#profile/questions" aria-current={questions ? 'page' : undefined}>
            Interview questions
          </a>
          <a href="#profile/ai" aria-current={ai ? 'page' : undefined}>
            AI settings
          </a>
        </div>
        {profile && ai && <AISettings />}
        <Profile active={profile && !questions && !ai && !answers} />
        <SavedAnswers active={profile && answers} items={items} details={details} />
        <Stories active={profile && questions} />
      </div>
      {children}
    </Context.Provider>
  )
}
const emptyProfile: Fields = {}
function Profile({ active }: { active: boolean }) {
  const [draft, edit] = useState<Fields | null>(null)
  const { data, busy, save } = useCareer()
  const [message, say] = useState('')
  useDraftGuard(!!draft)
  if (!active) return null
  const values = draft ?? data.profile?.values ?? emptyProfile
  return (
    <article>
      <h2>Career profile</h2>
      <ProfileAutofill
        key={data.profile?.revision}
        values={values}
        apply={(next) => {
          edit(next)
          say('')
        }}
      />
      <p>
        <a href="#discover">Copy your targets into Discover</a> under Ranking preferences. Separate
        skills with commas or new lines. Levels are optional.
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
          {values.skills && (
            <p>
              Skills for Discover · {skillNames(values.skills).join(' · ') || 'Check skill names'}
            </p>
          )}
          <button className="primary" disabled={!draft}>
            Save profile
          </button>
          <button type="button" onClick={() => edit(null)}>
            Discard edits
          </button>
          <button
            type="button"
            disabled={!draft && !Object.values(values).some(Boolean)}
            onClick={async () => {
              if (
                !window.confirm(
                  'Reset your career profile? This clears all five saved fields and unsaved edits. Your documents, applications, saved answers, interview questions, Discover preferences and AI settings will stay.',
                )
              )
                return
              if (await save('profile', {})) {
                edit(null)
                say('Profile reset.')
              }
            }}
          >
            Reset profile
          </button>
          <p role="status">{draft ? 'Unsaved changes' : message}</p>
        </fieldset>
      </form>
    </article>
  )
}
