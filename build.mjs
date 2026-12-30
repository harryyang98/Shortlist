import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'

const demo = process.argv.includes('--demo')
const dir = demo ? 'dist/Shortlist' : 'api/wwwroot'
await mkdir(dir, { recursive: true })
await copyFile(
  'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
  dir + '/inter.woff2',
)
await copyFile('node_modules/@fontsource-variable/inter/LICENSE', dir + '/inter-license.txt')
await build({
  entryPoints: ['client/App.tsx'],
  bundle: true,
  minify: true,
  format: 'esm',
  target: 'es2022',
  define: { SHORTLIST_DEMO: String(demo) },
  outfile: dir + '/dashboard.js',
})
// Load the PDF parser only when a user selects a PDF.
for (const part of ['pdf', 'pdf.worker'])
  await copyFile('node_modules/pdfjs-dist/build/' + part + '.min.mjs', dir + '/' + part + '.js')
for (const file of ['dashboard.css', 'workspace.css', 'favicon.svg', 'index.html'])
  await copyFile('client/' + file, dir + '/' + file)

// Keep the original paths for cached HTML and version the public demo's entry assets.
if (demo) {
  let html = await readFile(dir + '/index.html', 'utf8')
  for (const file of ['dashboard.css', 'workspace.css', 'dashboard.js']) {
    const bytes = await readFile(dir + '/' + file)
    const version = createHash('sha256').update(bytes).digest('hex').slice(0, 12)
    html = html.replace(`"./${file}"`, `"./${file}?v=${version}"`)
  }
  await writeFile(dir + '/index.html', html)
}
