# dsh-airdive · air-dive

**Interruptible, voice-aware desktop computer use for DeepSeek Harness (DSH) and WorkBuddy.**
A DSH Host plugin (3 tools) + a dependency-free MCP server + a CLI + a local "watch screen, hold to talk, STOP" dashboard.
No API keys. No cloud. State stays in `~/.airdive`.

> Builds on the ideas (and cites the sources) of [Freefall](https://github.com/walidboulanouar/freefall) and
> [AnyDive](https://github.com/jd-opensource/AnyDive): see [docs/RESEARCH.md](docs/RESEARCH.md).

## What you get

| Surface | What it does |
| --- | --- |
| `air_dive_observe` (DSH) / `airdive_observe` (MCP) | Capture the desktop as a screenshot and return it to the model as an image. JSON gives `width/height/scale/origin`. |
| `air_dive_act` / `airdive_act` | One deterministic command: `click X Y`, `double_click X Y`, `move X Y`, `drag X1 Y1 X2 Y2`, `scroll up|down [N]`, `type TEXT`, `key COMBO`, `focus TITLE`, `windows`, `wait MS`, `observe`, `status`, `stop`, `resume`, `again`, `help`. Also Chinese aliases (截图/点击/输入/滚动/停止/继续/委托). |
| `air_dive_voice` / `airdive_voice` | Read (and clear) natural-language instructions spoken or typed into the dashboard that were not local grammar actions. |
| `air-dive dashboard` | Localhost page (default http://127.0.0.1:47321/) showing a live screenshot, **Hold to talk** (browser SpeechRecognition), text command box, action log, and a big **STOP** button. |
| `air-dive doctor / observe / do / status / stop / resume / inbox / windows` | CLI for scripts and testing. |
| `air-dive serve` | MCP stdio server (used by WorkBuddy). |

**Interrupt = one shared stop flag.** `stop` (CLI, tool, dashboard STOP, or MacBuddyLive `/interrupt`)
sets a paused epoch; every later input command is refused until `resume`. Any input sequence can check
the epoch to stop between steps.

## Install — DSH plugin

Clone this repo, then in DSH install the bundle from its absolute directory:

- via the agent tool: `plugin_manager` → `install_bundle` with `target` = the repo directory;
- or in the UI: **Plugins → Add plugin → local directory**.

The bundle manifest is the root `package.json` (`dsh.bundle.patch = ./cordis.patch.yml`, plugin row id
`air-dive`). Tools appear in a new session as `air_dive_observe`, `air_dive_act`, `air_dive_voice`.
Requires DSH `^0.2.3-alpha.2` (tested there), Node 18+. The Host plugin uses `ctx.tools.register` and
`ctx.get('attachments').saveImage()` to hand screenshots to the model as image blocks.

## Install — WorkBuddy (MCP + skill)

On the target machine (MacBook / ai4090 / Windows):

```bash
# macOS / Linux
bash install/install.sh          # run inside a clone, or standalone: it clones to ~/.airdive/dsh-airdive
# Windows PowerShell
powershell -ExecutionPolicy Bypass -File install\install.ps1
```

The installer merges an `air-dive` server into `~/.workbuddy/mcp.json` (keeps other servers, writes a
`.bak-*` first), copies the skill to `~/.workbuddy/skills/air-dive/SKILL.md`, and adds an `air-dive`
CLI wrapper. **Restart WorkBuddy** to pick up the new MCP server and skill.

Manual `~/.workbuddy/mcp.json` entry:

```json
{
  "mcpServers": {
    "air-dive": {
      "command": "/absolute/path/to/node",
      "args": ["/absolute/path/to/dsh-airdive/bin/air-dive.mjs", "serve"]
    }
  }
}
```

See [docs/WORKBUDDY.md](docs/WORKBUDDY.md) for per-device steps, verification and the MacBuddyLive
(`AIR_DIVE_BACKEND=mbl`) option on macOS.

## Quick start

```bash
node bin/air-dive.mjs doctor                 # platform + screens + state (Windows: PowerShell/.NET)
node bin/air-dive.mjs observe                # write a screenshot, print JSON path/width/height/scale
node bin/air-dive.mjs do "click 640 360"
node bin/air-dive.mjs do "type hello 你好"
node bin/air-dive.mjs do "key ctrl+s"
node bin/air-dive.mjs do "scroll down 3"
node bin/air-dive.mjs do "focus Notepad"     # substring of the window title
node bin/air-dive.mjs do windows
node bin/air-dive.mjs do "stop"              # pause input (shared flag); "resume" clears it
node bin/air-dive.mjs inbox --wait 10000     # voice/text inbox from the dashboard
node bin/air-dive.mjs dashboard              # http://127.0.0.1:47321/
node bin/air-dive.mjs serve                  # MCP stdio server
```

**Coordinate contract**: click/move/drag coordinates are pixels of the **last screenshot returned by
`observe`/`air_dive_observe`** (`width` × `height` in the JSON, scaled down by `max_width`).
air-dive converts them to physical screen pixels with that capture's `scale` and screen `origin`.
Call observe again after the display layout changes.

## Backends

| Platform | Backend | Status |
| --- | --- | --- |
| Windows 10/11 | PowerShell 5.1 + .NET (`System.Windows.Forms`/`System.Drawing`) + user32 SendInput/mouse_event | **tested live** — see evidence below |
| macOS native | `screencapture` + System Events (osascript) | implemented; needs Screen Recording + Accessibility for the calling app. Not verified from this Windows host. |
| macOS MacBook | `AIR_DIVE_BACKEND=mbl` → MacBuddyLive HTTP API (127.0.0.1:8765): `observe` via /snapshot.jpg, `delegate GOAL` via POST /task, `stop` via POST /interrupt | adapter written (token from `AIR_DIVE_MBL_TOKEN` or `~/macbuddy-live/runtime/api_token`) |
| Linux | — | not implemented |

Environment: `AIR_DIVE_HOME` (default `~/.airdive`), `AIR_DIVE_BACKEND=auto|mbl`, `AIR_DIVE_MBL_URL`,
`AIR_DIVE_MBL_TOKEN_FILE`, `AIR_DIVE_POWERSHELL`.

## Windows implementation notes

- First PowerShell call compiles a C# helper to `~/.airdive/cache/AirdiveNative-<hash>.dll` (~8 s);
  later calls reuse it (~1.1 s doctor, ~0.85 s full screenshot before scaling). No npm dependencies.
- Screenshot uses `Graphics.CopyFromScreen` on the primary screen (or `monitor: "all"`), is downscaled
  with high-quality bicubic to `max_width` (default 1600) and saved under `~/.airdive/screenshots/`.
- Typing uses `SendInput` with `KEYEVENTF_UNICODE` (CJK/emoji-safe); keys use `keybd_event` with
  extended-key flags; mouse uses `SetCursorPos` + `mouse_event`.
- `focus TITLE` calls `SetForegroundWindow` on the first matching window (restores if minimized).
- **Gotcha found in testing**: calling `ShowWindow(SW_SHOW)` on an already-visible PowerShell WinForms
  window made that fixture exit; `focus` therefore does not call ShowWindow unless the window is
  minimized. `Ctrl+A` in a WinForms multiline TextBox did not select; `key ctrl+home` + `key
  ctrl+shift+end` does. Both are noted in the skill.
- Interaction requires the same interactive Windows session (works from the DSH UI/terminal; a
  service session cannot inject input into the logged-in desktop).

## Test evidence (Windows, 2026-12-20)

- `node --test test/actions.test.mjs test/dashboard.test.mjs` → **14/14 pass** (grammar, stop flag,
  coordinate mapping, inbox, dashboard HTTP API incl. screenshot PNG).
- `node --test test/mcp.test.mjs` → **4/4 pass** (MCP initialize, tools/list, status call, image block,
  unknown method).
- `node test/e2e-windows.mjs` → **19/19 checks** against a real WinForms text-box window:
  focus → observe → click (screenshot pixel → screen pixel, scale 2.15) → `type air-dive E2E 你好 123`
  → verified text in the window → `again` → selection via key shortcuts → replaced text → stop
  refuses input (text unchanged) → resume → text appended. Result file:
  [test/evidence-windows.json](test/evidence-windows.json). Start
  `test/fixture-window.ps1` (one instance) before running the E2E.
- The screenshot returned to the model was also inspected visually (DSH read_image).

## Files

```
index.js                 DSH Host plugin (3 tools)
cordis.patch.yml         bundle row: id air-dive → package dsh-airdive
package.json             DSH bundle manifest + bin air-dive
src/actions.mjs          command grammar + execute + coordinate mapping
src/state.mjs            ~/.airdive shared state (epoch/paused, log, inbox, lastCapture)
src/win32.ps1/.mjs       Windows backend (PowerShell C#)
src/macos.mjs            native macOS fallback
src/mbl.mjs              MacBuddyLive HTTP adapter
src/dashboard.mjs/.html  localhost dashboard + API
src/mcp.mjs              MCP stdio server
bin/air-dive.mjs         CLI
skill/SKILL.md           WorkBuddy skill
install/install.sh|ps1   one-click WorkBuddy install
docs/DETAIL.md           DSH plugin detail page
docs/RESEARCH.md         Freefall / AnyDive research → design
docs/WORKBUDDY.md        per-device install + verification
test/…                   tests + Windows E2E fixture + evidence
```

## Limits

- Planning is the agent's job. This is not a full-duplex realtime voice model and does not bundle ASR.
  Dashboard voice uses the browser's SpeechRecognition (Chrome/Edge, needs microphone).
- No background (non-focus) input, no accessibility tree, no iOS/Android control. For those use DSH CUA
  or the platform's own agent.
- The dashboard is loopback-only and rejects cross-origin requests; do not expose it.
- Be deliberate: stop before touching credentials, payments, destructive dialogs, production OCS/TV/phone.

## License

MIT — see [LICENSE](LICENSE). Research sources are linked, not copied (Freefall: MIT, AnyDive: desktop MIT).

## Distribution status (2026-12-20)

- **Windows DSH host**: live plugin active (tools called successfully); see docs/WORKBUDDY.md.
- **MacBook 192.168.0.123**: installed WorkBuddy skill + MCP (env AIR_DIVE_BACKEND=mbl); MCP handshake + mbl observe 1280x720 verified. WorkBuddy restart pending.
- **ai4090 192.168.0.205**: installed WorkBuddy skill + MCP + CLI shim; doctor ok from SSH (session 0/non-interactive — input must come from WorkBuddy's session). WorkBuddy restart pending.
- **Mac mini 192.168.0.208**: not installed (frozen backup).
