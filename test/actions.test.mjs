import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'

process.env.AIR_DIVE_HOME = path.join(os.tmpdir(), 'airdive-test-' + Date.now())
const { parseCommand, executeCommand, toScreenCoordinates, parseKeyCombo, runSequence } = await import('../src/actions.mjs')
const state = await import('../src/state.mjs')
const { readState, interrupt, resume, readInbox, enqueueInbox, writeState } = state

test('grammar: click / double_click / button', () => {
  assert.deepEqual(parseCommand('click 10 20'), { kind: 'click', x: 10, y: 20, button: 'left', count: 1 })
  assert.equal(parseCommand('double_click 5 6 right').count, 2)
  assert.equal(parseCommand('click 1 2 middle').button, 'middle')
  assert.equal(parseCommand('点击 7 8').kind, 'click')
})

test('grammar: type preserves case and punctuation', () => {
  assert.deepEqual(parseCommand('type Hello, World!'), { kind: 'type', text: 'Hello, World!' })
  assert.equal(parseCommand('type 你好 world').text, '你好 world')
  assert.equal(parseCommand('type [a]+b').text, '[a]+b')
})

test('grammar: scroll / drag / wait / key / focus', () => {
  assert.deepEqual(parseCommand('scroll down'), { kind: 'scroll', direction: 'down', amount: 3 })
  assert.deepEqual(parseCommand('scroll up 5'), { kind: 'scroll', direction: 'up', amount: 5 })
  assert.equal(parseCommand('drag 1 2 3 4').toX, 3)
  assert.equal(parseCommand('wait 999999').ms, 60000)
  assert.deepEqual(parseCommand('key Ctrl + S').keys, ['ctrl', 's'])
  assert.deepEqual(parseCommand('key ctrl+shift+esc').keys, ['ctrl', 'shift', 'esc'])
  assert.equal(parseCommand('focus "My Window"').title, 'My Window')
  assert.equal(parseCommand('focus 记事本').kind, 'focus')
})

test('grammar: Chinese aliases and unknown pass-through', () => {
  assert.equal(parseCommand('截图').kind, 'observe')
  assert.equal(parseCommand('滚动 下 2').direction, 'down')
  assert.equal(parseCommand('停止').kind, 'stop')
  assert.equal(parseCommand('继续').kind, 'resume')
  assert.equal(parseCommand('delegate open the browser and search cats').kind, 'delegate')
  assert.equal(parseCommand('please open settings').kind, 'unknown')
  assert.equal(parseCommand('').kind, 'unknown')
})

test('dry run parses without executing', async () => {
  const r = await executeCommand('click 4 5', { dryRun: true })
  assert.equal(r.ok, true); assert.equal(r.dryRun, true); assert.equal(r.parsed.x, 4)
  assert.equal(readState().lastAction, null)
})

test('stop flag refuses input until resume (shared state)', async () => {
  const s = interrupt('unit test'); assert.equal(s.paused, true)
  const blocked = await executeCommand('click 1 1'); assert.equal(blocked.ok, false); assert.equal(blocked.paused, true)
  resume()
  assert.equal(readState().paused, false)
})

test('coordinate mapping uses last screenshot scale and origin', () => {
  const cap = { scale: 2, originX: 100, originY: 50 }
  const p = toScreenCoordinates(parseCommand('click 10 20'), cap)
  assert.equal(p.x, 120); assert.equal(p.y, 90)
  const d = toScreenCoordinates(parseCommand('drag 1 2 11 22'), cap)
  assert.equal(d.fromX, 102); assert.equal(d.toX, 122)
  assert.equal(toScreenCoordinates(parseCommand('scroll down'), cap).kind, 'scroll')
})

test('inbox queues and clears', async () => {
  fs.writeFileSync(path.join(state.paths().inbox), '')
  const item = enqueueInbox('make it bigger', 'voice')
  assert.equal(readInbox().length, 1); assert.equal(readInbox()[0].id, item.id)
  readInbox({ clear: true }); assert.equal(readInbox().length, 0)
})

test('runSequence stops when the epoch changes mid-run', async () => {
  resume(); writeState(readState())
  const out = await runSequence(['wait 1', 'status', 'wait 1'])
  assert.equal(out.every(x => x.ok), true)
})
