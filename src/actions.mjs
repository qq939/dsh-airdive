// air-dive command grammar: deterministic, no-model-desktop actions plus shared stop state.
import { readState, writeState, interrupt, resume, appendLog, setLastAction, summarizeState } from './state.mjs'

export const HELP = [
  'air-dive grammar:',
  '  observe | screenshot                  capture the whole desktop',
  '  click X Y [left|right|middle]         click at screenshot pixel coordinates',
  '  double_click X Y [button]             double click',
  '  move X Y                              move the pointer',
  '  drag X1 Y1 X2 Y2 [button]             drag between pixels',
  '  scroll up|down [N]                    wheel N notches (default 3)',
  '  type TEXT                             type literal text (rest of the line)',
  '  key COMBO                             e.g. key ctrl+s, key enter, key alt+tab',
  '  focus TITLE                           activate the first window whose title contains TITLE',
  '  windows                               list visible top-level windows',
  '  wait MS                               sleep (max 60000)',
  '  status | resume | stop | pause | again | help',
  '',
  'Voice/text that does not match this grammar is queued for the agent (air_dive_voice / air-dive inbox).',
].join('\n')

const KEY_ALIASES = {
  control: 'ctrl', ctl: 'ctrl', option: 'alt', opt: 'alt', command: 'win', cmd: 'win', meta: 'win',
  escape: 'esc', return: 'enter', del: 'delete', pgup: 'pageup', pgdn: 'pagedown',
  '⇧': 'shift', '⌘': 'win', '⌥': 'alt', '⌃': 'ctrl',
}

const NAMED_KEYS = new Set([
  'ctrl', 'alt', 'shift', 'win', 'enter', 'tab', 'esc', 'space', 'backspace', 'delete', 'insert',
  'home', 'end', 'pageup', 'pagedown', 'up', 'down', 'left', 'right', 'printscreen', 'capslock',
  'numlock', 'scrolllock', 'pause', 'apps',
  ...Array.from({ length: 24 }, (_, i) => 'f' + (i + 1)),
])

