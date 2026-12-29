import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, BriefcaseBusiness, Search, X } from 'lucide-react'
import { icons, pages } from './Pages.tsx'
import { norm, type Job, type ApplicationRow } from './rules.ts'
import { useStageName } from './StageOptions.tsx'

export function QuickFind({
  jobs,
  items,
  busy,
  open,
}: {
  jobs: Job[]
  items?: ApplicationRow[] | null
  busy: boolean
  open: (index: number) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const field = useRef<HTMLInputElement>(null)
  const [visible, toggle] = useState(false)
  const [query, setQuery] = useState('')
  const stage = useStageName()
  function show() {
    if (document.querySelector('dialog[open]')) return
    setQuery('')
    toggle(true)
  }
  useEffect(() => {
    if (visible) {
      dialog.current?.showModal()
      field.current?.focus()
    }
  }, [visible])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        show()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  const matches =
    visible && items
      ? jobs
          .map((job, i) => ({ job, i }))
          .filter(({ job }) => norm(job.company + ' ' + job.role).includes(norm(query)))
          .slice(0, 12)
      : []
  const links = pages.filter(
    (p) =>
      (items || ['applications', 'skills'].includes(p.id)) &&
      norm(p.label + ' ' + p.title).includes(norm(query)),
  )
  return (
    <>
      <button type="button" className="finder" aria-label="Find a job or page" onClick={show}>
        <Search />
        <span>Find a job or page</span>
        <kbd>{navigator.platform.includes('Mac') ? '⌘' : 'Ctrl'} K</kbd>
      </button>
      {visible && (
        <dialog
          ref={dialog}
          onClose={() => toggle(false)}
          className="quick-find"
          aria-label="Find a job or page"
          onKeyDown={(e) => {
            const buttons = Array.from(
              dialog.current!.querySelectorAll<HTMLButtonElement>('.find-results button:enabled'),
            )
            const i = buttons.indexOf(document.activeElement as HTMLButtonElement)
            if (e.key === 'Enter' && e.target === field.current) {
              e.preventDefault()
              buttons[0]?.click()
            }
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              const next = i + (e.key === 'ArrowDown' ? 1 : -1)
              if (next < 0) field.current?.focus()
              else buttons[next]?.focus()
            }
          }}
        >
          <div className="find-input">
            <Search />
            <input
              ref={field}
              aria-label="Company, role or page"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Company, role or page"
            />
            <button aria-label="Close search" onClick={() => dialog.current?.close()}>
              <X />
            </button>
          </div>
          <div className="find-results">
            {links.length > 0 && <h3>Pages</h3>}
            {links.map((p) => {
              const Icon = icons[p.id]
              return (
                <button
                  key={p.id}
                  onClick={() => {
                    dialog.current?.close()
                    location.hash = p.id
                  }}
                >
                  <Icon />
                  {p.label}
                  <ArrowUpRight />
                </button>
              )
            })}
            {matches.length > 0 && <h3>Applications</h3>}
            {matches.map(({ job, i }) => (
              <button
                key={i}
                disabled={busy}
                onClick={() => {
                  dialog.current?.close()
                  open(i)
                }}
              >
                <BriefcaseBusiness />
                <span>
                  {job.role} · {job.company}
                </span>
                <small>{stage(job.stage)}</small>
              </button>
            ))}
            {!links.length && !matches.length && (
              <p>No matches. Try a different job title or company.</p>
            )}
          </div>
        </dialog>
      )}
    </>
  )
}
