import { link, norm } from './rules.ts'
import type { Listing } from './discovery.ts'

export function postingKey(raw: string) {
  try {
    const canonical = link(raw)
    const u = new URL(canonical)
    const host = u.hostname
    if (/(^|\.)linkedin\.com$/.test(host)) {
      const id =
        u.pathname.match(/^\/jobs\/view\/(?:[^/]+-)?(\d+)$/)?.[1] ||
        u.searchParams.get('currentJobId')
      if (id && /^\d+$/.test(id)) return 'linkedin:' + id
    }
    if (/(^|\.)indeed\.(ca|com)$/.test(host)) {
      const id = u.searchParams.get('jk')
      if (id) return 'indeed:' + id
    }
    if (/^(?:boards|job-boards)(?:\.eu)?\.greenhouse\.io$/.test(host)) {
      const id = u.pathname.match(/^\/([^/]+)\/jobs\/(\d+)$/)
      if (id) return 'greenhouse:' + id[1] + ':' + id[2]
    }
    if (/^jobs(?:\.eu)?\.lever\.co$/.test(host)) return host + u.pathname.replace(/\/apply$/, '')
    return canonical
  } catch {
    return raw
  }
}

function priority(item: Listing) {
  return item.manualId ? 2 : item.source === 'Jobicy' ? 1 : 0
}

// A repeated title alone does not establish that two vacancies are the same.
export function groupOpenings(listings: Listing[]): Listing[] {
  const urls = new Map<string, Listing[]>()
  const groups: Listing[][] = []
  function compare(a: Listing, b: Listing) {
    const key = (l: Listing) =>
      JSON.stringify([l.source, l.opening.id, l.opening.url, l.manualId, l.first, l.opening])
    return priority(a) - priority(b) || (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0)
  }
  for (const item of [...listings].sort(compare)) {
    const url = postingKey(item.opening.url)
    const existing = url && urls.get(url)
    if (existing) existing.push(item)
    else {
      const group = [item]
      groups.push(group)
      if (url) urls.set(url, group)
    }
  }
  // Only infer aliases after seeing every requisition in each source family.
  const signatures = new Map<string, Set<Listing[]>>()
  const ambiguous = new Set<Listing[]>()
  for (const group of groups) {
    const keys = new Set<string>()
    for (const { opening: j } of group) {
      const description = norm(j.description)
      if (description.length < 80 || !j.location.trim()) continue
      const key = JSON.stringify([norm(j.company), norm(j.role), norm(j.location), description])
      keys.add(key)
      if (!signatures.has(key)) signatures.set(key, new Set())
      signatures.get(key)!.add(group)
    }
    if (keys.size > 1) ambiguous.add(group)
  }
  const absorbed = new Set<Listing[]>()
  for (const bucket of signatures.values()) {
    const [main, ...rest] = bucket
    if (!rest.length || [...bucket].some((g) => ambiguous.has(g))) continue
    const families = [...bucket].flatMap((g) => [...new Set(g.map((x) => x.source.split(':')[0]))])
    if (new Set(families).size !== families.length) continue
    for (const group of rest) {
      main.push(...group)
      absorbed.add(group)
    }
    main.sort(compare)
  }
  return groups
    .filter((g) => !absorbed.has(g))
    .map(([main, ...others]) => ({
      ...main,
      others,
      first: others.reduce((first, o) => (o.first < first ? o.first : first), main.first),
    }))
}

export function dayOf(iso: string) {
  if (iso.length === 10) return iso
  const date = new Date(iso)
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}
