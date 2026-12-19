// Minimal MCP (Model Context Protocol) stdio server. No dependencies: newline-delimited JSON-RPC 2.0.
import readline from 'node:readline'
import fs from 'node:fs'
import { executeCommand, HELP } from './actions.mjs'
import { readInbox, summarizeState } from './state.mjs'

export const VERSION = '0.1.0'

export const mcpTools = [
  {
    name: 'airdive_observe',
    description: 'Capture the desktop as a screenshot for visual grounding (all screens or the primary screen). Returns an image plus its width, height, scale and origin; coordinates for airdive_act use this screenshot pixel grid.',
    inputSchema: {
      type: 'object',
      properties: {
        monitor: { type: 'string', enum: ['primary', 'all'], description: 'primary (default) or all screens.' },
        max_width: { type: 'integer', description: 'Returned screenshot width in pixels (default 1600).' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'airdive_act',
    description: 'Run one air-dive desktop command. Grammar: observe | click X Y [left|right|middle] | double_click X Y | move X Y | drag X1 Y1 X2 Y2 | scroll up|down [N] | type TEXT | key COMBO (ctrl+s, enter, alt+tab) | focus TITLE | windows | wait MS | status | stop | resume | again | help. Coordinates are pixels of the last airdive_observe screenshot. stop pauses all input until resume.',
    inputSchema: {
      type: 'object',
      properties: { command: { type: 'string', description: 'One command from the air-dive grammar, e.g. "click 640 360".' } },
      required: ['command'],
      additionalProperties: false,
    },
  },
  {
    name: 'airdive_voice',
    description: 'Read pending instructions the user spoke or typed into the air-dive dashboard that were not local command-grammar actions. Optionally clears the inbox. Use wait_ms to block briefly for the next instruction.',
    inputSchema: {
      type: 'object',
      properties: {
        clear: { type: 'boolean', description: 'Clear the returned inbox items after reading (default false).' },
        wait_ms: { type: 'integer', description: 'Wait up to this many ms for at least one pending item (default 0, max 60000).' },
      },
      additionalProperties: false,
    },
  },
]

const json = (x) => JSON.stringify(x)

function normalizeObserveArgs(args) {
  const monitor = args.monitor === 'all' ? 'all' : 'primary'
  let maxWidth = Number(args.max_width ?? 1600)
  if (!Number.isFinite(maxWidth)) maxWidth = 1600
  maxWidth = Math.max(320, Math.min(4000, Math.round(maxWidth)))
  return { monitor, maxWidth }
}

async function callTool(name, args) {
  if (name === 'airdive_observe') {
    const r = await executeCommand('observe', normalizeObserveArgs(args || {}))
    if (!r.ok) return { isError: true, content: [{ type: 'text', text: json(r) }] }
    const data = fs.readFileSync(r.path).toString('base64')
    return { content: [
      { type: 'text', text: json({ width: r.width, height: r.height, pixelWidth: r.pixelWidth, pixelHeight: r.pixelHeight, scale: r.scale, originX: r.originX, originY: r.originY, path: r.path, monitor: r.monitor, hint: 'Coordinates for airdive_act use this screenshot pixel grid.' }) },
      { type: 'image', data, mimeType: 'image/png' },
    ] }
  }
  if (name === 'airdive_act') {
    const r = await executeCommand(String(args?.command ?? ''))
    return { isError: r.ok === false, content: [{ type: 'text', text: json(r) }] }
  }
  if (name === 'airdive_voice') {
    const waitMs = Math.max(0, Math.min(60000, Number(args?.wait_ms ?? 0) || 0))
    const deadline = Date.now() + waitMs
    let rows = readInbox()
    while (rows.length === 0 && Date.now() < deadline) { await new Promise(r => setTimeout(r, 400)); rows = readInbox() }
    if (args?.clear && rows.length) readInbox({ clear: true })
    return { content: [{ type: 'text', text: json({ items: rows, state: summarizeState() }) }] }
  }
  return { isError: true, content: [{ type: 'text', text: 'unknown tool: ' + name }] }
}

function reply(id, result) { process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n') }
function fail(id, code, message) { process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, error: { code, message } }) + '\n') }

export async function runMcpStdio() {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity })
  process.stderr.write('air-dive MCP server ready (stdio)\n')
  rl.on('line', async (line) => {
    const text = line.trim()
    if (!text) return
    let msg
    try { msg = JSON.parse(text) } catch { process.stderr.write('air-dive mcp: invalid JSON line\n'); return }
    const isNotification = msg.id === undefined || msg.id === null
    try {
      switch (msg.method) {
        case 'initialize': {
          const protocolVersion = msg.params?.protocolVersion || '2024-11-05'
          reply(msg.id, { protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'air-dive', version: VERSION } })
          break
        }
        case 'notifications/initialized': break
        case 'ping': reply(msg.id, {}); break
        case 'tools/list': reply(msg.id, { tools: mcpTools }); break
        case 'tools/call': {
          const { name, arguments: args } = msg.params || {}
          const result = await callTool(name, args || {})
          reply(msg.id, result)
          break
        }
        case 'resources/list': reply(msg.id, { resources: [] }); break
        case 'prompts/list': reply(msg.id, { prompts: [] }); break
        default:
          if (!isNotification) fail(msg.id, -32601, 'method not found: ' + msg.method)
      }
    } catch (error) {
      if (!isNotification) fail(msg.id, -32603, String(error && error.message || error))
      process.stderr.write('air-dive mcp error: ' + (error && error.stack || error) + '\n')
    }
  })
}

// Allow node src/mcp.mjs to run the server directly.
if (process.argv[1] && process.argv[1].endsWith('mcp.mjs')) runMcpStdio()
