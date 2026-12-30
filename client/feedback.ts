import { orderScore } from './discovery.ts'
import { postingKey } from './openingGroups.ts'
import type { Match } from './agenda.ts'
export function identity({ listing }: Match) {
  return 'job:' + (postingKey(listing.opening.url) || listing.source + ':' + listing.opening.id)
}
export function personalize(matches: Match[], feedback: Record<string, string>) {
  const hidden: Match[] = [],
    visible: Match[] = []
  for (const m of matches) {
    const flag = feedback[identity(m)]
    if (flag && flag !== 'favorite') hidden.push(m)
    else visible.push(flag === 'favorite' ? { ...m, reasons: ['Favorite', ...m.reasons] } : m)
  }
  return {
    hidden,
    ranked: visible.sort(
      (a, b) =>
        Number(a.tracked) - Number(b.tracked) ||
        Number(!!a.expired) - Number(!!b.expired) ||
        Number(!!a.excluded) - Number(!!b.excluded) ||
        Number(!!a.reviewRequired) - Number(!!b.reviewRequired) ||
        orderScore(b) - orderScore(a) ||
        Number(b.reasons.includes('Favorite')) - Number(a.reasons.includes('Favorite')),
    ),
  }
}
