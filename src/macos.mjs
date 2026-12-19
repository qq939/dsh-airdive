// Native macOS desktop backend (screencapture + osascript/System Events).
// Requires Screen Recording and Accessibility permission for the process running air-dive
// (WorkBuddy/DSH/terminal). From a plain SSH session macOS TCC usually denies this;
// on MacBook prefer AIR_DIVE_BACKEND=mbl (MacBuddyLive at 127.0.0.1:8765).
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { setLastCapture } from './state.mjs'

const pexec = promisify(execFile)
async function osa(script) {
  const { stdout } = await pexec('osascript', ['-e', script], { maxBuffer: 1024 * 1024, timeout: 20000 })
  return stdout.trim()
}
function asStr(s) { return '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"' }

const KEYCODES = { enter: 36, tab: 48, esc: 53, space: 49, backspace: 51, delete: 117, home: 115, end: 119, pageup: 116, pagedown: 121, left: 123, right: 124, down: 125, up: 126, f1: 122, f2: 120, f3: 99, f4: 118, f5: 96, f6: 97, f7: 98, f8: 100, f9: 101, f10: 109, f11: 103, f12: 111 }
const MODS = { ctrl: 'control down', alt: 'option down', shift: 'shift down', win: 'command down' }

export async function captureScreen({ path: outPath, monitor = 'primary' } = {}) {
  const dir = path.join(os.homedir(), '.airdive', 'screenshots')
  fs.mkdirSync(dir, { recursive: true })
  const file = outPath || path.join(dir, 'shot-' + Date.now() + '.png')
  const args = ['-x', '-t', 'png']
  if (monitor !== 'all') args.push('-m')
  args.push(file)
  await pexec('screencapture', args)
  return file
}

const backend = {
  name: 'macos-native',

  async doctor() {
    let version = ''
    try { version = (await pexec('sw_vers', ['-productVersion'])).stdout.trim() } catch {}
    return { ok: true, os: 'macOS ' + version, is64: true, interactive: true, note: 'Screen Recording and Accessibility permission are required for the process running air-dive.' }
  },

  async screenshot({ path: outPath, monitor = 'primary', maxWidth = 1600 } = {}) {
    const file = await captureScreen({ path: outPath, monitor })
    let w = 0, h = 0
    try {
      const info = (await pexec('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', file])).stdout
      w = Number((/pixelWidth:\s*(\d+)/.exec(info) || [])[1] || 0)
      h = Number((/pixelHeight:\s*(\d+)/.exec(info) || [])[1] || 0)
      if (maxWidth > 0 && w > maxWidth) {
        await pexec('sips', ['--resampleWidth', String(maxWidth), file])
        const info2 = (await pexec('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', file])).stdout
        w = Number((/pixelWidth:\s*(\d+)/.exec(info2) || [])[1] || w)
        h = Number((/pixelHeight:\s*(\d+)/.exec(info2) || [])[1] || h)
      }
    } catch (e) { /* sips is optional */ }
    const cap = { path: file, width: w, height: h, pixelWidth: w, pixelHeight: h, scale: 1, originX: 0, originY: 0, bytes: fs.statSync(file).size, monitor }
    setLastCapture(cap)
    return { ok: true, ...cap }
  },

  async windows() {
    const out = await osa('tell application "System Events" to get name of (application processes whose background only is false)')
    return { ok: true, windows: out.split(', ').filter(Boolean).map(title => ({ title })), count: out.split(', ').filter(Boolean).length }
  },

  async focus({ title }) {
    const safe = String(title).replace(/\\/g, '\\\\').replace(/"/g, '\\"')
    await osa('tell application "System Events" to set frontmost of (first application process whose name contains "' + safe + '") to true')
    return { ok: true, title, foreground: true }
  },

  async click({ x, y, button = 'left' }) {
    if (button !== 'left') throw new Error('native macOS backend supports left click only; use key ctrl+click for a context click')
    await osa('tell application "System Events" to click at {' + x + ', ' + y + '}')
    return { ok: true, x, y, button }
  },

  async move({ x, y }) {
    await osa('tell application "System Events" to set mouse location to {' + x + ', ' + y + '}')
    return { ok: true, x, y }
  },

  async drag({ fromX, fromY, toX, toY }) {
    await osa('tell application "System Events" to click at {' + fromX + ', ' + fromY + '}')
    throw new Error('native macOS drag is not implemented; use MacBuddyLive or Freefall MCP for drag')
  },

  async scroll({ direction, amount }) { return backend_delegate('scroll', direction, amount) },
  async type({ text }) { await osa('tell application "System Events" to keystroke ' + asStr(text)); return { ok: true, typed: text.length } },
  async key({ keys }) {
    const mods = keys.filter(k => MODS[k]).map(k => MODS[k])
    const main = keys.filter(k => !MODS[k]).slice(-1)[0] || ''
    let action
    if (KEYCODES[main] !== undefined) action = 'key code ' + KEYCODES[main]
    else if (main.length === 1) action = 'keystroke ' + asStr(main)
    else throw new Error('macOS key: unknown key ' + main)
    const using = mods.length ? ' using {' + mods.join(', ') + '}' : ''
    await osa('tell application "System Events" to ' + action + using)
    return { ok: true, keys }
  },
}

async function backend_delegate(what) { throw new Error('native macOS ' + what + ' is not implemented; use MacBuddyLive or Freefall MCP') }

export default backend
