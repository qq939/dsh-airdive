import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import readline from 'node:readline'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repo = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
let child, rl
const pending = new Map()
let nextId = 1

function send(method, params) {
  const id = nextId++
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => { if (pending.has(id)) { pending.delete(id); reject(new Error('timeout waiting for ' + method)) } }, 60000)
    pending.set(id, (m) => { clearTimeout(timer); resolve(m) })
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n')
  })
}
function notify(method) { child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method }) + '\n') }

test.before(() => {
  child = spawn(process.execPath, ['bin/air-dive.mjs', 'serve'], { cwd: repo, env: { ...process.env, AIR_DIVE_HOME: path.join(os.tmpdir(), 'airdive-mcp-test-' + Date.now()) }, stdio: ['pipe', 'pipe', 'pipe'] })
  rl = readline.createInterface({ input: child.stdout })
  rl.on('line', line => { const m = JSON.parse(line); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id) } })
})
test.after(() => { child.kill(); rl.close() })

test('MCP initialize + tools/list', async () => {
  const init = await send('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '1' } })
  assert.equal(init.result.serverInfo.name, 'air-dive')
  assert.ok(init.result.capabilities.tools)
  notify('notifications/initialized')
  const list = await send('tools/list', {})
  const names = list.result.tools.map(t => t.name)
  assert.deepEqual(names.sort(), ['airdive_act', 'airdive_observe', 'airdive_voice'])
})

test('MCP tools/call airdive_act status', async () => {
  const r = await send('tools/call', { name: 'airdive_act', arguments: { command: 'status' } })
  const value = JSON.parse(r.result.content[0].text)
  assert.equal(value.ok, true); assert.equal(value.kind, 'status')
})

test('MCP tools/call airdive_observe returns an image block', async () => {
  const r = await send('tools/call', { name: 'airdive_observe', arguments: { max_width: 800 } })
  assert.equal(r.result.isError, undefined)
  const img = r.result.content.find(c => c.type === 'image')
  assert.ok(img && img.mimeType === 'image/png')
  assert.ok(Buffer.from(img.data, 'base64').length > 1000)
  const meta = JSON.parse(r.result.content[0].text)
  assert.equal(meta.width, 800)
})

test('MCP unknown tool is an error result, unknown method is JSON-RPC error', async () => {
  const r = await send('tools/call', { name: 'nope', arguments: {} })
  assert.equal(r.result.isError, true)
  const bad = await send('resources/read', { uri: 'x' })
  assert.equal(bad.error.code, -32601)
})
