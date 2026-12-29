export const amounts = {
  base: 'Annual base salary',
  bonus: 'Annual target bonus',
  equity: 'Annual equity estimate',
  benefits: 'Annual benefits value',
  signing: 'One-time signing bonus',
  vacation: 'Vacation days',
}
export const emptyOffer = {
  employer: '',
  role: '',
  currency: 'CAD',
  base: 0,
  bonus: 0,
  equity: 0,
  benefits: 0,
  signing: 0,
  vacation: 0,
  notes: '',
}
export type Quote = Pick<
  typeof emptyOffer,
  'base' | 'bonus' | 'signing' | 'currency' | 'equity' | 'benefits' | 'vacation'
> & { day: string; vesting: string }
export type Offer = typeof emptyOffer & {
  commute?: string
  visa?: string
  probation?: string
  checklist?: string[]
  quotes?: Quote[]
  decision?: string
  replyBy?: string | null
  start?: string | null
  location?: string
  negotiation?: string
  vesting?: string
  applicationId?: string | null
}
export function compensation(o: Offer) {
  const recurring = o.base + o.bonus + o.equity + o.benefits
  return { recurring, first: recurring + o.signing }
}

export const closingSteps = [
  'Verify written terms',
  'Confirm work authorization',
  'Review open applications',
  'Notify contacts',
  'Prepare onboarding documents',
]
export function revise(previous: Offer | undefined, next: Offer, today: string): Offer {
  if (!previous) return next
  const snapshot = (o: Offer): Quote => ({
    day: today,
    base: o.base,
    bonus: o.bonus,
    signing: o.signing,
    currency: o.currency,
    equity: o.equity,
    benefits: o.benefits,
    vacation: o.vacation,
    vesting: o.vesting ?? '',
  })
  const before = snapshot(previous)
  if (JSON.stringify(before) === JSON.stringify(snapshot(next))) return next
  return { ...next, quotes: [...(previous.quotes ?? []), before] }
}
