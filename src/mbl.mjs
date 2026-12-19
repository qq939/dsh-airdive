// MacBuddyLive HTTP adapter (macOS "eyes/hands" bridge at 127.0.0.1:8765).
// Endpoints: GET /health, /state, /snapshot.jpg, /stream; POST /task, /interrupt.
// Auth: X-MBL-Token header (token from AIR_DIVE_MBL_TOKEN or ~/macbuddy-live/runtime/api_token).
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { setLastCapture } from './state.mjs'

function baseUrl() { return (process.env.AIR_DIVE_MBL_URL || 'http://127.0.0.1:8765').replace(/\/+$/, '') }
function token() {
  if (process.env.AIR_DIVE_MBL_TOKEN) return process.env.AIR_DIVE_MBL_TOKEN.trim()
  const file = process.env.AIR_DIVE_MBL_TOKEN_FILE || path.join(os.homedir(), 'macbuddy-live', 'runtime', 'api_token')
  try { return fs.readFileSync(file, 'utf8').trim() } catch { return '' }
}
async function mblFetch(pathname, options = {}) {
  const headers = { ...(options.headers || {}) }
  const t = token(); if (t) headers['X-MBL-Token'] = t
  const res = await fetch(baseUrl() + pathname, { ...options, headers })
  if (!res.ok) throw new Error('MacBuddyLive ' + pathname + ' -> HTTP ' + res.status)
  return res
}
function jpegSize(buf) {
  let i = 2
  while (i + 9 < buf.length) {
    if (buf[i] !== 0xff) { i++; continue }
    const m = buf[i + 1]
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) }
    }
    if (m >= 0xd0 && m <= 0xd9) { i += 2; continue }
    i += 2 + buf.readUInt16BE(i + 2)
  }
  return null
}

const backend = {
  name: 'macbuddy-live',

  async doctor() {
    const healthRes = await fetch(baseUrl() + '/health')
    const health = await healthRes.text()
    let state = null
    try { state = await (await mblFetch('/state')).json() } catch (e) { state = { error: String(e.message || e) } }
    return { ok: true, url: baseUrl(), health: health.slice(0, 200), hasToken: !!token(), state }
  },

  async screenshot() {
    const res = await mblFetch('/snapshot.jpg')
    const buf = Buffer.from(await res.arrayBuffer())
    const dir = path.join(os.homedir(), '.airdive', 'screenshots')
    fs.mkdirSync(dir, { recursive: true })
    const file = path.join(dir, 'mbl-' + Date.now() + '.jpg')
    fs.writeFileSync(file, buf)
    const dim = jpegSize(buf) || { w: 0, h: 0 }
    const cap = { path: file, width: dim.w, height: dim.h, pixelWidth: dim.w, pixelHeight: dim.h, scale: 1, originX: 0, originY: 0, bytes: buf.length, monitor: 'macbuddy-live' }
    setLastCapture(cap)
    return { ok: true, ...cap }
  },

  async windows() { return { ok: true, count: 0, windows: [], note: 'MacBuddyLive has no window list; use state/task or delegate a goal.' } },

  async delegate(goal) {
    const res = await mblFetch('/task', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ goal }) })
    let reply = null
    try { reply = await res.json() } catch { reply = { text: await res.text() } }
    return { ok: true, delegated: true, goal, reply }
  },

  async interrupt() {
    const res = await mblFetch('/interrupt', { method: 'POST' })
    let reply = null
    try { reply = await res.json() } catch { reply = { text: await res.text() } }
    return reply
  },

  async unsupported(what) {
    throw new Error('MacBuddyLive backend cannot ' + what + ' directly. Use "observe", "delegate GOAL" (POST /task) or "stop" (/interrupt), or choose the native macOS backend (AIR_DIVE_BACKEND=auto).')
  },
  async click() { return this.unsupported('click') },
  async move() { return this.unsupported('move') },
  async drag() { return this.unsupported('drag') },
  async scroll() { return this.unsupported('scroll') },
  async type() { return this.unsupported('type') },
  async key() { return this.unsupported('key') },
  async focus() { return this.unsupported('focus') },
}

export default backend