export function normalizeKey(token) {
  let t = String(token).trim().toLowerCase()
  t = KEY_ALIASES[t] || t
  if (NAMED_KEYS.has(t)) return t
  if (/^[a-z0-9]$/.test(t)) return t
  if (/^[+,.;\/\[\]\\\-`'=]$/.test(t)) return t
  return t // let the backend reject unknown keys with a clear error
}

export function parseKeyCombo(combo) {
  const parts = String(combo || '').split('+').map(s => s.trim()).filter(Boolean)
  if (!parts.length) throw new Error('key: expected a combo such as ctrl+s')
  return parts.map(normalizeKey)
}

function int(token, label) {
  const n = Number(token)
  if (!Number.isFinite(n)) throw new Error(label + ': expected a number, got "' + token + '"')
  return Math.round(n)
}

const BUTTONS = new Set(['left', 'right', 'middle'])

/** Parse one deterministic command. Never throws for unknown text: returns kind 'unknown'. */
export function parseCommand(input) {
  const raw = String(input ?? '').trim()
  if (!raw) return { kind: 'unknown', raw, error: 'empty command' }
  const lower = raw.toLowerCase()
  const tokens = raw.split(/\s+/)
  const head = tokens[0].toLowerCase()

  // Preserve the literal text after the verb.
  let m = raw.match(/^(?:type|输入|打字)\s+([\s\S]+)$/i)
  if (m) return { kind: 'type', text: m[1] }

  if (['observe', 'screenshot', 'look', '截图', '看屏'].includes(head)) return { kind: 'observe' }
  if (['windows', '窗口', '窗口列表'].includes(head)) return { kind: 'windows' }
  if (['status', '状态'].includes(head)) return { kind: 'status' }
  if (['help', '帮助'].includes(head)) return { kind: 'help' }
  if (['stop', 'pause', '停止', '暂停'].includes(head)) return { kind: 'stop' }
  if (['resume', '继续'].includes(head)) return { kind: 'resume' }
  if (['again', '再来一次'].includes(head)) return { kind: 'again' }

  if (['click', '点击', 'double_click', 'doubleclick', '双击', 'right_click'].includes(head)) {
    const count = ['double_click', 'doubleclick', '双击'].includes(head) ? 2 : 1
    let button = ['right_click'].includes(head) ? 'right' : 'left'
    let rest = tokens.slice(1)
    if (rest.length && BUTTONS.has(rest[rest.length - 1].toLowerCase())) {
      button = rest[rest.length - 1].toLowerCase()
      rest = rest.slice(0, -1)
    }
    if (rest.length < 2) return { kind: 'unknown', raw, error: 'click: expected X Y [left|right|middle]' }
    try {
      return { kind: 'click', x: int(rest[0], 'click x'), y: int(rest[1], 'click y'), button, count }
    } catch (e) { return { kind: 'unknown', raw, error: e.message } }
  }

  if (['move', '移动', 'mousemove'].includes(head)) {
    if (tokens.length < 3) return { kind: 'unknown', raw, error: 'move: expected X Y' }
    try { return { kind: 'move', x: int(tokens[1], 'move x'), y: int(tokens[2], 'move y') } }
    catch (e) { return { kind: 'unknown', raw, error: e.message } }
  }

  if (['drag', '拖拽'].includes(head)) {
    if (tokens.length < 5) return { kind: 'unknown', raw, error: 'drag: expected X1 Y1 X2 Y2 [button]' }
    let button = 'left'
    if (tokens.length >= 6 && BUTTONS.has(tokens[5].toLowerCase())) button = tokens[5].toLowerCase()
    try {
      return {
        kind: 'drag', fromX: int(tokens[1], 'drag x1'), fromY: int(tokens[2], 'drag y1'),
        toX: int(tokens[3], 'drag x2'), toY: int(tokens[4], 'drag y2'), button,
      }
    } catch (e) { return { kind: 'unknown', raw, error: e.message } }
  }

  if (['scroll', '滚动'].includes(head)) {
    let direction = tokens[1]?.toLowerCase()
    direction = ({ '上': 'up', '下': 'down', up: 'up', down: 'down' })[direction]
    if (!direction) return { kind: 'unknown', raw, error: 'scroll: expected up|down [N]' }
    let amount = 3
    if (tokens[2] !== undefined) {
      amount = Number(tokens[2])
      if (!Number.isFinite(amount) || amount <= 0) return { kind: 'unknown', raw, error: 'scroll: N must be a positive number' }
      amount = Math.min(50, Math.round(amount))
    }
    return { kind: 'scroll', direction, amount }
  }

  if (['key', 'press', 'hotkey', '按键'].includes(head)) {
    const combo = raw.slice(head.length).trim()
    if (!combo) return { kind: 'unknown', raw, error: 'key: expected a combo such as ctrl+s' }
    try { const keys = parseKeyCombo(combo); return { kind: 'key', keys, combo: keys.join('+') } }
    catch (e) { return { kind: 'unknown', raw, error: e.message } }
  }

  if (['focus', '聚焦', '切换窗口'].includes(head)) {
    let title = raw.slice(head.length).trim()
    if (title.length >= 2 && ((title.startsWith('"') && title.endsWith('"')) || (title.startsWith("'") && title.endsWith("'")))) title = title.slice(1, -1)
    if (!title) return { kind: 'unknown', raw, error: 'focus: expected part of a window title' }
    return { kind: 'focus', title }
  }

  if (['delegate', '委托'].includes(head)) {
    const goal = raw.slice(head.length).trim()
    if (!goal) return { kind: 'unknown', raw, error: 'delegate: expected a goal' }
    return { kind: 'delegate', goal }
  }

  if (['wait', '等待', 'sleep'].includes(head)) {
    const ms = Number(tokens[1] ?? 500)
    if (!Number.isFinite(ms) || ms < 0) return { kind: 'unknown', raw, error: 'wait: expected milliseconds' }
    return { kind: 'wait', ms: Math.min(60000, Math.round(ms)) }
  }

  return { kind: 'unknown', raw, error: 'not a local air-dive command; queue it for the agent', lower }
}

const INPUT_KINDS = new Set(['click', 'move', 'drag', 'scroll', 'type', 'key', 'focus'])

export function isInputKind(kind) { return INPUT_KINDS.has(kind) }

/** Map screenshot-pixel coordinates back to absolute screen pixels using the last capture. */
export function toScreenCoordinates(parsed, cap) {
  if (!cap || !cap.scale) return parsed
  const f = (x, y) => ({ x: Math.round(cap.originX + x * cap.scale), y: Math.round(cap.originY + y * cap.scale) })
  if (parsed.kind === 'click' || parsed.kind === 'move') {
    const q = f(parsed.x, parsed.y)
    return { ...parsed, x: q.x, y: q.y }
  }
  if (parsed.kind === 'drag') {
    const p = f(parsed.fromX, parsed.fromY); const q = f(parsed.toX, parsed.toY)
    return { ...parsed, fromX: p.x, fromY: p.y, toX: q.x, toY: q.y }
  }
  return parsed
}

export function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)) }

export async function getBackend() {
  const mod = await import('./platform.mjs')
  return mod.getBackend()
}

function describe(parsed) {
  switch (parsed.kind) {
    case 'click': return 'click ' + parsed.x + ' ' + parsed.y + ' ' + parsed.button + (parsed.count === 2 ? ' x2' : '')
    case 'move': return 'move ' + parsed.x + ' ' + parsed.y
    case 'drag': return 'drag ' + parsed.fromX + ',' + parsed.fromY + ' -> ' + parsed.toX + ',' + parsed.toY
    case 'scroll': return 'scroll ' + parsed.direction + ' ' + parsed.amount
    case 'type': return 'type ' + parsed.text.slice(0, 80)
    case 'key': return 'key ' + parsed.combo
    case 'focus': return 'focus ' + parsed.title
    case 'wait': return 'wait ' + parsed.ms
    case 'delegate': return 'delegate ' + parsed.goal.slice(0, 100)
    default: return parsed.kind
  }
}

/**
 * Execute one command. options.dryRun parses and returns without touching the desktop.
 * Refuses desktop input while the shared stop flag is set.
 */
export async function executeCommand(input, options = {}) {
  const parsed = typeof input === 'string' ? parseCommand(input) : input
  const commandText = typeof input === 'string' ? input : (parsed.commandText || describe(parsed))

  if (parsed.kind === 'unknown') return { ok: false, kind: 'unknown', error: parsed.error || 'unknown command', command: commandText }
  if (parsed.kind === 'help') return { ok: true, kind: 'help', help: HELP }
  if (options.dryRun) return { ok: true, dryRun: true, kind: parsed.kind, parsed }

  if (parsed.kind === 'stop') {
    const s = interrupt(parsed.reason || 'stop')
    let backendStop = null
    try {
      const b = await getBackend()
      if (typeof b.interrupt === 'function') backendStop = await b.interrupt()
    } catch {}
    return { ok: true, kind: 'stop', epoch: s.epoch, paused: true, backendStop }
  }
  if (parsed.kind === 'resume') {
    const s = resume()
    return { ok: true, kind: 'resume', epoch: s.epoch, paused: false }
  }
  if (parsed.kind === 'status') {
    return { ok: true, kind: 'status', platform: process.platform, arch: process.arch, ...summarizeState() }
  }
  if (parsed.kind === 'again') {
    const s = readState()
    if (!s.lastAction || !s.lastAction.command) return { ok: false, kind: 'again', error: 'no previous action to repeat' }
    return executeCommand(s.lastAction.command, options)
  }
  if (parsed.kind === 'wait') { await sleep(parsed.ms); return { ok: true, kind: 'wait', ms: parsed.ms } }

  if (parsed.kind === 'delegate') {
    try {
      const b = await getBackend()
      if (typeof b.delegate !== 'function') return { ok: false, kind: 'delegate', error: 'the current backend cannot delegate goals (MacBuddyLive backend only)' }
      const res = await b.delegate(parsed.goal)
      return { ok: true, kind: 'delegate', ...res }
    } catch (error) { return { ok: false, kind: 'delegate', error: String(error.message || error) } }
  }

  const before = readState()
  if (before.paused && isInputKind(parsed.kind)) {
    return { ok: false, kind: parsed.kind, paused: true, epoch: before.epoch,
      error: 'air-dive is paused (stop flag set). Call resume first if the user wants to continue.' }
  }

  const backend = await getBackend()
  let result
  try {
    switch (parsed.kind) {
      case 'observe': result = await backend.screenshot({ monitor: options.monitor || 'primary', maxWidth: options.maxWidth ?? 1600, path: options.path }); break
      case 'windows': result = await backend.windows(); break
      case 'click': result = await backend.click(toScreenCoordinates(parsed, before.lastCapture)); break
      case 'move': result = await backend.move(toScreenCoordinates(parsed, before.lastCapture)); break
      case 'drag': result = await backend.drag(toScreenCoordinates(parsed, before.lastCapture)); break
      case 'scroll': result = await backend.scroll(parsed); break
      case 'type': result = await backend.type(parsed); break
      case 'key': result = await backend.key(parsed); break
      case 'focus': result = await backend.focus(parsed); break
      default: return { ok: false, kind: parsed.kind, error: 'unsupported command' }
    }
  } catch (error) {
    appendLog({ kind: parsed.kind, text: describe(parsed), ok: false, error: String(error.message || error) })
    return { ok: false, kind: parsed.kind, command: commandText, error: String(error.message || error) }
  }

  const after = readState()
  const interrupted = after.epoch !== before.epoch
  const entry = { ts: Date.now(), command: commandText, summary: describe(parsed) }
  if (isInputKind(parsed.kind)) setLastAction(entry)
  appendLog({ kind: parsed.kind, text: describe(parsed), ok: true })
  return { ok: true, kind: parsed.kind, ...result, interrupted }
}

/** Run commands in order; stop before the next command when the shared epoch changes. */
export async function runSequence(commands, options = {}) {
  const out = []
  const startEpoch = readState().epoch
  for (const command of commands) {
    if (readState().epoch !== startEpoch) {
      out.push({ ok: false, kind: 'interrupted', error: 'stopped by air-dive stop flag before the next command', command })
      break
    }
    const r = await executeCommand(command, options)
    out.push(r)
    if (!r.ok) break
    if (options.delayMs) await sleep(options.delayMs)
  }
  return out
}
