// Windows desktop backend: PowerShell + user32/SendInput, no npm dependencies.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { setLastCapture } from './state.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
export const PS1 = path.join(here, 'win32.ps1')

/** Run one request through win32.ps1 and return its JSON result. */
export async function runWin32(request, { timeoutMs = 45000 } = {}) {
  const tmp = path.join(os.tmpdir(), 'airdive-' + process.pid + '-' + Date.now() + '-' + Math.random().toString(36).slice(2) + '.json')
  fs.writeFileSync(tmp, JSON.stringify(request), 'utf8')
  try {
    const res = await new Promise((resolve) => {
      const child = spawn(process.env.AIR_DIVE_POWERSHELL || 'powershell.exe', [
        '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden',
        '-File', PS1, '-RequestFile', tmp,
      ], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
      let out = '', err = '', settled = false
      const timer = setTimeout(() => {
        if (settled) return
        settled = true
        try { child.kill() } catch {}
        resolve({ code: null, sig: null, stdout: out, stderr: err, timedOut: true })
      }, timeoutMs)
      child.stdout.on('data', d => { out += d.toString('utf8') })
      child.stderr.on('data', d => { err += d.toString('utf8') })
      child.on('error', (e) => { if (settled) return; settled = true; clearTimeout(timer); err += String(e); resolve({ code: null, sig: null, stdout: out, stderr: err, timedOut: false }) })
      child.on('close', (c, s) => { if (settled) return; settled = true; clearTimeout(timer); resolve({ code: c, sig: s, stdout: out, stderr: err, timedOut: false }) })
    })
    if (res.timedOut) throw new Error('Windows backend timed out after ' + timeoutMs + 'ms: ' + JSON.stringify(request).slice(0, 200))
    const text = res.stdout.trim()
    if (!text) throw new Error('Windows backend returned no output (exit ' + res.code + ')' + (res.stderr ? ': ' + res.stderr.slice(0, 800) : ''))
    let parsed
    try { parsed = JSON.parse(text) } catch { throw new Error('Windows backend returned invalid JSON: ' + text.slice(0, 500) + (res.stderr ? ' | stderr: ' + res.stderr.slice(0, 300) : '')) }
    if (!parsed.ok) throw new Error(String(parsed.error || 'Windows backend action failed'))
    return parsed
  } finally {
    try { fs.unlinkSync(tmp) } catch {}
  }
}

const wrap = r => r

const backend = {
  name: 'windows-powershell',

  async doctor() { return wrap(await runWin32({ action: 'doctor' })) },

  async screenshot({ path: outPath, monitor = 'primary', maxWidth = 1600 } = {}) {
    const r = wrap(await runWin32({ action: 'screenshot', path: outPath, monitor, maxWidth }))
    const cap = { path: r.path, width: r.width, height: r.height, pixelWidth: r.pixelWidth, pixelHeight: r.pixelHeight,
      scale: r.scale, originX: r.originX, originY: r.originY, bytes: r.bytes, monitor }
    setLastCapture(cap)
    return { ok: true, ...cap }
  },

  async windows() {
    const r = wrap(await runWin32({ action: 'windows' }))
    return { ok: true, count: r.count, windows: r.windows }
  },

  async focus(p) {
    const r = wrap(await runWin32({ action: 'focus', title: p.title, hwnd: p.hwnd }))
    return { ok: true, hwnd: r.hwnd, title: r.title, foreground: r.foreground }
  },

  async move(p) { wrap(await runWin32({ action: 'move', x: p.x, y: p.y })); return { ok: true, x: p.x, y: p.y } },
  async click(p) { const r = wrap(await runWin32({ action: 'click', x: p.x, y: p.y, button: p.button || 'left', count: p.count || 1 })); return { ok: true, ...r } },
  async drag(p) { wrap(await runWin32({ action: 'drag', fromX: p.fromX, fromY: p.fromY, toX: p.toX, toY: p.toY, button: p.button || 'left' })); return { ok: true } },
  async scroll(p) { wrap(await runWin32({ action: 'scroll', direction: p.direction, amount: p.amount })); return { ok: true, direction: p.direction, amount: p.amount } },
  async type(p) { const r = wrap(await runWin32({ action: 'type', text: p.text })); return { ok: true, typed: r.typed } },
  async key(p) { const r = wrap(await runWin32({ action: 'key', keys: p.keys })); return { ok: true, keys: r.keys } },
}

export default backend
