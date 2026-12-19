#!/usr/bin/env node
// air-dive CLI. Run with no arguments for help.
import { executeCommand, parseCommand, runSequence, sleep, getBackend, HELP } from '../src/actions.mjs'
import { readInbox, summarizeState, interrupt, resume } from '../src/state.mjs'

const VERSION = '0.1.0'
const argv = process.argv.slice(2)
const cmd = (argv.shift() || 'help').toLowerCase()

function flag(name) {
  const i = argv.indexOf('--' + name)
  if (i >= 0) { argv.splice(i, 1); return true }
  return false
}
function opt(name, fallback) {
  const i = argv.indexOf('--' + name)
  if (i >= 0) { const v = argv[i + 1]; argv.splice(i, 2); return v }
  return fallback
}
function print(x) { process.stdout.write(typeof x === 'string' ? x + '\n' : JSON.stringify(x, null, 2) + '\n') }

async function main() {
  switch (cmd) {
    case 'help': case '--help': case '-h':
      print(HELP); print('\nCLI: air-dive doctor | status | observe | do "<command>" | stop | resume | inbox | windows | dashboard | serve | version'); return 0
    case 'version': case '--version':
      print('air-dive ' + VERSION); return 0
    case 'doctor': {
      const backend = await getBackend()
      const d = await backend.doctor()
      print({ backend: backend.name, ...d, state: summarizeState() })
      return 0
    }
    case 'status': {
      const r = await executeCommand('status')
      print(r); return r.ok ? 0 : 1
    }
    case 'observe': case 'screenshot': {
      const all = flag('all')
      const maxWidth = Number(opt('max-width', '1600'))
      const out = opt('out')
      const r = await executeCommand('observe', { monitor: all ? 'all' : 'primary', maxWidth, path: out })
      print(r); return r.ok ? 0 : 1
    }
    case 'do': case 'act': {
      const text = argv.join(' ').trim()
      if (!text) { print('usage: air-dive do "<grammar command>"'); return 2 }
      const dry = flag('dry-run')
      const r = await executeCommand(text, { dryRun: dry })
      print(r); return r.ok ? 0 : 1
    }
    case 'sequence': {
      const list = JSON.parse(argv.join(' '))
      const r = await runSequence(list)
      print(r); return r.every(x => x.ok) ? 0 : 1
    }
    case 'stop': case 'pause': {
      print(interrupt('cli')); return 0
    }
    case 'resume': {
      print(resume()); return 0
    }
    case 'windows': {
      const r = await executeCommand('windows')
      print(r); return r.ok ? 0 : 1
    }
    case 'inbox': {
      const waitMs = Number(opt('wait', '0'))
      const clear = flag('clear')
      const deadline = Date.now() + waitMs
      let rows = readInbox({ clear })
      while (rows.length === 0 && Date.now() < deadline) { await sleep(500); rows = readInbox({ clear }) }
      print({ pending: rows.length, items: rows }); return 0
    }
    case 'dashboard': {
      const port = Number(opt('port', process.env.AIR_DIVE_PORT || '47321'))
      const mod = await import('../src/dashboard.mjs')
      await mod.startDashboard({ port }); return 0 // keeps the process alive
    }
    case 'serve': case 'mcp': {
      const mod = await import('../src/mcp.mjs')
      await mod.runMcpStdio(); return 0
    }
    default:
      print('unknown command: ' + cmd + '\n' + HELP); return 2
  }
}

main().then(code => { if (code !== undefined && code !== 0) process.exitCode = code }).catch(err => {
  process.stderr.write('air-dive: ' + (err && err.stack || err) + '\n')
  process.exitCode = 1
})
