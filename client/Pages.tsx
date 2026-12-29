import { useSyncExternalStore, useLayoutEffect } from 'react'

const pages = [
  { id: 'applications', label: 'Applications', title: 'Application dashboard' },
  { id: 'discover', label: 'Discover', title: 'Discover jobs' },
  { id: 'skills', label: 'Skills', title: 'Skill insights' },
  { id: 'outcomes', label: 'Outcomes', title: 'Submission outcomes' },
] as const
export type Page = (typeof pages)[number]['id']

function subscribe(change: () => void) {
  window.addEventListener('hashchange', change)
  return () => window.removeEventListener('hashchange', change)
}
const hash = () => location.hash.slice(1)
export function usePages(fullBoard: boolean) {
  const requested = useSyncExternalStore(subscribe, hash)
  const available = pages.filter((p) => fullBoard || p.id === 'applications' || p.id === 'skills')
  const current = available.find((p) => p.id === requested) ?? pages[0]
  useLayoutEffect(() => {
    document.title = current.title + ' · Shortlist'
    window.scrollTo(0, 0)
    document.querySelector<HTMLElement>('main h1[tabindex]')?.focus({ preventScroll: true })
  }, [current])
  return {
    page: current.id,
    title: current.title,
    navigation: (
      <nav className="pages" aria-label="Main pages">
        <div>
          {available.map((p) => (
            <a key={p.id} href={'#' + p.id} aria-current={current === p ? 'page' : undefined}>
              {p.label}
            </a>
          ))}
        </div>
      </nav>
    ),
  }
}
