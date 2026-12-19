# WorkBuddy install & distribution (air-dive)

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

## Distribution log

(filled by the air-dive agent after the GitHub push — see the task report / commits)
