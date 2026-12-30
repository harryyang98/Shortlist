import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { join } from 'node:path'

const run = promisify(execFile)
let lookup
let expires = 0

// The Windows app opens a new loopback listener each launch. Never pass
// request data to PowerShell or accept arbitrary localhost browser origins.
async function desktopOrigins() {
  const shell = join(process.env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe')
  const script = String.raw`
    $app = Get-Process Shortlist.Windows -ErrorAction SilentlyContinue |
      Where-Object { $_.Path -eq "$env:LOCALAPPDATA\Programs\Shortlist\Shortlist.Windows.exe" }
    if ($app) {
      Get-NetTCPConnection -State Listen -LocalAddress 127.0.0.1 -OwningProcess $app.Id |
        ForEach-Object { "http://127.0.0.1:$($_.LocalPort)" }
    }`
  const { stdout } = await run(shell, ['-NoProfile', '-NonInteractive', '-Command', script], {
    windowsHide: true,
    timeout: 3500,
  })
  return stdout.trim().split(/\s+/)
}

export async function allowedOrigin(origin) {
  if (/^http:\/\/(localhost|127\.0\.0\.1):518[78]$/.test(origin)) return true
  if (process.platform !== 'win32' || !/^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(origin)) return false
  if (Date.now() >= expires) {
    expires = Date.now() + 5000
    lookup = desktopOrigins().catch(() => [])
  }
  return (await lookup).includes(origin)
}
