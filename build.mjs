import { build } from 'esbuild'
import { copyFile, mkdir } from 'node:fs/promises'

const demo = process.argv.includes('--demo')
const dir = demo ? 'dist/Shortlist' : 'api/wwwroot'
await mkdir(dir, { recursive: true })
await build({
  entryPoints: ['client/App.tsx'],
  bundle: true,
  minify: true,
  format: 'esm',
  target: 'es2022',
  define: { SHORTLIST_DEMO: String(demo) },
  outfile: dir + '/dashboard.js',
})
for (const file of ['dashboard.css', 'favicon.svg', 'index.html'])
  await copyFile('client/' + file, dir + '/' + file)
