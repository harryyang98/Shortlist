import { useRef, useState, useSyncExternalStore, useLayoutEffect } from 'react'

import {
  LayoutDashboard,
  BriefcaseBusiness,
  Compass,
  CalendarDays,
  Files,
  GraduationCap,
  Building2,
  Handshake,
  UserRound,
  ChartNoAxesCombined,
  PanelLeftClose,
  PanelLeftOpen,
  Ellipsis,
  X,
} from 'lucide-react'

export const pages = [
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

export const icons = {
  today: LayoutDashboard,
  applications: BriefcaseBusiness,
  discover: Compass,
  calendar: CalendarDays,
  documents: Files,
  skills: GraduationCap,
  outcomes: ChartNoAxesCombined,
  companies: Building2,
  offers: Handshake,
  profile: UserRound,
}
const sections: Partial<Record<Page, string>> = {
  today: 'Workspace',
  documents: 'Preparation',
  companies: 'Connections',
}
export const descriptions: Record<Page, string> = {
  today: '',
  applications: 'Select a role to manage interviews, tasks and follow-ups.',
  discover: 'Find openings and save the ones you want to pursue.',
  calendar: 'Select a date to see interviews, deadlines and reminders.',
  documents: 'Build, compare and save versions of your resumes and cover letters.',
  skills: 'Compare the skills in job postings with your experience.',
  outcomes: 'See how applications progressed after you submitted them.',
  companies: 'Keep contacts, referrals and their next steps together.',
  offers: 'Compare compensation and keep track of decision dates.',
  profile: 'Manage your search targets, experience and interview examples.',
}
export function Brand() {
  return (
    <strong className="brand">
      <img src="./favicon.svg" alt="" width="32" height="32" />
      <span>Shortlist</span>
    </strong>
  )
}
function subscribe(change: () => void) {
  window.addEventListener('hashchange', change)
  return () => window.removeEventListener('hashchange', change)
}
const hash = () => location.hash.slice(1)
export function useRoute() {
  return useSyncExternalStore(subscribe, hash)
}
export function usePages(fullBoard: boolean) {
  const [compact, collapse] = useState(false)
  const [more, expand] = useState(false)
  const requested = useRoute()
  const available = pages.filter((p) => fullBoard || p.id === 'applications' || p.id === 'skills')
  const current =
    available.find((p) => p.id === requested.split('/')[0]) ??
    (requested ? available.find((p) => p.id === 'applications')! : available[0])
  const subpage =
    requested === 'skills/plan'
      ? 'Learning plan'
      : requested.startsWith('profile/answers')
        ? 'Saved answers'
        : requested === 'profile/ai'
          ? 'AI settings'
          : requested.startsWith('profile/questions')
            ? 'Interview questions'
            : requested.startsWith('documents/') && requested.split('/')[2]
              ? requested.startsWith('documents/letters/')
                ? 'Cover letter'
                : 'Resume'
              : null
  const title = subpage ?? current.title
  const positions = useRef(new Map<string, number>())
  useLayoutEffect(() => {
    expand(false)
    document.title = title + ' · Shortlist'
    window.scrollTo(0, positions.current.get(requested) ?? 0)
    document.querySelector<HTMLElement>('main h1[tabindex]')?.focus({ preventScroll: true })
    const remember = () => positions.current.set(requested, window.scrollY)
    window.addEventListener('scroll', remember)
    const target = requested.split('/')[1]
    if (target) document.getElementById('record-' + target)?.scrollIntoView({ block: 'center' })
    return () => window.removeEventListener('scroll', remember)
  }, [current, requested, title])
  return {
    page: current.id,
    title,
    subtitle: subpage ? null : descriptions[current.id],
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
          <div className="brand-row">
            <Brand />
            <button
              aria-expanded={!compact}
              aria-label="Toggle sidebar"
              onClick={() => collapse(!compact)}
            >
              {compact ? <PanelLeftOpen /> : <PanelLeftClose />}
            </button>
          </div>
          {available.map((p) => {
            const Icon = icons[p.id]
            return (
              <a
                onClick={() => expand(false)}
                data-group={sections[p.id]}
                title={p.label}
                aria-label={p.label}
                key={p.id}
                href={'#' + p.id}
                aria-current={current === p ? 'page' : undefined}
              >
                <Icon className="nav-icon" aria-hidden="true" />
                <span>{p.label}</span>
              </a>
            )
          })}
          {available.length > 4 && (
            <button className="more" aria-expanded={more} onClick={() => expand(!more)}>
              {more ? <X /> : <Ellipsis />}
              <span>{more ? 'Close' : 'More'}</span>
            </button>
          )}
        </div>
      </nav>
    ),
  }
}
