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
export type Offer = typeof emptyOffer & {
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
