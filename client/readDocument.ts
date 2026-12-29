import { Unzip, UnzipInflate } from 'fflate'

function word(bytes: Uint8Array) {
  let xml = '',
    size = 0
  const decoder = new TextDecoder()
  const archive = new Unzip((entry) => {
    if (entry.name !== 'word/document.xml') return
    entry.ondata = (err, chunk, last) => {
      if (err) throw err
      size += chunk.length
      if (size > 8000000) throw Error('Document too large')
      xml += decoder.decode(chunk, { stream: !last })
    }
    entry.start()
  })
  archive.register(UnzipInflate)
  archive.push(bytes, true)
  if (/<!DOCTYPE/i.test(xml)) throw Error('Invalid document')
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.querySelector('parsererror')) throw Error('Invalid XML')
  return Array.from(doc.getElementsByTagNameNS('*', 'p'), (p) =>
    Array.from(p.getElementsByTagNameNS('*', 't'), (t) => t.textContent).join(''),
  ).join('\n')
}

type PdfPage = { getTextContent(): Promise<{ items: { str?: string; hasEOL?: boolean }[] }> }
async function pdfText(bytes: Uint8Array) {
  const src = new URL('./pdf.js', import.meta.url)
  const pdf = await import(src.href)
  pdf.GlobalWorkerOptions.workerSrc = new URL('./pdf.worker.js', src).href
  const task = pdf.getDocument({ data: bytes, isEvalSupported: false, disableFontFace: true })
  try {
    const doc = await task.promise
    if (doc.numPages > 50) throw Error('Too many pages')
    const lines = []
    for (let i = 1; i <= doc.numPages; i++) {
      const page: PdfPage = await doc.getPage(i)
      const content = await page.getTextContent()
      lines.push(content.items.map((t) => (t.str ?? '') + (t.hasEOL ? '\n' : ' ')).join(''))
    }
    return lines.join('\n')
  } finally {
    await task.destroy()
  }
}

export async function readDocument(file: File) {
  if (file.size > 3145728 || !/\.(pdf|docx|txt)$/i.test(file.name))
    throw Error('Choose a PDF, DOCX or TXT up to 3 MiB.')
  let text = ''
  try {
    const bytes = new Uint8Array(await file.arrayBuffer())
    text = (
      /\.pdf$/i.test(file.name)
        ? await pdfText(bytes)
        : /\.docx$/i.test(file.name)
          ? word(bytes)
          : new TextDecoder().decode(bytes)
    ).trim()
  } catch {
    throw Error('Could not read this file. Try an unlocked document or paste the text.')
  }
  if (!text || text.includes('\0'))
    throw Error('No readable text. For scanned files, paste the text instead.')
  if (text.length > 50000)
    throw Error('Choose a shorter document or paste up to 50,000 characters.')
  return text
}
