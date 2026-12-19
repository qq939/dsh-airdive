// Local dashboard + HTTP API for live screen viewing, voice/text commands and stop.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { executeCommand, parseCommand } from './actions.mjs'
import { readState, readLog, readInbox, enqueueInbox, interrupt, resume, summarizeState } from './state.mjs'
import { getBackend } from './platform.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const home = path.dirname(here)

function sendJson(res, code, value) {
  const body = JSON.stringify(value)
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(body)
}
function readBody(req, limit = 200000) {
  return new Promise((resolve, reject) => {
    let data = ''
    req.on('data', c => { data += c; if (data.length > limit) { reject(new Error('body too large')); req.destroy() } })
    req.on('end', () => resolve(data))
    req.on('error', reject)
  })
}

export async function startDashboard({ port = 47321, host = '127.0.0.1' } = {}) {
  if (!['127.0.0.1', 'localhost', '::1'].includes(host)) throw new Error('air-dive dashboard binds to loopback only (never expose it on a LAN)')
  const backend = await getBackend()
  const page = fs.readFileSync(path.join(here, 'dashboard.html'))
  let lastShot = { path: null, at: 0 }

  async function freshShot() {
    if (lastShot.path && Date.now() - lastShot.at < 700) return lastShot.path
    const r = await backend.screenshot({ monitor: 'primary', maxWidth: 1400 })
    lastShot = { path: r.path, at: Date.now() }
    return r.path
  }

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://127.0.0.1')
      const origin = req.headers.origin
      if (origin && !/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin)) {
        return sendJson(res, 403, { ok: false, error: 'cross-origin request refused' })
      }
      if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
        return res.end(page)
      }
      if (req.method === 'GET' && url.pathname === '/api/status') {
        const state = summarizeState()
        return sendJson(res, 200, { ok: true, ...state, backend: backend.name, pid: process.pid, uptimeSec: Math.round(process.uptime()), log: readLog(15), inbox: readInbox() })
      }
      if (req.method === 'GET' && url.pathname === '/api/screenshot') {
        try {
          const p = await freshShot()
          const data = fs.readFileSync(p)
          res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': data.length, 'Cache-Control': 'no-store' })
          return res.end(data)
        } catch (e) { return sendJson(res, 500, { ok: false, error: String(e.message || e) }) }
      }
      if (req.method === 'POST' && url.pathname === '/api/command') {
        const raw = await readBody(req)
        let body = {}
        try { body = JSON.parse(raw || '{}') } catch { return sendJson(res, 400, { ok: false, error: 'invalid JSON' }) }
        const text = String(body.text || '').trim()
        if (!text) return sendJson(res, 400, { ok: false, error: 'empty text' })
        const parsed = parseCommand(text)
        if (parsed.kind === 'unknown') {
          const item = enqueueInbox(text, body.source === 'voice' ? 'voice' : 'text')
          return sendJson(res, 200, { ok: true, queued: true, item, hint: 'queued for the agent inbox (airdive_voice / air-dive inbox)' })
        }
        const result = await executeCommand(text, { monitor: 'primary', maxWidth: 1400 })
        return sendJson(res, 200, { ok: result.ok !== false, queued: false, result })
      }
      if (req.method === 'POST' && url.pathname === '/api/stop') {
        const s = interrupt('dashboard stop button')
        return sendJson(res, 200, { ok: true, ...s })
      }
      if (req.method === 'POST' && url.pathname === '/api/resume') {
        const s = resume()
        return sendJson(res, 200, { ok: true, ...s })
      }
      if (req.method === 'GET' && url.pathname === '/api/log') return sendJson(res, 200, { ok: true, log: readLog(40) })
      return sendJson(res, 404, { ok: false, error: 'not found' })
    } catch (error) {
      sendJson(res, 500, { ok: false, error: String(error && error.message || error) })
    }
  })

  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(port, host, resolve) })
  const addr = server.address()
  console.log('air-dive dashboard: http://' + host + ':' + (addr && addr.port) + '/  (Ctrl+C stops the dashboard, not the stop flag)')
  return server
}
