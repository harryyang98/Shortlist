import test from 'node:test'
import assert from 'node:assert/strict'
import { allowedOrigin } from '../local-ai/origin.mjs'

test('the helper accepts local web builds and rejects untrusted origins', async () => {
  for (const host of ['localhost', '127.0.0.1']) {
    for (const port of [5187, 5188]) {
      assert.equal(await allowedOrigin('http://' + host + ':' + port), true)
    }
  }
  for (const origin of [
    undefined,
    'null',
    'http://localhost:60000',
    'https://127.0.0.1:5187',
    'http://127.0.0.1:5187.example.com',
    'http://127.0.0.1:5187/path',
    'http://example.com:5187',
  ]) {
    assert.equal(await allowedOrigin(origin), false)
  }
})
