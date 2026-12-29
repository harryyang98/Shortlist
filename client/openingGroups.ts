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
  const groups: Listing[][] = []
  const urls = new Map<string, Listing[]>()
  const descriptions = new Map<string, Listing[][]>()
  for (const item of [...listings].sort((a, b) => priority(a) - priority(b))) {
    const j = item.opening
    const url = postingKey(j.url)
    const description = norm(j.description)
    const signature =
      description.length >= 80 && j.location.trim()
        ? JSON.stringify([norm(j.company), norm(j.role), norm(j.location), description])
        : ''
    const candidates = descriptions.get(signature) ?? []
    const family = item.source.split(':')[0]
    let group = url ? urls.get(url) : undefined
    if (
      !group &&
      candidates.length === 1 &&
      candidates[0].every((x) => x.source.split(':')[0] !== family)
    )
      group = candidates[0]
    if (!group) {
      group = []
      groups.push(group)
    }
    group.push(item)
    if (url) urls.set(url, group)
    if (signature && !candidates.includes(group))
      descriptions.set(signature, [...candidates, group])
  }
  return groups.map(([main, ...others]) => ({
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
