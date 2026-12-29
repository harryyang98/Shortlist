import { useState } from 'react'
import { compareText, layout } from './documentLayout.ts'
type Doc = { id: string; body: string; name: string; version: number }
function format(body: string, letter: boolean) {
  const fragment = document.createDocumentFragment()
  for (const { kind, text } of layout(body, letter)) {
    const block = document.createElement('div')
    block.className = 'sheet-' + kind
    if (kind === 'skill') {
      const label = document.createElement('strong')
      const split = text.indexOf(':') + 1
      label.textContent = text.slice(0, split)
      block.append(label, ' ' + text.slice(split).trim())
    } else
      block.textContent =
        kind === 'bullet' ? '• ' + text.replace(/^[•●▪*-]\s+/, '') : text || '\u00a0'
    fragment.append(block)
  }
  return fragment
}
export function DocumentSheet({ body, letter }: { body: string; letter: boolean }) {
  return (
    <section
      className="document-sheet"
      ref={(node) => {
        if (node) node.replaceChildren(format(body, letter))
      }}
    />
  )
}

export function DocumentChanges({
  before,
  after,
  letter,
}: {
  before: string
  after: string
  letter: boolean
}) {
  const groups = compareText(before, after, letter)
  return (
    <div className="word-changes">
      {!groups ? (
        <p>Too many differences for a short comparison. Review the two documents separately.</p>
      ) : !groups.length ? (
        <p>No wording changes found. Spacing and line breaks are ignored.</p>
      ) : (
        <>
          <strong>
            {groups.length} changed {groups.length === 1 ? 'passage' : 'passages'}
          </strong>
          <p>
            <del>Removed</del> <ins>Added</ins> · Unchanged passages are hidden.
          </p>
          {groups.map((group, i) => (
            <div key={i}>
              {group.map(({ kind, text }, j) => {
                const Tag = kind === 'added' ? 'ins' : kind === 'removed' ? 'del' : 'span'
                return <Tag key={j}>{text} </Tag>
              })}
            </div>
          ))}
        </>
      )}
    </div>
  )
}

export function printDocuments(name: string, bodies: string[], letter?: boolean) {
  const sheet = document.createElement('div')
  sheet.className = 'print-copy'
  for (const body of bodies) {
    const article = document.createElement('section')
    if (letter === undefined) article.textContent = body
    else {
      article.className = 'document-sheet'
      article.append(format(body, letter))
    }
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
  return (
    <div className="paper-preview">
      <details>
        <summary>Compare versions & PDF settings</summary>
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
        {other && <DocumentChanges before={other.body} after={draft.body} letter={letter} />}
      </details>
      <DocumentSheet
        body={draft.body || 'Add text in Edit to preview this document.'}
        letter={letter}
      />
      <button
        type="button"
        disabled={!draft.body.trim()}
        onClick={() =>
          printDocuments(
            [draft.name, letter ? 'CoverLetter' : 'Resume'].join('_'),
            [draft.body],
            letter,
          )
        }
      >
        Print or save PDF
      </button>
    </div>
  )
}
