import { fileURLToPath } from 'node:url'
let model, context

// Keep document vectors request-local. Only the embedding model persists.
export async function rank(llama, { goals, resume, profile }, signal) {
  model ??= await llama.loadModel({
    modelPath: fileURLToPath(new URL('../data/shortlist-bge.gguf', import.meta.url)),
  })
  context ??= await model.createEmbeddingContext({ threads: 6 })
  async function embed(s) {
    signal.throwIfAborted()
    if (typeof s !== 'string') throw Error('Invalid passage')
    const tokens = model.tokenize(s)
    const parts = []
    for (let i = 0; i < tokens.length; i += 480)
      parts.push(await context.getEmbeddingFor(tokens.slice(i, i + 480)))
    return parts
  }
  const vectors = []
  for (const row of [...resume, ...profile]) vectors.push(await embed(row))
  const results = []
  for (const goal of goals) {
    const query = await embed(goal)
    const scores = vectors.map((parts) =>
      Math.max(...query.flatMap((q) => parts.map((v) => q.calculateCosineSimilarity(v)))),
    )
    function closest(start, end) {
      let index = -1,
        score = 0.65
      for (let i = start; i < end; i++)
        if (scores[i] > score) {
          index = i - start
          score = scores[i]
        }
      return index
    }
    results.push({
      resume: closest(0, resume.length),
      profile: closest(resume.length, vectors.length),
    })
  }
  return results
}
