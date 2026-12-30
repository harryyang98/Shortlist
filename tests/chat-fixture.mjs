export function chatInput(init) {
  return JSON.parse(JSON.parse(init.body).messages[1].content)
}
export function chatReply(data) {
  return Response.json({ choices: [{ message: { content: JSON.stringify(data) } }] })
}

export function mockChat(t, reply) {
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url === 'http://127.0.0.1:8080/v1/models')
      return Response.json({ data: ['chat', 'demo', 'test'].map((id) => ({ id })) })
    return reply(url, init)
  })
}
