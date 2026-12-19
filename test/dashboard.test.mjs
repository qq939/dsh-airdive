// HTTP API + dashboard smoke test. Uses real screen capture on this machine.
import os from 'node:os'
import path from 'node:path'
process.env.AIR_DIVE_HOME = path.join(os.tmpdir(), 'airdive-dashboard-test-' + Date.now())
import test from 'node:test'
import assert from 'node:assert/strict'
import { startDashboard } from '../src/dashboard.mjs'
import { readInbox } from '../src/state.mjs'

let server, base
test.before(async () => {
  server = await startDashboard({ port: 0 })
  base = 'http://127.0.0.1:' + server.address().port
})
test.after(() => { server.close() })

test('dashboard page is served', async () => {
  const r = await fetch(base + '/')
  assert.equal(r.status, 200)
  const t = await r.text()
  assert.match(t, /air dive/)
  assert.match(t, /SpeechRecognition/)
})

test('status reports the backend and state', async () => {
  const j = await (await fetch(base + '/api/status')).json()
  assert.equal(j.ok, true)
  assert.equal(j.backend, 'windows-powershell')
  assert.equal(typeof j.epoch, 'number')
})

test('stop blocks input until resume', async () => {
  await fetch(base + '/api/stop', { method: 'POST', body: '{}' })
  const blocked = await (await fetch(base + '/api/command', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'type nope' }) })).json()
  assert.equal(blocked.result.ok, false)
  assert.equal(blocked.result.paused, true)
  await fetch(base + '/api/resume', { method: 'POST', body: '{}' })
  const st = await (await fetch(base + '/api/status')).json()
  assert.equal(st.paused, false)
})

test('non-grammar text is queued to the voice inbox', async () => {
  const before = readInbox().length
  const j = await (await fetch(base + '/api/command', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'open the settings window and enable dark mode', source: 'voice' }) })).json()
  assert.equal(j.queued, true)
  assert.equal(readInbox().length, before + 1)
})

test('screenshot endpoint returns a PNG', async () => {
  const r = await fetch(base + '/api/screenshot')
  assert.equal(r.status, 200)
  const b = Buffer.from(await r.arrayBuffer())
  assert.equal(b.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  assert.ok(b.length > 1000)
})
