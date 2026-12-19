# Research: Freefall vs AnyDive → what air-dive implements

Date: 2026-12-20. Sources: local clone `probes/freefall` (commit 67d3757) README/docs,
https://github.com/jd-opensource/AnyDive (README and `anydive/README.md`), DSH dsh-doc skill.

## Freefall (walidboulanouar/freefall)

- macOS menu-bar app (Swift) + Python "brain" (`freefall serve`, WebSocket `ws://127.0.0.1:8765/v1/session`).
- Screen stream is change-gated, timestamped, downscaled; Retina/multi-display aware.
- Planner writes one command per line (`click`, `type`, `press`, `drag`, `scroll`, ...), each line
  goes through a safety gate and executes as it streams. A fast decision model handles shortcuts.
- Interrupt: press Esc twice within a second → stop everything; touching mouse/keyboard pauses.
  "Dry-run / Background / Drive / Guide" modes; background mode acts inside another app while
  the pointer stays put.
- Push-to-talk (default ⌃Space), Voice in via mic/WAV, local Whisper option, Live realtime mode.
- **MCP server**: `freefall mcp` lets other agents (Claude Code, Codex, Cursor) watch screen,
  start tasks and send commands through the same safety gate.
- Windows/Linux preview clients exist; no iOS module.

## AnyDive (jd-opensource/AnyDive)

- Anything-Use Agent: CUA + RUA (computer, Android, robots). Electron desktop client, Node 24.
- Voice control that can be interrupted, corrected or continued mid-task; streams actions,
  "hold the next input as soon as speech is detected locally", tracks characters sent when
  typing is interrupted, read-only question then resume.
- Preview vs Control; `Ctrl+Space` bar; Esc pauses, Esc twice ends; Smart takeover pauses on
  real mouse/keyboard takeover; action batches validated before typing.
- Two streaming modes: realtime voice (OpenAI/Whisper/Silero VAD) and local grammar commands
  ("scroll down" etc. without a model). It also exposes HTTP/WS endpoints for the demos
  (`/state`, `/frames`, `/voice`, `/stop`, `/instruction`).

## Minimal computer-use surface chosen for air-dive

| Need | Freefall / AnyDive idea | air-dive |
| --- | --- | --- |
| Observe | screenshot / screen stream | `air_dive_observe` (scaled screenshot + width/height/scale/origin) |
| Act | streamed command lines | `air_dive_act` grammar: click/double_click/move/drag/scroll/type/key/focus/windows/wait |
| Hotkey/voice trigger | push-to-talk → planner | local dashboard "Hold to talk" (browser SpeechRecognition) → grammar → inbox |
| Interrupt | Esc twice / Stop / takeover | shared stop flag + epoch. `stop` blocks all further input; `resume` clears it; dashboard STOP button sets it; MacBuddyLive stop → POST /interrupt |
| Foreground/background | modes | `focus TITLE` activates a window (foreground). Background *non-focus* input is **not** implemented |
| Agent bridge | `freefall mcp` | DSH Host plugin (3 tools) + MCP stdio server + WorkBuddy SKILL.md |

## Deliberately omitted

- No realtime voice LLM / barge-in audio stack, no local VAD, no whisper model.
- No accessibility-tree tools (DSH CUA already has them), no vision-model helper (the agent is the model).
- No background input without focus; no iOS/Android control; no cloud upload.
