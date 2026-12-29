import { useRef, useState, useSyncExternalStore, useLayoutEffect } from 'react'

const pages = [
  { id: 'today', label: 'Today', title: 'Today' },
  { id: 'applications', label: 'Applications', title: 'Application dashboard' },
  { id: 'discover', label: 'Discover', title: 'Discover jobs' },
  { id: 'calendar', label: 'Calendar', title: 'Job calendar' },
  { id: 'documents', label: 'Documents', title: 'Documents' },
  { id: 'skills', label: 'Skills', title: 'Skill insights' },
  { id: 'outcomes', label: 'Outcomes', title: 'Submission outcomes' },
  { id: 'companies', label: 'Companies', title: 'Companies and referrals' },
  { id: 'offers', label: 'Offers', title: 'Offer comparison' },
  { id: 'profile', label: 'Profile', title: 'Profile and settings' },
] as const
export type Page = (typeof pages)[number]['id']

function subscribe(change: () => void) {
  window.addEventListener('hashchange', change)
  return () => window.removeEventListener('hashchange', change)
}
const hash = () => location.hash.slice(1)
export function usePages(fullBoard: boolean) {
  const [compact, collapse] = useState(false)
  const [more, expand] = useState(false)
  const requested = useSyncExternalStore(subscribe, hash)
  const available = pages.filter((p) => fullBoard || p.id === 'applications' || p.id === 'skills')
  const current =
    available.find((p) => p.id === requested.split('/')[0]) ??
    (requested ? available.find((p) => p.id === 'applications')! : available[0])
  const positions = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    expand(false)
    document.title = current.title + ' · Shortlist'
    window.scrollTo(0, positions.current.get(current.id) ?? 0)
    document.querySelector<HTMLElement>('main h1[tabindex]')?.focus({ preventScroll: true })
    const remember = () => positions.current.set(current.id, window.scrollY)
    window.addEventListener('scroll', remember)
    const target = requested.split('/')[1]
    if (target) document.getElementById('record-' + target)?.scrollIntoView({ block: 'center' })
    return () => window.removeEventListener('scroll', remember)
  }, [current, requested])
  return {
    page: current.id,
    title: current.title,
    navigation: (
      <nav
        data-expanded={more}
        onKeyDown={(e) => {
          if (e.key === 'Escape') expand(false)
        }}
        className={compact ? 'pages compact' : 'pages'}
        aria-label="Main pages"
      >
        <div>
          <button
            aria-expanded={!compact}
            aria-label="Toggle sidebar"
            onClick={() => collapse(!compact)}
          >
            {compact ? '»' : '«'}
          </button>
          {available.map((p) => (
            <a
              onClick={() => expand(false)}
              title={p.label}
              aria-label={p.label}
              key={p.id}
              href={'#' + p.id}
              aria-current={current === p ? 'page' : undefined}
            >
              <span className="nav-icon" aria-hidden="true">
                {
                  {
                    today: '◷',
                    calendar: '▦',
                    applications: '▤',
                    discover: '◎',
                    documents: '▧',
                    skills: '◇',
                    companies: '▣',
                    offers: '≋',
                    profile: '◉',
                    outcomes: '▥',
                  }[p.id]
                }
              </span>
              <span>{p.label}</span>
            </a>
          ))}
          {available.length > 4 && (
            <button className="more" aria-expanded={more} onClick={() => expand(!more)}>
              {more ? 'Close' : 'More'}
            </button>
          )}
        </div>
      </nav>
    ),
  }
}
