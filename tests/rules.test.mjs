import test from 'node:test'
import assert from 'node:assert/strict'
import { hits, duplicate, link, nameError } from '../web/rules.js'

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

test('rejects placeholder names and titles after normalization', () => {
  for(const input of [' test ','tetst','T.e.s.t123','ＴＥＳＴ','test\u200b','\u200b','123','---','aaaa','www.example.org','<tag>']){
    for(const field of ['company','role'])assert.ok(nameError(input,field),input)
  }
})
test('accepts short names, multilingual titles and real testing roles', () => {
  for(const company of ['3M','X','H&M','腾讯','Test Labs'])assert.equal(nameError(company,'company'),'')
  for(const role of ['QA','SDE II','Test Engineer','C++ Developer','软件工程师'])assert.equal(nameError(role,'role'),'')
})
test('validates posting domains and normalizes query key order',()=>{
  for(const url of ['https://test','https://test..com','https://x:y@example.org','http:example.org'])
    assert.throws(()=>link(url))
  assert.equal(link('https://example.org/jobs/?z=1&a=3'),link('https://example.org/jobs?a=3&z=1'))
})
