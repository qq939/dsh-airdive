# Air dive desktop control

**Air-dive** adds a small, dependable computer-use surface on top of the model you already use:
whole-screen screenshots, a deterministic command grammar for mouse and keyboard, and a shared
**stop** flag that immediately blocks further input.

## Tools

| Tool | Purpose |
| --- | --- |
| `air_dive_observe` | Capture the primary display (or all displays) and return the screenshot as a model image. JSON carries width, height, scale and origin. |
| `air_dive_act` | Run one command: `click X Y`, `double_click X Y`, `move X Y`, `drag X1 Y1 X2 Y2`, `scroll up|down [N]`, `type TEXT`, `key COMBO`, `focus TITLE`, `windows`, `wait MS`, `observe`, `status`, `stop`, `resume`, `again`, `help`. |
| `air_dive_voice` | Read (and optionally clear) natural-language instructions spoken or typed into the local air-dive dashboard that were not local command-grammar actions. |

Coordinates are pixels of the screenshot most recently returned by `air_dive_observe`.
The plugin maps them back to physical screen pixels using that screenshot's scale and origin.

## A typical loop

1. `air_dive_observe` → look at the image, read `width`/`height`.
2. `air_dive_act {command: "click 640 360"}` → `air_dive_observe` again to verify.
3. On danger or when the user says stop: `air_dive_act {command: "stop"}`. Input is refused until `resume`.

## Local dashboard (voice + text, watch, STOP)

Run `air-dive dashboard` (from the package bin) → http://127.0.0.1:47321/. The page shows a
live screenshot, a **STOP** button sharing the same pause flag, a **Hold to talk** button using
the browser's SpeechRecognition (Chrome/Edge), and a text command field. Non-grammar speech is
queued to the inbox that `air_dive_voice` reads.

## Requirements and limits

- Windows: PowerShell 5.1 + .NET (System.Windows.Forms / System.Drawing) — tested. First run
  compiles a small C# helper into `~/.airdive/cache` (about 8 s), later calls about 1 s.
- macOS: native backend uses `screencapture` + System Events (needs Screen Recording and
  Accessibility for the calling app); MacBook can use `AIR_DIVE_BACKEND=mbl` to observe
  through MacBuddyLive (127.0.0.1:8765) and delegate a goal via `delegate GOAL`.
- No API key, no cloud dependency. Screenshots and state stay in `~/.airdive`.
- Not a realtime full-duplex voice model: speech recognition is the browser's, and planning is
  done by the agent. There is no iOS control.
- The dashboard binds to 127.0.0.1 only; do not expose it.
