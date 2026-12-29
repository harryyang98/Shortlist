import { useState } from 'react'
import { changeLines } from './posting.ts'
type Doc = { id: string; body: string; name: string; version: number }
export function printDocuments(name: string, bodies: string[]) {
  const sheet = document.createElement('div')
  sheet.className = 'print-copy'
  for (const body of bodies) {
    const article = document.createElement('section')
    article.textContent = body
    sheet.append(article)
  }
  const title = document.title
  document.title = name.replace(/[^\p{L}\p{N}._-]+/gu, '_').slice(0, 140) || 'Application'
  document.body.append(sheet)
  try {
    window.print()
  } finally {
    document.title = title
    sheet.remove()
  }
}
export function PrintDocument({
  versions,
  draft,
  letter,
}: {
  versions: Doc[]
  draft: Doc
  letter: boolean
}) {
  const [compare, set] = useState('')
  const other = versions.find((v) => v.id === compare)
  const diff = other && changeLines(other.body, draft.body)
  return (
    <details className="paper-preview">
      <summary>Preview, compare and save PDF</summary>
      <p>
        Review the text below. Choose Save as PDF in the print dialog and turn off browser headers
        and footers. Only this document is printed.
      </p>
      <label>
        Compare with
        <select value={compare} onChange={(e) => set(e.target.value)}>
          <option value="">Choose a saved version</option>
          {versions.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name} · v{v.version}
            </option>
          ))}
        </select>
      </label>
      {diff && (
        <div>
          <p>Removed lines · {diff.removed.length}</p>
          <del>{diff.removed.join('\n')}</del>
          <p>Added lines · {diff.added.length}</p>
          <ins>{diff.added.join('\n')}</ins>
        </div>
      )}
      <section>{draft.body}</section>
      <button
        type="button"
        disabled={!draft.body.trim()}
        onClick={() =>
          printDocuments([draft.name, letter ? 'CoverLetter' : 'Resume'].join('_'), [draft.body])
        }
      >
        Print or save PDF
      </button>
    </details>
  )
}
