# WorkBuddy install & distribution (air-dive)

> Distribution log for this round is at the bottom of this file.

WorkBuddy reads skills from `~/.workbuddy/skills/<name>/SKILL.md` and MCP servers from
`~/.workbuddy/mcp.json` (`mcpServers`). Both are verified paths on the MacBook and ai4090
WorkBuddy installs used here. **Restart WorkBuddy** after changing them.

## One-click

```bash
# macOS / Linux (from a clone; clones to ~/.airdive/dsh-airdive when run standalone)
bash install/install.sh
# Windows
powershell -ExecutionPolicy Bypass -File install\install.ps1
```

The script: copies `skill/SKILL.md` → `~/.workbuddy/skills/air-dive/SKILL.md`; merges
`mcpServers.air-dive = { command: <node>, args: ["<repo>/bin/air-dive.mjs", "serve"] }` into
`~/.workbuddy/mcp.json` (backup `.bak-*` kept, other servers preserved); creates
`~/.local/bin/air-dive` on macOS (or `~\.airdive\bin\air-dive.cmd` on Windows).

## Verify

```bash
node ~/.airdive/dsh-airdive/bin/air-dive.mjs doctor     # backend + screens + state JSON
node ~/.airdive/dsh-airdive/bin/air-dive.mjs observe    # writes a screenshot, prints JSON
cat ~/.workbuddy/mcp.json                               # air-dive entry present
ls ~/.workbuddy/skills/air-dive/SKILL.md
# after restarting WorkBuddy: ask it to "用 air-dive 看一下屏幕" or "airdive_observe"
```

Quick MCP handshake check (no WorkBuddy needed):

```bash
printf '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"t","version":"1"}}}\n{"jsonrpc":"2.0","id":2,"method":"tools/list"}\n' | node ~/.airdive/dsh-airdive/bin/air-dive.mjs serve
```

## macOS / MacBook notes

- macOS SSH sessions often cannot use screen capture/System Events (TCC). On the MacBook use the
  already-running **MacBuddyLive** bridge instead:
  ```bash
  AIR_DIVE_BACKEND=mbl air-dive observe
  AIR_DIVE_BACKEND=mbl air-dive do "stop"        # local stop flag + MacBuddyLive POST /interrupt
  AIR_DIVE_BACKEND=mbl air-dive do "delegate <goal>"   # MacBuddyLive POST /task
  ```
  Token: `AIR_DIVE_MBL_TOKEN` or `~/macbuddy-live/runtime/api_token` (file, not printed).
  The mbl backend supports only observe / delegate / stop. Clicking/keyboard remains WorkBuddy's
  own computer-use tool (or `AIR_DIVE_BACKEND=auto` native macOS backend if permissions allow).
- If WorkBuddy launches the MCP server as its child, make the env var visible to it (e.g. in the
  `mcp.json` entry add `"env": {"AIR_DIVE_BACKEND": "mbl"}`).

## Devices

| Device | WorkBuddy | air-dive install |
| --- | --- | --- |
| Windows harness (this host) | — (DSH) | DSH plugin installed; CLI/E2E tested. WorkBuddy path supported by install.ps1 |
| MacBook 192.168.0.123 (`jiang`) | v5.13.2, CDP 9222, `~/.workbuddy` present | see distribution log below |
| ai4090 192.168.0.205 (`Administrator`) | WorkBuddy-app running, `~/.workbuddy/skills` present, no mcp.json before | see distribution log below |
| Mac mini 192.168.0.208 | frozen backup, WorkBuddy running | not installed (frozen — no writes) |

## Distribution log (2026-12-20)

### Windows harness host (DSH profile qqbot-web)
- DSH bundle installed with `plugin_manager install_bundle` (spec = repo directory). The pnpm step
  succeeded and the dependency link was written, but the live application returned
  `application: failed · HMR transactions cannot be nested`. Retrying `set_bundle` gave the same
  diagnostic. **Workaround**: appended `dsh-airdive` to `dsh.profile.bundles` in
  `~/.dsh/profiles/qqbot-web/package.json` (backup `.bak-air-dive-*`); the manifest watcher reloaded
  and `list_plugins` then showed `include:air-dive` enabled=true fiberPhase=active. The
  `air_dive_act` / `air_dive_observe` tools were then called from this session (status ok; observe
  returned an image attachment 800x335). This is a live-profile workaround, not a code fix for the
  HMR error.
- Tests: 18 unit/dashboard/MCP + 19 Windows E2E checks passed (see README).

### MacBook 192.168.0.123 (jiang) — INSTALLED (restart WorkBuddy pending)
- No system node. Used WorkBuddy's bundled node:
  `/Users/jiang/.workbuddy/binaries/node/platforms/darwin-arm64/versions/22.23.4-6/bin/node` (v22.23.4).
- `git clone` via SSH was slow/killed; downloaded codeload tarball instead →
  `~/.airdive/dsh-airdive` (14 top-level entries). Ran `bash install/install.sh` with that node on PATH.
- Result: `~/.workbuddy/skills/air-dive/SKILL.md` present; `~/.workbuddy/mcp.json` has
  `mcpServers.air-dive` (command=node, args=[.../bin/air-dive.mjs, supply]); `~/.local/bin/air-dive`.
- Added `"env": {"AIR_DIVE_BACKEND": "mbl"}` to the mcp entry.
- Verified: MCP initialize + tools/list via stdin pipe → serverInfo air-dive, 3 tools.
  `AIR_DIVE_BACKEND=mbl air-dive doctor` → backend macbuddy-live, /health ok, hasToken true.
  `AIR_DIVE_BACKEND=mbl air-dive observe` → `/Users/jiang/.airdive/screenshots/mbl-*.jpg` 1280x720
  (MacBuddyLive 127.0.0.1:8765).
- Native `screencapture` via SSH failed: "could not create image from display" (TCC) → do not use
  the native backend from SSH on this MacBook; the mbl env avoids it. `delegate GOAL` / `stop`
  go to MacBuddyLive `/task` and `/interrupt` (not invoked during install).
- WorkBuddy was NOT restarted → new MCP/skill load on next WorkBuddy restart.

### ai4090 192.168.0.205 (Administrator) — INSTALLED (restart WorkBuddy pending)
- GitHub raw reachable from ai4090. Tarball → `C:\Users\Administrator\.airdive\dsh-airdive`;
  ran `install/install.ps1` (fixed after a PowerShell 5.1 native-quoting bug in the node-version
  check; see commit).
- Result: `C:\Users\Administrator\.workbuddy\skills\air-dive\SKILL.md`;
  `C:\Users\Administrator\.workbuddy\mcp.json` → mcpServers.air-dive command
  `C:\Program Files\nodejs\node.exe`, args [ ...\bin\air-dive.mjs, serve ];
  `C:\Users\Administrator\.airdive\bin\air-dive.cmd`.
- `air-dive doctor` from the SSH session: ok, backend windows-powershell, but sessionId 0 /
  interactive false (WinDisc 1024x768). So SSH-spawned input cannot reach the logged-in desktop;
  the WorkBuddy-launched MCP server is expected to run in the user session. Not separately verified.
- WorkBuddy (WorkBuddy-app processes) was NOT restarted.

### Mac mini 192.168.0.208 — NOT INSTALLED (frozen backup host; per policy no writes / no services)
