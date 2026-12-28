import test from 'node:test'
import assert from 'node:assert/strict'
import { hits, duplicate, link } from '../web/rules.js'

test('preserves language boundaries and punctuation', () => {
  assert.deepEqual(hits('JavaScript, C#, ASP.NET'), ['C#','.NET','JavaScript'])
})
test('ignores campaign tags and fragments', () => {
  assert.equal(link('https://example.org/123/?utm_source=x#top'),'https://example.org/123')
  assert.throws(()=>link('javascript:void(0)'))
})
test('falls back to normalized titles only when a URL is missing', () => {
  const a={company:' Cedar ',role:'Engineer',url:'https://example.org/1'}
  assert.ok(duplicate(a,{...a,company:'cedar',url:''}))
  assert.ok(!duplicate(a,{...a,url:'https://example.org/2'}))
})
