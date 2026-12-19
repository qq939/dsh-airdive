// air-dive shared local state: pause/interrupt epoch, action log, voice inbox.
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'

export function homeDir() {
  return process.env.AIR_DIVE_HOME || path.join(os.homedir(), '.airdive')
}
export function ensureHome() {
  const h = homeDir()
  fs.mkdirSync(h, { recursive: true })
  fs.mkdirSync(path.join(h, 'screenshots'), { recursive: true })
  return h
}
export function paths() {
  const h = ensureHome()
  return {
    home: h,
    state: path.join(h, 'state.json'),
    log: path.join(h, 'log.jsonl'),
    inbox: path.join(h, 'inbox.jsonl'),
    screenshots: path.join(h, 'screenshots'),
  }
}

const DEFAULT_STATE = { epoch: 0, paused: false, updatedAt: 0, lastAction: null }

export function readState() {
  const p = paths().state
  try {
    const s = JSON.parse(fs.readFileSync(p, 'utf8'))
    return { ...DEFAULT_STATE, ...s }
  } catch {
    return { ...DEFAULT_STATE }
  }
}

export function writeState(state) {
  const p = paths().state
  state.updatedAt = Date.now()
  const tmp = p + '.' + process.pid + '.tmp'
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2))
  fs.renameSync(tmp, p)
  return state
}

/** Stop flag shared by every air-dive surface (CLI, DSH plugin, dashboard, MCP). */
export function interrupt(reason = 'stop') {
  const s = readState()
  s.epoch = (s.epoch || 0) + 1
  s.paused = true
  s.reason = reason
  s.updatedAt = Date.now()
  writeState(s)
  appendLog({ kind: 'stop', text: reason, ok: true })
  return s
}

export function resume() {
  const s = readState()
  s.paused = false
  s.reason = undefined
  writeState(s)
  appendLog({ kind: 'resume', text: 'resumed', ok: true })
  return s
}

export function setLastAction(entry) {
  const s = readState()
  s.lastAction = entry
  writeState(s)
  return s
}

export function appendLog(entry) {
  const p = paths().log
  const row = { ts: Date.now(), ...entry }
  try { fs.appendFileSync(p, JSON.stringify(row) + '\n') } catch {}
  return row
}

export function readLog(limit = 20) {
  try {
    const lines = fs.readFileSync(paths().log, 'utf8').split('\n').filter(Boolean)
    return lines.slice(-limit).map(l => { try { return JSON.parse(l) } catch { return { raw: l } } })
  } catch { return [] }
}

export function enqueueInbox(text, source = 'voice') {
  const row = { id: crypto.randomUUID(), ts: Date.now(), text: String(text), source, status: 'pending' }
  fs.appendFileSync(paths().inbox, JSON.stringify(row) + '\n')
  appendLog({ kind: 'inbox', text: String(text).slice(0, 200), ok: true, source })
  return row
}

export function readInbox({ clear = false } = {}) {
  let rows = []
  try {
    const raw = fs.readFileSync(paths().inbox, 'utf8')
    rows = raw.split('\n').filter(Boolean).map(l => { try { return JSON.parse(l) } catch { return null } }).filter(Boolean)
  } catch {}
  if (clear && rows.length) {
    try { fs.writeFileSync(paths().inbox, '') } catch {}
  }
  return rows
}

export function setLastCapture(cap) {
  const s = readState()
  s.lastCapture = { ...cap, at: Date.now() }
  writeState(s)
  return s.lastCapture
}

export function summarizeState() {
  const s = readState()
  return {
    epoch: s.epoch,
    paused: !!s.paused,
    updatedAt: s.updatedAt,
    lastAction: s.lastAction || null,
    lastCapture: s.lastCapture || null,
    pendingVoice: readInbox().length,
    home: homeDir(),
  }
}
