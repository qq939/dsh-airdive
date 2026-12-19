// Windows end-to-end check. Start test/fixture-window.ps1 first (a WinForms text box titled
// "air-dive E2E Fixture"); this script focuses it, screenshots it, clicks, types, and verifies text.
import os from 'node:os'
import path from 'node:path'
import fs from 'node:fs'
import { executeCommand } from '../src/actions.mjs'

const sleep = ms => new Promise(r => setTimeout(r, ms))
const fixtureFile = path.join(os.tmpdir(), 'airdive-fixture.txt')
const readFixture = () => { try { return fs.readFileSync(fixtureFile, 'utf8') } catch { return '' } }
const steps = []
function step(name, ok, detail) { steps.push({ name, ok: !!ok, detail }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? ' - ' + detail : '')) }

const st = await executeCommand('status')
step('status', st.ok && st.platform === 'win32', st.platform)

const focus = await executeCommand('focus "air-dive E2E Fixture"')
step('focus fixture window', focus.ok && focus.foreground === true, JSON.stringify(focus))
await sleep(300)
if (!focus.ok) process.exit(1)

const shot = await executeCommand('observe', { monitor: 'primary', maxWidth: 1600 })
step('observe', shot.ok && shot.width > 0 && fs.existsSync(shot.path), shot.path + ' ' + shot.width + 'x' + shot.height + ' scale=' + shot.scale)
if (!shot.ok) process.exit(1)

const wins = await executeCommand('windows')
const win = (wins.windows || []).find(w => /air-dive E2E Fixture/i.test(w.title))
step('window list contains fixture', !!win, JSON.stringify(win))
if (!win) process.exit(1)

const absX = win.x + Math.round(win.w / 2)
const absY = win.y + Math.round(win.h / 2) + 20
const sx = Math.round((absX - shot.originX) / shot.scale)
const sy = Math.round((absY - shot.originY) / shot.scale)
step('convert window center to screenshot pixels', true, sx + ',' + sy + ' (abs ' + absX + ',' + absY + ')')

const click = await executeCommand('click ' + sx + ' ' + sy)
step('click', click.ok, JSON.stringify(click))
await sleep(200)

// Clear any leftover text (the fixture needs only one instance running).
await executeCommand('key ctrl+home'); await executeCommand('key ctrl+shift+end'); await executeCommand('key backspace')
await sleep(150)
step('cleared fixture text box', readFixture() === '', JSON.stringify(readFixture()))

const text = 'air-dive E2E 你好 123'
const typed = await executeCommand('type ' + text)
step('type', typed.ok, JSON.stringify(typed))
await sleep(900)
step('typed text verified in fixture', readFixture() === text, JSON.stringify(readFixture()))

const shot2 = await executeCommand('observe')
const again = await executeCommand('again')
step('again repeats last input command', again.ok, JSON.stringify(again).slice(0, 160))
await sleep(900)
step('again duplicated text', readFixture() === text + text, JSON.stringify(readFixture()))

const sel = await executeCommand('key ctrl+home')
const sel2 = await executeCommand('key ctrl+shift+end')
step('key ctrl+home then ctrl+shift+end', sel.ok && sel2.ok, JSON.stringify(sel2))
await sleep(150)
const replaced = 'replaced by air-dive'
const typed2 = await executeCommand('type ' + replaced)
await sleep(700)
step('select-all shortcut then type replaced text', typed2.ok && readFixture() === replaced, JSON.stringify(readFixture()))

const paused = await executeCommand('stop')
step('stop sets shared pause flag', paused.ok && paused.paused === true, JSON.stringify(paused))
const blocked = await executeCommand('type SHOULD_NOT_APPEAR')
step('input is refused while stopped', blocked.ok === false && /paused/i.test(blocked.error || ''), blocked.error || '')
await sleep(500)
step('stopped input did not change fixture', readFixture() === replaced, JSON.stringify(readFixture()))

const res = await executeCommand('resume')
step('resume', res.ok && res.paused === false, JSON.stringify(res))
const typed3 = await executeCommand('type  resumed')
await sleep(700)
step('typing works after resume', typed3.ok && readFixture() === replaced + 'resumed', JSON.stringify(readFixture()))

const shot3 = await executeCommand('observe')
step('final screenshot', shot3.ok && fs.existsSync(shot3.path), shot3.path)

fs.writeFileSync(new URL('./evidence-windows.json', import.meta.url), JSON.stringify({ when: new Date().toISOString(), platform: process.platform, steps, ok: steps.every(s => s.ok) }, null, 2))
const fail = steps.filter(s => !s.ok)
console.log('\n' + (fail.length ? 'FAILED: ' + fail.length : 'ALL ' + steps.length + ' CHECKS PASSED'))
process.exitCode = fail.length ? 1 : 0
