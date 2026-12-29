import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyOffer, compensation } from '../client/offer.ts'
test('exclude vacation from compensation and signing from recurring amounts', () => {
  assert.deepEqual(
    compensation({
      ...emptyOffer,
      base: 100,
      bonus: 10,
      equity: 20,
      benefits: 5,
      signing: 8,
      vacation: 25,
    }),
    { first: 143, recurring: 135 },
  )
})
