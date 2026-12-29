import { useState, useMemo, useRef, type ComponentProps } from 'react'
import { suggestions } from './suggestions.ts'
import type { Job } from './rules.ts'

type Props = ComponentProps<'input'> & {
  id: 'company' | 'role'
  value: string
  jobs: readonly Job[]
  choose: (value: string) => void
  label: string
}

export function SuggestionInput({
  id,
  value,
  jobs,
  choose,
  label,
  onChange,
  onBlur,
  ...rest
}: Props) {
  const [open, show] = useState(false)
  const [active, highlight] = useState(-1)
  const list = useRef<HTMLUListElement>(null)
  const options = useMemo(() => suggestions(jobs, id, value), [jobs, id, value])
  const expanded = open && options.length > 0
  const listId = id + '-suggestions'
  function close() {
    show(false)
    highlight(-1)
  }
  function select(text: string) {
    choose(text)
    close()
  }
  return (
    <div className="suggestions">
      <input
        {...rest}
        id={id}
        value={value}
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={expanded ? listId : undefined}
        aria-activedescendant={expanded && active >= 0 ? listId + active : undefined}
        onChange={(e) => {
          onChange?.(e)
          highlight(-1)
          show(true)
        }}
        onBlur={(e) => {
          close()
          onBlur?.(e)
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          if (e.key === 'Escape' && expanded) {
            e.preventDefault()
            close()
          } else if (e.key === 'Enter' && expanded && active >= 0) {
            e.preventDefault()
            select(options[active])
          } else if (options.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault()
            const count = options.length
            const next =
              e.key === 'ArrowDown' ? (active + 1) % count : active <= 0 ? count - 1 : active - 1
            show(true)
            highlight(next)
            requestAnimationFrame(() =>
              list.current?.children[next]?.scrollIntoView({ block: 'nearest' }),
            )
          }
        }}
      />
      {expanded && (
        <ul
          ref={list}
          id={listId}
          role="listbox"
          aria-label={label + ' suggestions from this board'}
        >
          {options.map((text, i) => (
            <li
              key={text}
              id={listId + i}
              role="option"
              aria-selected={active === i}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => select(text)}
            >
              {text}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
