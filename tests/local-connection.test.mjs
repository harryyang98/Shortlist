import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkLocal, findModels, localRequest } from '../client/localConnection.ts'
import { modelUrl, defaults } from '../client/aiPreferences.ts'
import { writeLetter } from '../client/coverLetterAI.ts'
import { rewrite } from '../client/resumeReview.ts'
import { analyze } from '../client/semanticReview.ts'
const modelName = 'qwen2.5:3b'
const settings = { ...defaults, engine: 'ollama', model: modelName }
const model = {
  name: modelName,
  details: { format: 'gguf', family: 'qwen2' },
  capabilities: ['completion'],
  model_info: { 'general.architecture': 'qwen2' },
}
const signal = new AbortController().signal
test('Find models queries both local catalogs without sending data or mixing providers', async (t) => {
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    requests.push([url, init.body])
    return url.endsWith('/tags')
      ? Response.json({
          models: [model, model, { ...model, name: 'remote', remote_host: 'remote' }],
        })
      : Response.json({ data: [{ id: modelName }, { id: 'other' }] })
  })
  const results = await findModels(18080, signal)
  assert.deepEqual(requests, [
    ['http://127.0.0.1:11434/api/tags', undefined],
    ['http://127.0.0.1:18080/v1/models', undefined],
  ])
  assert.deepEqual(
    results.map((r) => [r.engine, r.models]),
    [
      ['ollama', [modelName]],
      ['llama', [modelName, 'other']],
    ],
  )
})
test('a stopped server leaves the other catalog available', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url.endsWith('/tags')) throw Error('offline')
    return Response.json({ data: [{ id: 'served' }] })
  })
  const [ollama, llama] = await findModels(8080, signal)
  assert.equal(ollama.state, 'offline')
  assert.deepEqual(llama.models, ['served'])
})
test('checks only local metadata and excludes remote and embedding models', async (t) => {
  const seen = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    seen.push(url)
    assert.equal(init.redirect, 'error')
    assert.equal(init.credentials, 'omit')
    if (url.endsWith('/tags'))
      return Response.json({
        models: [
          model,
          { ...model, name: 'abc:cloud' },
          { ...model, name: 'remote', remote_host: 'remote' },
          { ...model, name: 'nomic-embed-text' },
        ],
      })
    assert.deepEqual(JSON.parse(init.body), { model: modelName })
    return Response.json(model)
  })
  assert.equal((await checkLocal({ ...settings, engine: 'off' }, signal)).state, 'off')
  assert.equal(seen.length, 0)
  const health = await checkLocal(settings, signal)
  assert.equal(health.state, 'ready')
  assert.deepEqual(health.models, [modelName])
  assert.deepEqual(seen, ['http://127.0.0.1:11434/api/tags', 'http://127.0.0.1:11434/api/show'])
})
test('offline and missing models do not initiate downloads', async (t) => {
  let offline = true
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.ok(url.endsWith('/tags'))
    if (offline) throw new TypeError()
    return Response.json({ models: [] })
  })
  assert.equal((await checkLocal(settings, signal)).state, 'offline')
  offline = false
  assert.equal((await checkLocal(settings, signal)).state, 'missing')
})
test('a remote alias cannot receive document data even after saving preferences', async (t) => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push(url)
    assert.ok(!init.body.includes('private'))
    return Response.json({ ...model, remote_host: 'remote' })
  })
  await assert.rejects(
    localRequest(settings, modelUrl(settings), { body: 'private' }),
    /local chat model/,
  )
  assert.deepEqual(calls, ['http://127.0.0.1:11434/api/show'])
})
test('llama.cpp lists served models and requires an explicit choice', async (t) => {
  t.mock.method(globalThis, 'fetch', async (url) => {
    assert.equal(url, 'http://127.0.0.1:8080/v1/models')
    return Response.json({ data: [{ id: 'small' }, { id: 'large' }, { id: 'small' }, {}] })
  })
  const local = { ...defaults, engine: 'llama' }
  const result = await checkLocal(local, signal)
  assert.deepEqual(result.models, ['small', 'large'])
  assert.equal(result.state, 'missing')
  assert.equal((await checkLocal({ ...local, model: 'large' }, signal)).state, 'ready')
  assert.equal((await checkLocal({ ...local, model: 'removed' }, signal)).state, 'missing')
  assert.throws(() => modelUrl({ ...defaults, engine: 'qwen' }))
  await assert.rejects(
    localRequest({ ...local, model: 'removed' }, modelUrl(local), { body: 'private' }),
    /Choose a model/,
  )
})
test('Ollama supports semantic review, resume selection and letter paragraphs through local chat', async (t) => {
  const answers = [
    { J1: 'Required' },
    { rating: 'Supported', reason: 'Same duty', resumeId: 'R3', profileId: 'none' },
    { summary: 'I built reporting tools in Python.' },
    { paragraph2: 'I built reporting tools in Python.' },
  ]
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url.endsWith('/show')) return Response.json(model)
    assert.equal(url, 'http://127.0.0.1:11434/v1/chat/completions')
    const body = JSON.parse(init.body)
    assert.equal(body.model, modelName)
    assert.equal(body.response_format.type, 'json_object')
    return Response.json({ choices: [{ message: { content: JSON.stringify(answers.shift()) } }] })
  })
  const resume = 'Alex\nExperience\n• Built reporting tools in Python.'
  const jd = 'Build tools in Python.'
  const results = await analyze(jd, resume, [], settings, signal, () => {})
  assert.equal(results[0].label, 'Evidence found')
  assert.equal(
    (await rewrite(resume, 'Developer', jd, [], signal, { ...settings, scope: 'Summary only' }))[0]
      .key,
    'summary',
  )
  const draft = await writeLetter(
    '',
    { role: 'Developer', company: 'Example', jd },
    { resume, name: 'Alex', jobs: [] },
    [],
    [],
    undefined,
    settings,
    signal,
  )
  assert.match(draft[1].text, /reporting/)
  assert.equal(answers.length, 0)
})
