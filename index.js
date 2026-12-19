/**
 * air-dive — a DSH Host plugin that adds interruptible, voice-aware desktop control.
 *
 * Tools: air_dive_observe (screenshot → model image), air_dive_act (deterministic grammar),
 * air_dive_voice (pending voice/text instructions from the local dashboard inbox).
 * The implementation lives in ./src and is shared with the CLI/MCP server.
 */
import fs from 'node:fs'
import { executeCommand, HELP } from './src/actions.mjs'
import { readInbox, summarizeState } from './src/state.mjs'

export const name = 'air-dive'
export const inject = ['tools']

const ACT_DESCRIPTION = [
  'Run one deterministic air-dive desktop command (screenshots, mouse, keyboard, window focus).',
  'Grammar: click X Y [left|right|middle] | double_click X Y | move X Y | drag X1 Y1 X2 Y2 | scroll up|down [N] |',
  'type TEXT | key COMBO (e.g. ctrl+s, enter, alt+tab) | focus TITLE | windows | wait MS | observe |',
  'status | stop | resume | again | help.',
  'Coordinates are pixels of the screenshot most recently returned by air_dive_observe (its width/height are in that result).',
  'Call air_dive_observe first and after actions to verify. stop sets a shared pause flag that refuses all further input until resume;',
  'the same flag is used by the local dashboard STOP button. Use stop when the user interrupts or something looks wrong.',
].join(' ')

function clampMaxWidth(v) {
  let n = Number(v)
  if (!Number.isFinite(n)) n = 1600
  return Math.max(320, Math.min(4000, Math.round(n)))
}

export function apply(ctx) {
  /** @type {any} */
  const attachments = typeof ctx.get === 'function' ? ctx.get('attachments') : undefined

  ctx.tools.register({
    name: 'air_dive_observe',
    description: 'Capture the current desktop as a screenshot and return it as an image for visual grounding. '
      + 'Prefer this as a fast whole-screen view; the returned width/height define the screenshot pixel grid used by air_dive_act coordinates. '
      + 'monitor "primary" (default) or "all"; max_width scales the returned image (default 1600). Read-only.',
    parameters: {
      type: 'object',
      properties: {
        monitor: { type: 'string', enum: ['primary', 'all'], description: 'Capture the primary display (default) or all displays.' },
        max_width: { type: 'integer', description: 'Width of the returned screenshot in pixels, 320-4000 (default 1600).' },
      },
      additionalProperties: false,
    },
    output: {
      schema: {},
      render(_args, value) {
        if (!value || typeof value !== 'object') return [{ type: 'text', text: String(value) }]
        const { attachment, ...rest } = /** @type {any} */ (value)
        const blocks = [{ type: 'text', text: JSON.stringify(rest) }]
        if (attachment) blocks.push({ type: 'image', attachment })
        return blocks
      },
    },
    async execute(args) {
      const monitor = args.monitor === 'all' ? 'all' : 'primary'
      const r = await executeCommand('observe', { monitor, maxWidth: clampMaxWidth(args.max_width) })
      if (r.ok === false) return r
      if (attachments && typeof attachments.saveImage === 'function') {
        try {
          const data = fs.readFileSync(r.path)
          const ref = await attachments.saveImage({ data, mediaType: 'image/png' })
          return { ...r, attachment: ref }
        } catch (error) {
          return { ...r, attachmentError: String(error && error.message || error) }
        }
      }
      return r
    },
  })

  ctx.tools.register({
    name: 'air_dive_act',
    description: ACT_DESCRIPTION,
    parameters: {
      type: 'object',
      properties: {
        command: {
          type: 'string',
          description: 'One air-dive grammar command, e.g. "click 640 360", "type hello", "key ctrl+s", "scroll down 3", "stop".',
        },
      },
      required: ['command'],
      additionalProperties: false,
    },
    output: {
      schema: {},
      render(_args, value) { return [{ type: 'text', text: JSON.stringify(value) }] },
    },
    async execute(args) {
      return executeCommand(String(args.command ?? ''))
    },
  })

  ctx.tools.register({
    name: 'air_dive_voice',
    description: 'Read instructions the user spoke or typed into the local air-dive dashboard that did not match the deterministic command grammar. '
      + 'Returns pending inbox items (id, text, source, ts); pass clear:true to acknowledge them. '
      + 'wait_ms long-polls for the next sentence (0-60000). Requires the dashboard (air-dive dashboard) to be running for live voice input.',
    parameters: {
      type: 'object',
      properties: {
        clear: { type: 'boolean', description: 'Acknowledge and remove the returned items (default false).' },
        wait_ms: { type: 'integer', description: 'Wait up to this many milliseconds for a pending item (default 0, max 60000).' },
      },
      additionalProperties: false,
    },
    output: {
      schema: {},
      render(_args, value) { return [{ type: 'text', text: JSON.stringify(value) }] },
    },
    async execute(args) {
      const waitMs = Math.max(0, Math.min(60000, Number(args.wait_ms ?? 0) || 0))
      const deadline = Date.now() + waitMs
      let items = readInbox()
      while (items.length === 0 && Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 400))
        items = readInbox()
      }
      readInbox({ clear: args.clear === true })
      return { ok: true, items, cleared: args.clear === true, state: summarizeState() }
    },
  })
}
