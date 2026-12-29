import { paragraphLinks, unsupportedSentences, type LetterTrace } from './letterSources.ts'

export function LetterReferences({
  trace,
  text,
  confirmed,
}: {
  trace?: LetterTrace
  text: string
  confirmed?: boolean
}) {
  if (!trace) return <p>Template wording · No job requirement or personal evidence cited.</p>
  const links = paragraphLinks(trace, text)
  const uncertain = links.filter((s) => !s.score)
  const related = links.filter((s) => s.score)
  const job = related.filter((s) => s.id.startsWith('J'))
  const evidence = related.filter((s) => !s.id.startsWith('J'))
  const unsupported = unsupportedSentences(trace, text)
  function quotes(list: typeof links) {
    return list.map((s) => (
      <blockquote key={s.id}>
        <b>
          {s.label}{' '}
          <span>
            {s.cited
              ? s.score
                ? 'AI citation'
                : 'AI citation · check relevance'
              : 'Possible match'}
          </span>
        </b>
        {s.quote}
      </blockquote>
    ))
  }
  return (
    <div className="ai-why paragraph-links">
      {!confirmed && text !== trace.generated && (
        <p>
          Edited paragraph · Matches reflect your current wording. Original AI citations are hidden.
        </p>
      )}
      {quotes(job.slice(0, 3))}
      {!job.length && <p>No specific job requirement linked.</p>}
      {!confirmed && quotes(evidence.slice(0, 4))}
      {!confirmed && !evidence.length && (
        <p>No supporting passage linked. Check any factual claims.</p>
      )}
      {!confirmed && unsupported.length > 0 && (
        <div className="letter-missing">
          <strong>Check these claims · No clear source match</strong>
          {unsupported.map((s, i) => (
            <p key={i}>{s}</p>
          ))}
        </div>
      )}
      {!!uncertain.length && (
        <details>
          <summary>Unconfirmed AI citations ({uncertain.length})</summary>
          <p>The model cited these passages, but the wording doesn’t show a clear connection.</p>
          {quotes(uncertain)}
        </details>
      )}
    </div>
  )
}
